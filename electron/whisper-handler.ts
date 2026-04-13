import { pipeline, env } from '@xenova/transformers'
import { join } from 'node:path'

export interface WhisperProgress {
  status: string
  file?: string
  progress?: number
  name?: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ASRPipeline = any

let _pipe: ASRPipeline | null = null
let _loadPromise: Promise<void> | null = null

/** Call once after app.getPath('userData') is available. */
export function initWhisperCache(userDataPath: string): void {
  env.cacheDir = join(userDataPath, 'whisper-cache')
  env.allowLocalModels = false
}

export async function loadWhisper(
  onProgress: (data: WhisperProgress) => void,
): Promise<void> {
  if (_pipe) return
  if (_loadPromise) {
    await _loadPromise
    return
  }

  const promise = (async () => {
    _pipe = await pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-base',
      { progress_callback: (data: WhisperProgress) => onProgress(data) },
    )
  })()

  _loadPromise = promise
  try {
    await promise
  } finally {
    _loadPromise = null
  }
}

export async function transcribeAudio(
  audioData: number[],
  language: string,
): Promise<string> {
  if (!_pipe) throw new Error('Whisper not loaded')

  const float32 = new Float32Array(audioData)
  const result = await _pipe(float32, { language, task: 'transcribe' })
  const text: string = Array.isArray(result)
    ? (result[0] as { text: string })?.text
    : (result as { text: string })?.text
  return text?.trim() ?? ''
}

export function isWhisperLoaded(): boolean {
  return _pipe !== null
}
