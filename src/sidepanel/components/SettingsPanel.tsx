import { useState, useEffect } from 'react'
import type { Settings } from '../../shared/types'

interface SettingsPanelProps {
  settings: Settings | null
  onSave: (settings: Settings) => Promise<void>
  onClose: () => void
  loading: boolean
}

// 硅基流动默认配置
const SILICONFLOW_DEFAULT_API_URL = 'https://api.siliconflow.cn/v1/chat/completions'
const SILICONFLOW_DEFAULT_MODEL = 'Qwen/Qwen2.5-7B-Instruct'

export function SettingsPanel({ settings, onSave, onClose, loading }: SettingsPanelProps) {
  const [showHelp, setShowHelp] = useState(false)
  const [provider, setProvider] = useState<'openai' | 'anthropic' | 'custom'>(settings?.provider || 'custom')
  const [apiKey, setApiKey] = useState(settings?.apiKey || '')
  const [apiUrl, setApiUrl] = useState(settings?.apiUrl || SILICONFLOW_DEFAULT_API_URL)
  const [model, setModel] = useState(settings?.model || SILICONFLOW_DEFAULT_MODEL)
  const [temperature, setTemperature] = useState(settings?.temperature?.toString() || '0.3')

  useEffect(() => {
    if (settings) {
      setProvider(settings.provider)
      setApiKey(settings.apiKey)
      setApiUrl(settings.apiUrl || SILICONFLOW_DEFAULT_API_URL)
      setModel(settings.model || SILICONFLOW_DEFAULT_MODEL)
      setTemperature(settings.temperature?.toString() || '0.3')
    }
  }, [settings])

  const handleSave = async () => {
    const newSettings: Settings = {
      provider,
      apiKey,
      apiUrl: apiUrl || undefined,
      model: model || undefined,
      temperature: parseFloat(temperature) || 0.3
    }
    await onSave(newSettings)
    onClose()
  }

  const getDefaultModel = () => {
    switch (provider) {
      case 'openai': return 'gpt-4o-mini'
      case 'anthropic': return 'claude-3-5-sonnet-20241022'
      case 'custom': return SILICONFLOW_DEFAULT_MODEL
    }
  }

  const getDefaultApiUrl = () => {
    switch (provider) {
      case 'openai': return 'https://api.openai.com/v1/chat/completions'
      case 'anthropic': return 'https://api.anthropic.com/v1/messages'
      case 'custom': return SILICONFLOW_DEFAULT_API_URL
    }
  }

  const useSiliconFlowDefaults = () => {
    setProvider('custom')
    setApiUrl(SILICONFLOW_DEFAULT_API_URL)
    setModel(SILICONFLOW_DEFAULT_MODEL)
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="warm-card rounded-2xl w-full max-w-md mx-4 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-[rgba(0,0,0,0.06)] bg-gradient-to-r from-white to-[#faf8f5] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center text-2xl">
              ⚙️
            </div>
            <div>
              <h2 className="text-lg display-font text-[#2d2d2d]">
                系统设置
              </h2>
            </div>
            <button
              onClick={() => setShowHelp(!showHelp)}
              className={`p-2 rounded-lg transition-all duration-300 ${
                showHelp ? 'bg-[#8fa88f]/15 text-[#8fa88f] border border-[#8fa88f]/30' : 'text-[#8a8a8a] hover:text-[#8fa88f] hover:bg-[#faf8f5]'
              }`}
              title="关于本插件"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#8a8a8a] hover:text-[#6b6b6b] hover:bg-[#faf8f5] rounded-lg transition-all duration-300"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Help Section */}
        {showHelp && (
          <div className="p-6 bg-gradient-to-br from-[#8fa88f]/10 via-[#e8b4b8]/8 border-b border-[#8fa88f]/20">
            <h3 className="text-sm font-medium text-[#8fa88f] mb-3 flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              关于本系统
            </h3>
            <p className="text-sm text-[#6b6b6b] mb-4">
              本插件基于大语言模型，需要提供 API Key 才能使用。
            </p>
            <div className="bg-white rounded-xl p-4 border border-[#8fa88f]/25">
              <p className="font-medium text-[#8fa88f] mb-3 text-sm">
                推荐：硅基流动（免费额度）
              </p>
              <ul className="text-xs text-[#6b6b6b] space-y-2">
                <li className="flex items-start gap-2">
                  <span className="text-[#8fa88f] mt-0.5">▸</span>
                  <span>API URL: <code className="bg-[#8fa88f]/10 px-1.5 py-0.5 rounded text-[#8fa88f] border border-[#8fa88f]/20">{SILICONFLOW_DEFAULT_API_URL}</code></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#8fa88f] mt-0.5">▸</span>
                  <span>模型: <code className="bg-[#e8b4b8]/15 px-1.5 py-0.5 rounded text-[#b87a7f] border border-[#e8b4b8]/25">{SILICONFLOW_DEFAULT_MODEL}</code></span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-[#8fa88f] mt-0.5">▸</span>
                  <span>获取地址: <a href="https://www.siliconflow.cn" target="_blank" rel="noopener noreferrer" className="text-[#8fa88f] underline hover:text-[#7a947a]">siliconflow.cn</a></span>
                </li>
              </ul>
              <div className="mt-3 pt-3 border-t border-[#8fa88f]/15">
                <p className="font-medium text-[#8fa88f] mb-2 text-xs">
                  申请步骤：
                </p>
                <ol className="text-xs text-[#6b6b6b] space-y-1.5 list-decimal list-inside">
                  <li>访问 siliconflow.cn 并登录</li>
                  <li>点击左侧栏"账户管理"（或"API 密钥"）</li>
                  <li>点击"新建 API 密钥"</li>
                  <li>复制生成的 API Key 到本界面</li>
                </ol>
              </div>
            </div>
            <button
              onClick={useSiliconFlowDefaults}
              className="mt-4 w-full text-sm font-medium elegant-button-secondary py-2.5 px-4 rounded-xl text-[#8fa88f]"
            >
              一键配置硅基流动
            </button>
          </div>
        )}

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Provider */}
          <div>
            <label className="block mb-2">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#8a8a8a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
                <span className="text-sm font-medium text-[#2d2d2d]">
                  API 提供商
                </span>
              </div>
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as any)}
              className="w-full p-3 soft-input rounded-xl text-[#2d2d2d] text-sm"
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="custom">自定义 (OpenAI 兼容)</option>
            </select>
          </div>

          {/* API Key */}
          <div>
            <label className="block mb-2">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#8a8a8a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
                <span className="text-sm font-medium text-[#2d2d2d]">
                  API Key
                </span>
              </div>
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="请输入 API Key"
              className="w-full p-3 soft-input rounded-xl text-[#2d2d2d] text-sm"
            />
          </div>

          {/* API URL (custom) */}
          {(provider === 'custom' || !apiUrl) && (
            <div>
              <label className="block mb-2">
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-[#8a8a8a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                  <span className="text-sm font-medium text-[#2d2d2d]">
                    API 地址
                  </span>
                </div>
              </label>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder={getDefaultApiUrl()}
                className="w-full p-3 soft-input rounded-xl text-[#2d2d2d] text-sm"
              />
              <p className="text-xs text-[#8a8a8a] mt-2 flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                默认: {getDefaultApiUrl()}
              </p>
            </div>
          )}

          {/* Model */}
          <div>
            <label className="block mb-2">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#8a8a8a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span className="text-sm font-medium text-[#2d2d2d]">
                  模型 (可选)
                </span>
              </div>
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={getDefaultModel()}
              className="w-full p-3 soft-input rounded-xl text-[#2d2d2d] text-sm"
            />
            <p className="text-xs text-[#8a8a8a] mt-2 flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              默认: {getDefaultModel()}
            </p>
          </div>

          {/* Temperature */}
          <div>
            <label className="block mb-2">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#8a8a8a]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                </svg>
                <span className="text-sm font-medium text-[#2d2d2d]">
                  温度: <span className="text-[#8fa88f] font-mono">{temperature}</span>
                </span>
              </div>
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              className="w-full h-2 bg-[#e0e0e0] rounded-lg appearance-none cursor-pointer accent-[#8fa88f]"
            />
            <div className="flex justify-between text-xs text-[#8a8a8a] mt-1">
              <span>精确</span>
              <span>创意</span>
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-[rgba(0,0,0,0.06)] bg-gradient-to-r from-white to-[#faf8f5] flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 px-4 border-2 border-[rgba(0,0,0,0.1)] text-[#8a8a8a] rounded-xl font-medium hover:bg-[#faf8f5] hover:text-[#6b6b6b] hover:border-[rgba(0,0,0,0.15)] transition-all duration-300"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            disabled={loading || !apiKey}
            className="flex-1 py-3 px-4 elegant-button rounded-xl font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '保存中...' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  )
}
