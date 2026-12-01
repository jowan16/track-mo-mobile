-- Manual catalog verification for
-- 20261201221000_archive_budgets_when_category_removed.sql.
-- Run after applying the migration. Every returned row should pass = true.

with target_function as (
  select p.oid, p.prosecdef, pg_get_functiondef(p.oid) as definition
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'update_user_category_selection'
    and pg_catalog.pg_get_function_identity_arguments(p.oid) =
      'p_add_category_ids integer[], p_remove_category_ids integer[]'
),
checks as (
  select
    'Category selection RPC exists and is invoker-secured'::text as check_name,
    exists (
      select 1 from target_function
      where prosecdef = false
    ) as passed

  union all
  select
    'Only authenticated users can execute the RPC',
    exists (
      select 1
      from target_function f
      where has_function_privilege('authenticated', f.oid, 'EXECUTE')
        and not has_function_privilege('anon', f.oid, 'EXECUTE')
    )

  union all
  select
    'RPC derives the user from auth.uid()',
    exists (
      select 1 from target_function
      where position('auth.uid()' in definition) > 0
    )

  union all
  select
    'RPC archives budgets and removes only the caller category selections',
    exists (
      select 1 from target_function
      where position('public.budgets' in definition) > 0
        and position('public.user_categories' in definition) > 0
        and position('is_archived = true' in definition) > 0
    )

  union all
  select
    'RPC does not modify or delete expense history',
    exists (
      select 1 from target_function
      where position('public.expenses' in definition) = 0
    )

  union all
  select
    'Existing owner RLS policies remain enabled for both tables',
    (
      select count(*) = 2
      from pg_catalog.pg_policies p
      join pg_catalog.pg_class c on c.relname = p.tablename
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relrowsecurity
        and p.schemaname = 'public'
        and p.tablename in ('budgets', 'user_categories')
        and policyname in ('budgets own', 'user_categories own')
        and cmd = 'ALL'
        and qual like '%auth.uid()%'
    )
)
select check_name, passed
from checks
order by check_name;
