alter table public.web_push_subscriptions
  add column booking_reminder_minutes smallint check (booking_reminder_minutes in (0, 30, 60));

create function private.set_booking_push_preference(
  p_token text, p_origin text, p_endpoint text, p_vapid_key text, p_minutes smallint, p_only_if_unset boolean, p_enable jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or length(p_token) is distinct from 43 or not exists (
    select 1 from private.web_push_backend_keys where token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then raise insufficient_privilege; end if;

  if p_minutes is null or p_minutes not in (0, 30, 60) then raise invalid_parameter_value; end if;
  if p_enable is not null then
    perform private.web_push_backend(p_token, 'enable', p_enable || jsonb_build_object(
      'origin', p_origin, 'endpoint', p_endpoint, 'vapid_key', p_vapid_key
    ));
  end if;

  update public.web_push_subscriptions
  set booking_reminder_minutes = p_minutes
  where user_id = auth.uid() and origin = p_origin and endpoint = p_endpoint and vapid_key = p_vapid_key
    and (not p_only_if_unset or booking_reminder_minutes is null);
end;
$$;

create function public.set_booking_push_preference(
  p_token text, p_origin text, p_endpoint text, p_vapid_key text, p_minutes smallint, p_only_if_unset boolean, p_enable jsonb
) returns void language sql security invoker set search_path = '' as $$
  select private.set_booking_push_preference(p_token, p_origin, p_endpoint, p_vapid_key, p_minutes, p_only_if_unset, p_enable);
$$;

revoke all on function private.set_booking_push_preference(text,text,text,text,smallint,boolean,jsonb),
  public.set_booking_push_preference(text,text,text,text,smallint,boolean,jsonb) from public, anon, authenticated;
grant execute on function private.set_booking_push_preference(text,text,text,text,smallint,boolean,jsonb),
  public.set_booking_push_preference(text,text,text,text,smallint,boolean,jsonb) to authenticated;

-- A dedicated schema keeps the worker's grants separate from other private functions.
create schema booking_jobs;
revoke all on schema booking_jobs from public;
grant usage on schema booking_jobs to anon;

create table booking_jobs.reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  starts_at timestamptz not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  origin text not null,
  endpoint text not null,
  claim uuid not null,
  retry_after timestamptz not null,
  completed boolean not null default false,
  constraint booking_reminder_delivery_unique unique (booking_id, starts_at, user_id, origin, endpoint)
);

alter table booking_jobs.reminder_deliveries enable row level security;
revoke all on booking_jobs.reminder_deliveries from public, anon, authenticated;
create index booking_reminder_delivery_start_idx on booking_jobs.reminder_deliveries (starts_at);
create index booking_reminder_active_start_idx on public.bookings (start_time) where status = 'confirmed';

create function booking_jobs.claim_reminders(p_token text, p_origin text, p_vapid_key text, p_claim uuid)
returns table (id uuid, booking_id uuid, starts_at timestamptz, court_name text, endpoint text, p256dh text, auth text, locale text)
language plpgsql security definer set search_path = '' as $$
begin
  if length(p_token) is distinct from 43 or not exists (
    select 1 from private.web_push_backend_keys where token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then raise insufficient_privilege; end if;

  delete from booking_jobs.reminder_deliveries d where d.starts_at < statement_timestamp() - interval '1 day';

  return query
  with due as materialized (
    select b.id as booking_id, b.start_time, c.name as court_name,
      s.user_id, s.origin, s.endpoint, s.p256dh, s.auth, s.locale
    from public.bookings b
    join public.courts c on c.id = b.court_id
    join public.web_push_subscriptions s on s.origin = p_origin and s.vapid_key = p_vapid_key
      and s.booking_reminder_minutes in (30, 60)
    join public.profiles p on p.id = s.user_id and p.member_active and p.role in ('member', 'admin')
    left join booking_jobs.reminder_deliveries d
      on (d.booking_id, d.starts_at, d.user_id, d.origin, d.endpoint) =
        (b.id, b.start_time, s.user_id, s.origin, s.endpoint)
    where b.status = 'confirmed'
      and b.start_time > statement_timestamp() and b.start_time <= statement_timestamp() + interval '1 hour'
      and b.start_time <= statement_timestamp() + make_interval(mins => s.booking_reminder_minutes)
      and private.booking_includes_member(b.user_id, b.participants, s.user_id)
      and (d.id is null or (not d.completed and d.retry_after <= statement_timestamp()))
    order by b.start_time, b.id, s.endpoint
    limit 40
  ), claimed as (
    insert into booking_jobs.reminder_deliveries as d
      (booking_id, starts_at, user_id, origin, endpoint, claim, retry_after)
    select b.booking_id, b.start_time, b.user_id, b.origin, b.endpoint, p_claim,
      statement_timestamp() + interval '2 minutes'
    from due b
    on conflict on constraint booking_reminder_delivery_unique
    do update set claim = excluded.claim, retry_after = excluded.retry_after
    where not d.completed and d.retry_after <= statement_timestamp()
    returning d.id, d.booking_id, d.starts_at, d.user_id, d.origin, d.endpoint
  )
  select d.id, d.booking_id, d.starts_at, b.court_name, b.endpoint, b.p256dh, b.auth, b.locale
  from claimed d join due b
    on (d.booking_id, d.starts_at, d.user_id, d.origin, d.endpoint) =
       (b.booking_id, b.start_time, b.user_id, b.origin, b.endpoint);
end;
$$;

create function booking_jobs.complete_reminders(p_token text, p_claim uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if length(p_token) is distinct from 43 or not exists (
    select 1 from private.web_push_backend_keys where token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then raise insufficient_privilege; end if;

  update booking_jobs.reminder_deliveries set completed = true
  where claim = p_claim and id = any(p_ids);
end;
$$;

create function public.claim_booking_push_reminders(p_token text, p_origin text, p_vapid_key text, p_claim uuid)
returns table (id uuid, booking_id uuid, starts_at timestamptz, court_name text, endpoint text, p256dh text, auth text, locale text)
language sql security invoker set search_path = '' as $$
  select * from booking_jobs.claim_reminders(p_token, p_origin, p_vapid_key, p_claim);
$$;

create function public.complete_booking_push_reminders(p_token text, p_claim uuid, p_ids uuid[])
returns void language sql security invoker set search_path = '' as $$
  select booking_jobs.complete_reminders(p_token, p_claim, p_ids);
$$;

revoke all on function booking_jobs.claim_reminders(text,text,text,uuid), booking_jobs.complete_reminders(text,uuid,uuid[]),
  public.claim_booking_push_reminders(text,text,text,uuid), public.complete_booking_push_reminders(text,uuid,uuid[])
  from public, anon, authenticated;
grant execute on function booking_jobs.claim_reminders(text,text,text,uuid), booking_jobs.complete_reminders(text,uuid,uuid[]),
  public.claim_booking_push_reminders(text,text,text,uuid), public.complete_booking_push_reminders(text,uuid,uuid[])
  to anon;
