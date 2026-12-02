-- Registration/profile synchronization, global category uniqueness, and atomic account-status auditing.
-- This migration is committed for review; it is not applied to the production database by this change.

-- Preserve registration metadata in the application profile. Metadata is user-editable,
-- so it is used only for a display name and never for role or authorization decisions.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_full_name text;
begin
  v_full_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  if v_full_name is not null and char_length(v_full_name) > 60 then
    raise exception 'Full name must be 60 characters or fewer';
  end if;

  insert into public.profiles (id, email, full_name, role, status)
  values (
    new.id,
    new.email,
    v_full_name,
    'user',
    'active'
  );

  return new;
end;
$function$;

-- The admin UI already checks duplicate names. This unique index closes the
-- race-condition/API gap for all active global categories, case-insensitively.
create unique index if not exists categories_global_active_name_key
  on public.categories (lower(btrim(name)))
  where user_id is null and is_active = true;

-- Make the status change and its audit record one database transaction.
-- If the audit insert fails, the account status update is rolled back.
create or replace function public.admin_set_account_status(
  p_target_user_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_target_role text;
  v_target_status text;
  v_target_name text;
  v_active_admin_count bigint;
  v_actor_id uuid := (select auth.uid());
  v_actor_name text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  if p_target_user_id is null
     or p_status not in ('active', 'suspended') then
    raise exception 'Invalid account status';
  end if;

  perform pg_advisory_xact_lock(123456789);

  select role, status, coalesce(nullif(full_name, ''), email)
    into v_target_role, v_target_status, v_target_name
  from public.profiles
  where id = p_target_user_id
  for update;

  if not found then
    raise exception 'Account not found';
  end if;

  if p_target_user_id = v_actor_id and p_status = 'suspended' then
    raise exception 'You cannot suspend your own account';
  end if;

  if v_target_role = 'admin'
     and v_target_status = 'active'
     and p_status = 'suspended' then
    select count(*)
      into v_active_admin_count
    from public.profiles
    where role = 'admin'
      and status = 'active'
      and id <> p_target_user_id;

    if v_active_admin_count = 0 then
      raise exception 'Cannot suspend the last active administrator';
    end if;
  end if;

  update public.profiles
  set status = p_status
  where id = p_target_user_id;

  if p_status = 'suspended' then
    delete from auth.sessions
    where user_id = p_target_user_id;
  end if;

  select coalesce(nullif(full_name, ''), email)
    into v_actor_name
  from public.profiles
  where id = v_actor_id;

  insert into public.audit_log (actor_id, actor_name, action)
  values (
    v_actor_id,
    v_actor_name,
    case when p_status = 'suspended' then 'Suspended ' else 'Reactivated ' end
      || v_target_role || ' ' || coalesce(v_target_name, 'account')
  );
end;
$function$;
