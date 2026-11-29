-- MedSuite: messages between staff accounts, back from the first version of the platform, where the
-- page showed made-up conversations.
--
-- Rules
--   * A message is read only by its sender and its recipient. Nobody else sees it, administrators
--     included, and its text is not copied into the audit log: it is correspondence between
--     colleagues, readable by the administration there.
--   * Medical details stay in the patient file; the page reminds staff of it.
--   * Sending needs messages.use, for the sender and for the recipient (an active staff account).
--     Worker accounts have no staff profile and are never reached.
--   * A message is never changed or deleted. The recipient marks it read.

insert into public.permissions (code, module, description, is_medical) values
  ('messages.use', 'messages', 'Send and receive messages between staff accounts', false)
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
 where r.code in ('admin', 'doctor', 'nurse', 'dentist', 'psychologist', 'social_worker')
   and p.code = 'messages.use'
on conflict do nothing;

create table public.staff_messages (
  id            uuid primary key default gen_random_uuid(),
  sender_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient_id  uuid not null references public.profiles(id) on delete cascade,
  body          text not null check (length(trim(body)) between 1 and 4000),
  created_at    timestamptz not null default now(),
  read_at       timestamptz,
  check (sender_id <> recipient_id)
);

create index staff_messages_recipient_idx on public.staff_messages (recipient_id, read_at, created_at desc);
create index staff_messages_sender_idx on public.staff_messages (sender_id, created_at desc);

-- Whether an account may send and receive messages: an active staff account with messages.use.
create function public.messaging_allowed(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles p
      join public.role_permissions rp on rp.role_id = p.role_id
      join public.permissions perm on perm.id = rp.permission_id
     where p.id = p_profile and p.active and perm.code = 'messages.use');
$$;

-- A new message: sent by the account signed in, now, unread, to someone who may receive it.
create function public.prepare_staff_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.sender_id := auth.uid();
  new.body := trim(new.body);
  new.created_at := now();
  new.read_at := null;
  if new.recipient_id = new.sender_id then
    raise exception 'A message goes to someone else' using errcode = '23514';
  end if;
  if not public.messaging_allowed(new.recipient_id) then
    raise exception 'This account cannot receive messages' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger staff_messages_prepare before insert on public.staff_messages
  for each row execute function public.prepare_staff_message();

-- No audit trigger on purpose: the audit log would copy the text of private messages.

alter table public.staff_messages enable row level security;

create policy staff_messages_read on public.staff_messages
  for select to authenticated
  using (public.has_permission('messages.use') and (sender_id = auth.uid() or recipient_id = auth.uid()));
create policy staff_messages_send on public.staff_messages
  for insert to authenticated
  with check (public.has_permission('messages.use') and sender_id = auth.uid());

revoke all on public.staff_messages from anon, authenticated;
grant select on public.staff_messages to authenticated;
grant insert (recipient_id, body) on public.staff_messages to authenticated;

-- The colleagues one can write to: active staff accounts with messages.use, oneself excepted.
-- Profiles are otherwise hidden from other accounts: only the name, role and specialty leave here.
create function public.message_contacts()
returns table (id uuid, full_name text, role_code text, specialty text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_permission('messages.use') then
    raise exception 'Not allowed to use messages' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, r.code, p.specialty
      from public.profiles p
      join public.roles r on r.id = p.role_id
     where p.id <> auth.uid()
       and public.messaging_allowed(p.id)
     order by p.full_name;
end;
$$;

-- The conversations of the account signed in: with whom, the last message and its time, and how
-- many messages from them are unread. Names of accounts closed since are kept.
create function public.message_threads()
returns table (other_id uuid, full_name text, role_code text, active boolean, last_body text, last_at timestamptz,
               last_from_me boolean, unread bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_permission('messages.use') then
    raise exception 'Not allowed to use messages' using errcode = '42501';
  end if;
  return query
    with mine as (
      select m.*, case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end as other
        from public.staff_messages m
       where m.sender_id = auth.uid() or m.recipient_id = auth.uid()
    ), last as (
      select distinct on (other) other, body, created_at, sender_id = auth.uid() as from_me
        from mine
       order by other, created_at desc
    ), counts as (
      select other, count(*) filter (where recipient_id = auth.uid() and read_at is null) as n
        from mine
       group by other
    )
    select l.other, p.full_name, r.code, coalesce(p.active, false), left(l.body, 160), l.created_at, l.from_me, c.n
      from last l
      join counts c using (other)
      left join public.profiles p on p.id = l.other
      left join public.roles r on r.id = p.role_id
     order by l.created_at desc;
end;
$$;

-- Marks as read the messages received from one colleague; returns how many were unread.
create function public.mark_messages_read(p_from uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if not public.has_permission('messages.use') then
    raise exception 'Not allowed to use messages' using errcode = '42501';
  end if;
  update public.staff_messages
     set read_at = now()
   where recipient_id = auth.uid() and sender_id = p_from and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.messaging_allowed(uuid) from public, anon, authenticated;
revoke execute on function public.prepare_staff_message() from public, anon, authenticated;
revoke execute on function public.message_contacts() from public, anon;
revoke execute on function public.message_threads() from public, anon;
revoke execute on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.message_contacts() to authenticated;
grant execute on function public.message_threads() to authenticated;
grant execute on function public.mark_messages_read(uuid) to authenticated;
