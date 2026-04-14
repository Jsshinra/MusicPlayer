import { FormEvent, useEffect, useState } from 'react'
import { useDepsCheck } from '../hooks/useDepsCheck'
import { useDownloader } from '../hooks/useDownloader'

/* ── Icons ──────────────────────────────────────────────────────────────── */

function IconSpotify() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm3.669 11.538a.498.498 0 0 1-.686.165c-1.879-1.147-4.243-1.407-7.028-.77a.499.499 0 0 1-.222-.973c3.048-.696 5.662-.397 7.77.892a.5.5 0 0 1 .166.686zm.979-2.178a.624.624 0 0 1-.858.205c-2.15-1.321-5.428-1.704-7.972-.932a.625.625 0 0 1-.362-1.194c2.905-.881 6.517-.454 8.986 1.063a.624.624 0 0 1 .206.858zm.084-2.268C10.154 5.56 5.9 5.419 3.438 6.166a.748.748 0 1 1-.434-1.432c2.825-.857 7.523-.692 10.492 1.07a.747.747 0 1 1-.764 1.288z" />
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
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854z" />
    </svg>
  )
}

function isSpotifyPlaylistUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.hostname === 'open.spotify.com' && u.pathname.startsWith('/playlist/')
  } catch {
    return false
  }
}

/* ── Fetch state ────────────────────────────────────────────────────────── */

type FetchState =
  | { status: 'idle' }
  | { status: 'fetching' }
  | { status: 'ready'; playlist: SpotifyPlaylist }
  | { status: 'error'; message: string }

/* ── Main component ─────────────────────────────────────────────────────── */

