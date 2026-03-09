import type { Message } from './shared/messages'
import type { Settings, FormField, ScanProgress, FillPreviewItem, ScanMode } from './shared/types'
import { analyzeFieldWithLLM, analyzeFieldsBatch, extractFillMapping } from './llm/openai-client'

console.log('Background Service Worker loaded')

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id) {
    await chrome.sidePanel.open({ tabId: tab.id })
  }
})

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error))

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  console.log('Background received message:', message.type, 'from:', sender.id ? 'extension' : 'tab')

  // 忽略自己发出的广播消息（SCAN_PROGRESS, SCAN_FIELD_UPDATE）
  if (message.type === 'SCAN_PROGRESS' || message.type === 'SCAN_FIELD_UPDATE') {
    console.log('Ignoring self-broadcast message:', message.type)
    return false
  }

  switch (message.type) {
    case 'PING':
      sendResponse({ type: 'PONG' })
      break

    case 'GET_SETTINGS':
      handleGetSettings(sendResponse)
      return true

    case 'SAVE_SETTINGS':
      handleSaveSettings(message.payload, sendResponse)
      return true

    case 'EXTRACT_AND_VERIFY_FORM':
      handleExtractAndVerifyForm(sender, sendResponse)
      return true

    case 'SCAN_FORM':
      handleScanForm(sender, sendResponse, 'sequential')
      return true

    case 'SCAN_FORM_WITH_MODE':
      handleScanForm(sender, sendResponse, message.payload.mode)
      return true

    case 'REVERIFY_FIELD':
      handleReverifyField(message.payload, sendResponse)
      return true

    case 'REVERIFY_ALL_FAILED':
      handleReverifyAllFailed(message.payload, sender, sendResponse)
      return true

    case 'START_FILL':
      handleStartFill(message.payload, sender, sendResponse)
      return true

    case 'CONFIRM_FILL':
      handleConfirmFill(message.payload, sender, sendResponse)
      return true

    default:
      if (sender.tab?.id) {
        chrome.tabs.sendMessage(sender.tab.id, message).then(sendResponse)
        return true
      }
  }
})

