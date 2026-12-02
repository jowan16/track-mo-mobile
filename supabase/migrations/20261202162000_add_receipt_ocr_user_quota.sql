-- Enforce a per-user receipt OCR quota without exposing usage counters.
-- A fixed-window allowance of 20 OCR requests per account per hour.
-- The private table is not part of the public Data API; clients can only
-- call the no-argument RPC, which derives the user from auth.uid().

begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists private.receipt_ocr_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint receipt_ocr_usage_count_nonnegative check (request_count >= 0)
);

alter table private.receipt_ocr_usage enable row level security;
revoke all on table private.receipt_ocr_usage from public, anon, authenticated;

create or replace function private.claim_receipt_ocr_request()
returns table (
  allowed boolean,
  retry_after_seconds integer,
  remaining integer
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_window_started_at timestamptz;
  v_request_count integer;
  v_now timestamptz := clock_timestamp();
  v_limit constant integer := 20;
  v_window constant interval := interval '1 hour';
begin
  if v_user_id is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  if not coalesce(public.is_active_user(), false) then
    raise exception 'Active account required.'
      using errcode = '42501';
  end if;

  insert into private.receipt_ocr_usage as usage (
    user_id, window_started_at, request_count, updated_at
  )
  values (v_user_id, v_now, 1, v_now)
  on conflict (user_id) do update
  set
    window_started_at = case
      when usage.window_started_at <= v_now - v_window then v_now
      else usage.window_started_at
    end,
    request_count = case
      when usage.window_started_at <= v_now - v_window then 1
      else least(usage.request_count + 1, v_limit + 1)
    end,
    updated_at = v_now
  returning window_started_at, request_count
  into v_window_started_at, v_request_count;

  return query
  select
    v_request_count <= v_limit,
    greatest(
      0,
      ceil(extract(epoch from (v_window_started_at + v_window - clock_timestamp())))::integer
    ),
    greatest(0, v_limit - v_request_count);
end;
$function$;

revoke all on function private.claim_receipt_ocr_request() from public, anon;
grant execute on function private.claim_receipt_ocr_request() to authenticated;

create or replace function public.claim_receipt_ocr_request()
returns table (
  allowed boolean,
  retry_after_seconds integer,
  remaining integer
)
language sql
security invoker
set search_path = ''
as $function$
  select * from private.claim_receipt_ocr_request();
$function$;

revoke all on function public.claim_receipt_ocr_request() from public, anon, authenticated;
grant execute on function public.claim_receipt_ocr_request() to authenticated;

commit;
