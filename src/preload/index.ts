import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, AskResult, SearchHit, Session, TopicSet, Utterance } from '../shared/types'

const api = {
  getState: (): Promise<AppState> => ipcRenderer.invoke('get-state'),
  acceptConsent: (): Promise<AppState> => ipcRenderer.invoke('accept-consent'),
  setAlwaysOnTop: (value: boolean): Promise<AppState> =>
    ipcRenderer.invoke('set-always-on-top', value),
  setWorldName: (worldName: string): Promise<AppState> =>
    ipcRenderer.invoke('set-world-name', worldName),
  toggleRecording: (): Promise<{ recording: boolean }> => ipcRenderer.invoke('toggle-recording'),
  listSessions: (): Promise<Session[]> => ipcRenderer.invoke('list-sessions'),
  listUtterances: (sessionId: number): Promise<Utterance[]> =>
    ipcRenderer.invoke('list-utterances', sessionId),
  recentUtterances: (limit?: number): Promise<Utterance[]> =>
    ipcRenderer.invoke('recent-utterances', limit),
  keywordSearch: (query: string): Promise<SearchHit[]> => ipcRenderer.invoke('keyword-search', query),
  memorySearch: (query: string): Promise<SearchHit[]> => ipcRenderer.invoke('memory-search', query),
  ask: (question: string): Promise<AskResult> => ipcRenderer.invoke('ask', question),
  suggestTopics: (): Promise<TopicSet> => ipcRenderer.invoke('suggest-topics'),
  draftChatbox: (text: string): Promise<string> => ipcRenderer.invoke('draft-chatbox', text),
  publishChatbox: (text: string): Promise<string> => ipcRenderer.invoke('publish-chatbox', text),
  deleteSession: (id: number): Promise<AppState> => ipcRenderer.invoke('delete-session', id),
  deleteAll: (): Promise<AppState> => ipcRenderer.invoke('delete-all'),
  transcribeChunk: (samples: number[], sampleRate: number): Promise<Utterance | null> =>
    ipcRenderer.invoke('transcribe-chunk', { samples, sampleRate }),
  addNote: (text: string): Promise<Utterance | null> => ipcRenderer.invoke('add-note', text),
  onState: (handler: (state: AppState) => void) => {
    const listener = (_event: unknown, state: AppState) => handler(state)
    ipcRenderer.on('state', listener)
    return () => ipcRenderer.removeListener('state', listener)
  },
  onUtterance: (handler: (utterance: Utterance) => void) => {
    const listener = (_event: unknown, utterance: Utterance) => handler(utterance)
    ipcRenderer.on('utterance', listener)
    return () => ipcRenderer.removeListener('utterance', listener)
  },
  onHotkey: (handler: (name: string) => void) => {
    const listener = (_event: unknown, name: string) => handler(name)
    ipcRenderer.on('hotkey', listener)
    return () => ipcRenderer.removeListener('hotkey', listener)
  },
}

contextBridge.exposeInMainWorld('vrcMemory', api)

export type VrcMemoryApi = typeof api
