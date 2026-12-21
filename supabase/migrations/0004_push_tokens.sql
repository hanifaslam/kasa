-- Migration 0004: Store Expo Push Tokens per user device for background transaction alerts
create table if not exists public.user_push_tokens (
  token text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  platform text not null check (platform in ('android', 'ios', 'web')),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_push_tokens_user
  on public.user_push_tokens(user_id);

grant select, insert, update, delete on table public.user_push_tokens to authenticated;

alter table public.user_push_tokens enable row level security;

drop policy if exists "kasa_own_push_tokens" on public.user_push_tokens;
create policy "kasa_own_push_tokens"
  on public.user_push_tokens
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
