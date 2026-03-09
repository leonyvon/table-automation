import { useState, useMemo } from 'react'
import type { FillPreview, FillPreviewItem, FillMapping } from '../../shared/types'

interface FillPreviewPanelProps {
  preview: FillPreview
  onConfirm: (mapping: FillMapping) => void
  onCancel: () => void
  loading?: boolean
}

// 日期格式选项
const DATE_FORMATS = [
  { id: 'yyyy-mm-dd', label: 'yyyy-mm-dd', format: (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` },
  { id: 'yyyy-mm', label: 'yyyy-mm', format: (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` },
  { id: 'yyyy/mm/dd', label: 'yyyy/mm/dd', format: (d: Date) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}` },
  { id: 'yyyy/mm', label: 'yyyy/mm', format: (d: Date) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}` },
  { id: 'yyyy.mm.dd', label: 'yyyy.mm.dd', format: (d: Date) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` },
  { id: 'yyyy.mm', label: 'yyyy.mm', format: (d: Date) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}` },
  { id: 'yyyy年mm月dd日', label: 'yyyy年mm月dd日', format: (d: Date) => `${d.getFullYear()}年${String(d.getMonth() + 1).padStart(2, '0')}月${String(d.getDate()).padStart(2, '0')}日` },
  { id: 'yyyy年mm月', label: 'yyyy年mm月', format: (d: Date) => `${d.getFullYear()}年${String(d.getMonth() + 1).padStart(2, '0')}月` },
]

// 解析日期字符串
function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null
  
  // 先去除前后空格
  const str = dateStr.trim()

  const formats = [
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
    /^(\d{4})-(\d{1,2})$/,
    /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/,
    /^(\d{4})\/(\d{1,2})$/,
    /^(\d{4})\.(\d{1,2})\.(\d{1,2})$/,
    /^(\d{4})\.(\d{1,2})$/,
    /^(\d{4})年(\d{1,2})月(\d{1,2})日?$/,
    /^(\d{4})年(\d{1,2})月?$/,
    // 月/年格式
    /^(\d{1,2})\/(\d{4})$/,
    // 年月（无分隔符）
    /^(\d{4})(\d{2})$/,
  ]

  for (const regex of formats) {
    const match = str.match(regex)
    if (match) {
      let year: number, month: number, day: number
      
      // 处理 月/年 格式 (如 6/2026)
      if (regex === formats[8]) {
        year = parseInt(match[2])
        month = parseInt(match[1]) - 1
        day = 1
      } else {
        year = parseInt(match[1])
        month = parseInt(match[2]) - 1
        day = match[3] ? parseInt(match[3]) : 1
      }
      
      const date = new Date(year, month, day)
      if (!isNaN(date.getTime())) {
        return date
      }
    }
  }

  // 尝试直接解析
  const date = new Date(str)
  if (!isNaN(date.getTime())) {
    return date
  }

  return null
}

// 获取日期格式选项
function getDateOptions(date: Date | null): string[] {
  if (!date) return []
  return DATE_FORMATS.map(f => f.format(date))
}

