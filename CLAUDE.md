# MusicPlayer — Context for Claude

## What this is
Electron + React + TypeScript local music player. Plays MP3s and other audio files from the local filesystem. Downloads songs from YouTube via yt-dlp. No Spotify or remote streaming — only local source is implemented even though the architecture has placeholders for other sources.

## Stack
- **Electron 41** with `contextIsolation: true`, `nodeIntegration: false`
- **React 19** + **TypeScript 6**
- **Vite 8** + `vite-plugin-electron`
- **Tailwind CSS v4**
- **Zustand 5** for state (with `persist` middleware backed by a custom `electronStore` via IPC)
- **music-metadata** (main process) / **music-metadata-browser** (renderer fallback) for ID3 tag reading
- **yt-dlp-wrap** to manage the yt-dlp binary, **ffmpeg-static** for audio conversion
- **electron-builder** for packaging

## Project structure
```
electron/
  main.ts            — BrowserWindow, IPC handlers, app lifecycle
  preload.ts         — contextBridge: ipcRenderer, electronStore, fileUtils, libraryAPI, downloadAPI
  library-handler.ts — file copy to MusicApp dir, metadata reading, artwork cache
  downloader.ts      — yt-dlp spawn, progress parsing, new-file detection

src/
  app/
    layout/          — AppLayout.tsx (view router), Sidebar.tsx
    store/           — useAppStore.ts (Zustand: library, queue, playback state, recents, volume)
  core/player/
    music-provider.ts      — abstract interface all providers implement
    player-orchestrator.ts — singleton, manages active provider, sync loop (250ms), autoplay, shuffle, repeat
  features/
    library/
      components/    — LocalLibrarySection.tsx, QueueSection.tsx, RecentTracksSection.tsx
      hooks/         — useLocalLibrary.ts (pickAndImport, importDroppedFiles)
      model/         — local-library-mapper.ts (renderer-side fallback parser)
    downloader/
      components/    — YoutubeDownloader.tsx
      hooks/         — useDownloader.ts, useDepsCheck.ts
  providers/local/   — local-provider.ts (HTMLAudioElement-based), register-local-provider.ts
  shared/
    types/music.ts   — Track, SourceType, PlaybackState
    utils/           — format-time.ts, local-file-uri.ts
```

## IPC surface (preload.ts)
| World name | Methods |
|---|---|
| `window.electronStore` | `getItem`, `setItem`, `removeItem` (sync IPC) |
| `window.fileUtils` | `getPathForFile(file)` — wraps `webUtils.getPathForFile` for drag & drop |
| `window.libraryAPI` | `pickFiles()`, `importFromPath(path)` |
| `window.downloadAPI` | `checkDeps()`, `getMusicDir()`, `start(url, dir)`, `cancel()`, `onProgress`, `onDone`, `onError`, `removeAllListeners` |

## Music file storage
All imported/downloaded songs are **copied** to `~/Music/MusicApp/` (via `copyToMusicDir` in `library-handler.ts`). If a filename already exists, it appends ` (1)`, ` (2)`, etc.

Artwork is cached as files in `userData/artwork-cache/` keyed by SHA1 of the track path — not stored as base64 in the store.

## YouTube downloader (electron/downloader.ts)
- Spawns yt-dlp with `--extract-audio --audio-format mp3 --embed-metadata --embed-thumbnail --no-overwrites`
- **Does NOT use `--restrict-filenames`** — filenames use the real Unicode title
- To detect which files were downloaded, takes a snapshot of `outputDir` MP3s **before** spawning, then diffs after `close`. Uses `readdirSync` (native OS API, UTF-16 on Windows) — this avoids all stdout encoding issues with Unicode filenames.
- Spawns with `PYTHONIOENCODING=utf-8` and `PYTHONUTF8=1` to keep yt-dlp stdout clean
- Progress lines (`[download] X%`) come from stdout and are forwarded to renderer via `download:progress`
- On success emits `download:done` once per new MP3 file found; on error emits `download:error`
- `cancelDownload()` kills the process; the `isCancelling` flag suppresses the error event

## Library import flow
1. **Drag & drop / Add Songs** → `useLocalLibrary.importDroppedFiles` / `pickAndImport`
2. Files with a real OS path go through **main process**: `window.libraryAPI.importFromPath(path)` → `library-handler.readMeta`
3. Files without a path (rare) fall back to **renderer**: `mapFilesToLocalTracks` in `local-library-mapper.ts` using `music-metadata-browser`
4. `readMeta` copies file to MusicApp, reads ID3 tags via `music-metadata`, caches artwork, returns `TrackMeta`
5. Title priority: `common.title` (from tags) → `titleFromPath` (filename minus extension, underscores→spaces)
6. Both paths apply `cleanTitle` before returning

## cleanTitle — what it does (both in library-handler.ts and local-library-mapper.ts)
- Strips control chars / null bytes (`\x00-\x1F`) — some ID3v1 tags null-pad fields
- Replaces `_` with space
- Replaces `|/\` with ` - `
- Removes `(...)` / `[...]` blocks that contain YouTube promo keywords: official, lyric, video, audio, visualizer, hd, hq, 4k, mv, vevo, clip, explicit, clean, remix, version, edit, música
- Removes trailing promo keywords preceded by at least one space/dash: `official`, `oficial`, `official video/audio`, `lyric video`, `visualizer`, `mv`
- Falls back to original title if result is empty

**Important:** The trailing-keyword regex uses `[\s–—-]+` (requires at least one separator before the keyword) instead of `\s*[-–—]?\s*\b` to avoid edge cases in the JS regex engine with zero-width matches.

## Zustand store (useAppStore.ts)
Persisted via `electronStore` (app-store.json in userData). On rehydration (`merge`), `rehydrateTrack` is called on every stored track — it re-derives the `uri` from `localPath` and applies `cleanStoredTitle` to fix any old uncleaned titles already in the store.

Blob URLs and `data:` URIs are stripped at persist time (only `file://` URIs are kept).

`appendLibraryTracks` deduplicates by both `id` and `localPath`.

## Player architecture
`PlayerOrchestrator` (singleton) manages one active `MusicProvider` at a time. A sync loop polls the provider every 250ms to keep the store in sync with actual playback state. Autoplay-on-track-end, repeat (off/one/all), and shuffle are handled in the orchestrator.

Currently only `local` provider is implemented (uses `HTMLAudioElement`).

## Known quirks / decisions to remember
- **No `--restrict-filenames`** in yt-dlp — removing it was intentional to allow Unicode titles. If re-added, the filename-based download detection still works (dir diff approach is encoding-agnostic).
- **Dir diff for download detection** — do NOT go back to parsing `[ExtractAudio] Destination:` from stdout. On Windows, stdout encoding of yt-dlp can corrupt Unicode filenames even with PYTHONIOENCODING set, because the Windows console layer interferes.
- The `local-library-mapper.ts` renderer fallback and `library-handler.ts` must stay in sync — both define their own `cleanTitle`. If you update one, update the other.
- `webSecurity: false` is set on the BrowserWindow to allow `file://` URIs in the renderer without CORS issues.
- The store uses a custom sync `electronStore` (not `localStorage`) because the app runs from a `file://` origin where `localStorage` can be unreliable across reloads in packaged Electron.

## Dev commands
```bash
npm run dev    # Vite dev server + Electron
npm run build  # tsc + vite build + electron-builder (produces installer)
```
