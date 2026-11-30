alter table public.membership_settings
  add column kids_fee_cents integer not null default 1200 check (kids_fee_cents between 0 and 1000000),
  add column supporter_fee_cents integer not null default 4500 check (supporter_fee_cents between 0 and 1000000),
  add column friend_fee_cents integer not null default 1500 check (friend_fee_cents between 0 and 1000000),
  alter column junior_fee_cents set default 3500;

update public.membership_settings
set adult_fee_cents = 6500, junior_fee_cents = 3500, retired_fee_cents = 3500, updated_at = now()
where id;

grant select (kids_fee_cents, junior_fee_cents, adult_fee_cents, retired_fee_cents, supporter_fee_cents, friend_fee_cents)
  on public.membership_settings to anon;
create policy membership_public_fees on public.membership_settings for select to anon using (id);

alter table public.membership_applications
  add column birth_date date,
  drop constraint membership_applications_category_check,
  add constraint membership_applications_category_check
    check (category in ('kids', 'junior', 'adult', 'retired', 'supporter', 'friend'));

alter table public.club_members
  drop constraint club_members_category_check,
  add constraint club_members_category_check
    check (category in ('kids', 'junior', 'adult', 'retired', 'supporter', 'friend'));

create function private.submit_membership(
  p_category text, p_phone text, p_method text, p_document text,
  p_birth_date date, p_receipt text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_settings public.membership_settings;
  v_profile public.profiles;
  v_today date := (now() at time zone 'Europe/Madrid')::date;
  v_age integer;
  v_age_category text;
  v_fee integer;
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'AUTH_REQUIRED'; end if;
  select * into v_profile from public.profiles where id = auth.uid() for update;
  if not found or v_profile.member_active then
    raise insufficient_privilege using message = 'PENDING_ACCOUNT_REQUIRED';
  end if;

  if p_category is null or p_category not in ('kids', 'junior', 'adult', 'retired', 'supporter', 'friend')
    or p_method is null or p_method not in ('transfer', 'direct_debit')
    or p_phone is null or char_length(trim(p_phone)) not between 6 and 30 then
    raise invalid_parameter_value using message = 'INVALID_APPLICATION';
  end if;
  if p_birth_date is null or p_birth_date < date '0001-01-01' or p_birth_date > v_today then
    raise invalid_parameter_value using message = 'INVALID_TARIFF';
  end if;
  v_age := extract(year from age(v_today, p_birth_date));
  v_age_category := case
    when v_age < 12 then 'kids'
    when v_age < 18 then 'junior'
    when v_age <= 65 then 'adult'
    else 'retired'
  end;
  if p_category not in ('supporter', 'friend') and p_category <> v_age_category then
    raise invalid_parameter_value using message = 'INVALID_TARIFF';
  end if;

  if p_document is null or split_part(p_document, '/', 1) <> auth.uid()::text
    or not exists(select 1 from storage.objects where bucket_id = 'membership-documents' and name = p_document) then
    raise invalid_parameter_value using message = 'DOCUMENT_REQUIRED';
  end if;
  if p_receipt is not null and (split_part(p_receipt, '/', 1) <> auth.uid()::text
    or not exists(select 1 from storage.objects where bucket_id = 'membership-documents' and name = p_receipt)) then
    raise invalid_parameter_value using message = 'INVALID_RECEIPT';
  end if;

  select * into strict v_settings from public.membership_settings where id;
  v_fee := case p_category
    when 'kids' then v_settings.kids_fee_cents
    when 'junior' then v_settings.junior_fee_cents
    when 'adult' then v_settings.adult_fee_cents
    when 'retired' then v_settings.retired_fee_cents
    when 'supporter' then v_settings.supporter_fee_cents
    when 'friend' then v_settings.friend_fee_cents
  end;
  insert into public.membership_applications (
    user_id, category, birth_date, phone, payment_method, fee_cents, season, document_path, receipt_path
  ) values (
    auth.uid(), p_category, p_birth_date, trim(p_phone), p_method, v_fee, v_settings.season, p_document, p_receipt
  )
  on conflict (user_id) do update set
    category = excluded.category, birth_date = excluded.birth_date, phone = excluded.phone,
    payment_method = excluded.payment_method, fee_cents = excluded.fee_cents, season = excluded.season,
    document_path = excluded.document_path, receipt_path = excluded.receipt_path, status = 'submitted',
    review_note = '', submitted_at = now(), reviewed_at = null, reviewed_by = null
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function private.submit_membership(text, text, text, text, date, text) from public, anon;
grant execute on function private.submit_membership(text, text, text, text, date, text) to authenticated;

create function public.submit_membership(
  p_category text, p_phone text, p_method text, p_document text,
  p_birth_date date, p_receipt text default null
)
returns uuid language sql security invoker set search_path = '' as $$
  select private.submit_membership(p_category, p_phone, p_method, p_document, p_birth_date, p_receipt);
$$;
revoke all on function public.submit_membership(text, text, text, text, date, text) from public, anon;
grant execute on function public.submit_membership(text, text, text, text, date, text) to authenticated;
