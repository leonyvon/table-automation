# 表单填充功能实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**目标:** 实现 Table Automation Chrome Extension 的表单填充功能，支持 text/textarea/select 字段的智能填充。

**架构:** Side Panel UI → Background (LLM 映射提取) → 预览确认 → Content Script (执行填充)

**技术栈:** TypeScript, Chrome Extension Manifest V3, React

---

## Task 1: 新建填充执行模块

**Files:**
- 创建: `src/content/filler.ts`

**Step 1: 创建 filler.ts 并实现 select 模糊匹配**

```typescript
// src/content/filler.ts
import type { FormField, FillResult } from '../shared/types'

interface MatchResult {
  found: boolean
  value?: string
  label?: string
}

/**
 * select 元素的模糊匹配
 * 1. 精确匹配（忽略大小写、首尾空格）
 * 2. 包含匹配（targetValue 包含在 option 文本中，或反之）
 */
export function matchSelectOption(
  selectElement: HTMLSelectElement,
  targetValue: string
): MatchResult {
  const normalizedTarget = targetValue.trim().toLowerCase()

  if (!normalizedTarget) {
    return { found: false }
  }

  // 收集所有 options
  const options = Array.from(selectElement.options)

  // 1. 精确匹配
  for (const option of options) {
    const optionText = (option.textContent || '').trim().toLowerCase()
    const optionValue = option.value.trim().toLowerCase()

    if (optionText === normalizedTarget || optionValue === normalizedTarget) {
      return {
        found: true,
        value: option.value,
        label: option.textContent || option.value
      }
    }
  }

  // 2. 包含匹配
  for (const option of options) {
    const optionText = (option.textContent || '').trim().toLowerCase()
    const optionValue = option.value.trim().toLowerCase()

    // targetValue 包含在 option 中
    if (optionText.includes(normalizedTarget) || optionValue.includes(normalizedTarget)) {
      return {
        found: true,
        value: option.value,
        label: option.textContent || option.value
      }
    }

    // option 包含在 targetValue 中
    if (normalizedTarget.includes(optionText) && optionText.length > 0) {
      return {
        found: true,
        value: option.value,
        label: option.textContent || option.value
      }
    }
  }

  return { found: false }
}

/**
 * 触发表单事件（兼容 React/Vue）
 */
function triggerEvents(element: HTMLElement): void {
  const events = ['input', 'change', 'blur']

  events.forEach(eventType => {
    const event = new Event(eventType, { bubbles: true, cancelable: true })
    element.dispatchEvent(event)
  })
}

/**
 * 填充单个字段
 */
interface FillSingleResult {
  success: boolean
  skipped: boolean
  reason?: string
}

function fillSingleField(
  element: HTMLElement,
  fieldType: string,
  value: string
): FillSingleResult {
  if (!value) {
    return { success: false, skipped: true, reason: '值为空' }
  }

  // text / textarea / email / password / tel / url / number
  if (
    fieldType === 'text' ||
    fieldType === 'textarea' ||
    fieldType === 'email' ||
    fieldType === 'password' ||
    fieldType === 'tel' ||
    fieldType === 'url' ||
    fieldType === 'number'
  ) {
    const inputElement = element as HTMLInputElement | HTMLTextAreaElement
    inputElement.value = value
    triggerEvents(element)
    return { success: true, skipped: false }
  }

  // select
  if (fieldType === 'select') {
    const selectElement = element as HTMLSelectElement
    const matchResult = matchSelectOption(selectElement, value)

    if (matchResult.found && matchResult.value) {
      selectElement.value = matchResult.value
      triggerEvents(element)
      return { success: true, skipped: false }
    } else {
      return {
        success: false,
        skipped: true,
        reason: `未找到匹配选项: "${value}"`
      }
    }
  }

  // 暂不支持的类型
  return {
    success: false,
    skipped: true,
    reason: `暂不支持的字段类型: ${fieldType}`
  }
}

/**
 * 执行表单填充
 */
export interface FillFormContext {
  mapping: Record<string, string>  // selector -> value
  fields: FormField[]
}

export function fillForm(context: FillFormContext): FillResult {
  const { mapping, fields } = context

  const result: FillResult = {
    success: true,
    filledFields: 0,
    totalFields: fields.length,
    errors: []
  }

  for (const field of fields) {
    const value = mapping[field.selector]

    if (!value) {
      continue
    }

    // 查找元素
    const element = document.querySelector<HTMLElement>(field.selector)

    if (!element) {
      result.errors.push({
        selector: field.selector,
        error: '元素未找到'
      })
      continue
    }

    // 执行填充
    const fillResult = fillSingleField(element, field.type, value)

    if (fillResult.success) {
      result.filledFields++
    } else if (!fillResult.skipped) {
      result.errors.push({
        selector: field.selector,
        error: fillResult.reason || '填充失败'
      })
    }
  }

  return result
}
```

