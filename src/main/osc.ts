import { Client } from 'node-osc'
import { clipChatbox } from '../shared/chatbox'

export { clipChatbox }

const host = process.env.VRC_OSC_HOST ?? '127.0.0.1'
const port = Number(process.env.VRC_OSC_PORT ?? 9000)

const WINDOW_MS = 5000
const MAX_IN_WINDOW = 5
const COOLDOWN_MS = 30_000

const sentAt: number[] = []
let cooldownUntil = 0

function assertRateLimit(): void {
  const now = Date.now()
  if (now < cooldownUntil) {
    const wait = Math.ceil((cooldownUntil - now) / 1000)
    throw new Error(`Chatbox の送信制限中です。あと約 ${wait} 秒待ってください。`)
  }
  while (sentAt.length > 0 && now - sentAt[0] > WINDOW_MS) sentAt.shift()
  if (sentAt.length >= MAX_IN_WINDOW) {
    cooldownUntil = now + COOLDOWN_MS
    throw new Error('Chatbox の送信が多すぎます。30秒待ってください。')
  }
  sentAt.push(now)
}

function send(address: string, ...args: Array<string | boolean>): Promise<void> {
  const client = new Client(host, port)
  return new Promise((resolve, reject) => {
    client.send(address, ...args, (error: Error | null) => {
      client.close()
      if (error) reject(error)
      else resolve()
    })
  })
}

export async function setTyping(on: boolean): Promise<void> {
  await send('/chatbox/typing', on)
}

/** Draft into the in-game keyboard. Does not publish the bubble. */
export async function draftChatbox(text: string): Promise<string> {
  const clipped = clipChatbox(text)
  assertRateLimit()
  await setTyping(false)
  await send('/chatbox/input', clipped, false, false)
  return clipped
}

/** Publish immediately to the avatar Chatbox. Nearby players can see it. */
export async function publishChatbox(text: string): Promise<string> {
  const clipped = clipChatbox(text)
  assertRateLimit()
  await setTyping(false)
  await send('/chatbox/input', clipped, true, false)
  return clipped
}
