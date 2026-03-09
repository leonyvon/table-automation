import type { Message } from './shared/messages'
import type { FormField } from './shared/types'
import { scanFormFields } from './content/scanner'
import { fillForm } from './content/filler'

console.log('Content Script loaded - Table Automation')

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  console.log('Content Script received message:', message.type)

  switch (message.type) {
    case 'PING':
      sendResponse({ type: 'PONG' })
      return false

    case 'EXTRACT_FORM':
      handleExtractForm(sendResponse)
      return false

    case 'SCAN_FORM':
      handleScanForm(sendResponse)
      return false

    case 'FILL_FORM':
      handleFillForm(message.payload, sendResponse)
      return false

    default:
      sendResponse({ type: 'ERROR', payload: { message: 'Unknown message type' } })
      return false
  }
})

function handleExtractForm(sendResponse: (response: any) => void) {
  console.log('handleExtractForm - TODO')
  sendResponse({ type: 'ERROR', payload: { message: 'Not implemented yet' } })
}

function handleScanForm(sendResponse: (response: any) => void) {
  try {
    console.log('Scanning form fields...')
    const fields = scanFormFields()
    sendResponse({
      type: 'FORM_STRUCTURE',
      payload: fields
    })
  } catch (error) {
    console.error('Error scanning form:', error)
    sendResponse({
      type: 'ERROR',
      payload: { message: String(error) }
    })
  }
}

function handleFillForm(
  payload: { mapping: Record<string, string>, fields: FormField[] },
  sendResponse: (response: any) => void
) {
  try {
    console.log('Filling form with mapping:', payload.mapping)

    const result = fillForm({
      mapping: payload.mapping,
      fields: payload.fields
    })

    console.log('Fill result:', result)
    sendResponse({
      type: 'FILL_RESULT',
      payload: result
    })
  } catch (error) {
    console.error('Fill form error:', error)
    sendResponse({
      type: 'ERROR',
      payload: { message: String(error) }
    })
  }
}
