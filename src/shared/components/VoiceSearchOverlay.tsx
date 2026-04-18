import type { VoiceSearchState } from '../../features/voice/hooks/useVoiceSearch'
import type { VoiceCommand } from '../../features/voice/utils/interpret-command'
import { useTranslation } from '../i18n/useTranslation'

interface Props {
  state: VoiceSearchState
  onDismiss: () => void
}

function commandLabel(cmd: VoiceCommand): string {
  switch (cmd.type) {
    case 'play-track':    return `Playing "${cmd.track.title}"`
    case 'play-playlist': return `Playing playlist "${cmd.playlist.name}"`
    case 'pause':         return 'Paused'
    case 'resume':        return 'Resumed'
    case 'next':          return 'Next track'
    case 'previous':      return 'Previous track'
    case 'volume-up':     return 'Volume up'
    case 'volume-down':   return 'Volume down'
  }
}

export function VoiceSearchOverlay({ state, onDismiss }: Props) {
  const t = useTranslation()
  const { status, transcript, command, errorMessage, secondsLeft, loadingProgress, loadingFile } = state

  if (status === 'idle') return null

  const isLoading  = status === 'loading'
  const isListening = status === 'listening'
  const isSuccess   = status === 'success'
  const isError     = status === 'error'
  const isNoMatch   = status === 'no-match'
  const isDone      = isSuccess || isError || isNoMatch

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={isDone ? onDismiss : undefined}
    >
      <div
        className="relative flex flex-col items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/95 px-8 py-8 shadow-2xl w-72"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onDismiss}
          className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded text-zinc-600 hover:text-white transition-colors"
        >
          <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
            <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z" />
          </svg>
        </button>

        {/* Icon */}
        <div className="relative flex items-center justify-center">
          {isListening && (
            <span className="absolute inline-flex h-16 w-16 animate-ping rounded-full bg-white/10" />
          )}
          <div className={[
            "relative flex h-14 w-14 items-center justify-center rounded-full border transition-colors",
            isLoading   ? "border-zinc-700 bg-zinc-800"            :
            isListening ? "border-white/30 bg-white/10"            :
            isSuccess   ? "border-green-500/40 bg-green-500/10"    :
            isError || isNoMatch ? "border-red-500/30 bg-red-500/10" :
                          "border-zinc-700 bg-zinc-800"
          ].join(" ")}>
            {isLoading ? (
              /* spinner */
              <svg
                width="24" height="24" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" className="text-zinc-400 animate-spin"
              >
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
              </svg>
            ) : (
              <svg
                width="24" height="24" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round"
                className={
                  isListening ? "text-white" :
                  isSuccess   ? "text-green-400" :
                  isError || isNoMatch ? "text-red-400" :
                  "text-zinc-400"
                }
              >
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            )}
          </div>
        </div>

        {/* Status text */}
        <div className="text-center w-full">
          {isLoading && (
            <>
              <p className="text-sm font-semibold text-white mb-1">{t.loadingVoiceModel}</p>
              {loadingFile && (
                <p className="text-[11px] text-zinc-600 mb-2 truncate max-w-full">
                  {loadingFile.split('/').pop()}
                </p>
              )}
              <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden mb-2">
                <div
                  className="h-full rounded-full bg-white transition-all duration-300"
                  style={{ width: `${loadingProgress}%` }}
                />
              </div>
              <p className="text-[10px] text-zinc-600">
                {loadingProgress > 0
                  ? `${loadingProgress.toFixed(0)}%`
                  : t.firstTimeSetup}
              </p>
            </>
          )}
          {isListening && (
            <>
              <p className="text-sm font-semibold text-white mb-1">{t.listening}</p>
              <p className="text-xs text-zinc-500">{t.secondsRemaining(secondsLeft)}</p>
            </>
          )}
          {status === 'processing' && (
            <p className="text-sm font-semibold text-zinc-300">{t.transcribing}</p>
          )}
          {isSuccess && command && (
            <p className="text-sm font-semibold text-green-400">{commandLabel(command)}</p>
          )}
          {isNoMatch && (
            <p className="text-sm font-semibold text-zinc-400">{t.noCommandMatched}</p>
          )}
          {isError && (
            <p className="text-sm font-semibold text-red-400">{errorMessage}</p>
          )}
        </div>

        {/* Transcript */}
        {transcript && (
          <p className="text-center text-xs text-zinc-500 italic max-w-full truncate">
            "{transcript}"
          </p>
        )}

        {/* Countdown bar (only while listening) */}
        {isListening && (
          <div className="relative h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="absolute left-0 top-0 h-full rounded-full bg-white transition-all"
              style={{ width: `${(secondsLeft / COUNTDOWN_SEC) * 100}%` }}
            />
          </div>
        )}

        {isDone && (
          <p className="text-[10px] text-zinc-700">{t.clickToClose}</p>
        )}
      </div>
    </div>
  )
}

const COUNTDOWN_SEC = 5
