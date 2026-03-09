// 需要过滤的标签列表
const FILTERED_TAGS = new Set([
  'script', 'style', 'noscript', 'svg', 'canvas', 'iframe'
])

// 表单相关的标签（保留这些）
const FORM_RELATED_TAGS = new Set([
  'input', 'textarea', 'select', 'option', 'label', 'button',
  'form', 'fieldset', 'legend', 'datalist', 'optgroup'
])

// 模糊属性名关键词 - 只要属性名包含这些词就保留
const FUZZY_ATTR_KEYWORDS = [
  'label', 'name', 'title', 'text', 'caption', 'header',
  'display', 'field', 'col', 'desc', 'info', 'prompt',
  'placeholder', 'hint', 'help'
]

// 检查元素是否应该被过滤
function shouldFilterElement(element: Element): boolean {
  const tagName = element.tagName.toLowerCase()

  // 如果是表单相关标签，不过滤
  if (FORM_RELATED_TAGS.has(tagName)) {
    return false
  }

  // 如果是需要过滤的标签，直接过滤
  if (FILTERED_TAGS.has(tagName)) {
    return true
  }

  // 检查是否只有文本内容（可能是标签文本）
  // 如果元素包含表单相关子元素，保留
  const hasFormChildren = element.querySelector(Array.from(FORM_RELATED_TAGS).join(','))
  if (hasFormChildren) {
    return false
  }

  // 检查是否有可见的文本内容（可能是标签）
  const textContent = element.textContent?.trim() || ''
  if (textContent.length > 0 && textContent.length < 100) {
    // 短文本可能是标签，保留
    return false
  }

  return false
}

// 过滤元素的子元素，完全不保留option
function filterElementChildren(element: Element): string {
  const tagName = element.tagName.toLowerCase()
  const children = Array.from(element.childNodes)
  const parts: string[] = []

  // 如果是select元素，完全跳过option
  if (tagName === 'select') {
    // 只保留文本节点（如果有）
    for (const child of children) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent?.trim() || ''
        if (text.length > 0) {
          parts.push(text)
        }
      }
      // 忽略所有option子元素
    }
    // 添加提示说明option已省略
    parts.push('<!-- options omitted for label identification -->')
  } else {
    // 非select元素正常处理
    for (const child of children) {
      if (child.nodeType === Node.TEXT_NODE) {
        // 文本节点，保留
        const text = child.textContent?.trim() || ''
        if (text.length > 0) {
          parts.push(text)
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const childEl = child as Element
        if (!shouldFilterElement(childEl)) {
          // 递归处理子元素
          parts.push(getFilteredOuterHTML(childEl))
        }
      }
      // 忽略注释节点
    }
  }

  return parts.join('')
}

// 获取过滤后的 outerHTML
function getFilteredOuterHTML(element: Element): string {
  const tagName = element.tagName.toLowerCase()
  const attrs = getFilteredAttributes(element)

  // 检查是否是空元素
  const isVoidElement = ['input', 'br', 'hr', 'img'].includes(tagName)

  if (isVoidElement) {
    return `<${tagName}${attrs}>`
  }

  const innerContent = filterElementChildren(element)
  return `<${tagName}${attrs}>${innerContent}</${tagName}>`
}

// 模糊匹配：检查属性名是否包含任一关键词
function isAttrNameMatch(attrName: string): boolean {
  const lowerAttr = attrName.toLowerCase()
  return FUZZY_ATTR_KEYWORDS.some(keyword => lowerAttr.includes(keyword))
}

// 获取过滤后的属性（模糊匹配属性名）
function getFilteredAttributes(element: Element): string {
  const attrs: string[] = []

  // 第一优先级：明确重要的属性
  const importantAttrs = [
    'id', 'type', 'value', 'for', 'selected', 'checked',
    'disabled', 'required', 'readonly', 'role', 'class'
  ]

  for (const attr of importantAttrs) {
    const value = element.getAttribute(attr)
    if (value !== null) {
      attrs.push(` ${attr}="${escapeHTML(value)}"`)
    }
  }

  // 第二优先级：模糊匹配属性名
  // 遍历所有属性，用模糊方式匹配
  for (const attr of element.attributes) {
    const attrName = attr.name.toLowerCase()
    // 跳过已添加的重要属性
    if (importantAttrs.includes(attrName)) {
      continue
    }
    // 跳过事件处理属性
    if (attrName.startsWith('on')) {
      continue
    }
    // 跳过 style 属性
    if (attrName === 'style') {
      continue
    }
    // 模糊匹配属性名
    if (isAttrNameMatch(attrName)) {
      attrs.push(` ${attr.name}="${escapeHTML(attr.value)}"`)
    }
  }

  return attrs.join('')
}

