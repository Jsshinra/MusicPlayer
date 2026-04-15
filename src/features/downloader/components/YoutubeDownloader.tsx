import { FormEvent, useEffect, useRef, useState } from 'react'
import { useDepsCheck } from '../hooks/useDepsCheck'
import { useDownloader } from '../hooks/useDownloader'

/* ── Icons ──────────────────────────────────────────────────────────────── */

function IconYouTube() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8.051 1.999h.089c.822.003 4.987.033 6.11.335a2.01 2.01 0 0 1 1.415 1.42c.101.38.172.883.22 1.402l.01.104.022.26.008.104c.065.914.073 1.77.074 1.957v.075c-.001.194-.01 1.108-.082 2.06l-.008.105-.009.104c-.05.572-.124 1.14-.235 1.558a2.01 2.01 0 0 1-1.415 1.42c-1.16.312-5.569.334-6.18.335h-.142c-.309 0-1.587-.006-2.927-.052l-.17-.006-.087-.004-.171-.007-.171-.007c-1.11-.049-2.167-.128-2.654-.26a2.01 2.01 0 0 1-1.415-1.419c-.111-.417-.185-.986-.235-1.558L.09 9.82l-.008-.104A31.4 31.4 0 0 1 0 7.68v-.123c.002-.215.01-.958.064-1.778l.007-.103.003-.052.008-.104.022-.26.01-.104c.048-.519.119-1.023.22-1.402a2.01 2.01 0 0 1 1.415-1.42c.487-.13 1.544-.21 2.654-.26l.17-.007.172-.006.086-.003.171-.007A99.788 99.788 0 0 1 7.858 2h.193zM6.4 5.209v4.818l4.157-2.408L6.4 5.209z" />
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

function IconInfo() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 16A8 8 0 1 0 8 0a8 8 0 0 0 0 16zm.93-9.412-1 4.705c-.07.34.029.533.304.533.194 0 .487-.07.686-.246l-.088.416c-.287.346-.92.598-1.465.598-.703 0-1.002-.422-.808-1.319l.738-3.468c.064-.293.006-.399-.287-.47l-.451-.081.082-.381 2.29-.287zM8 5.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" />
    </svg>
  )
}

function IconSearch() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.099zm-5.242 1.656a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11z" />
    </svg>
  )
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

function isPlaylistUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.searchParams.has('list') || u.pathname.startsWith('/playlist')
  } catch { return false }
}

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

function PlaylistNotice({ name, onNameChange }: { name: string; onNameChange: (v: string) => void }) {
  return (
    <div className="rounded-lg border border-amber-900/40 bg-amber-950/20 px-4 py-3 space-y-2.5">
      <div className="flex items-start gap-2.5">
        <span className="mt-px shrink-0 text-amber-500/80"><IconInfo /></span>
        <p className="text-xs text-amber-200/70 leading-relaxed">
          This looks like a playlist link — <span className="font-medium text-amber-200/90">all tracks will be downloaded</span> and grouped into a playlist.
        </p>
      </div>
      <input
        type="text"
        value={name}
        onChange={(e) => onNameChange(e.currentTarget.value)}
        placeholder="Playlist name (optional)"
        className="w-full rounded-md border border-amber-900/30 bg-amber-950/30 px-3 py-1.5 text-xs text-amber-100/80 placeholder:text-amber-900/60 outline-none focus:border-amber-800/60 transition-colors"
      />
    </div>
  )
}

function ProgressCard({ state, onCancel }: {
  state: ReturnType<typeof useDownloader>['state']
  onCancel: () => void
}) {
  const downloadingLabel = state.playlistCount !== undefined
    ? `Downloading track ${state.playlistIndex ?? '?'} of ${state.playlistCount}…`
    : 'Downloading…'

  if (state.status === 'downloading') return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-5 py-4 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-400 font-medium">{downloadingLabel}</span>
        <div className="flex items-center gap-3">
          <span className="tabular-nums text-zinc-500">{state.percent.toFixed(1)}%</span>
          <button type="button" onClick={onCancel}
            className="text-zinc-600 hover:text-white transition-colors"><IconX /></button>
        </div>
      </div>
      <div className="relative h-[3px] rounded-full bg-zinc-800 overflow-hidden">
        <div className="absolute inset-y-0 left-0 rounded-full bg-red-500 transition-all duration-300"
          style={{ width: `${state.percent}%` }} />
      </div>
      <div className="flex justify-between text-[10px] tabular-nums text-zinc-600">
        {state.speed && <span>{state.speed}</span>}
        {state.eta && <span>ETA {state.eta}</span>}
      </div>
    </div>
  )

  return null
}