export function SpotifyDownloader() {
  const { recheck: _recheck, ...deps } = useDepsCheck()
  const [outputDir, setOutputDir] = useState('')

  const [url, setUrl] = useState('')
  const [playlistName, setPlaylistName] = useState('')
  const [fetchState, setFetchState] = useState<FetchState>({ status: 'idle' })

  useEffect(() => {
    window.downloadAPI.getMusicDir().then(setOutputDir).catch(() => {})
  }, [])

  const { state, startSpotify, cancel, reset } = useDownloader(outputDir)

  const handleUrlChange = (newUrl: string) => {
    setUrl(newUrl)
    setFetchState({ status: 'idle' })
  }

  const handleFetch = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed || !isSpotifyPlaylistUrl(trimmed)) return
    setFetchState({ status: 'fetching' })
    try {
      const playlist = await window.spotifyAPI.scrapePlaylist(trimmed)
      setPlaylistName(playlist.name)
      setFetchState({ status: 'ready', playlist })
    } catch (err) {
      setFetchState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Failed to fetch playlist.',
      })
    }
  }

  const handleDownload = () => {
    if (fetchState.status !== 'ready') return
    startSpotify(fetchState.playlist.tracks, playlistName.trim() || fetchState.playlist.name)
  }

  const handleCancel = () => {
    cancel()
  }

  const handleReset = () => {
    reset()
    setUrl('')
    setPlaylistName('')
    setFetchState({ status: 'idle' })
  }

  const isReady = deps.checked && deps.ytdlp && deps.ffmpeg
  const isDownloading = state.status === 'downloading'
  const urlIsValid = isSpotifyPlaylistUrl(url)

  return (
    <section className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-1">
          <span className="text-emerald-500"><IconSpotify /></span>
          <h2 className="text-base font-semibold tracking-tight text-white">Spotify Downloader</h2>
        </div>
        <p className="text-xs text-zinc-600">
          Paste a Spotify playlist URL — each track will be searched on YouTube and downloaded as MP3.
        </p>
      </div>

      {!deps.checked && <p className="text-xs text-zinc-600">Setting up tools…</p>}

      {isReady && (
        <div className="space-y-4">
          {/* URL form */}
          <form onSubmit={handleFetch} className="flex gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => handleUrlChange(e.currentTarget.value)}
              placeholder="https://open.spotify.com/playlist/…"
              disabled={isDownloading || fetchState.status === 'fetching'}
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-zinc-600 disabled:opacity-40 transition-colors"
            />
            <button
              type="submit"
              disabled={!urlIsValid || isDownloading || fetchState.status === 'fetching'}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-300 hover:border-zinc-500 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Load playlist
            </button>
          </form>

          {url.trim() && !urlIsValid && (
            <p className="text-xs text-red-400/70">
              That doesn't look like a Spotify playlist URL.
            </p>
          )}

          {/* Fetching indicator */}
          {fetchState.status === 'fetching' && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-900/40 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300/80">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-emerald-700 border-t-emerald-400 animate-spin shrink-0" />
              Fetching playlist from Spotify…
            </div>
          )}

          {/* Error */}
          {fetchState.status === 'error' && (
            <div className="rounded-lg border border-red-900/40 bg-red-950/20 px-4 py-3 space-y-1.5">
              <p className="text-xs text-red-400/90">{fetchState.message}</p>
              <button
                type="button"
                onClick={(e) => handleFetch(e)}
                className="text-[10px] text-zinc-600 underline underline-offset-4 hover:text-zinc-300 transition-colors"
              >
                Retry
              </button>
            </div>
          )}

          {/* Ready — playlist preview + download */}
          {fetchState.status === 'ready' && !isDownloading && state.status !== 'done' && (
            <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-emerald-500/80 shrink-0"><IconSpotify /></span>
                  <p className="text-sm font-medium text-white truncate">
                    {fetchState.playlist.name}
                  </p>
                </div>
                <p className="text-[11px] text-emerald-400/60 tabular-nums shrink-0">
                  {fetchState.playlist.tracks.length} tracks
                </p>
              </div>

              {/* Editable playlist name */}
              <div className="space-y-1">
                <label className="text-[10px] font-medium uppercase tracking-widest text-zinc-600">
                  Save as playlist
                </label>
                <input
                  type="text"
                  value={playlistName}
                  onChange={(e) => setPlaylistName(e.currentTarget.value)}
                  placeholder="Playlist name"
                  className="w-full rounded-md border border-emerald-900/30 bg-emerald-950/30 px-3 py-1.5 text-xs text-emerald-100/80 placeholder:text-emerald-900/60 outline-none focus:border-emerald-700/60 transition-colors"
                />
              </div>

              {/* Track list preview — scrollable */}
              <div className="max-h-48 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-900/50">
                <ul className="divide-y divide-zinc-800/60">
                  {fetchState.playlist.tracks.map((t, i) => (
                    <li key={i} className="flex items-center gap-3 px-3 py-1.5">
                      <span className="w-5 text-[10px] tabular-nums text-zinc-600 text-right shrink-0">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-zinc-200 truncate">{t.title}</p>
                        {t.artist && (
                          <p className="text-[10px] text-zinc-600 truncate">{t.artist}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={handleDownload}
                className="w-full flex items-center justify-center gap-2 rounded-md border border-emerald-800/50 bg-emerald-900/30 py-2.5 text-sm font-medium text-emerald-100 hover:border-emerald-600/60 hover:bg-emerald-800/40 hover:text-white transition-colors"
              >
                <IconDownload />
                Download {fetchState.playlist.tracks.length} tracks
              </button>
            </div>
          )}

          {/* Progress */}
          {isDownloading && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-5 py-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300">
                  {state.playlistCount !== undefined
                    ? `Downloading track ${state.playlistIndex ?? '?'} of ${state.playlistCount}…`
                    : 'Downloading…'}
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-zinc-400 tabular-nums">{state.percent.toFixed(0)}%</span>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="flex items-center gap-1 rounded border border-zinc-700 px-2 py-1 text-[10px] text-zinc-400 hover:border-zinc-500 hover:text-white transition-colors"
                  >
                    <IconX /> Cancel
                  </button>
                </div>
              </div>
              <div className="h-1 w-full overflow-hidden rounded bg-zinc-800">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${state.percent}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] tabular-nums text-zinc-600">
                {state.speed && <span>{state.speed}</span>}
                {state.eta && <span>ETA {state.eta}</span>}
              </div>
            </div>
          )}

          {/* Done */}
          {state.status === 'done' && (
            <div className="rounded-xl border border-emerald-900/50 bg-emerald-950/30 px-5 py-4 flex items-center justify-between">
              <p className="text-sm text-emerald-400 font-medium">
                {state.createdPlaylistName
                  ? `Added ${state.tracksAdded} tracks to "${state.createdPlaylistName}"`
                  : `Downloaded ${state.tracksAdded} track${state.tracksAdded === 1 ? '' : 's'}`}
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-zinc-500 hover:text-white transition-colors"
              >
                Download another
              </button>
            </div>
          )}

          {/* Error during download */}
          {state.status === 'error' && (
            <div className="rounded-xl border border-red-900/50 bg-red-950/30 px-5 py-4 space-y-2">
              <p className="text-sm text-red-400 font-medium">Download failed</p>
              <p className="text-xs text-red-300/70">{state.errorMessage}</p>
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-zinc-500 hover:text-white transition-colors"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
