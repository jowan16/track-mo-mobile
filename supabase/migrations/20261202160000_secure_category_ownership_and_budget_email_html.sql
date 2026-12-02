-- Security hardening: isolate user-created categories and prevent
-- category ownership policies from being bypassed by a broad permissive ALL policy.

begin;

-- PostgreSQL combines permissive policies with OR. The previous
-- "Require active account" policies were permissive ALL policies, so a
-- signed-in active user could satisfy them without satisfying the narrower
-- owner/admin policies. Recreate these account-status gates as RESTRICTIVE
-- policies so they are AND-combined with the table's ownership policies.

drop policy if exists "Require active account" on public.archives;
create policy "Require active account" on public.archives
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account" on public.audit_log;
create policy "Require active account" on public.audit_log
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

-- These two tables are internal to the budget-alert Edge Function. They have
-- no authenticated/anon grants and should not have a client-facing policy.
drop policy if exists "Require active account" on public.budget_alert_threshold_state;
revoke all on table public.budget_alert_threshold_state from public, anon, authenticated;

drop policy if exists "Require active account" on public.budgets;
create policy "Require active account" on public.budgets
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account" on public.email_notification_logs;
revoke all on table public.email_notification_logs from public, anon, authenticated;

drop policy if exists "Require active account" on public.expense_receipt_items;
create policy "Require active account" on public.expense_receipt_items
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account" on public.expense_receipts;
create policy "Require active account" on public.expense_receipts
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account" on public.expenses;
create policy "Require active account" on public.expenses
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account" on public.lessons;
create policy "Require active account" on public.lessons
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account for profile updates" on public.profiles;
create policy "Require active account for profile updates" on public.profiles
  as restrictive for update to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

drop policy if exists "Require active account" on public.user_categories;
create policy "Require active account" on public.user_categories
  as restrictive for all to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

-- The previous ALL policy was permissive and therefore OR-combined with
-- narrower ownership policies. For active users it allowed access to every
-- category row, defeating the intended owner restrictions.
drop policy if exists "Require active account" on public.categories;
drop policy if exists "categories read" on public.categories;
drop policy if exists "categories insert own" on public.categories;
drop policy if exists "categories update own" on public.categories;
drop policy if exists "categories delete own" on public.categories;

create policy "categories select visible"
on public.categories
for select
to authenticated
using (
  (select public.is_active_user())
  and (
    user_id is null
    or user_id = (select auth.uid())
    or (select public.is_current_user_admin())
  )
);

create policy "categories insert own or admin global"
on public.categories
for insert
to authenticated
with check (
  (select public.is_active_user())
  and (
    (user_id = (select auth.uid()) and (select auth.uid()) is not null)
    or (user_id is null and (select public.is_current_user_admin()))
  )
);

create policy "categories update own or admin global"
on public.categories
for update
to authenticated
using (
  (select public.is_active_user())
  and (
    user_id = (select auth.uid())
    or (user_id is null and (select public.is_current_user_admin()))
  )
)
with check (
  (select public.is_active_user())
  and (
    (user_id = (select auth.uid()) and (select auth.uid()) is not null)
    or (user_id is null and (select public.is_current_user_admin()))
  )
);

create policy "categories delete own"
on public.categories
for delete
to authenticated
using (
  (select public.is_active_user())
  and user_id = (select auth.uid())
  and (select auth.uid()) is not null
);

-- The selection RPC is SECURITY INVOKER. Explicitly validate ownership as
-- defense in depth, even though the categories RLS policy now limits visibility.
create or replace function public.set_user_category_selection(
  p_add_category_ids bigint[] default '{}'::bigint[],
  p_remove_category_ids bigint[] default '{}'::bigint[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_add_ids bigint[] := coalesce(p_add_category_ids, '{}'::bigint[]);
  v_remove_ids bigint[] := coalesce(p_remove_category_ids, '{}'::bigint[]);
  v_requested_ids bigint[];
  v_valid_count integer;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to update tracked categories.'
      using errcode = '42501';
  end if;

  if not public.is_active_user() then
    raise exception 'Your account is not active.'
      using errcode = '42501';
  end if;

  if exists (select 1 from unnest(v_add_ids) as item(id) where item.id is null)
     or exists (select 1 from unnest(v_remove_ids) as item(id) where item.id is null) then
    raise exception 'Category IDs cannot contain null values.'
      using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct item.id order by item.id), '{}'::bigint[])
    into v_add_ids
  from unnest(v_add_ids) as item(id);

  select coalesce(array_agg(distinct item.id order by item.id), '{}'::bigint[])
    into v_remove_ids
  from unnest(v_remove_ids) as item(id);

  if v_add_ids && v_remove_ids then
    raise exception 'A category cannot be added and removed in the same operation.'
      using errcode = '22023';
  end if;

  v_requested_ids := v_add_ids || v_remove_ids;

  if cardinality(v_requested_ids) > 0 then
    select count(distinct c.id)
      into v_valid_count
    from public.categories as c
    where c.id = any(v_requested_ids)
      and c.is_active = true
      and c.show_in_picker = true
      and (c.user_id is null or c.user_id = v_user_id);

    if v_valid_count <> cardinality(v_requested_ids) then
      raise exception 'One or more categories are unavailable or do not belong to your account.'
        using errcode = '22023';
    end if;
  end if;

  insert into public.user_categories (user_id, category_id)
  select v_user_id, item.id
  from unnest(v_add_ids) as item(id)
  on conflict do nothing;

  update public.budgets
  set is_archived = true
  where user_id = v_user_id
    and category_id = any(v_remove_ids)
    and is_archived = false;

  delete from public.user_categories
  where user_id = v_user_id
    and category_id = any(v_remove_ids);
end;
$function$;

revoke all on function public.set_user_category_selection(bigint[], bigint[])
  from public, anon, authenticated;
grant execute on function public.set_user_category_selection(bigint[], bigint[])
  to authenticated;

commit;