/* ── Search results ─────────────────────────────────────────────────────── */

function SearchResultCard({
  result,
  onDownload,
  onCancel,
  isDownloading,
  isThisDownloading,
  downloadState,
}: {
  result: YoutubeSearchResult
  onDownload: () => void
  onCancel: () => void
  isDownloading: boolean
  isThisDownloading: boolean
  downloadState: ReturnType<typeof useDownloader>['state']
}) {
  return (
    <div className={[
      "rounded-xl border bg-zinc-900/40 p-3 transition-colors",
      isThisDownloading ? "border-zinc-600/60" : "border-zinc-800/60 hover:border-zinc-700/60",
    ].join(' ')}>
      <div className="flex items-center gap-3">
        {/* Thumbnail */}
        <div className="h-14 w-24 shrink-0 rounded-lg overflow-hidden bg-zinc-800">
          <img
            src={result.thumbnail}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
          />
        </div>

        {/* Info */}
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

        {/* Action */}
        {isThisDownloading ? (
          <button
            type="button"
            onClick={onCancel}
            title="Cancel download"
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-red-700 hover:text-red-400 transition-colors"
          >
            <IconX />
            <span className="hidden sm:inline">Cancel</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onDownload}
            disabled={isDownloading}
            title="Download as MP3"
            className="shrink-0 flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <IconDownload />
            <span className="hidden sm:inline">MP3</span>
          </button>
        )}
      </div>

      {/* Inline progress */}
      {isThisDownloading && downloadState.status === 'downloading' && (
        <div className="mt-3 space-y-1.5">
          <div className="relative h-[3px] rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-red-500 transition-all duration-300"
              style={{ width: `${downloadState.percent}%` }}
            />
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

/* ── Main component ─────────────────────────────────────────────────────── */

type Mode = 'url' | 'search'

export function YoutubeDownloader() {
  const { recheck, ...deps } = useDepsCheck()
  const [outputDir, setOutputDir] = useState('')
  const [forceEnabled, setForceEnabled] = useState(false)
  const [mode, setMode] = useState<Mode>('url')

  // URL mode state
  const [url, setUrl] = useState('')
  const [playlistName, setPlaylistName] = useState('')

  // Search mode state
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<YoutubeSearchResult[]>([])
  const [searched, setSearched] = useState(false)
  const [downloadingResultId, setDownloadingResultId] = useState<string | null>(null)
  const searchAbortRef = useRef(false)

  useEffect(() => {
    window.downloadAPI.getMusicDir().then(setOutputDir).catch(() => {})
  }, [])

  const { state, start, cancel, reset } = useDownloader(outputDir)

  // ── URL mode ──────────────────────────────────────────────────────────────
  const handleUrlSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed || state.status === 'downloading') return
    start(trimmed, playlistName.trim() || undefined)
  }

  const handleCancel = () => {
    cancel()
    setUrl('')
    setPlaylistName('')
  }
  const handleReset = () => {
    reset()
    setUrl('')
    setPlaylistName('')
    setDownloadingResultId(null)
  }

  // ── Search mode ───────────────────────────────────────────────────────────
  const handleSearch = async (e: FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!q || searching) return

    searchAbortRef.current = false
    setSearching(true)
    setResults([])
    setSearched(false)

    const res = await window.downloadAPI.search(q, 5)

    if (!searchAbortRef.current) {
      setResults(res)
      setSearched(true)
    }
    setSearching(false)
  }

  const handleDownloadResult = (result: YoutubeSearchResult) => {
    setDownloadingResultId(result.id)
    start(result.url)
  }

  const handleCancelResult = () => {
    cancel()
    setDownloadingResultId(null)
  }

  const isReady = deps.checked && (deps.ytdlp && deps.ffmpeg || forceEnabled)

  return (
    <section className="space-y-6">

      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-1">
          <span className="text-red-500"><IconYouTube /></span>
          <h2 className="text-base font-semibold tracking-tight text-white">YouTube Download</h2>
        </div>
        <p className="text-xs text-zinc-600">
          Search for a song or paste a YouTube URL to download as MP3.
        </p>
      </div>

      {!deps.checked && <p className="text-xs text-zinc-600">Setting up tools…</p>}

      {deps.checked && (!deps.ytdlp || !deps.ffmpeg) && !forceEnabled && (
        <MissingDepsBanner
          ytdlp={deps.ytdlp} ffmpeg={deps.ffmpeg} checking={deps.checking}
          onRecheck={recheck} onForce={() => setForceEnabled(true)}
        />
      )}

      {isReady && (
        <div className="space-y-4">

          {/* Mode tabs */}
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900/60 p-0.5 gap-0.5">
            {(['url', 'search'] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={[
                  "flex-1 rounded-md py-1.5 text-xs font-medium transition-colors",
                  mode === m
                    ? "bg-zinc-700 text-white"
                    : "text-zinc-500 hover:text-zinc-300",
                ].join(' ')}
              >
                {m === 'url' ? 'Paste URL' : 'Search'}
              </button>
            ))}
          </div>

          {/* ── URL mode ── */}
          {mode === 'url' && (
            <div className="space-y-4">
              <form onSubmit={handleUrlSubmit} className="flex gap-2">
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.currentTarget.value)}
                  placeholder="https://youtube.com/watch?v=…"
                  disabled={state.status === 'downloading'}
                  className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-zinc-600 disabled:opacity-40 transition-colors"
                />
                {state.status === 'downloading' ? (
                  <button type="button" onClick={handleCancel}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white transition-colors">
                    <IconX /> Cancel
                  </button>
                ) : (
                  <button type="submit" disabled={!url.trim()}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">
                    <IconDownload /> Download
                  </button>
                )}
              </form>

              {state.status === 'idle' && isPlaylistUrl(url) && (
                <PlaylistNotice name={playlistName} onNameChange={setPlaylistName} />
              )}
            </div>
          )}

          {/* ── Search mode ── */}
          {mode === 'search' && (
            <div className="space-y-3">
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="flex-1 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 focus-within:border-zinc-600 transition-colors">
                  <span className="shrink-0 text-zinc-600"><IconSearch /></span>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.currentTarget.value)}
                    placeholder="Artist, song title…"
                    disabled={state.status === 'downloading'}
                    className="flex-1 bg-transparent py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none disabled:opacity-40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!query.trim() || searching || state.status === 'downloading'}
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  {searching ? 'Searching…' : 'Search'}
                </button>
              </form>

              {/* Results */}
              {searching && (
                <div className="flex items-center gap-2 py-4 text-xs text-zinc-600">
                  <span className="inline-block h-3 w-3 rounded-full border-2 border-zinc-600 border-t-zinc-400 animate-spin" />
                  Searching YouTube…
                </div>
              )}

              {!searching && searched && results.length === 0 && (
                <p className="py-4 text-xs text-zinc-600 text-center">No results found.</p>
              )}

              {results.length > 0 && (
                <ul className="space-y-2">
                  {results.map((result) => (
                    <li key={result.id}>
                      <SearchResultCard
                        result={result}
                        onDownload={() => handleDownloadResult(result)}
                        onCancel={handleCancelResult}
                        isDownloading={state.status === 'downloading'}
                        isThisDownloading={downloadingResultId === result.id && state.status === 'downloading'}
                        downloadState={state}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Progress — shown in both modes while downloading */}
          <ProgressCard state={state} onCancel={handleCancel} />

          {/* Done */}
          {state.status === 'done' && (
            <div className="rounded-xl border border-emerald-900/50 bg-emerald-950/30 px-5 py-4 flex items-center justify-between">
              <p className="text-sm text-emerald-400 font-medium">
                {state.createdPlaylistName
                  ? `${state.tracksAdded} tracks added · playlist "${state.createdPlaylistName}" created`
                  : state.tracksAdded > 1 ? `${state.tracksAdded} tracks added to library` : 'Added to library'}
              </p>
              <button type="button" onClick={handleReset}
                className="text-xs text-zinc-600 underline underline-offset-4 hover:text-zinc-300 transition-colors">
                Download another
              </button>
            </div>
          )}

          {/* Error */}
          {state.status === 'error' && (
            <div className="rounded-xl border border-red-900/50 bg-red-950/30 px-5 py-4 space-y-2">
              <p className="text-sm font-medium text-red-400">Download failed</p>
              <p className="text-xs text-zinc-500 break-words">{state.errorMessage}</p>
              <button type="button" onClick={handleReset}
                className="text-xs text-zinc-600 underline underline-offset-4 hover:text-zinc-300 transition-colors">
                Try again
              </button>
            </div>
          )}

          {outputDir && (
            <p className="text-[10px] text-zinc-700">
              Saving to: <span className="font-mono text-zinc-600">{outputDir}</span>
            </p>
          )}

        </div>
      )}
    </section>
  )
}