**Step 2: 验证文件创建成功**

运行: `cat src/content/filler.ts | head -20`

预期: 显示文件内容

---

## Task 2: 实现 LLM 映射提取

**Files:**
- 修改: `src/llm/openai-client.ts`

**Step 1: 添加 extractFillMapping 函数**

在 `src/llm/openai-client.ts` 文件末尾添加：

```typescript
// ============ 填充映射提取 ============

interface FillMappingRequest {
  fields: FormField[]
  userText: string
}

interface FillMappingResponse {
  mapping: Record<string, string>  // label -> value
  missingFields: string[]
  notes?: string
}

const FILL_MAPPING_PROMPT = `你是表单填写助手。根据用户文稿，提取信息并映射到表单字段。

【表单字段】
{{fieldsList}}

【用户文稿】
{{userText}}

请返回 JSON 格式：
{
  "mapping": {
    "字段标签": "提取的值",
    ...
  },
  "missingFields": ["文稿中缺失的字段标签"],
  "notes": "给用户的提示（可选）"
}

注意：
- mapping 中使用字段的标签作为 key，提取的值作为 value
- 如果文稿中没有对应信息，该字段不要出现在 mapping 中
- select 类型的字段，返回与 option 最接近的值
- missingFields 列出文稿中缺失的必填字段`

export async function extractFillMapping(
  settings: Settings,
  request: FillMappingRequest
): Promise<FillMappingResponse> {
  // 构建字段列表
  const fieldsList = request.fields
    .map((f, i) => {
      let line = `${i + 1}. ${f.llmVerifiedLabel || f.label || f.name || f.id}`
      if (f.type === 'select' && f.options && f.options.length > 0) {
        line += ` [select: ${f.options.slice(0, 10).join(', ')}${f.options.length > 10 ? '...' : ''}]`
      }
      return line
    })
    .join('\n')

  const prompt = FILL_MAPPING_PROMPT
    .replace('{{fieldsList}}', fieldsList)
    .replace('{{userText}}', request.userText)

  const requestBody = {
    model: settings.model || 'Qwen/Qwen2.5-7B-Instruct',
    messages: [
      {
        role: 'user',
        content: prompt
      }
    ],
    temperature: settings.temperature || 0.3,
    response_format: { type: 'json_object' }
  }

  const response = await fetchWithTimeout(
    settings.apiUrl || 'https://api.siliconflow.cn/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${settings.apiKey}`
      },
      body: JSON.stringify(requestBody)
    },
    TIMEOUT_MS
  )

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`LLM API error: ${response.status} - ${errorText}`)
  }

  const data = await response.json()
  const content = data.choices[0]?.message?.content || '{}'

  let parsed: any
  try {
    parsed = JSON.parse(content)
  } catch (e) {
    const jsonMatch = content.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      parsed = JSON.parse(jsonMatch[0])
    } else {
      throw new Error('Failed to parse LLM response as JSON')
    }
  }

  return {
    mapping: parsed.mapping || {},
    missingFields: parsed.missingFields || [],
    notes: parsed.notes
  }
}
```

**Step 2: 在文件顶部添加缺失的类型导入**

在 `import type { Settings, LLMFieldAnalysisRequest, LLMFieldAnalysisResponse } from '../shared/types'` 后添加：

```typescript
import type { Settings, LLMFieldAnalysisRequest, LLMFieldAnalysisResponse, FormField } from '../shared/types'
```

---

## Task 3: 实现 Content Script 填充处理

**Files:**
- 修改: `src/content.ts`

**Step 1: 导入 fillForm 函数**

在文件顶部添加导入：

```typescript
import { fillForm } from './content/filler'
```

**Step 2: 实现 handleFillForm 函数**

替换 `handleFillForm` 函数：

```typescript
function handleFillForm(
  payload: { mapping: Record<string, string>, fields: FormField[] },
  sendResponse: (response: any) => void
) {
  try {
    console.log('Filling form with mapping:', payload.mapping)

    const result = fillForm({
      mapping: payload.mapping,
      fields: payload.fields
    })

    console.log('Fill result:', result)
    sendResponse({
      type: 'FILL_RESULT',
      payload: result
    })
  } catch (error) {
    console.error('Fill form error:', error)
    sendResponse({
      type: 'ERROR',
      payload: { message: String(error) }
    })
  }
}
```

**Step 3: 更新消息监听器中的 FILL_FORM case**

修改 `case 'FILL_FORM':` 调用：

```typescript
case 'FILL_FORM':
  handleFillForm(message.payload, sendResponse)
  return true
