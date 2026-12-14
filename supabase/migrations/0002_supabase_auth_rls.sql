-- ============================================================================
-- 0002_supabase_auth_rls.sql — Thin Supabase-Only Adapter Layer
-- ============================================================================
-- Skip this file if deploying to standalone PostgreSQL (Neon, RDS, VPS Docker).
-- It bridges Supabase GoTrue `auth.users` -> portable `public.users` and adds RLS.

-- Ensure public.users exists even if 0002 is run standalone
create table if not exists public.users (
  id uuid primary key,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Drop unique constraint on email if present so re-creating a deleted Auth user never fails
alter table public.users drop constraint if exists users_email_key;
create index if not exists idx_users_email on public.users(email);

-- 1. Automatically mirror every new Supabase Auth signup into public.users
create or replace function public.handle_supabase_user_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email, display_name, created_at, updated_at)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(coalesce(new.email, ''), '@', 1),
      'User'
    ),
    coalesce(new.created_at, now()),
    now()
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(excluded.display_name, public.users.display_name),
        updated_at = now();
  return new;
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.handle_supabase_user_sync() to supabase_auth_admin;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function public.handle_supabase_user_sync();

-- Clean up public.users if an auth user is deleted in Supabase Dashboard
create or replace function public.handle_supabase_user_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.users where id = old.id;
  return old;
end;
$$;

grant execute on function public.handle_supabase_user_delete() to supabase_auth_admin;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
  after delete on auth.users
  for each row execute function public.handle_supabase_user_delete();

-- Backfill any pre-existing Supabase Auth users into public.users
insert into public.users (id, email, display_name, created_at, updated_at)
select
  id,
  email,
  coalesce(
    nullif(raw_user_meta_data ->> 'full_name', ''),
    split_part(coalesce(email, ''), '@', 1),
    'User'
  ),
  coalesce(created_at, now()),
  now()
from auth.users
on conflict (id) do nothing;

-- 2. Grant schema & table privileges to Supabase API roles (RLS enforces per-user row isolation)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;

-- 3. Enable Row-Level Security (RLS) on all public tables
alter table public.users enable row level security;
alter table public.wallets enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.saving_goals enable row level security;
alter table public.saving_goal_contributions enable row level security;
alter table public.debts_and_bills enable row level security;
alter table public.telegram_pairing_codes enable row level security;
alter table public.telegram_links enable row level security;

-- 3. Per-user isolation policies (both USING and WITH CHECK for safe upserts)
drop policy if exists "users_own_profile" on public.users;
create policy "users_own_profile" on public.users
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "users_own_wallets" on public.wallets;
create policy "users_own_wallets" on public.wallets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_categories" on public.categories;
create policy "users_own_categories" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_transactions" on public.transactions;
create policy "users_own_transactions" on public.transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_budgets" on public.budgets;
create policy "users_own_budgets" on public.budgets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_saving_goals" on public.saving_goals;
create policy "users_own_saving_goals" on public.saving_goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_goal_contributions" on public.saving_goal_contributions;
create policy "users_own_goal_contributions" on public.saving_goal_contributions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_debts_and_bills" on public.debts_and_bills;
create policy "users_own_debts_and_bills" on public.debts_and_bills
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_pairing_codes" on public.telegram_pairing_codes;
create policy "users_own_pairing_codes" on public.telegram_pairing_codes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users_own_telegram_links" on public.telegram_links;
create policy "users_own_telegram_links" on public.telegram_links
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
