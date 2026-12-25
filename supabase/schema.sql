-- NOVA Music backend schema
-- Run this file in Supabase SQL Editor (once).
-- Audio files live in the private storage bucket "nova-music".
-- The tables store song details only. Every row belongs to one signed-in user.

create extension if not exists pgcrypto;

/* ---------- Song details that are shared between the phone and the computer ---------- */

create table if not exists public.cloud_tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null,
  title text,
  artist text,
  album text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  file_name text not null,
  file_size bigint not null check (file_size >= 0),
  mime_type text,
  storage_path text not null,
  lyrics text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, fingerprint)
);

create index if not exists cloud_tracks_user_created_idx on public.cloud_tracks(user_id, created_at asc);

alter table public.cloud_tracks enable row level security;

drop policy if exists "Users manage their own cloud tracks" on public.cloud_tracks;
create policy "Users manage their own cloud tracks"
on public.cloud_tracks for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.cloud_tracks to authenticated;

/* ---------- Audio storage: one private folder per user ---------- */

insert into storage.buckets (id, name, public)
values ('nova-music', 'nova-music', false)
on conflict (id) do nothing;

drop policy if exists "NOVA users upload their own music" on storage.objects;
create policy "NOVA users upload their own music"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'nova-music'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "NOVA users read their own music" on storage.objects;
create policy "NOVA users read their own music"
on storage.objects for select to authenticated
using (
  bucket_id = 'nova-music'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "NOVA users remove their own music" on storage.objects;
create policy "NOVA users remove their own music"
on storage.objects for delete to authenticated
using (
  bucket_id = 'nova-music'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

/* ---------- Older tables from the first scaffold (kept for compatibility) ---------- */

create table if not exists public.library_tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  artist text,
  album text,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  file_name text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.playlist_tracks (
  user_id uuid not null,
  playlist_id uuid not null,
  track_id uuid not null,
  position integer not null default 0 check (position >= 0),
  added_at timestamptz not null default now(),
  primary key (playlist_id, track_id),
  foreign key (user_id, playlist_id) references public.playlists(user_id, id) on delete cascade,
  foreign key (user_id, track_id) references public.library_tracks(user_id, id) on delete cascade
);

create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, track_id),
  foreign key (user_id, track_id) references public.library_tracks(user_id, id) on delete cascade
);

create table if not exists public.user_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, setting_key)
);

create index if not exists library_tracks_user_created_idx on public.library_tracks(user_id, created_at desc);
create index if not exists playlists_user_updated_idx on public.playlists(user_id, updated_at desc);
create index if not exists playlist_tracks_user_playlist_position_idx on public.playlist_tracks(user_id, playlist_id, position);

alter table public.library_tracks enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.favorites enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "Users manage their own library tracks" on public.library_tracks;
create policy "Users manage their own library tracks"
on public.library_tracks for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own playlists" on public.playlists;
create policy "Users manage their own playlists"
on public.playlists for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own playlist tracks" on public.playlist_tracks;
create policy "Users manage their own playlist tracks"
on public.playlist_tracks for all to authenticated
using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.playlists p
    where p.id = playlist_id and p.user_id = (select auth.uid())
  )
)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.playlists p
    where p.id = playlist_id and p.user_id = (select auth.uid())
  )
  and exists (
    select 1 from public.library_tracks t
    where t.id = track_id and t.user_id = (select auth.uid())
  )
);

drop policy if exists "Users manage their own favorites" on public.favorites;
create policy "Users manage their own favorites"
on public.favorites for all to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.library_tracks t
    where t.id = track_id and t.user_id = (select auth.uid())
  )
);

drop policy if exists "Users manage their own settings" on public.user_settings;
create policy "Users manage their own settings"
on public.user_settings for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.library_tracks to authenticated;
grant select, insert, update, delete on public.playlists to authenticated;
grant select, insert, update, delete on public.playlist_tracks to authenticated;
grant select, insert, update, delete on public.favorites to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;

-- No anonymous access is granted. Every row is scoped to auth.uid().
