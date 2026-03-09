# Table Automation Chrome Extension 实施计划 (续)

---

## Phase 2: 通信链路搭建

### Task 12: 创建共享类型定义

**文件:**
- 创建: `src/shared/types.ts`
- 创建: `src/shared/messages.ts`

**Step 1: 创建 src/shared/types.ts**

```typescript
// 表单字段定义
export interface FormField {
  id: string
  name?: string
  type: 'text' | 'email' | 'password' | 'textarea' |
        'select' | 'radio' | 'checkbox' | 'date' | 'number' | 'tel' | 'url'
  label?: string
  placeholder?: string
  ariaLabel?: string
  selector: string
  isRequired: boolean
  isVisible: boolean
  isDisabled: boolean
  options?: string[]
}

// 填充映射
export interface FillMapping {
  [fieldSelector: string]: string | string[] | boolean
}

// LLM 请求/响应
export interface LLMPrompt {
  formStructure: FormField[]
  userText: string
}

export interface LLMResponse {
  mapping: FillMapping
  missingFields?: string[]
  notes?: string
}

// 设置
export interface Settings {
  provider: 'openai' | 'anthropic' | 'custom'
  apiKey: string
  apiUrl?: string
  model?: string
  temperature?: number
}

// 填充结果
export interface FillResult {
  success: boolean
  filledFields: number
  totalFields: number
  errors: Array<{
    field?: string
    message: string
  }>
  missingFields?: string[]
  userNotes?: string
}
```

**Step 2: 创建 src/shared/messages.ts**

```typescript
import type { FormField, FillMapping, Settings, FillResult, LLMResponse } from './types'

// 消息类型
export type Message =
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'START_FILL'; payload: { text: string } }
  | { type: 'EXTRACT_FORM' }
  | { type: 'FORM_STRUCTURE'; payload: FormField[] }
  | { type: 'FILL_FORM'; payload: FillMapping }
  | { type: 'FILL_RESULT'; payload: FillResult }
  | { type: 'LLM_RESPONSE'; payload: LLMResponse }
  | { type: 'GET_SETTINGS' }
  | { type: 'SETTINGS_RESPONSE'; payload: Settings | null }
  | { type: 'SAVE_SETTINGS'; payload: Settings }
  | { type: 'ERROR'; payload: { message: string } }
  | { type: 'PROGRESS'; payload: { step: string; percent?: number } }
```

---

### Task 13: 创建通信工具函数

**文件:**
- 创建: `src/shared/messaging.ts`

**Step 1: 创建 src/shared/messaging.ts**

```typescript
import type { Message } from './messages'

// 发送消息到 Background
export function sendMessageToBackground(message: Message): Promise<any> {
  return chrome.runtime.sendMessage(message)
}

// 发送消息到 Content Script (需要 tabId)
export function sendMessageToContentScript(tabId: number, message: Message): Promise<any> {
  return chrome.tabs.sendMessage(tabId, message)
}

// 获取当前活动 tab
export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab || null
}
```

---

### Task 14: 更新 Background 支持消息路由

**文件:**
- 修改: `src/background.ts`

**Step 1: 重写 src/background.ts**

