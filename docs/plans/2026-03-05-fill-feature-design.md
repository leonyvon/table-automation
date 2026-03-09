# 表单填充功能设计文档

**日期**: 2026-03-05
**版本**: v0.1.0
**状态**: 已确认

---

## 一、概述

本文档描述 Table Automation Chrome Extension 的表单填充功能实现设计。

### 核心流程

```
用户输入文稿 → 点击"开始填充" → LLM 一次性提取映射 → 预览确认 → 执行填充
```

### 支持的字段类型

- **text / textarea**：直接填入 LLM 提供的文本
- **select**：模糊匹配 option，找不到则标红跳过

---

## 二、数据流设计

```
┌─────────────────────────────────────────────────────────────┐
│                    Side Panel UI                             │
│  用户输入文稿 → 点击"开始填充"                                │
└─────────────────────────────────────────────────────────────┘
                              │ START_FILL { text: "..." }
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Background Service Worker                       │
│  1. 获取已扫描的字段                                         │
│  2. 调用 LLM 提取映射（一次性）                              │
│  3. 返回 FILL_PREVIEW 给 UI                                 │
└─────────────────────────────────────────────────────────────┘
                              │ FILL_PREVIEW { items: [...] }
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Side Panel UI                             │
│  预览面板：显示每个字段的填充值                              │
│  - 正常：显示字段名 + 待填值                                 │
│  - select 匹配失败：标红 + "未找到匹配选项"                  │
│  用户点击"确认填充"或"取消"                                  │
└─────────────────────────────────────────────────────────────┘
                              │ CONFIRM_FILL { mapping: {...} }
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Background Service Worker                       │
│  转发 FILL_FORM 给 Content Script                           │
└─────────────────────────────────────────────────────────────┘
                              │ FILL_FORM { mapping: {...} }
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Content Script                            │
│  遍历 mapping，执行填充：                                    │
│  - text/textarea：直接赋值 + 触发事件                        │
│  - select：模糊匹配 option                                  │
│  返回 FILL_RESULT                                           │
└─────────────────────────────────────────────────────────────┘
                              │ FILL_RESULT { ... }
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Side Panel UI                             │
│  显示填充结果：成功数量 / 跳过的字段                         │
└─────────────────────────────────────────────────────────────┘
```

---

## 三、LLM Prompt 设计

```
你是表单填写助手。根据用户文稿，提取信息并映射到表单字段。

【表单字段】
1. 姓名
2. 邮箱
3. 城市 [select: 北京, 上海, 广州, 深圳]
4. 备注

【用户文稿】
张三，邮箱是 zhangsan@example.com，住在北京市，没有什么特别要备注的。

请返回 JSON：
{
  "mapping": {
    "姓名": "张三",
    "邮箱": "zhangsan@example.com",
    "城市": "北京",
    "备注": "没有什么特别要备注的"
  },
  "missingFields": [],
  "notes": ""
}

注意：
- missingFields：文稿中缺失的必填字段
- select 类型：返回 option 中存在的值，或最接近的值
- 如果文稿中没有对应信息，该字段留空字符串
```

---

## 四、核心函数设计

### 4.1 LLM 映射提取

```typescript
// src/llm/openai-client.ts

interface FillMappingRequest {
  fields: FormField[]
  userText: string
}

interface FillMappingResponse {
  mapping: Record<string, string>  // label -> value
  missingFields: string[]
  notes?: string
}

async function extractFillMapping(
  settings: Settings,
  request: FillMappingRequest
): Promise<FillMappingResponse>
```

### 4.2 Select 模糊匹配

```typescript
// src/content/filler.ts

interface MatchResult {
  found: boolean
  value?: string      // 匹配到的 option value
  label?: string      // 匹配到的 option 文本
}

function matchSelectOption(
  selectElement: HTMLSelectElement,
  targetValue: string
): MatchResult
```

**匹配逻辑**：
1. 先尝试精确匹配（忽略大小写、首尾空格）
2. 再尝试包含匹配（targetValue 包含在 option 文本中，或反之）
3. 都失败则返回 `found: false`

### 4.3 表单填充执行

```typescript
// src/content/filler.ts

interface FillContext {
  mapping: Record<string, string>  // selector -> value
  fields: FormField[]
}

interface FillResult {
  success: boolean
  filledFields: number
  totalFields: number
  skipped: Array<{
    selector: string
    label: string
    reason: string
  }>
  errors: Array<{
    selector: string
    error: string
  }>
}

function fillForm(context: FillContext): FillResult
```

**填充逻辑**：
1. 遍历 fields，根据 selector 找到元素
2. 根据 field.type 执行不同填充：
   - `text/textarea/email/password/tel/url/number`：直接赋值
   - `select`：调用 matchSelectOption
3. 触发 input/change 事件（兼容 React/Vue）
4. 收集成功/跳过/错误

---

## 五、文件改动清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `src/llm/openai-client.ts` | 修改 | 新增 `extractFillMapping()` |
| `src/content/filler.ts` | 新建 | 填充逻辑 + select 匹配 |
| `src/content.ts` | 修改 | 实现 `handleFillForm()` |
| `src/background.ts` | 修改 | 实现 `handleStartFill()` 和 `handleConfirmFill()` |
| `src/shared/types.ts` | 修改 | 确认类型定义完整 |

---

## 六、预览界面设计

### 正常字段

```
┌─────────────────────────────────────┐
│ 姓名                        张三    │
└─────────────────────────────────────┘
```

### Select 匹配失败

```
┌─────────────────────────────────────┐
│ 城市 🔴                     北京    │
│ 未找到匹配选项，已跳过              │
└─────────────────────────────────────┘
```

### 缺失字段

```
┌─────────────────────────────────────┐
│ 邮箱 ⚠️                     --      │
│ 文稿中未找到该字段信息              │
└─────────────────────────────────────┘
```

---

## 七、设计决策记录

| 决策 | 选择 | 理由 |
|------|------|------|
| LLM 调用方式 | 一次性批量提取 | 快速，API 调用少 |
| Select 匹配策略 | 模糊匹配 | 提高匹配成功率 |
| 匹配失败处理 | 标红跳过，用户自行处理 | 简单直接，不过度设计 |
| 预览流程 | 先预览再填充 | 用户可控，减少错误 |
| 实现方案 | 方案 A（简单直接） | 快速跑通，后续迭代 |

---

## 八、后续迭代方向

1. 支持更多字段类型（checkbox, radio, date）
2. 填充失败重试机制
3. 历史填充记录
4. 自定义填充规则
