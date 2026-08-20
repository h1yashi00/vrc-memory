import type { VrcMemoryApi } from './index'

declare global {
  interface Window {
    vrcMemory: VrcMemoryApi
  }
}

export {}
