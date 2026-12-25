# NOVA Supabase backend setup

NOVA's player (Android, Windows and web) uses Supabase for the account, for private audio storage and for the list of cloud songs.

## What is stored

- `cloud_tracks` table: song details only (name, size, title, duration, lyrics, storage path).
- `nova-music` storage bucket (private): the audio files. Each user has a folder named after their user id.
- Row Level Security is on for the table and the bucket: a signed-in user can only read and write their own rows and files.
- The browser and the apps use only the Supabase **publishable** key. Never put a secret/service-role key in this repository.

## Setup (one time)

1. Create a free project at supabase.com.
2. Open **SQL Editor**, paste `schema.sql` and run it. This creates the `cloud_tracks` table, the private `nova-music` bucket and all access rules.
3. Open **Project Settings → API Keys** and copy the **Project URL** and the **publishable** key (also called anon key).
4. Put both values in `player/assets/supabase-config.js`:

   ```js
   window.NOVA_SUPABASE_CONFIG = {
     url: "https://YOUR-PROJECT.supabase.co",
     publishableKey: "sb_publishable_..."
   };
   ```

5. Sign-up sends one confirmation email. Either click the link in that email, or turn off email confirmation in **Authentication → Providers → Email** for quick testing.

## How sync works

- A song is recognised by its file name + size.
- **Device → account**: new songs on the device are uploaded to the bucket and added to `cloud_tracks`.
- **Account → device**: songs in the account that are not on the device are downloaded. On Windows they go to `Music/NOVA Sync`; on Android they are saved inside the app library.
- **Full sync**: both directions in one run.
- `player/assets/nova-sync.js` is the sync engine; `player/assets/nova-account.js` is the shared login / sign-up screen.
