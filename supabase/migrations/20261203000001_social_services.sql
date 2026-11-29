-- MedSuite: the rest of the social service, back from the first version of the platform and rebuilt
-- on real data.
--
--   social_programmes              Collective actions of the social service: awareness sessions,
--                                  support groups, workshops, solidarity actions, family activities,
--                                  preparation for retirement… with dates, place, audience, capacity.
--   social_programme_participants  Who is registered, who came, and how satisfied they were.
--   social_resources               The library of the service: documents (files in the private
--                                  storage bucket "social-resources"), useful links, and the
--                                  directory of partner bodies to refer people to.
--   social_cases.satisfaction      How satisfied the person was with the support, asked at closing.
--   report_social(from, to)        The activity report of the social service, counts only, next to
--                                  the CMS report and the occupational consolidation.
--
-- Rules
--   * Taking part in a support group says something about a person: participants are seen only with
--     social_programmes.read (the social worker by default), like the case files.
--   * A programme is never deleted: it is cancelled with a reason, and can be restored.
--   * Registration is refused when the programme is full or cancelled, or the person inactive;
--     attendance is recorded once the programme has started; satisfaction only for those who came.
--   * A document's file must be in the storage bucket before its entry is saved.
--   * Every change is written to the audit log.

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.permissions (code, module, description, is_medical) values
  ('social_programmes.read',  'social', 'View social programmes and their participants',      false),
  ('social_programmes.write', 'social', 'Organise social programmes and register participants', false),
  ('social_resources.read',   'social', 'View the resources library of the social service',  false),
  ('social_resources.write',  'social', 'Add and edit resources of the social service',      false)
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
 where r.code = 'social_worker'
   and p.code in ('social_programmes.read', 'social_programmes.write', 'social_resources.read', 'social_resources.write')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Satisfaction at the closing of a case
-- ---------------------------------------------------------------------------

alter table public.social_cases
  add column satisfaction smallint check (satisfaction between 1 and 5);

comment on column public.social_cases.satisfaction is
  'How satisfied the person was with the support, from 1 to 5, asked when the case is closed (optional).';

-- Only a closed case keeps a satisfaction: reopening it clears it.
create function public.check_social_case_satisfaction()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status <> 'closed' then
    new.satisfaction := null;
  end if;
  return new;
end;
$$;

create trigger social_cases_satisfaction before update on public.social_cases
  for each row execute function public.check_social_case_satisfaction();

grant update (satisfaction) on public.social_cases to authenticated;

-- ---------------------------------------------------------------------------
-- Programmes and their participants
-- ---------------------------------------------------------------------------

create table public.social_programmes (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (length(trim(title)) between 3 and 200),
  kind           text not null check (kind in
                   ('awareness', 'support_group', 'workshop', 'solidarity', 'family', 'retirement', 'other')),
  description    text check (description is null or length(description) <= 4000),
  starts_on      date not null,
  -- Empty for an action of one day.
  ends_on        date,
  location       text check (location is null or length(location) <= 200),
  -- Who it is for, in words (workers of a unit, families, retirees…).
  audience       text check (audience is null or length(audience) <= 300),
  capacity       integer check (capacity is null or capacity between 1 and 5000),
  -- Who leads it: the social worker, a psychologist, an association…
  facilitator    text check (facilitator is null or length(facilitator) <= 200),
  cancelled_on   date,
  cancel_reason  text check (cancel_reason is null or length(trim(cancel_reason)) between 3 and 500),
  author_name    text default public.current_staff_name() check (length(author_name) <= 200),
  created_at     timestamptz not null default now(),
  created_by     uuid default auth.uid(),
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid(),
  check (ends_on is null or ends_on >= starts_on),
  check ((cancelled_on is null) = (cancel_reason is null))
);

create index social_programmes_dates_idx on public.social_programmes (starts_on desc);

create table public.social_programme_participants (
  programme_id        uuid not null references public.social_programmes(id) on delete restrict,
  beneficiary_id      uuid not null references public.beneficiaries(id) on delete restrict,
  attendance          text not null default 'registered' check (attendance in ('registered', 'attended', 'absent')),
  satisfaction        smallint check (satisfaction between 1 and 5),
  registered_on       date not null default public.algiers_today(),
  registered_by_name  text default public.current_staff_name() check (length(registered_by_name) <= 200),
  created_at          timestamptz not null default now(),
  created_by          uuid default auth.uid(),
  updated_at          timestamptz not null default now(),
  updated_by          uuid default auth.uid(),
  primary key (programme_id, beneficiary_id),
  check (satisfaction is null or attendance = 'attended')
);

create index social_programme_participants_person_idx on public.social_programme_participants (beneficiary_id);

