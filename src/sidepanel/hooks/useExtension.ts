import { useState, useCallback, useEffect } from 'react'
import type { Settings, FormField, ScanProgress, ScanMode } from '../../shared/types'
import type { Message } from '../../shared/messages'

export function useExtension() {
  const [isConnected, setIsConnected] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null)
  const [scanningFields, setScanningFields] = useState<FormField[]>([])

  const sendMessage = useCallback(async (message: Message, options?: { logPrefix?: string }): Promise<any> => {
    const logPrefix = options?.logPrefix || 'sendMessage'
    try {
      console.log(`${logPrefix}: sending`, message.type)
      const response = await chrome.runtime.sendMessage(message)
      console.log(`${logPrefix}: got response:`, response)
      return response
    } catch (err) {
      console.log(`${logPrefix}: error:`, err)
      return null
    }
  }, [])

  const sendMessageWithLoading = useCallback(async (message: Message, options?: { logPrefix?: string }): Promise<any> => {
    try {
      setLoading(true)
      setError(null)
      return await sendMessage(message, options)
    } catch (err) {
      setError(String(err))
      return null
    } finally {
      setLoading(false)
    }
  }, [sendMessage])

  const ping = useCallback(async () => {
    const response = await sendMessage({ type: 'PING' }, { logPrefix: 'ping' })
    const connected = response?.type === 'PONG'
    setIsConnected(connected)
    return connected
  }, [sendMessage])

  const loadSettings = useCallback(async () => {
    const response = await sendMessageWithLoading(
      { type: 'GET_SETTINGS' },
      { logPrefix: 'loadSettings' }
    )
    if (response?.type === 'SETTINGS_RESPONSE') {
      setSettings(response.payload ?? null)
    } else if (response?.type === 'ERROR') {
      setError(response.payload.message)
    }
  }, [sendMessageWithLoading])

  const saveSettings = useCallback(async (newSettings: Settings) => {
    const response = await sendMessageWithLoading(
      { type: 'SAVE_SETTINGS', payload: newSettings },
      { logPrefix: 'saveSettings' }
    )
    if (response?.success) {
      setSettings(newSettings)
    } else if (response?.type === 'ERROR' && response.payload) {
      setError(response.payload.message)
    }
  }, [sendMessageWithLoading])

  const scanForm = useCallback(async (mode: ScanMode = 'sequential'): Promise<FormField[] | null> => {
    try {
      setLoading(true)
      setError(null)
      setScanProgress({ current: 0, total: 0, phase: 'extracting' })
      setScanningFields([])

      const response = await chrome.runtime.sendMessage({
        type: 'SCAN_FORM_WITH_MODE',
        payload: { mode }
      })
      console.log('scanForm response:', response)

      if (response?.type === 'SCAN_COMPLETE') {
        setScanProgress(null)
        setScanningFields([])
        return response.payload
      } else if (response?.type === 'ERROR') {
        setError(response.payload.message)
        setScanProgress(null)
        setScanningFields([])
        return null
      }
      return null
    } catch (err) {
      setError(String(err))
      setScanProgress(null)
      setScanningFields([])
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  // 重新验证单个字段
  const reverifyField = useCallback(async (field: FormField): Promise<FormField | null> => {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'REVERIFY_FIELD',
        payload: { field }
      })
      console.log('reverifyField response:', response)

      if (response?.type === 'REVERIFY_FIELD_SUCCESS' || response?.type === 'REVERIFY_FIELD_FAILED') {
        return response.payload
      } else if (response?.type === 'ERROR') {
        setError(response.payload.message)
        return null
      }
      return null
    } catch (err) {
      setError(String(err))
      return null
    }
  }, [])

  // 批量重新验证所有失败字段
  const reverifyAllFailed = useCallback(async (fields: FormField[]): Promise<FormField[] | null> => {
    try {
      setLoading(true)
      setError(null)

      const response = await chrome.runtime.sendMessage({
        type: 'REVERIFY_ALL_FAILED',
        payload: { fields }
      })
      console.log('reverifyAllFailed response:', response)

      if (response?.type === 'REVERIFY_ALL_COMPLETE') {
        return response.payload
      } else if (response?.type === 'ERROR') {
        setError(response.payload.message)
        return null
      }
      return null
    } catch (err) {
      setError(String(err))
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  const extractAndVerifyForm = useCallback(async () => {
    return await sendMessageWithLoading(
      { type: 'EXTRACT_AND_VERIFY_FORM' },
      { logPrefix: 'extractAndVerifyForm' }
    )
  }, [sendMessageWithLoading])

  const startFill = useCallback(async (text: string, fields: FormField[], mode: 'batch' | 'full' = 'batch') => {
    return await sendMessageWithLoading(
      { type: 'START_FILL', payload: { text, fields, mode } },
      { logPrefix: 'startFill' }
    )
  }, [sendMessageWithLoading])

  const confirmFill = useCallback(async (mapping: Record<string, string>, fields: FormField[]) => {
    return await sendMessageWithLoading(
      { type: 'CONFIRM_FILL', payload: { mapping, fields } },
      { logPrefix: 'confirmFill' }
    )
  }, [sendMessageWithLoading])

  const updateFieldLabel = useCallback(async (selector: string, newLabel: string) => {
    return await sendMessage(
      { type: 'UPDATE_FIELD_LABEL', payload: { selector, newLabel } },
      { logPrefix: 'updateFieldLabel' }
    )
  }, [sendMessage])

  const addScanningField = useCallback((field: FormField) => {
    console.log('addScanningField:', field.llmVerifiedLabel || field.label)
    setScanningFields(prev => [...prev, field])
  }, [])

  useEffect(() => {
    console.log('Setting up message listener in useExtension')
    const handleMessage = (message: Message, _sender: chrome.runtime.MessageSender) => {
      console.log('useExtension received message:', message.type, message)
      if (message.type === 'SCAN_PROGRESS') {
        console.log('Setting scanProgress:', message.payload)
        setScanProgress(message.payload)
      } else if (message.type === 'SCAN_FIELD_UPDATE') {
        console.log('Adding scanning field:', message.payload)
        addScanningField(message.payload)
      }
    }

    chrome.runtime.onMessage.addListener(handleMessage)
    console.log('Message listener added')

    return () => {
      console.log('Removing message listener')
      chrome.runtime.onMessage.removeListener(handleMessage)
    }
  }, [addScanningField])

  useEffect(() => {
    ping()
    loadSettings()
  }, [ping, loadSettings])

  return {
    isConnected,
    settings,
    loading,
    error,
    scanProgress,
    scanningFields,
    ping,
    loadSettings,
    saveSettings,
    scanForm,
    reverifyField,
    reverifyAllFailed,
    startFill,
    confirmFill,
    extractAndVerifyForm,
    updateFieldLabel,
    clearError: () => setError(null),
    clearScanProgress: () => {
      setScanProgress(null)
      setScanningFields([])
    }
  }
}
