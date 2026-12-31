-- E-Clearance: lets each office add its own records (fees, books, fines, events, grades).
-- Run this once, after setup.sql and mis.sql. In Supabase, open SQL Editor, paste this whole file and press Run.
--
-- It keeps all your data. If anything goes wrong, nothing is saved.

begin;

do $$ begin
  if to_regclass('public.semesters') is null then raise exception 'Run setup.sql and mis.sql first, then run this file.'; end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.office_records'::regclass and attname = 'semester') then
    raise exception 'The record forms are already set up. You do not need to run this file again.'; end if;
end $$;

-- Every record belongs to the semester it was added in. Records you already have get the current one.
do $$ begin
  execute format('alter table public.office_records add column semester text not null default %L references public.semesters (name)', (select semester from public.settings));
end $$;
alter table public.office_records alter column semester drop default;

create function private.current_semester() returns text language sql stable security definer set search_path = '' as
  $$ select semester from public.settings $$;
revoke execute on function private.current_semester() from public, anon;
grant execute on function private.current_semester() to authenticated;

-- In a new semester, only what is still unpaid, missing or incomplete stays in the lists.
create policy "Only this semester and what is not settled" on public.office_records as restrictive for select to authenticated
  using (not ok or semester = (select private.current_semester()));

create function private.log_removed_record() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.log('record', 'Removed ' || old.title || case when old.info <> '' then ', ' || old.info else '' end || ' (' || old.state || ')', old.student_id);
  return null;
end $$;
revoke execute on function private.log_removed_record() from public, anon, authenticated;
create trigger log_removed_record after delete on public.office_records for each row execute function private.log_removed_record();

-- Adds one record to one or many students. Returns how many were added. Students who already have it are skipped.
-- p_rows looks like [{"id": "2026-0001-1", "value": "1.75"}]. The value is a grade for the Dean, or attended or missed for CSC.
create function public.add_records(p_title text, p_date date, p_amount numeric, p_units int, p_paid boolean, p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  my_office text := private.my_office();
  new_title text := btrim(coalesce(p_title, ''));
  new_info text := '';
  money numeric := round(p_amount, 2);
  bad text;
  added int;
begin
  if new_title = '' then raise exception 'Fill in the name of the record.'; end if;
  if length(new_title) > 100 then raise exception 'Use a shorter name.'; end if;
  if my_office in ('library', 'csc') then
    if p_date is null then raise exception 'Choose the date.'; end if;
    new_info := to_char(p_date, 'Mon FMDD, YYYY');
  elsif my_office in ('cashier', 'sbo') then
    if money is null or not (money > 0 and money < 1000000) then raise exception 'Enter the amount.'; end if;
    if my_office = 'sbo' then new_info := 'PHP ' || to_char(money, 'FM999,990.00'); end if;
  else
    if p_units is null or p_units not between 1 and 12 then raise exception 'Units must be 1 to 12.'; end if;
    new_info := p_units || case p_units when 1 then ' unit' else ' units' end;
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Choose at least one student.'; end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception 'Choose up to 5,000 students at a time.'; end if;
  select r.id into bad from jsonb_to_recordset(p_rows) r (id text, value text) where not exists (select 1 from public.students s where s.id = r.id) limit 1;
  if found then raise exception 'No student found for %.', coalesce(bad, 'an empty ID'); end if;
  if my_office = 'csc' and exists (select 1 from jsonb_to_recordset(p_rows) r (id text, value text) where r.value is null or r.value not in ('attended', 'missed')) then
    raise exception 'Choose attended or missed for every student.'; end if;
  if my_office = 'dean' then
    select r.id into bad from jsonb_to_recordset(p_rows) r (id text, value text)
      where btrim(coalesce(r.value, '')) <> '' and (btrim(r.value) !~ '^[1-5](\.\d{1,2})?$' or btrim(r.value) ~ '^5\.\d*[1-9]') limit 1;
    if found then raise exception 'Enter a grade from 1.00 to 5.00 for %.', bad; end if;
  end if;

  -- One save at a time for each office, so a double click cannot add a fee twice.
  perform pg_advisory_xact_lock(hashtext('office_records ' || my_office));
  insert into public.office_records (office, student_id, semester, title, info, ok, state, amount, paid, units, grade)
  select my_office, r.id, private.current_semester(), new_title, new_info,
    case my_office when 'sbo' then coalesce(p_paid, false) when 'csc' then r.value = 'attended' when 'dean' then r.mark is not null else false end,
    case my_office when 'cashier' then 'Unpaid' when 'library' then 'Not returned' when 'sbo' then case when p_paid then 'Paid' else 'Unpaid' end
      when 'csc' then initcap(r.value) else coalesce('Grade: ' || to_char(r.mark, 'FM0.00'), 'Incomplete') end,
    case when my_office = 'cashier' then money end, case when my_office = 'cashier' then 0 end,
    case when my_office = 'dean' then p_units end, case when my_office = 'dean' then r.mark end
  from (select distinct on (x.id) x.id, x.value, case when my_office = 'dean' then nullif(btrim(x.value), '')::numeric end as mark
        from jsonb_to_recordset(p_rows) x (id text, value text) order by x.id) r
  where not exists (select 1 from public.office_records o where o.office = my_office and o.student_id = r.id and o.semester = private.current_semester()
    and lower(o.title) = lower(new_title) and (my_office in ('cashier', 'dean') or o.info = new_info));
  get diagnostics added = row_count;

  if added > 0 then
    perform private.log('record', 'Added ' || new_title || case my_office when 'cashier' then ', PHP ' || to_char(money, 'FM999,990.00') when 'dean' then '' else ', ' || new_info end
      || case when jsonb_array_length(p_rows) = 1 then '' else ' for ' || added || case added when 1 then ' student' else ' students' end end,
      case when jsonb_array_length(p_rows) = 1 then p_rows -> 0 ->> 'id' end);
  end if;
  return added;
end $$;

-- For records added by mistake. The activity log keeps what was removed.
create function public.remove_record(p_record bigint) returns void language plpgsql security definer set search_path = '' as $$
declare
  my_office text := private.my_office();
  old public.office_records;
begin
  select * into old from public.office_records where id = p_record and office = my_office for update;
  if old.id is null then raise exception 'This record was not found.'; end if;
  if old.paid > 0 then raise exception 'This fee already has a payment, so it cannot be removed.'; end if;
  delete from public.office_records where id = p_record;
end $$;

revoke execute on function public.add_records(text, date, numeric, int, boolean, jsonb), public.remove_record(bigint) from public, anon;
grant execute on function public.add_records(text, date, numeric, int, boolean, jsonb), public.remove_record(bigint) to authenticated;

notify pgrst, 'reload schema';

commit;

select 'The record forms are ready.' as result;
