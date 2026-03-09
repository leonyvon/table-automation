import type { FormField } from '../shared/types'
import { getElementPosition, sortFieldsByPosition } from './context-utils'

// 可访问性角色映射到字段类型
const ROLE_TO_TYPE: Record<string, string> = {
  'textbox': 'text',
  'searchbox': 'text',
  'combobox': 'select',
  'listbox': 'select',
  'checkbox': 'checkbox',
  'radio': 'radio',
  'slider': 'number',
  'spinbutton': 'number'
}

// 可访问性相关的选择器 - 只选择有可访问性角色或标签的元素
const A11Y_SELECTORS = [
  // 有明确role的元素
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  // 标准表单元素（但需要有可访问性信息）
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"])',
  'textarea',
  'select'
]

// 检查元素是否有可访问性信息
function hasA11yInfo(element: HTMLElement): boolean {
  // 有aria-label
  if (element.getAttribute('aria-label')) return true
  // 有aria-labelledby
  if (element.getAttribute('aria-labelledby')) return true
  // 有role
  if (element.getAttribute('role')) return true
  // 有id且有对应的label
  if (element.id && document.querySelector(`label[for="${element.id}"]`)) return true
  // input有placeholder
  if ('placeholder' in element && (element as HTMLInputElement).placeholder) return true
  // select有options
  if (element.tagName.toLowerCase() === 'select') return true
  return false
}

// 获取元素的唯一 CSS 选择器
function getUniqueSelector(element: HTMLElement): string {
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

    const parent = current.parentElement
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        child => child.tagName === current!.tagName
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

// 从可访问性树获取标签
function getA11yLabel(element: HTMLElement): string | null {
  // 1. aria-label
  const ariaLabel = element.getAttribute('aria-label')
  if (ariaLabel?.trim()) {
    return ariaLabel.trim()
  }

  // 2. aria-labelledby
  const ariaLabelledby = element.getAttribute('aria-labelledby')
  if (ariaLabelledby) {
    const labels = ariaLabelledby.split(' ')
    const labelTexts: string[] = []
    for (const id of labels) {
      const labelEl = document.getElementById(id)
      if (labelEl?.textContent?.trim()) {
        labelTexts.push(labelEl.textContent.trim())
      }
    }
    if (labelTexts.length > 0) {
      return labelTexts.join(' ')
    }
  }

  // 3. 关联的label元素
  if (element.id) {
    const label = document.querySelector(`label[for="${element.id}"]`)
    if (label?.textContent?.trim()) {
      return label.textContent.trim()
    }
  }

  // 4. 父元素中的label
  let parent: HTMLElement | null = element.parentElement
  for (let i = 0; i < 3 && parent; i++) {
    const label = parent.querySelector('label')
    if (label?.textContent?.trim()) {
      return label.textContent.trim()
    }
    parent = parent.parentElement
  }

  // 5. placeholder
  if ('placeholder' in element && (element as HTMLInputElement).placeholder?.trim()) {
    return (element as HTMLInputElement).placeholder.trim()
  }

  return null
}

// 从可访问性树确定字段类型
function getA11yFieldType(element: HTMLElement): string {
  // 1. role属性
  const role = element.getAttribute('role')
  if (role && ROLE_TO_TYPE[role]) {
    return ROLE_TO_TYPE[role]
  }

  // 2. input type
  const tagName = element.tagName.toLowerCase()
  if (tagName === 'input') {
    return (element as HTMLInputElement).type || 'text'
  }
  if (tagName === 'textarea') return 'textarea'
  if (tagName === 'select') return 'select'

  return 'text'
}

// 检查元素是否可见
function isElementVisible(element: HTMLElement): boolean {
  if (element.offsetParent === null) {
    return false
  }
  const style = window.getComputedStyle(element)
  if (style.visibility === 'hidden' || style.opacity === '0') {
    return false
  }
  const rect = element.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) {
    return false
  }

  // 检查aria-hidden
  if (element.getAttribute('aria-hidden') === 'true') {
    return false
  }

  return true
}

