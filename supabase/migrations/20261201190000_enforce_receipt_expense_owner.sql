-- Ensure a receipt can only be linked to an expense owned by the same user.
-- Column-specific SET NULL preserves expense_receipts.user_id on expense deletion.

begin;

do $$
begin
  if exists (
    select 1
    from public.expense_receipts r
    join public.expenses e on e.id = r.expense_id
    where r.expense_id is not null
      and r.user_id <> e.user_id
  ) then
    raise exception
      'Cannot add receipt ownership constraint: receipts link to another user expense.';
  end if;

  if exists (
    select 1
    from public.expense_receipts r
    where r.expense_id is not null
      and not exists (
        select 1 from public.expenses e where e.id = r.expense_id
      )
  ) then
    raise exception
      'Cannot add receipt ownership constraint: orphaned expense references found.';
  end if;
end
$$;

create unique index if not exists expenses_id_user_id_unique
  on public.expenses (id, user_id);

alter table public.expense_receipts
  drop constraint if exists expense_receipts_expense_id_fkey;

alter table public.expense_receipts
  add constraint expense_receipts_expense_owner_fkey
  foreign key (expense_id, user_id)
  references public.expenses (id, user_id)
  on delete set null (expense_id);

commit;
