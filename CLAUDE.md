# Lumen — Context for Claude

## What this is
Electron + React + TypeScript local music player, named **Lumen**. Plays MP3s and other audio files from the local filesystem. Downloads songs from YouTube via yt-dlp. No Spotify or remote streaming — only local source is implemented even though the architecture has placeholders for other sources.

## Repository layout
The desktop app lives at the root. The Android app (Lumen Mobile, Capacitor) lives in `mobile/`, with its own `package.json`: run its commands from inside that folder. Where this file says "MusicPlayer Mobile", it means `mobile/`.

## Stack
- **Electron 41** with `contextIsolation: true`, `nodeIntegration: false`
- **React 19** + **TypeScript 6**
- **Vite 8** + `vite-plugin-electron`
- **Tailwind CSS v4**
- **Zustand 5** for state (with `persist` middleware backed by a custom `electronStore` via IPC)
- **music-metadata** (main process) / **music-metadata-browser** (renderer fallback) for ID3 tag reading
- **yt-dlp-wrap** to manage the yt-dlp binary, **FFmpeg** (not bundled) for audio conversion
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
| `window.downloadAPI` | `checkDeps()`, `getMusicDir()`, `search(query, count)`, `start(url, dir)`, `cancel()`, `onProgress`, `onDone`, `onError`, `removeAllListeners` |
| `window.voiceAPI` | `isLoaded()`, `load()`, `transcribe(audioData, language)`, `onProgress(cb)`, `removeProgressListeners()` |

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

## YouTube search (electron/downloader.ts)
- `searchYoutube(query, count)` spawns yt-dlp with `ytsearch{count}:{query} --flat-playlist --dump-single-json --no-warnings`
- Constructs thumbnail URL as `https://i.ytimg.com/vi/{id}/hqdefault.jpg` — does NOT use yt-dlp's thumbnail field (unreliable)
- `YoutubeDownloader` has two modes: "Paste URL" and "Search" — tab toggle. Always mounted in AppLayout (never conditionally rendered).

## Voice search (Whisper)
- **Architecture**: renderer records audio → sends `Float32Array` via IPC → main process transcribes with Whisper → returns transcript
- **Model**: `Xenova/whisper-base` (~74MB), downloaded on first use to `userData/whisper-cache/`. Uses `onnxruntime-node` (NAPI v3, no rebuild needed).
- **Files**:
  - `electron/whisper-handler.ts` — pipeline singleton, `loadWhisper()`, `transcribeAudio()`, `initWhisperCache()`
  - `src/features/voice/utils/record-audio.ts` — `recordAudio(durationMs, signal, deviceId?)` — getUserMedia → MediaRecorder → decode → resample to 16kHz Float32Array
  - `src/features/voice/utils/interpret-command.ts` — `interpretCommand()` — geometric-mean scoring, requires explicit play verb, no last-resort fallback
  - `src/features/voice/hooks/useVoiceSearch.ts` — orchestrates load → mute music → record → transcribe → interpret → execute → auto-dismiss
  - `src/shared/components/VoiceSearchOverlay.tsx` — shows loading progress, listening countdown, result
- **Music muting**: `localProvider.setMuted(true/false)` silences audio during recording without touching the persisted volume. Unmutes as soon as recording stops (before transcription).
- **Auto-dismiss**: overlay closes automatically 2.5s after a successful command.
- **Settings**: trigger key, microphone selector (`enumerateDevices()`), language (mapped to 2-letter code for Whisper), model info. Mic device ID persisted in store as `voiceMicDeviceId`.
- **interpretCommand scoring**: geometric mean of titleCoverage × queryPrecision with threshold 0.55. Strips stop words and accents. Requires play verb for track matching — no fallback that matches anything.
- **DO NOT** add a last-resort fallback that matches the full transcript against all tracks without a verb — it causes false positives constantly.

## Packaging (electron-builder)
- **App name**: Lumen, `appId: com.lumen.app`
- **Output**: `release/` — generates both NSIS installer (`Lumen Setup 1.0.0.exe`) and portable (`Lumen 1.0.0.exe`)
- **Icon**: `build/icon.ico` (generated from `Media/ʀᴇᴢᴇ ɪᴄᴏɴ.jpg` using jimp + to-ico), also set in BrowserWindow for dev mode
- **ffmpeg**: not bundled (it is GPL). `downloader.ts` uses the system one (PATH / winget Links); if there is none, `ensureFfmpeg()` downloads a pinned, checksum-verified build into userData.
- **sharp**: replaced by the empty package in `stubs/sharp` (via `overrides`) so libvips is not shipped. Don't remove it.
- **onnxruntime-node**: unpacked from ASAR via `asarUnpack: ["**/node_modules/onnxruntime-node/**/*"]` — DLLs can't load from inside ASAR on Windows.
- **npmRebuild: false** — onnxruntime-node uses NAPI v3 which is ABI-stable, no rebuild needed.
- **Code signing disabled**: build script uses `cross-env CSC_IDENTITY_AUTO_DISCOVERY=false electron-builder`. Must run terminal as Administrator (winCodeSign extraction requires symlink privilege).
- **userData path**: changes with app `name` in package.json. Changing it loses existing user data — copy `AppData/Roaming/[old-name]/` to `AppData/Roaming/[new-name]/` to migrate.
- **Store key** (`music-player-store` in useAppStore.ts) is independent of the app name — don't change it or users lose their data.