// 获取select的options
function getSelectOptions(select: HTMLSelectElement): string[] {
  return Array.from(select.options)
    .map(option => option.textContent || option.value)
    .filter(text => text.length > 0)
}

// 构建可访问性上下文（纯可访问性信息，不含多余HTML）
function getA11yContext(element: HTMLElement): string {
  const parts: string[] = []

  parts.push('<!-- ACCESSIBILITY TREE CONTEXT -->')

  // 目标元素的可访问性信息
  parts.push('<!-- TARGET ELEMENT A11Y INFO -->')
  const tagName = element.tagName.toLowerCase()
  const role = element.getAttribute('role')
  const ariaLabel = element.getAttribute('aria-label')
  const ariaLabelledby = element.getAttribute('aria-labelledby')
  const ariaDescribedby = element.getAttribute('aria-describedby')
  const ariaRequired = element.getAttribute('aria-required')
  const ariaDisabled = element.getAttribute('aria-disabled')
  const ariaHidden = element.getAttribute('aria-hidden')

  const attrs: string[] = []
  attrs.push(`<${tagName}`)
  if (element.id) attrs.push(` id="${element.id}"`)
  if (role) attrs.push(` role="${role}"`)
  if (ariaLabel) attrs.push(` aria-label="${ariaLabel}"`)
  if (ariaLabelledby) attrs.push(` aria-labelledby="${ariaLabelledby}"`)
  if (ariaDescribedby) attrs.push(` aria-describedby="${ariaDescribedby}"`)
  if (ariaRequired) attrs.push(` aria-required="${ariaRequired}"`)
  if (ariaDisabled) attrs.push(` aria-disabled="${ariaDisabled}"`)
  if (ariaHidden) attrs.push(` aria-hidden="${ariaHidden}"`)
  if ('name' in element && (element as HTMLInputElement).name) {
    attrs.push(` name="${(element as HTMLInputElement).name}"`)
  }
  if ('type' in element && (element as HTMLInputElement).type) {
    attrs.push(` type="${(element as HTMLInputElement).type}"`)
  }
  if ('placeholder' in element && (element as HTMLInputElement).placeholder) {
    attrs.push(` placeholder="${(element as HTMLInputElement).placeholder}"`)
  }
  attrs.push('>')
  parts.push(attrs.join(''))

  // 如果有aria-labelledby，引用的元素内容
  if (ariaLabelledby) {
    parts.push('<!-- ARIA-LABELLEDBY REFERENCES -->')
    const ids = ariaLabelledby.split(' ')
    for (const id of ids) {
      const labelEl = document.getElementById(id)
      if (labelEl) {
        parts.push(`<label id="${id}">${labelEl.textContent?.trim() || ''}</label>`)
      }
    }
  }

  // 如果有aria-describedby，引用的元素内容
  if (ariaDescribedby) {
    parts.push('<!-- ARIA-DESCRIBEDBY REFERENCES -->')
    const ids = ariaDescribedby.split(' ')
    for (const id of ids) {
      const descEl = document.getElementById(id)
      if (descEl) {
        parts.push(`<description id="${id}">${descEl.textContent?.trim() || ''}</description>`)
      }
    }
  }

  // 关联的label元素
  if (element.id) {
    const label = document.querySelector(`label[for="${element.id}"]`)
    if (label) {
      parts.push('<!-- ASSOCIATED LABEL -->')
      parts.push(`<label for="${element.id}">${label.textContent?.trim() || ''}</label>`)
    }
  }

  // select的options
  if (tagName === 'select') {
    parts.push('<!-- OPTIONS -->')
    const select = element as HTMLSelectElement
    for (const option of select.options) {
      parts.push(`<option value="${option.value}">${option.textContent?.trim() || ''}</option>`)
    }
  }

  parts.push(`</${tagName}>`)

  return parts.join('\n')
}

