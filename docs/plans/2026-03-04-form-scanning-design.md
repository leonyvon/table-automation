# 扫描表单功能设计文档

**日期**: 2026-03-04
**版本**: v1.0
**状态**: 设计完成

---

## 一、功能概述

用户点击"扫描表单"按钮后，系统将：
1. 识别当前页面所有可交互的表单元素
2. 收集每个元素的 HTML 上下文
3. 按页面位置排序
4. 依次发送给 LLM 识别标签和类型
5. 在界面展示结果，允许用户手动修改标签

---

## 二、核心流程

```
用户点击"扫描表单"
        │
        ▼
┌─────────────────────────────────────┐
│  1. Content Script 扫描 DOM        │
│     - 查找所有表单元素             │
│     - 过滤隐藏/禁用元素            │
└─────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────┐
│  2. 收集 HTML 上下文                │
│     - 元素本身 outerHTML            │
│     - 前后兄弟元素                  │
│     - 父元素上下文                  │
└─────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────┐
│  3. 按页面位置排序                  │
│     - getBoundingClientRect()      │
│     - 先按 y，再按 x                │
└─────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────┐
│  4. 发送到 Background               │
│     - 原始字段列表 + HTML 上下文    │
└─────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────┐
│  5. LLM 逐个分析 (串行)             │
│     - 发送 Prompt + HTML            │
│     - 解析 JSON 响应                │
│     - 更新进度到 UI                  │
└─────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────┐
│  6. UI 展示结果                     │
│     - 显示识别的标签                │
│     - 允许编辑标签                  │
│     - 显示字段类型                  │
└─────────────────────────────────────┘
```

---

## 三、数据结构定义

### 3.1 扩展 FormField 类型

```typescript
// src/shared/types.ts

export interface FormField {
  id: string
  name?: string
  type: 'text' | 'email' | 'password' | 'textarea' |
        'select' | 'radio' | 'checkbox' | 'date' | 'number' | 'tel' | 'url'
  label?: string                    // 原始提取的 label
  placeholder?: string
  ariaLabel?: string
  selector: string                  // 唯一 CSS 选择器
  isRequired: boolean
  isVisible: boolean
  isDisabled: boolean
  options?: string[]                // select/radio 的选项

  // 新增字段
  contextHTML?: string              // HTML 上下文（用于 LLM 分析）
  llmVerifiedLabel?: string         // LLM 识别的标签
  llmFieldType?: string             // LLM 确认的字段类型
  position?: {                      // 页面位置（用于排序）
    x: number
    y: number
  }
  isUserEdited?: boolean            // 用户是否手动编辑过
}
```

### 3.2 LLM 单字段分析请求/响应

```typescript
// src/shared/types.ts

// LLM 单个字段分析请求
export interface LLMFieldAnalysisRequest {
  fieldIndex: number
  totalFields: number
  htmlContext: string
  elementType: string  // 'input' | 'select' | 'textarea' 等
}

// LLM 单个字段分析响应
export interface LLMFieldAnalysisResponse {
  success: boolean
  label: string                    // 识别的标签
  fieldType: string                // 确认的字段类型
  confidence: 'high' | 'medium' | 'low'
  reasoning?: string               // LLM 的推理过程（可选，用于调试）
  options?: string[]               // 对于 select，提取选项文本
  error?: string
}

// 扫描进度更新
export interface ScanProgress {
  current: number
  total: number
  currentFieldLabel?: string
  phase: 'extracting' | 'analyzing' | 'complete'
}
```

### 3.3 新增消息类型

```typescript
// src/shared/messages.ts

export type Message =
  // ... 现有类型 ...
  | { type: 'SCAN_FORM' }
  | { type: 'SCAN_PROGRESS'; payload: ScanProgress }
  | { type: 'SCAN_COMPLETE'; payload: FormField[] }
  | { type: 'UPDATE_FIELD_LABEL'; payload: { selector: string; newLabel: string } }
```

---

## 四、DOM 扫描与 HTML 上下文收集

### 4.1 支持的表单元素

```typescript
const SELECTORS = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"])',
  'textarea',
  'select',
]
```

### 4.2 HTML 上下文收集策略

对于每个表单元素，收集以下内容：

