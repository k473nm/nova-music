# NOVA Music — Official Website & Player

A responsive Persian landing page for NOVA Music, using a deep-wine, burgundy and crimson visual identity. The same folder hosts the shared player code for Android (Capacitor), Windows (Electron) and the web.

## Project structure

- `index.html` — landing page, separate Android and Windows download cards
- `assets/css/style.css`, `assets/js/main.js` — site styles and small UI interactions
- `player/` — the player web app used by all three platforms
  - `player/assets/nova-access.js` — native library bridge for Android and Windows
  - `player/assets/backend-config.js` — the sync server address (your Vercel URL)
  - `player/assets/backend-client.js` — client for the Vercel sync API (token, upload, download)
  - `player/assets/nova-sync.js` — cloud sync engine (three modes: up, down, both)
  - `player/assets/nova-account.js` — shared login / sign-up screen and sync panel
- `desktop/` — Electron main process and preload (file scan, covers, live folder watch, synced files)
- `native/android/` — Android MediaStore plugin
- `server/` — Vercel sync API (functions + private Vercel Blob storage)
- `.github/workflows/` — Android APK and Windows installer builds

## Local preview

Open `index.html` in a browser, or serve the folder with any static HTTP server.

## Deployment

This repository is intended for GitHub Pages. In repository settings, enable Pages and select the `main` branch and `/(root)` folder.

## Releases

- Android: the `Build NOVA Android APK` workflow publishes `app-debug.apk` to the `latest` release.
- Windows: the `Build NOVA Windows Desktop` workflow publishes `NOVA-Music-Setup.exe` to the `windows-latest` release. The website download card picks this file up automatically.
- The player checks both releases when it opens and shows an update banner when a newer build exists.

## Accounts and sync (Vercel)

The sync server is in `server/` and runs on Vercel Functions with a private Vercel Blob store. See `server/README.md` for the full setup. In short:

1. Import this repository in Vercel and set **Root Directory** to `server`.
2. In the Vercel project, connect a **private** Blob store under **Storage**.
3. Add the environment variable `NOVA_AUTH_SECRET` (a long random string).
4. Deploy, then put the project URL into `player/assets/backend-config.js` (`url: "https://...vercel.app"`).
5. Open the API health link (`/api/health`) to confirm it answers.

## License

All rights reserved unless a license is added by the project owner.