export function FillPreviewPanel({ preview, onConfirm, onCancel, loading }: FillPreviewPanelProps) {
  // 统计匹配失败的数量
  const matchFailedCount = useMemo(() => {
    return preview.items.filter(item => item.matchFailed).length
  }, [preview])

  // 预处理：解析所有日期字段
  const dateFields = useMemo(() => {
    const fields: Array<{ selector: string; date: Date; originalValue: string }> = []
    preview.items.forEach(item => {
      if (item.isDateField && item.value) {
        const date = parseDate(item.value)
        if (date) {
          fields.push({ selector: item.field.selector, date, originalValue: item.value })
        }
      }
    })
    return fields
  }, [preview])

  // 编辑状态
  const [editedValues, setEditedValues] = useState<FillMapping>(() => {
    const initial: FillMapping = {}
    preview.items.forEach(item => {
      // 跳过匹配失败的字段
      if (!item.matchFailed) {
        initial[item.field.selector] = item.value
      }
    })
    return initial
  })

  // 全局日期格式选择
  const [globalDateFormat, setGlobalDateFormat] = useState<string>('')

  // 获取字段显示标签
  const getFieldLabel = (item: FillPreviewItem) => {
    return item.field.llmVerifiedLabel || item.field.label || item.field.name || item.field.id || '(未命名字段)'
  }

  // 处理普通字段值变化
  const handleValueChange = (selector: string, value: string) => {
    setEditedValues(prev => ({
      ...prev,
      [selector]: value
    }))
  }

  // 处理单个日期字段格式变化
  const handleSingleDateFormatChange = (selector: string, format: string) => {
    setEditedValues(prev => ({
      ...prev,
      [selector]: format
    }))
  }

  // 应用全局日期格式到所有日期字段
  const handleApplyGlobalDateFormat = (formatId: string) => {
    const format = DATE_FORMATS.find(f => f.id === formatId)
    if (!format) return

    setGlobalDateFormat(formatId)
    setEditedValues(prev => {
      const updated = { ...prev }
      dateFields.forEach(({ selector, date }) => {
        updated[selector] = format.format(date)
      })
      return updated
    })
  }

  const handleConfirm = () => {
    onConfirm(editedValues)
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="warm-card rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-[rgba(0,0,0,0.06)] bg-gradient-to-r from-white to-[#faf8f5] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8fa88f] to-[#9db89d] flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg display-font text-[#2d2d2d]">
                确认填充
              </h2>
              <p className="text-sm text-[#8a8a8a] mt-0.5">预览并编辑表单数据</p>
            </div>
          </div>
          <button
            onClick={onCancel}
            disabled={loading}
            className="p-2 text-[#8a8a8a] hover:text-[#6b6b6b] hover:bg-[#faf8f5] rounded-lg transition-all duration-300 disabled:opacity-50"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Match Failed Warning */}
          {matchFailedCount > 0 && (
            <div className="mb-5 p-4 bg-gradient-to-r from-[#d4846e]/10 to-[#d4846e]/8 rounded-xl border border-[#d4846e]/25">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#d4846e]/18 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4 h-4 text-[#d4846e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-medium text-[#d4846e]">选项匹配失败</p>
                  <p className="text-sm text-[#d4846e]/70 mt-1">
                    {matchFailedCount} 个 select 字段无法找到匹配选项，已自动跳过，请稍后手动处理
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Global Date Format */}
          {dateFields.length > 0 && (
            <div className="mb-5 p-4 bg-gradient-to-r from-[#e8b4b8]/15 via-[#8fa88f]/10 to-[#8fa88f]/8 rounded-xl border border-[#e8b4b8]/25">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-[#e8b4b8]/25 flex items-center justify-center">
                  <svg className="w-4 h-4 text-[#b87a7f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <div>
                  <span className="text-sm font-medium text-[#b87a7f]">
                    全局日期格式
                  </span>
                  <p className="text-xs text-[#b87a7f]/70 mt-0.5">应用到全部 {dateFields.length} 个日期字段</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {DATE_FORMATS.map(format => (
                  <button
                    key={format.id}
                    onClick={() => handleApplyGlobalDateFormat(format.id)}
                    className={`px-3 py-1.5 text-sm rounded-lg border transition-all duration-300 ${
                      globalDateFormat === format.id
                        ? 'bg-gradient-to-r from-[#e8b4b8] to-[#d8a4a8] text-white border-transparent shadow-md shadow-[#e8b4b8]/25'
                        : 'bg-white text-[#b87a7f] border-[#e8b4b8]/30 hover:bg-[#e8b4b8]/10 hover:border-[#e8b4b8]/50'
                    }`}
                  >
                    {format.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {preview.notes && (
            <div className="mb-5 p-4 bg-gradient-to-r from-[#8fa88f]/10 to-[#8fa88f]/8 rounded-xl border border-[#8fa88f]/25">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#8fa88f]/20 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4 h-4 text-[#8fa88f]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <p className="text-sm text-[#2d2d2d]">{preview.notes}</p>
              </div>
            </div>
          )}

          {/* Missing Fields */}
          {preview.missingFields && preview.missingFields.length > 0 && (
            <div className="mb-5 p-4 bg-gradient-to-r from-[#d4846e]/10 to-[#d4846e]/8 rounded-xl border border-[#d4846e]/25">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#d4846e]/18 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4 h-4 text-[#d4846e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-medium text-[#d4846e]">缺少数据</p>
                  <p className="text-sm text-[#d4846e]/70 mt-1">{preview.missingFields.join(', ')}</p>
                </div>
              </div>
            </div>
          )}

          {/* Fields List */}
          <div className="space-y-3">
            {preview.items.map((item, index) => {
              const date = item.isDateField && item.value ? parseDate(item.value) : null
              const dateOptions = date ? getDateOptions(date) : (item.dateOptions || [])

              // 匹配失败的字段显示红色警告
              if (item.matchFailed) {
                return (
                  <div key={index} className="p-4 bg-[#d4846e]/5 rounded-xl border border-[#d4846e]/30">
                    {/* Field header */}
                    <div className="flex items-center gap-3 mb-2">
                      <span className="px-2.5 py-1 rounded-lg text-xs bg-[#d4846e]/15 text-[#d4846e] border border-[#d4846e]/20">
                        SELECT
                      </span>
                      <span className="flex-1 text-sm font-medium text-[#d4846e]">
                        {getFieldLabel(item)}
                      </span>
                      {item.field.isRequired && (
                        <span className="text-[#d4846e] text-xs font-semibold">*必填</span>
                      )}
                    </div>
                    {/* Warning */}
                    <div className="flex items-center gap-2 text-sm text-[#d4846e]/80">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>未找到匹配选项 "{item.value}"，已跳过</span>
                    </div>
                  </div>
                )
              }

              // 正常字段显示
              return (
                <div key={index} className="p-4 bg-[#faf8f5] rounded-xl border border-[rgba(0,0,0,0.04)] hover:border-[#8fa88f]/30 transition-colors">
                  {/* Field header */}
                  <div className="flex items-center gap-3 mb-3">
                    <span className={`px-2.5 py-1 rounded-lg text-xs ${
                      item.isDateField
                        ? 'tag-rose'
                        : 'tag-soft'
                    }`}>
                      {item.isDateField ? '日期' : item.field.type.toUpperCase()}
                    </span>
                    <span className="flex-1 text-sm font-medium text-[#2d2d2d]">
                      {getFieldLabel(item)}
                    </span>
                    {item.field.isRequired && (
                      <span className="text-[#d4846e] text-xs font-semibold">*必填</span>
                    )}
                  </div>

                  {/* Input */}
                  {item.isDateField && dateOptions.length > 0 ? (
                    <div>
                      <select
                        value={editedValues[item.field.selector] || item.value}
                        onChange={(e) => handleSingleDateFormatChange(item.field.selector, e.target.value)}
                        className="w-full px-4 py-2.5 soft-input rounded-xl text-[#2d2d2d] text-sm"
                      >
                        {dateOptions.map((format, i) => (
                          <option key={i} value={format} className="bg-white">
                            {format}
                          </option>
                        ))}
                      </select>
                      <p className="mt-2 text-xs text-[#8a8a8a] flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        原值: {item.originalValue}
                      </p>
                    </div>
                  ) : item.field.type === 'textarea' ? (
                    <textarea
                      value={editedValues[item.field.selector] || ''}
                      onChange={(e) => handleValueChange(item.field.selector, e.target.value)}
                      className="w-full px-4 py-2.5 soft-input rounded-xl text-[#2d2d2d] resize-none text-sm"
                      rows={3}
                    />
                  ) : (
                    <input
                      type={item.field.type === 'number' ? 'number' : 'text'}
                      value={editedValues[item.field.selector] || ''}
                      onChange={(e) => handleValueChange(item.field.selector, e.target.value)}
                      className="w-full px-4 py-2.5 soft-input rounded-xl text-[#2d2d2d] text-sm"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-[rgba(0,0,0,0.06)] bg-gradient-to-r from-white to-[#faf8f5] flex gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="flex-1 px-4 py-3 border-2 border-[rgba(0,0,0,0.1)] text-[#8a8a8a] rounded-xl font-medium hover:bg-[#faf8f5] hover:text-[#6b6b6b] hover:border-[rgba(0,0,0,0.15)] transition-all duration-300 disabled:opacity-50"
          >
            取消
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading}
            className="flex-1 px-4 py-3 elegant-button rounded-xl font-medium transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <svg className="w-5 h-5 soft-spinner" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                处理中...
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 13l4 4L19 7" />
                </svg>
                执行
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
