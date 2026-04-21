import { FormEvent, useEffect, useRef, useState } from 'react'
import { useDepsCheck } from '../hooks/useDepsCheck'
import { useDownloader } from '../hooks/useDownloader'
import { useTranslation } from '../../../shared/i18n/useTranslation'

/* ── Icons ──────────────────────────────────────────────────────────────── */

function IconSearch() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.656a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z" />
    </svg>
  )
}

function IconSearchSm() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.656a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z" />
    </svg>
  )
}

function IconDownload() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M.5 9.9a.5.5 0 0 1 .5.5v2.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5a.5.5 0 0 1 1 0v2.5a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-2.5a.5.5 0 0 1 .5-.5z" />
      <path d="M7.646 11.854a.5.5 0 0 0 .708 0l3-3a.5.5 0 0 0-.708-.708L8.5 10.293V1.5a.5.5 0 0 0-1 0v8.793L5.354 8.146a.5.5 0 1 0-.708.708l3 3z" />
    </svg>
  )
}

function IconX() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z" />
    </svg>
  )
}

function IconList() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path fillRule="evenodd" d="M2.5 12a.5.5 0 0 1 .5-.5h10a.5.5 0 0 1 0 1H3a.5.5 0 0 1-.5-.5zm0-4a.5.5 0 0 1 .5-.5h10a.5.5 0 0 1 0 1H3a.5.5 0 0 1-.5-.5zm0-4a.5.5 0 0 1 .5-.5h10a.5.5 0 0 1 0 1H3a.5.5 0 0 1-.5-.5z"/>
    </svg>
  )
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

