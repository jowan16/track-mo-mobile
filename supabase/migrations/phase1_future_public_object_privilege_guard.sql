-- Extend the existing RLS DDL event trigger so public tables created by roles
-- with separate/default ACLs are private by default.
--
-- The installed event trigger currently listens for CREATE TABLE,
-- CREATE TABLE AS, and SELECT INTO. The table branch below therefore hardens
-- those events. A function branch is retained for forward compatibility, but
-- it will not run unless a platform administrator adds CREATE FUNCTION to
-- the event trigger's tag list. Project migrations run as postgres, whose
-- public-schema function default ACLs are hardened by the previous migration.

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  cmd record;
  tbl name;
  seq record;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where (
      command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO', 'ALTER TABLE')
      and object_type in ('table', 'partitioned table')
    ) or (
      command_tag = 'CREATE FUNCTION'
      and object_type = 'function'
    )
  loop
    if cmd.schema_name is null or cmd.schema_name <> 'public' then
      continue;
    end if;

    begin
      if cmd.object_type in ('table', 'partitioned table') then
        select c.relname
          into tbl
        from pg_catalog.pg_class c
        where c.oid = cmd.objid;

        if tbl is null then
          continue;
        end if;

        execute pg_catalog.format(
          'alter table if exists %I.%I enable row level security',
          cmd.schema_name,
          tbl
        );

        -- Fail closed for objects made under any public-schema owner,
        -- including owners whose default ACLs this migration runner cannot
        -- directly change.
        execute pg_catalog.format(
          'revoke all privileges on table %I.%I from anon, authenticated',
          cmd.schema_name,
          tbl
        );

        -- Identity/serial sequences may inherit permissive default grants.
        -- Keep authenticated sequence USAGE defaults for compatibility, but
        -- remove the anonymous grant. Table RLS/grants still control inserts.
        for seq in
          select sn.nspname as schema_name, s.relname as sequence_name
          from pg_catalog.pg_class s
          join pg_catalog.pg_namespace sn on sn.oid = s.relnamespace
          join pg_catalog.pg_depend d
            on d.objid = s.oid
           and d.refobjid = cmd.objid
           and d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
           and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
           and d.deptype in ('a', 'i')
          where s.relkind = 'S'
        loop
          execute pg_catalog.format(
            'revoke all privileges on sequence %I.%I from anon',
            seq.schema_name,
            seq.sequence_name
          );
        end loop;

        raise log 'rls_auto_enable: enabled RLS and removed automatic client grants on %.%', cmd.schema_name, tbl;

      elsif cmd.object_type = 'function' then
        -- A newly created public function is not an RPC until a migration
        -- explicitly grants EXECUTE to the intended caller role.
        execute pg_catalog.format(
          'revoke execute on function %s from public, anon, authenticated',
          cmd.objid::pg_catalog.regprocedure
        );

        raise log 'rls_auto_enable: removed automatic client EXECUTE grants on %', cmd.objid::pg_catalog.regprocedure;
      end if;
    exception
      when others then
        raise log 'rls_auto_enable: failed to harden public object %: %', cmd.object_identity, sqlerrm;
        raise;
    end;
  end loop;
end;
$function$;

-- Keep this event-trigger function internal; event triggers invoke it without
-- exposing it as a PostgREST RPC.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
grant execute on function public.rls_auto_enable() to service_role;
