import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import { formatMsToClock } from '../../../shared/utils/format-time'
import type { Track } from '../../../shared/types/music'
import { playerOrchestrator } from '../../../core/player/player-orchestrator'

interface Props {
  radioActive: boolean
  radioSeedTrackId: string | null
  radioSessionTrackIds: string[]
  isDownloading: boolean
  isResolving: boolean
  onStartRadio: (track: Track) => Promise<void>
  onStop: () => void
  onRefresh: () => void
}

function IconRadio() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M3.05 3.05a7 7 0 0 0 0 9.9.5.5 0 0 1-.707.707 8 8 0 0 1 0-11.314.5.5 0 0 1 .707.707zm2.122 2.122a4 4 0 0 0 0 5.656.5.5 0 1 1-.707.707 5 5 0 0 1 0-7.07.5.5 0 0 1 .707.707zm5.656-.707a.5.5 0 0 1 .707 0 5 5 0 0 1 0 7.07.5.5 0 0 1-.707-.707 4 4 0 0 0 0-5.656.5.5 0 0 1 0-.707zm2.122-2.122a.5.5 0 0 1 .707 0 8 8 0 0 1 0 11.314.5.5 0 0 1-.707-.707 7 7 0 0 0 0-9.9.5.5 0 0 1 0-.707zM8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 8a2 2 0 1 1 4 0 2 2 0 0 1-4 0z"/>
    </svg>
  )
}

function IconStop() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M5 3.5h6A1.5 1.5 0 0 1 12.5 5v6a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 11V5A1.5 1.5 0 0 1 5 3.5z"/>
    </svg>
  )
}

function IconRefresh() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path fillRule="evenodd" d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 0 1 .908-.417A6 6 0 1 1 8 2v1z"/>
      <path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466z"/>
    </svg>
  )
}

function IconPlay() {
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M11.596 8.697l-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393z"/>
    </svg>
  )
}

