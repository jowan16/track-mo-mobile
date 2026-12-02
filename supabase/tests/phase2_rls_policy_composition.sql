-- Read-only verification for the RLS policy composition hardening.
do $$
declare
  v_bad text;
begin
  select string_agg(format('%I.%I (%I)', schemaname, tablename, policyname), ', ')
    into v_bad
  from pg_policies
  where schemaname = 'public'
    and (
      (policyname = 'Require active account' and permissive <> 'RESTRICTIVE')
      or
      (policyname = 'Require active account for profile updates' and permissive <> 'RESTRICTIVE')
    )
    and tablename in (
      'archives',
      'audit_log',
      'budgets',
      'expense_receipt_items',
      'expense_receipts',
      'expenses',
      'lessons',
      'profiles',
      'user_categories'
    );

  if v_bad is not null then
    raise exception 'Active-account policies must be restrictive: %', v_bad;
  end if;

  select string_agg(expected.tablename, ', ' order by expected.tablename)
    into v_bad
  from unnest(array[
    'archives', 'audit_log', 'budgets', 'expense_receipt_items',
    'expense_receipts', 'expenses', 'lessons', 'profiles', 'user_categories'
  ]) as expected(tablename)
  where not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = expected.tablename
      and p.permissive = 'RESTRICTIVE'
      and 'authenticated' = any(p.roles)
      and (
        (expected.tablename = 'profiles' and p.policyname = 'Require active account for profile updates' and p.cmd = 'UPDATE')
        or (expected.tablename <> 'profiles' and p.policyname = 'Require active account' and p.cmd = 'ALL')
      )
  );

  if v_bad is not null then
    raise exception 'Restrictive active-account policies are missing: %', v_bad;
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename in ('budget_alert_threshold_state', 'email_notification_logs')
      and policyname = 'Require active account'
  ) then
    raise exception 'Internal budget-alert tables must not expose a client-facing active-account policy.';
  end if;

  if exists (
    select 1
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name in ('budget_alert_threshold_state', 'email_notification_logs')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  ) then
    raise exception 'Internal budget-alert tables must not grant access to PUBLIC, anon, or authenticated.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'expenses'
      and policyname = 'expenses own'
      and cmd = 'ALL'
  ) then
    raise exception 'Expense ownership policy is missing.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'budgets'
      and policyname = 'budgets own'
      and cmd = 'ALL'
  ) then
    raise exception 'Budget ownership policy is missing.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'categories'
      and policyname in ('Require active account', 'categories read')
  ) then
    raise exception 'Legacy broad category policies must be removed.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'categories'
      and policyname = 'categories select visible'
      and cmd = 'SELECT'
  ) then
    raise exception 'Category visibility policy is missing.';
  end if;
end;
$$;