```typescript
import type { Message } from './shared/messages'

console.log('Background Service Worker loaded')

// 点击插件图标打开 Side Panel
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id) {
    await chrome.sidePanel.open({ tabId: tab.id })
  }
})

// 默认在所有站点启用 Side Panel
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error))

// 消息路由
chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  console.log('Background received message:', message.type)

  switch (message.type) {
    case 'PING':
      sendResponse({ type: 'PONG' })
      break

    case 'GET_SETTINGS':
      handleGetSettings(sendResponse)
      return true // 异步响应

    case 'SAVE_SETTINGS':
      handleSaveSettings(message.payload, sendResponse)
      return true // 异步响应

    case 'START_FILL':
      handleStartFill(message.payload, sender.tab?.id, sendResponse)
      return true // 异步响应

    default:
      // 转发消息到 Content Script
      if (sender.tab?.id) {
        chrome.tabs.sendMessage(sender.tab.id, message).then(sendResponse)
        return true
      }
  }
})

// 获取设置
async function handleGetSettings(sendResponse: (response: any) => void) {
  try {
    const result = await chrome.storage.local.get('settings')
    sendResponse({ type: 'SETTINGS_RESPONSE', payload: result.settings || null })
  } catch (error) {
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

// 保存设置
async function handleSaveSettings(settings: any, sendResponse: (response: any) => void) {
  try {
    await chrome.storage.local.set({ settings })
    sendResponse({ success: true })
  } catch (error) {
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

// 处理开始填充
async function handleStartFill(
  payload: { text: string },
  tabId: number | undefined,
  sendResponse: (response: any) => void
) {
  if (!tabId) {
    sendResponse({ type: 'ERROR', payload: { message: 'No active tab' } })
    return
  }

  // 这个函数目前只是转发，后续 Phase 4 会完善
  try {
    // 先告诉 Content Script 提取表单
    const formResponse = await chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_FORM' })
    sendResponse(formResponse)
  } catch (error) {
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}
```

---

### Task 15: 更新 Content Script 支持消息

**文件:**
- 修改: `src/content.ts`

**Step 1: 重写 src/content.ts**

```typescript
import type { Message } from './shared/messages'

console.log('Content Script loaded - Table Automation')

// 监听来自 Background 的消息
chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  console.log('Content Script received message:', message.type)

  switch (message.type) {
    case 'PING':
      sendResponse({ type: 'PONG' })
      break

    case 'EXTRACT_FORM':
      handleExtractForm(sendResponse)
      return true // 异步响应

    case 'FILL_FORM':
      handleFillForm(message.payload, sendResponse)
      return true // 异步响应

    default:
      sendResponse({ type: 'ERROR', payload: { message: 'Unknown message type' } })
  }
})

// 提取表单（目前返回空数组，Phase 3 完善）
function handleExtractForm(sendResponse: (response: any) => void) {
  console.log('Extracting form structure...')
  sendResponse({
    type: 'FORM_STRUCTURE',
    payload: [] // 占位
  })
}

// 填充表单（目前占位，Phase 5 完善）
function handleFillForm(mapping: any, sendResponse: (response: any) => void) {
  console.log('Filling form with mapping:', mapping)
  sendResponse({
    type: 'FILL_RESULT',
    payload: {
      success: true,
      filledFields: 0,
      totalFields: 0,
      errors: []
    }
  })
}
```

---

### Task 16: 创建 Extension Hook for React

**文件:**
- 创建: `src/sidepanel/hooks/useExtension.ts`

**Step 1: 创建 src/sidepanel/hooks/useExtension.ts**

```typescript
import { useState, useCallback, useEffect } from 'react'
import type { Message } from '../../shared/messages'
import type { Settings } from '../../shared/types'

export function useExtension() {
  const [isConnected, setIsConnected] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 测试连接
  const ping = useCallback(async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'PING' })
      setIsConnected(response.type === 'PONG')
      return response.type === 'PONG'
    } catch {
      setIsConnected(false)
      return false
    }
  }, [])

  // 获取设置
  const loadSettings = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' })
      if (response.type === 'SETTINGS_RESPONSE') {
        setSettings(response.payload)
      } else if (response.type === 'ERROR') {
        setError(response.payload.message)
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  // 保存设置
  const saveSettings = useCallback(async (newSettings: Settings) => {
    try {
      setLoading(true)
      setError(null)
      const response = await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        payload: newSettings
      })
      if (response.success) {
        setSettings(newSettings)
      } else if (response.type === 'ERROR') {
        setError(response.payload.message)
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  // 开始填充
  const startFill = useCallback(async (text: string) => {
    try {
      setLoading(true)
      setError(null)
      const response = await chrome.runtime.sendMessage({
        type: 'START_FILL',
        payload: { text }
      })
      return response
    } catch (err) {
      setError(String(err))
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  // 初始化时检查连接
  useEffect(() => {
    ping()
    loadSettings()
  }, [ping, loadSettings])

  return {
    isConnected,
    settings,
    loading,
    error,
    ping,
    loadSettings,
    saveSettings,
    startFill,
    clearError: () => setError(null)
  }
}
```

