alter table public.club_dues
  add column booking_category text check (booking_category in ('kids','junior','adult','retired','supporter','friend')),
  add column guardian_consent boolean not null default false;

create function private.snapshot_booking_category() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_category text;
begin
  if new.season is null or new.season !~ '^[0-9]{4}$' then
    new.booking_category := null;
    new.guardian_consent := false;
    return new;
  end if;
  select category into v_category from public.club_members
    where id = new.member_id and season = new.season;
  if v_category is not null then
    new.booking_category := v_category;
  elsif tg_op = 'INSERT' or new.season is distinct from old.season or new.member_id is distinct from old.member_id then
    new.booking_category := null;
  else
    new.booking_category := old.booking_category;
  end if;
  if new.booking_category is distinct from 'junior' then new.guardian_consent := false; end if;
  return new;
end;
$$;
create trigger snapshot_booking_category before insert or update on public.club_dues
  for each row execute function private.snapshot_booking_category();
revoke all on function private.snapshot_booking_category() from public, anon, authenticated;

update public.club_dues d set guardian_consent = exists (
  select 1 from public.membership_applications a
  join public.club_members m on m.profile_id = a.user_id
  where m.id = d.member_id and a.season = d.season and a.category = 'junior' and a.status = 'approved'
)
where d.season ~ '^[0-9]{4}$';

create function private.record_booking_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and new.category = 'junior' then
    update public.club_dues d set guardian_consent = true
    from public.club_members m
    where m.profile_id = new.user_id and d.member_id = m.id and d.season = new.season;
  end if;
  return new;
end;
$$;
create trigger record_booking_consent after update of status on public.membership_applications
  for each row when (old.status is distinct from new.status) execute function private.record_booking_consent();
revoke all on function private.record_booking_consent() from public, anon, authenticated;

create table private.booking_legacy_access (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  valid_through date not null
);
alter table private.booking_legacy_access enable row level security;

insert into private.booking_legacy_access(profile_id, valid_through)
select p.id, date '2026-12-31'
from public.profiles p
left join public.club_members m on m.profile_id = p.id
where p.member_active and p.role in ('member','admin')
  and (m.category is null or m.season is distinct from '2026');

