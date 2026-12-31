-- E-Clearance: subjects, student requests, permanent record and account activity.
-- Run this once, after setup.sql, mis.sql and records.sql.
-- In Supabase, open SQL Editor, paste this whole file and press Run.
--
-- It keeps all your data. If anything goes wrong, nothing is saved.

begin;

do $$ begin
  if to_regclass('public.semesters') is null or to_regprocedure('private.current_semester()') is null then
    raise exception 'Run setup.sql, mis.sql and records.sql first, then run this file.'; end if;
  if to_regclass('public.subjects') is not null then raise exception 'The student requests are already set up. You do not need to run this file again.'; end if;
end $$;

-- ---------- which semester has classes now ----------

create function private.previous_semester(p_name text) returns text language sql immutable set search_path = '' as $$
  select case
    when p_name like '2nd%' then '1st' || substr(p_name, 4)
    when p_name like '1st%' then '2nd Sem ' || (substr(p_name, 9, 4)::int - 1) || '-' || substr(p_name, 9, 4)
    else '2nd Sem ' || (right(p_name, 4)::int - 1) || '-' || right(p_name, 4) end
$$;

-- Clearance is for the next semester, so until its classes start, the subjects are still last semester's.
create function private.class_semester() returns text language sql stable security definer set search_path = '' as $$
  select case when private.today() >= t.classes_start then t.name else private.previous_semester(t.name) end
  from public.settings s join public.semesters t on t.name = s.semester
$$;

-- ---------- tables ----------

alter table public.settings
  add column add_drop_open boolean not null default true,
  add column petition_open boolean not null default false,
  add column shift_open boolean not null default false,
  add column max_units int not null default 17 check (max_units between 1 and 60);

create table public.subjects (
  id bigint generated always as identity primary key,
  semester text not null check (semester ~ '^((1st|2nd) Sem \d{4}-\d{4}|Summer \d{4})$'),
  code text not null check (btrim(code) <> '' and length(code) <= 20),
  title text not null check (btrim(title) <> '' and length(title) <= 100),
  units int not null check (units between 1 and 12),
  schedule text not null default '' check (length(schedule) <= 100),
  room text not null default '' check (length(room) <= 50),
  course text -- only this program can add it. Empty means every program.
);
create index on public.subjects (semester);

create table public.subject_students (
  subject_id bigint not null references public.subjects (id) on delete cascade,
  student_id text not null references public.students (id) on delete cascade,
  primary key (subject_id, student_id)
);
create index on public.subject_students (student_id);

create table public.student_requests (
  id bigint generated always as identity primary key,
  student_id text not null references public.students (id) on delete cascade,
  kind text not null check (kind in ('add', 'drop', 'petition', 'shift')),
  subject_id bigint references public.subjects (id) on delete set null,
  title text not null,
  reason text not null default '',
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'declined', 'cancelled')),
  note text not null default '',
  sent_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  decided_by text
);
create index on public.student_requests (student_id);
create index on public.student_requests (status);

create table public.account_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('signed-in', 'password', 'reset')),
  device text not null default '',
  at timestamptz not null default clock_timestamp()
);
create index on public.account_events (user_id, id desc);

-- ---------- who can see what. Nobody can write to these tables directly. ----------

alter table public.subjects enable row level security;
alter table public.subject_students enable row level security;
alter table public.student_requests enable row level security;
alter table public.account_events enable row level security;
create policy "Students and the Registrar see subjects" on public.subjects for select to authenticated using ((select private.my_portal()) in ('student', 'registrar'));
create policy "Students see their own subjects, the Registrar sees all" on public.subject_students for select to authenticated
  using ((select private.my_portal()) = 'registrar' or student_id = (select private.my_student_id()));
create policy "Students see their own requests, the Registrar sees all" on public.student_requests for select to authenticated
  using ((select private.my_portal()) = 'registrar' or student_id = (select private.my_student_id()));
