-- HudsNotes SaaS Multi-Tenant Schema (Supabase Auth + AES-256-GCM Encrypted Content + Realtime Multiplayer)
-- Run once in Supabase Dashboard -> SQL Editor (100% idempotent, preserves existing notes & folders)

create extension if not exists pgcrypto;

-- 1. Private non-exposed schema for server-verified share & legacy claim helpers
create schema if not exists private;

create table if not exists private.vault_config (
  id integer primary key check (id = 1),
  vault_key text not null
);

-- IMPORTANT: Replace the placeholder below with your HUDSNOTES_SESSION_SECRET
-- Generate one with: openssl rand -hex 32
insert into private.vault_config (id, vault_key)
values (1, 'REPLACE_WITH_YOUR_HUDSNOTES_SESSION_SECRET')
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
      and vc.vault_key <> 'REPLACE_WITH_YOUR_HUDSNOTES_SESSION_SECRET'
      and char_length(vc.vault_key) >= 32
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

-- 2. Application Tables (Multi-Tenant with user_id, nested folders, share links)
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  parent_id uuid references public.folders(id) on delete set null,
  name text not null check (char_length(trim(name)) >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Idempotent migrations for existing tables
alter table public.folders add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.folders add column if not exists parent_id uuid references public.folders(id) on delete set null;
-- Encrypted folder names are longer than 60 chars, drop old length check if present
alter table public.folders drop constraint if exists folders_name_check;
alter table public.folders add constraint folders_name_not_empty check (char_length(trim(name)) >= 1);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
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
  share_token text unique,
  share_permission text not null default 'private' check (share_permission in ('private', 'view', 'edit')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notes add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.notes add column if not exists folder_id uuid references public.folders(id) on delete set null;
alter table public.notes add column if not exists share_token text;
alter table public.notes add column if not exists share_permission text not null default 'private';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'notes_share_permission_check'
  ) then
    alter table public.notes
      add constraint notes_share_permission_check
      check (share_permission in ('private', 'view', 'edit'));
  end if;
end $$;

create table if not exists public.auth_rate_limits (
  client_key text primary key,
  attempts integer not null default 0,
  window_start timestamptz not null default now()
);

-- Indexes (Foreign Keys + Multi-Tenant Queries + Share Lookup)
create index if not exists folders_user_id_idx on public.folders (user_id);
create index if not exists folders_parent_id_idx on public.folders (parent_id);
create index if not exists notes_user_id_idx on public.notes (user_id, is_trashed, is_pinned desc, updated_at desc);
create index if not exists notes_folder_id_idx on public.notes (folder_id);
create unique index if not exists notes_share_token_idx on public.notes (share_token) where share_token is not null;

-- 3. Explicit Grants & Strict Multi-Tenant Row Level Security
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.folders to anon, authenticated;
grant select, insert, update, delete on public.notes to anon, authenticated;
grant select, insert, update, delete on public.auth_rate_limits to anon, authenticated;

alter table public.folders enable row level security;
alter table public.notes enable row level security;
alter table public.auth_rate_limits enable row level security;

-- Clean up old vault-only policies
drop policy if exists "folders_select_vault" on public.folders;
drop policy if exists "folders_insert_vault" on public.folders;
drop policy if exists "folders_update_vault" on public.folders;
drop policy if exists "folders_delete_vault" on public.folders;
drop policy if exists "notes_select_vault" on public.notes;
drop policy if exists "notes_insert_vault" on public.notes;
drop policy if exists "notes_update_vault" on public.notes;
drop policy if exists "notes_delete_vault" on public.notes;

-- Folders RLS: strict per-user isolation + server-keyed legacy claim only on user_id IS NULL
drop policy if exists "folders_select_own" on public.folders;
create policy "folders_select_own" on public.folders
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (user_id is null and (select private.has_vault_access()))
  );

drop policy if exists "folders_insert_own" on public.folders;
create policy "folders_insert_own" on public.folders
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "folders_update_own" on public.folders;
create policy "folders_update_own" on public.folders
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    or (user_id is null and (select private.has_vault_access()))
  )
  with check ((select auth.uid()) = user_id);