create table private.supporter_bookings (
  member_id uuid not null references public.club_members(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  season text not null check (season ~ '^[0-9]{4}$'),
  match_number integer not null check (match_number between 1 and 4),
  primary key (member_id, season, match_number),
  unique (booking_id, member_id)
);
alter table private.supporter_bookings enable row level security;

create function private.booking_permission(p_profile uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_member public.club_members;
  v_due public.club_dues;
  v_reason text;
  v_category text;
  v_remaining integer;
  v_year text := extract(year from p_day)::integer::text;
begin
  if not exists (select 1 from public.profiles where id = p_profile and member_active and role in ('member','admin')) then
    return jsonb_build_object('reason','bookingMembership','season',v_year);
  end if;
  select * into v_member from public.club_members where profile_id = p_profile and status = 'active';
  select * into v_due from public.club_dues where member_id = v_member.id and season = v_year;
  v_category := v_due.booking_category;
  if v_category is null and v_member.season = v_year then v_category := v_member.category; end if;
  if v_category is null and exists (
    select 1 from private.booking_legacy_access where profile_id = p_profile and p_day <= valid_through
  ) then
    return jsonb_build_object('category','legacy','season',v_year);
  end if;
  if v_category = 'friend' then
    v_reason := 'bookingFriend';
  elsif v_category is null or (v_due.status is distinct from 'paid' and not exists (
    select 1 from public.membership_applications
    where user_id = p_profile and season = v_year and category = v_category and status = 'approved' and fee_cents = 0
      and v_due.status is null
  )) then
    v_reason := 'bookingMembership';
  elsif v_category = 'junior' and not coalesce(v_due.guardian_consent,false) and not exists (
    select 1 from public.membership_applications
    where user_id = p_profile and season = v_year and category = 'junior' and status = 'approved' and fee_cents = 0
      and v_due.status is null
  ) then
    v_reason := 'bookingConsent';
  elsif v_category = 'supporter' then
    select 4 - count(*) into v_remaining from private.supporter_bookings
      where member_id = v_member.id and season = v_year;
    if v_remaining = 0 then v_reason := 'bookingQuota'; end if;
  end if;
  return jsonb_build_object('category',v_category,'season',v_year,'reason',v_reason,'remaining',v_remaining);
end;
$$;
revoke all on function private.booking_permission(uuid,date) from public, anon, authenticated;

create function private.my_booking_permission(p_day date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.booking_permission(auth.uid(), p_day);
$$;
revoke all on function private.my_booking_permission(date) from public, anon;
grant execute on function private.my_booking_permission(date) to authenticated;

create function public.my_booking_permission(p_day date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.my_booking_permission(p_day);
$$;
revoke all on function public.my_booking_permission(date) from public, anon;
grant execute on function public.my_booking_permission(date) to authenticated;

create function private.release_supporter_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' and old.start_time > now() then
    delete from private.supporter_bookings where booking_id = old.id;
  end if;
  return new;
end;
$$;
revoke all on function private.release_supporter_booking() from public, anon, authenticated;
create trigger release_supporter_booking after update of status on public.bookings
  for each row execute function private.release_supporter_booking();

alter table public.bookings add column companion_id uuid references public.profiles(id) on delete set null;
create index bookings_companion_idx on public.bookings(companion_id) where companion_id is not null;

create function private.create_entitled_booking(
  p_court_id uuid, p_start_time timestamptz, p_duration integer, p_match_format text,
  p_participants jsonb, p_companion uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_day date := (p_start_time at time zone 'Europe/Madrid')::date;
  v_year text := extract(year from v_day)::integer::text;
  v_id uuid;
  v_item jsonb;
  v_member uuid;
  v_category text;
  v_permission jsonb;
  v_reason text;
  v_name text;
  v_seen uuid[] := array[v_owner];
  v_names text[];
  v_people jsonb;
  v_supporters uuid[] := '{}';
  v_consumed boolean;
  v_kids boolean := false;
  v_adult boolean := false;
begin
  if v_owner is null then raise insufficient_privilege using message = 'AUTH_REQUIRED'; end if;
  if v_day is null or p_match_format is null or p_match_format not in ('singles','doubles')
    or jsonb_typeof(p_participants) is distinct from 'array' then raise invalid_parameter_value; end if;
  if jsonb_array_length(p_participants) <> (case when p_match_format = 'singles' then 1 else 3 end) then
    raise invalid_parameter_value;
  end if;

  select full_name into v_name from public.profiles where id = v_owner and member_active for share;
  if not found then raise insufficient_privilege using message = 'MEMBER_REQUIRED'; end if;
  v_names := array[v_name];
  v_people := jsonb_build_array(jsonb_build_object('kind','member','member_id',v_owner,'name',v_name));
  for v_item in select value from jsonb_array_elements(p_participants) loop
    if v_item->>'kind' = 'member' then
      v_member := (v_item->>'member_id')::uuid;
      if v_member is null or v_member = any(v_seen) then raise invalid_parameter_value; end if;
      select full_name into v_name from public.profiles where id = v_member and member_active for share;
      if not found then raise insufficient_privilege using message = 'BOOKING_PARTICIPANT'; end if;
      v_seen := array_append(v_seen,v_member);
      v_people := v_people || jsonb_build_array(jsonb_build_object('kind','member','member_id',v_member,'name',v_name));
    elsif v_item->>'kind' = 'guest' then
      v_name := trim(v_item->>'name');
      if v_name is null or char_length(v_name) not between 2 and 100 or v_name ~ '[[:cntrl:]]'
        or exists (select 1 from unnest(v_names) n where lower(n) = lower(v_name)) then raise invalid_parameter_value; end if;
      if exists (select 1 from public.profiles p where p.member_active
        and lower(regexp_replace(trim(p.full_name),'\s+',' ','g')) = lower(regexp_replace(v_name,'\s+',' ','g'))) then
        raise invalid_parameter_value using message = 'BOOKING_IDENTIFY_MEMBER';
      end if;
      v_people := v_people || jsonb_build_array(jsonb_build_object('kind','guest','name',v_name));
    else raise invalid_parameter_value;
    end if;
    v_names := array_append(v_names,v_name);
  end loop;

  perform d.id from public.club_dues d
    join public.club_members m on m.id = d.member_id
    where m.profile_id = any(array_append(v_seen,p_companion))
      and d.season = v_year
    order by d.id for share of d;

  foreach v_member in array v_seen loop
    v_permission := private.booking_permission(v_member, v_day);
    v_category := v_permission->>'category';
    v_reason := v_permission->>'reason';
    if v_reason is not null then
      if v_member <> v_owner then
        raise insufficient_privilege using message = 'BOOKING_PARTICIPANT';
      end if;
      raise insufficient_privilege using message = v_reason;
    end if;
    v_kids := v_kids or v_category = 'kids';
    v_adult := v_adult or v_category in ('adult','retired');
    if v_category = 'supporter' then
      v_supporters := array_append(v_supporters,v_member);
    end if;
  end loop;

  if p_companion is not null then
    if not v_kids or p_companion = any(v_seen) then raise invalid_parameter_value; end if;
    v_permission := private.booking_permission(p_companion, v_day);
    if v_permission->>'reason' is not null or coalesce(v_permission->>'category','') not in ('adult','retired') then
      raise insufficient_privilege using message = 'BOOKING_ADULT';
    end if;
    v_adult := true;
  end if;
  if v_kids and not v_adult then
    raise insufficient_privilege using message = 'BOOKING_ADULT';
  end if;

  v_id := private.make_booking(p_court_id,p_start_time,p_duration,v_names[1]);
  update public.bookings set players = array_to_string(v_names,' · '), match_format = p_match_format,
    participants = v_people, companion_id = p_companion where id = v_id;
  for v_member in select id from public.club_members where profile_id = any(v_supporters) order by id loop
    v_consumed := false;
    for v_number in 1..4 loop
      insert into private.supporter_bookings(member_id, booking_id, season, match_number)
        values (v_member, v_id, v_year, v_number)
        on conflict (member_id, season, match_number) do nothing;
      if found then
        v_consumed := true;
        exit;
      end if;
    end loop;
    if not v_consumed then
      raise exception using errcode = 'P0001', message = 'BOOKING_QUOTA_CONFLICT';
    end if;
  end loop;
  return v_id;
end;
$$;
revoke all on function private.create_entitled_booking(uuid,timestamptz,integer,text,jsonb,uuid) from public, anon;
grant execute on function private.create_entitled_booking(uuid,timestamptz,integer,text,jsonb,uuid) to authenticated;

create or replace function public.create_participant_booking(
  p_court_id uuid,p_start_time timestamptz,p_duration integer,p_match_format text,p_participants jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select private.create_entitled_booking(p_court_id,p_start_time,p_duration,p_match_format,p_participants,null);
$$;

create function public.create_participant_booking(
  p_court_id uuid,p_start_time timestamptz,p_duration integer,p_match_format text,p_participants jsonb,p_companion uuid
) returns uuid language sql security invoker set search_path = '' as $$
  select private.create_entitled_booking(p_court_id,p_start_time,p_duration,p_match_format,p_participants,p_companion);
$$;
revoke all on function public.create_participant_booking(uuid,timestamptz,integer,text,jsonb,uuid) from public, anon;
grant execute on function public.create_participant_booking(uuid,timestamptz,integer,text,jsonb,uuid) to authenticated;

revoke execute on function public.create_member_booking(uuid,timestamptz,integer,text) from authenticated;
revoke execute on function private.make_booking(uuid,timestamptz,integer,text) from authenticated;
