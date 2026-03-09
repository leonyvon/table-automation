import type { Message } from './messages'

// 发送消息到 Background
export function sendMessageToBackground(message: Message): Promise<any> {
  return chrome.runtime.sendMessage(message)
}

// 发送消息到 Content Script (需要 tabId)
export function sendMessageToContentScript(tabId: number, message: Message): Promise<any> {
  return chrome.tabs.sendMessage(tabId, message)
}

// 获取当前活动 tab
export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab || null
}
