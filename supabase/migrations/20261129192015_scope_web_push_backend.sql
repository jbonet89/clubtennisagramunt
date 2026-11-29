create table private.web_push_backend_keys (
  token_hash bytea primary key check (octet_length(token_hash) = 32)
);

alter table private.web_push_backend_keys enable row level security;
revoke all on private.web_push_backend_keys from public, anon, authenticated;

create function private.web_push_backend(p_token text, p_action text, p_data jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_origin text := p_data->>'origin';
  v_endpoint text := p_data->>'endpoint';
  v_key text := p_data->>'vapid_key';
  v_email text := lower(p_data->>'email');
  v_recipient uuid;
  v_devices jsonb;
begin
  if v_user is null or length(p_token) is distinct from 43 or not exists (
    select 1 from private.web_push_backend_keys
    where token_hash = sha256(convert_to(p_token, 'UTF8'))
  ) then
    raise insufficient_privilege;
  end if;

  if p_action = 'status' then
    return jsonb_build_object('enabled', exists (
      select 1 from public.web_push_subscriptions
      where origin = v_origin and endpoint = v_endpoint and user_id = v_user and vapid_key = v_key
    ));
  elsif p_action = 'disable' then
    delete from public.web_push_subscriptions
    where origin = v_origin and endpoint = v_endpoint and user_id = v_user;
    return '{}'::jsonb;
  elsif p_action = 'enable' then
    insert into public.web_push_subscriptions (origin, endpoint, user_id, vapid_key, p256dh, auth, locale)
    values (v_origin, v_endpoint, v_user, v_key, p_data->>'p256dh', p_data->>'auth', p_data->>'locale')
    on conflict (origin, endpoint) do update set user_id = excluded.user_id, vapid_key = excluded.vapid_key,
      p256dh = excluded.p256dh, auth = excluded.auth, locale = excluded.locale;
    return '{}'::jsonb;
  elsif p_action is distinct from 'targets' and p_action is distinct from 'expire' then
    raise invalid_parameter_value;
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_user and role = 'admin' and member_active
  ) and not exists (
    select 1 from auth.users where id = v_user and email_confirmed_at is not null
    and lower(email) = 'jaumebonetmartin@gmail.com'
  ) then
    raise insufficient_privilege;
  end if;

  if p_action = 'targets' and not public.claim_web_push_test(v_user) then
    return jsonb_build_object('error', 'cooldown');
  end if;

  select u.id into v_recipient from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = v_email and u.email_confirmed_at is not null
  limit 1;

  if v_recipient is null then
    return jsonb_build_object('error', 'notFound');
  end if;

  if p_action = 'expire' then
    delete from public.web_push_subscriptions
    where origin = v_origin and user_id = v_recipient and vapid_key = v_key
    and endpoint = v_endpoint and p256dh = p_data->>'p256dh' and auth = p_data->>'auth';
    return '{}'::jsonb;
  end if;

  select jsonb_agg(to_jsonb(devices)) into v_devices from (
    select endpoint, p256dh, auth, locale from public.web_push_subscriptions
    where origin = v_origin and user_id = v_recipient and vapid_key = v_key
  ) devices;
  return jsonb_build_object('devices', coalesce(v_devices, '[]'::jsonb));
end;
$$;

create function public.web_push_backend(p_token text, p_action text, p_data jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$
  select private.web_push_backend(p_token, p_action, p_data);
$$;

revoke all on function private.web_push_backend(text, text, jsonb), public.web_push_backend(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function private.web_push_backend(text, text, jsonb), public.web_push_backend(text, text, jsonb)
  to authenticated;