// 检测 custom-combobox 模式：input 在 custom-combobox 内，前面有隐藏的 select
function detectCustomCombobox(element: HTMLElement): { select: HTMLSelectElement | null, label: string | null } {
  // 检查是否是 input
  if (element.tagName.toLowerCase() !== 'input') {
    return { select: null, label: null }
  }
  
  // 检查父元素是否有 combobox 相关 class
  const parent = element.parentElement
  if (!parent || !parent.className.toLowerCase().includes('combobox')) {
    return { select: null, label: null }
  }
  
  // 查找前面的 select 元素
  const prevSibling = parent.previousElementSibling
  if (prevSibling && prevSibling.tagName.toLowerCase() === 'select') {
    const select = prevSibling as HTMLSelectElement
    const cname = select.getAttribute('cname')
    return { select, label: cname }
  }
  
  // 也检查 input 所在 span 的前一个兄弟
  const parentPrevSibling = parent.previousElementSibling
  if (parentPrevSibling && parentPrevSibling.tagName.toLowerCase() === 'select') {
    const select = parentPrevSibling as HTMLSelectElement
    const cname = select.getAttribute('cname')
    return { select, label: cname }
  }
  
  return { select: null, label: null }
}

// 从可访问性树提取单个表单字段
function extractFieldFromA11yTree(element: HTMLElement): FormField | null {
  // 检测 custom-combobox 模式
  const comboboxInfo = detectCustomCombobox(element)
  
  // 如果是 custom-combobox 的 input，特殊处理
  if (comboboxInfo.select) {
    const select = comboboxInfo.select
    const options = getSelectOptions(select)
    
    const field: FormField = {
      id: select.id || element.id || `field-${Math.random().toString(36).substr(2, 9)}`,
      name: select.name || undefined,
      type: 'select',
      label: comboboxInfo.label || getA11yLabel(select) || undefined,
      selector: getUniqueSelector(select), // 使用隐藏 select 的 selector
      isRequired: select.required,
      isVisible: true,
      isDisabled: select.disabled,
      options,
      contextHTML: getA11yContext(select), // 使用 select 的上下文
      position: getElementPosition(element)
    }
    
    return field
  }
  
  // 只提取有可访问性信息的元素
  if (!hasA11yInfo(element)) {
    return null
  }

  if (!isElementVisible(element)) {
    return null
  }

  const fieldType = getA11yFieldType(element)
  let options: string[] | undefined

  if (fieldType === 'select') {
    options = getSelectOptions(element as HTMLSelectElement)
  }

  const field: FormField = {
    id: element.id || `field-${Math.random().toString(36).substr(2, 9)}`,
    name: (element as HTMLInputElement).name || undefined,
    type: fieldType as any,
    label: getA11yLabel(element) ?? undefined,
    placeholder: (element as HTMLInputElement).placeholder || undefined,
    ariaLabel: element.getAttribute('aria-label') ?? undefined,
    selector: getUniqueSelector(element),
    isRequired: (element as HTMLInputElement).required || element.getAttribute('aria-required') === 'true',
    isVisible: true,
    isDisabled: (element as HTMLInputElement).disabled || element.getAttribute('aria-disabled') === 'true',
    options,
    contextHTML: getA11yContext(element),
    position: getElementPosition(element)
  }

  return field
}

// 主扫描函数 - 基于可访问性树
export function scanFormFieldsFromA11yTree(): FormField[] {
  const fields: FormField[] = []
  const seenSelectors = new Set<string>()

  const selector = A11Y_SELECTORS.join(', ')
  const elements = document.querySelectorAll<HTMLElement>(selector)

  console.log(`A11y scan: found ${elements.length} potential elements`)

  elements.forEach(element => {
    const field = extractFieldFromA11yTree(element)
    if (field && !seenSelectors.has(field.selector)) {
      seenSelectors.add(field.selector)
      fields.push(field)
    }
  })

  const sortedFields = sortFieldsByPosition(fields)
  console.log(`A11y scan complete: ${sortedFields.length} fields with accessibility info:`, sortedFields)
  return sortedFields
}
