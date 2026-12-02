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


-- Category writes and their audit records are also atomic. These RPCs are
-- restricted to active admins and accept only global/default categories.
create or replace function public.admin_save_default_category(
  p_category_id bigint,
  p_name text,
  p_slug text,
  p_icon text,
  p_color text,
  p_bg text,
  p_show_in_picker boolean,
  p_sort_order integer
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_category_id bigint;
  v_actor_id uuid := (select auth.uid());
  v_actor_name text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  if v_name = '' or char_length(v_name) > 30
     or lower(v_name) = 'savings'
     or p_icon is null or p_icon = ''
     or p_color !~ '^#[0-9A-Fa-f]{6}$'
     or p_bg is null or p_show_in_picker is null then
    raise exception 'Invalid category details';
  end if;

  if p_category_id is null then
    if p_slug is null or p_slug = '' or p_sort_order is null then
      raise exception 'Invalid category details';
    end if;

    insert into public.categories
      (slug, name, icon, color, bg, show_in_picker, sort_order, user_id, is_active)
    values
      (p_slug, v_name, p_icon, upper(p_color), p_bg, p_show_in_picker, p_sort_order, null, true)
    returning id into v_category_id;
  else
    update public.categories
    set name = v_name,
        icon = p_icon,
        color = upper(p_color),
        bg = p_bg,
        show_in_picker = p_show_in_picker
    where id = p_category_id
      and user_id is null
      and is_active = true
    returning id into v_category_id;

    if v_category_id is null then
      raise exception 'Category not found';
    end if;
  end if;

  select coalesce(nullif(full_name, ''), email)
    into v_actor_name
  from public.profiles
  where id = v_actor_id;

  insert into public.audit_log (actor_id, actor_name, action)
  values (
    v_actor_id,
    v_actor_name,
    case when p_category_id is null then 'Added category "' else 'Updated category "' end
      || v_name || '"'
  );

  return v_category_id;
end;
$function$;

create or replace function public.admin_soft_delete_default_category(
  p_category_id bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_category_name text;
  v_is_active boolean;
  v_remaining_visible bigint;
  v_actor_id uuid := (select auth.uid());
  v_actor_name text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  perform pg_advisory_xact_lock(123456789);

  select name, is_active
    into v_category_name, v_is_active
  from public.categories
  where id = p_category_id and user_id is null
  for update;

  if not found then
    raise exception 'Category not found';
  end if;

  if not v_is_active then
    raise exception 'Category is already inactive';
  end if;

  select count(*) into v_remaining_visible
  from public.categories
  where user_id is null
    and is_active = true
    and show_in_picker = true
    and id <> p_category_id;

  if v_remaining_visible = 0 then
    raise exception 'At least one category must remain visible in the picker';
  end if;

  update public.categories
  set is_active = false
  where id = p_category_id and user_id is null;

  select coalesce(nullif(full_name, ''), email)
    into v_actor_name
  from public.profiles
  where id = v_actor_id;

  insert into public.audit_log (actor_id, actor_name, action)
  values (
    v_actor_id,
    v_actor_name,
    'Deleted category "' || v_category_name || '" (soft delete)'
  );
end;
$function$;

revoke all on function public.admin_save_default_category(bigint, text, text, text, text, text, boolean, integer) from public, anon;
grant execute on function public.admin_save_default_category(bigint, text, text, text, text, text, boolean, integer) to authenticated;
revoke all on function public.admin_soft_delete_default_category(bigint) from public, anon;
grant execute on function public.admin_soft_delete_default_category(bigint) to authenticated;


-- Backfill display names for existing accounts when Auth metadata contains a
-- valid name. Do not overwrite names that users have already edited.
update public.profiles as profile
set full_name = nullif(btrim(auth_user.raw_user_meta_data ->> 'full_name'), '')
from auth.users as auth_user
where auth_user.id = profile.id
  and profile.full_name is null
  and nullif(btrim(auth_user.raw_user_meta_data ->> 'full_name'), '') is not null
  and char_length(btrim(auth_user.raw_user_meta_data ->> 'full_name')) <= 60;

alter table public.profiles
  add constraint profiles_full_name_length_check
  check (full_name is null or char_length(btrim(full_name)) <= 60);

-- Keep the UI's supported amount ceiling consistent with database enforcement.
alter table public.budgets
  add constraint budgets_amount_max_check
  check (amount <= 9999999.99);

-- The app treats financial entry dates as Manila-local calendar dates and
-- rejects future dates. Enforce the same rule for direct API/database writes.
create or replace function public.enforce_financial_entry_dates()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_manila_today date := (now() at time zone 'Asia/Manila')::date;
begin
  if tg_table_name = 'expenses' then
    if (to_jsonb(new) ->> 'spent_on')::date > v_manila_today then
      raise exception 'Financial entry date cannot be in the future';
    end if;
  elsif tg_table_name = 'savings_contributions' then
    if (to_jsonb(new) ->> 'saved_on')::date > v_manila_today then
      raise exception 'Financial entry date cannot be in the future';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists expenses_reject_future_dates on public.expenses;
create trigger expenses_reject_future_dates
before insert or update of spent_on on public.expenses
for each row execute function public.enforce_financial_entry_dates();

drop trigger if exists savings_reject_future_dates on public.savings_contributions;
create trigger savings_reject_future_dates
before insert or update of saved_on on public.savings_contributions
for each row execute function public.enforce_financial_entry_dates();
