# NOVA Supabase backend setup

NOVA's static player remains hosted on GitHub Pages. Supabase provides authentication and cloud sync for library metadata, playlists, favorites, and settings.

## Important data boundary

- Audio files selected from the device stay local in IndexedDB.
- The backend stores track metadata only; it does not upload audio.
- The browser uses only the Supabase **publishable** key.
- Never put a Supabase secret/service-role key in this repository or browser code.

## Setup

1. Create a Supabase project.
2. Open the project's SQL Editor and run `schema.sql`.
3. In Project Settings / API Keys, copy the Project URL and the **publishable** key.
4. Copy `player/assets/supabase-config.example.js` to `player/assets/supabase-config.js`, then fill in the URL and publishable key.
5. Keep the new config file out of Git if you prefer not to publish your project URL/key. The publishable key is designed for browser use, but it is safe only with the included Row Level Security policies applied.

## Tables

- `library_tracks`: cloud metadata for a user's tracks (not audio bytes)
- `playlists` and `playlist_tracks`: playlists and their order
- `favorites`: favorite track references
- `user_settings`: per-user preferences and playback metadata

Every table has Row Level Security enabled and policies scope access to the signed-in user.

## Current state

This is the backend schema and client bootstrap scaffold. Cloud sign-in and sync are not active until a real Supabase project is created, the schema is applied, and the project config is supplied.
