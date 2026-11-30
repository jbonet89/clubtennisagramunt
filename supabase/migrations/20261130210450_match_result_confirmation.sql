alter table public.member_results
  add column confirmation_due_at timestamptz,
  add column reviewer_id uuid references public.profiles(id) on delete set null;

-- Use the last saved proposal for existing scores. Legacy doubles without
-- team assignments still need a player to complete the result.
update public.member_results r
set confirmation_due_at = r.updated_at + interval '24 hours'
from public.bookings b
where r.booking_id = b.id and r.confirmed_at is null and b.status = 'confirmed'
  and (b.match_format is distinct from 'doubles' or r.partner_index is not null);

create index member_results_pending_deadline_idx
  on public.member_results (confirmation_due_at)
  where confirmed_at is null and confirmation_due_at is not null;

create function private.confirm_expired_member_results()
returns void language sql set search_path = '' as $$
  update public.member_results
  set confirmed_at = confirmation_due_at, updated_at = clock_timestamp()
  where confirmed_at is null and confirmation_due_at <= statement_timestamp();
$$;

revoke all on function private.confirm_expired_member_results() from public, anon, authenticated;

select private.confirm_expired_member_results();

create or replace function private.record_member_result(
  p_booking_id uuid, p_sets jsonb, p_partner_index integer, p_expected_updated_at timestamptz
)
returns setof public.member_results language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := auth.uid();
  v_booking public.bookings;
  v_result public.member_results;
  v_has_result boolean;
  v_shared boolean;
  v_now timestamptz;
  v_reviewer uuid;
begin
  if not private.is_member() then raise insufficient_privilege; end if;

  -- Serialize proposals per booking, then lock the result against expiry.
  select * into v_booking from public.bookings b
  where b.id = p_booking_id and b.status = 'confirmed' and b.end_time <= now()
    and private.booking_includes_member(b.user_id, b.participants, v_user)
  for update;
  if not found then raise insufficient_privilege; end if;

  select * into v_result from public.member_results where booking_id = p_booking_id for update;
  v_has_result := found;
  v_now := clock_timestamp();
  if v_result.updated_at is distinct from p_expected_updated_at
     or (v_result.confirmed_at is null and v_result.confirmation_due_at <= v_now) then
    raise exception using errcode = 'PT409', message = 'RESULT_CHANGED';
  end if;

  select exists (
    select 1 from jsonb_array_elements(v_booking.participants) p
    where p->>'kind' = 'member' and p->>'member_id' <> v_booking.user_id::text
  ) into v_shared;

  if v_result.reviewer_id is not null
     and private.booking_includes_member(v_booking.user_id, v_booking.participants, v_result.reviewer_id) then
    v_reviewer := v_result.reviewer_id;
  end if;

  if p_sets is null then
    if not v_has_result or not v_shared or v_result.user_id = v_user
       or (v_reviewer is not null and v_reviewer <> v_user)
       or v_result.confirmed_at is not null or v_result.confirmation_due_at is null then
      raise insufficient_privilege;
    end if;
    return query update public.member_results
      set confirmed_at = v_now, updated_at = v_now
      where booking_id = p_booking_id returning *;
    return;
  end if;

  if v_has_result and (
    (v_shared and v_result.confirmed_at is not null)
    or (v_result.user_id <> v_user and (not v_shared or (v_reviewer is not null and v_reviewer <> v_user)))
  ) then
    raise insufficient_privilege;
  end if;

  if not private.valid_member_sets(p_sets)
     or ((v_booking.match_format is not distinct from 'doubles') <> (p_partner_index is not null))
     or p_partner_index not between 0 and 3
     or p_partner_index >= jsonb_array_length(v_booking.participants)
     or (p_partner_index = 0 and jsonb_array_length(v_booking.participants) = 4) then
    raise invalid_parameter_value;
  end if;

  if v_has_result and v_result.sets = p_sets and v_result.partner_index is not distinct from p_partner_index then
    return next v_result;
    return;
  end if;

  if v_has_result and v_result.user_id <> v_user
     and private.booking_includes_member(v_booking.user_id, v_booking.participants, v_result.user_id) then
    v_reviewer := v_result.user_id;
  end if;

  return query insert into public.member_results (
      booking_id, user_id, sets, partner_index, confirmed_at, updated_at, confirmation_due_at, reviewer_id
    ) values (
      p_booking_id, v_user, p_sets, p_partner_index, case when not v_shared then v_now end, v_now,
      case when v_shared then v_now + interval '24 hours' end, case when v_shared then v_reviewer end
    )
    on conflict (booking_id) do update
    set user_id = excluded.user_id, sets = excluded.sets, partner_index = excluded.partner_index,
        confirmed_at = excluded.confirmed_at, updated_at = excluded.updated_at,
        confirmation_due_at = excluded.confirmation_due_at, reviewer_id = excluded.reviewer_id
    returning *;
end;
$$;

create function private.member_result_push_devices(
  p_token text, p_booking_id uuid, p_version timestamptz, p_origin text, p_vapid_key text
)
returns table (endpoint text, p256dh text, auth text, locale text)
language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth, s.locale
  from public.member_results r
  join public.bookings b on b.id = r.booking_id
  join public.web_push_subscriptions s on s.origin = p_origin and s.vapid_key = p_vapid_key
  join public.profiles p on p.id = s.user_id and p.member_active and p.role in ('member', 'admin')
  where length(p_token) = 43 and exists (
    select 1 from private.web_push_backend_keys
    where token_hash = sha256(convert_to(p_token, 'UTF8'))
  )
  and r.booking_id = p_booking_id and r.updated_at = p_version
  and r.user_id = (select auth.uid()) and s.user_id <> r.user_id
  and private.booking_includes_member(b.user_id, b.participants, s.user_id)
  and (r.reviewer_id is null or s.user_id = r.reviewer_id)
  and r.confirmed_at is null and r.confirmation_due_at > statement_timestamp();
$$;

create function public.member_result_push_devices(
  p_token text, p_booking_id uuid, p_version timestamptz, p_origin text, p_vapid_key text
)
returns table (endpoint text, p256dh text, auth text, locale text)
language sql stable security invoker set search_path = '' as $$
  select * from private.member_result_push_devices(p_token, p_booking_id, p_version, p_origin, p_vapid_key);
$$;

revoke all on function private.member_result_push_devices(text, uuid, timestamptz, text, text),
  public.member_result_push_devices(text, uuid, timestamptz, text, text) from public, anon;
grant execute on function private.member_result_push_devices(text, uuid, timestamptz, text, text),
  public.member_result_push_devices(text, uuid, timestamptz, text, text) to authenticated;

create extension if not exists pg_cron;
select cron.schedule('confirm-expired-member-results', '* * * * *', 'select private.confirm_expired_member_results()');
