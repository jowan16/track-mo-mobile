-- Category removal is one atomic operation:
-- 1. Archive every active budget for the removed category (all months/years).
-- 2. Remove the user's category selection.
-- Expenses are intentionally not modified.
-- Re-adding a category inserts only the selection; archived budgets stay archived.

begin;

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
      and c.show_in_picker = true;

    if v_valid_count <> cardinality(v_requested_ids) then
      raise exception 'One or more categories are no longer available.'
        using errcode = '22023';
    end if;
  end if;

  -- Add selections only. This deliberately does not unarchive budgets.
  insert into public.user_categories (user_id, category_id)
  select v_user_id, item.id
  from unnest(v_add_ids) as item(id)
  on conflict do nothing;

  -- Archive every active budget for removed categories, not just this month.
  update public.budgets
  set is_archived = true
  where user_id = v_user_id
    and category_id = any(v_remove_ids)
    and is_archived = false;

  -- Remove the category selection after budget archival. Both writes are
  -- part of this function's single transaction and roll back together.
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
