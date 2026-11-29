-- MedSuite: the work structures followed by the centre and their occupational health indicators, back
-- from the first version of the platform, where the page showed made-up medical centres and an empty
-- map.
--
--   structures            The reference list of the structures (directions, regions, bases, sites…)
--                         with their place on the map. A beneficiary's "unit" is free text, written
--                         by hand or imported: each structure lists the other spellings found in
--                         the files (aliases), so that all its workers are counted with it.
--   structure_overview()  For each structure: the workforce followed, the periodic visits of the
--                         last twelve months, the fitness restrictions in force and the work
--                         accidents of the last twelve months; and the units no structure matches.
--
-- Rules
--   * Counts only leave structure_overview(): no name, no diagnosis. It needs reports.read, like the
--     activity reports.
--   * The list itself says nothing about anyone: every signed-in account reads it; catalogues.manage
--     edits it. A name or a spelling belongs to one structure only.

create table public.structures (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 150),
  kind        text not null default 'site' check (kind in ('direction', 'region', 'base', 'site', 'other')),
  wilaya      text check (wilaya is null or length(wilaya) <= 80),
  -- The place on the map: in Algeria, or nothing.
  latitude    numeric(8, 5) check (latitude between 18.9 and 37.2),
  longitude   numeric(8, 5) check (longitude between -8.7 and 12.0),
  address     text check (address is null or length(address) <= 300),
  phone       text check (phone is null or length(phone) <= 60),
  -- Other spellings of the unit in the beneficiaries' files.
  aliases     text[] not null default '{}' check (cardinality(aliases) <= 30),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  check ((latitude is null) = (longitude is null))
);

create unique index structures_name_key on public.structures (lower(trim(name)));

-- Trimmed texts; spellings without blanks or repeats; a name or a spelling used by one structure only.
create function public.prepare_structure()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keys text[];
  v_other text;
begin
  new.name := trim(new.name);
  new.wilaya := nullif(trim(new.wilaya), '');
  new.address := nullif(trim(new.address), '');
  new.phone := nullif(trim(new.phone), '');
  select coalesce(array_agg(distinct a order by a), '{}')
    into new.aliases
    from (select trim(x) as a from unnest(new.aliases) x) s
   where a <> '' and lower(a) <> lower(new.name);
  if cardinality(new.aliases) > 30 then
    raise exception 'Too many other spellings' using errcode = '23514';
  end if;

  v_keys := array_append((select coalesce(array_agg(lower(a)), '{}') from unnest(new.aliases) a), lower(new.name));
  select s.name into v_other
    from public.structures s
   where s.id <> new.id
     and (lower(trim(s.name)) = any (v_keys) or exists (select 1 from unnest(s.aliases) a where lower(a) = any (v_keys)))
   limit 1;
  if v_other is not null then
    raise exception 'Name already used by the structure %', v_other using errcode = '23505';
  end if;

  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

create trigger structures_prepare before insert or update on public.structures
  for each row execute function public.prepare_structure();
create trigger audit_structures after insert or update or delete on public.structures
  for each row execute function public.audit_row_change();

alter table public.structures enable row level security;

create policy structures_read on public.structures
  for select to authenticated using (true);
create policy structures_write on public.structures
  for all to authenticated
  using (public.has_permission('catalogues.manage'))
  with check (public.has_permission('catalogues.manage'));

revoke all on public.structures from anon, authenticated;
grant select on public.structures to authenticated;
grant insert (name, kind, wilaya, latitude, longitude, address, phone, aliases, active) on public.structures to authenticated;
grant update (name, kind, wilaya, latitude, longitude, address, phone, aliases, active) on public.structures to authenticated;
grant delete on public.structures to authenticated;

revoke execute on function public.prepare_structure() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Indicators by structure (counts only, reports.read)
-- ---------------------------------------------------------------------------

create function public.structure_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public.algiers_today();
begin
  if not public.has_permission('reports.read') then
    raise exception 'Not allowed to read reports' using errcode = '42501';
  end if;

  return (
    with workers as (
      -- Active workers followed by occupational medicine: Sonatrach agents and contractors' workers.
      select b.id, b.category, nullif(trim(b.unit), '') as unit, lower(nullif(trim(b.unit), '')) as unit_key
        from public.beneficiaries b
       where b.active and b.category in ('agent', 'contractor_agent')
    ), spellings as (
      select s.id as structure_id, lower(trim(s.name)) as key from public.structures s
      union
      select s.id, lower(a) from public.structures s, unnest(s.aliases) a
    ), matched as (
      select w.*, sp.structure_id
        from workers w
        left join spellings sp on sp.key = w.unit_key
    ), periodic as (
      select v.beneficiary_id
        from public.visits v
       where v.visit_type = 'periodic' and v.visit_date > v_today - 365
       group by v.beneficiary_id
    ), decision as (
      -- The fitness decision in force: that of the last concluded visit.
      select distinct on (v.beneficiary_id) v.beneficiary_id, v.decision, v.unfit_until
        from public.visits v
       where v.decision is not null
       order by v.beneficiary_id, v.visit_date desc, v.created_at desc
    ), accidents as (
      select h.beneficiary_id, count(*) as n
        from public.medical_history h
       where h.kind = 'work_accident' and h.event_date > v_today - 365
       group by h.beneficiary_id
    ), figures as (
      select m.structure_id,
             count(*) as workforce,
             count(*) filter (where m.category = 'agent') as agents,
             count(*) filter (where m.category = 'contractor_agent') as contractors,
             count(p.beneficiary_id) as examined,
             count(*) filter (where d.decision = 'temporarily_unfit' and (d.unfit_until is null or d.unfit_until >= v_today)) as unfit_temporary,
             count(*) filter (where d.decision = 'permanently_unfit') as unfit_permanent,
             count(*) filter (where d.decision = 'fit_with_reservations') as reservations,
             coalesce(sum(a.n), 0) as accidents
        from matched m
        left join periodic p on p.beneficiary_id = m.id
        left join decision d on d.beneficiary_id = m.id
        left join accidents a on a.beneficiary_id = m.id
       group by m.structure_id
    )
    select jsonb_build_object(
      'as_of', v_today,
      'structures', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', s.id, 'workforce', coalesce(f.workforce, 0), 'agents', coalesce(f.agents, 0),
                 'contractors', coalesce(f.contractors, 0), 'examined', coalesce(f.examined, 0),
                 'unfit_temporary', coalesce(f.unfit_temporary, 0), 'unfit_permanent', coalesce(f.unfit_permanent, 0),
                 'reservations', coalesce(f.reservations, 0), 'accidents', coalesce(f.accidents, 0)))
          from public.structures s
          left join figures f on f.structure_id = s.id), '[]'::jsonb),
      -- Units written in the files that no structure matches (the first spelling met is shown).
      'unmatched', coalesce((
        select jsonb_agg(jsonb_build_object('unit', unit, 'workforce', n) order by n desc, unit)
          from (select min(unit) as unit, count(*) as n
                  from matched
                 where structure_id is null and unit_key is not null
                 group by unit_key) u), '[]'::jsonb),
      'without_unit', (select count(*) from workers where unit_key is null),
      'all', (select jsonb_build_object(
                'workforce', count(*), 'examined', count(p.beneficiary_id))
                from workers w left join periodic p on p.beneficiary_id = w.id)
    )
  );
end;
$$;

revoke execute on function public.structure_overview() from public, anon;
grant execute on function public.structure_overview() to authenticated;
