-- Harden defaults for future objects created by supabase_admin in the
-- exposed public schema. These statements affect future objects only; they
-- do not revoke permissions from existing application tables or functions.
--
-- Migrations that intentionally expose a new public object must grant only
-- the required privileges explicitly and add appropriate RLS/policies.

begin;

alter default privileges for role supabase_admin in schema public
  revoke all on tables from anon, authenticated;

alter default privileges for role supabase_admin in schema public
  revoke all on sequences from anon, authenticated;

alter default privileges for role supabase_admin in schema public
  revoke execute on functions from anon, authenticated;

commit;
