# Table Automation Chrome Extension 实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**目标:** 构建一个基于 Chrome Manifest V3 的 AI 表单自动填写插件，支持从用户文稿中提取信息并自动填充到网页表单。

**架构:** 采用混合架构 - Side Panel UI (React) ↔ Background Service Worker (调度) ↔ Content Script (DOM操作) ↔ LLM Provider (多模型支持)

**技术栈:** Vite + React 18 + TypeScript + TailwindCSS + @crxjs/vite-plugin

---

## Phase 1: 项目初始化与基础脚手架

### Task 1: 初始化 npm 项目

**文件:**
- 创建: `package.json`

**Step 1: 创建 package.json**

```json
{
  "name": "table-automation",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0"
  },
  "devDependencies": {
    "@crxjs/vite-plugin": "^2.0.0-beta.21",
    "@types/react": "^18.2.0",
    "@types/react-dom": "^18.2.0",
    "@vitejs/plugin-react": "^4.2.0",
    "autoprefixer": "^10.4.16",
    "postcss": "^8.4.32",
    "tailwindcss": "^3.3.6",
    "typescript": "^5.3.0",
    "vite": "^5.0.0"
  }
}
```

**Step 2: 安装依赖**

运行: `cd "E:/table-automation" && npm install`

---

### Task 2: 配置 TypeScript

**文件:**
- 创建: `tsconfig.json`
- 创建: `tsconfig.node.json`

**Step 1: 创建 tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

**Step 2: 创建 tsconfig.node.json**

```json
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
```

---

### Task 3: 配置 Vite 和 CRXJS

**文件:**
- 创建: `vite.config.ts`

**Step 1: 创建 vite.config.ts**

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import manifest from './src/manifest.json' assert { type: 'json' }

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
  ],
})
```

---

### Task 4: 配置 TailwindCSS

**文件:**
- 创建: `tailwind.config.js`
- 创建: `postcss.config.js`

**Step 1: 创建 tailwind.config.js**

```javascript
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}
```

**Step 2: 创建 postcss.config.js**

```javascript
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}
```

---

### Task 5: 创建 Manifest V3 配置

**文件:**
- 创建: `src/manifest.json`

**Step 1: 创建 src/manifest.json**

```json
{
  "manifest_version": 3,
  "name": "Table Automation",
  "version": "0.1.0",
  "description": "AI-powered form filling assistant",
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
    "service_worker": "src/background.ts",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["src/content.ts"],
      "run_at": "document_idle"
    }
  ],
  "side_panel": {
    "default_path": "src/sidepanel.html"
  },
  "action": {
    "default_title": "打开 Table Automation"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

---

### Task 6: 创建 Side Panel HTML 入口

**文件:**
- 创建: `src/sidepanel.html`
- 创建: `src/sidepanel/style.css`

**Step 1: 创建 src/sidepanel.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Table Automation</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./sidepanel/main.tsx"></script>
  </body>
</html>
```

**Step 2: 创建 src/sidepanel/style.css**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  margin: 0;
  padding: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen',
    'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue',
    sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

#root {
  width: 100%;
  min-height: 100vh;
}
```

---

### Task 7: 创建 Side Panel React 入口

**文件:**
- 创建: `src/sidepanel/main.tsx`
- 创建: `src/sidepanel/App.tsx`

**Step 1: 创建 src/sidepanel/main.tsx**

```typescript
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './style.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
```

**Step 2: 创建 src/sidepanel/App.tsx**

```typescript
import { useState } from 'react'

function App() {
  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <h1 className="text-xl font-bold text-gray-800 mb-4">Table Automation</h1>
      <p className="text-gray-600">插件加载成功！</p>
    </div>
  )
}

export default App
```

---

### Task 8: 创建基础 Background Service Worker

**文件:**
- 创建: `src/background.ts`

**Step 1: 创建 src/background.ts**

```typescript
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
```

---

### Task 9: 创建基础 Content Script

**文件:**
- 创建: `src/content.ts`

**Step 1: 创建 src/content.ts**

```typescript
console.log('Content Script loaded - Table Automation')
```

---

### Task 10: 创建占位图标和 README

**文件:**
- 创建: `icons/placeholder.txt`
- 创建: `README.md`

**Step 1: 创建 icons/placeholder.txt**

```
请在此目录下放置插件图标文件:
- icon16.png (16x16)
- icon48.png (48x48)
- icon128.png (128x128)

临时方案: 可以从网上找一个简单的 SVG 图标，转换为 PNG 格式
或者先注释掉 manifest.json 中的 icons 字段
```

**Step 2: 创建 README.md**

```markdown
# Table Automation

AI-powered Chrome Extension for automatic form filling.

## Development

```bash
npm install
npm run dev
```

Load the `dist` directory in Chrome Extensions (developer mode).

## Build

```bash
npm run build
```
```

---

### Task 11: 临时移除 icons 引用（先跑通）

**文件:**
- 修改: `src/manifest.json`

**Step 1: 注释掉 icons 字段**

修改 `src/manifest.json`，删除或注释掉 icons 部分，让插件可以先加载。

```json
{
  "manifest_version": 3,
  "name": "Table Automation",
  "version": "0.1.0",
  "description": "AI-powered form filling assistant",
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
    "service_worker": "src/background.ts",
    "type": "module"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["src/content.ts"],
      "run_at": "document_idle"
    }
  ],
  "side_panel": {
    "default_path": "src/sidepanel.html"
  },
  "action": {
    "default_title": "打开 Table Automation"
  }
}
```

**Step 2: 测试构建**

运行: `npm run build`

预期: 成功构建，dist 目录生成

---

## Phase 1 检查点

完成以上任务后，验证:
1. `npm install` 成功
2. `npm run build` 成功
3. dist 目录包含完整的插件文件
4. 可以在 Chrome 中加载 dist 目录
5. 点击插件图标可以打开 Side Panel
6. Side Panel 显示"插件加载成功"
7. 打开任意网页，Console 显示"Content Script loaded"
