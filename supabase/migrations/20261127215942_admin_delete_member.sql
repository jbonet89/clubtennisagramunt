-- Keep the member record until the Storage API has removed its files.
create table private.member_erasures (
  member_id uuid primary key references public.club_members(id) on delete cascade
);
alter table private.member_erasures enable row level security;
revoke all on private.member_erasures from public,anon,authenticated;

-- Retained evidence is outside the operational census and its API roles.
create table private.member_retention (
  member_id uuid primary key,
  basis text not null check(basis in ('legal_obligation','liability')),
  retain_until date not null,
  recorded_at timestamptz not null default now(),
  document_ids text[] not null,
  due_ids uuid[] not null,
  documents jsonb not null,
  dues jsonb not null
);
alter table private.member_retention enable row level security;
revoke all on private.member_retention from public,anon,authenticated;

create function private.member_file_retained(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.member_retention r
    where r.documents @> jsonb_build_array(jsonb_build_object('bucket',p_bucket,'path',p_path)));
$$;

create policy member_retention_files on storage.objects as restrictive for all to authenticated
  using(not private.member_file_retained(bucket_id,name))
  with check(not private.member_file_retained(bucket_id,name));

create function private.prepare_member_retention(
  p_id uuid, p_basis text, p_until date, p_document_ids text[], p_due_ids uuid[]
) returns void language plpgsql security definer set search_path='' as $$
declare
  v_member public.club_members;
  v_existing private.member_retention;
  v_role text;
  v_documents jsonb;
  v_dues jsonb;
begin
  if not private.admin_section_enabled('socis') then raise insufficient_privilege; end if;
  select * into v_member from public.club_members where id=p_id for update;
  if not found then return; end if;
  select role into v_role from public.profiles where id=v_member.profile_id for update;
  if v_role='admin' then raise insufficient_privilege using message='ADMIN_ACCOUNT_PROTECTED'; end if;

  select * into v_existing from private.member_retention where member_id=p_id;
  if found then
    if v_existing.basis is distinct from p_basis or v_existing.retain_until is distinct from p_until
      or v_existing.document_ids is distinct from p_document_ids or v_existing.due_ids is distinct from p_due_ids then
      raise exception using errcode='P0001',message='MEMBER_RETENTION_ALREADY_SET';
    end if;
    return;
  end if;
  if exists(select 1 from private.member_erasures where member_id=p_id) then
    raise exception using errcode='P0001',message='MEMBER_RETENTION_ALREADY_SET';
  end if;
  if p_basis is null or p_basis not in ('legal_obligation','liability')
    or p_until is null or not isfinite(p_until) or p_until < (now() at time zone 'Europe/Madrid')::date
    or p_document_ids is null or p_due_ids is null
    or cardinality(p_document_ids)+cardinality(p_due_ids) not between 1 and 250 then
    raise invalid_parameter_value using message='MEMBER_RETENTION_INVALID';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bucket',files.bucket,'path',files.path) order by files.id),'[]'::jsonb)
  into v_documents
  from (
    select d.id::text as id,'club-documents'::text as bucket,d.storage_path as path
      from public.club_member_documents d where d.member_id=p_id
    union all
    select v.id,'membership-documents',v.path from public.membership_applications a
      cross join lateral (values ('application-document',a.document_path),('application-receipt',a.receipt_path)) v(id,path)
      where a.user_id=v_member.profile_id
  ) files
  join storage.objects o on o.bucket_id=files.bucket and o.name=files.path
  where files.id=any(p_document_ids);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'amount',q.amount,'due_date',q.due_date,'status',q.status,'season',q.season
  ) order by q.id),'[]'::jsonb)
  into v_dues from public.club_dues q where q.member_id=p_id and q.id=any(p_due_ids);

  if jsonb_array_length(v_documents)<>cardinality(p_document_ids)
    or jsonb_array_length(v_dues)<>cardinality(p_due_ids) then
    raise invalid_parameter_value using message='MEMBER_RETENTION_INVALID';
  end if;

  insert into private.member_retention(member_id,basis,retain_until,document_ids,due_ids,documents,dues)
  values(p_id,p_basis,p_until,p_document_ids,p_due_ids,v_documents,v_dues);
  insert into private.member_erasures(member_id) values(p_id);
end;
$$;

create function public.prepare_member_retention(
  p_id uuid, p_basis text, p_until date, p_document_ids text[], p_due_ids uuid[]
) returns void language sql security invoker set search_path='' as $$
  select private.prepare_member_retention(p_id,p_basis,p_until,p_document_ids,p_due_ids);
$$;

revoke all on function private.member_file_retained(text,text),
  private.prepare_member_retention(uuid,text,date,text[],uuid[]),
  public.prepare_member_retention(uuid,text,date,text[],uuid[]) from public,anon,authenticated;
grant execute on function private.member_file_retained(text,text),
  private.prepare_member_retention(uuid,text,date,text[],uuid[]),
  public.prepare_member_retention(uuid,text,date,text[],uuid[]) to authenticated;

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
        and not private.member_file_retained(o.bucket_id,o.name)
      order by o.bucket_id,o.name limit 100;
    return;
  end if;

  if not exists(select 1 from private.member_erasures where member_id=p_id) or exists(
    select 1 from storage.objects o where o.bucket_id in ('club-documents','membership-documents')
      and private.member_owns_file(p_id,v_member.profile_id,o.bucket_id,o.name)
      and not private.member_file_retained(o.bucket_id,o.name)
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