-- A programme: trimmed texts, its author, and the day of cancelling (cleared when restored). Its
-- capacity cannot go below the people already registered.
create function public.prepare_social_programme()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_registered integer;
begin
  new.title := trim(new.title);
  new.description := nullif(trim(new.description), '');
  new.location := nullif(trim(new.location), '');
  new.audience := nullif(trim(new.audience), '');
  new.facilitator := nullif(trim(new.facilitator), '');
  new.cancel_reason := nullif(trim(new.cancel_reason), '');

  if tg_op = 'INSERT' then
    new.cancel_reason := null;
    new.cancelled_on := null;
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
    if auth.uid() is not null then
      new.author_name := public.current_staff_name();
    end if;
  else
    new.author_name := old.author_name;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    if new.cancel_reason is null then
      new.cancelled_on := null;
    elsif old.cancel_reason is null then
      new.cancelled_on := public.algiers_today();
    else
      new.cancelled_on := old.cancelled_on;
    end if;
    if new.capacity is not null then
      select count(*) into v_registered from public.social_programme_participants where programme_id = new.id;
      if v_registered > new.capacity then
        raise exception 'Capacity below the % people registered', v_registered using errcode = '23514';
      end if;
    end if;
    if new.starts_on > public.algiers_today() and exists (
         select 1 from public.social_programme_participants where programme_id = new.id and attendance <> 'registered') then
      raise exception 'Attendance is already recorded: the programme has started' using errcode = '23514';
    end if;
  end if;

  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

-- A registration or its attendance. The programme row is locked while the places are counted, so
-- two registrations at the same moment cannot both take the last place.
create function public.prepare_social_programme_participant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_programme public.social_programmes%rowtype;
  v_registered integer;
begin
  select * into v_programme from public.social_programmes where id = new.programme_id for update;
  if v_programme.cancel_reason is not null then
    raise exception 'This programme is cancelled' using errcode = '55000';
  end if;

  if tg_op = 'INSERT' then
    if not exists (select 1 from public.beneficiaries where id = new.beneficiary_id and active) then
      raise exception 'This beneficiary is not active' using errcode = '23514';
    end if;
    if v_programme.capacity is not null then
      select count(*) into v_registered from public.social_programme_participants where programme_id = new.programme_id;
      if v_registered >= v_programme.capacity then
        raise exception 'This programme is full' using errcode = '23514';
      end if;
    end if;
    new.registered_on := public.algiers_today();
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
    if auth.uid() is not null then
      new.registered_by_name := public.current_staff_name();
    end if;
  else
    new.programme_id := old.programme_id;
    new.beneficiary_id := old.beneficiary_id;
    new.registered_on := old.registered_on;
    new.registered_by_name := old.registered_by_name;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;

  if new.attendance <> 'registered' and v_programme.starts_on > public.algiers_today() then
    raise exception 'Attendance is recorded once the programme has started' using errcode = '23514';
  end if;
  if new.attendance <> 'attended' then
    new.satisfaction := null;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

create trigger social_programmes_prepare before insert or update on public.social_programmes
  for each row execute function public.prepare_social_programme();
create trigger social_programme_participants_prepare before insert or update on public.social_programme_participants
  for each row execute function public.prepare_social_programme_participant();

create trigger audit_social_programmes after insert or update or delete on public.social_programmes
  for each row execute function public.audit_row_change();
create trigger audit_social_programme_participants after insert or update or delete on public.social_programme_participants
  for each row execute function public.audit_row_change();

-- The programmes with their figures and where they stand today. It reads the tables with the
-- rights of the person asking (security_invoker, Postgres 15 or later as on every Supabase project
-- since 2023): no right, no row.
create view public.social_programme_overview with (security_invoker = true) as
select p.*,
       case
         when p.cancel_reason is not null then 'cancelled'
         when p.starts_on > public.algiers_today() then 'upcoming'
         when coalesce(p.ends_on, p.starts_on) < public.algiers_today() then 'finished'
         else 'ongoing'
       end as state,
       coalesce(x.registered, 0) as registered,
       coalesce(x.attended, 0) as attended,
       coalesce(x.absent, 0) as absent,
       x.satisfaction
  from public.social_programmes p
  left join (select programme_id,
                    count(*) as registered,
                    count(*) filter (where attendance = 'attended') as attended,
                    count(*) filter (where attendance = 'absent') as absent,
                    round(avg(satisfaction), 1) as satisfaction
               from public.social_programme_participants
              group by programme_id) x on x.programme_id = p.id;

-- ---------------------------------------------------------------------------
-- Resources library
-- ---------------------------------------------------------------------------

