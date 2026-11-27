import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
const db = new PGlite();
const ids = { admin:"10000000-0000-4000-8000-000000000001", member:"10000000-0000-4000-8000-000000000002", other:"10000000-0000-4000-8000-000000000003", legacy:"10000000-0000-4000-8000-000000000004" };
await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema private;create schema storage;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,full_name text,email text,phone text,role text default 'guest',member_active boolean default false);
create function private.is_admin() returns boolean language sql security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and member_active)$$;
create table public.admin_sections(id text primary key,enabled boolean default true);insert into public.admin_sections(id) values('socis'),('quotes'),('families');
create function private.admin_section_enabled(s text) returns boolean language sql security invoker set search_path='' as $$select private.is_admin() and exists(select 1 from public.admin_sections where id=s and enabled)$$;
grant usage on schema public,auth,private,storage to authenticated;grant select on public.admin_sections to authenticated;
create table public.club_families(id uuid primary key default gen_random_uuid(),name text);
create table public.club_members(id uuid primary key default gen_random_uuid(),full_name text not null,email text not null default '',phone text not null default '',status text default 'pending' check(status in('active','pending','inactive')),family_id uuid references public.club_families(id),created_at timestamptz default now());
create table public.club_dues(id uuid primary key default gen_random_uuid(),member_id uuid references public.club_members(id),description text,amount numeric(10,2),due_date date,status text,created_at timestamptz default now());
create table public.membership_applications(id uuid primary key default gen_random_uuid(),user_id uuid unique references public.profiles(id) on delete cascade,category text,phone text,payment_method text,fee_cents integer,season text,document_path text,receipt_path text,status text,submitted_at timestamptz default now());
create table storage.buckets(id text primary key,allowed_mime_types text[]);insert into storage.buckets values('club-documents',array['application/pdf']);
create table storage.objects(bucket_id text,name text,created_at timestamptz default now());alter table storage.objects enable row level security;
alter table public.club_members enable row level security;alter table public.club_dues enable row level security;alter table public.profiles enable row level security;alter table public.membership_applications enable row level security;
create policy census_admin on public.club_members for all to authenticated using(private.admin_section_enabled('socis')) with check(private.admin_section_enabled('socis'));
create policy profiles_read on public.profiles for select to authenticated using(id=auth.uid() or private.is_admin());
create policy profiles_own on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy apps_read on public.membership_applications for select to authenticated using(user_id=auth.uid() or private.is_admin());
grant select,insert,update on public.club_members,public.club_dues to authenticated;grant select on public.club_families,public.profiles,public.membership_applications to authenticated;grant update(full_name,phone) on public.profiles to authenticated;grant select,insert,delete on storage.objects to authenticated;
insert into auth.users values('${ids.admin}','admin@example.test',now()),('${ids.member}','member@example.test',now()),('${ids.other}','other@example.test',now());
insert into public.profiles values('${ids.admin}','Admin','admin@example.test','','admin',true),('${ids.member}','Member','member@example.test','','member',true),('${ids.other}','Other','other@example.test','','member',true);
insert into public.membership_applications(user_id,category,phone,payment_method,fee_cents,season,document_path,receipt_path,status) values('${ids.member}','adult','600000000','direct_debit',6500,'2026','test/form.pdf',null,'approved');
set test.uid='${ids.admin}';`);
const file=readdirSync('supabase/migrations').find(f=>f.endsWith('_unify_member_register.sql'));
await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
const query=async(sql,params)=>(await db.query(sql,params)).rows;
const assert=(condition,message)=>{if(!condition)throw Error(message);};
async function rejects(action,label){try{await action();throw Error('ACCEPTED '+label);}catch(e){if(e.message.startsWith('ACCEPTED'))throw e;}}
assert((await query("select count(*)::int n from club_members where status='active'"))[0].n===3,'Existing active profiles missing');
const linked=(await query('select * from admin_member_directory where profile_id=$1',[ids.member]))[0];
assert(linked.document_count===1&&linked.quota_status==='pending'&&linked.phone==='600000000','SEPA incorrectly marked paid or files missing');
const save=async data=>(await query('select public.admin_save_member($1::jsonb) id',[JSON.stringify(data)]))[0].id;
const legacy=await save({full_name:'Historic Person',email:'legacy@example.test',phone:'600111222',status:'active',legacy_reference:'OLD-42',source:'historical'});
await db.exec(`insert into auth.users values('${ids.legacy}','legacy@example.test',null);insert into public.profiles values('${ids.legacy}','Untrusted metadata name','legacy@example.test','','guest',false);set test.uid='${ids.legacy}';`);
assert((await query('select claim_census_membership() claimed'))[0].claimed===false,'Unverified email claimed historical membership');
await db.exec(`update auth.users set email_confirmed_at=now() where id='${ids.legacy}';`);
assert((await query('select claim_census_membership() claimed'))[0].claimed===true,'Verified historical membership not recovered');
const recovered=(await query('select * from profiles where id=$1',[ids.legacy]))[0];
assert(recovered.full_name==='Historic Person'&&recovered.role==='member'&&recovered.member_active,'Unsafe metadata replaced canonical member');
assert((await query('select count(*)::int n from club_members where id=$1',[legacy]))[0].n===1,'Duplicate member on activation');
await db.exec(`set test.uid='${ids.admin}';`);
const member=(await query('select * from club_members where id=$1',[legacy]))[0];
await save({...member,status:'inactive'});
assert((await query('select member_active from profiles where id=$1',[ids.legacy]))[0].member_active===false,'Census status not synced to web');
await db.exec(`set test.uid='${ids.legacy}';`);
assert((await query('select claim_census_membership() claimed'))[0].claimed===false,'Disabled member reactivated itself');
await rejects(()=>save({full_name:'Intruder',email:'intruder@example.test',status:'active'}),'ordinary user admin write');
await db.exec('set role authenticated');
assert((await query('select count(*)::int n from admin_member_directory'))[0].n===0,'Directory leaked to ordinary user');
await db.exec(`reset role;set test.uid='${ids.admin}';`);
const imports=[{full_name:'Historic Person',email:'legacy@example.test',legacy_reference:'OLD-42'},{full_name:'Offline Historic',legacy_reference:'OLD-99',annual_fee_cents:4000,season:'2025',dues_status:'paid'}];
await query('select admin_import_members($1::jsonb)',[JSON.stringify(imports)]);
await query('select admin_import_members($1::jsonb)',[JSON.stringify(imports)]);
assert((await query("select count(*)::int n from club_members where legacy_reference='OLD-99'"))[0].n===1,'Import is not idempotent');
assert((await query('select status,phone from club_members where id=$1',[legacy]))[0].status==='inactive','Import reactivated without explicit status');
assert((await query('select phone from club_members where id=$1',[legacy]))[0].phone==='600111222','Import erased absent historical fields');
await rejects(()=>query('select admin_import_members($1::jsonb)',[JSON.stringify([{full_name:'Bad',email:'legacy@example.test',legacy_reference:'OLD-99'}])]),'conflicting identifiers');
assert((await query("select quota_status from admin_member_directory where legacy_reference='OLD-99'"))[0].quota_status==='paid','Historical fee missing');
await query('select reserve_member_invitation($1)',[legacy]);
await rejects(()=>query('select reserve_member_invitation($1)',[legacy]),'invitation flood');
await rejects(()=>save({full_name:'Duplicate',email:'MEMBER@EXAMPLE.TEST',status:'active'}),'case-insensitive duplicate');
// Supabase inserts profiles from an auth.users trigger, not from a top-level query.
await db.exec(`create function private.test_auth_profile() returns trigger language plpgsql as $$begin insert into public.profiles values(new.id,'New Auth Person',new.email,'','guest',false);return new;end;$$;
create trigger test_auth_profile after insert on auth.users for each row execute function private.test_auth_profile();
insert into auth.users values('00000000-0000-4000-8000-000000000099','newauth@example.test',now());`);
assert((await query("select count(*)::int n from club_members where email='newauth@example.test'"))[0].n===1,'Nested auth profile trigger skipped census creation');

await db.exec(`
  create table public.bookings (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references public.profiles(id) on delete cascade,
    participants jsonb not null default '[]', players text,
    guest_name text, guest_email text, guest_phone text
  );
  create table public.member_results (
    booking_id uuid references public.bookings(id),
    user_id uuid references public.profiles(id)
  );
  create table public.matches (
    player1_id uuid references public.profiles(id), player2_id uuid references public.profiles(id),
    player3_id uuid references public.profiles(id), player4_id uuid references public.profiles(id)
  );
  create policy test_membership_files_read on storage.objects for select to authenticated
    using (bucket_id='membership-documents' and private.is_admin());
  insert into public.bookings(user_id,participants,players,guest_name,guest_email) values
    ('${ids.member}','[]','Member',null,null),
    ('${ids.other}','[{"kind":"member","member_id":"${ids.other}","name":"Other"},{"kind":"member","member_id":"${ids.member}","name":"Member"}]',
    'Other · Member','Member','member@example.test');
  insert into public.member_results select id,user_id from public.bookings;
  insert into public.matches(player1_id,player2_id) values('${ids.member}','${ids.other}');
  insert into public.club_member_documents(member_id,filename,storage_path) values
    ('${linked.id}','Member receipt','members/${linked.id}/receipt.pdf');
  insert into storage.objects(bucket_id,name) values
    ('club-documents','members/${linked.id}/receipt.pdf'),
    ('club-documents','mandats/${linked.id}_historic.pdf'),
    ('membership-documents','test/form.pdf'),
    ('membership-documents','${ids.member}/unused.pdf'),
    ('membership-documents','${ids.other}/keep.pdf');
