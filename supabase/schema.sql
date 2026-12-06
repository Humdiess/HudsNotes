-- HudsNotes Supabase Schema (Standard @supabase/ssr + Postgres Best Practices)
-- Run once in Supabase Dashboard -> SQL Editor

create extension if not exists pgcrypto;

-- 1. Non-exposed private schema for vault secret verification (never reachable via Data API)
create schema if not exists private;

create table if not exists private.vault_config (
  id integer primary key check (id = 1),
  vault_key text not null
);

-- Replace the placeholder below with your HUDSNOTES_SESSION_SECRET from .env.local / Vercel
-- (Or leave as-is if you set SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY on the server)
insert into private.vault_config (id, vault_key)
values (1, 'b1b5386a16ec8536b66e22c41bf2f35fea1f8bd373256054c877c4dff4e5603b')
on conflict (id) do update set vault_key = excluded.vault_key;

create or replace function private.has_vault_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.vault_config vc
    where vc.id = 1
      and vc.vault_key <> 'b1b5386a16ec8536b66e22c41bf2f35fea1f8bd373256054c877c4dff4e5603bA'
      and vc.vault_key = coalesce(
        (current_setting('request.headers', true)::jsonb ->> 'x-hudsnotes-key'),
        ''
      )
  );
$$;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to anon, authenticated;
revoke all on table private.vault_config from public, anon, authenticated;
grant execute on function private.has_vault_access() to anon, authenticated;

-- 2. Application Tables (lowercase snake_case, UUID primary keys, indexed foreign keys)
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.folders(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe migration if folders table already existed without parent_id
alter table public.folders add column if not exists parent_id uuid references public.folders(id) on delete set null;

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.folders(id) on delete set null,
  title text not null default '',
  content jsonb not null default '{"type":"unified-v1","paper":"blank","renderStyle":"sketch","baseDoc":{"type":"doc","content":[{"type":"paragraph"}]},"strokes":[],"textBoxes":[],"images":[],"tables":[],"minHeight":780}'::jsonb,
  plain_text text not null default '',
  tags text[] not null default '{}',
  is_pinned boolean not null default false,
  is_trashed boolean not null default false,
  has_sketch boolean not null default false,
  has_image boolean not null default false,
  table_style text not null default 'comic' check (table_style in ('comic', 'clean')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe migration if notes table already existed without folder_id
alter table public.notes add column if not exists folder_id uuid references public.folders(id) on delete set null;

create table if not exists public.auth_rate_limits (
  client_key text primary key,
  attempts integer not null default 0,
  window_start timestamptz not null default now()
);

-- Foreign key & query performance indexes (Supabase Postgres Best Practices)
create index if not exists folders_parent_id_idx on public.folders (parent_id);
create index if not exists notes_folder_id_idx on public.notes (folder_id);
create index if not exists notes_active_order_idx on public.notes (is_trashed, is_pinned desc, updated_at desc);
create index if not exists notes_tags_gin_idx on public.notes using gin (tags);

-- 3. Explicit Data API grants + Row Level Security (Supabase Security Checklist)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.folders to anon, authenticated;
grant select, insert, update, delete on public.notes to anon, authenticated;
grant select, insert, update, delete on public.auth_rate_limits to anon, authenticated;

alter table public.folders enable row level security;
alter table public.notes enable row level security;
alter table public.auth_rate_limits enable row level security;

-- Folders policies (separate per operation, explicit USING + WITH CHECK, TO anon, authenticated)
drop policy if exists "folders_select_vault" on public.folders;
create policy "folders_select_vault" on public.folders
  for select to anon, authenticated
  using ((select private.has_vault_access()));

drop policy if exists "folders_insert_vault" on public.folders;
create policy "folders_insert_vault" on public.folders
  for insert to anon, authenticated
  with check ((select private.has_vault_access()));

drop policy if exists "folders_update_vault" on public.folders;
create policy "folders_update_vault" on public.folders
  for update to anon, authenticated
  using ((select private.has_vault_access()))
  with check ((select private.has_vault_access()));

drop policy if exists "folders_delete_vault" on public.folders;
create policy "folders_delete_vault" on public.folders
  for delete to anon, authenticated
  using ((select private.has_vault_access()));

-- Notes policies
drop policy if exists "notes_select_vault" on public.notes;
create policy "notes_select_vault" on public.notes
  for select to anon, authenticated
  using ((select private.has_vault_access()));

drop policy if exists "notes_insert_vault" on public.notes;
create policy "notes_insert_vault" on public.notes
  for insert to anon, authenticated
  with check ((select private.has_vault_access()));

drop policy if exists "notes_update_vault" on public.notes;
create policy "notes_update_vault" on public.notes
  for update to anon, authenticated
  using ((select private.has_vault_access()))
  with check ((select private.has_vault_access()));

drop policy if exists "notes_delete_vault" on public.notes;
create policy "notes_delete_vault" on public.notes
  for delete to anon, authenticated
  using ((select private.has_vault_access()));

-- Rate limit policies
drop policy if exists "rate_limits_select_vault" on public.auth_rate_limits;
create policy "rate_limits_select_vault" on public.auth_rate_limits
  for select to anon, authenticated
  using ((select private.has_vault_access()));

drop policy if exists "rate_limits_insert_vault" on public.auth_rate_limits;
create policy "rate_limits_insert_vault" on public.auth_rate_limits
  for insert to anon, authenticated
  with check ((select private.has_vault_access()));

drop policy if exists "rate_limits_update_vault" on public.auth_rate_limits;
create policy "rate_limits_update_vault" on public.auth_rate_limits
  for update to anon, authenticated
  using ((select private.has_vault_access()))
  with check ((select private.has_vault_access()));

drop policy if exists "rate_limits_delete_vault" on public.auth_rate_limits;
create policy "rate_limits_delete_vault" on public.auth_rate_limits
  for delete to anon, authenticated
  using ((select private.has_vault_access()));

-- 4. Storage Bucket & Storage RLS (INSERT + SELECT + UPDATE + DELETE per Supabase Storage Checklist)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'note-assets',
  'note-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "note_assets_public_read" on storage.objects;
create policy "note_assets_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'note-assets');

drop policy if exists "note_assets_vault_insert" on storage.objects;
create policy "note_assets_vault_insert" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'note-assets' and (select private.has_vault_access()));

drop policy if exists "note_assets_vault_update" on storage.objects;
create policy "note_assets_vault_update" on storage.objects
  for update to anon, authenticated
  using (bucket_id = 'note-assets' and (select private.has_vault_access()))
  with check (bucket_id = 'note-assets' and (select private.has_vault_access()));

drop policy if exists "note_assets_vault_delete" on storage.objects;
create policy "note_assets_vault_delete" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'note-assets' and (select private.has_vault_access()));