create policy "People see their own account activity" on public.account_events for select to authenticated
  using (user_id = (select auth.uid()) and (select private.my_portal()) is not null);
revoke all on public.subjects, public.subject_students, public.student_requests, public.account_events from anon, authenticated;
grant select on public.subjects, public.subject_students, public.student_requests, public.account_events to authenticated;

-- ---------- students ----------

create function private.units_of(p_student text, p_semester text) returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(s.units), 0)::int from public.subject_students e join public.subjects s on s.id = e.subject_id where e.student_id = p_student and s.semester = p_semester
$$;

-- One change at a time for each student, so two quick requests cannot pass the unit limit together.
create function private.lock_student(p_student text) returns void language sql volatile set search_path = '' as
  $$ select pg_advisory_xact_lock(hashtext('student_requests ' || p_student)) $$;

create function public.send_request(p_kind text, p_subject bigint, p_title text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text := private.my_student_id();
  now_open public.settings;
  subject public.subjects;
  new_title text := btrim(coalesce(p_title, ''));
  new_reason text := btrim(coalesce(p_reason, ''));
  taking boolean;
  waiting_units int;
begin
  if me is null then raise exception 'Only students can send a request.'; end if;
  if p_kind is null or p_kind not in ('add', 'drop', 'petition', 'shift') then raise exception 'This request was not found.'; end if;
  select * into now_open from public.settings;
  if not (case p_kind when 'petition' then now_open.petition_open when 'shift' then now_open.shift_open else now_open.add_drop_open end) then
    raise exception 'This request is closed now.'; end if;
  perform private.lock_student(me);

  if p_kind in ('add', 'drop') then
    select * into subject from public.subjects where id = p_subject and semester = private.class_semester();
    if subject.id is null then raise exception 'This subject was not found.'; end if;
    new_title := subject.code || ' ' || subject.title;
    taking := exists (select 1 from public.subject_students where subject_id = subject.id and student_id = me);
    if exists (select 1 from public.student_requests where student_id = me and subject_id = subject.id and status = 'waiting') then
      raise exception 'You already have a request for this subject.'; end if;
    if p_kind = 'drop' and not taking then raise exception 'You are not taking this subject.'; end if;
    if p_kind = 'add' then
      if taking then raise exception 'You already have this subject.'; end if;
      if subject.course is not null and subject.course is distinct from private.my_course() then raise exception 'This subject is only for %.', subject.course; end if;
      select coalesce(sum(s.units), 0) into waiting_units from public.student_requests r join public.subjects s on s.id = r.subject_id
        where r.student_id = me and r.kind = 'add' and r.status = 'waiting' and s.semester = subject.semester;
      if private.units_of(me, subject.semester) + waiting_units + subject.units > now_open.max_units then
        raise exception 'This is more than % units.', now_open.max_units; end if;
    end if;
  else
    if new_title = '' then raise exception '%', case p_kind when 'petition' then 'Enter the subject.' else 'Enter the program you want.' end; end if;
    if new_reason = '' then raise exception 'Write your reason.'; end if;
    if length(new_title) > 100 or length(new_reason) > 500 then raise exception 'Use a shorter text.'; end if;
    if exists (select 1 from public.student_requests where student_id = me and kind = p_kind and status = 'waiting' and (p_kind = 'shift' or lower(title) = lower(new_title))) then
      raise exception 'You already sent this request. Wait for the Registrar.'; end if;
    if (select count(*) from public.student_requests where student_id = me and kind = p_kind and status = 'waiting') >= 5 then
      raise exception 'You have 5 requests waiting. Wait for the Registrar first.'; end if;
  end if;
  insert into public.student_requests (student_id, kind, subject_id, title, reason) values (me, p_kind, subject.id, new_title, case when p_kind in ('petition', 'shift') then new_reason else '' end);
end $$;

create function public.cancel_request(p_request bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.student_requests set status = 'cancelled', decided_at = clock_timestamp()
    where id = p_request and student_id = private.my_student_id() and status = 'waiting';
  if not found then raise exception 'This request is not waiting anymore.'; end if;
end $$;

-- Every grade of the signed in student, from every semester. Grades are for the semester before the clearance.
create function public.my_permanent_record() returns table (term text, title text, units int, grade numeric)
language sql stable security definer set search_path = '' as $$
  select private.previous_semester(r.semester), r.title, r.units::int, r.grade from public.office_records r
  where r.office = 'dean' and r.student_id = private.my_student_id() and private.grades_open() order by r.id
$$;

-- ---------- account activity ----------

create function private.add_event(p_user uuid, p_kind text, p_device text) returns bigint language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  insert into public.account_events (user_id, kind, device) values (p_user, p_kind, left(coalesce(p_device, ''), 300)) returning id into new_id;
  delete from public.account_events where user_id = p_user and id not in (select id from public.account_events where user_id = p_user order by id desc limit 50);
  return new_id;
end $$;
create function private.my_device() returns text language sql stable set search_path = '' as
  $$ select nullif(current_setting('request.headers', true), '')::json ->> 'user-agent' $$;

create function public.note_sign_in() returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if private.my_student_id() is null then return null; end if;
  return private.add_event(auth.uid(), 'signed-in', private.my_device());
end $$;

-- Changing your own password turns must_change off. A reset by MIS turns it on.
create function private.password_event() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A new account also starts with must_change on, but that is not a reset.
  if new.portal = 'student' and not (new.must_change and exists (select 1 from auth.users u where u.id = new.user_id and u.created_at >= now())) then
    perform private.add_event(new.user_id, case when new.must_change then 'reset' else 'password' end, case when new.must_change then '' else private.my_device() end);
  end if;
  return null;
end $$;
create trigger password_event after update of must_change on public.accounts for each row execute function private.password_event();

-- ---------- registrar ----------

create function private.require_registrar() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.my_portal() is distinct from 'registrar' then raise exception 'Only the Registrar can do this.'; end if;
end $$;

-- Approving changes the student's subjects. It never changes a clearance.
create function public.decide_request(p_request bigint, p_approve boolean, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.student_requests;
  subject public.subjects;
  new_note text := btrim(coalesce(p_note, ''));
begin
  perform private.require_registrar();
  if p_approve is null then raise exception 'Choose approve or decline.'; end if;
  if length(new_note) > 300 then raise exception 'Use a shorter text.'; end if;
  if not p_approve and new_note = '' then raise exception 'Write the reason, so the student knows what to do.'; end if;
  select * into r from public.student_requests where id = p_request;
  if r.id is null then raise exception 'This request is not waiting anymore.'; end if;
  perform private.lock_student(r.student_id);
  select * into r from public.student_requests where id = p_request and status = 'waiting' for update;
  if r.id is null then raise exception 'This request is not waiting anymore.'; end if;
  if p_approve and r.kind in ('add', 'drop') then
    select * into subject from public.subjects where id = r.subject_id;
    if subject.id is null then raise exception 'This subject was removed. Decline the request.'; end if;
    if r.kind = 'drop' then
      delete from public.subject_students where subject_id = subject.id and student_id = r.student_id;
    elsif not exists (select 1 from public.subject_students where subject_id = subject.id and student_id = r.student_id) then
      if private.units_of(r.student_id, subject.semester) + subject.units > (select max_units from public.settings) then
        raise exception 'The student would have more than % units.', (select max_units from public.settings); end if;
      insert into public.subject_students values (subject.id, r.student_id);
    end if;
  end if;
  update public.student_requests set status = case when p_approve then 'approved' else 'declined' end, note = new_note, decided_at = clock_timestamp(),
    decided_by = (select name from public.accounts where user_id = auth.uid()) where id = r.id;
  perform private.log('record', case when p_approve then 'Approved' else 'Declined' end || ' request to ' ||
    case r.kind when 'petition' then 'open ' when 'shift' then 'shift to ' else r.kind || ' ' end || r.title, r.student_id);
end $$;

create function public.save_subject(p_id bigint, p_semester text, p_code text, p_title text, p_units int, p_schedule text, p_room text, p_course text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  new_code text := upper(btrim(coalesce(p_code, '')));
  new_title text := btrim(coalesce(p_title, ''));
  new_schedule text := btrim(coalesce(p_schedule, ''));
  new_room text := btrim(coalesce(p_room, ''));
  new_course text := nullif(upper(btrim(coalesce(p_course, ''))), '');
  saved bigint;
begin
  perform private.require_registrar();
  if new_code = '' or new_title = '' then raise exception 'Enter the subject code and name.'; end if;
  if length(new_code) > 20 or length(new_title) > 100 or length(new_schedule) > 100 or length(new_room) > 50 then raise exception 'Use a shorter text.'; end if;
  if p_units is null or p_units not between 1 and 12 then raise exception 'Units must be 1 to 12.'; end if;
  perform pg_advisory_xact_lock(hashtext('subjects'));
  if p_id is null and (p_semester is null or p_semester not in (private.class_semester(), private.current_semester())) then raise exception 'Choose the semester.'; end if;
  if exists (select 1 from public.subjects s where s.semester = coalesce((select o.semester from public.subjects o where o.id = p_id), p_semester)
      and s.code = new_code and lower(s.schedule) = lower(new_schedule) and s.id is distinct from p_id) then
    raise exception '% with this schedule is already in the list.', new_code; end if;
  if p_id is null then
    insert into public.subjects (semester, code, title, units, schedule, room, course) values (p_semester, new_code, new_title, p_units, new_schedule, new_room, new_course) returning id into saved;
  else
    update public.subjects set code = new_code, title = new_title, units = p_units, schedule = new_schedule, room = new_room, course = new_course where id = p_id returning id into saved;
    if saved is null then raise exception 'This subject was not found.'; end if;
  end if;
  perform private.log('record', case when p_id is null then 'Added' else 'Edited' end || ' subject ' || new_code || ' ' || new_title);
  return saved;
end $$;

create function public.delete_subject(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare old public.subjects;
begin
  perform private.require_registrar();
  select * into old from public.subjects where id = p_id for update;
  if old.id is null then raise exception 'This subject was not found.'; end if;
  if exists (select 1 from public.subject_students where subject_id = p_id) then raise exception 'Remove the students from this subject first.'; end if;
  if exists (select 1 from public.student_requests where subject_id = p_id and status = 'waiting') then raise exception 'Answer the requests for this subject first.'; end if;
  delete from public.subjects where id = p_id;
  perform private.log('record', 'Removed subject ' || old.code || ' ' || old.title);
end $$;

create function public.change_subject_students(p_subject bigint, p_add text[], p_remove text[]) returns void language plpgsql security definer set search_path = '' as $$
declare
  subject public.subjects;
  bad text;
  added int;
  removed int;
begin
  perform private.require_registrar();
  select * into subject from public.subjects where id = p_subject for update;
  if subject.id is null then raise exception 'This subject was not found.'; end if;
  if coalesce(cardinality(p_add), 0) + coalesce(cardinality(p_remove), 0) > 5000 then raise exception 'Choose up to 5,000 students at a time.'; end if;
  select x into bad from unnest(p_add) x where not exists (select 1 from public.students s where s.id = x) limit 1;
  if found then raise exception 'No student found for %.', coalesce(bad, 'an empty ID'); end if;
  delete from public.subject_students where subject_id = p_subject and student_id = any (p_remove);
  get diagnostics removed = row_count;
  insert into public.subject_students select distinct p_subject, x from unnest(p_add) x on conflict do nothing;
  get diagnostics added = row_count;
  if added + removed > 0 then
    perform private.log('record', 'Changed the students of ' || subject.code || ' ' || subject.title || ': ' || added || ' added, ' || removed || ' removed');
  end if;
end $$;

-- ---------- MIS ----------

create or replace function public.mis_set_service(p_service text, p_open boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  if p_open is null then raise exception 'Choose open or closed.'; end if;
  if p_service = 'clearance' then update public.settings set clearance_open = p_open where id;
  elsif p_service = 'grades' then update public.settings set grades_open = p_open where id;
  elsif p_service = 'add or drop' then update public.settings set add_drop_open = p_open where id;
  elsif p_service = 'subject petition' then update public.settings set petition_open = p_open where id;
  elsif p_service = 'shift program' then update public.settings set shift_open = p_open where id;
  else raise exception 'This service was not found.'; end if;
  perform private.log('portal', case when p_open then 'Opened ' else 'Closed ' end || p_service || case when p_service = 'clearance' then ' for ' || (select semester from public.settings) else '' end);
end $$;

create function public.mis_set_max_units(p_units int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_mis();
  if p_units is null or p_units not between 1 and 60 then raise exception 'Enter a number from 1 to 60.'; end if;
  update public.settings set max_units = p_units where id;
  perform private.log('portal', 'Changed the most units to ' || p_units);
end $$;

-- ---------- permissions ----------

revoke execute on function private.previous_semester(text), private.class_semester(), private.units_of(text, text), private.lock_student(text), private.add_event(uuid, text, text),
  private.my_device(), private.password_event(), private.require_registrar() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('send_request', 'cancel_request', 'my_permanent_record', 'note_sign_in',
    'decide_request', 'save_subject', 'delete_subject', 'change_subject_students', 'mis_set_service', 'mis_set_max_units') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------- sample subjects, only if the sample students are still here ----------

do $$ begin
  if exists (select 1 from public.students where id = '2025-9142-1' and name = 'Ana Reyes') then
    insert into public.subjects (semester, code, title, units, schedule, room, course)
    select private.class_semester(), x.* from (values
      ('IT 211', 'Data Structures', 3, 'Thu, 7:30 to 10:30 AM', 'Room 303', 'BSIT'),
      ('IT 212', 'Web Development', 3, 'Thu, 1:00 to 4:00 PM', 'Room 309', 'BSIT'),
      ('GE 5', 'Purposive Communication', 3, 'Wed, 9:00 AM to 12:00 PM', 'Room 301', null),
      ('GE 6', 'Art Appreciation', 3, 'Tue, 9:00 AM to 12:00 PM', 'Room 205', null),
      ('PE 3', 'Individual Sports', 2, 'Fri, 1:00 to 3:00 PM', 'Gym', null),
      ('GE 7', 'Ethics', 3, 'Mon, 1:00 to 4:00 PM', 'Room 204', null),
      ('IT 213', 'Discrete Mathematics', 3, 'Mon, 9:00 AM to 12:00 PM', 'Room 303', 'BSIT'),
      ('IT 215', 'Computer Networks with Laboratory', 5, 'Sat, 8:00 AM to 1:00 PM', 'Room 310', 'BSIT'),
      ('CE 221', 'Surveying', 4, 'Tue, 1:00 to 5:00 PM', 'Room 112', 'BSCE')) x;
    insert into public.subject_students select id, '2025-9142-1' from public.subjects where code in ('IT 211', 'IT 212', 'GE 5', 'GE 6', 'PE 3');
    insert into public.subject_students select s.id, t.id from public.subjects s, public.students t where s.code in ('GE 5', 'PE 3') and t.id = '2026-9210-1';
    insert into public.student_requests (student_id, kind, subject_id, title) select t.id, 'add', s.id, 'GE 7 Ethics' from public.subjects s, public.students t where s.code = 'GE 7' and t.id = '2026-9210-1';
  end if;
end $$;

notify pgrst, 'reload schema';

commit;

select 'The student requests are ready.' as result;