async function handleGetSettings(sendResponse: (response: any) => void) {
  try {
    const result = await chrome.storage.local.get('settings')
    sendResponse({ type: 'SETTINGS_RESPONSE', payload: result.settings || null })
  } catch (error) {
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

async function handleSaveSettings(settings: Settings, sendResponse: (response: any) => void) {
  try {
    await chrome.storage.local.set({ settings })
    sendResponse({ success: true })
  } catch (error) {
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

async function handleExtractAndVerifyForm(
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
) {
  console.log('handleExtractAndVerifyForm - TODO')
  sendResponse({ type: 'ERROR', payload: { message: 'Not implemented yet' } })
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab || null
}

async function handleScanForm(
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void,
  mode: ScanMode
) {
  let tabId = sender.tab?.id
  if (!tabId) {
    const activeTab = await getActiveTab()
    tabId = activeTab?.id
  }
  if (!tabId) {
    sendResponse({ type: 'ERROR', payload: { message: 'No active tab' } })
    return
  }

  try {
    const result = await chrome.storage.local.get('settings')
    const settings: Settings | null = result.settings || null

    if (!settings?.apiKey) {
      sendResponse({ type: 'ERROR', payload: { message: 'Please configure API Key first' } })
      return
    }

    console.log('Sending extracting progress...')
    sendProgress(tabId, { current: 0, total: 0, phase: 'extracting' })

    // 先尝试 ping content script 确认它已加载
    let scanResponse
    try {
      const pingResponse = await chrome.tabs.sendMessage(tabId, { type: 'PING' })
      if (pingResponse?.type !== 'PONG') {
        sendResponse({ type: 'ERROR', payload: { message: 'Content script not responding correctly. Please refresh the page and try again.' } })
        return
      }
      scanResponse = await chrome.tabs.sendMessage(tabId, { type: 'SCAN_FORM' })
    } catch (msgError) {
      console.error('Failed to communicate with content script:', msgError)
      sendResponse({ type: 'ERROR', payload: { message: '无法连接到页面。请刷新页面后重试。' } })
      return
    }

    console.log('Scan response:', scanResponse)

    if (!scanResponse) {
      sendResponse({ type: 'ERROR', payload: { message: 'No response from content script. Please refresh the page.' } })
      return
    }

    if (scanResponse.type === 'ERROR') {
      sendResponse(scanResponse)
      return
    }

    const fields: FormField[] = scanResponse.payload

    if (fields.length === 0) {
      sendResponse({ type: 'SCAN_COMPLETE', payload: [] })
      return
    }

    console.log(`Found ${fields.length} fields, starting analysis with mode: ${mode}...`)
    sendProgress(tabId, { current: 0, total: fields.length, phase: 'analyzing' })

    let analyzedFields: FormField[]

    if (mode === 'batch') {
      // 批量模式：一次性分析所有字段
      analyzedFields = await analyzeFieldsInBatch(settings, fields, tabId)
    } else {
      // 依次模式：逐个分析字段
      analyzedFields = await analyzeFieldsSequentially(settings, fields, tabId)
    }

    console.log('Analysis complete!')
    sendProgress(tabId, { current: fields.length, total: fields.length, phase: 'complete' })

    sendResponse({ type: 'SCAN_COMPLETE', payload: analyzedFields })
  } catch (error) {
    console.error('Scan form error:', error)
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

// 依次分析字段（当前方式）
async function analyzeFieldsSequentially(
  settings: Settings,
  fields: FormField[],
  tabId: number
): Promise<FormField[]> {
  const analyzedFields: FormField[] = []

  for (let i = 0; i < fields.length; i++) {
    const field = fields[i]
    console.log(`Analyzing field ${i + 1}/${fields.length}:`, field.label || field.id)

    sendProgress(tabId, {
      current: i + 1,
      total: fields.length,
      currentFieldLabel: field.label || field.llmVerifiedLabel || field.id,
      phase: 'analyzing'
    })

    let analyzedField: FormField = { ...field }

    if (field.contextHTML) {
      const analysis = await analyzeFieldWithLLM(settings, {
        fieldIndex: i,
        totalFields: fields.length,
        htmlContext: field.contextHTML,
        elementType: field.type
      })

      if (analysis.success) {
        analyzedField = {
          ...field,
          llmVerifiedLabel: analysis.label,
          llmFieldType: analysis.fieldType,
          llmConfidence: analysis.confidence,
          llmReasoning: analysis.reasoning,
          options: analysis.options || field.options,
          llmVerificationFailed: false
        }
        console.log(`Field ${i + 1} analyzed:`, analysis.label)
      } else {
        analyzedField = {
          ...field,
          llmVerificationFailed: true
        }
        console.log(`Field ${i + 1} verification FAILED`)
      }
    } else {
      analyzedField = {
        ...field,
        llmVerificationFailed: true
      }
    }

    analyzedFields.push(analyzedField)
    sendFieldUpdate(tabId, analyzedField)
    await new Promise(resolve => setTimeout(resolve, 100))
  }

  return analyzedFields
}

// 批量分析字段
async function analyzeFieldsInBatch(
  settings: Settings,
  fields: FormField[],
  tabId: number
): Promise<FormField[]> {
  const MAX_BATCH_SIZE = 10
  const fieldsWithContext = fields
    .map((f, i) => ({ field: f, index: i }))
    .filter(({ field }) => field.contextHTML)

  if (fieldsWithContext.length === 0) {
    return fields.map(f => ({ ...f, llmVerificationFailed: true }))
  }

  // 计算总批次数
  const totalBatches = Math.ceil(fieldsWithContext.length / MAX_BATCH_SIZE)
  const allResults: Array<{ index: number; analysis: any }> = []

  // 分批处理
  for (let batchNum = 0; batchNum < totalBatches; batchNum++) {
    const start = batchNum * MAX_BATCH_SIZE
    const end = Math.min(start + MAX_BATCH_SIZE, fieldsWithContext.length)
    const batchItems = fieldsWithContext.slice(start, end)

    // 更新进度
    sendProgress(tabId, {
      current: batchNum + 1,
      total: totalBatches,
      currentFieldLabel: `批量分析 (${batchNum + 1}/${totalBatches}) - ${batchItems.length} 个字段`,
      phase: 'analyzing'
    })

    // 发送请求
    const batchRequest = {
      fields: batchItems.map(({ field, index }) => ({
        index,
        htmlContext: field.contextHTML!,
        elementType: field.type
      }))
    }

    const batchResult = await analyzeFieldsBatch(settings, batchRequest)

    // 收集结果
    if (batchResult.success) {
      for (const analysis of batchResult.fields) {
        allResults.push({ index: analysis.index, analysis })
      }
    } else {
      // 批次失败，标记该批次所有字段为失败
      for (const { index } of batchItems) {
        allResults.push({ index, analysis: null })
      }
    }
  }

  // 构建最终结果
  const analyzedFields: FormField[] = fields.map((field, i) => {
    if (!field.contextHTML) {
      return { ...field, llmVerificationFailed: true }
    }

    const result = allResults.find(r => r.index === i)

    if (result?.analysis) {
      return {
        ...field,
        llmVerifiedLabel: result.analysis.label,
        llmFieldType: result.analysis.fieldType,
        llmConfidence: result.analysis.confidence,
        llmReasoning: result.analysis.reasoning,
        options: result.analysis.options || field.options,
        llmVerificationFailed: false
      }
    } else {
      return { ...field, llmVerificationFailed: true }
    }
  })

  // 发送所有字段更新
  for (const field of analyzedFields) {
    sendFieldUpdate(tabId, field)
    await new Promise(resolve => setTimeout(resolve, 50))
  }

  return analyzedFields
}

// 重新验证单个字段
async function handleReverifyField(
  payload: { field: FormField },
  sendResponse: (response: any) => void
) {
  try {
    const result = await chrome.storage.local.get('settings')
    const settings: Settings | null = result.settings || null

    if (!settings?.apiKey) {
      sendResponse({ type: 'ERROR', payload: { message: 'Please configure API Key first' } })
      return
    }

    const field = payload.field
    console.log('Reverifying field:', field.selector)

    if (!field.contextHTML) {
      sendResponse({ type: 'ERROR', payload: { message: 'No context HTML available' } })
      return
    }

    const analysis = await analyzeFieldWithLLM(settings, {
      fieldIndex: 0,
      totalFields: 1,
      htmlContext: field.contextHTML,
      elementType: field.type
    })

    if (analysis.success) {
      const updatedField: FormField = {
        ...field,
        llmVerifiedLabel: analysis.label,
        llmFieldType: analysis.fieldType,
        llmConfidence: analysis.confidence,
        llmReasoning: analysis.reasoning,
        options: analysis.options || field.options,
        llmVerificationFailed: false
      }
      console.log('Reverification successful:', analysis.label)
      sendResponse({ type: 'REVERIFY_FIELD_SUCCESS', payload: updatedField })
    } else {
      const updatedField: FormField = {
        ...field,
        llmVerificationFailed: true
      }
      console.log('Reverification failed')
      sendResponse({ type: 'REVERIFY_FIELD_FAILED', payload: updatedField })
    }
  } catch (error) {
    console.error('Reverify field error:', error)
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

// 批量重新验证所有失败字段
async function handleReverifyAllFailed(
  payload: { fields: FormField[] },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
) {
  let tabId = sender.tab?.id
  if (!tabId) {
    const activeTab = await getActiveTab()
    tabId = activeTab?.id
  }
  if (!tabId) {
    sendResponse({ type: 'ERROR', payload: { message: 'No active tab' } })
    return
  }

  try {
    const result = await chrome.storage.local.get('settings')
    const settings: Settings | null = result.settings || null

    if (!settings?.apiKey) {
      sendResponse({ type: 'ERROR', payload: { message: 'Please configure API Key first' } })
      return
    }

    const failedFields = payload.fields.filter(f => f.llmVerificationFailed)
    console.log(`Reverifying ${failedFields.length} failed fields...`)

    if (failedFields.length === 0) {
      sendResponse({ type: 'REVERIFY_ALL_COMPLETE', payload: payload.fields })
      return
    }

    // 逐个重新验证
    const updatedFields = [...payload.fields]

    for (let i = 0; i < failedFields.length; i++) {
      const field = failedFields[i]
      console.log(`Reverifying field ${i + 1}/${failedFields.length}:`, field.selector)

      if (field.contextHTML) {
        const analysis = await analyzeFieldWithLLM(settings, {
          fieldIndex: i,
          totalFields: failedFields.length,
          htmlContext: field.contextHTML,
          elementType: field.type
        })

        const fieldIndex = updatedFields.findIndex(f => f.selector === field.selector)
        if (fieldIndex !== -1) {
          if (analysis.success) {
            updatedFields[fieldIndex] = {
              ...field,
              llmVerifiedLabel: analysis.label,
              llmFieldType: analysis.fieldType,
              llmConfidence: analysis.confidence,
              llmReasoning: analysis.reasoning,
              options: analysis.options || field.options,
              llmVerificationFailed: false
            }
          } else {
            updatedFields[fieldIndex] = {
              ...field,
              llmVerificationFailed: true
            }
          }
          // 发送更新
          sendFieldUpdate(tabId, updatedFields[fieldIndex])
        }
      }

      await new Promise(resolve => setTimeout(resolve, 100))
    }

    console.log('Reverify all complete!')
    sendResponse({ type: 'REVERIFY_ALL_COMPLETE', payload: updatedFields })
  } catch (error) {
    console.error('Reverify all failed error:', error)
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

function sendProgress(tabId: number, progress: ScanProgress) {
  console.log('sendProgress:', progress)
  chrome.tabs.sendMessage(tabId, {
    type: 'SCAN_PROGRESS',
    payload: progress
  }).catch(() => {})
  chrome.runtime.sendMessage({
    type: 'SCAN_PROGRESS',
    payload: progress
  }).catch(() => {})
}

function sendFieldUpdate(tabId: number, field: FormField) {
  console.log('sendFieldUpdate:', field.llmVerifiedLabel || field.label)
  chrome.tabs.sendMessage(tabId, {
    type: 'SCAN_FIELD_UPDATE',
    payload: field
  }).catch(() => {})
  chrome.runtime.sendMessage({
    type: 'SCAN_FIELD_UPDATE',
    payload: field
  }).catch(() => {})
}

async function handleStartFill(
  payload: { text: string; fields: FormField[], mode?: 'batch' | 'full' },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
) {
  let tabId = sender.tab?.id
  if (!tabId) {
    const activeTab = await getActiveTab()
    tabId = activeTab?.id
  }

  try {
    const { text, fields } = payload

    if (!fields || fields.length === 0) {
      sendResponse({ type: 'ERROR', payload: { message: '没有可填充的字段，请先扫描表单' } })
      return
    }

    const result = await chrome.storage.local.get('settings')
    const settings: Settings | null = result.settings || null

    if (!settings?.apiKey) {
      sendResponse({ type: 'ERROR', payload: { message: '请先配置 API Key' } })
      return
    }

    // 发送初始进度
    if (tabId) {
      sendProgress(tabId, {
        current: 0,
        total: Math.ceil(fields.length / 10),
        currentFieldLabel: '正在分析文稿...',
        phase: 'analyzing'
      })
    }

    console.log('Extracting fill mapping, mode:', payload.mode || 'batch')
    const mappingResponse = await extractFillMapping(settings, {
      fields,
      userText: text
    }, payload.mode || 'batch', (progress) => {
      // 进度回调
      if (tabId) {
        sendProgress(tabId, {
          current: progress.current,
          total: progress.total,
          currentFieldLabel: progress.currentLabel || `填充预览 (${progress.current}/${progress.total})`,
          phase: 'analyzing'
        })
      }
    })

    console.log('Mapping response:', mappingResponse)

    // 日期格式正则
    const datePatterns = [
      /^\d{4}[-./年]\d{1,2}([-./月]\d{1,2}[日]?)?$/,  // 2024.06, 2024-06, 2024年6月
      /^\d{1,2}[-./]\d{4}$/,  // 06/2024
      /^\d{4}\d{2}$/,  // 202406
    ]
    
    // 检测值是否是日期格式
    const isDateValue = (val: string): boolean => {
      if (!val) return false
      return datePatterns.some(p => p.test(val.trim()))
    }

    const previewItems: FillPreviewItem[] = fields.map((field, index) => {
      const label = field.llmVerifiedLabel || field.label || field.name || field.id
      // 使用索引作为 key 来获取值，这样同名字段可以有不同的值
      const value = mappingResponse.mapping[String(index)] || ''

      // 根据值自动检测日期字段
      let fieldType = field.llmFieldType || field.type
      if (fieldType !== 'date' && isDateValue(value)) {
        console.log(`Auto-detected date field: ${label} (value: ${value})`)
        fieldType = 'date'
      }

      let matchFailed = false
      if (fieldType === 'select' && value) {
        const normalizedValue = value.trim().toLowerCase()
        // 检查是否有匹配的选项
        const hasMatch = field.options && field.options.some(opt => {
          const normalizedOpt = opt.trim().toLowerCase()
          // 精确匹配或包含匹配
          if (normalizedOpt === normalizedValue) return true
          if (normalizedOpt.includes(normalizedValue)) return true
          if (normalizedValue.includes(normalizedOpt)) return true
          // 关键词匹配：计算重叠字符比例
          const valueChars = new Set(normalizedValue.split(''))
          let overlap = 0
          for (const char of normalizedOpt) {
            if (valueChars.has(char)) overlap++
          }
          const maxLen = Math.max(normalizedValue.length, normalizedOpt.length)
          return overlap / maxLen > 0.5
        })
        if (!hasMatch) {
          matchFailed = true
        }
      }

      return {
        field,
        value,
        originalValue: value,
        isDateField: fieldType === 'date',
        matchFailed
      }
    })

    // 发送完成进度
    if (tabId) {
      sendProgress(tabId, {
        current: 1,
        total: 1,
        currentFieldLabel: '分析完成',
        phase: 'complete'
      })
    }

    sendResponse({
      type: 'FILL_PREVIEW',
      payload: {
        items: previewItems,
        missingFields: mappingResponse.missingFields,
        notes: mappingResponse.notes
      }
    })
  } catch (error) {
    console.error('Start fill error:', error)
    if (tabId) {
      sendProgress(tabId, {
        current: 1,
        total: 1,
        phase: 'complete'
      })
    }
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}

async function handleConfirmFill(
  payload: { mapping: Record<string, string>; fields: FormField[] },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: any) => void
) {
  let tabId = sender.tab?.id
  if (!tabId) {
    const activeTab = await getActiveTab()
    tabId = activeTab?.id
  }
  if (!tabId) {
    sendResponse({ type: 'ERROR', payload: { message: 'No active tab' } })
    return
  }

  try {
    console.log('Confirming fill, sending to content script...')

    // 先检查 content script 是否可用
    try {
      const pingResponse = await chrome.tabs.sendMessage(tabId, { type: 'PING' })
      if (pingResponse?.type !== 'PONG') {
        sendResponse({ type: 'ERROR', payload: { message: 'Content script not responding. Please refresh the page.' } })
        return
      }
    } catch (pingError) {
      console.error('Ping failed:', pingError)
      sendResponse({ type: 'ERROR', payload: { message: '无法连接到页面。请刷新页面后重试。' } })
      return
    }

    const response = await chrome.tabs.sendMessage(tabId, {
      type: 'FILL_FORM',
      payload: {
        mapping: payload.mapping,
        fields: payload.fields
      }
    })

    if (!response) {
      sendResponse({ type: 'ERROR', payload: { message: 'No response from content script' } })
      return
    }

    sendResponse(response)
  } catch (error) {
    console.error('Confirm fill error:', error)
    sendResponse({ type: 'ERROR', payload: { message: String(error) } })
  }
}