function TrackRow({
  track,
  index,
  isPlaying,
  isSeed,
  onPlay,
}: {
  track: Track
  index: number
  isPlaying: boolean
  isSeed: boolean
  onPlay: () => void
}) {
  return (
    <div
      className={[
        'group relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors cursor-pointer select-none',
        isPlaying
          ? 'bg-zinc-800/80'
          : 'hover:bg-zinc-800/50',
      ].join(' ')}
      onClick={onPlay}
    >
      {/* Index / play icon */}
      <div className="w-6 shrink-0 text-center">
        <span className="group-hover:hidden text-xs tabular-nums text-zinc-600">
          {index}
        </span>
        <span className="hidden group-hover:flex items-center justify-center text-zinc-400">
          <IconPlay />
        </span>
      </div>

      {/* Artwork */}
      <div className="h-9 w-9 shrink-0 rounded overflow-hidden bg-zinc-800 flex items-center justify-center">
        {track.artworkUrl ? (
          <img src={track.artworkUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" className="text-zinc-600">
            <path d="M6 13c0 1.105-1.12 2-2.5 2S1 14.105 1 13c0-1.104 1.12-2 2.5-2s2.5.896 2.5 2zm9-2c0 1.105-1.12 2-2.5 2s-2.5-.895-2.5-2 1.12-2 2.5-2 2.5.895 2.5 2z" />
            <path fillRule="evenodd" d="M14 11V2h1v9h-1zM6 3v10H5V3h1z" />
            <path d="M5 2.905a1 1 0 0 1 .9-.995l8-.8a1 1 0 0 1 1.1.995V3L5 4V2.905z" />
          </svg>
        )}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <p className={['truncate text-sm font-medium leading-tight', isPlaying ? 'text-white' : 'text-zinc-200'].join(' ')}>
          {track.title}
        </p>
        <p className="truncate text-xs text-zinc-500 leading-tight mt-0.5">
          {track.artist}
          {isSeed && <span className="ml-2 text-[10px] uppercase tracking-wide text-zinc-600">seed</span>}
        </p>
      </div>

      {/* Duration */}
      <span className="shrink-0 text-xs tabular-nums text-zinc-600">
        {formatMsToClock(track.durationMs)}
      </span>
    </div>
  )
}

export function RadioSection({ radioActive, radioSeedTrackId, radioSessionTrackIds, isDownloading, isResolving, onStartRadio, onStop, onRefresh }: Props) {
  const libraryTracks = useAppStore((s) => s.libraryTracks)
  const currentTrack = useAppStore((s) => s.currentTrack)

  if (radioActive) {
    const seedTrack = libraryTracks.find((t) => t.id === radioSeedTrackId) ?? null
    const sessionTracks = radioSessionTrackIds
      .map((id) => libraryTracks.find((t) => t.id === id))
      .filter((t): t is Track => t != null)

    const playTrack = (track: Track) => {
      const allTracks = [seedTrack, ...sessionTracks].filter((t): t is Track => t != null)
      void playerOrchestrator.playFromQueue(track, allTracks)
    }

    return (
      <div className="flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-zinc-400">
              <IconRadio />
            </span>
            <h2 className="text-base font-semibold text-white">Radio</h2>
            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
              Activa
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onRefresh}
              title="Nueva sesión"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
            >
              <IconRefresh />
              Nueva sesión
            </button>
            <button
              onClick={onStop}
              title="Detener radio"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-red-900 hover:text-red-400 transition-colors"
            >
              <IconStop />
              Detener
            </button>
          </div>
        </div>

        {/* Track list */}
        <div className="flex flex-col gap-0.5">
          {seedTrack && (
            <TrackRow
              key={seedTrack.id}
              track={seedTrack}
              index={1}
              isPlaying={currentTrack?.id === seedTrack.id}
              isSeed
              onPlay={() => playTrack(seedTrack)}
            />
          )}
          {sessionTracks.map((track, i) => (
            <TrackRow
              key={track.id}
              track={track}
              index={i + 2}
              isPlaying={currentTrack?.id === track.id}
              isSeed={false}
              onPlay={() => playTrack(track)}
            />
          ))}
          {sessionTracks.length === 0 && !isDownloading && (
            <p className="px-3 py-4 text-sm text-zinc-600 italic">
              Buscando canciones similares…
            </p>
          )}
          {isDownloading && (
            <div className="flex items-center gap-2 px-3 py-3 text-xs text-zinc-600">
              <svg className="animate-spin shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
              Descargando próxima canción…
            </div>
          )}
        </div>
      </div>
    )
  }

  // Idle: show library to pick a seed
  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <span className="text-zinc-400">
          <IconRadio />
        </span>
        <div>
          <h2 className="text-base font-semibold text-white leading-tight">Radio</h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Selecciona una canción para iniciar la radio
          </p>
        </div>
      </div>

      {isResolving && (
        <div className="flex items-center gap-2 rounded-lg bg-zinc-900 border border-zinc-800 px-4 py-3 text-sm text-zinc-400">
          <svg className="animate-spin shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          Buscando canciones similares en YouTube…
        </div>
      )}

      {libraryTracks.length === 0 ? (
        <p className="text-sm text-zinc-600 italic px-1">
          No hay canciones en la biblioteca.
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {libraryTracks.map((track, i) => {
            const artworkUrl = track.artworkUrl?.startsWith('file://')
              ? localPathToFileUri(track.artworkUrl.replace('file://', ''))
              : track.artworkUrl

            return (
              <div
                key={track.id}
                onClick={() => !isResolving && void onStartRadio(track)}
                className={[
                  'group flex items-center gap-3 rounded-lg px-3 py-2 transition-colors select-none',
                  isResolving
                    ? 'cursor-not-allowed opacity-50'
                    : 'cursor-pointer hover:bg-zinc-800/50',
                ].join(' ')}
              >
                <div className="w-6 shrink-0 text-center">
                  <span className="group-hover:hidden text-xs tabular-nums text-zinc-600">
                    {i + 1}
                  </span>
                  <span className="hidden group-hover:flex items-center justify-center text-zinc-400">
                    <IconRadio />
                  </span>
                </div>

                <div className="h-9 w-9 shrink-0 rounded overflow-hidden bg-zinc-800 flex items-center justify-center">
                  {artworkUrl ? (
                    <img src={artworkUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" className="text-zinc-600">
                      <path d="M6 13c0 1.105-1.12 2-2.5 2S1 14.105 1 13c0-1.104 1.12-2 2.5-2s2.5.896 2.5 2zm9-2c0 1.105-1.12 2-2.5 2s-2.5-.895-2.5-2 1.12-2 2.5-2 2.5.895 2.5 2z" />
                      <path fillRule="evenodd" d="M14 11V2h1v9h-1zM6 3v10H5V3h1z" />
                      <path d="M5 2.905a1 1 0 0 1 .9-.995l8-.8a1 1 0 0 1 1.1.995V3L5 4V2.905z" />
                    </svg>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-200 leading-tight">
                    {track.title}
                  </p>
                  <p className="truncate text-xs text-zinc-500 leading-tight mt-0.5">
                    {track.artist}
                  </p>
                </div>

                <span className="shrink-0 text-xs tabular-nums text-zinc-600">
                  {formatMsToClock(track.durationMs)}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
