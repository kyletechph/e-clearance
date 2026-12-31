-- E-Clearance: adds the MIS admin. Run this once, after setup.sql.
--
-- 1. Type a password for the MIS login between the quotes below.
-- 2. In Supabase, open SQL Editor, paste this whole file and press Run.
--
-- It keeps all your data. If anything goes wrong, nothing is saved.

begin;

select set_config('eclearance.password', 'TYPE-A-PASSWORD-HERE', true);

do $$ begin
  if current_setting('eclearance.password') = 'TYPE-A-PASSWORD-' || 'HERE' or length(current_setting('eclearance.password')) < 8 then
    raise exception 'First type your own password (8 or more characters) near the top of this file, then press Run again.';
  end if;
  if to_regclass('public.accounts') is null then raise exception 'Run setup.sql first, then run this file.'; end if;
  if to_regclass('public.activity_log') is not null then raise exception 'The MIS admin is already set up. You do not need to run this file again.'; end if;
end $$;

-- ---------- tables ----------

alter table public.accounts drop constraint accounts_portal_check;
alter table public.accounts add constraint accounts_portal_check check (portal in ('student', 'cashier', 'library', 'sbo', 'csc', 'dean', 'registrar', 'mis'));
alter table public.accounts add column disabled boolean not null default false, add column must_change boolean not null default false;

alter table public.settings add column clearance_open boolean not null default true, add column grades_open boolean not null default true;

create table public.semesters (
  name text primary key check (name ~ '^((1st|2nd) Sem \d{4}-\d{4}|Summer \d{4})$'),
  opens date not null,
  closes date not null,
  classes_start date not null,
  created_at timestamptz not null default now(),
  check (closes >= opens)
);
insert into public.semesters (name, opens, closes, classes_start) select semester, '2026-12-14', '2027-01-22', '2027-01-25' from public.settings;
alter table public.settings add foreign key (semester) references public.semesters (name);

create table public.announcements (
  id bigint generated always as identity primary key,
  title text not null check (btrim(title) <> ''),
  body text not null check (btrim(body) <> ''),
  sender text not null,
  course text,
  post_on date not null
);
insert into public.announcements (title, body, sender, post_on) values
  ('Clearance is open until January 22', 'Finish all five offices before you enroll.', 'MIS Office', '2026-12-14'),
  ('Return your borrowed books', 'The Library cannot clear unreturned books.', 'University Library', '2026-12-14');

create table public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  who text not null,
  portal text not null,
  kind text not null check (kind in ('cleared', 'hold', 'undo', 'record', 'account', 'portal')),
  what text not null,
  student_id text
);
create index on public.activity_log (at desc);
create index on public.activity_log (student_id);

-- What the offices already did, so the log starts complete.
insert into public.activity_log (at, who, portal, kind, what, student_id)
select decided_at, decided_by, office, status, case status when 'cleared' then 'Marked as cleared' else 'Put on hold: ' || reason end, student_id
from public.clearance_steps order by decided_at;

-- ---------- who can see what ----------

-- A disabled account can see and do nothing, even if it is still signed in.
create or replace function private.my_portal() returns text language sql stable security definer set search_path = '' as
  $$ select portal from public.accounts where user_id = auth.uid() and not disabled $$;
create or replace function private.my_student_id() returns text language sql stable security definer set search_path = '' as
  $$ select student_id from public.accounts where user_id = auth.uid() and not disabled $$;
create function private.my_course() returns text language sql stable security definer set search_path = '' as
  $$ select s.course from public.accounts a join public.students s on s.id = a.student_id where a.user_id = auth.uid() and not a.disabled $$;
create function private.grades_open() returns boolean language sql stable security definer set search_path = '' as
  $$ select grades_open from public.settings $$;
create function private.today() returns date language sql stable set search_path = '' as
  $$ select (now() at time zone 'Asia/Manila')::date $$;

