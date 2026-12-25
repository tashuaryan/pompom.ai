-- pompom.ai free Supabase schema
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run.

create table if not exists public.chat_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_sessions_user_updated_idx
  on public.chat_sessions (user_id, updated_at desc);

alter table public.chat_sessions enable row level security;

drop policy if exists "Users read own chats" on public.chat_sessions;
create policy "Users read own chats"
  on public.chat_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own chats" on public.chat_sessions;
create policy "Users insert own chats"
  on public.chat_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own chats" on public.chat_sessions;
create policy "Users update own chats"
  on public.chat_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own chats" on public.chat_sessions;
create policy "Users delete own chats"
  on public.chat_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- Notes / saved snippets (optional, same RLS pattern)
create table if not exists public.user_notes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled note',
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_notes enable row level security;

drop policy if exists "Users manage own notes" on public.user_notes;
create policy "Users manage own notes"
  on public.user_notes for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
