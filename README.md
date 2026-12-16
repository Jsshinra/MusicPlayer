# Lumen

Lumen is a local music player for Windows built with Electron, React and TypeScript, with an Android companion app (**Lumen Mobile**) that syncs with it over Wi-Fi. No cloud and no accounts.

## Desktop features

- Local library with ID3 tags and cover art, playlists, favorites and smart playlists
- Duplicate detection and synced lyrics (LRCLIB)
- Voice commands with Whisper running on your machine (the model is downloaded on first use)
- Two-way Wi-Fi sync with the Android app
- Mini player and Discord Rich Presence
- Audio import through yt-dlp and FFmpeg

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

### Third-party components under other licenses

Two desktop dependencies bring binaries that are not MIT. They are not stored in this repository; `npm install` downloads them.

| Component | Pulled in by | Used for | License |
|---|---|---|---|
| FFmpeg | `ffmpeg-static` | Converting imported audio (bundled in the Windows installer) | GPL-3.0-or-later |
| libvips | `sharp`, a dependency of `@xenova/transformers` | Comes with the voice command library | LGPL |

The Android app in `mobile/` uses neither. If you are reviewing this project and either of these is a problem, please let me know.
