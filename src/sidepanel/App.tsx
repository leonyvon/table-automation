import { useState, useEffect, useRef } from 'react'
import { useExtension } from './hooks/useExtension'
import { SettingsPanel } from './components/SettingsPanel'
import { FillPreviewPanel } from './components/FillPreviewPanel'
import type { FormField, LLMFieldVerification, FillPreview, FillMapping, FillResult, ScanMode, FillMode } from '../shared/types'

function App() {
  const [userText, setUserText] = useState('')
  const [extractedFields, setExtractedFields] = useState<FormField[]>([])
  const [fieldVerification, setFieldVerification] = useState<LLMFieldVerification | null>(null)
  const [showDetails, setShowDetails] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [fillPreview, setFillPreview] = useState<FillPreview | null>(null)
  const [fillResult, setFillResult] = useState<FillResult | null>(null)
  const [mounted, setMounted] = useState(false)
  const [editingField, setEditingField] = useState<string | null>(null)
  const [editLabelValue, setEditLabelValue] = useState('')
  const [showOnlyFailed, setShowOnlyFailed] = useState(false)
  const [showingSuccessMessage, setShowingSuccessMessage] = useState(false)
  const [scanMode, setScanMode] = useState<ScanMode>('batch')
  const [showScanModeSelector, setShowScanModeSelector] = useState(false)
  const [fillMode, setFillMode] = useState<FillMode>('full')
  const [showFillModeSelector, setShowFillModeSelector] = useState(false)
  const [reverifyingField, setReverifyingField] = useState<string | null>(null)
  const [reverifyingAll, setReverifyingAll] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const prevFailedCountRef = useRef<number>(0)
  const { isConnected, settings, loading, error, clearError, startFill, confirmFill, saveSettings, scanForm, scanProgress, scanningFields, reverifyField, reverifyAllFailed, clearScanProgress } = useExtension()

  useEffect(() => {
    setMounted(true)
  }, [])

  // 统计失败数量
  const failedCount = extractedFields.filter(f => f.llmVerificationFailed === true).length

  // 当失败字段数从 >0 变为 0 且处于"只显示失败"模式时，显示成功消息2秒后退出
  useEffect(() => {
    if (prevFailedCountRef.current > 0 && failedCount === 0 && showOnlyFailed) {
      setShowingSuccessMessage(true)
      const timer = setTimeout(() => {
        setShowOnlyFailed(false)
        setShowingSuccessMessage(false)
      }, 2000)
      return () => clearTimeout(timer)
    }
    prevFailedCountRef.current = failedCount
  }, [failedCount, showOnlyFailed])

  const handleExtract = async () => {
    console.log('handleExtract clicked with mode:', scanMode)
    const fields = await scanForm(scanMode)
    console.log('scanForm result:', fields)
    if (fields) {
      setExtractedFields(fields)
      setFieldVerification(null)
      setFillPreview(null)
      setFillResult(null)
      setShowOnlyFailed(false)
      setShowingSuccessMessage(false)
      setShowScanModeSelector(false)
      prevFailedCountRef.current = fields.filter(f => f.llmVerificationFailed === true).length
    }
  }

  const handleStartFill = async () => {
    console.log('handleStartFill clicked, mode:', fillMode)
    setFillPreview(null)
    setFillResult(null)
    const response = await startFill(userText, extractedFields, fillMode)
    console.log('startFill response:', response)
    if (response && response.type === 'FORM_STRUCTURE') {
      setExtractedFields(response.payload)
      setFieldVerification(null)
    } else if (response && response.type === 'FILL_PREVIEW') {
      setFieldVerification(null)
      setFillPreview(response.payload)
    }
  }

  const handleConfirmFill = async (mapping: FillMapping) => {
    console.log('handleConfirmFill clicked, mapping:', mapping)
    const response = await confirmFill(mapping, extractedFields)
    console.log('confirmFill response:', response)
    if (response && response.type === 'FILL_RESULT') {
      setFillResult(response.payload)
      setFillPreview(null)
      clearScanProgress()  // 清除进度条
    }
  }

  const handleCancelPreview = () => {
    setFillPreview(null)
  }

  const handleEditLabel = (field: FormField) => {
    setEditingField(field.selector)
    setEditLabelValue(field.llmVerifiedLabel || field.label || '')
  }

  const handleSaveLabel = (field: FormField) => {
    const updatedFields = extractedFields.map(f => {
      if (f.selector === field.selector) {
        return {
          ...f,
          llmVerifiedLabel: editLabelValue,
          isUserEdited: true,
          llmVerificationFailed: false
        }
      }
      return f
    })
    setExtractedFields(updatedFields)
    setEditingField(null)
  }

  const handleCancelEdit = () => {
    setEditingField(null)
  }

  const handleReverify = async (field: FormField) => {
    setReverifyingField(field.selector)
    const updatedField = await reverifyField(field)
    if (updatedField) {
      const updatedFields = extractedFields.map(f => {
        if (f.selector === field.selector) {
          return updatedField
        }
        return f
      })
      setExtractedFields(updatedFields)
    }
    setReverifyingField(null)
  }

  const handleReverifyAll = async () => {
    setReverifyingAll(true)
    const updatedFields = await reverifyAllFailed(extractedFields)
    if (updatedFields) {
      setExtractedFields(updatedFields)
    }
    setReverifyingAll(false)
  }

  const getFieldDisplayLabel = (field: FormField) => {
    if (field.llmVerifiedLabel) {
      return field.llmVerifiedLabel
    }
    return field.label || field.name || field.id || '(未命名)'
  }

  const isFieldVerified = (field: FormField) => {
    return !!field.llmVerifiedLabel && !field.llmVerificationFailed
  }

  const isFieldFailed = (field: FormField) => {
    return field.llmVerificationFailed === true
  }

  // 筛选字段
  const filteredFields = showOnlyFailed
    ? extractedFields.filter(f => isFieldFailed(f))
    : extractedFields

  return (
    <div className="min-h-screen soft-bg relative">
      <div className="max-w-2xl mx-auto p-5 relative z-10">
        {/* Header */}
        <header
          className={`warm-card rounded-2xl p-6 mb-5 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
          style={{ animationDelay: '0.1s' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center shadow-md shadow-[#8fa88f]/20">
                <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h1 className="text-2xl display-font text-[#2d2d2d]">
                  表单助手
                </h1>
                <p className="text-sm text-[#8a8a8a] mt-1">
                  智能填写，轻松高效
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowSettings(true)}
                className="p-2.5 rounded-xl bg-[#faf8f5] border border-[rgba(0,0,0,0.06)] text-xl hover:text-[#8fa88f] hover:border-[#8fa88f]/40 transition-all duration-300"
                title="设置"
              >
                ⚙️
              </button>
              <div className="flex items-center gap-2">
                <div className={`status-dot ${isConnected ? 'bg-[#8fa88f] soft-pulse' : 'bg-[#d4846e]'}`} style={{ color: isConnected ? '#8fa88f' : '#d4846e' }} />
                <span className="text-sm text-[#8a8a8a]">
                  {isConnected ? '已连接' : '未连接'}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Scan Progress */}
        {scanProgress && scanProgress.phase !== 'complete' && (
          <div
            className={`warm-card rounded-2xl p-5 mb-5 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.2s' }}
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center soft-spinner shadow-lg shadow-[#8fa88f]/25">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-2">
                  <div className="progress-phase-indicator">
                    <div className="progress-dot"></div>
                    <span className="font-semibold text-[#2d2d2d] text-base">
                      {scanProgress.phase === 'extracting' ? '正在扫描页面...' : 'AI 分析字段中...'}
                    </span>
                  </div>
                  {scanProgress.total > 0 && (
                    <span className="text-sm font-mono progress-percentage text-[#8fa88f] font-semibold">
                      {Math.round((scanProgress.current / scanProgress.total) * 100)}%
                    </span>
                  )}
                </div>
                {scanProgress.total > 0 ? (
                  <div className="space-y-2">
                    <div className="progress-container w-full h-3">
                      <div
                        className="progress-bar"
                        style={{ width: `${(scanProgress.current / scanProgress.total) * 100}%` }}
                      />
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-[#8a8a8a]">
                        进度: {scanProgress.current} / {scanProgress.total}
                      </span>
                      {scanProgress.currentFieldLabel && (
                        <span className="text-xs text-[#8fa88f] bg-[#8fa88f]/10 px-2 py-1 rounded-lg">
                          当前: {scanProgress.currentFieldLabel}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="progress-container w-full h-3">
                      <div className="progress-bar" style={{ width: '30%' }} />
                    </div>
                    <p className="text-xs text-[#8a8a8a]">
                      正在发现表单字段...
                    </p>
                  </div>
                )}
              </div>
            </div>

            {scanningFields.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[rgba(0,0,0,0.06)]">
                <h4 className="text-sm font-medium text-[#2d2d2d] mb-3">
                  已分析 ({scanningFields.length})
                </h4>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {scanningFields.map((field, index) => (
                    <div key={index} className="p-2.5 bg-[#faf8f5] rounded-lg border border-[rgba(0,0,0,0.04)] flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-xs tag-soft">
                        {field.llmFieldType || field.type}
                      </span>
                      <span className="text-sm text-[#2d2d2d] font-medium flex-1">
                        {field.llmVerifiedLabel || field.label || field.id || '(未知)'}
                      </span>
                      {field.llmVerificationFailed && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-[#d4846e]/15 text-[#d4846e]">
                          失败
                        </span>
                      )}
                      {!field.llmVerificationFailed && field.llmConfidence && (
                        <span className={`text-xs px-1.5 py-0.5 rounded ${
                          field.llmConfidence === 'high' ? 'bg-[#8fa88f]/15 text-[#8fa88f]' :
                          field.llmConfidence === 'medium' ? 'bg-[#d4a853]/15 text-[#d4a853]' :
                          'bg-[#d4846e]/15 text-[#d4846e]'
                        }`}>
                          {field.llmConfidence}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {loading && !scanProgress && !reverifyingAll && (
          <div
            className={`warm-card rounded-2xl p-5 mb-5 flex items-center gap-4 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.2s' }}
          >
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center soft-spinner">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </div>
            <div>
              <span className="font-medium text-[#2d2d2d]">
                处理中...
              </span>
              <p className="text-sm text-[#8a8a8a] mt-0.5">AI 正在分析数据</p>
            </div>
          </div>
        )}

        {/* Reverifying All State */}
        {reverifyingAll && (
          <div
            className={`warm-card rounded-2xl p-5 mb-5 flex items-center gap-4 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.2s' }}
          >
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#d4846e] to-[#e8a090] flex items-center justify-center soft-spinner">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </div>
            <div>
              <span className="font-medium text-[#2d2d2d]">
                批量重新验证中...
              </span>
              <p className="text-sm text-[#8a8a8a] mt-0.5">正在验证失败的字段</p>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div
            className={`warm-card rounded-2xl p-5 mb-5 border-[#d4846e]/30 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.2s' }}
          >
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-[#d4846e]/15 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-[#d4846e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-[#d4846e] font-medium">{error}</p>
              </div>
              <button onClick={clearError} className="text-[#8a8a8a] hover:text-[#d4846e] transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* API Key Warning */}
        {!settings?.apiKey && (
          <div
            className={`warm-card rounded-2xl p-5 mb-5 border-[#e8b4b8]/40 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.3s' }}
          >
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-[#e8b4b8]/25 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-[#b87a7f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <p className="font-medium text-[#2d2d2d]">需要配置 API Key</p>
                <p className="text-sm text-[#8a8a8a] mt-1">点击右上角 ⚙️ 图标配置 API</p>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-5">
          {/* Text Input */}
          <div
            className={`warm-card rounded-2xl p-6 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.3s' }}
          >
            <label className="block mb-3">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#8fa88f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span className="font-medium text-[#2d2d2d]">
                  输入文稿
                </span>
                {userText && (
                  <span className="text-xs text-[#8a8a8a] ml-auto font-mono">
                    {userText.length} 字符
                  </span>
                )}
              </div>
            </label>
            <textarea
              value={userText}
              onChange={(e) => setUserText(e.target.value)}
              className="w-full h-36 p-4 soft-input rounded-xl text-[#2d2d2d] resize-none text-sm leading-relaxed"
              placeholder="请粘贴您的文稿内容..."
            />
          </div>

          {/* Action Buttons */}
          <div
            className={`flex gap-3 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
            style={{ animationDelay: '0.4s' }}
          >
            {/* Scan Button with Mode Selector */}
            <div className="flex-1">
              <div className="flex gap-0 relative">
                <button
                  onClick={handleExtract}
                  disabled={loading || !settings?.apiKey}
                  className="flex-1 elegant-button-secondary py-3.5 px-4 rounded-l-xl font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 rounded-r-none"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 0 002-2M9 5a2 2 0 012-2h2a2 0 012" />
                  </svg>
                  扫描表单
                </button>
                <button
                  onClick={() => setShowScanModeSelector(!showScanModeSelector)}
                  disabled={loading || !settings?.apiKey}
                  className="px-3 elegant-button-secondary rounded-r-xl border-l border-[rgba(0,0,0,0.1)] disabled:opacity-50 disabled:cursor-not-allowed"
                  title="选择扫描模式"
                >
                  <svg className={`w-4 h-4 text-[#8a8a8a] transition-transform ${showScanModeSelector ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {/* Scan Mode Selector Dropdown */}
                {showScanModeSelector && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setShowScanModeSelector(false)}
                    />
                    <div className="absolute top-full left-0 mt-2 w-64 warm-card rounded-xl p-3 z-30 shadow-lg border border-[rgba(0,0,0,0.1)]">
                      <p className="text-xs text-[#8a8a8a] mb-2">扫描模式</p>
                      <div className="space-y-1">
                        <label
                          className="flex items-start gap-3 p-2 rounded-lg hover:bg-[#faf8f5] cursor-pointer"
                          onClick={() => {
                            setScanMode('sequential')
                            setShowScanModeSelector(false)
                          }}
                        >
                          <input
                            type="radio"
                            name="scanMode"
                            checked={scanMode === 'sequential'}
                            onChange={() => {}}
                            className="mt-1 accent-[#8fa88f]"
                          />
                          <div>
                            <span className="text-sm font-medium text-[#2d2d2d]">依次执行</span>
                            
                          </div>
                        </label>
                        <label
                          className="flex items-start gap-3 p-2 rounded-lg hover:bg-[#faf8f5] cursor-pointer"
                          onClick={() => {
                            setScanMode('batch')
                            setShowScanModeSelector(false)
                          }}
                        >
                          <input
                            type="radio"
                            name="scanMode"
                            checked={scanMode === 'batch'}
                            onChange={() => {}}
                            className="mt-1 accent-[#8fa88f]"
                          />
                          <div>
                            <span className="text-sm font-medium text-[#2d2d2d]">批量执行</span>
                            
                          </div>
                        </label>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
            <div className="relative flex-1">
              <div className="flex">
                <button
                  onClick={handleStartFill}
                  disabled={loading || !userText || !settings?.apiKey}
                  className="flex-1 elegant-button py-3.5 px-4 rounded-l-xl font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 rounded-r-none"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  开始填充
                </button>
                <button
                  onClick={() => setShowFillModeSelector(!showFillModeSelector)}
                  disabled={loading || !userText || !settings?.apiKey}
                  className="px-3 elegant-button rounded-r-xl border-l border-white/20 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="选择填充模式"
                >
                  <svg className={`w-4 h-4 transition-transform ${showFillModeSelector ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showFillModeSelector && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setShowFillModeSelector(false)}
                    />
                    <div className="absolute top-full left-0 mt-2 w-64 warm-card rounded-xl p-3 z-30 shadow-lg border border-[rgba(0,0,0,0.1)]">
                      <p className="text-xs text-[#8a8a8a] mb-2">填充模式</p>
                      <div className="space-y-1">
                        <label
                          className="flex items-start gap-3 p-2 rounded-lg hover:bg-[#faf8f5] cursor-pointer"
                          onClick={() => {
                            setFillMode('batch')
                            setShowFillModeSelector(false)
                          }}
                        >
                          <input
                            type="radio"
                            name="fillMode"
                            checked={fillMode === 'batch'}
                            onChange={() => {}}
                            className="mt-1 accent-[#8fa88f]"
                          />
                          <div>
                            <span className="text-sm font-medium text-[#2d2d2d]">批量填充</span>
                            <p className="text-xs text-[#8a8a8a]">10个一组处理</p>
                          </div>
                        </label>
                        <label
                          className="flex items-start gap-3 p-2 rounded-lg hover:bg-[#faf8f5] cursor-pointer"
                          onClick={() => {
                            setFillMode('full')
                            setShowFillModeSelector(false)
                          }}
                        >
                          <input
                            type="radio"
                            name="fillMode"
                            checked={fillMode === 'full'}
                            onChange={() => {}}
                            className="mt-1 accent-[#8fa88f]"
                          />
                          <div>
                            <span className="text-sm font-medium text-[#2d2d2d]">全量填充</span>
                            <p className="text-xs text-[#8a8a8a]">全部一起处理</p>
                          </div>
                        </label>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Extracted Fields */}
          {extractedFields.length > 0 && (
            <div
              className={`warm-card rounded-2xl p-6 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
              style={{ animationDelay: '0.5s' }}
            >
              {fieldVerification?.error && (
                <div className="mb-4 p-4 bg-[#d4846e]/10 rounded-xl border border-[#d4846e]/25">
                  <div className="flex items-start gap-3">
                    <svg className="w-5 h-5 text-[#d4846e] flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <div>
                      <p className="font-medium text-[#d4846e]">AI 验证失败</p>
                      <p className="text-sm text-[#d4846e]/70 mt-1">{fieldVerification.error}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Header with filter */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <svg className="w-5 h-5 text-[#8fa88f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 0 002-2M9 5a2 2 0 012-2h2a2 0 012" />
                  </svg>
                  <h3 className="font-medium text-[#2d2d2d]">
                    已发现 <span className="text-[#8fa88f] font-semibold">{extractedFields.length}</span> 个字段
                    {failedCount > 0 && (
                      <span className="text-[#d4846e] ml-2">
                        (<span className="font-semibold">{failedCount}</span> 个验证失败)
                      </span>
                    )}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {failedCount > 0 && (
                    <>
                      <button
                        onClick={handleReverifyAll}
                        disabled={reverifyingAll || loading}
                        className="text-xs text-white bg-[#d4846e] hover:bg-[#c07460] px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1"
                        title="重新验证所有失败的字段"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                        全部重验
                      </button>
                      <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showOnlyFailed}
                          onChange={(e) => setShowOnlyFailed(e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#d4846e]"
                        />
                        <span className="text-[#d4846e]">只显示失败</span>
                      </label>
                    </>
                  )}
                  <button
                    onClick={() => setShowDetails(!showDetails)}
                    className="text-xs text-[#8fa88f] hover:text-[#7a947a] bg-[#8fa88f]/10 px-3 py-1.5 rounded-lg hover:bg-[#8fa88f]/15 transition-colors border border-[#8fa88f]/20"
                  >
                    {showDetails ? '隐藏详情' : '显示详情'}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {filteredFields.map((field, index) => (
                  <div key={index} className={`p-3.5 bg-[#faf8f5] rounded-xl border transition-colors ${
                    isFieldFailed(field) ? 'border-[#d4846e]/30 bg-[#d4846e]/5' : 'border-[rgba(0,0,0,0.04)] hover:border-[#8fa88f]/30'
                  }`}>
                    <div className="flex items-center gap-3 text-sm">
                      <span className="px-2.5 py-1 rounded-lg text-xs tag-soft">
                        {field.llmFieldType || field.type}
                      </span>
                      {editingField === field.selector ? (
                        <div className="flex-1 flex items-center gap-2">
                          <input
                            type="text"
                            value={editLabelValue}
                            onChange={(e) => setEditLabelValue(e.target.value)}
                            className="flex-1 p-2 soft-input rounded-lg text-sm"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveLabel(field)
                              else if (e.key === 'Escape') handleCancelEdit()
                            }}
                          />
                          <button
                            onClick={() => handleSaveLabel(field)}
                            className="p-1.5 text-[#8fa88f] hover:bg-[#8fa88f]/10 rounded-lg"
                            title="保存"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          </button>
                          <button
                            onClick={handleCancelEdit}
                            className="p-1.5 text-[#8a8a8a] hover:bg-[#e0e0e0] rounded-lg"
                            title="取消"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ) : (
                        <span className="flex-1 text-[#2d2d2d] font-medium">
                          {getFieldDisplayLabel(field)}
                        </span>
                      )}
                      {!editingField && (
                        <>
                          {isFieldFailed(field) && (
                            <>
                              <span className="px-2.5 py-1 rounded-lg text-xs bg-[#d4846e]/15 text-[#d4846e] border border-[#d4846e]/20 flex items-center gap-1">
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                                验证失败
                              </span>
                              <button
                                onClick={() => handleReverify(field)}
                                disabled={reverifyingField === field.selector || loading}
                                className="p-1.5 text-[#d4846e] hover:bg-[#d4846e]/10 rounded-lg transition-colors disabled:opacity-50"
                                title="重新验证"
                              >
                                {reverifyingField === field.selector ? (
                                  <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                  </svg>
                                ) : (
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                  </svg>
                                )}
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => handleEditLabel(field)}
                            className="p-1.5 text-[#8a8a8a] hover:text-[#8fa88f] hover:bg-[#8fa88f]/10 rounded-lg transition-colors"
                            title="编辑标签"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                        </>
                      )}
                      {isFieldVerified(field) && !editingField && !isFieldFailed(field) && (
                        <span className="px-2.5 py-1 rounded-lg text-xs tag-soft flex items-center gap-1">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          已验证
                        </span>
                      )}
                      {field.isUserEdited && !editingField && (
                        <span className="px-2.5 py-1 rounded-lg text-xs bg-[#e8b4b8]/20 text-[#b87a7f] border border-[#e8b4b8]/30">
                          已编辑
                        </span>
                      )}
                      {field.isRequired && (
                        <span className="text-[#d4846e] text-xs font-semibold">*必填</span>
                      )}
                    </div>
                    {showDetails && (
                      <div className="mt-3 text-xs text-[#8a8a8a] space-y-1.5 border-t border-[rgba(0,0,0,0.06)] pt-3">
                        {field.label && <div className="flex gap-2"><span className="text-[#a0a0a0]">原始标签:</span><span className="text-[#6b6b6b]">{field.label}</span></div>}
                        {field.llmVerifiedLabel && <div className="flex gap-2 text-[#8fa88f]"><span>AI标签:</span><span>{field.llmVerifiedLabel}</span></div>}
                        {field.llmConfidence && (
                          <div className="flex gap-2">
                            <span className="text-[#a0a0a0]">置信度:</span>
                            <span className={
                              field.llmConfidence === 'high' ? 'text-[#8fa88f]' :
                              field.llmConfidence === 'medium' ? 'text-[#d4a853]' :
                              'text-[#d4846e]'
                            }>
                              {field.llmConfidence}
                            </span>
                          </div>
                        )}
                        {field.llmReasoning && (
                          <div className="p-3 bg-[#8fa88f]/8 rounded-lg border border-[#8fa88f]/15">
                            <div className="font-medium text-[#8fa88f] mb-1">AI 推理</div>
                            <div className="text-[#6b6b6b]">{field.llmReasoning}</div>
                          </div>
                        )}
                        {field.id && <div className="flex gap-2"><span className="text-[#a0a0a0]">ID:</span><span className="text-[#6b6b6b]">{field.id}</span></div>}
                        {field.placeholder && <div className="flex gap-2"><span className="text-[#a0a0a0]">占位符:</span><span className="text-[#6b6b6b]">{field.placeholder}</span></div>}
                        {field.contextHTML && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-[#8fa88f] hover:text-[#7a947a] font-medium">查看 HTML 上下文</summary>
                            <div className="mt-2 p-3 bg-white rounded-lg text-xs whitespace-pre-wrap break-all border border-[rgba(0,0,0,0.06)]">
                              {field.contextHTML}
                            </div>
                          </details>
                        )}
                        <div className="text-[#a0a0a0] break-all text-xs">
                          选择器: {field.selector}
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {(showingSuccessMessage || (showOnlyFailed && filteredFields.length === 0 && extractedFields.length > 0)) && (
                  <div className="text-center py-8 text-[#8a8a8a]">
                    <svg className="w-12 h-12 mx-auto mb-2 text-[#8fa88f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p>所有字段验证成功！</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Fill Result */}
          {fillResult && (
            <div
              className={`warm-card rounded-2xl p-6 ${mounted ? 'gentle-fade' : 'opacity-0'}`}
              style={{ animationDelay: '0.5s' }}
            >
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center">
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-xl display-font text-[#2d2d2d]">
                    填充完成
                  </h3>
                  <p className="text-sm text-[#8a8a8a] mt-1">表单填充操作成功</p>
                </div>
              </div>
              <div className="p-4 bg-[#8fa88f]/10 rounded-xl border border-[#8fa88f]/25">
                <p className="text-[#8fa88f] text-lg">
                  已填充: <span className="text-2xl font-semibold">{fillResult.filledFields}</span> / {fillResult.totalFields}
                </p>
                {fillResult.errors.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-[#8fa88f]/15">
                    <p className="font-medium text-[#d4846e] mb-2">警告:</p>
                    <ul className="list-disc list-inside text-sm text-[#d4846e]/80 space-y-1">
                      {fillResult.errors.map((err, i) => (
                        <li key={i}>{err.selector}: {err.error}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Feedback Section */}
        <div
          className={`mt-8 pt-5 border-t border-[rgba(0,0,0,0.06)] ${mounted ? 'gentle-fade' : 'opacity-0'}`}
          style={{ animationDelay: '0.6s' }}
        >
          <div className="text-center">
            <button
              onClick={() => setShowFeedback(!showFeedback)}
              className="text-sm text-[#8a8a8a] hover:text-[#8fa88f] transition-colors flex items-center gap-1.5 mx-auto"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
              反馈与建议
            </button>

            {showFeedback && (
              <div className="mt-4 p-4 bg-[#faf8f5] rounded-xl border border-[rgba(0,0,0,0.06)] space-y-3">
                <a
                  href="https://github.com/leonyvon/table-automation/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 bg-white rounded-lg border border-[rgba(0,0,0,0.04)] hover:border-[#8fa88f]/40 hover:bg-[#8fa88f]/5 transition-all group"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#24292e] flex items-center justify-center">
                    <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                      <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-medium text-[#2d2d2d] group-hover:text-[#8fa88f]">GitHub Issue</div>
                    <div className="text-xs text-[#8a8a8a]">提交 Bug 或功能建议</div>
                  </div>
                  <svg className="w-4 h-4 text-[#8a8a8a] ml-auto group-hover:text-[#8fa88f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>

                <a
                  href="mailto:leonyvon1030@gmail.com?subject=表单助手反馈"
                  className="flex items-center gap-3 p-3 bg-white rounded-lg border border-[rgba(0,0,0,0.04)] hover:border-[#8fa88f]/40 hover:bg-[#8fa88f]/5 transition-all group"
                >
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-medium text-[#2d2d2d] group-hover:text-[#8fa88f]">邮件反馈</div>
                    <div className="text-xs text-[#8a8a8a]">leonyvon1030@gmail.com</div>
                  </div>
                  <svg className="w-4 h-4 text-[#8a8a8a] ml-auto group-hover:text-[#8fa88f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fill Preview Panel */}
      {fillPreview && !loading && (
        <FillPreviewPanel
          preview={fillPreview}
          onConfirm={handleConfirmFill}
          onCancel={handleCancelPreview}
          loading={loading}
        />
      )}

      {/* Settings Panel */}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
          loading={loading}
        />
      )}
    </div>
  )
}

export default App
