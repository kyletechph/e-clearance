-- E-Clearance: tables, clearance rules, logins and sample data for Supabase.
--
-- 1. Type your own password between the quotes below. Every test login will use it.
-- 2. In Supabase, open SQL Editor, paste this whole file and press Run.
--
-- It only adds new things. If anything goes wrong, nothing is saved.

begin;

select set_config('eclearance.password', 'TYPE-A-PASSWORD-HERE', true);

do $$ begin
  if current_setting('eclearance.password') = 'TYPE-A-PASSWORD-' || 'HERE' or length(current_setting('eclearance.password')) < 8 then
    raise exception 'First type your own password (8 or more characters) near the top of this file, then press Run again.';
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- ---------- tables ----------

create table public.settings (
  id boolean primary key default true check (id),
  semester text not null
);

create table public.students (
  id text primary key check (id ~ '^\d{4}-\d{4}-\d$'),
  name text not null,
  program text not null,
  course text not null,
  year_level smallint not null check (year_level between 1 and 6),
  section text not null,
  email text not null default '',
  phone text not null default ''
);

-- Which portal each login can open.
create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  name text not null,
  portal text not null check (portal in ('student', 'cashier', 'library', 'sbo', 'csc', 'dean', 'registrar')),
  student_id text references public.students (id),
  check ((portal = 'student') = (student_id is not null))
);

create table public.clearance_steps (
  student_id text not null references public.students (id),
  semester text not null,
  office text not null check (office in ('cashier', 'library', 'sbo', 'csc', 'dean')),
  status text not null check (status in ('cleared', 'hold')),
  reason text,
  decided_at timestamptz not null default now(),
  decided_by text not null,
  previous jsonb,
  primary key (student_id, semester, office),
  check (status <> 'hold' or btrim(coalesce(reason, '')) <> '')
);

create table public.office_records (
  id bigint generated always as identity primary key,
  office text not null check (office in ('cashier', 'library', 'sbo', 'csc', 'dean')),
  student_id text not null references public.students (id),
  title text not null,
  info text not null default '',
  ok boolean not null,
  state text not null,
  amount numeric(10, 2),
  paid numeric(10, 2),
  units smallint,
  grade numeric(3, 2),
  note text,
  check (office <> 'cashier' or (amount is not null and paid between 0 and amount))
);
create index on public.office_records (office, student_id);

-- ---------- who can see what ----------

create function private.my_portal() returns text language sql stable security definer set search_path = '' as
  $$ select portal from public.accounts where user_id = auth.uid() $$;
create function private.my_student_id() returns text language sql stable security definer set search_path = '' as
  $$ select student_id from public.accounts where user_id = auth.uid() $$;

alter table public.settings enable row level security;
alter table public.students enable row level security;
alter table public.accounts enable row level security;
alter table public.clearance_steps enable row level security;
alter table public.office_records enable row level security;

create policy "Signed in people see the semester" on public.settings for select to authenticated
  using ((select private.my_portal()) is not null);
create policy "People see their own account" on public.accounts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Students see themselves, staff see all" on public.students for select to authenticated
  using (id = (select private.my_student_id()) or (select private.my_portal()) <> 'student');
create policy "Students see their own steps, staff see all" on public.clearance_steps for select to authenticated
  using (student_id = (select private.my_student_id()) or (select private.my_portal()) <> 'student');
create policy "Offices see their own records, students see their fees and grades" on public.office_records for select to authenticated
  using (office = (select private.my_portal()) or (student_id = (select private.my_student_id()) and office in ('cashier', 'dean')));

-- Nobody can write to a table directly. Changes go through the functions below, which check the rules.
revoke all on public.settings, public.students, public.accounts, public.clearance_steps, public.office_records from anon, authenticated;
grant select on public.settings, public.students, public.accounts, public.clearance_steps, public.office_records to authenticated;

-- ---------- clearance rules ----------

-- The office comes from the login, so an office can only change its own step.
create function private.my_office() returns text language plpgsql stable security definer set search_path = '' as $$
declare office text := private.my_portal();
begin
  if office is null then raise exception 'You are signed out. Sign in again.'; end if;
  if office not in ('cashier', 'library', 'sbo', 'csc', 'dean') then raise exception 'This account cannot change clearances.'; end if;
  return office;
end $$;

