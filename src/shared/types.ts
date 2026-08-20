export type Session = {
  id: number
  startedAt: string
  endedAt: string | null
  worldName: string
}

export type Utterance = {
  id: number
  sessionId: number
  createdAt: string
  text: string
}

export type SearchHit = {
  utterance: Utterance
  worldName: string
  score: number
}

export type AskResult = {
  text: string
  publishable: string
}

export type TopicSet = {
  topics: string[]
}

export type AppSettings = {
  consentAccepted: boolean
  alwaysOnTop: boolean
  worldName: string
}

export type AppState = {
  recording: boolean
  consentAccepted: boolean
  alwaysOnTop: boolean
  worldName: string
  currentSession: Session | null
  sttReady: boolean
  sttStatus: string
}

export const CHATBOX_MAX_CHARS = 144
export const DEFAULT_CHAT_MODEL = 'openai/gpt-5.4'
export const DEFAULT_EMBED_MODEL = 'openai/text-embedding-3-small'
