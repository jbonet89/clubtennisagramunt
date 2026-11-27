-- Keep the member record until the Storage API has removed its files.
create table private.member_erasures (
  member_id uuid primary key references public.club_members(id) on delete cascade
);
alter table private.member_erasures enable row level security;
revoke all on private.member_erasures from public,anon,authenticated;

create function private.member_owns_file(p_member uuid, p_profile uuid, p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select case p_bucket
    when 'club-documents' then
      (split_part(p_path,'/',1)='members' and split_part(p_path,'/',2)=p_member::text)
      or (split_part(p_path,'/',1)='mandats' and split_part(split_part(p_path,'/',2),'_',1)=p_member::text)
      or exists(select 1 from public.club_member_documents d where d.member_id=p_member and d.storage_path=p_path)
    when 'membership-documents' then
      split_part(p_path,'/',1)=p_profile::text
      or exists(select 1 from public.membership_applications a where a.user_id=p_profile and p_path in (a.document_path,a.receipt_path))
    else false
  end;
$$;

create function private.member_file_deletable(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select private.admin_section_enabled('socis') and exists(
    select 1 from private.member_erasures e join public.club_members m on m.id=e.member_id
    where private.member_owns_file(m.id,m.profile_id,p_bucket,p_path)
      and not exists(select 1 from public.profiles p where p.id=m.profile_id and p.role='admin')
  );
$$;

-- The row lock serializes uploads with the start of a deletion.
create function private.member_file_uploadable(p_bucket text, p_path text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_id text; v_member public.club_members;
begin
  if p_bucket='membership-documents' then
    v_id:=split_part(p_path,'/',1);
    if v_id is distinct from auth.uid()::text then return false; end if;
    select * into v_member from public.club_members where profile_id=auth.uid() for share;
  elsif p_bucket='club-documents' and split_part(p_path,'/',1) in ('members','mandats') then
    if not (private.admin_section_enabled('socis') or private.admin_section_enabled('documents')) then return false; end if;
    v_id:=split_part(split_part(p_path,'/',2),'_',1);
    if v_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
    select * into v_member from public.club_members where id=v_id::uuid for share;
  else
    return true;
  end if;
  return found and not exists(select 1 from private.member_erasures where member_id=v_member.id);
end;
$$;

create policy member_erasure_files_delete on storage.objects for delete to authenticated
  using(bucket_id in ('club-documents','membership-documents') and private.member_file_deletable(bucket_id,name));
create policy member_erasure_files_insert on storage.objects as restrictive for insert to authenticated
  with check(private.member_file_uploadable(bucket_id,name));

create function private.admin_delete_club_member(p_id uuid, p_finish boolean)
returns table(bucket text, path text) language plpgsql security definer set search_path='' as $$
declare v_member public.club_members; v_role text;
begin
  if not private.admin_section_enabled('socis') then raise insufficient_privilege; end if;

  select * into v_member from public.club_members where id=p_id for update;
  if not found then return; end if;
  if v_member.profile_id is not null then
    select role into v_role from public.profiles where id=v_member.profile_id for update;
    if v_role='admin' then raise insufficient_privilege using message='ADMIN_ACCOUNT_PROTECTED'; end if;
  end if;

  if p_finish is not true then
    insert into private.member_erasures(member_id) values(p_id) on conflict do nothing;
    return query select o.bucket_id,o.name from storage.objects o
      where o.bucket_id in ('club-documents','membership-documents')
        and private.member_owns_file(p_id,v_member.profile_id,o.bucket_id,o.name)
      order by o.bucket_id,o.name limit 100;
    return;
  end if;

  if not exists(select 1 from private.member_erasures where member_id=p_id) or exists(
    select 1 from storage.objects o where o.bucket_id in ('club-documents','membership-documents')
      and private.member_owns_file(p_id,v_member.profile_id,o.bucket_id,o.name)
  ) then
    raise exception using errcode='P0001', message='MEMBER_DELETE_FILES_PENDING';
  end if;

  if v_member.profile_id is not null then
    delete from public.member_results r where r.user_id=v_member.profile_id
      or exists(select 1 from public.bookings b where b.id=r.booking_id and b.user_id=v_member.profile_id);

    update public.matches m set
      player1_id=nullif(m.player1_id,v_member.profile_id),
      player2_id=nullif(m.player2_id,v_member.profile_id),
      player3_id=nullif(m.player3_id,v_member.profile_id),
      player4_id=nullif(m.player4_id,v_member.profile_id)
    where v_member.profile_id in (m.player1_id,m.player2_id,m.player3_id,m.player4_id);

    -- Other members keep their bookings, with the deleted participant removed.
    update public.bookings b set (participants,players)=(
      select coalesce(jsonb_agg(item order by position),'[]'::jsonb),
        coalesce(string_agg(item->>'name',' · ' order by position),'Participant eliminat')
      from jsonb_array_elements(b.participants) with ordinality as people(item,position)
      where item->>'member_id' is distinct from v_member.profile_id::text
    )
    where b.user_id is distinct from v_member.profile_id
      and b.participants @> jsonb_build_array(jsonb_build_object('member_id',v_member.profile_id::text));
  end if;

  if trim(v_member.email)<>'' then
    update public.bookings set guest_name=null,guest_email=null,guest_phone=null
      where lower(trim(guest_email))=lower(trim(v_member.email));
  end if;

  delete from public.club_dues where member_id=p_id;
  delete from public.club_members where id=p_id;
  if v_member.profile_id is not null then
    delete from auth.users where id=v_member.profile_id;
  end if;
end;
$$;

create function public.admin_delete_club_member(p_id uuid, p_finish boolean)
returns table(bucket text, path text) language sql security invoker set search_path='' as $$
  select * from private.admin_delete_club_member(p_id,p_finish);
$$;

revoke all on function private.member_owns_file(uuid,uuid,text,text),
  private.member_file_deletable(text,text), private.member_file_uploadable(text,text),
  private.admin_delete_club_member(uuid,boolean), public.admin_delete_club_member(uuid,boolean)
  from public,anon,authenticated;
grant execute on function private.member_file_deletable(text,text), private.member_file_uploadable(text,text),
  private.admin_delete_club_member(uuid,boolean), public.admin_delete_club_member(uuid,boolean) to authenticated;
