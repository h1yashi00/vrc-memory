type TranscribeResult = { text?: string }

type Transcriber = (
  audio: Float32Array,
  options: { language: string; task: string },
) => Promise<TranscribeResult | TranscribeResult[]>

let transcriberPromise: Promise<Transcriber> | null = null
let status = '未初期化'

export function getSttStatus(): string {
  return status
}

export async function ensureStt(): Promise<void> {
  if (transcriberPromise) {
    await transcriberPromise
    return
  }
  status = '音声モデルを準備しています（初回はダウンロードします）'
  transcriberPromise = import('@huggingface/transformers').then(async (mod) => {
    const created = await mod.pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
      dtype: 'q8',
    })
    return created as unknown as Transcriber
  })
  try {
    await transcriberPromise
    status = '準備完了'
  } catch (error) {
    transcriberPromise = null
    status = error instanceof Error ? error.message : '音声モデルの読み込みに失敗しました'
    throw error
  }
}

export async function transcribePcm(samples: Float32Array, sampleRate: number): Promise<string> {
  await ensureStt()
  const pcm = sampleRate === 16_000 ? samples : resample(samples, sampleRate, 16_000)
  const transcriber = await transcriberPromise!
  const result = await transcriber(pcm, { language: 'japanese', task: 'transcribe' })
  const parts = Array.isArray(result) ? result : [result]
  return parts
    .map((part) => part.text ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input
  const ratio = fromRate / toRate
  const length = Math.max(1, Math.round(input.length / ratio))
  const output = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const src = i * ratio
    const i0 = Math.floor(src)
    const i1 = Math.min(i0 + 1, input.length - 1)
    const t = src - i0
    output[i] = input[i0] * (1 - t) + input[i1] * t
  }
  return output
}
