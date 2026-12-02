-- Track Mo, Pake Ko! / Savings Rollover (Option B)
-- Draft for review. NOT applied to the connected Supabase project.
-- This is an additive change: it does not modify expenses, budgets, or categories.
-- Generate a migration with: npx supabase migration new savings_rollover
-- Then copy this SQL into the migration created by the CLI.

create table if not exists public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric(12,2) not null
    check (amount > 0 and amount <= 9999999.99),
  saved_on date not null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists savings_contributions_user_date_idx
  on public.savings_contributions (user_id, saved_on desc, created_at desc);

alter table public.savings_contributions enable row level security;

revoke all on public.savings_contributions from public, anon;
grant select, insert, delete on public.savings_contributions to authenticated;

create policy "Savings contributions: read own"
  on public.savings_contributions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Savings contributions: insert own"
  on public.savings_contributions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Savings contributions: delete own"
  on public.savings_contributions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- The feature intentionally does not modify historic Savings expense rows.
-- They must be reviewed individually before any migration to savings history.
-- Also leave the existing default 'Others' and 'Savings' categories untouched.
