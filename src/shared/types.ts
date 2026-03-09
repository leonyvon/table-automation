// 扫描模式
export type ScanMode = 'sequential' | 'batch'

// 填充模式
export type FillMode = 'batch' | 'full'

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
  contextHTML?: string
  llmVerifiedLabel?: string
  llmFieldType?: string
  position?: {
    x: number
    y: number
  }
  isUserEdited?: boolean
  // LLM 分析结果
  llmConfidence?: 'high' | 'medium' | 'low'
  llmReasoning?: string
  // 验证失败标记
  llmVerificationFailed?: boolean
}

// 填充映射
export interface FillMapping {
  [fieldSelector: string]: string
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

// LLM 字段验证响应
export interface LLMFieldVerification {
  verifiedFields: Array<{
    selector: string
    label: string
    confidence: 'high' | 'medium' | 'low'
    notes?: string
  }>
  error?: string
}

// 填充预览项
export interface FillPreviewItem {
  field: FormField
  value: string
  originalValue: string
  isDateField?: boolean
  dateOptions?: string[]
  matchFailed?: boolean
}

// 填充预览结果
export interface FillPreview {
  items: FillPreviewItem[]
  missingFields: string[]
  notes?: string
}

// 设置
export interface Settings {
  provider: 'openai' | 'anthropic' | 'custom'
  apiKey: string
  apiUrl?: string
  model?: string
  temperature?: number
  scanMode?: ScanMode
}

// 填充结果
export interface FillResult {
  success: boolean
  filledFields: number
  totalFields: number
  errors: Array<{
    selector: string
    error: string
  }>
}

// LLM 单个字段分析请求
export interface LLMFieldAnalysisRequest {
  fieldIndex: number
  totalFields: number
  htmlContext: string
  elementType: string
}

// LLM 单个字段分析响应
export interface LLMFieldAnalysisResponse {
  success: boolean
  label: string
  fieldType: string
  confidence: 'high' | 'medium' | 'low'
  reasoning?: string
  options?: string[]
  error?: string
}

// LLM 批量字段分析请求
export interface LLMBatchAnalysisRequest {
  fields: Array<{
    index: number
    htmlContext: string
    elementType: string
  }>
}

// LLM 批量字段分析响应
export interface LLMBatchAnalysisResponse {
  success: boolean
  fields: Array<{
    index: number
    label: string
    fieldType: string
    confidence: 'high' | 'medium' | 'low'
    reasoning?: string
    options?: string[]
  }>
  error?: string
}

// 扫描进度更新
export interface ScanProgress {
  current: number
  total: number
  currentFieldLabel?: string
  phase: 'extracting' | 'analyzing' | 'complete'
}
