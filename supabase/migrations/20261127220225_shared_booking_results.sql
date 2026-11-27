create function private.booking_includes_member(p_owner uuid, p_participants jsonb, p_member uuid)
returns boolean language sql immutable security invoker set search_path='' as $$
  select p_owner = p_member or p_participants @> jsonb_build_array(
    jsonb_build_object('kind', 'member', 'member_id', p_member)
  );
$$;

revoke all on function private.booking_includes_member(uuid,jsonb,uuid) from public,anon;
grant execute on function private.booking_includes_member(uuid,jsonb,uuid) to authenticated;

create policy bookings_read_participants on public.bookings for select to authenticated
using (
  (select private.is_member())
  and private.booking_includes_member(user_id, participants, (select auth.uid()))
);

-- Explicitly filter the member view even for administrators, whose separate read policy is broader.
create function public.my_member_bookings()
returns setof public.bookings language sql stable security invoker set search_path='' as $$
  select b.* from public.bookings b
  where b.user_id = (select auth.uid())
     or ((select private.is_member())
         and private.booking_includes_member(b.user_id, b.participants, (select auth.uid())));
$$;

alter table public.member_results
  add column confirmed_at timestamptz,
  add column partner_index integer check (partner_index between 0 and 3);

-- Existing scores already used the booking creator's side first. Guest-only and
-- legacy free-text bookings have no other registered player who can confirm.
update public.member_results r set confirmed_at = r.updated_at
from public.bookings b
where b.id = r.booking_id and not exists (
  select 1 from jsonb_array_elements(b.participants) p
  where p->>'kind' = 'member' and p->>'member_id' <> b.user_id::text
);

drop policy results_read on public.member_results;
drop policy results_insert on public.member_results;
drop policy results_update on public.member_results;
revoke insert, update on public.member_results from authenticated;

create policy results_read on public.member_results for select to authenticated
using (
  (select private.is_member()) and exists (
    select 1 from public.bookings b
    where b.id = booking_id
      and private.booking_includes_member(b.user_id, b.participants, (select auth.uid()))
  )
);

-- Member deletion removes participants from the array without changing the teams.
-- Index zero records that the creator's partner was removed from the booking.
create function private.keep_booking_result_partner()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  update public.member_results r
  set partner_index = coalesce((
    select (p.position - 1)::integer
    from jsonb_array_elements(new.participants) with ordinality as p(person, position)
    where p.person = old.participants -> r.partner_index
  ), 0), updated_at = clock_timestamp()
  where r.booking_id = new.id and r.partner_index > 0;
  return new;
end;
$$;
revoke all on function private.keep_booking_result_partner() from public,anon,authenticated;
create trigger keep_booking_result_partner after update of participants on public.bookings
for each row when (old.match_format = 'doubles'
                   and jsonb_array_length(new.participants) < jsonb_array_length(old.participants))
execute function private.keep_booking_result_partner();

create function private.record_member_result(
  p_booking_id uuid, p_sets jsonb, p_partner_index integer, p_expected_updated_at timestamptz
)
returns setof public.member_results language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := auth.uid();
  v_booking public.bookings;
  v_result public.member_results;
  v_has_result boolean;
  v_shared boolean;
begin
  if not private.is_member() then raise insufficient_privilege; end if;

  -- Serialize proposals, corrections and approvals for the same booking.
  select * into v_booking from public.bookings b
  where b.id = p_booking_id and b.status = 'confirmed' and b.end_time <= now()
    and private.booking_includes_member(b.user_id, b.participants, v_user)
  for update;
  if not found then raise insufficient_privilege; end if;

  select * into v_result from public.member_results where booking_id = p_booking_id;
  v_has_result := found;
  if v_result.updated_at is distinct from p_expected_updated_at then
    raise exception using errcode = 'PT409', message = 'RESULT_CHANGED';
  end if;

  select exists (
    select 1 from jsonb_array_elements(v_booking.participants) p
    where p->>'kind' = 'member' and p->>'member_id' <> v_booking.user_id::text
  ) into v_shared;

  if p_sets is null then
    if not v_has_result or not v_shared or v_result.user_id = v_user
       or v_result.confirmed_at is not null
       or (v_booking.match_format = 'doubles' and v_result.partner_index is null) then
      raise insufficient_privilege;
    end if;
    return query update public.member_results
      set confirmed_at = clock_timestamp(), updated_at = clock_timestamp()
      where booking_id = p_booking_id returning *;
    return;
  end if;

  if (v_has_result and (v_result.user_id <> v_user or (v_shared and v_result.confirmed_at is not null))) then
    raise insufficient_privilege;
  end if;
  if not private.valid_member_sets(p_sets)
     or ((v_booking.match_format is not distinct from 'doubles') <> (p_partner_index is not null))
     or p_partner_index not between 0 and 3
     or p_partner_index >= jsonb_array_length(v_booking.participants)
     or (p_partner_index = 0 and jsonb_array_length(v_booking.participants) = 4) then
    raise invalid_parameter_value;
  end if;

  return query insert into public.member_results (booking_id, user_id, sets, partner_index, confirmed_at, updated_at)
    values (p_booking_id, v_user, p_sets, p_partner_index, case when not v_shared then clock_timestamp() end, clock_timestamp())
    on conflict (booking_id) do update
    set sets = excluded.sets, partner_index = excluded.partner_index,
        confirmed_at = excluded.confirmed_at, updated_at = excluded.updated_at
    returning *;
end;
$$;

create function public.record_member_result(
  p_booking_id uuid, p_sets jsonb, p_partner_index integer, p_expected_updated_at timestamptz
)
returns setof public.member_results language sql security invoker set search_path='' as $$
  select * from private.record_member_result(p_booking_id, p_sets, p_partner_index, p_expected_updated_at);
$$;

revoke all on function public.my_member_bookings(),
  private.record_member_result(uuid,jsonb,integer,timestamptz),
  public.record_member_result(uuid,jsonb,integer,timestamptz) from public,anon;
grant execute on function public.my_member_bookings(),
  private.record_member_result(uuid,jsonb,integer,timestamptz),
  public.record_member_result(uuid,jsonb,integer,timestamptz) to authenticated;
