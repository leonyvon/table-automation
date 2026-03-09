# Table Automation Chrome Extension 设计文档

**日期**: 2026-03-03
**版本**: v0.1.0
**状态**: 设计阶段

---

## 一、整体架构

### 核心原则：简单直接 + 预留扩展点

我们采用分层架构，但在关键位置预留事件钩子：

```
┌─────────────────────────────────────────────────────────────┐
│                     Side Panel UI (React)                    │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │  文稿输入    │  │   进度状态   │  │   设置面板   │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Background Service Worker (调度中心)            │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  事件总线 (Event Bus) - 预留扩展点                    │  │
│  └──────────────────────────────────────────────────────┘  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │ LLM 客户端   │  │  状态管理     │  │  消息路由     │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
└─────────────────────────────────────────────────────────────┘
                              │
          ┌───────────────────┴───────────────────┐
          ▼                                       ▼
┌───────────────────────┐           ┌─────────────────────────┐
│   Content Script      │           │   LLM API Provider      │
│  ┌─────────────────┐ │           │  ┌─────────────────┐    │
│  │ 表单元素探测器  │ │           │  │ OpenAI Client   │    │
│  └─────────────────┘ │           │  └─────────────────┘    │
│  ┌─────────────────┐ │           │  ┌─────────────────┐    │
│  │  表单填充执行器  │ │           │  │ Anthropic Client│    │
│  └─────────────────┘ │           │  └─────────────────┘    │
│  ┌─────────────────┐ │           │  ┌─────────────────┐    │
│  │  事件发射器 (预留)│ │           │  │ Custom Client   │    │
│  └─────────────────┘ │           │  └─────────────────┘    │
└───────────────────────┘           └─────────────────────────┘
```

### 关键设计决策

1. **UI 层**：使用 React + TailwindCSS 构建 Side Panel
2. **调度层**：Background SW 维护简单的直接调用，但内部有事件总线
3. **执行层**：Content Script 专注 DOM 操作，提供干净的接口
4. **LLM 层**：抽象 Provider 接口，支持多种 LLM

---

## 二、核心模块设计

### 2.1 Manifest V3 配置

```json
{
  "manifest_version": 3,
  "name": "Table Automation",
  "version": "0.1.0",
  "permissions": [
    "activeTab",
    "scripting",
    "storage",
    "sidePanel"
  ],
  "host_permissions": [
    "<all_urls>"
  ],
  "background": {
    "service_worker": "background.js"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content.js"],
      "run_at": "document_idle"
    }
  ],
  "side_panel": {
    "default_path": "sidepanel.html"
  },
  "action": {
    "default_title": "打开 Table Automation"
  }
}
```

### 2.2 Side Panel UI (React) 结构

```
src/
├── components/
│   ├── TextArea.tsx          # 文稿输入区域
│   ├── ProgressIndicator.tsx # 填充进度显示
│   ├── FillButton.tsx        # 开始填充按钮
│   ├── SettingsPanel.tsx     # 设置面板（API Key 等）
│   └── StatusMessage.tsx     # 状态/错误提示
├── hooks/
│   ├── useExtension.ts       # 与 Background 通信的 hook
│   └── useSettings.ts        # 设置管理 hook
├── context/
│   └── AppContext.tsx        # 全局状态
├── types/
│   └── index.ts               # TypeScript 类型定义
└── App.tsx                    # 主应用组件
```

#### 状态管理

- 使用 React Context + useReducer 管理简单状态
- 设置（API Key、模型选择）存储在 `chrome.storage.local`

### 2.3 Background Service Worker 设计

#### 职责

1. 消息路由：UI ↔ Content Script ↔ LLM
2. LLM API 调用封装
3. 状态持久化
4. **事件总线（预留扩展点）**

#### 核心消息类型

```typescript
// 消息类型定义
type Message =
  | { type: 'START_FILL'; payload: { text: string } }
  | { type: 'FORM_STRUCTURE'; payload: FormField[] }
  | { type: 'LLM_RESPONSE'; payload: FillMapping }
  | { type: 'FILL_COMPLETE'; payload: { success: boolean; errors?: string[] } }
  | { type: 'ERROR'; payload: { message: string } }
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; payload: Settings }
```

#### 事件总线（预留）

```typescript
interface EventBus {
  on(event: 'beforeLLMCall', callback: (data: LLMPrompt) => void): void
  on(event: 'afterFill', callback: (data: FillResult) => void): void
  // 未来扩展：on('beforeClick', ...), on('pageNavigate', ...)
  emit(event: string, data: any): void
}
```

### 2.4 Content Script 设计