create table public.social_resources (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('document', 'link', 'contact')),
  title        text not null check (length(trim(title)) between 2 and 200),
  -- The same subjects as the reasons of the case files, to find what helps a case.
  topic        text not null default 'other' check (topic in
                 ('financial', 'housing', 'family', 'health', 'disability', 'bereavement', 'work', 'addiction', 'other')),
  description  text check (description is null or length(description) <= 2000),
  -- A document: its file in the bucket "social-resources".
  file_path    text unique check (file_path is null or file_path ~ '^resources/[0-9a-f-]{36}/[^/]{1,180}$'),
  file_name    text check (file_name is null or length(file_name) between 1 and 180),
  file_size    integer check (file_size is null or file_size between 1 and 10485760),
  mime_type    text check (mime_type is null or length(mime_type) <= 160),
  -- A link, or the website of a partner.
  url          text check (url is null or (length(url) <= 1000 and url ~* '^https?://[^[:space:]/?#]+[^[:space:]]*$')),
  -- A partner body: how to reach it.
  phone        text check (phone is null or length(phone) between 3 and 60),
  email        text check (email is null or (length(email) <= 200 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  address      text check (address is null or length(address) <= 300),
  author_name  text default public.current_staff_name() check (length(author_name) <= 200),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid(),
  check (kind <> 'document' or (file_path is not null and file_name is not null)),
  check (kind = 'document' or (file_path is null and file_name is null and file_size is null and mime_type is null)),
  check (kind <> 'link' or url is not null),
  check (kind = 'contact' or (phone is null and email is null and address is null)),
  check (kind <> 'contact' or coalesce(phone, email, address, url) is not null)
);

create index social_resources_topic_idx on public.social_resources (topic, title);

create function public.prepare_social_resource()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.title := trim(new.title);
  new.description := nullif(trim(new.description), '');
  new.url := nullif(trim(new.url), '');
  new.phone := nullif(trim(new.phone), '');
  new.email := nullif(lower(trim(new.email)), '');
  new.address := nullif(trim(new.address), '');
  if new.kind = 'document' and (tg_op = 'INSERT' or new.file_path is distinct from old.file_path)
     and not exists (select 1 from storage.objects where bucket_id = 'social-resources' and name = new.file_path) then
    raise exception 'The file of this document is not in the storage' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
    if auth.uid() is not null then
      new.author_name := public.current_staff_name();
    end if;
  else
    new.kind := old.kind;
    new.author_name := old.author_name;
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

create trigger social_resources_prepare before insert or update on public.social_resources
  for each row execute function public.prepare_social_resource();
create trigger audit_social_resources after insert or update or delete on public.social_resources
  for each row execute function public.audit_row_change();

-- The private bucket of the documents: 10 MB at most, documents and pictures only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-resources', 'social-resources', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do nothing;

create policy social_resources_files_read on storage.objects
  for select to authenticated
  using (bucket_id = 'social-resources' and public.has_permission('social_resources.read'));
create policy social_resources_files_add on storage.objects
  for insert to authenticated
  with check (bucket_id = 'social-resources' and public.has_permission('social_resources.write'));
create policy social_resources_files_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'social-resources' and public.has_permission('social_resources.write'));

-- ---------------------------------------------------------------------------
-- Row level security and API privileges
-- ---------------------------------------------------------------------------

alter table public.social_programmes enable row level security;
alter table public.social_programme_participants enable row level security;
alter table public.social_resources enable row level security;

create policy social_programmes_read on public.social_programmes
  for select to authenticated using (public.has_permission('social_programmes.read'));
create policy social_programmes_insert on public.social_programmes
  for insert to authenticated with check (public.has_permission('social_programmes.write'));
create policy social_programmes_update on public.social_programmes
  for update to authenticated
  using (public.has_permission('social_programmes.write'))
  with check (public.has_permission('social_programmes.write'));

create policy social_programme_participants_read on public.social_programme_participants
  for select to authenticated using (public.has_permission('social_programmes.read'));
create policy social_programme_participants_write on public.social_programme_participants
  for all to authenticated
  using (public.has_permission('social_programmes.write'))
  with check (public.has_permission('social_programmes.write'));

create policy social_resources_read on public.social_resources
  for select to authenticated using (public.has_permission('social_resources.read'));
create policy social_resources_write on public.social_resources
  for all to authenticated
  using (public.has_permission('social_resources.write'))
  with check (public.has_permission('social_resources.write'));

revoke all on public.social_programmes, public.social_programme_participants, public.social_resources,
  public.social_programme_overview from anon, authenticated;
grant select on public.social_programmes, public.social_programme_participants, public.social_resources,
  public.social_programme_overview to authenticated;

-- Programmes: no delete (cancelled instead).
grant insert (title, kind, description, starts_on, ends_on, location, audience, capacity, facilitator)
  on public.social_programmes to authenticated;