---

### Task 17: 更新 UI 显示连接状态

**文件:**
- 修改: `src/sidepanel/App.tsx`

**Step 1: 重写 src/sidepanel/App.tsx**

```typescript
import { useExtension } from './hooks/useExtension'

function App() {
  const { isConnected, loading, error, clearError } = useExtension()

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-800">Table Automation</h1>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
          <span className="text-sm text-gray-600">
            {isConnected ? '已连接' : '未连接'}
          </span>
        </div>
      </div>

      {loading && (
        <div className="bg-blue-50 text-blue-700 p-3 rounded mb-4">
          加载中...
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-700 p-3 rounded mb-4">
          <div className="flex justify-between items-center">
            <span>{error}</span>
            <button onClick={clearError} className="text-red-500 hover:text-red-700">
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg p-4 shadow">
        <p className="text-gray-600 mb-4">通信链路测试成功！</p>
        <div className="text-sm text-gray-500">
          <p>✓ Side Panel 正常</p>
          <p>✓ Background 正常</p>
          <p>✓ Content Script 正常</p>
        </div>
      </div>
    </div>
  )
}

export default App
```

---

## Phase 2 检查点

完成以上任务后，验证:
1. `npm run build` 成功
2. 重新加载插件
3. Side Panel 显示连接状态（绿色圆点）
4. 没有错误信息

---

## Phase 3: 表单感知 (Form Extraction)

### Task 18: 创建 DOM 工具函数

**文件:**
- 创建: `src/content/dom-utils.ts`

**Step 1: 创建 src/content/dom-utils.ts**

```typescript
// 检查元素是否可见
export function isElementVisible(element: HTMLElement): boolean {
  // 检查 display: none
  if (element.offsetParent === null) {
    return false
  }

  // 检查 visibility: hidden 或 opacity: 0
  const style = window.getComputedStyle(element)
  if (style.visibility === 'hidden' || style.opacity === '0') {
    return false
  }

  // 检查尺寸
  const rect = element.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) {
    return false
  }

  return true
}

// 获取元素的唯一 CSS 选择器
export function getUniqueSelector(element: HTMLElement): string {
  if (element.id) {
    return `#${element.id}`
  }

  const path: string[] = []
  let current: HTMLElement | null = element

  while (current && current !== document.body) {
    let selector = current.tagName.toLowerCase()

    if (current.id) {
      selector += `#${current.id}`
      path.unshift(selector)
      break
    }

    // 添加 nth-child 索引
    const parent = current.parentElement
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        child => child.tagName === current.tagName
      )
      if (siblings.length > 1) {
        const index = siblings.indexOf(current) + 1
        selector += `:nth-child(${index})`
      }
    }

    path.unshift(selector)
    current = current.parentElement
  }

  return path.join(' > ')
}