`);
const erasureFile = readdirSync('supabase/migrations').find(f => f.endsWith('_admin_delete_member.sql'));
await db.exec(readFileSync('supabase/migrations/' + erasureFile, 'utf8'));
const erase = (id, finish) => query('select * from public.admin_delete_club_member($1,$2)', [id, finish]);
const protectedAdmin = (await query('select id from club_members where profile_id=$1', [ids.admin]))[0].id;
await db.exec(`set role authenticated; set test.uid='${ids.other}';`);
await rejects(() => erase(linked.id, false), 'ordinary user deletion');
await db.exec(`set test.uid='${ids.admin}';`);
await rejects(() => erase(protectedAdmin, false), 'administrator account deletion');
await rejects(() => erase(linked.id, true), 'unprepared deletion');
assert((await erase(linked.id, false)).length === 4, 'Deletion plan missed linked, historical or unsubmitted files');
assert((await erase(linked.id, false)).length === 4, 'Deletion plan cannot be retried');
await rejects(() => erase(linked.id, true), 'deletion before Storage cleanup');
await rejects(() => query(
  "insert into storage.objects(bucket_id,name) values ('club-documents',$1)",
  [`members/${linked.id}/00000000-0000-4000-8000-000000000077.pdf`],
), 'upload during deletion');
// Emulate the Storage API selecting and deleting the authorized object metadata.
await db.exec("delete from storage.objects where bucket_id='membership-documents'");
await db.exec("delete from storage.objects where bucket_id='club-documents'");
assert((await erase(linked.id, false)).length === 0, 'Storage deletion policy did not allow cleanup');
await erase(linked.id, true);
await erase(linked.id, true);
await db.exec('reset role');
assert((await query('select id from auth.users where id=$1', [ids.member])).length === 0, 'Login survived deletion');
assert((await query('select id from club_members where id=$1', [linked.id])).length === 0, 'Census record survived deletion');
assert((await query('select id from club_dues where member_id=$1', [linked.id])).length === 0, 'Fees survived deletion');
assert((await query('select id from membership_applications where user_id=$1', [ids.member])).length === 0, 'Application survived deletion');
assert((await query('select name from storage.objects'))[0].name === `${ids.other}/keep.pdf`, 'Unrelated files were removed');
const remainingBookings = await query('select user_id,players,participants,guest_email from bookings');
assert(remainingBookings.length === 1 && remainingBookings[0].user_id === ids.other &&
  remainingBookings[0].players === 'Other' && remainingBookings[0].participants.length === 1 &&
  remainingBookings[0].guest_email === null, 'Shared booking not preserved and scrubbed');
assert((await query('select user_id from member_results'))[0].user_id === ids.other, 'Unrelated match result removed');
assert((await query('select player1_id,player2_id from matches'))[0].player1_id === null, 'Deleted profile still appears in matches');
const offline = (await query("select id from club_members where legacy_reference='OLD-99'"))[0].id;
assert((await erase(offline, false)).length === 0, 'Offline record unexpectedly linked to an account');
await erase(offline, true);
assert((await query('select id from club_members where id=$1', [offline])).length === 0, 'Offline record survived deletion');

const receiptId = '00000000-0000-4000-8000-000000000201';
const feeId = '00000000-0000-4000-8000-000000000202';
const receiptPath = `members/${legacy}/retained.pdf`;
const discardPath = `members/${legacy}/discard.pdf`;
await db.query("insert into club_member_documents(id,member_id,filename,storage_path) values($1,$2,'Receipt',$3)", [receiptId,legacy,receiptPath]);
await db.query("insert into club_dues(id,member_id,description,amount,due_date,status,season) values($1,$2,'Private note for legacy@example.test',65,current_date,'paid','2029')", [feeId,legacy]);
await db.query("insert into storage.objects(bucket_id,name) values ('club-documents',$1),('club-documents',$2)", [receiptPath,discardPath]);
const retain = (member, docs, fees, until = '2099-12-31') =>
  query("select public.prepare_member_retention($1,'legal_obligation',$2,$3::text[],$4::uuid[])", [member,until,docs,fees]);
await db.exec(`set role authenticated; set test.uid='${ids.other}';`);
await rejects(() => retain(legacy,[receiptId],[feeId]), 'retention by ordinary member');
await db.exec(`set test.uid='${ids.admin}';`);
await rejects(() => retain(protectedAdmin,[receiptId],[feeId]), 'retention on administrator account');
await rejects(() => retain(legacy,[],[]), 'retention without selected evidence');
await rejects(() => retain(legacy,[receiptId],[],'2000-01-01'), 'expired retention date');
await rejects(() => retain(legacy,['application-receipt'],[]), 'missing or unrelated receipt');
await retain(legacy,[receiptId],[feeId]);
await retain(legacy,[receiptId],[feeId]);
await rejects(() => retain(legacy,[],[feeId]), 'changed retention selection during retry');
const plan = await erase(legacy, false);
assert(plan.length === 1 && plan[0].path === discardPath, 'Retained evidence remained in the deletion plan');
assert((await query('select name from storage.objects where name=$1', [receiptPath])).length === 0, 'Portal admin can read retained proof');
assert((await query('delete from storage.objects where name=$1 returning name', [receiptPath])).length === 0, 'Portal admin can delete retained proof');
await rejects(() => query('select * from private.member_retention'), 'portal admin can access retention archive');
await query('delete from storage.objects where name=$1', [discardPath]);
await erase(legacy,true);
assert((await query('select name from storage.objects where name=$1', [receiptPath])).length === 0, 'Archived file became visible after deletion');
await db.exec('reset role');
const archived = (await query('select documents, dues, basis from private.member_retention where member_id=$1', [legacy]))[0];
assert(archived.documents[0].path === receiptPath && archived.dues[0].id === feeId &&
  archived.basis === 'legal_obligation' && !JSON.stringify(archived).includes('legacy@example.test'), 'Archive did not minimize evidence');
assert((await query('select id from auth.users where id=$1', [ids.legacy])).length === 0, 'Archived member can still log in');
assert((await query('select id from admin_member_directory where id=$1', [legacy])).length === 0, 'Archived member still appears in the census');
assert((await query('select name from storage.objects where name=$1', [receiptPath])).length === 1, 'Selected file was erased');
assert((await query('select name from storage.objects where name=$1', [discardPath])).length === 0, 'Unselected file was retained');

await db.close();
console.log('Member register OK, including permanent deletion, restricted retention, Storage permissions and retry. No live users or emails created.');