// HTML转义
function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// 收集元素的兄弟元素
function collectSiblings(element: Element, count: number): { prev: Element[], next: Element[] } {
  const prev: Element[] = []
  const next: Element[] = []

  // 收集前兄弟
  let sibling = element.previousElementSibling
  for (let i = 0; i < count && sibling; i++) {
    if (!shouldFilterElement(sibling)) {
      prev.unshift(sibling)
    }
    sibling = sibling.previousElementSibling
  }

  // 收集后兄弟
  sibling = element.nextElementSibling
  for (let i = 0; i < count && sibling; i++) {
    if (!shouldFilterElement(sibling)) {
      next.push(sibling)
    }
    sibling = sibling.nextElementSibling
  }

  return { prev, next }
}

// 获取元素的 HTML 上下文（简化版：只收集直接父元素的兄弟）
export function getElementContext(element: HTMLElement): string {
  const parts: string[] = []

  // 1. 获取直接父元素
  const directParent = element.parentElement

  // 2. 收集直接父元素的兄弟元素（前后各3个）
  let directParentPrevSiblings: Element[] = []
  let directParentNextSiblings: Element[] = []

  if (directParent) {
    const siblings = collectSiblings(directParent, 3)
    directParentPrevSiblings = siblings.prev
    directParentNextSiblings = siblings.next
  }

  // 3. 收集目标元素的兄弟元素
  const targetSiblings = collectSiblings(element, 3)

  // 4. 构建上下文 HTML

  // 添加直接父元素的前兄弟
  if (directParentPrevSiblings.length > 0) {
    parts.push('<!-- PREVIOUS SIBLINGS OF DIRECT PARENT -->')
    directParentPrevSiblings.forEach(s => parts.push(getFilteredOuterHTML(s)))
  }

  // 添加直接父元素（如果有）
  if (directParent) {
    const tagName = directParent.tagName.toLowerCase()
    const attrs = getFilteredAttributes(directParent)
    parts.push('<!-- DIRECT PARENT -->')
    parts.push(`<${tagName}${attrs}>`)
  }

  // 添加目标元素的前兄弟
  if (targetSiblings.prev.length > 0) {
    parts.push('<!-- PREVIOUS SIBLINGS OF TARGET -->')
    targetSiblings.prev.forEach(s => parts.push(getFilteredOuterHTML(s)))
  }

  // 添加目标元素
  parts.push('<!-- TARGET ELEMENT -->')
  parts.push(getFilteredOuterHTML(element))

  // 添加目标元素的后兄弟
  if (targetSiblings.next.length > 0) {
    parts.push('<!-- NEXT SIBLINGS OF TARGET -->')
    targetSiblings.next.forEach(s => parts.push(getFilteredOuterHTML(s)))
  }

  // 关闭直接父元素
  if (directParent) {
    parts.push(`</${directParent.tagName.toLowerCase()}>`)
  }

  // 添加直接父元素的后兄弟
  if (directParentNextSiblings.length > 0) {
    parts.push('<!-- NEXT SIBLINGS OF DIRECT PARENT -->')
    directParentNextSiblings.forEach(s => parts.push(getFilteredOuterHTML(s)))
  }

  return parts.join('\n')
}

// 获取元素在页面中的位置
export function getElementPosition(element: HTMLElement): { x: number; y: number } {
  const rect = element.getBoundingClientRect()
  return {
    x: rect.left + window.scrollX,
    y: rect.top + window.scrollY
  }
}

// 按页面位置排序字段
export function sortFieldsByPosition<T extends { position?: { x: number; y: number } }>(fields: T[]): T[] {
  return [...fields].sort((a, b) => {
    if (!a.position || !b.position) return 0
    if (Math.abs(a.position.y - b.position.y) > 20) {
      return a.position.y - b.position.y
    }
    return a.position.x - b.position.x
  })
}
