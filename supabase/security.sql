-- E-Clearance: limits that slow down password guessing and too many requests.
-- Run this after setup.sql, mis.sql, records.sql and students.sql. It is safe to run again, and it keeps your data.

begin;

-- ---------- wrong passwords ----------

create table if not exists private.password_tries (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default clock_timestamp()
);
create index if not exists password_tries_user on private.password_tries (user_id, at);
alter table private.password_tries enable row level security;
revoke all on private.password_tries from public, anon, authenticated;

-- Five wrong tries in 15 minutes stop more tries. Supabase limits the sign in page by itself.
-- This answers with a message and not an exception, because an exception would also undo the count.
drop function if exists public.change_my_password(text, text);
create function public.change_my_password(p_current text, p_new text) returns text language plpgsql security definer set search_path = '' as $$
declare saved text; wrong int;
begin
  if private.my_portal() is null then raise exception 'You are signed out. Sign in again.'; end if;
  perform pg_advisory_xact_lock(hashtext('password ' || auth.uid()));
  delete from private.password_tries where user_id = auth.uid() and at < clock_timestamp() - interval '15 minutes';
  select count(*) into wrong from private.password_tries where user_id = auth.uid();
  if wrong >= 5 then return 'Too many wrong tries. Wait 15 minutes, then try again.'; end if;

  select encrypted_password into saved from auth.users where id = auth.uid();
  if saved is distinct from extensions.crypt(coalesce(p_current, ''), saved) then
    insert into private.password_tries (user_id) values (auth.uid());
    if wrong = 4 then perform private.log('account', 'Typed a wrong current password 5 times', private.my_student_id()); end if;
    return 'The current password is not correct.';
  end if;
  if length(coalesce(p_new, '')) < 8 then raise exception 'Use a new password with 8 or more characters.'; end if;
  if octet_length(p_new) > 72 then raise exception 'Use a shorter password.'; end if;
  if p_new = p_current then raise exception 'Choose a password that is different from the current one.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), updated_at = now() where id = auth.uid();
  update public.accounts set must_change = false where user_id = auth.uid();
  delete from private.password_tries where user_id = auth.uid();
  perform private.log('account', 'Changed their own password', private.my_student_id());
  return null;
end $$;
revoke execute on function public.change_my_password(text, text) from public, anon;
grant execute on function public.change_my_password(text, text) to authenticated;

-- ---------- student requests ----------

-- At most 20 requests from one student in 24 hours, also when they cancel and send again.
create or replace function private.limit_requests() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.student_requests where student_id = new.student_id and sent_at > clock_timestamp() - interval '24 hours') >= 20 then
    raise exception 'You sent 20 requests today. Try again tomorrow.';
  end if;
  return new;
end $$;
revoke execute on function private.limit_requests() from public, anon, authenticated;
drop trigger if exists limit_requests on public.student_requests;
create trigger limit_requests before insert on public.student_requests for each row execute function private.limit_requests();

commit;

notify pgrst, 'reload schema';
select 'The security limits are ready.' as result;
