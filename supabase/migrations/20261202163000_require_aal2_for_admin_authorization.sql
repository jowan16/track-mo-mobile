-- Require an AAL2-authenticated session for all authorization paths
-- that rely on the shared administrator helper functions.

begin;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    coalesce(coalesce((select auth.jwt() ->> 'aal') = 'aal2', false), false)
    and exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and role = 'admin'
        and status = 'active'
    );
$function$;

create or replace function public.is_current_user_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
    and exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and role = 'admin'
        and status = 'active'
    );
$function$;

commit;
