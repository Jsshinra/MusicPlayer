import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { interpretCommand } from '../utils/interpret-command'
import { playerOrchestrator } from '../../../core/player/player-orchestrator'
import { recordAudio } from '../utils/record-audio'
import { localProvider } from '../../../providers/local/local-provider'
import type { VoiceCommand } from '../utils/interpret-command'

export type VoiceSearchStatus =
  | 'idle'
  | 'loading'      // downloading / loading Whisper model
  | 'listening'    // recording microphone
  | 'processing'   // running Whisper inference
  | 'success'
  | 'error'
  | 'no-match'

export interface VoiceSearchState {
  status: VoiceSearchStatus
  transcript: string
  command: VoiceCommand | null
  errorMessage: string
  secondsLeft: number
  loadingProgress: number   // 0–100 while status === 'loading'
  loadingFile: string
}

const RECORD_MS   = 5_000
const COUNTDOWN_SEC = 5

const INITIAL_STATE: VoiceSearchState = {
  status: 'idle',
  transcript: '',
  command: null,
  errorMessage: '',
  secondsLeft: COUNTDOWN_SEC,
  loadingProgress: 0,
  loadingFile: '',
}

export function useVoiceSearch() {
  const tracks            = useAppStore((s) => s.libraryTracks)
  const playlists         = useAppStore((s) => s.playlists)
  const voiceSearchLang   = useAppStore((s) => s.voiceSearchLang)
  const voiceMicDeviceId  = useAppStore((s) => s.voiceMicDeviceId)
  const setIsVoiceListening = useAppStore((s) => s.setIsVoiceListening)

  const [state, setState] = useState<VoiceSearchState>(INITIAL_STATE)

  const abortRef      = useRef<AbortController | null>(null)
  const dismissedRef  = useRef(false)
  const autoDismissRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Forward Whisper download/load progress from main process
  useEffect(() => {
    window.voiceAPI.onProgress((data) => {
      if (data.status === 'progress' && typeof data.progress === 'number') {
        setState((s) =>
          s.status === 'loading'
            ? { ...s, loadingProgress: data.progress!, loadingFile: data.file ?? '' }
            : s,
        )
      }
    })
    return () => window.voiceAPI.removeProgressListeners()
  }, [])

  const executeCommand = useCallback(
    async (cmd: VoiceCommand) => {
      switch (cmd.type) {
        case 'play-track':
          useAppStore.getState().setPlaybackOrigin('library')
          await playerOrchestrator.playFromQueue(cmd.track, [cmd.track])
          break
        case 'play-playlist': {
          const byId = new Map(tracks.map((t) => [t.id, t]))
          const plTracks = cmd.playlist.trackIds
            .map((id) => byId.get(id))
            .filter(Boolean) as typeof tracks
          if (plTracks.length > 0) {
            useAppStore.getState().setPlaybackOrigin('playlist')
            await playerOrchestrator.playFromQueue(plTracks[0], plTracks)
          }
          break
        }
        case 'pause':    await playerOrchestrator.pause();    break
        case 'resume':   await playerOrchestrator.resume();   break
        case 'next':     await playerOrchestrator.next();     break
        case 'previous': await playerOrchestrator.previous(); break
        case 'volume-up': {
          const v = useAppStore.getState().volume
          useAppStore.getState().setVolume(Math.min(100, v + 10))
          break
        }
        case 'volume-down': {
          const v = useAppStore.getState().volume
          useAppStore.getState().setVolume(Math.max(0, v - 10))
          break
        }
      }
    },
    [tracks],
  )

  const dismiss = useCallback(() => {
    dismissedRef.current = true
    abortRef.current?.abort()
    abortRef.current = null
    if (autoDismissRef.current !== null) {
      clearTimeout(autoDismissRef.current)
      autoDismissRef.current = null
    }
    localProvider.setMuted(false)
    setIsVoiceListening(false)
    setState(INITIAL_STATE)
  }, [setIsVoiceListening])

  const start = useCallback(async () => {
    dismissedRef.current = false
    const abort = new AbortController()
    abortRef.current = abort
    setIsVoiceListening(true)

    // ── Step 1: ensure Whisper is loaded ───────────────────────────────────
    const loaded = await window.voiceAPI.isLoaded()
    if (!loaded) {
      setState((s) => ({ ...s, status: 'loading', loadingProgress: 0, loadingFile: '' }))
      try {
        await window.voiceAPI.load()
      } catch {
        if (dismissedRef.current) return
        setIsVoiceListening(false)
        setState((s) => ({ ...s, status: 'error', errorMessage: 'Failed to load voice model' }))
        return
      }
    }

    if (dismissedRef.current) return

    // ── Step 2: record audio with countdown ────────────────────────────────
    localProvider.setMuted(true)
    setState((s) => ({ ...s, status: 'listening', secondsLeft: COUNTDOWN_SEC }))

    const startTime = Date.now()
    const ticker = setInterval(() => {
      const elapsed = Date.now() - startTime
      const secondsLeft = Math.max(0, COUNTDOWN_SEC - Math.floor(elapsed / 1_000))
      setState((s) => (s.status === 'listening' ? { ...s, secondsLeft } : s))
    }, 200)

    let audioData: Float32Array
    try {
      audioData = await recordAudio(RECORD_MS, abort.signal, voiceMicDeviceId || undefined)
    } catch {
      clearInterval(ticker)
      localProvider.setMuted(false)
      if (dismissedRef.current) return
      setIsVoiceListening(false)
      setState((s) => ({ ...s, status: 'error', errorMessage: 'Microphone access denied' }))
      return
    }

    clearInterval(ticker)
    localProvider.setMuted(false)   // restore audio before transcribing
    if (dismissedRef.current) return

    // ── Step 3: transcribe ─────────────────────────────────────────────────
    setIsVoiceListening(false)
    setState((s) => ({ ...s, status: 'processing', secondsLeft: 0 }))

    let transcript: string
    try {
      const lang = voiceSearchLang.split('-')[0]   // 'es-ES' → 'es'
      transcript = await window.voiceAPI.transcribe(Array.from(audioData), lang)
    } catch {
      if (dismissedRef.current) return
      setState((s) => ({ ...s, status: 'error', errorMessage: 'Transcription failed' }))
      return
    }

    if (dismissedRef.current) return
    setState((s) => ({ ...s, transcript }))

    // ── Step 4: interpret & execute ────────────────────────────────────────
    const cmd = interpretCommand(transcript, tracks, playlists)
    if (cmd) {
      setState((s) => ({ ...s, status: 'success', command: cmd }))
      void executeCommand(cmd)
      autoDismissRef.current = setTimeout(() => {
        autoDismissRef.current = null
        dismiss()
      }, 2500)
    } else {
      setState((s) => ({ ...s, status: 'no-match' }))
    }
  }, [tracks, playlists, voiceSearchLang, voiceMicDeviceId, setIsVoiceListening, executeCommand])

  return { state, start, dismiss }
}
