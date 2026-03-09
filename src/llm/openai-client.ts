import type { Settings, LLMFieldAnalysisRequest, LLMFieldAnalysisResponse, FormField, LLMBatchAnalysisRequest, LLMBatchAnalysisResponse } from '../shared/types'

// 超时时间（毫秒）
const TIMEOUT_MS = 30000
const BATCH_TIMEOUT_MS = 120000  // 批量分析给更长超时时间

const FIELD_ANALYSIS_PROMPT = `你是一个专业的表单字段分析师。你的任务是从提供的 HTML 上下文中，精准识别目标表单元素的标签信息。

【重要】请仔细按以下步骤分析：

## 第一步：定位目标元素
在 HTML 中找到标记为 "<!-- TARGET ELEMENT -->" 的部分，这是我们要分析的表单元素。

## 第二步：全面搜索标签信息
请按优先级顺序查找该表单字段的标签：

1. **查找关联的 label 元素**
   - 检查是否有 <label for="元素id"> 这样的标签
   - 检查是否有 <label> 包裹着该元素
   - label 的文本内容就是标签

2. **检查元素自身属性**
   - aria-label 属性的值
   - placeholder 属性的值
   - title 属性的值
   - name 属性的值
   - id 属性的值

3. **检查周围的文本**
   - 元素前面的文本节点
   - 元素后面的文本节点
   - 前面兄弟元素中的文本
   - 后面兄弟元素中的文本
   - 父元素中除目标元素外的文本

4. **查找占位标签**
   - 任何看起来像字段名的文本，如"姓名："、"Email"、"密码"等

## 第三步：确定字段类型
根据目标元素的 tagName 和 type 属性确定：
- input type="text" → "text"
- input type="email" → "email"
- input type="password" → "password"
- input type="number" → "number"
- input type="tel" → "tel"
- input type="url" → "url"
- input type="date" → "date"
- textarea → "textarea"
- select → "select"
- input type="checkbox" → "checkbox"
- input type="radio" → "radio"

**特殊处理：自定义下拉框**
如果目标元素是 input，但满足以下条件之一，应识别为 "select" 类型：
1. input 在 class 包含 "combobox" 的容器内（如 custom-combobox）
2. input 附近（前面兄弟元素或父元素前面）存在 <select> 元素
3. input 具有 autocomplete 相关的 class（如 ui-autocomplete-input）
这种情况下：
- fieldType 设为 "select"
- 从附近的 <select> 元素中提取 options
- 从 <select> 的 cname、name 或 id 属性提取标签

## 第四步：提取 select 选项（仅当是 select 时）
如果是 select 元素，提取所有 option 的文本内容。

---

【HTML 上下文】
{{htmlContext}}

【目标元素类型】
{{elementType}}

---

请返回 JSON 格式：
{
  "label": "找到的最准确的标签文本",
  "fieldType": "text",
  "confidence": "high",
  "options": ["选项1", "选项2"],
  "reasoning": "说明你是从哪里找到这个标签的"
}

注意：
- confidence：high（找到明确 label）、medium（用 placeholder/name）、low（猜测的）
- options 仅在 fieldType 是 select 或 radio 时需要
- 如果经过全面搜索仍无法找到可靠的标签，请将 label 设置为 "unknown"
- 除非没有其他可靠选项，否则不以"请选择"，"请输入"这种缺乏意义的文本作为标签.
- 如果发现多个可能的标签，选择最接近、最相关的那个
`

// 批量分析 prompt - 简洁版本
const BATCH_ANALYSIS_PROMPT = `你是表单字段分析专家。请分析以下 {{totalCount}} 个表单字段，提取每个字段的标签信息。

【字段列表】
{{fieldsList}}

【输出要求】
1. 返回严格的 JSON 格式，不要添加任何额外文字
2. 必须为每个字段(index 0 到 {{lastIndex}})都返回结果，一个都不能少
3. label 提取优先级：label标签 > aria-label > placeholder > name > id > 附近描述文本
4. select 类型必须提取 options 数组

【特殊识别：自定义下拉框】
如果 input 满足以下条件，应识别为 select 类型：
- input 在 class 包含 "combobox" 的容器内
- 或 input 附近存在 <select> 元素
- 或 input 有 autocomplete 相关 class（如 ui-autocomplete-input）
此时从附近的 <select> 提取 options 和标签（cname/name 属性）。

【输出格式】返回一个 JSON 对象，包含 fields 数组：
{
  "fields": [
    {"index": 0, "label": "提取的标签", "fieldType": "text", "confidence": "high", "options": []},
    {"index": 1, "label": "另一个标签", "fieldType": "select", "confidence": "high", "options": ["选项1", "选项2"]}
  ]
}

字段说明：
- index: 必须与输入顺序完全一致 (0, 1, 2...)
- label: 提取的标签文本，找不到填 "unknown"
- fieldType: text/email/password/number/tel/url/date/textarea/select/checkbox/radio
- confidence: high(有明确label) / medium(用placeholder/name) / low(猜测)
- options: 仅 select/radio 需要，其他类型填空数组 []`