drop policy if exists "folders_delete_own" on public.folders;
create policy "folders_delete_own" on public.folders
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Notes RLS: strict per-user isolation + server-keyed access ONLY for shared links & unclaimed legacy notes
drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own" on public.notes
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (user_id is null and (select private.has_vault_access()))
    or (share_permission in ('view', 'edit') and share_token is not null and (select private.has_vault_access()))
  );

drop policy if exists "notes_select_shared_server" on public.notes;
create policy "notes_select_shared_server" on public.notes
  for select to anon
  using (
    share_permission in ('view', 'edit')
    and share_token is not null
    and (select private.has_vault_access())
  );

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own" on public.notes
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own" on public.notes
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    or (user_id is null and (select private.has_vault_access()))
    or (share_permission = 'edit' and share_token is not null and (select private.has_vault_access()))
  )
  with check (
    (select auth.uid()) = user_id
    or (share_permission = 'edit' and share_token is not null and (select private.has_vault_access()))
  );

drop policy if exists "notes_update_shared_server" on public.notes;
create policy "notes_update_shared_server" on public.notes
  for update to anon
  using (
    share_permission = 'edit'
    and share_token is not null
    and (select private.has_vault_access())
  )
  with check (
    share_permission = 'edit'
    and share_token is not null
    and (select private.has_vault_access())
  );

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own" on public.notes
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Rate limit policies (server-only via private.has_vault_access)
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

-- 4. Storage Bucket & Storage RLS (INSERT + SELECT + UPDATE + DELETE)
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
  with check (
    bucket_id = 'note-assets'
    and ((select auth.uid()) is not null or (select private.has_vault_access()))
  );

drop policy if exists "note_assets_vault_update" on storage.objects;
create policy "note_assets_vault_update" on storage.objects
  for update to anon, authenticated
  using (
    bucket_id = 'note-assets'
    and ((select auth.uid()) is not null or (select private.has_vault_access()))
  )
  with check (
    bucket_id = 'note-assets'
    and ((select auth.uid()) is not null or (select private.has_vault_access()))
  );

drop policy if exists "note_assets_vault_delete" on storage.objects;
create policy "note_assets_vault_delete" on storage.objects
  for delete to anon, authenticated
  using (
    bucket_id = 'note-assets'
    and ((select auth.uid()) is not null or (select private.has_vault_access()))
  );

-- 5. Zero-Config Token-Gated RPCs for Shared Links & Multiplayer Collaboration
-- Direct table SELECT stays locked to auth.uid() = user_id (anti-enumeration),
-- while valid 128-bit share_token holders can load/collaborate without vault header mismatch.
-- Note contents remain AES-256-GCM encrypted in Postgres and are decrypted only by the app server.
create or replace function public.get_shared_note_by_token(p_token text)
returns setof public.notes
language sql
stable
security definer
set search_path = ''
as $$
  select n.*
  from public.notes n
  where p_token is not null
    and char_length(p_token) >= 16
    and n.share_token = p_token
    and n.is_trashed = false
    and n.share_permission in ('view', 'edit')
  limit 1;
$$;

create or replace function public.update_shared_note_by_token(
  p_token text,
  p_title text,
  p_content jsonb,
  p_has_sketch boolean,
  p_has_image boolean,
  p_table_style text,
  p_updated_at timestamptz
)
returns setof public.notes
language sql
volatile
security definer
set search_path = ''
as $$
  update public.notes n
  set
    title = p_title,
    content = p_content,
    plain_text = '',
    tags = '{}',
    has_sketch = p_has_sketch,
    has_image = p_has_image,
    table_style = p_table_style,
    updated_at = p_updated_at
  where p_token is not null
    and char_length(p_token) >= 16
    and n.share_token = p_token
    and n.is_trashed = false
    and n.share_permission = 'edit'
  returning n.*;
$$;

revoke all on function public.get_shared_note_by_token(text) from public;
grant execute on function public.get_shared_note_by_token(text) to anon, authenticated;

revoke all on function public.update_shared_note_by_token(text, text, jsonb, boolean, boolean, text, timestamptz) from public;
grant execute on function public.update_shared_note_by_token(text, text, jsonb, boolean, boolean, text, timestamptz) to anon, authenticated;

-- 6. Enable Supabase Realtime publication for notes & folders (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.notes;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.folders;
exception when duplicate_object then null;
end $$;
