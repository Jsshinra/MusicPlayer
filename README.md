# Lumen

Lumen is a local music player for Windows built with Electron, React and TypeScript, with an Android companion app (**Lumen Mobile**) that syncs with it over Wi-Fi. No cloud and no accounts.

## Desktop features

- Local library with ID3 tags and cover art, playlists, favorites and smart playlists
- Duplicate detection and synced lyrics (LRCLIB)
- Voice commands with Whisper running on your machine (the model is downloaded on first use)
- Two-way Wi-Fi sync with the Android app
- Mini player and Discord Rich Presence
- Audio import through yt-dlp and FFmpeg (downloaded automatically on first run)

## Project status

| App | Version | State |
|---|---|---|
| Desktop (Windows) | 1.3.0 | Working, in active development |
| Lumen Mobile (Android) | 0.1.0 | Working, early version, main focus now |

## Current focus: Lumen Mobile

The Android app gets music from the desktop app, plays it offline with a native Media3 engine, and syncs favorites, playlists and play counts both ways. I am now expanding it.

## Roadmap

Next:

- [ ] Resume transfers when the connection drops
- [ ] Make sync more reliable (deletions and conflicts)
- [ ] Improve the mobile player and library screens
- [ ] Add automated tests

Still pending on mobile:

- [ ] Touch-friendly track actions in the playlist detail screen (they only show on hover today)
- [ ] In-app updater based on GitHub Releases
- [ ] Signed release builds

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

## License

The code in this repository is [MIT](LICENSE).

### External tools

Audio import relies on two tools that are not part of this repository or the installer:

- **FFmpeg**: if you already have it installed, the app uses it. Otherwise it downloads a pinned build from [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static/releases) and verifies its checksum. That build is GPL-3.0.
- **yt-dlp**: the app downloads the official binary when it first needs it. Its source is Unlicense; the Windows executable is distributed under GPLv3+.

Playback, the library and voice commands work without them.

`sharp`, a dependency of the voice library that is only used for images, is replaced by a small stub in `stubs/sharp`.