create function private.office_name(office text) returns text language sql immutable set search_path = '' as
  $$ select case office when 'sbo' then 'SBO' when 'csc' then 'CSC' else initcap(office) end $$;

-- Cashier and Library (either order), then SBO, then CSC, then Dean.
create function private.waiting_for(p_student text, p_semester text, p_office text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  cleared text[] := array(select s.office from public.clearance_steps s where s.student_id = p_student and s.semester = p_semester and s.status = 'cleared');
begin
  if p_office in ('sbo', 'csc', 'dean') and not cleared @> array['cashier', 'library'] then
    return case when not 'cashier' = any (cleared) and not 'library' = any (cleared) then 'Cashier and Library'
                when not 'cashier' = any (cleared) then 'Cashier' else 'Library' end;
  end if;
  if p_office in ('csc', 'dean') and not 'sbo' = any (cleared) then return 'SBO'; end if;
  if p_office = 'dean' and not 'csc' = any (cleared) then return 'CSC'; end if;
  return null;
end $$;

create function public.decide_step(p_student text, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  my_office text := private.my_office();
  my_name text := (select name from public.accounts where user_id = auth.uid());
  this_semester text := (select semester from public.settings);
  waiting text;
  old public.clearance_steps;
begin
  -- Locks the student, so two offices cannot change the same clearance at the same moment.
  perform 1 from public.students where id = p_student for update;
  if not found then raise exception 'This student was not found.'; end if;
  if p_status is null or p_status not in ('cleared', 'hold') then raise exception 'Choose cleared or hold.'; end if;
  if p_status = 'hold' and btrim(coalesce(p_reason, '')) = '' then raise exception 'Enter a reason to put this student on hold.'; end if;
  waiting := private.waiting_for(p_student, this_semester, my_office);
  if waiting is not null then raise exception 'Waiting for %.', waiting; end if;
  select * into old from public.clearance_steps s where s.student_id = p_student and s.semester = this_semester and s.office = my_office;
  if old.status = 'cleared' then raise exception '% already cleared this student.', private.office_name(my_office); end if;

  insert into public.clearance_steps as s (student_id, semester, office, status, reason, decided_at, decided_by, previous)
  values (p_student, this_semester, my_office, p_status, case when p_status = 'hold' then btrim(p_reason) end, clock_timestamp(), my_name, null)
  on conflict (student_id, semester, office) do update
    set status = excluded.status, reason = excluded.reason, decided_at = excluded.decided_at, decided_by = excluded.decided_by,
        previous = jsonb_build_object('status', s.status, 'reason', s.reason, 'decided_at', s.decided_at, 'decided_by', s.decided_by);
end $$;

-- Only for 10 seconds (plus a little for slow internet), and only if no later office has acted.
create function public.undo_step(p_student text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  my_office text := private.my_office();
  this_semester text := (select semester from public.settings);
  step public.clearance_steps;
begin
  perform 1 from public.students where id = p_student for update;
  select * into step from public.clearance_steps s where s.student_id = p_student and s.semester = this_semester and s.office = my_office;
  if step.student_id is null or step.decided_at < clock_timestamp() - interval '13 seconds' then raise exception 'It is too late to undo this.'; end if;
  if exists (select 1 from public.clearance_steps s where s.student_id = p_student and s.semester = this_semester
             and s.office = any (case when my_office in ('cashier', 'library') then array['sbo', 'csc', 'dean'] when my_office = 'sbo' then array['csc', 'dean'] when my_office = 'csc' then array['dean'] else array[]::text[] end))
  then raise exception 'The next office already updated this student, so this cannot be undone.'; end if;
  if step.previous is null then
    delete from public.clearance_steps s where s.student_id = p_student and s.semester = this_semester and s.office = my_office;
  else
    update public.clearance_steps s set status = step.previous ->> 'status', reason = step.previous ->> 'reason',
      decided_at = (step.previous ->> 'decided_at')::timestamptz, decided_by = step.previous ->> 'decided_by', previous = null
    where s.student_id = p_student and s.semester = this_semester and s.office = my_office;
  end if;
end $$;

-- ---------- office records (these never clear a student) ----------

create function public.add_payment(p_student text, p_amount numeric, p_receipt text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  remaining numeric := round(p_amount, 2);
  pay numeric;
  fee record;
begin
  if private.my_office() <> 'cashier' then raise exception 'Only the Cashier can add payments.'; end if;
  perform 1 from public.students where id = p_student for update;
  if remaining is null or not (remaining > 0 and remaining < 100000000) then raise exception 'Enter the amount received.'; end if;
  if remaining > coalesce((select sum(amount - paid) from public.office_records where office = 'cashier' and student_id = p_student), 0) then
    raise exception 'The amount is more than the balance.'; end if;
  if btrim(coalesce(p_receipt, '')) = '' then raise exception 'Enter the official receipt number.'; end if;
  for fee in select * from public.office_records where office = 'cashier' and student_id = p_student and not ok order by id loop
    pay := least(remaining, fee.amount - fee.paid);
    exit when pay <= 0;
    remaining := remaining - pay;
    update public.office_records set paid = fee.paid + pay, ok = (fee.paid + pay >= fee.amount),
      state = case when fee.paid + pay >= fee.amount then 'Paid' else 'Unpaid' end, note = 'Receipt ' || btrim(p_receipt)
    where id = fee.id;
  end loop;
end $$;

create function public.settle_record(p_record bigint, p_first text, p_second text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  my_office text := private.my_office();
  new_grade numeric;
begin
  if my_office = 'cashier' then raise exception 'Use Add payment instead.'; end if;
  perform 1 from public.office_records where id = p_record and office = my_office for update;
  if not found then raise exception 'This record was not found.'; end if;
  if btrim(coalesce(p_first, '')) = '' or btrim(coalesce(p_second, '')) = '' then raise exception 'Fill in both fields.'; end if;
  if my_office = 'dean' then
    if btrim(p_first) !~ '^\d(\.\d{1,2})?$' or btrim(p_first)::numeric not between 1 and 5 then raise exception 'Enter a grade from 1.00 to 5.00.'; end if;
    new_grade := btrim(p_first)::numeric;
  end if;
  update public.office_records set ok = true, note = btrim(p_first) || ', ' || btrim(p_second), grade = coalesce(new_grade, grade),
    state = case my_office when 'library' then 'Returned' when 'sbo' then 'Paid' when 'csc' then 'Excused' else 'Grade: ' || to_char(new_grade, 'FM0.00') end
  where id = p_record;
end $$;

-- Makes a login. Run it from the SQL Editor to add more people, for example:
--   select private.create_login('2026-0001-1', 'their password', 'Juan Dela Cruz', 'student');
-- For a student, add them to the students table first and use the student ID as the username.
create function private.create_login(p_username text, p_password text, p_name text, p_portal text) returns void
language plpgsql set search_path = '' as $$
declare
  new_id uuid := gen_random_uuid();
  login_email text := lower(p_username) || '@eclearance.local';
begin
  if length(p_password) < 8 then raise exception 'Use a password with 8 or more characters.'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', new_id, 'authenticated', 'authenticated', login_email, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
    '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), new_id::text, new_id, jsonb_build_object('sub', new_id::text, 'email', login_email, 'email_verified', true), 'email', now(), now(), now());
  insert into public.accounts (user_id, username, name, portal, student_id)
  values (new_id, lower(p_username), p_name, p_portal, case when p_portal = 'student' then p_username end);
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.my_portal(), private.my_student_id() to authenticated;
revoke execute on function public.decide_step(text, text, text), public.undo_step(text), public.add_payment(text, numeric, text), public.settle_record(bigint, text, text) from public, anon;
grant execute on function public.decide_step(text, text, text), public.undo_step(text), public.add_payment(text, numeric, text), public.settle_record(bigint, text, text) to authenticated;

-- Sends changes to every open portal right away.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.clearance_steps, public.office_records;
  end if;
end $$;

-- ---------- sample data (made-up people) ----------

insert into public.settings (semester) values ('2nd Sem 2026-2027');

insert into public.students (id, name, program, course, year_level, section, email, phone) values
  ('2026-9305-1', 'Liza Domingo', 'BS Secondary Education', 'BSED', 1, 'A', 'liza.domingo@example.com', '0900 000 0000'),
  ('2026-9279-1', 'Paolo Santos', 'BS Accountancy', 'BSA', 1, 'A', 'paolo.santos@example.com', '0900 000 0000'),
  ('2025-9142-1', 'Ana Reyes', 'BS Information Technology', 'BSIT', 2, 'B', 'ana.reyes@example.com', '0900 000 0000'),
  ('2025-9264-1', 'Grace Mendoza', 'BS Hospitality Management', 'BSHM', 2, 'A', 'grace.mendoza@example.com', '0900 000 0000'),
  ('2024-9231-1', 'Ramon Cruz', 'BS Civil Engineering', 'BSCE', 3, 'C', 'ramon.cruz@example.com', '0900 000 0000'),
  ('2026-9210-1', 'Carlo Bautista', 'BS Information Technology', 'BSIT', 1, 'A', 'carlo.bautista@example.com', '0900 000 0000'),
  ('2023-9198-1', 'Jenny Flores', 'BS Nursing', 'BSN', 4, 'A', 'jenny.flores@example.com', '0900 000 0000'),
  ('2024-9187-1', 'Marco Villanueva', 'BS Business Administration', 'BSBA', 3, 'A', 'marco.villanueva@example.com', '0900 000 0000');

create function private.sample_time(days_ago int, at time) returns timestamptz language sql stable set search_path = '' as
  $$ select ((now() at time zone 'Asia/Manila')::date - days_ago + at) at time zone 'Asia/Manila' $$;

insert into public.clearance_steps (student_id, semester, office, status, reason, decided_at, decided_by)
select v.student_id, (select semester from public.settings), v.office, v.status, v.reason, v.at, v.by_name from (values
  ('2026-9279-1', 'library', 'cleared', null, private.sample_time(2, '09:27'), 'Ben Aquino'),
  ('2025-9142-1', 'cashier', 'cleared', null, private.sample_time(2, '09:14'), 'Rosa Lim'),
  ('2025-9142-1', 'library', 'cleared', null, private.sample_time(2, '09:42'), 'Ben Aquino'),
  ('2025-9264-1', 'cashier', 'hold', 'Unpaid balance of PHP 4,350.00', private.sample_time(2, '11:20'), 'Rosa Lim'),
  ('2024-9231-1', 'cashier', 'cleared', null, private.sample_time(2, '10:05'), 'Rosa Lim'),
  ('2024-9231-1', 'library', 'hold', 'Book not returned: “College Algebra”', private.sample_time(2, '10:31'), 'Ben Aquino'),
  ('2026-9210-1', 'cashier', 'cleared', null, private.sample_time(2, '08:58'), 'Rosa Lim'),
  ('2026-9210-1', 'library', 'cleared', null, private.sample_time(2, '09:20'), 'Ben Aquino'),
  ('2026-9210-1', 'sbo', 'cleared', null, private.sample_time(2, '14:15'), 'Kim Torres'),
  ('2023-9198-1', 'cashier', 'cleared', null, private.sample_time(2, '08:31'), 'Rosa Lim'),
  ('2023-9198-1', 'library', 'cleared', null, private.sample_time(2, '08:52'), 'Ben Aquino'),
  ('2023-9198-1', 'sbo', 'cleared', null, private.sample_time(2, '13:41'), 'Kim Torres'),
  ('2023-9198-1', 'csc', 'cleared', null, private.sample_time(1, '09:12'), 'Noel Garcia'),
  ('2024-9187-1', 'cashier', 'cleared', null, private.sample_time(2, '08:20'), 'Rosa Lim'),
  ('2024-9187-1', 'library', 'cleared', null, private.sample_time(2, '08:47'), 'Ben Aquino'),
  ('2024-9187-1', 'sbo', 'cleared', null, private.sample_time(2, '13:30'), 'Kim Torres'),
  ('2024-9187-1', 'csc', 'cleared', null, private.sample_time(1, '09:05'), 'Noel Garcia'),
  ('2024-9187-1', 'dean', 'cleared', null, private.sample_time(1, '10:18'), 'Lorna Uy')
) as v (student_id, office, status, reason, at, by_name);

drop function private.sample_time(int, time);

insert into public.office_records (office, student_id, title, info, ok, state, amount, paid, units, grade) values
  ('cashier', '2026-9305-1', 'Tuition', '', true, 'Paid', 2100, 2100, null, null),
  ('cashier', '2026-9305-1', 'Miscellaneous fees', '', true, 'Paid', 2130, 2130, null, null),
  ('cashier', '2026-9305-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2026-9279-1', 'Tuition', '', true, 'Paid', 2100, 2100, null, null),
  ('cashier', '2026-9279-1', 'Miscellaneous fees', '', true, 'Paid', 2570, 2570, null, null),
  ('cashier', '2026-9279-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2025-9142-1', 'Tuition', '', true, 'Paid', 2100, 2100, null, null),
  ('cashier', '2025-9142-1', 'Miscellaneous fees', '', true, 'Paid', 2570, 2570, null, null),
  ('cashier', '2025-9142-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2025-9264-1', 'Tuition', '', false, 'Unpaid', 2500, 0, null, null),
  ('cashier', '2025-9264-1', 'Miscellaneous fees', '', false, 'Unpaid', 2700, 850, null, null),
  ('cashier', '2025-9264-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2024-9231-1', 'Tuition', '', true, 'Paid', 2800, 2800, null, null),
  ('cashier', '2024-9231-1', 'Miscellaneous fees', '', true, 'Paid', 2650, 2650, null, null),
  ('cashier', '2024-9231-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2026-9210-1', 'Tuition', '', true, 'Paid', 2100, 2100, null, null),
  ('cashier', '2026-9210-1', 'Miscellaneous fees', '', true, 'Paid', 2570, 2570, null, null),
  ('cashier', '2026-9210-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2023-9198-1', 'Tuition', '', true, 'Paid', 2100, 2100, null, null),
  ('cashier', '2023-9198-1', 'Miscellaneous fees', '', true, 'Paid', 2570, 2570, null, null),
  ('cashier', '2023-9198-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('cashier', '2024-9187-1', 'Tuition', '', true, 'Paid', 2100, 2100, null, null),
  ('cashier', '2024-9187-1', 'Miscellaneous fees', '', true, 'Paid', 2570, 2570, null, null),
  ('cashier', '2024-9187-1', 'Laboratory', '', true, 'Paid', 750, 750, null, null),
  ('library', '2024-9231-1', 'College Algebra', 'Dec 11, 2026', false, 'Not returned', null, null, null, null),
  ('library', '2026-9305-1', 'The Teaching Profession', 'Dec 4, 2026', true, 'Returned', null, null, null, null),
  ('library', '2026-9305-1', 'Child Development', 'Dec 11, 2026', true, 'Returned', null, null, null, null),
  ('library', '2025-9142-1', 'Database Systems', 'Dec 9, 2026', true, 'Returned', null, null, null, null),
  ('library', '2023-9198-1', 'Nursing Research', 'Dec 7, 2026', true, 'Returned', null, null, null, null),
  ('library', '2026-9210-1', 'Intro to Computing', 'Dec 8, 2026', true, 'Returned', null, null, null, null),
  ('library', '2024-9187-1', 'Principles of Marketing', 'Dec 3, 2026', true, 'Returned', null, null, null, null),
  ('sbo', '2026-9305-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2026-9279-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2025-9142-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2025-9264-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2024-9231-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2026-9210-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2023-9198-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2024-9187-1', 'Membership fee', '1st Sem 2026-2027', true, 'Paid', null, null, null, null),
  ('sbo', '2026-9279-1', 'Fine: missed general assembly', 'PHP 50.00', false, 'Unpaid', null, null, null, null),
  ('sbo', '2026-9210-1', 'Fine: missed general assembly', 'PHP 50.00', true, 'Paid', null, null, null, null),
  ('sbo', '2023-9198-1', 'Fine: no school ID at event', 'PHP 20.00', true, 'Paid', null, null, null, null),
  ('csc', '2026-9305-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9305-1', 'College Week', 'Nov 16, 2026', false, 'Missed', null, null, null, null),
  ('csc', '2026-9305-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9279-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9279-1', 'College Week', 'Nov 16, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9279-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2025-9142-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2025-9142-1', 'College Week', 'Nov 16, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2025-9142-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2025-9264-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2025-9264-1', 'College Week', 'Nov 16, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2025-9264-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2024-9231-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2024-9231-1', 'College Week', 'Nov 16, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2024-9231-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9210-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9210-1', 'College Week', 'Nov 16, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2026-9210-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2023-9198-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2023-9198-1', 'College Week', 'Nov 16, 2026', true, 'Excused', null, null, null, null),
  ('csc', '2023-9198-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2024-9187-1', 'Foundation Day', 'Oct 9, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2024-9187-1', 'College Week', 'Nov 16, 2026', true, 'Attended', null, null, null, null),
  ('csc', '2024-9187-1', 'Clean-up drive', 'Dec 5, 2026', true, 'Attended', null, null, null, null),
  ('dean', '2026-9305-1', 'The Teaching Profession', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2026-9305-1', 'Child Development', '3 units', true, 'Grade: 1.50', null, null, 3, 1.5),
  ('dean', '2026-9305-1', 'Purposive Communication', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2026-9279-1', 'Financial Accounting', '6 units', true, 'Grade: 2.00', null, null, 6, 2),
  ('dean', '2026-9279-1', 'Business Law', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2026-9279-1', 'Mathematics in the Modern World', '3 units', true, 'Grade: 2.25', null, null, 3, 2.25),
  ('dean', '2025-9142-1', 'Data Structures', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2025-9142-1', 'Web Development', '3 units', true, 'Grade: 1.50', null, null, 3, 1.5),
  ('dean', '2025-9142-1', 'Purposive Communication', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2025-9142-1', 'Art Appreciation', '3 units', true, 'Grade: 1.50', null, null, 3, 1.5),
  ('dean', '2025-9142-1', 'Individual Sports', '2 units', true, 'Grade: 1.25', null, null, 2, 1.25),
  ('dean', '2025-9264-1', 'Kitchen Essentials', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2025-9264-1', 'Food Safety', '3 units', false, 'Incomplete', null, null, 3, null),
  ('dean', '2025-9264-1', 'Front Office Operations', '3 units', true, 'Grade: 2.00', null, null, 3, 2),
  ('dean', '2024-9231-1', 'Statics of Rigid Bodies', '3 units', true, 'Grade: 2.25', null, null, 3, 2.25),
  ('dean', '2024-9231-1', 'Surveying', '4 units', true, 'Grade: 2.00', null, null, 4, 2),
  ('dean', '2024-9231-1', 'Differential Equations', '3 units', true, 'Grade: 2.50', null, null, 3, 2.5),
  ('dean', '2026-9210-1', 'Intro to Computing', '3 units', true, 'Grade: 1.50', null, null, 3, 1.5),
  ('dean', '2026-9210-1', 'Computer Programming 1', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2026-9210-1', 'Understanding the Self', '3 units', true, 'Grade: 1.50', null, null, 3, 1.5),
  ('dean', '2023-9198-1', 'Nursing Research', '3 units', true, 'Grade: 1.50', null, null, 3, 1.5),
  ('dean', '2023-9198-1', 'Community Health', '5 units', true, 'Grade: 1.75', null, null, 5, 1.75),
  ('dean', '2023-9198-1', 'Related Learning Experience', '4 units', true, 'Grade: 1.50', null, null, 4, 1.5),
  ('dean', '2024-9187-1', 'Principles of Marketing', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75),
  ('dean', '2024-9187-1', 'Human Resource Management', '3 units', true, 'Grade: 2.00', null, null, 3, 2),
  ('dean', '2024-9187-1', 'Operations Management', '3 units', true, 'Grade: 1.75', null, null, 3, 1.75);

select private.create_login(v.username, current_setting('eclearance.password'), v.name, v.portal) from (values
  ('cashier', 'Rosa Lim', 'cashier'),
  ('library', 'Ben Aquino', 'library'),
  ('sbo', 'Kim Torres', 'sbo'),
  ('csc', 'Noel Garcia', 'csc'),
  ('dean', 'Lorna Uy', 'dean'),
  ('registrar', 'Elsa Navarro', 'registrar'),
  ('2026-9305-1', 'Liza Domingo', 'student'),
  ('2026-9279-1', 'Paolo Santos', 'student'),
  ('2025-9142-1', 'Ana Reyes', 'student'),
  ('2025-9264-1', 'Grace Mendoza', 'student'),
  ('2024-9231-1', 'Ramon Cruz', 'student'),
  ('2026-9210-1', 'Carlo Bautista', 'student'),
  ('2023-9198-1', 'Jenny Flores', 'student'),
  ('2024-9187-1', 'Marco Villanueva', 'student')
) as v (username, name, portal);

commit;

select (select count(*) from public.students) as students, (select count(*) from public.accounts) as logins,
  (select count(*) from public.clearance_steps) as clearance_steps, (select count(*) from public.office_records) as office_records;