drop policy "Offices see their own records, students see their fees and grades" on public.office_records;
create policy "Offices see their own records, students see their fees and grades" on public.office_records for select to authenticated
  using (office = (select private.my_portal()) or (student_id = (select private.my_student_id())
    and (office = 'cashier' or (office = 'dean' and (select private.grades_open())))));

alter table public.semesters enable row level security;
alter table public.announcements enable row level security;
alter table public.activity_log enable row level security;
create policy "Signed in people see the semesters" on public.semesters for select to authenticated using ((select private.my_portal()) is not null);
create policy "MIS sees all announcements, students see theirs" on public.announcements for select to authenticated
  using ((select private.my_portal()) = 'mis' or ((select private.my_portal()) = 'student' and post_on <= (select private.today())
    and (course is null or course = (select private.my_course()))));
create policy "Only MIS sees the activity log" on public.activity_log for select to authenticated using ((select private.my_portal()) = 'mis');
revoke all on public.semesters, public.announcements, public.activity_log from anon, authenticated;
grant select on public.semesters, public.announcements, public.activity_log to authenticated;

-- ---------- activity log ----------

create function private.log(p_kind text, p_what text, p_student text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.accounts;
begin
  select * into me from public.accounts where user_id = auth.uid();
  insert into public.activity_log (who, portal, kind, what, student_id)
  values (coalesce(me.name, 'Supabase dashboard'), coalesce(me.portal, 'mis'), p_kind, p_what, p_student);
end $$;

create function private.log_step() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.log('undo', 'Undid: ' || case old.status when 'cleared' then 'marked as cleared' else 'put on hold' end, old.student_id);
  elsif tg_op = 'UPDATE' and new.previous is null then
    perform private.log('undo', 'Undid: ' || case old.status when 'cleared' then 'marked as cleared' else 'put on hold' end, new.student_id);
  else
    perform private.log(new.status, case new.status when 'cleared' then 'Marked as cleared' else 'Put on hold: ' || new.reason end, new.student_id);
  end if;
  return null;
end $$;
create trigger log_step after insert or update or delete on public.clearance_steps for each row execute function private.log_step();

create function private.log_record() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.office = 'cashier' then
    if new.paid > old.paid then
      perform private.log('record', 'Added payment of PHP ' || to_char(new.paid - old.paid, 'FM999,999,990.00') || ' for ' || new.title || '. ' || coalesce(new.note, ''), new.student_id);
    end if;
  else
    perform private.log('record', 'Updated ' || new.title || ' to ' || new.state, new.student_id);
  end if;
  return null;
end $$;
create trigger log_record after update on public.office_records for each row execute function private.log_record();

-- Offices can only decide while clearance is open.
create function private.check_open() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not (select clearance_open from public.settings) then
    raise exception 'Clearance is closed. Ask MIS to open it.';
  end if;
  return new;
end $$;
create trigger check_open before insert on public.clearance_steps for each row execute function private.check_open();

-- ---------- what MIS can read ----------

create function private.require_mis() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.my_portal() is distinct from 'mis' then raise exception 'Only MIS can do this.'; end if;
end $$;

create function private.account_state(a public.accounts, last_sign_in timestamptz) returns text language sql immutable set search_path = '' as
  $$ select case when a.user_id is null then 'none' when a.disabled then 'disabled' when last_sign_in is null then 'new' else 'active' end $$;

create function public.mis_students(p_semester text default null)
returns table (id text, name text, program text, course text, year_level smallint, section text, email text, phone text, account text, last_sign_in timestamptz, steps jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare term text := coalesce(p_semester, (select s.semester from public.settings s));
begin
  perform private.require_mis();
  return query
    select s.id, s.name, s.program, s.course, s.year_level, s.section, s.email, s.phone, private.account_state(a, u.last_sign_in_at), u.last_sign_in_at,
      coalesce((select jsonb_agg(jsonb_build_object('student_id', c.student_id, 'semester', c.semester, 'office', c.office, 'status', c.status,
        'reason', c.reason, 'decided_at', c.decided_at, 'decided_by', c.decided_by)) from public.clearance_steps c where c.student_id = s.id and c.semester = term), '[]')
    from public.students s left join public.accounts a on a.student_id = s.id left join auth.users u on u.id = a.user_id;
end $$;

create function public.mis_staff() returns table (username text, name text, portal text, account text, last_sign_in timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_mis();
  return query select a.username, a.name, a.portal, private.account_state(a, u.last_sign_in_at), u.last_sign_in_at
    from public.accounts a join auth.users u on u.id = a.user_id where a.portal <> 'student';
end $$;

create function public.mis_semesters() returns table (name text, opens date, closes date, classes_start date, is_current boolean, completed bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_mis();
  return query select t.name, t.opens, t.closes, t.classes_start, t.name = (select s.semester from public.settings s),
      (select count(*) from (select 1 from public.clearance_steps c where c.semester = t.name and c.status = 'cleared' group by c.student_id having count(*) = 5) done)
    from public.semesters t order by t.created_at desc, t.name desc;
end $$;

-- ---------- what MIS can change ----------

create function private.temporary_password() returns text language sql volatile set search_path = '' as $$
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + get_byte(b.bytes, i) % 31, 1), '')
  from (select extensions.gen_random_bytes(10) as bytes) b, generate_series(0, 9) i
$$;

-- Makes a login with a temporary password. The person must choose their own the first time.
create function private.new_login(p_username text, p_name text, p_portal text) returns text language plpgsql set search_path = '' as $$
declare temporary text := private.temporary_password();
begin
  perform private.create_login(p_username, temporary, p_name, p_portal);
  update public.accounts set must_change = true where username = lower(p_username);
  return temporary;
end $$;

create function private.check_student(p_name text, p_program text, p_course text, p_year int, p_section text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Student name is missing.'; end if;
  if btrim(coalesce(p_program, '')) = '' or btrim(coalesce(p_course, '')) = '' then raise exception 'Program is missing.'; end if;
  if p_year is null or p_year not between 1 and 6 then raise exception 'Year level must be 1 to 6.'; end if;
  if btrim(coalesce(p_section, '')) = '' then raise exception 'Section is missing.'; end if;
end $$;

-- Adds a list of students and their logins. Returns each temporary password once.
create function public.mis_add_students(p_students jsonb) returns table (student_id text, temporary_password text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare s record; new_id text; added int := 0;
begin
  perform private.require_mis();
  if jsonb_array_length(p_students) > 50 then raise exception 'Add up to 50 students at a time.'; end if;
  for s in select * from jsonb_to_recordset(p_students) as x (id text, name text, program text, course text, year int, section text, email text, phone text) loop
    new_id := btrim(coalesce(s.id, ''));
    if new_id !~ '^\d{4}-\d{4}-\d$' then raise exception 'Student ID % is not complete. Use a number like 2026-0000-1.', new_id; end if;
    if exists (select 1 from public.students t where t.id = new_id) then raise exception 'Student ID % already belongs to %.', new_id, (select t.name from public.students t where t.id = new_id); end if;
    perform private.check_student(s.name, s.program, s.course, s.year, s.section);
    insert into public.students (id, name, program, course, year_level, section, email, phone)
    values (new_id, btrim(s.name), btrim(s.program), upper(btrim(s.course)), s.year, upper(btrim(s.section)), btrim(coalesce(s.email, '')), btrim(coalesce(s.phone, '')));
    student_id := new_id;
    temporary_password := private.new_login(new_id, btrim(s.name), 'student');
    added := added + 1;
    perform private.log('account', 'Added student ' || btrim(s.name), new_id);
    return next;
  end loop;
end $$;

create function public.mis_edit_student(p_id text, p_name text, p_program text, p_course text, p_year int, p_section text, p_email text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  perform private.check_student(p_name, p_program, p_course, p_year, p_section);
  update public.students set name = btrim(p_name), program = btrim(p_program), course = upper(btrim(p_course)), year_level = p_year, section = upper(btrim(p_section)),
    email = btrim(coalesce(p_email, '')), phone = btrim(coalesce(p_phone, '')) where id = p_id;
  if not found then raise exception 'This student was not found.'; end if;
  update public.accounts set name = btrim(p_name) where student_id = p_id;
  perform private.log('account', 'Edited student details', p_id);
end $$;

create function public.mis_add_staff(p_username text, p_name text, p_portal text) returns text
language plpgsql security definer set search_path = '' as $$
declare new_username text := lower(btrim(coalesce(p_username, ''))); temporary text;
begin
  perform private.require_mis();
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Enter the full name.'; end if;
  if new_username !~ '^[a-z][a-z0-9._-]{2,29}$' then raise exception 'Use a username with 3 to 30 letters or numbers, starting with a letter.'; end if;
  if p_portal is null or p_portal not in ('cashier', 'library', 'sbo', 'csc', 'dean', 'registrar', 'mis') then raise exception 'Choose a role.'; end if;
  if exists (select 1 from public.accounts where username = new_username) then raise exception 'The username % is already used.', new_username; end if;
  temporary := private.new_login(new_username, btrim(p_name), p_portal);
  perform private.log('account', 'Added staff account ' || new_username);
  return temporary;
end $$;

create function public.mis_edit_staff(p_username text, p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Enter the full name.'; end if;
  update public.accounts set name = btrim(p_name) where username = p_username and portal <> 'student';
  if not found then raise exception 'This account was not found.'; end if;
  perform private.log('account', 'Edited staff account ' || p_username);
end $$;

create function public.mis_reset_password(p_username text) returns text language plpgsql security definer set search_path = '' as $$
declare who public.accounts; temporary text;
begin
  perform private.require_mis();
  select * into who from public.accounts where username = p_username;
  if who.user_id = auth.uid() then raise exception 'Use Change password for your own account.'; end if;
  if who.user_id is null then
    if not exists (select 1 from public.students where id = p_username) then raise exception 'This account was not found.'; end if;
    temporary := private.new_login(p_username, (select name from public.students where id = p_username), 'student');
  else
    temporary := private.temporary_password();
    update auth.users set encrypted_password = extensions.crypt(temporary, extensions.gen_salt('bf', 10)), updated_at = now() where id = who.user_id;
    update public.accounts set must_change = true where user_id = who.user_id;
    delete from auth.sessions where user_id = who.user_id;
  end if;
  perform private.log('account', 'Reset password of ' || p_username, (select id from public.students where id = p_username));
  return temporary;
end $$;

create function public.mis_set_disabled(p_username text, p_disabled boolean) returns void language plpgsql security definer set search_path = '' as $$
declare who public.accounts;
begin
  perform private.require_mis();
  select * into who from public.accounts where username = p_username;
  if who.user_id is null then raise exception 'This account was not found.'; end if;
  if who.user_id = auth.uid() then raise exception 'You cannot disable your own account.'; end if;
  update public.accounts set disabled = p_disabled where user_id = who.user_id;
  update auth.users set banned_until = case when p_disabled then '2999-01-01'::timestamptz end where id = who.user_id;
  if p_disabled then delete from auth.sessions where user_id = who.user_id; end if;
  perform private.log('account', case when p_disabled then 'Disabled account ' else 'Enabled account ' end || p_username, who.student_id);
end $$;

create function private.check_dates(p_opens date, p_closes date, p_classes date) returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_opens is null or p_closes is null or p_classes is null then raise exception 'Enter all three dates.'; end if;
  if p_closes < p_opens then raise exception 'Clearance must close after it opens.'; end if;
end $$;

create function public.mis_save_dates(p_opens date, p_closes date, p_classes date) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  perform private.check_dates(p_opens, p_closes, p_classes);
  update public.semesters set opens = p_opens, closes = p_closes, classes_start = p_classes where name = (select semester from public.settings);
  perform private.log('portal', 'Changed the clearance dates');
end $$;

-- Starts a new semester. Every student begins again at 0 of 5. Old clearances stay saved.
create function public.mis_add_semester(p_name text, p_opens date, p_closes date, p_classes date) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  if p_name is null or p_name !~ '^((1st|2nd) Sem \d{4}-\d{4}|Summer \d{4})$' then raise exception 'Write the semester like 1st Sem 2027-2028.'; end if;
  perform private.check_dates(p_opens, p_closes, p_classes);
  if exists (select 1 from public.semesters where name = p_name) then raise exception '% already exists.', p_name; end if;
  insert into public.semesters (name, opens, closes, classes_start) values (p_name, p_opens, p_closes, p_classes);
  update public.settings set semester = p_name, clearance_open = false where id;
  perform private.log('portal', 'Started ' || p_name);
end $$;

create function public.mis_set_service(p_service text, p_open boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  if p_open is null then raise exception 'Choose open or closed.'; end if;
  if p_service = 'clearance' then update public.settings set clearance_open = p_open where id;
  elsif p_service = 'grades' then update public.settings set grades_open = p_open where id;
  else raise exception 'This service was not found.'; end if;
  perform private.log('portal', case when p_open then 'Opened ' else 'Closed ' end || p_service || case when p_service = 'clearance' then ' for ' || (select semester from public.settings) else '' end);
end $$;

create function public.mis_save_announcement(p_id bigint, p_title text, p_body text, p_sender text, p_course text, p_post_on date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  if btrim(coalesce(p_title, '')) = '' then raise exception 'Enter a title.'; end if;
  if btrim(coalesce(p_body, '')) = '' then raise exception 'Enter a message.'; end if;
  if btrim(coalesce(p_sender, '')) = '' then raise exception 'Choose who this is from.'; end if;
  if p_post_on is null then raise exception 'Choose the date to post.'; end if;
  if p_id is null then
    insert into public.announcements (title, body, sender, course, post_on) values (btrim(p_title), btrim(p_body), btrim(p_sender), nullif(p_course, ''), p_post_on);
  else
    update public.announcements set title = btrim(p_title), body = btrim(p_body), sender = btrim(p_sender), course = nullif(p_course, ''), post_on = p_post_on where id = p_id;
    if not found then raise exception 'This announcement was not found.'; end if;
  end if;
  perform private.log('portal', 'Saved announcement: ' || btrim(p_title));
end $$;

create function public.mis_delete_announcement(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare old_title text;
begin
  perform private.require_mis();
  delete from public.announcements where id = p_id returning title into old_title;
  if old_title is null then raise exception 'This announcement was not found.'; end if;
  perform private.log('portal', 'Deleted announcement: ' || old_title);
end $$;

-- Everyone can change their own password.
create function public.change_my_password(p_current text, p_new text) returns void language plpgsql security definer set search_path = '' as $$
declare saved text;
begin
  if private.my_portal() is null then raise exception 'You are signed out. Sign in again.'; end if;
  select encrypted_password into saved from auth.users where id = auth.uid();
  if saved is distinct from extensions.crypt(coalesce(p_current, ''), saved) then raise exception 'The current password is not correct.'; end if;
  if length(coalesce(p_new, '')) < 8 then raise exception 'Use a new password with 8 or more characters.'; end if;
  if octet_length(p_new) > 72 then raise exception 'Use a shorter password.'; end if;
  if p_new = p_current then raise exception 'Choose a password that is different from the current one.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), updated_at = now() where id = auth.uid();
  update public.accounts set must_change = false where user_id = auth.uid();
  perform private.log('account', 'Changed their own password', private.my_student_id());
end $$;

-- ---------- permissions ----------

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_portal(), private.my_student_id(), private.my_course(), private.grades_open(), private.today() to authenticated;
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'mis\_%' or proname = 'change_my_password') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select private.create_login('mis', current_setting('eclearance.password'), 'Jun Perez', 'mis');

notify pgrst, 'reload schema';

commit;

select username, name, portal from public.accounts where portal = 'mis';
