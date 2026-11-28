-- Phase 1: reliability and security hardening.
-- Keep the app's intended user/admin workflows while reducing the exposed
-- Data API surface. Row-level policies remain the row authorization layer.

begin;

-- ---------------------------------------------------------------------------
-- 1. Least-privilege Data API grants
-- ---------------------------------------------------------------------------

-- Anonymous clients do not need direct access to Track-Mo application tables.
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;

-- Start authenticated clients from a minimal grant set, then grant only what
-- the current app workflows require. RLS continues to enforce row ownership.
revoke all privileges on all tables in schema public from authenticated;
revoke all privileges on all sequences in schema public from authenticated;

grant select on table public.profiles to authenticated;
-- Settings may edit only these four profile fields. In particular, users
-- cannot update id, email, role, status, currency, or account timestamps.
grant update (full_name, email_alerts, warn_80, warn_100)
  on table public.profiles to authenticated;

grant select, insert, update, delete on table public.categories to authenticated;
grant select, insert, update, delete on table public.user_categories to authenticated;
grant select, insert, update, delete on table public.expenses to authenticated;
grant select, insert, update, delete on table public.budgets to authenticated;
grant select, insert, update, delete on table public.archives to authenticated;

-- Administrative lesson writes remain limited by the lessons RLS policies.
grant select, insert, update, delete on table public.lessons to authenticated;

-- Admin-only audit read, and authenticated admin audit inserts.
grant select, insert on table public.audit_log to authenticated;

-- Users can read their own alerts and mark them as read. Inserts are made by
-- the trusted budget-alert Edge Function, not directly by mobile clients.
grant select, update on table public.budget_alert_notifications to authenticated;

-- Receipt metadata and line items are checked against the owning receipt by
-- RLS. The private Storage bucket independently checks the user-id path.
grant select, insert, update, delete on table public.expense_receipts to authenticated;
grant select, insert, update, delete on table public.expense_receipt_items to authenticated;

-- Admin activity Realtime subscriptions are protected by their admin-only RLS
-- policy; all writes remain inside trusted database/Edge Function code.
grant select on table public.user_activity_sessions to authenticated;

-- Notification delivery logs and threshold state are backend-only records.
revoke all privileges on table public.email_notification_logs from anon, authenticated;
revoke all privileges on table public.budget_alert_threshold_state from anon, authenticated;

-- Identity sequences are needed for authenticated inserts into categories,
-- lessons, and audit_log. USAGE is sufficient; clients do not need SELECT or
-- UPDATE on sequence state.
grant usage on all sequences in schema public to authenticated;

-- Revoke broad table-level capabilities that the mobile app never needs.
revoke truncate, references, trigger on all tables in schema public
  from anon, authenticated;

-- Apply the same least-privilege defaults to objects created in public by
-- either owner used by this project. New tables/functions/sequences must be
-- explicitly granted when a future migration requires client access.
alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke all privileges on tables from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all privileges on sequences from anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke all privileges on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  grant usage on sequences to authenticated;
alter default privileges for role supabase_admin in schema public
  grant usage on sequences to authenticated;

alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
alter default privileges for role supabase_admin in schema public
  grant execute on functions to service_role;

-- ---------------------------------------------------------------------------
-- 2. RPC function execution privileges
-- ---------------------------------------------------------------------------

-- Public functions are not automatically callable as RPCs. Explicitly grant
-- the user/admin endpoints used by the mobile app. All SECURITY DEFINER admin
-- functions still enforce the admin role inside their function bodies.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_current_user_admin() to authenticated;

grant execute on function public.touch_last_active() to authenticated;
grant execute on function public.end_last_active_session() to authenticated;

grant execute on function public.admin_get_user_activity_sessions() to authenticated;
grant execute on function public.admin_period_stats(date, date) to authenticated;
grant execute on function public.admin_set_account_active(uuid, boolean) to authenticated;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;
grant execute on function public.admin_set_role(text, text) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_top_categories(date, date) to authenticated;
grant execute on function public.admin_user_growth() to authenticated;

grant execute on function public.archive_month(text) to authenticated;
grant execute on function public.restore_archive(text) to authenticated;
grant execute on function public.save_receipt_expense(
  text, text, date, numeric, numeric, numeric, text, bigint, numeric, date,
  text, text, jsonb, jsonb
) to authenticated;

-- Trigger/event-trigger functions are internal database mechanisms, not RPC
-- endpoints. The trigger/event trigger continues to invoke them normally.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Lock down search_path for the remaining invoker functions whose prior
-- definitions used the exposed public schema as their search path.
alter function public.is_current_user_admin() set search_path = '';
alter function public.archive_month(text) set search_path = '';
alter function public.restore_archive(text) set search_path = '';
alter function public.save_receipt_expense(
  text, text, date, numeric, numeric, numeric, text, bigint, numeric, date,
  text, text, jsonb, jsonb
) set search_path = '';

-- ---------------------------------------------------------------------------
-- 3. RLS policy improvements and policy overlap removal
-- ---------------------------------------------------------------------------

-- The existing admin/self SELECT policy already covers a user's own profile;
-- the second own-profile SELECT policy was redundant.
drop policy if exists "Users can read their own profile" on public.profiles;
drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles
  for select
  to authenticated
  using (
    (select public.is_current_user_admin())
    or id = (select auth.uid())
  );

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "user_categories own" on public.user_categories;
create policy "user_categories own"
  on public.user_categories
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "budgets own" on public.budgets;
create policy "budgets own"
  on public.budgets
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "expenses own" on public.expenses;
create policy "expenses own"
  on public.expenses
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "archives own" on public.archives;
create policy "archives own"
  on public.archives
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "audit admin insert" on public.audit_log;
create policy "audit admin insert"
  on public.audit_log
  for insert
  to authenticated
  with check (
    (select public.is_admin())
    and actor_id = (select auth.uid())
  );

drop policy if exists "audit admin read" on public.audit_log;
create policy "audit admin read"
  on public.audit_log
  for select
  to authenticated
  using ((select public.is_admin()));

-- Split the former FOR ALL lesson-admin policy into write-only policies.
-- This removes its overlap with the authenticated lessons-read policy.
drop policy if exists "lessons admin write" on public.lessons;
drop policy if exists "lessons admin insert" on public.lessons;
drop policy if exists "lessons admin update" on public.lessons;
drop policy if exists "lessons admin delete" on public.lessons;

create policy "lessons admin insert"
  on public.lessons
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "lessons admin update"
  on public.lessons
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "lessons admin delete"
  on public.lessons
  for delete
  to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- 4. Index foreign keys flagged by Supabase Performance Advisor
-- ---------------------------------------------------------------------------

create index if not exists audit_log_actor_id_idx
  on public.audit_log (actor_id);

create index if not exists budgets_category_id_idx
  on public.budgets (category_id);

create index if not exists email_notification_logs_budget_id_idx
  on public.email_notification_logs (budget_id);

create index if not exists expenses_category_id_idx
  on public.expenses (category_id);

create index if not exists user_categories_category_id_idx
  on public.user_categories (category_id);

commit;