// 带超时的 fetch
async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeout: number
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => {
    console.log(`Request timeout after ${timeout}ms, aborting...`)
    controller.abort()
  }, timeout)

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    })
    return response
  } finally {
    clearTimeout(timeoutId)
  }
}

export async function analyzeFieldWithLLM(
  settings: Settings,
  request: LLMFieldAnalysisRequest
): Promise<LLMFieldAnalysisResponse> {
  try {
    const prompt = FIELD_ANALYSIS_PROMPT
      .replace('{{htmlContext}}', request.htmlContext)
      .replace('{{elementType}}', request.elementType)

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
      success: true,
      label: parsed.label || '',
      fieldType: parsed.fieldType || 'text',
      confidence: parsed.confidence || 'medium',
      options: parsed.options,
      reasoning: parsed.reasoning
    }
  } catch (error: any) {
    console.error('LLM analysis error:', error)

    // 检查是否是超时错误
    const isTimeout = error.name === 'AbortError'

    return {
      success: false,
      label: '',
      fieldType: 'text',
      confidence: 'low',
      error: isTimeout ? '验证超时 (30秒)' : String(error)
    }
  }
}

// 批量分析结果字段类型
type BatchResultField = {
  index: number
  label: string
  fieldType: string
  confidence: 'high' | 'medium' | 'low'
  reasoning?: string
  options?: string[]
}

// 批量分析多个字段
export async function analyzeFieldsBatch(
  settings: Settings,
  request: LLMBatchAnalysisRequest
): Promise<LLMBatchAnalysisResponse> {
  console.log(`Starting batch analysis for ${request.fields.length} fields...`)

  try {
    // 构建字段列表 - 使用本地索引，结果返回后映射回全局 index
    const fieldsList = request.fields.map((f, i) => {
      return `[${i}] ${f.elementType}\n${f.htmlContext}`
    }).join('\n\n')

    const prompt = BATCH_ANALYSIS_PROMPT
      .replace(/\{\{totalCount\}\}/g, String(request.fields.length))
      .replace(/\{\{lastIndex\}\}/g, String(request.fields.length - 1))
      .replace('{{fieldsList}}', fieldsList)

    console.log('===== BATCH PROMPT =====')
    console.log(`Prompt length: ${prompt.length} characters`)
    console.log(prompt.substring(0, 2000) + (prompt.length > 2000 ? '...(truncated)' : ''))
    console.log('=========================')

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

    console.log(`Sending request to: ${settings.apiUrl || 'https://api.siliconflow.cn/v1/chat/completions'}`)
    console.log(`Request body size: ${JSON.stringify(requestBody).length} bytes`)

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
      BATCH_TIMEOUT_MS
    )

    console.log(`Response status: ${response.status}`)

    if (!response.ok) {
      const errorText = await response.text()
      console.error('API error response:', errorText)
      throw new Error(`LLM API error: ${response.status} - ${errorText}`)
    }

    const data = await response.json()
    const content = data.choices[0]?.message?.content || '{}'

    // 打印完整的 LLM 响应
    console.log('===== BATCH LLM RESPONSE =====')
    console.log('Full API response:', JSON.stringify(data, null, 2))
    console.log('------------------------------')
    console.log('Content string:', content)
    console.log('================================')

    let parsed: any
    try {
      parsed = JSON.parse(content)
    } catch (e) {
      console.error('JSON parse error:', e)
      const jsonMatch = content.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0])
      } else {
        throw new Error('Failed to parse LLM response as JSON')
      }
    }

    console.log('Parsed result:', JSON.stringify(parsed, null, 2))

    // 映射本地索引结果回全局索引
    const fields = parsed.fields || []
    const resultFields: BatchResultField[] = []

    for (let i = 0; i < request.fields.length; i++) {
      const globalIndex = request.fields[i].index
      const found = fields.find((f: any) => f.index === i)
      if (found) {
        resultFields.push({
          index: globalIndex,
          label: found.label || 'unknown',
          fieldType: found.fieldType || request.fields[i].elementType,
          confidence: (found.confidence as 'high' | 'medium' | 'low') || 'low',
          options: (found.options && found.options.length > 0) ? found.options : undefined
        })
      } else {
        resultFields.push({
          index: globalIndex,
          label: 'unknown',
          fieldType: request.fields[i].elementType,
          confidence: 'low',
          options: []
        })
      }
    }

    console.log('Final result fields:', JSON.stringify(resultFields, null, 2))

    return {
      success: true,
      fields: resultFields
    }
  } catch (error: any) {
    console.error('LLM batch analysis error:', error)
    console.error('Error name:', error.name)
    console.error('Error message:', error.message)

    const isTimeout = error.name === 'AbortError'

    return {
      success: false,
      fields: [],
      error: isTimeout ? `批量验证超时 (${BATCH_TIMEOUT_MS/1000}秒)，字段可能过多，请尝试使用"依次执行"模式` : String(error)
    }
  }
}