#### 两大核心功能

**A. 表单元素探测**

```typescript
interface FormField {
  id: string
  name?: string
  type: 'text' | 'email' | 'password' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'date'
  label?: string           // 关联的 <label> 文本
  placeholder?: string
  ariaLabel?: string
  selector: string         // 唯一 CSS 选择器
  isRequired: boolean
  isVisible: boolean
}

function extractFormStructure(): FormField[] {
  // 1. 扫描所有表单元素
  // 2. 提取 label/占位符等元信息
  // 3. 过滤不可见元素
  // 4. 返回结构化数据
}
```

**B. 表单填充执行**

```typescript
interface FillMapping {
  [fieldSelector: string]: string | string[] | boolean
}

async function fillForm(mapping: FillMapping): Promise<FillResult> {
  // 1. 对每个字段执行填充
  // 2. 触发 input/change 事件（兼容 React/Vue）
  // 3. 处理特殊类型（select, checkbox, radio）
  // 4. 收集成功/失败状态
}
```

#### 预留扩展点

- `onFieldFill` 事件钩子
- 自定义填充策略接口（未来支持复杂组件）

### 2.5 LLM Provider 抽象

```typescript
interface LLMProvider {
  name: string
  generateCompletion(prompt: LLMPrompt): Promise<LLMResponse>
}

interface LLMPrompt {
  formStructure: FormField[]
  userText: string
}

interface LLMResponse {
  mapping: FillMapping
  missingFields?: string[]  // 文稿中缺失的字段
  notes?: string            // 给用户的提示
}

// 实现类
class OpenAIProvider implements LLMProvider { ... }
class AnthropicProvider implements LLMProvider { ... }
class CustomOpenAIProvider implements LLMProvider { ... }
```

#### Prompt 设计（核心）

```
你是一个表单填写助手。请根据用户提供的文稿，提取信息并映射到表单字段。

表单字段：
{formStructure}

用户文稿：
{userText}

请返回 JSON 格式：
{
  "mapping": {
    "[fieldSelector]": "value"
  },
  "missingFields": ["field1", "field2"],
  "notes": "需要用户手动选择日期"
}
```

---

## 三、核心工作流设计

### 3.1 MVP 完整流程

```
用户点击"开始填充"
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 1. Side Panel 发送 START_FILL 消息到 Background  │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 2. Background 向 Content Script 请求表单结构         │
│    Message: { type: 'EXTRACT_FORM' }              │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 3. Content Script 提取表单并返回                   │
│    Message: { type: 'FORM_STRUCTURE', data: [...] } │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 4. Background 构建 Prompt                            │
│    - 表单结构 + 用户文稿 → 发送给 LLM           │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 5. LLM 返回 JSON mapping                        │
│    { mapping: { ... }, missingFields: [], notes: "" }│
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 6. Background 发送 mapping 给 Content Script   │
│    Message: { type: 'FILL_FORM', data: mapping } │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 7. Content Script 执行填充，返回结果            │
│    Message: { type: 'FILL_RESULT', ... }        │
└─────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│ 8. Background 通知 UI 显示结果                       │
│    - 成功提示                                  │
│    - 或缺失字段提示                            │
│    - 或错误信息                                │
└─────────────────────────────────────────────────────────┘
```

### 3.2 错误处理策略

| 场景 | 处理方式 |
|------|---------|
| LLM API 调用失败 | 重试 2 次，失败后提示用户检查 API Key |
| 表单元素找不到 | 记录日志，继续填充其他字段 |
| 文稿信息不足 | LLM 返回 missingFields，UI 提示用户 |
| Content Script 未注入 | 提示用户刷新页面 |

---

## 四、数据结构定义

