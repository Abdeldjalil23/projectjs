-- SONACARE — retire les données de démonstration chargées par supabase/seed/demo_data.sql.
--
-- À exécuter dans le « SQL Editor » de Supabase (le fichier entier), avant d'enregistrer de vraies
-- personnes. Ce qui est retiré :
--   * les bénéficiaires de démonstration (source = 'demo', matricules DEMO-…) et tout ce qui les
--     concerne : dossiers, visites, rendez-vous, consultations, documents, prises en charge, dossiers
--     sociaux, participations, accès à l'application des travailleurs ;
--   * les comptes demo.* du personnel et leurs messages ;
--   * les structures, médicaments, médecins conventionnés, programmes et ressources créés par la
--     démonstration (un médecin conventionné déjà utilisé par une vraie demande est gardé) ;
--   * leurs traces dans le journal d'audit.
-- Les compteurs de numéros (ORD-…, CM-…, PEC-…, SOC-…) reprennent après le dernier numéro encore
-- utilisé : sans autre donnée, la prochaine ordonnance sera ORD-AAAA-00001.
-- Rien d'autre n'est touché. Le fichier peut être relancé sans risque.

do $remove$
declare
  v_people uuid[];
  v_staff  uuid[];
  v_marked boolean := to_regnamespace('demo') is not null;
begin
  select coalesce(array_agg(id), '{}') into v_people from public.beneficiaries where source = 'demo';
  select coalesce(array_agg(id), '{}') into v_staff from public.profiles where staff_id like 'demo.%';
  if v_marked then
    v_staff := v_staff || coalesce((select array_agg(id) from demo.records where kind = 'staff'), '{}');
  end if;
  if cardinality(v_people) = 0 and cardinality(v_staff) = 0 and not v_marked then
    raise notice 'Aucune donnée de démonstration.';
    return;
  end if;

  -- Everything that goes, kept to clear the audit log afterwards.
  create temporary table demo_gone (id text primary key) on commit drop;
  insert into demo_gone select unnest(v_people)::text on conflict do nothing;
  insert into demo_gone select unnest(v_staff)::text on conflict do nothing;
  insert into demo_gone select id::text from public.consultations where beneficiary_id = any (v_people) on conflict do nothing;
  insert into demo_gone select id::text from public.social_cases where beneficiary_id = any (v_people) on conflict do nothing;
  if v_marked then
    insert into demo_gone select id::text from demo.records on conflict do nothing;
  end if;

  -- The app accounts of the demo workers, if the app was activated (their notifications follow).
  delete from auth.users where id in (select user_id from public.worker_accounts where beneficiary_id = any (v_people));
  delete from public.worker_invitations where beneficiary_id = any (v_people);

  -- Social service.
  delete from public.social_programme_participants
   where beneficiary_id = any (v_people)
      or (v_marked and programme_id in (select id from demo.records where kind = 'social_programmes'));
  if v_marked then
    delete from public.social_programmes where id in (select id from demo.records where kind = 'social_programmes');
    delete from public.social_resources where id in (select id from demo.records where kind = 'social_resources');
  end if;
  delete from public.social_case_notes where case_id in (select id from public.social_cases where beneficiary_id = any (v_people));
  delete from public.social_cases where beneficiary_id = any (v_people);

  -- Medical data of the demo people (the acts follow their consultation).
  delete from public.chronic_conditions where beneficiary_id = any (v_people);
  delete from public.documents where beneficiary_id = any (v_people);
  delete from public.consultations where beneficiary_id = any (v_people);
  delete from public.appointments where beneficiary_id = any (v_people);
  delete from public.visit_appointments where beneficiary_id = any (v_people);
  delete from public.visits where beneficiary_id = any (v_people);
  delete from public.care_requests where beneficiary_id = any (v_people);
  delete from public.medical_history where beneficiary_id = any (v_people);
  delete from public.vaccinations where beneficiary_id = any (v_people);
  delete from public.occupational_positions where beneficiary_id = any (v_people);
  delete from public.medical_records where beneficiary_id = any (v_people);

  -- The people: dependents before the workers they depend on.
  delete from public.beneficiaries where id = any (v_people) and holder_id is not null;
  delete from public.beneficiaries where id = any (v_people);

  -- Reference rows made for the demonstration.
  if v_marked then
    delete from public.medicine_movements where medicine_id in (select id from demo.records where kind = 'medicines');
    delete from public.medicines where id in (select id from demo.records where kind = 'medicines');
    delete from public.contracted_doctors d
     where d.id in (select id from demo.records where kind = 'contracted_doctors')
       and not exists (select 1 from public.care_requests r where r.contracted_doctor_id = d.id);
    delete from public.structures where id in (select id from demo.records where kind = 'structures');
  end if;

  -- The demo staff accounts; their messages and profiles follow.
  delete from auth.users where id = any (v_staff);

  -- Numbers start again after the last one still in use.
  update public.document_counters c
     set last_number = coalesce((select max(split_part(d.serial, '-', 3)::integer) from public.documents d
                                  where d.doc_type = c.doc_type and split_part(d.serial, '-', 2)::integer = c.year), 0)
   where c.doc_type in ('consultation_report', 'prescription', 'referral', 'lab_request', 'imaging_request', 'evacuation', 'medical_certificate');
  update public.document_counters c
     set last_number = coalesce((select max(split_part(r.number, '-', 3)::integer) from public.care_requests r
                                  where split_part(r.number, '-', 2)::integer = c.year), 0)
   where c.doc_type = 'care_request';
  update public.document_counters c
     set last_number = coalesce((select max(split_part(s.number, '-', 3)::integer) from public.social_cases s
                                  where split_part(s.number, '-', 2)::integer = c.year), 0)
   where c.doc_type = 'social_case';
  delete from public.document_counters where last_number = 0;

  -- The trail of the demonstration in the audit log, the deletions above included.
  delete from public.audit_log a
   where a.record_id in (select id from demo_gone)
      or coalesce(a.new_data, a.old_data) ->> 'beneficiary_id' in (select id from demo_gone)
      or coalesce(a.new_data, a.old_data) ->> 'consultation_id' in (select id from demo_gone)
      or coalesce(a.new_data, a.old_data) ->> 'case_id' in (select id from demo_gone)
      or coalesce(a.new_data, a.old_data) ->> 'programme_id' in (select id from demo_gone)
      or coalesce(a.new_data, a.old_data) ->> 'medicine_id' in (select id from demo_gone);

  drop schema if exists demo cascade;
end
$remove$;

select count(*) filter (where source = 'demo') as "Bénéficiaires de démonstration restants",
       (select count(*) from public.profiles where staff_id like 'demo.%') as "Comptes demo.* restants"
  from public.beneficiaries;
