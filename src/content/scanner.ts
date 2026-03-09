import type { FormField } from '../shared/types'
import { getElementContext, getElementPosition, sortFieldsByPosition } from './context-utils'

const SELECTORS = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"])',
  'textarea',
  'select',
]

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
  return true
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

// 获取与表单元素关联的 label 文本
function getLabelText(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string | null {
  if (element.id) {
    const label = document.querySelector(`label[for="${element.id}"]`)
    if (label && label.textContent) {
      return label.textContent.trim()
    }
  }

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

  if (element.getAttribute('aria-label')) {
    return element.getAttribute('aria-label')
  }

  if ('placeholder' in element && element.placeholder) {
    return element.placeholder
  }

  return null
}

// 获取 select 的 options
function getSelectOptions(select: HTMLSelectElement): string[] {
  return Array.from(select.options)
    .map(option => option.textContent || option.value)
    .filter(text => text.length > 0)
}

// 提取单个表单字段
function extractField(element: HTMLElement): FormField | null {
  if (!isElementVisible(element)) {
    return null
  }

  const tagName = element.tagName.toLowerCase()
  let fieldType: string = 'text'
  let options: string[] | undefined

  if (tagName === 'input') {
    const input = element as HTMLInputElement
    fieldType = input.type || 'text'
  } else if (tagName === 'textarea') {
    fieldType = 'textarea'
  } else if (tagName === 'select') {
    fieldType = 'select'
    options = getSelectOptions(element as HTMLSelectElement)
  }

  const field: FormField = {
    id: element.id || `field-${Math.random().toString(36).substr(2, 9)}`,
    name: (element as HTMLInputElement).name || undefined,
    type: fieldType as any,
    label: getLabelText(element as any) ?? undefined,
    placeholder: (element as HTMLInputElement).placeholder || undefined,
    ariaLabel: element.getAttribute('aria-label') ?? undefined,
    selector: getUniqueSelector(element),
    isRequired: (element as HTMLInputElement).required,
    isVisible: true,
    isDisabled: (element as HTMLInputElement).disabled,
    options,
    contextHTML: getElementContext(element),
    position: getElementPosition(element)
  }

  return field
}

// 主扫描函数
export function scanFormFields(): FormField[] {
  const fields: FormField[] = []
  const seenSelectors = new Set<string>()

  const selector = SELECTORS.join(', ')
  const elements = document.querySelectorAll<HTMLElement>(selector)

  elements.forEach(element => {
    const field = extractField(element)
    if (field && !seenSelectors.has(field.selector)) {
      seenSelectors.add(field.selector)
      fields.push(field)
    }
  })

  const sortedFields = sortFieldsByPosition(fields)
  console.log(`Scanned ${sortedFields.length} form fields:`, sortedFields)
  return sortedFields
}
