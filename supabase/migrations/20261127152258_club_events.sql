insert into public.admin_sections (id) values ('esdeveniments');

create table public.club_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  subtitle text not null default '' check (char_length(subtitle) <= 220),
  body_html text not null default '' check (char_length(body_html) <= 40000),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  status text not null default 'draft' check (status in ('draft', 'published', 'finished')),
  image_path text unique check (image_path ~ '^[a-f0-9-]{36}\.(jpg|png|webp)$'),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (image_path is not null and trim(body_html) <> ''))
);

create index club_events_published_dates_idx on public.club_events (end_date, start_date) where status = 'published';

alter table public.club_events enable row level security;
revoke all on public.club_events from anon, authenticated;
grant select on public.club_events to anon, authenticated;
grant insert, update on public.club_events to authenticated;

create policy club_events_public_read on public.club_events
  for select to anon, authenticated using (status = 'published');
create policy club_events_admin_read on public.club_events
  for select to authenticated using ((select private.admin_section_enabled('esdeveniments')));
create policy club_events_admin_insert on public.club_events
  for insert to authenticated with check ((select private.admin_section_enabled('esdeveniments')));
create policy club_events_admin_update on public.club_events
  for update to authenticated using ((select private.admin_section_enabled('esdeveniments')))
  with check ((select private.admin_section_enabled('esdeveniments')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club-event-photos', 'club-event-photos', false, 3145728, array['image/jpeg','image/png','image/webp']);

create policy event_photos_public_read on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'club-event-photos' and exists (
      select 1 from public.club_events where image_path = name and status = 'published'
    )
  );
create policy event_photos_admin_read on storage.objects
  for select to authenticated using (
    bucket_id = 'club-event-photos' and (select private.admin_section_enabled('esdeveniments'))
  );
create policy event_photos_admin_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'club-event-photos' and (select private.admin_section_enabled('esdeveniments'))
  );
create policy event_photos_admin_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'club-event-photos' and (select private.admin_section_enabled('esdeveniments'))
    and not exists (select 1 from public.club_events where image_path = name)
  );
