-- ============================================================================
-- 0001_kasa_schema.sql — 100% Pure Portable PostgreSQL Schema (Zero Vendor Lock-In)
-- ============================================================================
-- Compatible with: Supabase, Neon, Railway, AWS RDS, Cloud SQL, or self-hosted PostgreSQL 15+.
-- Does NOT reference Supabase's `auth.users` directly so you can pg_dump --schema=public
-- and pg_restore into any standalone PostgreSQL server without breaking foreign keys.

create table if not exists public.users (
  id uuid primary key,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_users_email on public.users(email);

create table if not exists public.wallets (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('CASH', 'BANK', 'EWALLET')),
  balance double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wallets_user on public.wallets(user_id);

create table if not exists public.categories (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('EXPENSE', 'INCOME')),
  icon text not null default 'circle-dot',
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_user on public.categories(user_id);

create table if not exists public.transactions (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('EXPENSE', 'INCOME', 'TRANSFER')),
  amount double precision not null check (amount >= 0),
  wallet_id uuid not null references public.wallets(id),
  to_wallet_id uuid references public.wallets(id),
  category_id uuid references public.categories(id) on delete set null,
  note text,
  date timestamptz not null,
  source text not null default 'APP' check (source in ('APP', 'TELEGRAM', 'OCR', 'EMAIL')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date
  on public.transactions(user_id, date desc);
create index if not exists idx_transactions_wallet
  on public.transactions(wallet_id);
create index if not exists idx_transactions_category
  on public.transactions(category_id);

create table if not exists public.budgets (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  limit_amount double precision not null check (limit_amount > 0),
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  updated_at timestamptz not null default now(),
  unique(user_id, category_id, month)
);

create index if not exists idx_budgets_user_month
  on public.budgets(user_id, month);

create table if not exists public.saving_goals (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  target_amount double precision not null check (target_amount > 0),
  current_amount double precision not null default 0,
  deadline date,
  updated_at timestamptz not null default now()
);

create index if not exists idx_saving_goals_user
  on public.saving_goals(user_id);

create table if not exists public.saving_goal_contributions (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  goal_id uuid not null references public.saving_goals(id) on delete cascade,
  amount double precision not null check (amount > 0),
  note text,
  date timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_goal_contrib_goal
  on public.saving_goal_contributions(goal_id, date desc);

create table if not exists public.debts_and_bills (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('DEBT', 'RECEIVABLE', 'BILL')),
  title text not null,
  amount double precision not null check (amount >= 0),
  due_date date,
  status text not null default 'UNPAID' check (status in ('UNPAID', 'PAID')),
  updated_at timestamptz not null default now()
);

create index if not exists idx_debts_bills_user_status
  on public.debts_and_bills(user_id, status);

-- Telegram Bot Pairing (6-digit one-time token)
create table if not exists public.telegram_pairing_codes (
  code text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.telegram_links (
  telegram_chat_id bigint primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  telegram_username text,
  linked_at timestamptz not null default now()
);
