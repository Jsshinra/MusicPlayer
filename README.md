# Lumen

Lumen is a local music player for Windows built with Electron, React and TypeScript, with an Android companion app (**Lumen Mobile**) that syncs with it over Wi-Fi. No cloud and no accounts.

## Desktop features

- Local library with ID3 tags and cover art, playlists, favorites and smart playlists
- Duplicate detection and synced lyrics (LRCLIB)
- Voice commands with Whisper running on your machine (the model is downloaded on first use)
- Two-way Wi-Fi sync with the Android app
- Mini player and Discord Rich Presence
- Audio import through yt-dlp and FFmpeg

## Current focus: Lumen Mobile

The Android app gets music from the desktop app, plays it offline with a native Media3 engine, and syncs favorites, playlists and play counts both ways. Next steps:

- Resume transfers when the connection drops
- Make sync more reliable (deletions and conflicts)
- Improve the mobile player and library screens
- Add automated tests

## Repository layout

| Path | Contents |
|---|---|
| `electron/`, `src/` | Desktop app |
| `mobile/` | Android app (Capacitor). See [mobile/README.md](mobile/README.md) |

## Getting started

Desktop:

```bash
npm install
npm run dev
```

Mobile (requires Android Studio and JDK 21):

```bash
cd mobile
npm install
npm run cap:sync
npm run android:run
```
