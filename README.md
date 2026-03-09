# Table Automation

AI-powered form filling assistant - 智能表单填写助手

## 功能特点

- 🤖 **AI 智能识别** - 自动扫描页面表单字段，AI 分析字段标签和类型
- ✏️ **一键填充** - 输入文稿内容，自动匹配并填充表单
- 📅 **日期格式转换** - 自动识别日期字段，支持多种格式转换
- 🔄 **批量处理** - 支持批量扫描和填充，高效处理大型表单
- 🎯 **精准匹配** - select 下拉框智能模糊匹配

## 安装

### 从源码构建

1. 克隆仓库
```bash
git clone https://github.com/leonyvon/table-automation.git
cd table-automation
```

2. 安装依赖
```bash
npm install
```

3. 构建
```bash
npm run build
```

4. 加载扩展
   - 打开 Chrome，访问 `chrome://extensions/`
   - 开启"开发者模式"
   - 点击"加载已解压的扩展程序"
   - 选择项目的 `dist` 目录

## 使用方法

1. **配置 API Key**
   - 点击扩展图标打开侧边栏
   - 点击右上角 ⚙️ 图标
   - 输入 API Key（支持 OpenAI 兼容接口）

2. **扫描表单**
   - 打开目标网页
   - 点击"扫描表单"按钮
   - AI 将自动识别所有表单字段

3. **填充表单**
   - 在文本框中输入文稿内容
   - 点击"开始填充"
   - 预览并确认填充内容

## 支持的 API

支持 OpenAI 兼容的 API 接口，包括：
- OpenAI
- SiliconFlow
- 其他兼容接口

## 技术栈

- React + TypeScript
- Tailwind CSS
- Chrome Extension Manifest V3
- Vite

## 开发

```bash
npm install
npm run dev
```

## 反馈

- GitHub Issues: https://github.com/leonyvon/table-automation/issues
- Email: leonyvon1030@gmail.com

## License

MIT