// ============ 填充映射提取 ============

interface FillMappingRequest {
  fields: FormField[]
  userText: string
}

export interface FillMappingResponse {
  mapping: Record<string, string>  // label -> value
  missingFields: string[]
  notes?: string
}

// 进度回调类型
export interface FillMappingProgress {
  current: number
  total: number
  currentLabel?: string
}

export type FillProgressCallback = (progress: FillMappingProgress) => void

const FILL_MAPPING_PROMPT = `你是表单填写助手。根据用户文稿，提取信息并映射到表单字段。

【重要说明】
- 字段列表中每行开头的 [数字] 是该字段的唯一标识
- 即使多个字段有相同的标签（如多个"姓名"），它们可能需要不同的值
- 请根据文稿内容，为每个字段分配适当的值
- 如果文稿中有多条记录（如多个人名），请按顺序分配给同名字段

【表单字段】
{{fieldsList}}

【用户文稿】
{{userText}}

请返回 JSON 格式：
{
  "mapping": {
    "字段索引": "提取的值",
    ...
  },
  "missingFields": ["文稿中缺失的字段标签"],
  "notes": "给用户的提示（可选）"
}

注意：
- mapping 中必须使用字段开头的 [数字] 作为 key，如 "0"、"1"、"2"
- 每个字段都应该有独立的映射，即使标签相同
- 如果文稿中没有对应信息，该字段不要出现在 mapping 中
- select 类型的字段，返回与 option 最接近的值
- missingFields 列出文稿中缺失的必填字段（使用标签名）`

// 单批次填充映射提取
async function extractFillMappingBatch(
  settings: Settings,
  fields: FormField[],
  userText: string,
  startIndex: number  // 全局起始索引
): Promise<{ mapping: Record<string, string>, missingFields: string[], notes?: string }> {
  // 构建字段列表 - 使用全局索引
  const fieldsList = fields
    .map((f, i) => {
      const globalIndex = startIndex + i
      const label = f.llmVerifiedLabel || f.label || f.name || f.id
      let line = `[${globalIndex}] ${label}`
      const fieldType = f.llmFieldType || f.type
      if (fieldType === 'select' && f.options && f.options.length > 0) {
        line += ` [select: ${f.options.slice(0, 10).join(', ')}${f.options.length > 10 ? '...' : ''}]`
      }
      return line
    })
    .join('\n')

  const prompt = FILL_MAPPING_PROMPT
    .replace('{{fieldsList}}', fieldsList)
    .replace('{{userText}}', userText)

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

  console.log(`[Fill Mapping] Batch starting at index ${startIndex}: ${fields.length} fields`)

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
    BATCH_TIMEOUT_MS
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

export async function extractFillMapping(
  settings: Settings,
  request: FillMappingRequest,
  mode: 'batch' | 'full' = 'batch',
  onProgress?: FillProgressCallback
): Promise<FillMappingResponse> {
  const BATCH_SIZE = 10
  const fields = request.fields
  const userText = request.userText

  // 全量模式：一次性处理所有字段
  if (mode === 'full') {
    console.log(`extractFillMapping: full mode, ${fields.length} fields`)

    if (onProgress) {
      onProgress({
        current: 1,
        total: 1,
        currentLabel: `填充预览 (全量模式)`
      })
    }

    try {
      // 全量模式下起始索引为 0
      const result = await extractFillMappingBatch(settings, fields, userText, 0)
      return result
    } catch (error) {
      console.error('Full mode failed:', error)
      return { mapping: {}, missingFields: [] }
    }
  }

  // 批量模式：分批处理
  const allMapping: Record<string, string> = {}
  const allMissingFields: string[] = []
  const totalBatches = Math.ceil(fields.length / BATCH_SIZE)

  console.log(`extractFillMapping: batch mode, ${fields.length} fields, ${totalBatches} batches`)

  for (let batchNum = 0; batchNum < totalBatches; batchNum++) {
    const start = batchNum * BATCH_SIZE
    const end = Math.min(start + BATCH_SIZE, fields.length)
    const batch = fields.slice(start, end)

    // 发送进度
    if (onProgress) {
      onProgress({
        current: batchNum + 1,
        total: totalBatches,
        currentLabel: `填充预览 (${batchNum + 1}/${totalBatches})`
      })
    }

    console.log(`Processing batch ${batchNum + 1}/${totalBatches}, indices ${start}-${end - 1}...`)

    try {
      // 传递全局起始索引
      const batchResult = await extractFillMappingBatch(settings, batch, userText, start)
      Object.assign(allMapping, batchResult.mapping)
      allMissingFields.push(...batchResult.missingFields)
    } catch (error) {
      console.error(`Batch ${batchNum + 1} failed:`, error)
    }
  }

  return {
    mapping: allMapping,
    missingFields: allMissingFields
  }
}
