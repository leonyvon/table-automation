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
  console.log(`[matchSelectOption] target: "${normalizedTarget}", options:`, options.map(o => o.textContent))

  // 1. 精确匹配
  for (const option of options) {
    const optionText = (option.textContent || '').trim().toLowerCase()
    const optionValue = option.value.trim().toLowerCase()

    if (optionText === normalizedTarget || optionValue === normalizedTarget) {
      console.log(`[matchSelectOption] 精确匹配: "${optionText}"`)
      return {
        found: true,
        value: option.value,
        label: option.textContent || option.value
      }
    }
  }

  // 2. 包含匹配 (target 包含在 option 中，或 option 包含在 target 中)
  for (const option of options) {
    const optionText = (option.textContent || '').trim().toLowerCase()

    if (optionText.includes(normalizedTarget) || normalizedTarget.includes(optionText)) {
      if (optionText.length > 0) {
        console.log(`[matchSelectOption] 包含匹配: "${optionText}"`)
        return {
          found: true,
          value: option.value,
          label: option.textContent || option.value
        }
      }
    }
  }

  // 3. 关键词匹配 - 计算重叠字符数
  let bestMatch: { option: HTMLOptionElement, score: number } | null = null
  const targetChars = new Set(normalizedTarget.split(''))
  
  for (const option of options) {
    const optionText = (option.textContent || '').trim().toLowerCase()
    if (!optionText || optionText.length < 2) continue
    
    // 计算重叠字符数
    let overlap = 0
    for (const char of optionText) {
      if (targetChars.has(char)) overlap++
    }
    
    // 计算相似度分数：重叠字符 / 两者较长的长度
    const maxLen = Math.max(normalizedTarget.length, optionText.length)
    const score = overlap / maxLen
    
    if (score > 0.5 && (!bestMatch || score > bestMatch.score)) {
      bestMatch = { option, score }
    }
  }
  
  if (bestMatch) {
    console.log(`[matchSelectOption] 关键词匹配: "${bestMatch.option.textContent}" (score: ${bestMatch.score.toFixed(2)})`)
    return {
      found: true,
      value: bestMatch.option.value,
      label: bestMatch.option.textContent || bestMatch.option.value
    }
  }

  console.log(`[matchSelectOption] 未找到匹配`)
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

  console.log('[fillForm] Starting fill, fields:', fields.length)
  console.log('[fillForm] mapping:', mapping)

  for (const field of fields) {
    console.log(`[fillForm] Processing field: ${field.selector}, type: ${field.llmFieldType || field.type}, options: ${field.options?.length || 0}`)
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
    const fillResult = fillSingleField(element, field.llmFieldType || field.type, value)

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
