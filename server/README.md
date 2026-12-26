# NOVA Sync API (Vercel)

This folder is the account + cloud sync server for NOVA Music. It runs as Vercel Functions and keeps all data in a **private Vercel Blob store**. No other service or database is needed.

## What it does

- `POST /api/auth/signup` — create an account with email and password, returns a signed session token.
- `POST /api/auth/login` — sign in and get a token.
- `GET /api/account` — the signed-in user and the list of their songs.
- `POST /api/upload` — returns a short-lived upload link; the app sends the audio file straight to Vercel Blob.
- `POST /api/tracks` — saves the song details after the upload.
- `GET /api/file?pathname=...` — returns a short-lived download link for one of the user's songs.
- `GET /api/health` — quick check that the API is running.

Passwords are stored as scrypt hashes. Session tokens are signed with `NOVA_AUTH_SECRET` and last 90 days. Audio files are private and only the owner can get a download link.

## Deployment (one time)

1. Open [vercel.com/new](https://vercel.com/new) and import the `k473nm/nova-music` repository.
2. In **Root Directory**, select `server`. Framework preset: **Other**. Do not add a build command.
3. Open the project → **Storage** → **Create** → **Blob** → choose **Private** access → **Connect** to this project. Vercel adds the Blob token to the project automatically.
4. Open the project → **Settings** → **Environment Variables** → add:
   - `NOVA_AUTH_SECRET` = a long random string (for example, the output of `openssl rand -hex 32`).
5. **Deploy** (or **Redeploy** after adding the variables).
6. Open `https://<your-project>.vercel.app/api/health`. It must show `{"ok":true,"service":"nova-sync","version":1,"auth":true,"blob":true}`. If `auth` is `false`, `NOVA_AUTH_SECRET` is missing. If `blob` is `false`, the Blob store is not connected to the project. Redeploy after you fix either one.
7. Put the project URL (without `/api`) into `player/assets/backend-config.js`:

   ```js
   window.NOVA_BACKEND_CONFIG = { url: "https://<your-project>.vercel.app" };
   ```

8. Commit and push. The Android and Windows workflows rebuild the apps with the new URL.
9. Open the player → **ورود / ثبت‌نام** → **ثبت‌نام**. Then use the same account on the phone and on Windows and run the sync.

## Limits and notes

- Audio file size limit: 150 MB per song.
- Vercel Hobby plan limits on Blob storage may apply on the free tier.
- The API allows requests from any origin because it uses bearer tokens, not cookies.
- You can change the API URL later; old accounts keep working because the data is tied to the Vercel project, not the domain.
