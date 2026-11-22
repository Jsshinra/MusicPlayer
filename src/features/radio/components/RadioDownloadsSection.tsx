import { useMemo, useState } from 'react'
import { useAppStore } from '../../../app/store/useAppStore'
import { localPathToFileUri } from '../../../shared/utils/local-file-uri'
import { formatMsToClock } from '../../../shared/utils/format-time'
import { useTranslation } from '../../../shared/i18n/useTranslation'
import { playerOrchestrator } from '../../../core/player/player-orchestrator'
import { CreatePlaylistModal } from '../../playlists/components/CreatePlaylistModal'
import type { Track } from '../../../shared/types/music'

type SortMode = 'recent' | 'oldest' | 'title' | 'artist'

interface Props {
  onBack: () => void
}

function IconBack() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/>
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

function IconPlay() {
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M11.596 8.697l-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393z"/>
    </svg>
  )
}

export function RadioDownloadsSection({ onBack }: Props) {
  const t = useTranslation()
  const libraryTracks = useAppStore((s) => s.libraryTracks)
  const radioDownloadedTrackIds = useAppStore((s) => s.radioDownloadedTrackIds)
  const removeLibraryTracks = useAppStore((s) => s.removeLibraryTracks)
  const clearRadioDownloaded = useAppStore((s) => s.clearRadioDownloaded)
  const currentTrack = useAppStore((s) => s.currentTrack)

  const [sort, setSort] = useState<SortMode>('recent')
  const [confirmClear, setConfirmClear] = useState(false)
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false)

  const tracks = useMemo(() => {
    const byId = new Map(libraryTracks.map((t) => [t.id, t]))
    const list = radioDownloadedTrackIds
      .map((id, i) => ({ t: byId.get(id), order: i }))
      .filter((x): x is { t: Track; order: number } => x.t != null)

    switch (sort) {
      case 'recent': return [...list].reverse().map((x) => x.t)
      case 'oldest': return list.map((x) => x.t)
      case 'title':  return [...list].sort((a, b) => a.t.title.localeCompare(b.t.title)).map((x) => x.t)
      case 'artist': return [...list].sort((a, b) => (a.t.artist ?? '').localeCompare(b.t.artist ?? '')).map((x) => x.t)
    }
  }, [libraryTracks, radioDownloadedTrackIds, sort])

  const handlePlay = (track: Track) => {
    useAppStore.getState().setPlaybackOrigin('radio')
    void playerOrchestrator.playFromQueue(track, tracks)
  }

  const handleDelete = async (track: Track) => {
    await playerOrchestrator.removeTrackFromQueue(track.id)
    removeLibraryTracks([track.id], { purge: true })
    if (track.localPath) window.libraryAPI.deleteFile(track.localPath).catch(() => {})
  }

  const handleDeleteAll = async () => {
    const ids = [...radioDownloadedTrackIds]
    const paths = ids
      .map((id) => libraryTracks.find((t) => t.id === id)?.localPath)
      .filter((p): p is string => Boolean(p))
    for (const id of ids) await playerOrchestrator.removeTrackFromQueue(id)
    removeLibraryTracks(ids, { purge: true })
    clearRadioDownloaded()
    for (const p of paths) window.libraryAPI.deleteFile(p).catch(() => {})
    setConfirmClear(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
          >
            <IconBack />
            {t.radioBack}
          </button>
          <h2 className="text-base font-semibold text-white">{t.radioDownloadsTitle}</h2>
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
            {tracks.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
              className="appearance-none rounded-lg border border-zinc-800 bg-zinc-900 pl-2.5 pr-7 py-1.5 text-xs text-zinc-400 hover:border-zinc-600 hover:text-white transition-colors cursor-pointer"
            >
              <option value="recent">{t.sortMostRecent}</option>
              <option value="oldest">{t.sortOldest}</option>
              <option value="title">{t.sortTitle}</option>
              <option value="artist">{t.sortArtist}</option>
            </select>
            <svg
              width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500"
            >
              <path d="M3.204 5h9.592L8 10.481 3.204 5zm-.753.659l4.796 5.48a1 1 0 0 0 1.506 0l4.796-5.48c.566-.647.106-1.659-.753-1.659H3.204a1 1 0 0 0-.753 1.659z"/>
            </svg>
          </div>
          {tracks.length > 0 && (
            <>
              <button
                onClick={() => setShowCreatePlaylist(true)}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-600 hover:text-white transition-colors"
              >
                {t.radioCreatePlaylist}
              </button>
              <button
                onClick={() => setConfirmClear(true)}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-red-900 hover:text-red-400 transition-colors"
              >
                <IconTrash />
                {t.radioDeleteAll}
              </button>
            </>
          )}
        </div>
      </div>

      {tracks.length === 0 ? (
        <p className="text-sm text-zinc-600 italic px-1">
          {t.radioDownloadsEmpty}
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {tracks.map((track, i) => {
            const isPlaying = currentTrack?.id === track.id
            const artworkUrl = track.artworkUrl?.startsWith('file://')
              ? localPathToFileUri(track.artworkUrl.replace('file://', ''))
              : track.artworkUrl
            return (
              <div
                key={track.id}
                onClick={() => handlePlay(track)}
                className={[
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2 transition-colors cursor-pointer select-none',
                  isPlaying ? 'bg-zinc-800/80' : 'hover:bg-zinc-800/50',
                ].join(' ')}
              >
                <div className="w-6 shrink-0 text-center">
                  <span className="group-hover:hidden text-xs tabular-nums text-zinc-600">{i + 1}</span>
                  <span className="hidden group-hover:flex items-center justify-center text-zinc-400">
                    <IconPlay />
                  </span>
                </div>

                <div className="h-9 w-9 shrink-0 rounded overflow-hidden bg-zinc-800 flex items-center justify-center">
                  {artworkUrl ? (
                    <img src={artworkUrl} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>

                <div className="min-w-0 flex-1">
                  <p className={['truncate text-sm font-medium leading-tight', isPlaying ? 'text-white' : 'text-zinc-200'].join(' ')}>
                    {track.title}
                  </p>
                  <p className="truncate text-xs text-zinc-500 leading-tight mt-0.5">{track.artist}</p>
                </div>

                <span className="shrink-0 text-xs tabular-nums text-zinc-600 group-hover:opacity-0 transition-opacity duration-100">
                  {formatMsToClock(track.durationMs)}
                </span>

                <div className="absolute right-3 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-100">
                  <button
                    onClick={(e) => { e.stopPropagation(); void handleDelete(track) }}
                    title={t.radioDeleteTrack}
                    className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-red-400 transition-colors"
                  >
                    <IconTrash />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showCreatePlaylist && (
        <CreatePlaylistModal
          onClose={() => setShowCreatePlaylist(false)}
          initialSelectedIds={radioDownloadedTrackIds}
          trackPool={tracks}
        />
      )}

      {confirmClear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
          onClick={() => setConfirmClear(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-xl"
          >
            <h3 className="text-base font-semibold text-white">{t.radioDeleteAllTitle}</h3>
            <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
              {t.radioDeleteAllMessage(tracks.length)}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 hover:border-zinc-600 hover:text-white transition-colors"
              >
                {t.noLabel}
              </button>
              <button
                onClick={() => void handleDeleteAll()}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-zinc-200 transition-colors"
              >
                {t.radioDeleteAllConfirmButton}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