```typescript
// src/types/index.ts

// 表单字段定义
interface FormField {
  id: string
  name?: string
  type: 'text' | 'email' | 'password' | 'textarea' |
        'select' | 'radio' | 'checkbox' | 'date' | 'number' | 'tel' | 'url'
  label?: string
  placeholder?: string
  ariaLabel?: string
  selector: string           // CSS selector for locating
  isRequired: boolean
  isVisible: boolean
  isDisabled: boolean
  options?: string[]       // for select/radio
}

// 填充映射
interface FillMapping {
  [fieldSelector: string]: string | string[] | boolean
}

// LLM 请求/响应
interface LLMPrompt {
  formStructure: FormField[]
  userText: string
}

interface LLMResponse {
  mapping: FillMapping
  missingFields?: string[]
  notes?: string
}

// 设置
interface Settings {
  provider: 'openai' | 'anthropic' | 'custom'
  apiKey: string
  apiUrl?: string          // for custom provider
  model?: string
  temperature?: number
}

// 填充结果
interface FillResult {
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

---

## 五、项目目录结构

```
table-automation/
├── docs/
│   └── plans/
│       └── 2026-03-03-table-automation-design.md  # 本文档
├── src/
│   ├── manifest.json               # Manifest V3 配置
│   ├── sidepanel.html            # Side Panel HTML
│   ├── background.ts                 # Background Service Worker
│   ├── content.ts                # Content Script
│   ├── sidepanel/               # Side Panel React App
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   ├── components/
│   │   │   ├── TextArea.tsx
│   │   │   ├── ProgressIndicator.tsx
│   │   │   ├── FillButton.tsx
│   │   │   ├── SettingsPanel.tsx
│   │   │   └── StatusMessage.tsx
│   │   ├── hooks/
│   │   │   ├── useExtension.ts
│   │   │   └── useSettings.ts
│   │   ├── context/
│   │   │   └── AppContext.tsx
│   │   └── types/
│   │       └── index.ts
│   ├── llm/
│   │   ├── providers/
│   │   │   ├── index.ts
│   │   │   ├── OpenAIProvider.ts
│   │   │   ├── AnthropicProvider.ts
│   │   │   └── CustomProvider.ts
│   │   └── prompt.ts
│   │   └── index.ts
│   ├── content/
│   │   ├── extractor.ts      # 表单提取逻辑
│   │   ├── filler.ts         # 表单填充逻辑
│   │   └── dom-utils.ts      # DOM 工具函数
│   └── shared/
│       ├── messages.ts         # 消息类型定义
│       └── event-bus.ts      # 事件总线（预留）
│       └── types.ts
├── dist/                       # 构建输出
├── package.json
├── tsconfig.json
├── vite.config.ts             # 或 webpack.config.js
├── tailwind.config.js
└── README.md
```

---

## 六、技术栈与工具链

### 构建工具选型

| 工具 | 选择 | 理由 |
|------|------|------|
| 构建工具 | **Vite** | 快速 HMR，配置简单，适合 Chrome Extension 开发 |
| 语言 | **TypeScript** | 类型安全，减少运行时错误 |
| UI 框架 | **React 18** | 组件化，生态丰富 |
| 样式 | **TailwindCSS** | 快速开发，无需写 CSS |
| 包管理器 | **npm** / **pnpm** | 待确认 |

### Vite 插件

- `@crxjs/vite-plugin` - Chrome Extension 开发专用插件

---

## 七、MVP 开发步骤（按优先级）

### Phase 1: 基础脚手架

- [ ] 初始化 Vite + React + TypeScript 项目
- [ ] 配置 TailwindCSS
- [ ] 配置 `@crxjs/vite-plugin`
- [ ] 基础 Manifest.json
- [ ] 能加载到 Chrome 中，Side Panel 可打开

### Phase 2: 通信链路

- [ ] Side Panel UI 基础布局
- [ ] Background Service Worker 基础
- [ ] Content Script 基础
- [ ] 三方之间能互相发送消息

### Phase 3: 表单感知

- [ ] Content Script 表单提取逻辑
- [ ] 支持常见表单元素（input, textarea, select）
- [ ] 提取 label/占位符信息

### Phase 4: LLM 集成

- [ ] Provider 抽象接口
- [ ] OpenAI Provider 实现
- [ ] Anthropic Provider 实现
- [ ] 自定义 OpenAI 兼容 Provider
- [ ] Prompt 工程优化

### Phase 5: 表单填充

- [ ] Content Script 填充逻辑
- [ ] 触发 input/change 事件
- [ ] 处理各种表单类型

### Phase 6: UI 完善

- [ ] 设置面板（API Key 配置）
- [ ] 进度状态显示
- [ ] 错误提示
- [ ] 成功/缺失字段提示

### Phase 7: polish & 测试

- [ ] 各种网站测试
- [ ] 错误处理完善
- [ ] 加载状态

---

## 八、安全与隐私

- **API Key 存储**：`chrome.storage.local`，绝不硬编码
- **数据传输**：用户文稿直接发送到配置的 LLM API，不经过第三方服务器
- **隐私提示**：UI 中明确提示数据将发送至 LLM

---

## 九、未来演进方向

当表单填写功能完善后，可以向真正的 Agent 演进：

1. **自动化交互**：不仅填表，还能自动点击"下一步"、"提交"按钮
2. **多步骤任务**：解析一封长邮件，在多个网页间跳转完成任务
3. **DOM 理解增强**：引入视觉方案（如 OmniParser），直接让多模态大模型看网页截图