grant update (title, kind, description, starts_on, ends_on, location, audience, capacity, facilitator, cancel_reason)
  on public.social_programmes to authenticated;

grant insert (programme_id, beneficiary_id, attendance) on public.social_programme_participants to authenticated;
grant update (attendance, satisfaction) on public.social_programme_participants to authenticated;
grant delete on public.social_programme_participants to authenticated;

grant insert (kind, title, topic, description, file_path, file_name, file_size, mime_type, url, phone, email, address)
  on public.social_resources to authenticated;
grant update (title, topic, description, file_path, file_name, file_size, mime_type, url, phone, email, address)
  on public.social_resources to authenticated;
grant delete on public.social_resources to authenticated;

revoke execute on function public.check_social_case_satisfaction() from public, anon, authenticated;
revoke execute on function public.prepare_social_programme() from public, anon, authenticated;
revoke execute on function public.prepare_social_programme_participant() from public, anon, authenticated;
revoke execute on function public.prepare_social_resource() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Activity report of the social service (counts only, reports.read)
-- ---------------------------------------------------------------------------

create function public.report_social(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.report_check(p_from, p_to);

  return jsonb_build_object(
    'from', p_from,
    'to', p_to,

    -- The case files over the period.
    'cases', (
      select jsonb_build_object(
        'opened',      count(*) filter (where opened_on between p_from and p_to),
        'urgent',      count(*) filter (where opened_on between p_from and p_to and priority = 'urgent'),
        'closed',      count(*) filter (where closed_on between p_from and p_to),
        -- Followed at some time in the period, and still open at its end.
        'followed',    count(*) filter (where opened_on <= p_to and (closed_on is null or closed_on >= p_from)),
        'persons',     count(distinct beneficiary_id) filter (where opened_on <= p_to and (closed_on is null or closed_on >= p_from)),
        'open_at_end', count(*) filter (where opened_on <= p_to and (closed_on is null or closed_on > p_to)),
        -- Cases closed in the period: length of the support and satisfaction.
        'avg_days',    round(avg(closed_on - opened_on) filter (where closed_on between p_from and p_to)),
        'rated',       count(satisfaction) filter (where closed_on between p_from and p_to),
        'satisfied',   count(*) filter (where closed_on between p_from and p_to and satisfaction >= 4),
        'satisfaction', round(avg(satisfaction) filter (where closed_on between p_from and p_to), 1))
        from public.social_cases),

    -- Cases opened in the period, by reason and category of beneficiary.
    'opened', coalesce((
      select jsonb_agg(jsonb_build_object('reason', reason, 'category', category, 'count', n) order by reason, category)
        from (select c.category as reason, public.report_category(b.category) as category, count(*) as n
                from public.social_cases c
                join public.beneficiaries b on b.id = c.beneficiary_id
               where c.opened_on between p_from and p_to
               group by 1, 2) s), '[]'::jsonb),

    -- Follow-up actions of the period (interviews, home visits, calls, referrals, aid…).
    'actions', coalesce((
      select jsonb_agg(jsonb_build_object('kind', kind, 'category', category, 'count', n) order by kind, category)
        from (select n.kind, public.report_category(b.category) as category, count(*) as n
                from public.social_case_notes n
                join public.social_cases c on c.id = n.case_id
                join public.beneficiaries b on b.id = c.beneficiary_id
               where n.note_date between p_from and p_to
               group by 1, 2) s), '[]'::jsonb),

    -- Programmes held in the period (not cancelled), with their participants.
    'programmes', coalesce((
      select jsonb_agg(jsonb_build_object('kind', kind, 'programmes', programmes, 'registered', registered,
                                          'attended', attended, 'absent', absent, 'rated', rated,
                                          'satisfied', satisfied, 'satisfaction', satisfaction) order by kind)
        from (select p.kind,
                     count(distinct p.id) as programmes,
                     count(x.beneficiary_id) as registered,
                     count(x.beneficiary_id) filter (where x.attendance = 'attended') as attended,
                     count(x.beneficiary_id) filter (where x.attendance = 'absent') as absent,
                     count(x.satisfaction) as rated,
                     count(x.satisfaction) filter (where x.satisfaction >= 4) as satisfied,
                     round(avg(x.satisfaction), 1) as satisfaction
                from public.social_programmes p
                left join public.social_programme_participants x on x.programme_id = p.id
               where p.cancel_reason is null
                 and p.starts_on <= p_to
                 and coalesce(p.ends_on, p.starts_on) >= p_from
               group by p.kind) s), '[]'::jsonb),
    'programmes_cancelled', (
      select count(*) from public.social_programmes
       where cancel_reason is not null and starts_on between p_from and p_to)
  );
end;
$$;

revoke execute on function public.report_social(date, date) from public, anon;
grant execute on function public.report_social(date, date) to authenticated;
