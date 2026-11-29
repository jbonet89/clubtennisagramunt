create table public.web_push_subscriptions (
  origin text not null,
  endpoint text not null check (length(endpoint) between 1 and 2048),
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null check (length(p256dh) = 87),
  auth text not null check (length(auth) = 22),
  vapid_key text not null check (length(vapid_key) = 87),
  locale text not null check (locale in ('ca', 'es', 'en')),
  primary key (origin, endpoint)
);

create index web_push_subscriptions_recipient_idx
  on public.web_push_subscriptions (user_id, origin, vapid_key);

create table public.web_push_test_limits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_attempt timestamptz not null
);

alter table public.web_push_subscriptions enable row level security;
alter table public.web_push_test_limits enable row level security;
revoke all on public.web_push_subscriptions, public.web_push_test_limits from public, anon, authenticated;
grant select, insert, update, delete on public.web_push_subscriptions to service_role;
grant select, insert, update on public.web_push_test_limits to service_role;

create function public.claim_web_push_test(p_sender uuid)
returns boolean language sql volatile set search_path = ''
as $$
  with attempt as (
    insert into public.web_push_test_limits as limits (user_id, last_attempt)
    values (p_sender, statement_timestamp())
    on conflict (user_id) do update set last_attempt = excluded.last_attempt
    where limits.last_attempt <= excluded.last_attempt - interval '15 seconds'
    returning 1
  )
  select exists(select 1 from attempt);
$$;

create function public.web_push_recipient(p_email text)
returns uuid language sql stable set search_path = ''
as $$
  select p.id
  from public.profiles as p
  where lower(p.email) = p_email
  limit 1;
$$;

revoke all on function public.claim_web_push_test(uuid), public.web_push_recipient(text)
  from public, anon, authenticated;
grant execute on function public.claim_web_push_test(uuid), public.web_push_recipient(text)
  to service_role;