function formatDuration(seconds: number | null): string {
  if (!seconds) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatViews(count: number | null): string {
  if (!count) return ''
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M views`
  if (count >= 1_000) return `${Math.floor(count / 1_000)}K views`
  return `${count} views`
}

/* ── Sub-components ─────────────────────────────────────────────────────── */

function MissingDepsBanner({
  ytdlp, ffmpeg, checking, onRecheck, onForce,
}: {
  ytdlp: boolean; ffmpeg: boolean; checking: boolean; onRecheck: () => void; onForce: () => void
}) {
  return (
    <div className="rounded-xl border border-red-900/50 bg-red-950/30 px-5 py-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-red-400">Setup failed</p>
        <button type="button" onClick={onRecheck} disabled={checking}
          className="text-[10px] text-zinc-600 underline underline-offset-4 hover:text-zinc-300 disabled:opacity-40 transition-colors">
          {checking ? 'Retrying…' : 'Retry'}
        </button>
      </div>
      <ul className="space-y-2">
        {!ytdlp && (
          <li className="space-y-0.5">
            <p className="text-xs font-medium text-zinc-300"><span className="font-mono">yt-dlp</span> — failed to download</p>
            <p className="text-xs text-zinc-600">Check your internet connection and hit Retry.</p>
          </li>
        )}
        {!ffmpeg && (
          <li className="space-y-0.5">
            <p className="text-xs font-medium text-zinc-300"><span className="font-mono">ffmpeg</span> — bundled binary not found</p>
            <p className="text-xs text-zinc-600">Try reinstalling the app.</p>
          </li>
        )}
      </ul>
      <div className="flex justify-end pt-1">
        <button type="button" onClick={onForce}
          className="text-[10px] text-zinc-600 underline underline-offset-4 hover:text-zinc-400 transition-colors">
          Try anyway
        </button>
      </div>
    </div>
  )
}

function SongResultCard({
  result,
  onDownload,
  onCancel,
  isDownloading,
  isThisDownloading,
  downloadState,
  cancelLabel,
}: {
  result: YoutubeSearchResult
  onDownload: () => void
  onCancel: () => void
  isDownloading: boolean
  isThisDownloading: boolean
  downloadState: ReturnType<typeof useDownloader>['state']
  cancelLabel: string
}) {
  return (
    <div className={[
      "rounded-xl border bg-zinc-900/40 p-3 transition-colors",
      isThisDownloading ? "border-zinc-600/60" : "border-zinc-800/60 hover:border-zinc-700/60",
    ].join(' ')}>
      <div className="flex items-center gap-3">
        <div className="h-14 w-24 shrink-0 rounded-lg overflow-hidden bg-zinc-800">
          <img
            src={result.thumbnail}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
          />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-100 leading-tight line-clamp-2 mb-1">
            {result.title}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-zinc-600">
            {result.channel && <span className="truncate max-w-[120px]">{result.channel}</span>}
            {result.channel && (result.duration || result.viewCount) && <span>·</span>}
            {result.duration != null && <span>{formatDuration(result.duration)}</span>}
            {result.duration != null && result.viewCount && <span>·</span>}
            {result.viewCount && <span>{formatViews(result.viewCount)}</span>}
          </div>
        </div>
        {isThisDownloading ? (
          <button type="button" onClick={onCancel} title={cancelLabel}
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-red-700 hover:text-red-400 transition-colors">
            <IconX />
            <span className="hidden sm:inline">{cancelLabel}</span>
          </button>
        ) : (
          <button type="button" onClick={onDownload} disabled={isDownloading} title="MP3"
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
            <IconDownload />
            <span className="hidden sm:inline">MP3</span>
          </button>
        )}
      </div>
      {isThisDownloading && downloadState.status === 'downloading' && (
        <div className="mt-3 space-y-1.5">
          <div className="relative h-[3px] rounded-full bg-zinc-800 overflow-hidden">
            <div className="absolute inset-y-0 left-0 rounded-full bg-red-500 transition-all duration-300"
              style={{ width: `${downloadState.percent}%` }} />
          </div>
          <div className="flex justify-between text-[10px] tabular-nums text-zinc-600">
            <span>{downloadState.percent.toFixed(1)}%{downloadState.speed ? `  ·  ${downloadState.speed}` : ''}</span>
            {downloadState.eta && <span>ETA {downloadState.eta}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

function PlaylistResultCard({
  result,
  onDownload,
  onCancel,
  isDownloading,
  isThisDownloading,
  downloadState,
  cancelLabel,
  downloadAllLabel,
  tracksLabel,
}: {
  result: YoutubePlaylistResult
  onDownload: () => void
  onCancel: () => void
  isDownloading: boolean
  isThisDownloading: boolean
  downloadState: ReturnType<typeof useDownloader>['state']
  cancelLabel: string
  downloadAllLabel: string
  tracksLabel: (n: number) => string
}) {
  return (
    <div className={[
      "rounded-xl border bg-zinc-900/40 p-3 transition-colors",
      isThisDownloading ? "border-zinc-600/60" : "border-zinc-800/60 hover:border-zinc-700/60",
    ].join(' ')}>
      <div className="flex items-center gap-3">
        <div className="h-14 w-24 shrink-0 rounded-lg overflow-hidden bg-zinc-800 flex items-center justify-center">
          {result.thumbnail ? (
            <img
              src={result.thumbnail}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
            />
          ) : (
            <span className="text-zinc-600"><IconList /></span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-100 leading-tight line-clamp-2 mb-1">
            {result.title}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-zinc-600">
            {result.channel && <span className="truncate max-w-[120px]">{result.channel}</span>}
            {result.channel && result.trackCount && <span>·</span>}
            {result.trackCount && <span>{tracksLabel(result.trackCount)}</span>}
          </div>
        </div>
        {isThisDownloading ? (
          <button type="button" onClick={onCancel} title={cancelLabel}
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-red-700 hover:text-red-400 transition-colors">
            <IconX />
            <span className="hidden sm:inline">{cancelLabel}</span>
          </button>
        ) : (
          <button type="button" onClick={onDownload} disabled={isDownloading} title={downloadAllLabel}
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
            <IconDownload />
            <span className="hidden sm:inline">{downloadAllLabel}</span>
          </button>
        )}
      </div>
      {isThisDownloading && downloadState.status === 'downloading' && (
        <div className="mt-3 space-y-1.5">
          <div className="relative h-[3px] rounded-full bg-zinc-800 overflow-hidden">
            <div className="absolute inset-y-0 left-0 rounded-full bg-red-500 transition-all duration-300"
              style={{ width: `${downloadState.percent}%` }} />
          </div>
          <div className="flex justify-between text-[10px] tabular-nums text-zinc-600">
            {downloadState.playlistCount !== undefined
              ? <span>Pista {downloadState.playlistIndex ?? '?'} de {downloadState.playlistCount}</span>
              : <span>{downloadState.percent.toFixed(1)}%{downloadState.speed ? `  ·  ${downloadState.speed}` : ''}</span>
            }
            {downloadState.eta && <span>ETA {downloadState.eta}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Main component ─────────────────────────────────────────────────────── */

type SearchType = 'songs' | 'playlists' | 'albums'

export function YoutubeBuscador() {
  const t = useTranslation()
  const { recheck, ...deps } = useDepsCheck()
  const [outputDir, setOutputDir] = useState('')
  const [forceEnabled, setForceEnabled] = useState(false)
  const [searchType, setSearchType] = useState<SearchType>('songs')

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [songResults, setSongResults] = useState<YoutubeSearchResult[]>([])
  const [playlistResults, setPlaylistResults] = useState<YoutubePlaylistResult[]>([])
  const [searched, setSearched] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const searchAbortRef = useRef(false)

  useEffect(() => {
    window.downloadAPI.getMusicDir().then(setOutputDir).catch(() => {})
  }, [])

  const { state, start, cancel, reset } = useDownloader(outputDir)

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!q || searching) return

    searchAbortRef.current = false
    setSearching(true)
    setSongResults([])
    setPlaylistResults([])
    setSearched(false)

    if (searchType === 'songs') {
      const res = await window.downloadAPI.search(q, 5)
      if (!searchAbortRef.current) {
        setSongResults(res)
        setSearched(true)
      }
    } else {
      const searchQuery = searchType === 'albums' ? `${q} full album` : q
      const res = await window.downloadAPI.searchPlaylists(searchQuery, 5)
      if (!searchAbortRef.current) {
        setPlaylistResults(res)
        setSearched(true)
      }
    }
    setSearching(false)
  }

  // Clear results when switching tabs
  const handleTabChange = (type: SearchType) => {
    searchAbortRef.current = true
    setSearchType(type)
    setSongResults([])
    setPlaylistResults([])
    setSearched(false)
    setSearching(false)
  }

  const handleDownloadSong = (result: YoutubeSearchResult) => {
    setDownloadingId(result.id)
    start(result.url)
  }

  const handleDownloadPlaylist = (result: YoutubePlaylistResult) => {
    setDownloadingId(result.id)
    start(result.url, result.title)
  }

  const handleCancel = () => {
    cancel()
    setDownloadingId(null)
  }

  const handleReset = () => {
    reset()
    setDownloadingId(null)
  }

  const isReady = deps.checked && (deps.ytdlp && deps.ffmpeg || forceEnabled)
  const isDownloading = state.status === 'downloading'

  return (
    <section className="space-y-6">

      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-1">
          <span className="text-zinc-400"><IconSearch /></span>
          <h2 className="text-base font-semibold tracking-tight text-white">{t.buscador}</h2>
        </div>
        <p className="text-xs text-zinc-600">{t.buscadorDescription}</p>
      </div>

      {!deps.checked && <p className="text-xs text-zinc-600">{t.buscadorSearching}</p>}

      {deps.checked && (!deps.ytdlp || !deps.ffmpeg) && !forceEnabled && (
        <MissingDepsBanner
          ytdlp={deps.ytdlp} ffmpeg={deps.ffmpeg} checking={deps.checking}
          onRecheck={recheck} onForce={() => setForceEnabled(true)}
        />
      )}

      {isReady && (
        <div className="space-y-4">

          {/* Type tabs */}
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900/60 p-0.5 gap-0.5">
            {([
              { key: 'songs'     as SearchType, label: t.buscadorSongs },
              { key: 'playlists' as SearchType, label: t.playlists },
              { key: 'albums'    as SearchType, label: t.buscadorAlbums },
            ]).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => handleTabChange(key)}
                className={[
                  "flex-1 rounded-md py-1.5 text-xs font-medium transition-colors",
                  searchType === key
                    ? "bg-zinc-700 text-white"
                    : "text-zinc-500 hover:text-zinc-300",
                ].join(' ')}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Search bar */}
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="flex-1 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 focus-within:border-zinc-600 transition-colors">
              <span className="shrink-0 text-zinc-600"><IconSearchSm /></span>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                placeholder={
                  searchType === 'songs'
                    ? t.buscadorSongPlaceholder
                    : searchType === 'playlists'
                      ? t.buscadorPlaylistPlaceholder
                      : t.buscadorAlbumPlaceholder
                }
                disabled={isDownloading}
                className="flex-1 bg-transparent py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none disabled:opacity-40"
              />
            </div>
            <button
              type="submit"
              disabled={!query.trim() || searching || isDownloading}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              {searching ? t.buscadorSearching : t.buscadorSearchButton}
            </button>
          </form>

          {/* Searching spinner */}
          {searching && (
            <div className="flex items-center gap-2 py-4 text-xs text-zinc-600">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-zinc-600 border-t-zinc-400 animate-spin" />
              {t.buscadorSearching}
            </div>
          )}

          {/* No results */}
          {!searching && searched && songResults.length === 0 && playlistResults.length === 0 && (
            <p className="py-4 text-xs text-zinc-600 text-center">{t.buscadorNoResults}</p>
          )}

          {/* Song results */}
          {songResults.length > 0 && (
            <ul className="space-y-2">
              {songResults.map((result) => (
                <li key={result.id}>
                  <SongResultCard
                    result={result}
                    onDownload={() => handleDownloadSong(result)}
                    onCancel={handleCancel}
                    isDownloading={isDownloading}
                    isThisDownloading={downloadingId === result.id && isDownloading}
                    downloadState={state}
                    cancelLabel={t.cancel}
                  />
                </li>
              ))}
            </ul>
          )}

          {/* Playlist / album results */}
          {playlistResults.length > 0 && (
            <ul className="space-y-2">
              {playlistResults.map((result) => (
                <li key={result.id}>
                  <PlaylistResultCard
                    result={result}
                    onDownload={() => handleDownloadPlaylist(result)}
                    onCancel={handleCancel}
                    isDownloading={isDownloading}
                    isThisDownloading={downloadingId === result.id && isDownloading}
                    downloadState={state}
                    cancelLabel={t.cancel}
                    downloadAllLabel={t.buscadorDownloadAll}
                    tracksLabel={t.buscadorTracksLabel}
                  />
                </li>
              ))}
            </ul>
          )}

          {/* Done */}
          {state.status === 'done' && (
            <div className="rounded-xl border border-emerald-900/50 bg-emerald-950/30 px-5 py-4 flex items-center justify-between">
              <p className="text-sm text-emerald-400 font-medium">
                {state.createdPlaylistName
                  ? t.buscadorAddedPlaylist(state.tracksAdded, state.createdPlaylistName)
                  : state.tracksAdded > 1
                    ? t.buscadorAddedMany(state.tracksAdded)
                    : t.buscadorAddedOne}
              </p>
              <button type="button" onClick={handleReset}
                className="text-xs text-zinc-600 underline underline-offset-4 hover:text-zinc-300 transition-colors">
                {t.buscadorNewSearch}
              </button>
            </div>
          )}

          {/* Error */}
          {state.status === 'error' && (
            <div className="rounded-xl border border-red-900/50 bg-red-950/30 px-5 py-4 space-y-2">
              <p className="text-sm font-medium text-red-400">{t.buscadorError}</p>
              <p className="text-xs text-zinc-500 break-words">{state.errorMessage}</p>
              <button type="button" onClick={handleReset}
                className="text-xs text-zinc-600 underline underline-offset-4 hover:text-zinc-300 transition-colors">
                {t.buscadorSearchButton}
              </button>
            </div>
          )}

        </div>
      )}
    </section>
  )
}
