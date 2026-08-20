import { CHATBOX_MAX_CHARS } from './types'

export function clipChatbox(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (normalized.length <= CHATBOX_MAX_CHARS) return normalized
  return normalized.slice(0, CHATBOX_MAX_CHARS - 1) + '…'
}
