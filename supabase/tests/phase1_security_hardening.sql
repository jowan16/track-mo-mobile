-- Manual database verification for
-- 20261128193236_phase1_reliability_security_hardening.sql.
--
-- Run this script against the intended Supabase project after applying the
-- migration. Every row should return passed = true. This script is plain SQL
-- and does not require installing pgTAP in the production database.

with checks as (
  select
    'RLS is enabled on every public table'::text as check_name,
    not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind = 'r'
        and not c.relrowsecurity
    ) as passed

  union all
  select
    'anon has no direct table grants in public',
    not exists (
      select 1
      from information_schema.role_table_grants
      where table_schema = 'public'
        and grantee = 'anon'
    )

  union all
  select
    'anon cannot execute public RPC functions',
    not exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prokind = 'f'
        and has_function_privilege('anon', p.oid, 'EXECUTE')
    )

  union all
  select
    'Settings profile fields remain updateable',
    has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE')
      and has_column_privilege('authenticated', 'public.profiles', 'email_alerts', 'UPDATE')
      and has_column_privilege('authenticated', 'public.profiles', 'warn_80', 'UPDATE')
      and has_column_privilege('authenticated', 'public.profiles', 'warn_100', 'UPDATE')

  union all
  select
    'Protected profile fields cannot be updated by users',
    not has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
      and not has_column_privilege('authenticated', 'public.profiles', 'id', 'UPDATE')
      and not has_column_privilege('authenticated', 'public.profiles', 'email', 'UPDATE')
      and not has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
      and not has_column_privilege('authenticated', 'public.profiles', 'status', 'UPDATE')
      and not has_column_privilege('authenticated', 'public.profiles', 'currency', 'UPDATE')

  union all
  select
    'Authenticated clients retain required receipt and expense RPCs',
    has_function_privilege(
      'authenticated',
      'public.save_receipt_expense(text,text,date,numeric,numeric,numeric,text,bigint,numeric,date,text,text,jsonb,jsonb)',
      'EXECUTE'
    )
      and has_function_privilege('authenticated', 'public.archive_month(text)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.restore_archive(text)', 'EXECUTE')

  union all
  select
    'Admin reporting and account-management RPCs remain executable',
    has_function_privilege('authenticated', 'public.admin_stats()', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.admin_period_stats(date,date)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.admin_top_categories(date,date)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.admin_user_growth()', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.admin_set_account_status(uuid,text)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.admin_get_user_activity_sessions()', 'EXECUTE')

  union all
  select
    'Internal trigger and event-trigger functions are not RPC-accessible',
    not has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
      and not has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE')
      and not has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
      and not has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE')

  union all
  select
    'Lessons have a single permissive SELECT policy',
    (
      select count(*) = 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'lessons'
        and cmd = 'SELECT'
        and permissive = 'PERMISSIVE'
    )

  union all
  select
    'Profiles have a single permissive SELECT policy',
    (
      select count(*) = 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'profiles'
        and cmd = 'SELECT'
        and permissive = 'PERMISSIVE'
    )

  union all
  select
    'Receipt Storage bucket remains private',
    exists (
      select 1
      from storage.buckets
      where id = 'receipts'
        and public = false
        and file_size_limit = 10485760
    )

  union all
  select
    'Postgres-owned future public objects have private default grants',
    not exists (
      select 1
      from pg_default_acl d
      cross join lateral pg_catalog.aclexplode(d.defaclacl) a
      where d.defaclrole = 'postgres'::regrole
        and d.defaclnamespace = 'public'::regnamespace
        and (
          (
            d.defaclobjtype in ('r', 'f')
            and a.grantee in (
              0,
              'anon'::regrole::oid,
              'authenticated'::regrole::oid
            )
          )
          or (
            d.defaclobjtype = 'S'
            and a.grantee in (0, 'anon'::regrole::oid)
          )
        )
    )

  union all
  select
    'RLS DDL event trigger remains enabled for public table creation',
    exists (
      select 1
      from pg_event_trigger e
      join pg_proc p on p.oid = e.evtfoid
      where e.evtname = 'ensure_rls'
        and e.evtevent = 'ddl_command_end'
        and e.evtenabled = 'O'
        and e.evttags @> array['CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO']::text[]
        and p.prosrc ilike '%revoke all privileges on table%'
    )

  union all
  select
    'All five foreign-key performance indexes exist',
    (
      select count(*) = 5
      from pg_indexes
      where schemaname = 'public'
        and indexname in (
          'audit_log_actor_id_idx',
          'budgets_category_id_idx',
          'email_notification_logs_budget_id_idx',
          'expenses_category_id_idx',
          'user_categories_category_id_idx'
        )
    )
)
select check_name, passed
from checks
order by check_name;