```

---

## Task 4: 实现 Background Service Worker 处理逻辑

**Files:**
- 修改: `src/background.ts`

**Step 1: 添加 extractFillMapping 导入**

在文件顶部添加：

```typescript
import { analyzeFieldWithLLM, extractFillMapping } from './llm/openai-client'
```

**Step 2: 实现 handleStartFill 函数**

替换 `handleStartFill` 函数：

```typescript
async function handleStartFill(
  payload: { text: string, fields: FormField[] },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
) {
  try {
    const { text, fields } = payload

    if (!fields || fields.length === 0) {
      sendResponse({ type: 'ERROR', payload: { message: '没有可填充的字段，请先扫描表单' } })
      return
    }

    const result = await chrome.storage.local.get('settings')
    const settings: Settings | null = result.settings || null

    if (!settings?.apiKey) {
      sendResponse({ type: 'ERROR', payload: { message: '请先配置 API Key' } })
      return
    }

    console.log('Extracting fill mapping...')
    const mappingResponse = await extractFillMapping(settings, {
      fields,
      userText: text
    })

    console.log('Mapping response:', mappingResponse)

    // 构建预览数据
    const previewItems: FillPreviewItem[] = fields.map(field => {
      const label = field.llmVerifiedLabel || field.label || field.name || field.id
      const value = mappingResponse.mapping[label] || ''

      let matchFailed = false
      if (field.type === 'select' && value) {
        // 检查 select 是否能匹配
        // 这里暂时标记，实际匹配在填充时进行
        // 如果 options 中没有包含 value，标记为失败
        if (field.options && !field.options.some(opt =>
          opt.toLowerCase().includes(value.toLowerCase()) ||
          value.toLowerCase().includes(opt.toLowerCase())
        )) {
          matchFailed = true
        }
      }

      return {
        field,
        value,
        originalValue: value,
        isDateField: field.type === 'date',
        matchFailed
      }
    })

    sendResponse({
      type: 'FILL_PREVIEW',
      payload: {
        items: previewItems,
        missingFields: mappingResponse.missingFields,
        notes: mappingResponse.notes
      }
    })
  } catch (error) {
    console.error('Start fill error:', error)
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}
```

**Step 3: 实现 handleConfirmFill 函数**

替换 `handleConfirmFill` 函数：

```typescript
async function handleConfirmFill(
  payload: { mapping: Record<string, string>, fields: FormField[] },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
) {
  let tabId = sender.tab?.id
  if (!tabId) {
    const activeTab = await getActiveTab()
    tabId = activeTab?.id
  }
  if (!tabId) {
    sendResponse({ type: 'ERROR', payload: { message: 'No active tab' } })
    return
  }

  try {
    console.log('Confirming fill, sending to content script...')
    const response = await chrome.tabs.sendMessage(tabId, {
      type: 'FILL_FORM',
      payload: {
        mapping: payload.mapping,
        fields: payload.fields
      }
    })

    sendResponse(response)
  } catch (error) {
    console.error('Confirm fill error:', error)
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}
```

**Step 4: 添加 FillPreviewItem 类型导入**

在文件顶部的 import 中添加：

```typescript
import type { Settings, FormField, ScanProgress, FillPreviewItem } from './shared/types'
```

---

## Task 5: 更新消息类型定义

**Files:**
- 修改: `src/shared/messages.ts`

**Step 1: 添加新的消息类型**

查看当前消息类型，确保包含：

```typescript
// 在现有消息类型中添加或确认存在：
| { type: 'START_FILL'; payload: { text: string; fields: FormField[] } }
| { type: 'FILL_PREVIEW'; payload: FillPreview }
| { type: 'CONFIRM_FILL'; payload: { mapping: Record<string, string>; fields: FormField[] } }
| { type: 'FILL_FORM'; payload: { mapping: Record<string, string>; fields: FormField[] } }
| { type: 'FILL_RESULT'; payload: FillResult }
```

---

## Task 6: 更新 UI Hook

**Files:**
- 修改: `src/sidepanel/hooks/useExtension.ts`

**Step 1: 更新 startFill 函数**

修改 `startFill` 函数，传递 fields 参数：

```typescript
const startFill = async (text: string, fields: FormField[]): Promise<any> => {
  setLoading(true)
  clearError()

  const response = await chrome.runtime.sendMessage({
    type: 'START_FILL',
    payload: { text, fields }
  })

  setLoading(false)

  if (response.type === 'ERROR') {
    setError(response.payload.message)
    return null
  }

  return response
}
```

**Step 2: 更新 confirmFill 函数**

```typescript
const confirmFill = async (mapping: Record<string, string>, fields: FormField[]): Promise<any> => {
  setLoading(true)
  clearError()

  const response = await chrome.runtime.sendMessage({
    type: 'CONFIRM_FILL',
    payload: { mapping, fields }
  })

  setLoading(false)

  if (response.type === 'ERROR') {
    setError(response.payload.message)
    return null
  }

  return response
}
```

---

## Task 7: 更新 App.tsx 传递字段数据

**Files:**
- 修改: `src/sidepanel/App.tsx`

**Step 1: 修改 handleStartFill**

在 `handleStartFill` 中传递 `extractedFields`：

```typescript
const handleStartFill = async () => {
  console.log('handleStartFill clicked')
  setFillPreview(null)
  setFillResult(null)

  if (extractedFields.length === 0) {
    setError('请先扫描表单')
    return
  }

  const response = await startFill(userText, extractedFields)
  console.log('startFill response:', response)

  if (response && response.type === 'FILL_PREVIEW') {
    setFillPreview(response.payload)
  }
}
```

**Step 2: 修改 handleConfirmFill**

传递 fields 给 confirmFill：

```typescript
const handleConfirmFill = async (mapping: FillMapping) => {
  console.log('handleConfirmFill clicked, mapping:', mapping)
  const response = await confirmFill(mapping, extractedFields)
  console.log('confirmFill response:', response)
  if (response && response.type === 'FILL_RESULT') {
    setFillResult(response.payload)
    setFillPreview(null)
  }
}
```

---

## Task 8: 更新 FillPreviewPanel 组件

**Files:**
- 修改: `src/sidepanel/components/FillPreviewPanel.tsx`

**Step 1: 确认组件能处理 matchFailed 字段**

检查 FillPreviewItem 类型是否包含 `matchFailed` 字段，如有需要更新类型定义和 UI 显示逻辑。

在预览面板中，对于 `matchFailed: true` 的字段显示红色警告。

---

## Task 9: 构建测试

**Files:**
- 无需创建文件

**Step 1: 运行构建**

运行: `npm run build`

预期: 构建成功，无 TypeScript 错误

**Step 2: 检查 dist 目录**

运行: `ls dist/src/`

预期: 包含 background.js, content.js, sidepanel.html 等

---

## Phase 检查点

完成以上任务后，验证：

1. `npm run build` 成功
2. 可以在 Chrome 中重新加载插件
3. 扫描表单 → 输入文稿 → 点击"开始填充" → 显示预览
4. 确认填充 → text 字段正确填入 → select 字段正确匹配或跳过
5. 显示填充结果
