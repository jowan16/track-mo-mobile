-- Atomically update a user's tracked categories and archive all active
-- budgets for categories being removed. Expense rows are intentionally untouched.
--
-- SECURITY INVOKER is required so the existing budgets/user_categories RLS
-- policies and authenticated table grants remain in force.

begin;

create or replace function public.update_user_category_selection(
  p_add_category_ids integer[],
  p_remove_category_ids integer[]
)
returns integer
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_user_id uuid := auth.uid();
  v_archived_count integer := 0;
  v_add_ids integer[] := coalesce(p_add_category_ids, array[]::integer[]);
  v_remove_ids integer[] := coalesce(p_remove_category_ids, array[]::integer[]);
begin
  if v_user_id is null then
    raise exception 'Authentication is required to update tracked categories.'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from unnest(v_add_ids || v_remove_ids) as requested(category_id)
    where requested.category_id is null or requested.category_id <= 0
  ) then
    raise exception 'Category IDs must be positive integers.'
      using errcode = '22023';
  end if;

  if v_add_ids && v_remove_ids then
    raise exception 'A category cannot be added and removed in the same operation.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(v_add_ids) as requested(category_id)
    left join public.categories c on c.id = requested.category_id
    where c.id is null
       or c.is_active is not true
       or c.show_in_picker is not true
  ) then
    raise exception 'One or more categories are not available for selection.'
      using errcode = '22023';
  end if;

  -- Re-adding a category only restores its selection. Archived budgets remain
  -- archived and the user must create a fresh allocation from the Budgets page.
  insert into public.user_categories (user_id, category_id)
  select v_user_id, requested.category_id
  from unnest(v_add_ids) as requested(category_id)
  on conflict do nothing;

  if cardinality(v_remove_ids) > 0 then
    update public.budgets b
       set is_archived = true
     where b.user_id = v_user_id
       and b.category_id = any(v_remove_ids)
       and b.is_archived = false
       and exists (
         select 1
         from public.user_categories uc
         where uc.user_id = v_user_id
           and uc.category_id = b.category_id
       );

    get diagnostics v_archived_count = row_count;

    delete from public.user_categories uc
     where uc.user_id = v_user_id
       and uc.category_id = any(v_remove_ids);
  end if;

  return v_archived_count;
end;
$function$;

-- Public-schema functions are private by default in this project. Explicitly
-- expose this one RPC to authenticated users only.
revoke all on function public.update_user_category_selection(integer[], integer[])
  from public, anon, authenticated;
grant execute on function public.update_user_category_selection(integer[], integer[])
  to authenticated;

commit;
