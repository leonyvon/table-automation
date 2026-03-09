import type { FormField, Settings, FillResult, ScanProgress, FillPreview } from './types'

// 消息类型
export type Message =
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'START_FILL'; payload: { text: string; fields: FormField[]; mode?: 'batch' | 'full' } }
  | { type: 'CONFIRM_FILL'; payload: { mapping: Record<string, string>; fields: FormField[] } }
  | { type: 'EXTRACT_AND_VERIFY_FORM' }
  | { type: 'EXTRACT_FORM' }
  | { type: 'FORM_STRUCTURE'; payload: FormField[] }
  | { type: 'FORM_VERIFIED'; payload: { fields: FormField[]; verification: any } }
  | { type: 'FILL_FORM'; payload: { mapping: Record<string, string>; fields: FormField[] } }
  | { type: 'FILL_RESULT'; payload: FillResult }
  | { type: 'FILL_PREVIEW'; payload: FillPreview }
  | { type: 'LLM_RESPONSE'; payload: any }
  | { type: 'GET_SETTINGS' }
  | { type: 'SETTINGS_RESPONSE'; payload: Settings | null }
  | { type: 'SAVE_SETTINGS'; payload: Settings }
  | { type: 'ERROR'; payload: { message: string } }
  | { type: 'PROGRESS'; payload: { step: string; percent?: number } }
  | { type: 'SCAN_FORM' }
  | { type: 'SCAN_FORM_WITH_MODE'; payload: { mode: 'sequential' | 'batch' } }
  | { type: 'SCAN_PROGRESS'; payload: ScanProgress }
  | { type: 'SCAN_FIELD_UPDATE'; payload: FormField }
  | { type: 'SCAN_COMPLETE'; payload: FormField[] }
  | { type: 'UPDATE_FIELD_LABEL'; payload: { selector: string; newLabel: string } }
  | { type: 'REVERIFY_FIELD'; payload: { field: FormField } }
  | { type: 'REVERIFY_FIELD_SUCCESS'; payload: FormField }
  | { type: 'REVERIFY_FIELD_FAILED'; payload: FormField }
  | { type: 'REVERIFY_ALL_FAILED'; payload: { fields: FormField[] } }
  | { type: 'REVERIFY_ALL_COMPLETE'; payload: FormField[] }