## Smart playlists, duplicates, lyrics
- **Smart playlists** (`src/features/smart-playlists/`): "Más escuchadas", "Agregadas recientemente", "Hace tiempo que no escuchás" are computed from `playCounts`, `trackAddedAt` and `lastPlayedAt` — nothing is stored per playlist. `trackAddedAt` is set in `appendLibraryTracks` and backfilled at startup from file creation time (`library:get-file-times`).
- **Duplicates** (`src/features/library/model/find-duplicates.ts` + `DuplicatesView`): same core title (part after "Artist - "), duration within 2.5s, and a likely-same artist (an artist word appears in the other's title/artist — YouTube uploads carry the uploader as artist). "Keep this one" remaps favorites/plays/playlists to the kept copy (`remapTrackIds(..., { dedupePlaylists: true })`) BEFORE deleting the others. "Not duplicates" is persisted in `dismissedDuplicateKeys`.
- **Lyrics** (`electron/lyrics-handler.ts`, `src/features/lyrics/`): LRCLIB (free, no key). Tries "Artist - Song" split first, exact `/api/get` with duration, then `/api/search`. Cached on disk in `userData/lyrics-cache/` (not-found retried after 3 days; network errors not cached). Toggle "Letra" in Now Playing; click a line to seek.

## WiFi two-way sync (desktop ⇄ mobile)
- Phone POSTs `/api/sync` (token-auth) with favorites, playlists, tombstones and play-count deltas; main forwards it to the renderer (`sync:merge-request` / `sync:merge-response`, 15s timeout), which merges with `mergeSync` (`src/features/sync/merge-sync.ts`) and returns the merged state.
- Conflict rules: favorites → latest mark/unmark wins (`favoriteUpdatedAt`); playlists → latest `updatedAt` wins, `deletedPlaylists` tombstones (pruned after 180 days) stop deleted ones coming back; play counts → phone sends only plays since the last sync, desktop adds them.
- Every playlist mutation must bump `updatedAt` (store actions and `remapTrackIds` do) or the phone's older copy will win the next sync.
- The protocol types exist in BOTH repos (`src/features/sync/sync-protocol.ts` here, `src/features/wifi-import/sync-protocol.ts` in MusicPlayer Mobile) — change them together. Playlist covers are not synced phone → desktop.

## Known quirks / decisions to remember
- **No `--restrict-filenames`** in yt-dlp — removing it was intentional to allow Unicode titles. If re-added, the filename-based download detection still works (dir diff approach is encoding-agnostic).
- **Dir diff for download detection** — do NOT go back to parsing `[ExtractAudio] Destination:` from stdout. On Windows, stdout encoding of yt-dlp can corrupt Unicode filenames even with PYTHONIOENCODING set, because the Windows console layer interferes.
- The `local-library-mapper.ts` renderer fallback and `library-handler.ts` must stay in sync — both define their own `cleanTitle`. If you update one, update the other.
- `webSecurity: false` is set on the BrowserWindow to allow `file://` URIs in the renderer without CORS issues.
- **Store file (`electron/store-file.ts`)**: loaded once into memory; writes are debounced (800ms) and skipped if the value is unchanged; flushed on `will-quit`. A read error is retried and NEVER treated as an empty store — if `app-store.json` exists but is unreadable, writes are blocked for the session. Corrupt file → restored from `app-store.json.bak` or `userData/store-backups/` (one daily snapshot, last 7). Do not go back to reading/writing the file on every IPC call — that wiped user profiles (playlists/favorites/settings) twice.
- **yt-dlp self-update**: `updateYtdlp()` runs `yt-dlp -U` once per launch (old builds get HTTP 403 from YouTube on music videos). Every yt-dlp IPC handler in `main.ts` awaits `ytdlpReady()` first — keep that for any new handler.
- **Radio / mix download into a private subfolder** (`.lumen-tmp-<label>-…` inside the music dir, via `prepareIsolatedDir` / `moveIsolatedMp3s` in `downloader.ts`) and their files are registered so regular downloads' dir diff skips them. Without this, concurrent jobs picked up each other's files (radio tracks added to a downloading playlist; downloads flagged as radio and deleted by "delete all"). Stale folders are removed at startup.
- **`removeLibraryTracks(ids, { purge })`**: favorites, play counts and radio marks are only dropped with `purge: true` (explicit user delete). Automatic removals (missing file at startup, watcher, folder change) keep them, like playlist `trackIds`. Changing the music folder remaps old IDs to new ones by file name (`remapTrackIds`).
- **Player skips failed tracks**: a provider `"error"` makes the orchestrator call `next()` once per failed track (stops if the whole queue fails). Crossfade never runs with repeat-one.
- **Download listeners**: `downloadAPI.onProgress/onDone/onBatchDone/onError` return an unsubscribe function. Several components listen at once (the 3 downloaders + the library's album download), so never use `removeAllListeners` from a component — it silently kills the others.
- **Persist skips unchanged writes**: the store's storage compares each partialized field by reference and skips the IPC if nothing changed (the 250ms progress tick calls `set()` constantly). `partialize` memoizes the derived track arrays (`memoByRef`) — if you add a derived field there, memoize it too or it will be written on every tick.
- **Single instance**: `app.requestSingleInstanceLock()`; reopening Lumen focuses the existing window (or the mini player). Dev (`VITE_DEV_SERVER_URL`) uses a separate `userData` folder `lumen-dev` so `npm run dev` never touches the installed app's profile.
- The store uses a custom sync `electronStore` (not `localStorage`) because the app runs from a `file://` origin where `localStorage` can be unreliable across reloads in packaged Electron.
- `YoutubeDownloader` is always mounted in AppLayout (hidden via `display:none` when not active) so its `download:done` IPC listener survives view changes. Don't move it to conditional rendering.
- Playlist `trackIds` intentionally keeps IDs of deleted library tracks — they're filtered at render time, not at deletion time. Don't "clean up" trackIds on library track removal without thinking through the UX.

## Dev commands
```bash
npm run dev    # Vite dev server + Electron
npm run build  # tsc + vite build + electron-builder (run as Administrator, produces installer + portable in release/)
```
