alter table public.membership_settings
  add column retired_fee_cents integer not null default 3500
  check (retired_fee_cents between 0 and 1000000);

alter table public.membership_applications
  drop constraint membership_applications_category_check,
  add constraint membership_applications_category_check check (category in ('adult', 'junior', 'retired'));

alter table public.club_members
  drop constraint club_members_category_check,
  add constraint club_members_category_check check (category in ('adult', 'junior', 'retired'));

create or replace function private.submit_membership(p_category text,p_phone text,p_method text,p_document text,p_receipt text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_settings public.membership_settings; v_profile public.profiles;
begin
 if auth.uid() is null then raise insufficient_privilege using message='AUTH_REQUIRED'; end if;
 select * into v_profile from public.profiles where id=auth.uid() for update;
 if not found or v_profile.member_active then raise insufficient_privilege using message='PENDING_ACCOUNT_REQUIRED'; end if;
 if p_category is null or p_category not in ('adult','junior','retired') or p_method is null or p_method not in ('transfer','direct_debit')
 or p_phone is null or char_length(trim(p_phone)) not between 6 and 30 then raise invalid_parameter_value using message='INVALID_APPLICATION'; end if;
 if p_document is null or split_part(p_document,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='membership-documents' and name=p_document) then
 raise invalid_parameter_value using message='DOCUMENT_REQUIRED'; end if;
 if p_receipt is not null and (split_part(p_receipt,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='membership-documents' and name=p_receipt)) then
 raise invalid_parameter_value using message='INVALID_RECEIPT'; end if;
 select * into v_settings from public.membership_settings where id=true;
 insert into public.membership_applications(user_id,category,phone,payment_method,fee_cents,season,document_path,receipt_path)
 values(auth.uid(),p_category,trim(p_phone),p_method,case p_category when 'adult' then v_settings.adult_fee_cents when 'junior' then v_settings.junior_fee_cents else v_settings.retired_fee_cents end,v_settings.season,p_document,p_receipt)
 on conflict(user_id) do update set category=excluded.category,phone=excluded.phone,payment_method=excluded.payment_method,fee_cents=excluded.fee_cents,
 season=excluded.season,document_path=excluded.document_path,receipt_path=excluded.receipt_path,status='submitted',review_note='',submitted_at=now(),reviewed_at=null,reviewed_by=null
 returning id into v_id;
 return v_id;
end; $$;
