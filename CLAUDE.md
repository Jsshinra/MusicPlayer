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
    playlists/
      components/    — CreatePlaylistModal.tsx, PlaylistDetailView.tsx
  providers/local/   — local-provider.ts (HTMLAudioElement-based), register-local-provider.ts
    playlists/
      components/    — CreatePlaylistModal.tsx, PlaylistDetailView.tsx
  providers/local/   — local-provider.ts (HTMLAudioElement-based), register-local-provider.ts
  shared/
    types/music.ts   — Track, SourceType, PlaybackState, Playlist
    utils/           — format-time.ts, local-file-uri.ts
```

## IPC surface (preload.ts)
| World name | Methods |
|---|---|
| `window.electronStore` | `getItem`, `setItem`, `removeItem` (sync IPC) |
| `window.fileUtils` | `getPathForFile(file)` — wraps `webUtils.getPathForFile` for drag & drop |
| `window.libraryAPI` | `pickFiles()`, `importFromPath(path)` |
| `window.playlistAPI` | `pickCover()` — opens image file dialog, copies to `userData/playlist-covers/`, returns absolute path or null |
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

**Persisted slices:** `libraryTracks`, `recentTracks`, `queue`, `playlists`, `currentQueueIndex`, `currentTrack`, `volume`, `searchQuery`, `shuffleEnabled`, `repeatMode`. Playback state (`playbackState`, `progressMs`, `durationMs`) is NOT persisted — always resets to idle on launch.

## Player architecture
`PlayerOrchestrator` (singleton) manages one active `MusicProvider` at a time. A sync loop polls the provider every 250ms to keep the store in sync with actual playback state. Autoplay-on-track-end, repeat (off/one/all), and shuffle are handled in the orchestrator.

Currently only `local` provider is implemented (uses `HTMLAudioElement`).

## Playlists system
- `Playlist` type: `{ id, name, trackIds: string[], coverPath?: string, createdAt: number }`
- `trackIds` stores `Track.id` values. Tracks deleted from the library are silently filtered out when rendering a playlist (not auto-removed from `trackIds`).
- Cover images are copied to `userData/playlist-covers/` via `pickAndSavePlaylistCover()` in `library-handler.ts`. The IPC handler is `playlist:pick-cover`. If the user picks a cover then cancels the create modal, the copied file is orphaned (acceptable tradeoff for simplicity).
- `CreatePlaylistModal` — rendered at `AppLayout` level (above Sidebar), triggered by the `+` button in the sidebar's Playlists section. Lets you pick a cover, set a name, and select songs from the library with checkboxes.
- `PlaylistDetailView` — shows cover (click to change), name, "Play all", "Delete playlist", and a track list where each row has "Add to queue" and "Remove from playlist" actions.
- Navigation: `ActiveView` includes `"playlist-detail"`. `AppLayout` holds `activePlaylistId: string | null` alongside `activeView`. Clicking a playlist in the sidebar sets both. Back button in detail view returns to `"library"`.
- The Sidebar's nav section is `overflow-y-auto` so it scrolls if there are many playlists.
- Store actions: `createPlaylist(name, trackIds, coverPath?)`, `updatePlaylist(id, updates)`, `deletePlaylist(id)`.

## UI conventions
- **Color palette:** black/zinc. Backgrounds `bg-zinc-900` / `bg-zinc-800`, borders `border-zinc-800` / `border-zinc-700`, text `text-white` / `text-zinc-200` / `text-zinc-500` / `text-zinc-600`. Interactive elements use `hover:bg-zinc-800` or `hover:text-white`.
- **Section headers:** `text-[10px] font-medium uppercase tracking-widest text-zinc-600`
- **Primary action buttons** (e.g. Create, Play all): white bg, black text — `bg-white text-black hover:bg-zinc-200`
- **Secondary/ghost buttons:** zinc border + zinc text — `border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-white`
- **Modals:** `fixed inset-0 z-50 bg-black/70 backdrop-blur-sm`, card `bg-zinc-900 border border-zinc-800 rounded-2xl max-h-[90vh]`. Click outside to close.
- **Track rows:** `group relative`, actions hidden by default shown with `group-hover:opacity-100`. Index number hidden on hover in favour of play icon.
- `file://` URIs for local assets always go through `localPathToFileUri()` in `src/shared/utils/local-file-uri.ts` — handles Windows drive letter prefix (`file:///C:/...`).
- `formatMsToClock` in `src/shared/utils/format-time.ts` for durations.

## Known quirks / decisions to remember
- **No `--restrict-filenames`** in yt-dlp — removing it was intentional to allow Unicode titles. If re-added, the filename-based download detection still works (dir diff approach is encoding-agnostic).
- **Dir diff for download detection** — do NOT go back to parsing `[ExtractAudio] Destination:` from stdout. On Windows, stdout encoding of yt-dlp can corrupt Unicode filenames even with PYTHONIOENCODING set, because the Windows console layer interferes.
- The `local-library-mapper.ts` renderer fallback and `library-handler.ts` must stay in sync — both define their own `cleanTitle`. If you update one, update the other.
- `webSecurity: false` is set on the BrowserWindow to allow `file://` URIs in the renderer without CORS issues.
- The store uses a custom sync `electronStore` (not `localStorage`) because the app runs from a `file://` origin where `localStorage` can be unreliable across reloads in packaged Electron.
- `YoutubeDownloader` is always mounted in AppLayout (hidden via `display:none` when not active) so its `download:done` IPC listener survives view changes. Don't move it to conditional rendering.
- Playlist `trackIds` intentionally keeps IDs of deleted library tracks — they're filtered at render time, not at deletion time. Don't "clean up" trackIds on library track removal without thinking through the UX.

## Dev commands
```bash
npm run dev    # Vite dev server + Electron
npm run build  # tsc + vite build + electron-builder (produces installer)
```
