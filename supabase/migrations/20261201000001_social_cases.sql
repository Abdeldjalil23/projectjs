-- MedSuite: the social worker's case files (dossiers d'accompagnement social). A case is opened
-- for a beneficiary with a category (financial difficulty, housing, family, illness or
-- disability…), followed by dated notes (interviews, home visits, calls, referrals, aid given) and
-- closed with an outcome.
--
-- Social files are confidential like medical ones: only accounts with social_cases.read see them
-- (the social worker by default; neither the administration nor the doctors). Writing needs
-- social_cases.write. Notes are never changed or deleted once written: a correction is a new note.
-- Every change is written to the audit log.

create table public.social_cases (
  id              uuid primary key default gen_random_uuid(),
  -- SOC-2026-00001, given by the server.
  number          text not null unique,
  beneficiary_id  uuid not null references public.beneficiaries(id) on delete restrict,
  category        text not null check (category in
                    ('financial', 'housing', 'family', 'health', 'disability', 'bereavement', 'work', 'addiction', 'other')),
  priority        text not null default 'normal' check (priority in ('normal', 'urgent')),
  status          text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  opened_on       date not null default public.algiers_today(),
  -- The situation, in the social worker's words.
  summary         text not null check (length(trim(summary)) between 3 and 4000),
  closed_on       date,
  outcome         text check (outcome is null or length(trim(outcome)) between 3 and 2000),
  worker_name     text default public.current_staff_name() check (length(worker_name) <= 200),
  created_at      timestamptz not null default now(),
  created_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid(),
  check ((status = 'closed') = (closed_on is not null)),
  check (status <> 'closed' or outcome is not null)
);

create index social_cases_status_idx on public.social_cases (status, opened_on desc);
create index social_cases_beneficiary_idx on public.social_cases (beneficiary_id, opened_on desc);

create table public.social_case_notes (
  id          uuid primary key default gen_random_uuid(),
  case_id     uuid not null references public.social_cases(id) on delete restrict,
  note_date   date not null default public.algiers_today(),
  kind        text not null default 'interview' check (kind in ('interview', 'home_visit', 'call', 'referral', 'aid', 'other')),
  note        text not null check (length(trim(note)) between 2 and 4000),
  author_name text default public.current_staff_name() check (length(author_name) <= 200),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);

create index social_case_notes_case_idx on public.social_case_notes (case_id, note_date desc, created_at desc);

-- A new case: the server gives the number and its author, and opens it.
create function public.prepare_social_case()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year   smallint := extract(year from public.algiers_today());
  v_number integer;
begin
  if not exists (select 1 from public.beneficiaries where id = new.beneficiary_id and active) then
    raise exception 'This beneficiary is not active' using errcode = '23514';
  end if;

  insert into public.document_counters as c (doc_type, year, last_number)
  values ('social_case', v_year, 1)
  on conflict (doc_type, year) do update set last_number = c.last_number + 1
  returning last_number into v_number;

  new.number := 'SOC-' || v_year || '-' || lpad(v_number::text, 5, '0');
  new.summary := trim(new.summary);
  new.status := 'open';
  new.closed_on := null;
  new.outcome := null;
  if new.opened_on is null or new.opened_on > public.algiers_today() then
    new.opened_on := public.algiers_today();
  end if;
  new.created_at := now();
  new.created_by := coalesce(auth.uid(), new.created_by);
  if auth.uid() is not null then
    new.worker_name := public.current_staff_name();
  end if;
  return new;
end;
$$;

-- A change: the number, the person and the author stay; closing stamps the day, reopening
-- clears it.
create function public.update_social_case()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.number := old.number;
  new.beneficiary_id := old.beneficiary_id;
  new.worker_name := old.worker_name;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  new.summary := trim(new.summary);
  new.outcome := nullif(trim(new.outcome), '');
  if new.status = 'closed' then
    if new.outcome is null then
      raise exception 'Closing a case needs its outcome' using errcode = '23514';
    end if;
    if old.status <> 'closed' or new.closed_on is null then
      new.closed_on := public.algiers_today();
    end if;
  else
    new.closed_on := null;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

create function public.prepare_social_case_note()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.social_cases where id = new.case_id and status = 'closed') then
    raise exception 'This case is closed' using errcode = '55000';
  end if;
  new.note := trim(new.note);
  if new.note_date is null or new.note_date > public.algiers_today() then
    new.note_date := public.algiers_today();
  end if;
  new.created_at := now();
  new.created_by := coalesce(auth.uid(), new.created_by);
  if auth.uid() is not null then
    new.author_name := public.current_staff_name();
  end if;
  -- A note on an open case means it is being followed.
  update public.social_cases set status = 'in_progress' where id = new.case_id and status = 'open';
  return new;
end;
$$;

create trigger social_cases_prepare before insert on public.social_cases
  for each row execute function public.prepare_social_case();
create trigger social_cases_update before update on public.social_cases
  for each row execute function public.update_social_case();
create trigger social_case_notes_prepare before insert on public.social_case_notes
  for each row execute function public.prepare_social_case_note();

create trigger audit_social_cases after insert or update or delete on public.social_cases
  for each row execute function public.audit_row_change();
create trigger audit_social_case_notes after insert or update or delete on public.social_case_notes
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.social_cases enable row level security;
alter table public.social_case_notes enable row level security;

create policy social_cases_read on public.social_cases
  for select to authenticated using (public.has_permission('social_cases.read'));
create policy social_cases_insert on public.social_cases
  for insert to authenticated with check (public.has_permission('social_cases.write'));
create policy social_cases_update on public.social_cases
  for update to authenticated
  using (public.has_permission('social_cases.write'))
  with check (public.has_permission('social_cases.write'));

create policy social_case_notes_read on public.social_case_notes
  for select to authenticated using (public.has_permission('social_cases.read'));
create policy social_case_notes_insert on public.social_case_notes
  for insert to authenticated with check (public.has_permission('social_cases.write'));

-- ---------------------------------------------------------------------------
-- API privileges: no delete, notes are never changed
-- ---------------------------------------------------------------------------

revoke all on public.social_cases, public.social_case_notes from anon, authenticated;
grant select on public.social_cases, public.social_case_notes to authenticated;
grant insert (beneficiary_id, category, priority, opened_on, summary) on public.social_cases to authenticated;
grant update (category, priority, status, summary, outcome) on public.social_cases to authenticated;
grant insert (case_id, note_date, kind, note) on public.social_case_notes to authenticated;

revoke execute on function public.prepare_social_case() from public, anon, authenticated;
revoke execute on function public.update_social_case() from public, anon, authenticated;
revoke execute on function public.prepare_social_case_note() from public, anon, authenticated;
