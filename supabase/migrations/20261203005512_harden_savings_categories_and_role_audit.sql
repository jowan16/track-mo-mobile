-- Defense security hardening: active-account savings access, category ownership,
-- and transactional audit records for administrator role changes.

begin;

-- Keep the existing ownership policies permissive, but require an active
-- account for every savings operation. Restrictive policies are AND-combined
-- with the table's owner policies.
drop policy if exists "Savings contributions: require active account"
  on public.savings_contributions;
create policy "Savings contributions: require active account"
  on public.savings_contributions
  as restrictive
  for all
  to authenticated
  using ((select public.is_active_user()))
  with check ((select public.is_active_user()));

-- Enforce category ownership at the database boundary. A record may reference
-- an active global category or an active category owned by the same user.
-- This does not require a category to be currently selected in the picker,
-- preserving existing/historical associations and admin workflows.
create or replace function public.enforce_financial_category_ownership()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_category_owner uuid;
  v_category_active boolean;
begin
  -- Updates that keep the same category and owner must remain valid even if
  -- that category was later archived. This preserves historical expenses and
  -- budgets when users edit unrelated fields such as amount or notes.
  if tg_op = 'UPDATE'
     and new.category_id is not distinct from old.category_id
     and new.user_id is not distinct from old.user_id then
    return new;
  end if;

  if new.category_id is null then
    return new;
  end if;

  if new.user_id is null then
    raise exception 'A financial record must have an owner.'
      using errcode = '23514';
  end if;

  select c.user_id, c.is_active
    into v_category_owner, v_category_active
  from public.categories as c
  where c.id = new.category_id;

  if not found
     or v_category_active is distinct from true
     or (v_category_owner is not null and v_category_owner <> new.user_id) then
    raise exception 'The selected category is unavailable or does not belong to this account.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

drop trigger if exists expenses_validate_category_ownership on public.expenses;
create trigger expenses_validate_category_ownership
before insert or update of category_id, user_id
on public.expenses
for each row
execute function public.enforce_financial_category_ownership();

drop trigger if exists budgets_validate_category_ownership on public.budgets;
create trigger budgets_validate_category_ownership
before insert or update of category_id, user_id
on public.budgets
for each row
execute function public.enforce_financial_category_ownership();

-- Preserve the existing admin checks, role validation, self-change guard,
-- last-active-admin protection, and transaction lock. Add an audit row in the
-- same transaction so a failed audit insert also rolls back the role change.
create or replace function public.admin_set_role(p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_target_id uuid;
  v_target_role text;
  v_target_status text;
  v_target_name text;
  v_new_role text;
  v_active_admin_count bigint;
  v_actor_id uuid := (select auth.uid());
  v_actor_name text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  v_new_role := lower(btrim(p_role));

  if v_new_role not in ('user', 'admin') then
    raise exception 'Invalid role';
  end if;

  if p_email is null or btrim(p_email) = '' then
    raise exception 'Email is required';
  end if;

  perform pg_advisory_xact_lock(123456789);

  select id, role, status, coalesce(nullif(full_name, ''), email)
    into v_target_id, v_target_role, v_target_status, v_target_name
  from public.profiles
  where lower(email) = lower(btrim(p_email))
  limit 1
  for update;

  if v_target_id is null then
    raise exception 'Account not found';
  end if;

  if v_target_id = v_actor_id then
    raise exception 'You cannot change your own role';
  end if;

  if v_target_role = v_new_role then
    return;
  end if;

  if v_target_role = 'admin'
     and v_new_role = 'user'
     and v_target_status = 'active' then
    select count(*)
      into v_active_admin_count
    from public.profiles
    where role = 'admin'
      and status = 'active'
      and id <> v_target_id;

    if v_active_admin_count = 0 then
      raise exception 'Cannot demote the last active administrator';
    end if;
  end if;

  update public.profiles
  set role = v_new_role
  where id = v_target_id;

  select coalesce(nullif(full_name, ''), email)
    into v_actor_name
  from public.profiles
  where id = v_actor_id;

  insert into public.audit_log (actor_id, actor_name, action)
  values (
    v_actor_id,
    v_actor_name,
    'Changed role for ' || coalesce(v_target_name, 'account')
      || ' from ' || v_target_role || ' to ' || v_new_role
  );
end;
$function$;

commit;