```
┌─────────────────────────────────────────┐
│  父元素 (包含 label 的可能位置)        │
│  ┌───────────────────────────────────┐ │
│  │  前 2-3 个兄弟元素                │ │
│  │  ...                              │ │
│  ├───────────────────────────────────┤ │
│  │  ► 当前元素 outerHTML            │ │
│  ├───────────────────────────────────┤ │
│  │  后 2-3 个兄弟元素                │ │
│  │  ...                              │ │
│  └───────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

实现：

```typescript
function getElementContext(element: HTMLElement): string {
  const parts: string[] = []

  // 1. 获取父元素（最多 2 层）
  let parent = element.parentElement
  const parentHierarchy: HTMLElement[] = []
  for (let i = 0; i < 2 && parent; i++) {
    parentHierarchy.unshift(parent)
    parent = parent.parentElement
  }

  // 2. 收集前兄弟元素
  const prevSiblings: Element[] = []
  let sibling = element.previousElementSibling
  for (let i = 0; i < 3 && sibling; i++) {
    prevSiblings.unshift(sibling)
    sibling = sibling.previousElementSibling
  }

  // 3. 收集后兄弟元素
  const nextSiblings: Element[] = []
  sibling = element.nextElementSibling
  for (let i = 0; i < 3 && sibling; i++) {
    nextSiblings.push(sibling)
    sibling = sibling.nextElementSibling
  }

  // 4. 构建上下文 HTML
  if (parentHierarchy.length > 0) {
    parts.push(`<!-- PARENT CONTEXT -->`)
    parentHierarchy.forEach(p => {
      parts.push(`<${p.tagName.toLowerCase()} class="${p.className || ''}">`)
    })
  }

  if (prevSiblings.length > 0) {
    parts.push(`<!-- PREVIOUS SIBLINGS -->`)
    prevSiblings.forEach(s => parts.push(cleanHTML(s.outerHTML)))
  }

  parts.push(`<!-- TARGET ELEMENT -->`)
  parts.push(cleanHTML(element.outerHTML))

  if (nextSiblings.length > 0) {
    parts.push(`<!-- NEXT SIBLINGS -->`)
    nextSiblings.forEach(s => parts.push(cleanHTML(s.outerHTML)))
  }

  if (parentHierarchy.length > 0) {
    parentHierarchy.forEach(p => {
      parts.push(`</${p.tagName.toLowerCase()}>`)
    })
  }

  return parts.join('\n')
}

// 清理 HTML：移除敏感属性，缩减尺寸
function cleanHTML(html: string): string {
  return html
    .replace(/\s+class="[^"]*"/g, '')  // 移除 class（可选）
    .replace(/\s+style="[^"]*"/g, '')   // 移除 style
    .replace(/\s{2,}/g, ' ')             // 缩减空白
    .trim()
}
```

### 4.3 位置排序

```typescript
function sortFieldsByPosition(fields: FormField[]): FormField[] {
  return [...fields].sort((a, b) => {
    if (!a.position || !b.position) return 0
    // 先按 y 坐标（从上到下）
    if (Math.abs(a.position.y - b.position.y) > 20) {
      return a.position.y - b.position.y
    }
    // y 相近时按 x 坐标（从左到右）
    return a.position.x - b.position.x
  })
}
```

---

## 五、LLM Prompt 设计

### 5.1 单字段分析 Prompt

```typescript
const FIELD_ANALYSIS_PROMPT = `你是一个表单字段识别专家。请分析以下 HTML 片段，识别其中表单字段的标签和类型。

HTML 上下文：
{{htmlContext}}

元素类型：{{elementType}}

请分析：
1. 这个表单字段的标签是什么？（label 可能在字段的上方、下方、左侧、右侧，或者是 placeholder、aria-label 等）
2. 这个字段的类型是什么？（text/email/password/textarea/select/radio/checkbox/date/number/tel/url 等）
3. 如果是 select，请提取所有选项的文本

请严格按照以下 JSON 格式返回（不要包含其他文字）：

{
  "label": "识别的标签文本",
  "fieldType": "text",
  "confidence": "high",
  "options": ["选项1", "选项2"],
  "reasoning": "简要说明为什么这样识别"
}

注意：
- confidence 可以是 high/medium/low
- options 仅在 fieldType 是 select 或 radio 时需要
- 如果无法确定标签，label 可以设为空字符串，但请尽量推断
`
```

---

## 六、实现模块划分

### 6.1 文件结构

```
src/
├── content/
│   ├── scanner.ts          # DOM 扫描器
│   └── context-utils.ts    # HTML 上下文收集工具
├── llm/
│   ├── provider.ts         # LLM Provider 接口
│   ├── openai-client.ts    # OpenAI 兼容客户端
│   └── prompts.ts          # Prompt 模板
└── shared/
    └── types.ts            # 更新类型定义
```

---

## 七、UI 更新设计

### 7.1 扫描进度显示

在扫描过程中显示：
- 当前进度：3/15
- 当前正在分析的字段
- 进度条

### 7.2 结果展示

每个字段卡片显示：
- 字段类型标签
- LLM 识别的标签（可编辑）
- "已验证"标记（LLM 分析过）
- 置信度指示
- 展开查看详情（原始 label、HTML 上下文等）

### 7.3 编辑功能

- 点击标签进入编辑模式
- 输入框直接修改
- 保存后标记为用户编辑
- 不影响其他字段

---

## 八、错误处理

| 场景 | 处理方式 |
|------|---------|
| 未找到任何表单字段 | 显示提示信息 |
| LLM 调用失败 | 重试 2 次，失败后跳过该字段，继续下一个 |
| LLM 返回无效 JSON | 尝试修复，失败则标记为未识别 |
| Content Script 未注入 | 提示用户刷新页面 |

---

## 九、后续扩展

- 批量编辑标签
- 保存字段映射到本地
- 支持自定义字段类型
- 字段分组（按表单）