// 获取与表单元素关联的 label 文本
export function getLabelText(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string | null {
  // 方法 1: 检查 id 对应的 label
  if (element.id) {
    const label = document.querySelector(`label[for="${element.id}"]`)
    if (label && label.textContent) {
      return label.textContent.trim()
    }
  }

  // 方法 2: 检查父元素中的 label
  let parent: HTMLElement | null = element.parentElement
  for (let i = 0; i < 3 && parent; i++) {
    const label = parent.querySelector('label')
    if (label && label.textContent) {
      const text = label.textContent.trim()
      if (text.length > 0) {
        return text
      }
    }
    parent = parent.parentElement
  }

  // 方法 3: 检查 aria-label
  if (element.getAttribute('aria-label')) {
    return element.getAttribute('aria-label')
  }

  // 方法 4: 检查 placeholder
  if ('placeholder' in element && element.placeholder) {
    return element.placeholder
  }

  return null
}

// 获取 select 的 options
export function getSelectOptions(select: HTMLSelectElement): string[] {
  return Array.from(select.options)
    .map(option => option.textContent || option.value)
    .filter(text => text.length > 0)
}
```

---

### Task 19: 创建表单提取器

**文件:**
- 创建: `src/content/extractor.ts`

**Step 1: 创建 src/content/extractor.ts**

```typescript
import type { FormField } from '../shared/types'
import { isElementVisible, getUniqueSelector, getLabelText, getSelectOptions } from './dom-utils'

// 支持的输入类型
const supportedInputTypes = [
  'text', 'email', 'password', 'tel', 'url', 'number',
  'search', 'date', 'datetime-local', 'month', 'week', 'time'
]

// 提取单个表单字段
function extractInputField(input: HTMLInputElement): FormField | null {
  const type = input.type.toLowerCase()

  // 跳过不支持的类型
  if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') {
    return null
  }

  if (!supportedInputTypes.includes(type) && type !== 'radio' && type !== 'checkbox') {
    return null
  }

  if (!isElementVisible(input)) {
    return null
  }

  // 对于 radio/checkbox，只处理有 name 的，且只处理一次
  if ((type === 'radio' || type === 'checkbox') && input.name) {
    // 检查是否已经处理过这个 name
    // 这里简化处理，后续可以优化
  }

  const field: FormField = {
    id: input.id || `field-${Math.random().toString(36).substr(2, 9)}`,
    name: input.name || undefined,
    type: type as any,
    label: getLabelText(input),
    placeholder: input.placeholder || undefined,
    ariaLabel: input.getAttribute('aria-label') || undefined,
    selector: getUniqueSelector(input),
    isRequired: input.required,
    isVisible: true,
    isDisabled: input.disabled
  }

  return field
}

// 提取 textarea
function extractTextareaField(textarea: HTMLTextAreaElement): FormField | null {
  if (!isElementVisible(textarea)) {
    return null
  }

  return {
    id: textarea.id || `field-${Math.random().toString(36).substr(2, 9)}`,
    name: textarea.name || undefined,
    type: 'textarea',
    label: getLabelText(textarea),
    placeholder: textarea.placeholder || undefined,
    ariaLabel: textarea.getAttribute('aria-label') || undefined,
    selector: getUniqueSelector(textarea),
    isRequired: textarea.required,
    isVisible: true,
    isDisabled: textarea.disabled
  }
}

// 提取 select
function extractSelectField(select: HTMLSelectElement): FormField | null {
  if (!isElementVisible(select)) {
    return null
  }

  return {
    id: select.id || `field-${Math.random().toString(36).substr(2, 9)}`,
    name: select.name || undefined,
    type: 'select',
    label: getLabelText(select),
    placeholder: undefined,
    ariaLabel: select.getAttribute('aria-label') || undefined,
    selector: getUniqueSelector(select),
    isRequired: select.required,
    isVisible: true,
    isDisabled: select.disabled,
    options: getSelectOptions(select)
  }
}

// 主提取函数
export function extractFormStructure(): FormField[] {
  const fields: FormField[] = []
  const seenSelectors = new Set<string>()

  // 提取 input
  const inputs = document.querySelectorAll<HTMLInputElement>('input')
  inputs.forEach(input => {
    const field = extractInputField(input)
    if (field && !seenSelectors.has(field.selector)) {
      seenSelectors.add(field.selector)
      fields.push(field)
    }
  })

  // 提取 textarea
  const textareas = document.querySelectorAll<HTMLTextAreaElement>('textarea')
  textareas.forEach(textarea => {
    const field = extractTextareaField(textarea)
    if (field && !seenSelectors.has(field.selector)) {
      seenSelectors.add(field.selector)
      fields.push(field)
    }
  })

  // 提取 select
  const selects = document.querySelectorAll<HTMLSelectElement>('select')
  selects.forEach(select => {
    const field = extractSelectField(select)
    if (field && !seenSelectors.has(field.selector)) {
      seenSelectors.add(field.selector)
      fields.push(field)
    }
  })

  console.log(`Extracted ${fields.length} form fields:`, fields)
  return fields
}
```

---

### Task 20: 更新 Content Script 使用提取器

**文件:**
- 修改: `src/content.ts`

**Step 1: 重写 src/content.ts**

```typescript
import type { Message } from './shared/messages'
import { extractFormStructure } from './content/extractor'

console.log('Content Script loaded - Table Automation')

