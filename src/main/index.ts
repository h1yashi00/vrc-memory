import { app, BrowserWindow, globalShortcut, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AppState } from '../shared/types'
import {
  createSession,
  deleteAll,
  deleteSession,
  endSession,
  insertUtterance,
  keywordSearch,
  listSessions,
  listUtterances,
  recentUtterances,
} from './db'
import { askAboutMemory, embedText, searchMemories, suggestTopics } from './ai'
import { draftChatbox, publishChatbox } from './osc'
import { loadSettings, saveSettings } from './settings'
import { loadLocalEnv } from './envfile'
import { ensureStt, getSttStatus, transcribePcm } from './stt'

let mainWindow: BrowserWindow | null = null
let currentSessionId: number | null = null
let recording = false
let sttReady = false

function send(channel: string, payload?: unknown): void {
  mainWindow?.webContents.send(channel, payload)
}

function snapshot(): AppState {
  const settings = loadSettings()
  return {
    recording,
    consentAccepted: settings.consentAccepted,
    alwaysOnTop: settings.alwaysOnTop,
    worldName: settings.worldName,
    currentSession:
      currentSessionId === null
        ? null
        : listSessions().find((session) => session.id === currentSessionId) ?? null,
    sttReady,
    sttStatus: getSttStatus(),
  }
}

function preloadScript(): string {
  const mjs = join(__dirname, '../preload/index.mjs')
  const js = join(__dirname, '../preload/index.js')
  return existsSync(js) ? js : mjs
}

function createWindow(): void {
  const settings = loadSettings()
  mainWindow = new BrowserWindow({
    width: 440,
    height: 760,
    minWidth: 380,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    alwaysOnTop: settings.alwaysOnTop,
    title: 'VRC Memory',
    webPreferences: {
      preload: preloadScript(),
      sandbox: false,
      contextIsolation: true,
    },
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerShortcuts(): void {
  const bind = (accelerator: string, fn: () => void) => {
    try {
      globalShortcut.register(accelerator, fn)
    } catch (error) {
      console.warn('shortcut failed', accelerator, error)
    }
  }

  bind('CommandOrControl+Shift+R', () => {
    void toggleRecording()
  })
  bind('CommandOrControl+Shift+A', () => {
    mainWindow?.show()
    mainWindow?.focus()
    send('hotkey', 'ask')
  })
  bind('CommandOrControl+Shift+T', () => {
    mainWindow?.show()
    send('hotkey', 'topics')
  })
  bind('CommandOrControl+Shift+D', () => {
    send('hotkey', 'draft')
  })
  bind('CommandOrControl+Shift+P', () => {
    send('hotkey', 'publish')
  })
}

async function toggleRecording(): Promise<{ recording: boolean }> {
  const settings = loadSettings()
  if (!settings.consentAccepted) {
    throw new Error('先に録音の同意が必要です。')
  }
  if (!recording) {
    const session = createSession(settings.worldName)
    currentSessionId = session.id
    recording = true
    send('state', snapshot())
    return { recording }
  }
  if (currentSessionId !== null) endSession(currentSessionId)
  recording = false
  send('state', snapshot())
  return { recording }
}

function registerIpc(): void {
  ipcMain.handle('get-state', () => snapshot())
  ipcMain.handle('accept-consent', () => {
    saveSettings({ consentAccepted: true })
    return snapshot()
  })
  ipcMain.handle('set-always-on-top', (_event, value: boolean) => {
    saveSettings({ alwaysOnTop: value })
    mainWindow?.setAlwaysOnTop(value)
    return snapshot()
  })
  ipcMain.handle('set-world-name', (_event, worldName: string) => {
    saveSettings({ worldName })
    return snapshot()
  })
  ipcMain.handle('toggle-recording', () => toggleRecording())
  ipcMain.handle('list-sessions', () => listSessions())
  ipcMain.handle('list-utterances', (_event, sessionId: number) => listUtterances(sessionId))
  ipcMain.handle('recent-utterances', (_event, limit?: number) => recentUtterances(limit ?? 40))
  ipcMain.handle('keyword-search', (_event, query: string) => keywordSearch(query))
  ipcMain.handle('memory-search', async (_event, query: string) => searchMemories(query))
  ipcMain.handle('ask', async (_event, question: string) => askAboutMemory(question))
  ipcMain.handle('suggest-topics', async () => suggestTopics())
  ipcMain.handle('draft-chatbox', async (_event, text: string) => draftChatbox(text))
  ipcMain.handle('publish-chatbox', async (_event, text: string) => publishChatbox(text))
  ipcMain.handle('delete-session', (_event, id: number) => {
    deleteSession(id)
    if (currentSessionId === id) {
      currentSessionId = null
      recording = false
    }
    return snapshot()
  })
  ipcMain.handle('delete-all', () => {
    deleteAll()
    currentSessionId = null
    recording = false
    return snapshot()
  })
  ipcMain.handle('transcribe-chunk', async (_event, payload: { samples: number[]; sampleRate: number }) => {
    if (!recording || currentSessionId === null) {
      throw new Error('記録中ではありません。')
    }
    const pcm = Float32Array.from(payload.samples)
    const text = await transcribePcm(pcm, payload.sampleRate)
    if (!text) return null
    let embedding: number[] | null = null
    try {
      embedding = await embedText(text)
    } catch (error) {
      console.warn('embed failed', error)
    }
    const utterance = insertUtterance(currentSessionId, text, embedding)
    send('utterance', utterance)
    return utterance
  })
  ipcMain.handle('add-note', async (_event, text: string) => {
    const settings = loadSettings()
    if (!settings.consentAccepted) throw new Error('先に同意が必要です。')
    if (currentSessionId === null) {
      const session = createSession(settings.worldName)
      currentSessionId = session.id
    }
    const trimmed = text.trim()
    if (!trimmed) return null
    let embedding: number[] | null = null
    try {
      embedding = await embedText(trimmed)
    } catch (error) {
      console.warn('embed failed', error)
    }
    const utterance = insertUtterance(currentSessionId, trimmed, embedding)
    send('utterance', utterance)
    return utterance
  })
}

app.whenReady().then(async () => {
  loadLocalEnv()
  if (process.platform === 'win32') {
    app.setAppUserModelId('dev.vrcmemory.app')
  }
  registerIpc()
  createWindow()
  registerShortcuts()
  try {
    await ensureStt()
    sttReady = true
  } catch (error) {
    sttReady = false
    console.warn(error)
  }
  send('state', snapshot())
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  if (currentSessionId !== null && recording) endSession(currentSessionId)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
