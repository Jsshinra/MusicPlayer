import { useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import { formatMsToClock } from '../../../shared/utils/format-time'
import { useTranslation } from '../../../shared/i18n/useTranslation'
import type { Track } from '../../../shared/types/music'

interface Props {
  radioActive: boolean
  radioSeedTrackId: string | null
  radioSessionTrackIds: string[]
  isDownloading: boolean
  isResolving: boolean
  onStartRadio: (track: Track) => Promise<void>
  onPlayRadioTrack: (track: Track, allTracks: Track[]) => void
  onStop: () => void
  onRefresh: () => void
  onReseed: (track: Track) => Promise<void>
  onOpenDownloads: () => void
  onRemoveFromQueue: (trackId: string) => void
  onDeleteTrack: (track: Track) => void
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

function IconTrash() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z"/>
      <path fillRule="evenodd" d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4L4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"/>
    </svg>
  )
}

function IconRemoveQueue() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z"/>
    </svg>
  )
}

function IconDownloads() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M.5 9.9a.5.5 0 0 1 .5.5v2.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5a.5.5 0 0 1 1 0v2.5a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-2.5a.5.5 0 0 1 .5-.5z"/>
      <path d="M7.646 11.854a.5.5 0 0 0 .708 0l3-3a.5.5 0 0 0-.708-.708L8.5 10.293V1.5a.5.5 0 0 0-1 0v8.793L5.354 8.146a.5.5 0 1 0-.708.708l3 3z"/>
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
  canRemoveFromQueue,
  showCovers,
  seedLabel,
  removeFromQueueTitle,
  deleteTitle,
  onPlay,
  onRemoveFromQueue,
  onDelete,
}: {
  track: Track
  index: number
  isPlaying: boolean
  isSeed: boolean
  canRemoveFromQueue: boolean
  showCovers: boolean
  seedLabel: string
  removeFromQueueTitle: string
  deleteTitle: string
  onPlay: () => void
  onRemoveFromQueue?: () => void
  onDelete?: () => void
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
      {showCovers && (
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
      )}

      {/* Info */}
      <div className="min-w-0 flex-1">
        <p className={['truncate text-sm font-medium leading-tight', isPlaying ? 'text-white' : 'text-zinc-200'].join(' ')}>
          {track.title}
        </p>
        <p className="truncate text-xs text-zinc-500 leading-tight mt-0.5">
          {track.artist}
          {isSeed && <span className="ml-2 text-[10px] uppercase tracking-wide text-zinc-600">{seedLabel}</span>}
        </p>
      </div>

      {/* Duration — fades out on hover to reveal actions */}
      <span className="shrink-0 text-xs tabular-nums text-zinc-600 group-hover:opacity-0 transition-opacity duration-100">
        {formatMsToClock(track.durationMs)}
      </span>

      {/* Row actions — absolute, replace duration on hover */}
      {(onRemoveFromQueue || onDelete) && (
        <div className="absolute right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-100">
          {canRemoveFromQueue && onRemoveFromQueue && (
            <button
              onClick={(e) => { e.stopPropagation(); onRemoveFromQueue() }}
              title={removeFromQueueTitle}
              className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-yellow-400 transition-colors"
            >
              <IconRemoveQueue />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete() }}
              title={deleteTitle}
              className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-red-400 transition-colors"
            >
              <IconTrash />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function RadioSection({ radioActive, radioSeedTrackId, radioSessionTrackIds, isDownloading, isResolving, onStartRadio, onPlayRadioTrack, onStop, onRefresh, onReseed, onOpenDownloads, onRemoveFromQueue, onDeleteTrack }: Props) {
  const t = useTranslation()
  const libraryTracks = useAppStore((s) => s.libraryTracks)
  const currentTrack = useAppStore((s) => s.currentTrack)
  const showAlbumCovers = useAppStore((s) => s.showAlbumCovers)
  const [seedSearch, setSeedSearch] = useState('')
  const [showReseedPicker, setShowReseedPicker] = useState(false)
  const [reseedSearch, setReseedSearch] = useState('')

  if (radioActive) {
    const seedTrack = libraryTracks.find((t) => t.id === radioSeedTrackId) ?? null
    const sessionTracks = radioSessionTrackIds
      .map((id) => libraryTracks.find((t) => t.id === id))
      .filter((t): t is Track => t != null)

    const allTracks = [seedTrack, ...sessionTracks].filter((t): t is Track => t != null)

    const playTrack = (track: Track) => {
      onPlayRadioTrack(track, allTracks)
    }

    return (
      <div className="flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-zinc-400">
              <IconRadio />
            </span>
            <h2 className="text-base font-semibold text-white">{t.radio}</h2>
            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
              {t.radioActive}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenDownloads}
              title={t.radioViewDownloadsTitle}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
            >
              <IconDownloads />
              {t.radioDownloads}
            </button>
            <button
              onClick={() => { setShowReseedPicker((v) => !v); setReseedSearch('') }}
              title={t.radioChangeSeedTitle}
              disabled={isResolving}
              className={[
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-40',
                showReseedPicker
                  ? 'border-zinc-600 text-white bg-zinc-800'
                  : 'border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-white',
              ].join(' ')}
            >
              <IconRefresh />
              {t.radioChangeSeed}
            </button>
            <button
              onClick={onRefresh}
              title={t.radioNewSession}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
            >
              {t.radioNewSession}
            </button>
            <button
              onClick={onStop}
              title={t.radioStopTitle}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-red-900 hover:text-red-400 transition-colors"
            >
              <IconStop />
              {t.radioStop}
            </button>
          </div>
        </div>

        {/* Reseed picker */}
        {showReseedPicker && (
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
            <div className="relative">
              <svg
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600"
                width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden
              >
                <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.656a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z"/>
              </svg>
              <input
                autoFocus
                type="text"
                value={reseedSearch}
                onChange={(e) => setReseedSearch(e.target.value)}
                placeholder={t.radioSeedSearch}
                className="w-full rounded-lg bg-zinc-800/60 border border-zinc-800 pl-8 pr-3 py-2 text-sm text-zinc-200 placeholder-zinc-600 outline-none focus:border-zinc-600 transition-colors"
              />
            </div>
            <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
              {libraryTracks
                .filter((track) => {
                  if (!reseedSearch.trim()) return true
                  const q = reseedSearch.toLowerCase()
                  return track.title.toLowerCase().includes(q) || track.artist.toLowerCase().includes(q)
                })
                .map((track) => {
                  const artworkUrl = track.artworkUrl?.startsWith('file://')
                    ? localPathToFileUri(track.artworkUrl.replace('file://', ''))
                    : track.artworkUrl
                  const isCurrent = track.id === radioSeedTrackId
                  return (
                    <div
                      key={track.id}
                      onClick={() => {
                        if (isCurrent) return
                        setShowReseedPicker(false)
                        void onReseed(track)
                      }}
                      className={[
                        'group flex items-center gap-3 rounded-lg px-3 py-2 transition-colors select-none',
                        isCurrent
                          ? 'opacity-40 cursor-default'
                          : 'cursor-pointer hover:bg-zinc-800/50',
                      ].join(' ')}
                    >
                      {showAlbumCovers && (
                        <div className="h-8 w-8 shrink-0 rounded overflow-hidden bg-zinc-800 flex items-center justify-center">
                          {artworkUrl
                            ? <img src={artworkUrl} alt="" className="h-full w-full object-cover" />
                            : <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" className="text-zinc-600"><path d="M6 13c0 1.105-1.12 2-2.5 2S1 14.105 1 13c0-1.104 1.12-2 2.5-2s2.5.896 2.5 2zm9-2c0 1.105-1.12 2-2.5 2s-2.5-.895-2.5-2 1.12-2 2.5-2 2.5.895 2.5 2z" /><path fillRule="evenodd" d="M14 11V2h1v9h-1zM6 3v10H5V3h1z" /><path d="M5 2.905a1 1 0 0 1 .9-.995l8-.8a1 1 0 0 1 1.1.995V3L5 4V2.905z" /></svg>
                          }
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-200 leading-tight">{track.title}</p>
                        <p className="truncate text-xs text-zinc-500 leading-tight mt-0.5">{track.artist}</p>
                      </div>
                      {isCurrent && (
                        <span className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-zinc-500">
                          {t.radioSeedLabel}
                        </span>
                      )}
                    </div>
                  )
                })}
            </div>
          </div>
        )}

        {/* Track list */}
        <div className="flex flex-col gap-0.5">
          {seedTrack && (
            <TrackRow
              key={seedTrack.id}
              track={seedTrack}
              index={1}
              isPlaying={currentTrack?.id === seedTrack.id}
              isSeed
              canRemoveFromQueue={false}
              showCovers={showAlbumCovers}
              seedLabel={t.radioSeedLabel}
              removeFromQueueTitle={t.radioRemoveFromQueue}
              deleteTitle={t.radioDeleteTrack}
              onPlay={() => playTrack(seedTrack)}
              onDelete={() => onDeleteTrack(seedTrack)}
            />
          )}
          {sessionTracks.map((track, i) => {
            const isCurrent = currentTrack?.id === track.id
            return (
              <TrackRow
                key={track.id}
                track={track}
                index={i + 2}
                isPlaying={isCurrent}
                isSeed={false}
                canRemoveFromQueue={!isCurrent}
                showCovers={showAlbumCovers}
                seedLabel={t.radioSeedLabel}
                removeFromQueueTitle={t.radioRemoveFromQueue}
                deleteTitle={t.radioDeleteTrack}
                onPlay={() => playTrack(track)}
                onRemoveFromQueue={() => onRemoveFromQueue(track.id)}
                onDelete={() => onDeleteTrack(track)}
              />
            )
          })}
          {sessionTracks.length === 0 && !isDownloading && (
            <p className="px-3 py-4 text-sm text-zinc-600 italic">
              {t.radioSearchingShort}
            </p>
          )}
          {isDownloading && (
            <div className="flex items-center gap-2 px-3 py-3 text-xs text-zinc-600">
              <svg className="animate-spin shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
              {t.radioDownloadingNext}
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
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-zinc-400">
            <IconRadio />
          </span>
          <div>
            <h2 className="text-base font-semibold text-white leading-tight">{t.radio}</h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              {t.radioSelectSeedHint}
            </p>
          </div>
        </div>
        <button
          onClick={onOpenDownloads}
          title={t.radioViewDownloadsTitle}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
        >
          <IconDownloads />
          {t.radioDownloads}
        </button>
      </div>

      {isResolving && (
        <div className="flex items-center gap-2 rounded-lg bg-zinc-900 border border-zinc-800 px-4 py-3 text-sm text-zinc-400">
          <svg className="animate-spin shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          {t.radioSearchingLong}
        </div>
      )}

      {libraryTracks.length > 0 && (
        <div className="relative">
          <svg
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600"
            width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden
          >
            <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.656a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z"/>
          </svg>
          <input
            type="text"
            value={seedSearch}
            onChange={(e) => setSeedSearch(e.target.value)}
            placeholder={t.radioSeedSearch}
            className="w-full rounded-lg bg-zinc-800/60 border border-zinc-800 pl-8 pr-3 py-2 text-sm text-zinc-200 placeholder-zinc-600 outline-none focus:border-zinc-600 transition-colors"
          />
        </div>
      )}

      {libraryTracks.length === 0 ? (
        <p className="text-sm text-zinc-600 italic px-1">
          {t.radioNoLibrary}
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {libraryTracks.filter((track) => {
            if (!seedSearch.trim()) return true
            const q = seedSearch.toLowerCase()
            return track.title.toLowerCase().includes(q) || track.artist.toLowerCase().includes(q)
          }).map((track, i) => {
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

                {showAlbumCovers && (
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
                )}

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
