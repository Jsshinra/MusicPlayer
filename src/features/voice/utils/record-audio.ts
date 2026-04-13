/**
 * Records audio from the microphone for `durationMs` milliseconds (or until
 * the AbortSignal fires), then resamples to 16 kHz mono Float32Array — the
 * format Whisper expects.
 */
export async function recordAudio(
  durationMs: number,
  signal: AbortSignal,
  deviceId?: string,
): Promise<Float32Array> {
  const audioConstraints: MediaStreamConstraints['audio'] = deviceId
    ? { deviceId: { exact: deviceId } }
    : true
  const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints })
  const recorder = new MediaRecorder(stream)
  const chunks: Blob[] = []

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }

  return new Promise<Float32Array>((resolve, reject) => {
    const cleanup = () => stream.getTracks().forEach((t) => t.stop())

    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop()
      cleanup()
    }

    recorder.onstop = async () => {
      try {
        const blob = new Blob(chunks, { type: recorder.mimeType })
        const arrayBuffer = await blob.arrayBuffer()

        // Decode compressed audio to PCM
        const decodeCtx = new AudioContext()
        const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer)
        await decodeCtx.close()

        // Resample to 16 kHz mono (required by Whisper)
        const TARGET_RATE = 16_000
        const frameCount = Math.ceil(audioBuffer.duration * TARGET_RATE)
        const offlineCtx = new OfflineAudioContext(1, frameCount, TARGET_RATE)
        const src = offlineCtx.createBufferSource()
        src.buffer = audioBuffer
        src.connect(offlineCtx.destination)
        src.start()
        const resampled = await offlineCtx.startRendering()

        resolve(resampled.getChannelData(0))
      } catch (err) {
        reject(err)
      }
    }

    // Abort immediately if signal already fired
    if (signal.aborted) { stop(); return }

    recorder.start()

    const timer = setTimeout(stop, durationMs)
    signal.addEventListener('abort', () => { clearTimeout(timer); stop() }, { once: true })
  })
}
