import { describe, expect, it } from 'vitest'
import { clipChatbox } from '../src/shared/chatbox'
import { CHATBOX_MAX_CHARS } from '../src/shared/types'

describe('clipChatbox', () => {
  it('keeps short Japanese text', () => {
    expect(clipChatbox('こんにちは')).toBe('こんにちは')
  })

  it('clips to 144 characters', () => {
    const long = 'あ'.repeat(200)
    const clipped = clipChatbox(long)
    expect(clipped.length).toBe(CHATBOX_MAX_CHARS)
    expect(clipped.endsWith('…')).toBe(true)
  })
})