// 监听来自 Background 的消息
chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  console.log('Content Script received message:', message.type)

  switch (message.type) {
    case 'PING':
      sendResponse({ type: 'PONG' })
      break

    case 'EXTRACT_FORM':
      handleExtractForm(sendResponse)
      return true // 异步响应

    case 'FILL_FORM':
      handleFillForm(message.payload, sendResponse)
      return true // 异步响应

    default:
      sendResponse({ type: 'ERROR', payload: { message: 'Unknown message type' } })
  }
})

// 提取表单
function handleExtractForm(sendResponse: (response: any) => void) {
  try {
    console.log('Extracting form structure...')
    const fields = extractFormStructure()
    sendResponse({
      type: 'FORM_STRUCTURE',
      payload: fields
    })
  } catch (error) {
    console.error('Error extracting form:', error)
    sendResponse({
      type: 'ERROR',
      payload: { message: String(error) }
    })
  }
}

// 填充表单（目前占位，Phase 5 完善）
function handleFillForm(mapping: any, sendResponse: (response: any) => void) {
  console.log('Filling form with mapping:', mapping)
  sendResponse({
    type: 'FILL_RESULT',
    payload: {
      success: true,
      filledFields: 0,
      totalFields: 0,
      errors: []
    }
  })
}
```

---

### Task 21: 更新 UI 显示提取的表单

**文件:**
- 修改: `src/sidepanel/App.tsx`

**Step 1: 更新 src/sidepanel/App.tsx**

```typescript
import { useState } from 'react'
import { useExtension } from './hooks/useExtension'
import type { FormField } from '../shared/types'

function App() {
  const [userText, setUserText] = useState('')
  const [extractedFields, setExtractedFields] = useState<FormField[]>([])
  const { isConnected, loading, error, clearError, startFill } = useExtension()

  const handleExtract = async () => {
    const response = await startFill('') // 空文本，仅提取表单
    if (response && response.type === 'FORM_STRUCTURE') {
      setExtractedFields(response.payload)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-800">Table Automation</h1>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
          <span className="text-sm text-gray-600">
            {isConnected ? '已连接' : '未连接'}
          </span>
        </div>
      </div>

      {loading && (
        <div className="bg-blue-50 text-blue-700 p-3 rounded mb-4">
          加载中...
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-700 p-3 rounded mb-4">
          <div className="flex justify-between items-center">
            <span>{error}</span>
            <button onClick={clearError} className="text-red-500 hover:text-red-700">
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {/* 文稿输入 */}
        <div className="bg-white rounded-lg p-4 shadow">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            输入文稿
          </label>
          <textarea
            value={userText}
            onChange={(e) => setUserText(e.target.value)}
            className="w-full h-32 p-3 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="请粘贴您的文稿内容..."
          />
        </div>

        {/* 操作按钮 */}
        <div className="flex gap-3">
          <button
            onClick={handleExtract}
            disabled={loading}
            className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            提取表单
          </button>
          <button
            disabled={loading || !userText}
            className="flex-1 bg-green-600 text-white py-2 px-4 rounded-md hover:bg-green-700 disabled:opacity-50"
          >
            开始填充
          </button>
        </div>

        {/* 提取的表单字段 */}
        {extractedFields.length > 0 && (
          <div className="bg-white rounded-lg p-4 shadow">
            <h3 className="text-sm font-medium text-gray-700 mb-3">
              发现 {extractedFields.length} 个表单字段
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {extractedFields.map((field, index) => (
                <div key={index} className="flex items-center gap-3 text-sm p-2 bg-gray-50 rounded">
                  <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs">
                    {field.type}
                  </span>
                  <span className="flex-1 text-gray-700">
                    {field.label || field.name || field.id}
                  </span>
                  {field.isRequired && (
                    <span className="text-red-500 text-xs">*必填</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default App
```

---

## Phase 3 检查点

完成以上任务后，验证:
1. `npm run build` 成功
2. 重新加载插件
3. 打开一个有表单的网页（如 Google 登录页、注册页等）
4. 点击"提取表单"按钮
5. 查看是否正确显示了表单字段列表

---

(未完待续 - 后续 Phase 请见实施计划第三部分)
