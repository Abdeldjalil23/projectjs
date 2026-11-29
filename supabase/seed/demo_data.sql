-- SONACARE — données de démonstration (fictives) pour voir chaque écran dans tous ses états.
--
-- CE N'EST PAS UNE MIGRATION. À exécuter dans le « SQL Editor » de Supabase (le fichier entier),
-- après toutes les migrations, sur un projet de test ou avant la mise en service. Tout se retire
-- avec supabase/seed/demo_remove.sql, avant d'enregistrer de vraies personnes.
--
-- Ce que le fichier crée (tout est inventé) :
--   * 5 comptes du personnel : demo.medecin, demo.infirmier, demo.dentiste, demo.psy, demo.social.
--     Leur mot de passe est tiré au hasard à chaque exécution et affiché UNE fois dans le résultat :
--     il n'est écrit nulle part ailleurs.
--   * 45 bénéficiaires, matricules DEMO-…, marqués source = 'demo' : agents, ayants droit,
--     retraités, sous-traitants, population locale, un agent inactif.
--   * Dossiers médicaux, antécédents (dont accidents du travail et une intoxication), vaccinations,
--     postes occupés, maladies chroniques ; visites de médecine du travail (aptes, réserves,
--     inaptitudes temporaires et définitives, une visite en cours, retards) et leur planning.
--   * Rendez-vous (aujourd'hui, demain, la semaine prochaine, demandés depuis l'application,
--     honorés, manqués, annulés) ; consultations de médecine générale, soins infirmiers, dentaire
--     et psychologie avec leurs actes ; documents (ordonnances, certificats, orientation, analyses,
--     imagerie, évacuation, compte rendu, un document annulé).
--   * Stock de médicaments avec mouvements (alerte de seuil, péremption proche, produit périmé).
--   * Médecins conventionnés et demandes de prise en charge dans tous les états.
--   * Service social : dossiers (ouverts, suivis, urgents, clôturés avec satisfaction), programmes
--     (terminé, en cours, à venir, complet, annulé) et ressources (liens et partenaires d'exemple).
--   * Messages entre les comptes de démonstration, et un message de bienvenue à chaque compte
--     d'administration existant.
--   * Structures sur la carte, avec une unité « sans structure » à rattacher.
--   * Un code d'activation de l'application des travailleurs pour l'agent DEMO-1001.
--
-- Les dates sont relatives au jour d'exécution : la démonstration est toujours à jour. Les rapports
-- (mois précédent, trimestre, année) et le tableau de bord se remplissent à partir de ces données.
-- Rien n'est modifié dans ce qui existe déjà (comptes, réglages, listes de référence) : les
-- structures, médicaments et médecins déjà présents sous le même nom sont laissés tels quels.

-- Small helpers, gone at the end of the session.
create or replace function pg_temp.demo_b(p_ext text)
returns uuid language plpgsql stable as $$
declare v_id uuid;
begin
  select id into v_id from public.beneficiaries where external_id = p_ext;
  if v_id is null then raise exception 'Demo beneficiary % missing', p_ext; end if;
  return v_id;
end $$;

-- A day and an hour in Algeria's time.
create or replace function pg_temp.demo_at(p_day date, p_time time)
returns timestamptz language sql immutable as $$
  select (p_day + p_time) at time zone 'Africa/Algiers';
$$;

-- What follows is recorded as if this account did it (author names, senders…).
create or replace function pg_temp.demo_as(p_user uuid)
returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
$$;

create or replace function pg_temp.demo_track(p_kind text, p_id uuid)
returns void language plpgsql as $$
begin
  insert into demo.records (kind, id) values (p_kind, p_id) on conflict do nothing;
end $$;

-- A staff account: the existing one with this login, or a new one with the demo password.
create or replace function pg_temp.demo_staff(p_staff text, p_name text, p_role text, p_specialty text, p_password text)
returns uuid language plpgsql as $$
declare
  v_id    uuid;
  v_email text := lower(p_staff) || '@staff.medsuite.local';
begin
  select id into v_id from public.profiles where lower(staff_id) = lower(p_staff);
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
            extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
            '{"provider": "email", "providers": ["email"]}'::jsonb,
            jsonb_build_object('staff_id', p_staff, 'full_name', p_name),
            now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_id::text, v_id,
            jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
            'email', now(), now(), now());
  end if;
  update public.profiles
     set full_name = p_name, specialty = p_specialty, active = true, staff_id = p_staff,
         role_id = (select id from public.roles where code = p_role)
   where id = v_id;
  perform pg_temp.demo_track('staff', v_id);
  return v_id;
end $$;

-- Everything is loaded by one function, which returns the logins to show (the last statement).
create or replace function pg_temp.demo_load()
returns table ("Rôle" text, "Identifiant" text, "Mot de passe / code" text, "Remarque" text)
language plpgsql as $demo$
declare
  v_today    date := public.algiers_today();
  v_password text := 'Demo-' || encode(extensions.gen_random_bytes(5), 'hex');
  v_doctor   uuid;
  v_nurse    uuid;
  v_dentist  uuid;
  v_psy      uuid;
  v_social   uuid;
  v_id       uuid;
  v_c        uuid;
  v_code     text;
  -- Logins created now (an account made beforehand in the app keeps its password).
  v_new      text[];
  v_cancel   uuid;
  v_doc_ids  uuid[] := '{}';
  v_doc_days date[] := '{}';
  r          record;
begin
  -- -------------------------------------------------------------------------
  -- 0. Checks
  -- -------------------------------------------------------------------------
  if to_regclass('public.structures') is null or to_regclass('public.staff_messages') is null
     or to_regclass('public.social_programmes') is null or to_regclass('public.chronic_conditions') is null then
    raise exception 'Exécutez d''abord toutes les migrations (jusqu''à 20261205000001_structures.sql).';
  end if;
  if to_regnamespace('demo') is not null or exists (select 1 from public.beneficiaries where source = 'demo') then
    raise exception 'Les données de démonstration sont déjà chargées. Exécutez supabase/seed/demo_remove.sql avant de les recharger.';
  end if;

  create schema demo;
  comment on schema demo is 'Rows created by supabase/seed/demo_data.sql, removed by demo_remove.sql';
  create table demo.records (kind text not null, id uuid not null, primary key (kind, id));
  create table demo.info (key text primary key, value text);
  -- Not reachable from the app anyway (the schema is not exposed); closed all the same.
  alter table demo.records enable row level security;
  alter table demo.info enable row level security;
  insert into demo.info values ('loaded_at', now()::text);
  revoke all on schema demo from public;

  -- -------------------------------------------------------------------------
  -- 1. Staff accounts
  -- -------------------------------------------------------------------------
  select coalesce(array_agg(x), '{}') into v_new
    from unnest(array['demo.medecin', 'demo.infirmier', 'demo.dentiste', 'demo.psy', 'demo.social']) x
   where not exists (select 1 from public.profiles p where lower(p.staff_id) = x);
  begin
    v_doctor  := pg_temp.demo_staff('demo.medecin',   'Dr Karim Saadi',  'doctor',        'Médecine du travail', v_password);
    v_nurse   := pg_temp.demo_staff('demo.infirmier', 'Yasmine Belaid',  'nurse',         null,                  v_password);
    v_dentist := pg_temp.demo_staff('demo.dentiste',  'Dr Samir Kaci',   'dentist',       'Chirurgie dentaire',  v_password);
    v_psy     := pg_temp.demo_staff('demo.psy',       'Lynda Ouali',     'psychologist',  'Psychologie clinique', v_password);
    v_social  := pg_temp.demo_staff('demo.social',    'Nadia Cherif',    'social_worker', null,                  v_password);
  exception when others then
    raise exception 'Les comptes de démonstration n''ont pas pu être créés (%). Créez-les dans « Comptes du personnel » '
                    '(identifiants demo.medecin, demo.infirmier, demo.dentiste, demo.psy, demo.social) puis relancez ce fichier.', sqlerrm;
  end;

  -- -------------------------------------------------------------------------
  -- 2. Beneficiaries (source 'demo', matricules DEMO-…)
  -- -------------------------------------------------------------------------
  perform pg_temp.demo_as(v_doctor);
  for r in select * from (values
    -- Agents de Sonatrach (units written in several ways on purpose: RHBK, haoud berkaoui…)
    ('DEMO-1001', 'agent', 'BENALI',    'Karim',    '1979-03-14', 'M', null, null, 'Sonatrach', 'Région Haoud Berkaoui', true),
    ('DEMO-1002', 'agent', 'HADJ',      'Amina',    '1988-07-02', 'F', null, null, 'Sonatrach', 'Base 24 Février', true),
    ('DEMO-1003', 'agent', 'MEZIANE',   'Yacine',   '1971-11-20', 'M', null, null, 'Sonatrach', 'RHBK', true),
    ('DEMO-1004', 'agent', 'BOUZID',    'Leila',    '1992-01-09', 'F', null, null, 'Sonatrach', 'Champ de Guellala', true),
    ('DEMO-1005', 'agent', 'KACI',      'Sofiane',  '1986-05-30', 'M', null, null, 'Sonatrach', 'Région Haoud Berkaoui', true),
    ('DEMO-1006', 'agent', 'SAIDI',     'Mourad',   '1968-09-17', 'M', null, null, 'Sonatrach', 'DP Hassi Messaoud', true),
    ('DEMO-1007', 'agent', 'OUALI',     'Nesrine',  '1995-04-11', 'F', null, null, 'Sonatrach', 'Base 24 Février', true),
    ('DEMO-1008', 'agent', 'TAHAR',     'Riad',     '1983-12-03', 'M', null, null, 'Sonatrach', 'haoud berkaoui', true),
    ('DEMO-1009', 'agent', 'CHERIF',    'Farid',    '1975-02-26', 'M', null, null, 'Sonatrach', 'Champ de Guellala', true),
    ('DEMO-1010', 'agent', 'BELAID',    'Imane',    '1990-08-21', 'F', null, null, 'Sonatrach', 'Région Haoud Berkaoui', true),
    ('DEMO-1011', 'agent', 'HAMIDI',    'Walid',    '1993-06-15', 'M', null, null, 'Sonatrach', 'Base 24 Février', true),
    ('DEMO-1012', 'agent', 'DJEBBAR',   'Nabil',    '1980-10-08', 'M', null, null, 'Sonatrach', 'Champ de Guellala', true),
    ('DEMO-1013', 'agent', 'MANSOURI',  'Hakim',    '1977-03-27', 'M', null, null, 'Sonatrach', 'Région Haoud Berkaoui', true),
    ('DEMO-1014', 'agent', 'ZERROUKI',  'Asma',     '1985-12-19', 'F', null, null, 'Sonatrach', 'DP Hassi Messaoud', true),
    ('DEMO-1015', 'agent', 'BOUAZIZ',   'Kamel',    '1969-07-05', 'M', null, null, 'Sonatrach', 'Région Haoud Berkaoui', true),
    ('DEMO-1016', 'agent', 'LARBI',     'Sonia',    '1991-02-14', 'F', null, null, 'Sonatrach', 'Chantier Nord', true),
    ('DEMO-1017', 'agent', 'GHERBI',    'Omar',     '1987-09-23', 'M', null, null, 'Sonatrach', 'Chantier Nord', true),
    ('DEMO-1018', 'agent', 'AMRANI',    'Fatiha',   '1982-04-02', 'F', null, null, 'Sonatrach', null, true),
    ('DEMO-1019', 'agent', 'KHELIL',    'Salim',    '1966-01-30', 'M', null, null, 'Sonatrach', 'Base 24 Février', true),
    ('DEMO-1020', 'agent', 'REZKI',     'Hocine',   '1989-11-11', 'M', null, null, 'Sonatrach', 'Champ de Guellala', true),
    ('DEMO-1021', 'agent', 'NAIT',      'Lamia',    '1994-03-08', 'F', null, null, 'Sonatrach', 'Région Haoud Berkaoui', true),
    ('DEMO-1022', 'agent', 'FERHAT',    'Adel',     '1990-06-28', 'M', null, null, 'Sonatrach', 'Base 24 Février', true),
    ('DEMO-1099', 'agent', 'SLIMANI',   'Ali',      '1970-05-16', 'M', null, null, 'Sonatrach', 'Région Haoud Berkaoui', false),
    -- Ayants droit
    ('DEMO-1001-01', 'ayant_droit', 'BENALI',   'Amel',  '1984-06-12', 'F', 'DEMO-1001', 'spouse', null, null, true),
    ('DEMO-1001-02', 'ayant_droit', 'BENALI',   'Sara',  '2015-02-04', 'F', 'DEMO-1001', 'child',  null, null, true),
    ('DEMO-1001-03', 'ayant_droit', 'BENALI',   'Yanis', '2019-09-21', 'M', 'DEMO-1001', 'child',  null, null, true),
    ('DEMO-1002-01', 'ayant_droit', 'TOUATI',   'Rachid','1985-01-25', 'M', 'DEMO-1002', 'spouse', null, null, true),
    ('DEMO-1002-02', 'ayant_droit', 'TOUATI',   'Lina',  '2017-11-30', 'F', 'DEMO-1002', 'child',  null, null, true),
    ('DEMO-1005-01', 'ayant_droit', 'KACI',     'Adam',  '2012-07-18', 'M', 'DEMO-1005', 'child',  null, null, true),
    ('DEMO-1008-01', 'ayant_droit', 'BELHADJ',  'Samia', '1987-03-15', 'F', 'DEMO-1008', 'spouse', null, null, true),
    -- Retraités et leurs ayants droit
    ('DEMO-2001', 'retraite', 'BOUDIAF',  'Mohamed',    '1958-04-10', 'M', null, null, 'Sonatrach', null, true),
    ('DEMO-2002', 'retraite', 'ZITOUNI',  'Abdelkader', '1956-12-01', 'M', null, null, 'Sonatrach', null, true),
    ('DEMO-2003', 'retraite', 'MEKKI',    'Rachida',    '1960-08-22', 'F', null, null, 'Sonatrach', null, true),
    ('DEMO-2004', 'retraite', 'HAMDANI',  'Brahim',     '1955-02-17', 'M', null, null, 'Sonatrach', null, true),
    ('DEMO-2001-01', 'ad_retraite', 'AMRANE', 'Zohra', '1962-05-05', 'F', 'DEMO-2001', 'spouse', null, null, true),
    -- Travailleurs d'entreprises sous-traitantes et un ayant droit
    ('DEMO-3001', 'contractor_agent', 'BOUKHARI', 'Ilyes',  '1991-10-02', 'M', null, null, 'Sahara Forage SARL',    'Champ de Guellala', true),
    ('DEMO-3002', 'contractor_agent', 'TALEB',    'Fouad',  '1986-01-19', 'M', null, null, 'Trans-Sud Logistique',  'Base 24 Février', true),
    ('DEMO-3003', 'contractor_agent', 'GUERFI',   'Nassim', '1995-05-27', 'M', null, null, 'Oasis Restauration',    'Région Haoud Berkaoui', true),
    ('DEMO-3004', 'contractor_agent', 'HADDAD',   'Karima', '1993-09-13', 'F', null, null, 'Oasis Restauration',    'RHBK', true),
    ('DEMO-3005', 'contractor_agent', 'BENSALEM', 'Toufik', '1984-03-04', 'M', null, null, 'Sahara Forage SARL',    'Champ de Guellala', true),
    ('DEMO-3006', 'contractor_agent', 'MAZOUZ',   'Djamel', '1979-12-24', 'M', null, null, 'Trans-Sud Logistique',  'Chantier Nord', true),
    ('DEMO-3001-01', 'contractor_ad', 'BOUKHARI', 'Rayan', '2018-04-14', 'M', 'DEMO-3001', 'child', null, null, true),
    -- Population locale
    ('DEMO-4001', 'local_population', 'SAHRAOUI', 'Hadda',  '1950-06-01', 'F', null, null, null, null, true),
    ('DEMO-4002', 'local_population', 'BELKHEIR', 'Ahmed',  '2014-10-20', 'M', null, null, null, null, true),
    ('DEMO-4003', 'local_population', 'DAOUD',    'Meriem', '1999-01-31', 'F', null, null, null, null, true)
  ) as t(ext, cat, last_name, first_name, birth, sex, holder, relationship, company, unit, active)
  loop
    insert into public.beneficiaries (external_id, source, category, last_name, first_name, birth_date, sex,
                                      holder_id, relationship, company, unit, active, notes)
    values (r.ext, 'demo', r.cat, r.last_name, r.first_name, r.birth::date, r.sex,
            case when r.holder is not null then pg_temp.demo_b(r.holder) end, r.relationship, r.company, r.unit, r.active,
            case when r.ext = 'DEMO-1099' then 'Muté vers une autre région (dossier désactivé).' end);
  end loop;

  -- -------------------------------------------------------------------------
  -- 3. Structures (those not already there)
  -- -------------------------------------------------------------------------
  for r in select * from (values
    ('Région Haoud Berkaoui', 'region',    'Ouargla', 31.85, 5.68, array['RHBK', 'Haoud Berkaoui'], 'Haoud Berkaoui, wilaya d''Ouargla'),
    ('Base 24 Février',       'base',      'Ouargla', 31.70, 5.95, array[]::text[], 'Zone industrielle, Hassi Messaoud'),
    ('Champ de Guellala',     'site',      'Ouargla', 31.96, 5.52, array[]::text[], null),
    ('DP Hassi Messaoud',     'direction', 'Ouargla', null,  null, array[]::text[], 'Hassi Messaoud')
  ) as t(name, kind, wilaya, lat, lon, aliases, address)
  loop
    -- Left out when its name or one of its spellings is already used by a structure.
    if not exists (select 1 from public.structures s
                    where exists (select 1 from unnest(array_append(s.aliases, s.name)) a, unnest(array_append(r.aliases, r.name)) b
                                   where lower(trim(a)) = lower(trim(b)))) then
      insert into public.structures (name, kind, wilaya, latitude, longitude, aliases, address)
      values (r.name, r.kind, r.wilaya, r.lat, r.lon, r.aliases, r.address)
      returning id into v_id;
      perform pg_temp.demo_track('structures', v_id);
    end if;
  end loop;

  -- -------------------------------------------------------------------------
  -- 4. Medical records: general information, positions, history, vaccinations, chronic diseases
  -- -------------------------------------------------------------------------
  for r in select * from (values
    ('DEMO-1001', 'married', 2, 'Universitaire', 'Ingénieur production', 'done',           'O+',  null,                       array[]::text[],            null,                          'former',  'never'),
    ('DEMO-1002', 'married', 1, 'Universitaire', 'Géologue',             'not_applicable', 'A+',  null,                       array[]::text[],            null,                          'never',   'never'),
    ('DEMO-1003', 'married', 3, 'Secondaire',    'Technicien instrumentation', 'done',     'B+',  null,                       array['hypertension'],      'Amlodipine 5 mg, 1 cp/jour',  'current', 'never'),
    ('DEMO-1004', 'single',  0, 'Universitaire', 'Ingénieure HSE',       'not_applicable', 'A-',  null,                       array[]::text[],            null,                          'never',   'never'),
    ('DEMO-1006', 'married', 4, 'Secondaire',    'Chef de quart',        'done',           'O-',  null,                       array['diabetes_t2'],       'Metformine 850 mg × 2/jour',  'former',  'never'),
    ('DEMO-1010', 'married', 0, 'Universitaire', 'Laborantine',          'not_applicable', 'AB+', 'Pénicilline',              array['asthma'],            'Salbutamol à la demande',     'never',   'never'),
    ('DEMO-1012', 'married', 2, 'Secondaire',    'Foreur',               'done',           'A+',  null,                       array[]::text[],            null,                          'current', 'occasional'),
    ('DEMO-1013', 'married', 3, 'Secondaire',    'Mécanicien de maintenance', 'done',      'B-',  null,                       array[]::text[],            null,                          'never',   'never'),
    ('DEMO-1015', 'married', 4, 'Primaire',      'Opérateur de production', 'done',        'O+',  null,                       array['osteoarthritis'],    'Antalgiques à la demande',    'former',  'never'),
    ('DEMO-1019', 'married', 5, 'Secondaire',    'Soudeur qualifié',     'done',           'A+',  null,                       array[]::text[],            null,                          'current', 'never'),
    ('DEMO-2002', 'married', 6, 'Primaire',      'Retraité (exploitation)', 'done',        'B+',  'Aspirine (intolérance)',   array['coronary'],          'Bêtabloquant, antiagrégant',  'former',  'never'),
    ('DEMO-3003', 'single',  0, 'Formation professionnelle', 'Cuisinier', 'deferred',      'O+',  null,                       array[]::text[],            null,                          'never',   'never')
  ) as t(ext, family, children, education, qualification, service, blood, allergies, checklist, treatment, smoking, alcohol)
  loop
    insert into public.medical_records (beneficiary_id, family_status, children_count, education, qualification, national_service,
                                        blood_group, allergies, chronic_conditions, chronic_treatment, smoking, alcohol, chronic_observations)
    values (pg_temp.demo_b(r.ext), r.family, r.children, r.education, r.qualification, r.service,
            r.blood, r.allergies, r.checklist, r.treatment, r.smoking, r.alcohol,
            case when r.ext = 'DEMO-1006' then 'Bon équilibre depuis l''ajustement du traitement. Éducation thérapeutique faite.' end);
  end loop;

  insert into public.occupational_positions (beneficiary_id, start_date, end_date, job_title, risks, nuisances, change_type, change_reason)
  values
    (pg_temp.demo_b('DEMO-1001'), date '2005-09-01', date '2015-12-31', 'Opérateur de production', 'Gaz sous pression, H2S', 'Bruit, chaleur', 'hiring', null),
    (pg_temp.demo_b('DEMO-1001'), date '2016-01-01', null, 'Chef de quart production', 'Gaz sous pression, H2S', 'Bruit, travail posté', 'promotion', 'Promotion interne'),
    (pg_temp.demo_b('DEMO-1013'), date '2004-03-15', null, 'Mécanicien de maintenance', 'Manutention, outils rotatifs', 'Vibrations, bruit', 'hiring', null),
    (pg_temp.demo_b('DEMO-1019'), date '1992-06-01', v_today - 41, 'Soudeur qualifié', 'Travail en hauteur, fumées de soudage', 'Rayonnement, bruit', 'hiring', null),
    (pg_temp.demo_b('DEMO-1019'), v_today - 40, null, 'Magasinier', 'Manutention légère', null, 'medical', 'Inaptitude définitive au travail en hauteur'),
    (pg_temp.demo_b('DEMO-1012'), date '2008-02-01', null, 'Foreur', 'H2S, travail en hauteur, charges', 'Bruit, chaleur, poussières', 'hiring', null),
    (pg_temp.demo_b('DEMO-3001'), date '2021-05-10', null, 'Accrocheur (forage)', 'Travail en hauteur, H2S', 'Bruit, chaleur', 'hiring', null);

  insert into public.medical_history (beneficiary_id, kind, event_date, title, description, details) values
    (pg_temp.demo_b('DEMO-1001'), 'personal', date '2002-06-10', 'Appendicectomie', 'Sans complication.', '{"type": "surgical"}'),
    (pg_temp.demo_b('DEMO-1003'), 'family', null, 'Diabète de type 2', 'Père diabétique depuis l''âge de 50 ans.', '{"relation": "father", "type": "medical"}'),
    (pg_temp.demo_b('DEMO-1010'), 'personal', date '2010-03-01', 'Allergie à la pénicilline', 'Urticaire généralisée.', '{"type": "allergy"}'),
    (pg_temp.demo_b('DEMO-1015'), 'personal', date '2019-11-20', 'Hernie discale L4-L5', 'Traitement médical, kinésithérapie.', '{"type": "medical"}'),
    (pg_temp.demo_b('DEMO-1012'), 'intoxication', v_today - 120, 'Sulfure d''hydrogène (H2S)', 'Prise en charge sur site puis au centre.',
       '{"circumstances": "Fuite lors d’une intervention sur une ligne de collecte", "symptoms": "Céphalées, irritation oculaire", "treatment": "Oxygénothérapie, surveillance 24 h", "sequelae": "Aucune", "declaration_number": "AT-DEMO-014"}'),
    (pg_temp.demo_b('DEMO-1013'), 'work_accident', v_today - 45, 'Fracture de la main gauche', 'Chute d''une pièce lors du démontage d''une pompe.',
       '{"place": "Atelier de maintenance", "care": "Immobilisation plâtrée, rééducation", "days_off": "12", "ipp_percent": "0", "consequences": "Reprise avec restrictions", "declaration_number": "AT-DEMO-019"}'),
    (pg_temp.demo_b('DEMO-3002'), 'work_accident', v_today - 20, 'Entorse de la cheville droite', 'Faux pas en descendant d''un camion.',
       '{"place": "Parc à camions", "care": "Strapping", "days_off": "0", "declaration_number": "AT-DEMO-023"}'),
    (pg_temp.demo_b('DEMO-1009'), 'work_accident', v_today - 400, 'Brûlure superficielle de l''avant-bras', 'Contact avec une conduite chaude.',
       '{"place": "Champ de Guellala", "care": "Pansements", "days_off": "3"}');

  insert into public.vaccinations (beneficiary_id, vaccine, dose, vaccination_date, next_due_date, lot_number, centre, doctor) values
    (pg_temp.demo_b('DEMO-1001'), 'Tétanos (rappel)', 'Rappel', v_today - 1825, v_today + 1825, 'TT-DEMO-11', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-1001'), 'Hépatite B', '3e dose', v_today - 900, null, 'HB-DEMO-03', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-1011'), 'Tétanos', '1re dose', v_today - 21, v_today + 9, 'TT-DEMO-12', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-1013'), 'Tétanos (rappel)', 'Rappel', v_today - 45, v_today + 3605, 'TT-DEMO-13', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-3003'), 'Typhoïde', 'Dose unique', v_today - 14, v_today + 1081, 'TY-DEMO-07', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-3003'), 'Hépatite A', '1re dose', v_today - 14, v_today + 166, 'HA-DEMO-02', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-3004'), 'Typhoïde', 'Dose unique', v_today - 70, v_today + 1025, 'TY-DEMO-08', 'CMS Haoud Berkaoui', 'Dr Karim Saadi'),
    (pg_temp.demo_b('DEMO-1004'), 'Grippe saisonnière', 'Annuelle', v_today - 30, v_today + 335, 'GR-DEMO-26', 'CMS Haoud Berkaoui', 'Yasmine Belaid');

  insert into public.chronic_conditions (beneficiary_id, group_code, disease_code, other_label, diagnosed_on, treatment, follow_up_doctor,
                                         last_follow_up_on, work_restriction, restriction_details, state, notes) values
    (pg_temp.demo_b('DEMO-1003'), 'hypertension', 'hypertension_essential', null, date '2015-04-01', 'Amlodipine 5 mg', 'Dr Rachid Hamdi (cardiologue)', v_today - 60, false, null, 'controlled', 'Tension stable aux trois derniers contrôles.'),
    (pg_temp.demo_b('DEMO-1006'), 'diabetes', 'diabetes_type2', null, date '2018-09-10', 'Metformine 850 mg × 2', 'Dr Karim Saadi', v_today - 28, true, 'Éviter le travail isolé de nuit ; pause pour collation.', 'active', null),
    (pg_temp.demo_b('DEMO-1010'), 'asthma', 'asthma_mild_persistent', null, date '2008-05-20', 'Salbutamol à la demande', null, v_today - 50, false, null, 'controlled', null),
    (pg_temp.demo_b('DEMO-2002'), 'heart', 'heart_coronary', null, date '2021-02-14', 'Bêtabloquant, antiagrégant (stent en 2021)', 'Dr Rachid Hamdi (cardiologue)', v_today - 33, false, null, 'active', null),
    (pg_temp.demo_b('DEMO-1015'), 'other', null, 'Lombalgie chronique', date '2019-11-20', 'Kinésithérapie, antalgiques', null, v_today - 15, true, 'Pas de port de charges de plus de 15 kg.', 'active', null),
    (pg_temp.demo_b('DEMO-1021'), 'thyroid', 'thyroid_hypo', null, date '2020-01-15', 'Lévothyroxine 50 µg', null, v_today - 200, false, null, 'controlled', null);

  -- -------------------------------------------------------------------------
  -- 5. Occupational medicine: the schedule of visits, then the visits
  -- -------------------------------------------------------------------------
  -- Called before their visit (marked done by it), and called for the weeks to come.
  insert into public.visit_appointments (beneficiary_id, visit_type, scheduled_on, notes) values
    (pg_temp.demo_b('DEMO-1004'), 'periodic', v_today - 31, null),
    (pg_temp.demo_b('DEMO-1010'), 'periodic', v_today - 46, null),
    (pg_temp.demo_b('DEMO-1011'), 'hiring',   v_today - 22, 'Nouvelle recrue');

  for r in select * from (values
    -- ext, type, days ago, decision, unfit until (days from today), restrictions, recommended, unsuitable
    ('DEMO-1001', 'periodic', 120, 'fit', null, null, null, null),
    ('DEMO-1002', 'periodic', 200, 'fit', null, null, null, null),
    ('DEMO-1003', 'periodic',  60, 'fit_with_reservations', null, 'Contrôle tensionnel trimestriel', null, null),
    ('DEMO-1004', 'periodic',  30, 'fit', null, null, null, null),
    ('DEMO-1005', 'periodic', 300, 'fit', null, null, null, null),
    ('DEMO-1006', 'periodic',  90, 'fit_with_reservations', null, 'Pas de travail isolé de nuit', null, null),
    ('DEMO-1007', 'periodic', 150, 'fit', null, null, null, null),
    ('DEMO-1008', 'periodic', 380, 'fit', null, null, null, null),
    ('DEMO-1009', 'periodic', 250, 'fit', null, null, null, null),
    ('DEMO-1009', 'on_request', 150, 'temporarily_unfit', -140, 'Repos après coup de chaleur', null, null),
    ('DEMO-1010', 'periodic',  45, 'fit', null, null, null, null),
    ('DEMO-1011', 'hiring',    21, 'fit', null, null, null, null),
    ('DEMO-1012', 'periodic', 100, 'fit', null, null, null, null),
    ('DEMO-1012', 'on_request', 10, 'temporarily_unfit', 20, 'Inapte au poste jusqu''à la fin du traitement', null, null),
    ('DEMO-1013', 'periodic', 200, 'fit', null, null, null, null),
    ('DEMO-1013', 'return_to_work', 25, 'fit_with_reservations', null, 'Pas de port de charges lourdes pendant un mois', null, null),
    ('DEMO-1014', 'periodic', 330, 'fit', null, null, null, null),
    ('DEMO-1015', 'periodic',  70, 'fit_with_reservations', null, 'Pas de port de charges de plus de 15 kg', null, null),
    ('DEMO-1016', 'periodic', 410, 'fit', null, null, null, null),
    ('DEMO-1018', 'periodic', 180, 'fit', null, null, null, null),
    ('DEMO-1019', 'periodic',  40, 'permanently_unfit', null, 'Inapte définitif au travail en hauteur et à la soudure',
                                    'Postes au sol : magasinage, contrôle', 'Travail en hauteur, soudure'),
    ('DEMO-1021', 'periodic', 460, 'fit', null, null, null, null),
    ('DEMO-1022', 'periodic',   0, null, null, null, null, null),
    ('DEMO-3001', 'periodic', 100, 'fit', null, null, null, null),
    ('DEMO-3002', 'periodic', 200, 'fit', null, null, null, null),
    ('DEMO-3003', 'hiring',    14, 'fit', null, null, null, null),
    ('DEMO-3004', 'hiring',    70, 'fit', null, null, null, null),
    ('DEMO-3006', 'periodic', 390, 'fit', null, null, null, null)
  ) as t(ext, type, ago, decision, unfit, restrictions, recommended, unsuitable)
  order by ago desc
  loop
    insert into public.visits (beneficiary_id, visit_type, visit_date, weight_kg, height_cm, pulse, bp_systolic, bp_diastolic, measures,
                               decision, unfit_until, restrictions, recommended_positions, unsuitable_positions, next_visit_date, notes)
    values (pg_temp.demo_b(r.ext), r.type, v_today - r.ago,
            60 + (abs(hashtext(r.ext)::bigint) % 35), 158 + (abs(hashtext(r.ext || 'h')::bigint) % 28), 62 + (abs(hashtext(r.ext || 'p')::bigint) % 25),
            115 + (abs(hashtext(r.ext || 's')::bigint) % 30), 70 + (abs(hashtext(r.ext || 'd')::bigint) % 18),
            jsonb_build_object('vision_far_right', '10/10', 'vision_far_left', case when r.ext in ('DEMO-1015', 'DEMO-2002') then '8/10' else '10/10' end,
                               'vision_near_right', 'P2', 'vision_near_left', 'P2', 'colors', 'normal',
                               'hearing_right', 'Normale', 'hearing_left', case when r.ext = 'DEMO-1012' then 'Baisse légère' else 'Normale' end,
                               'urine_sugar', case when r.ext = 'DEMO-1006' then 'traces' else 'negative' end, 'urine_albumin', 'negative'),
            r.decision, case when r.unfit is not null then v_today + r.unfit end, r.restrictions, r.recommended, r.unsuitable,
            case when r.decision is not null and r.type in ('periodic', 'hiring') then v_today - r.ago + 365 end,
            case when r.decision is null then 'Visite en cours : examens complémentaires attendus.' end);
  end loop;

  -- The schedule from now on: overdue workers called, one missed, one cancelled.
  insert into public.visit_appointments (beneficiary_id, visit_type, scheduled_on, status, reminder_on, notes) values
    (pg_temp.demo_b('DEMO-1020'), 'periodic', v_today + 1, 'scheduled', v_today, 'Jamais vu en visite périodique'),
    (pg_temp.demo_b('DEMO-1008'), 'periodic', v_today + 3, 'scheduled', v_today + 1, null),
    (pg_temp.demo_b('DEMO-1016'), 'periodic', v_today + 5, 'scheduled', v_today + 3, null),
    (pg_temp.demo_b('DEMO-3005'), 'periodic', v_today + 7, 'scheduled', v_today + 5, null),
    (pg_temp.demo_b('DEMO-1014'), 'periodic', v_today + 10, 'scheduled', v_today + 8, null),
    (pg_temp.demo_b('DEMO-1021'), 'periodic', v_today - 5, 'missed', null, 'Absente, à reconvoquer'),
    (pg_temp.demo_b('DEMO-1017'), 'periodic', v_today + 2, 'cancelled', null, 'Reporté à la demande du chef de service');

  -- -------------------------------------------------------------------------
  -- 6. Appointments with a doctor and a time
  -- -------------------------------------------------------------------------
  for r in select * from (values
    -- ext, service, staff, status, day, time, reason, source, preferred day, slot, cancel reason
    ('DEMO-1006', 'nursing',    'nurse',   'scheduled',  0, '08:30', 'Contrôle de glycémie', 'platform', null, null, null),
    ('DEMO-1004', 'general',    'doctor',  'scheduled',  0, '09:00', 'Consultation', 'platform', null, null, null),
    ('DEMO-4001', 'general',    'doctor',  'scheduled',  0, '09:30', 'Renouvellement d''ordonnance', 'platform', null, null, null),
    ('DEMO-1007', 'dental',     'dentist', 'scheduled',  0, '10:00', 'Détartrage', 'platform', null, null, null),
    ('DEMO-1001-02', 'dental',  'dentist', 'scheduled',  0, '11:00', 'Contrôle', 'platform', null, null, null),
    ('DEMO-1016', 'psychology', 'psy',     'scheduled',  0, '14:00', 'Entretien de suivi', 'platform', null, null, null),
    ('DEMO-1010', 'general',    'doctor',  'scheduled',  1, '09:00', 'Suivi', 'platform', null, null, null),
    ('DEMO-3004', 'dental',     'dentist', 'scheduled',  1, '10:30', 'Contrôle', 'platform', null, null, null),
    ('DEMO-1018', 'psychology', 'psy',     'scheduled',  3, '09:00', 'Entretien', 'platform', null, null, null),
    ('DEMO-2002', 'general',    'doctor',  'scheduled',  7, '09:00', 'Suivi', 'platform', null, null, null),
    ('DEMO-1001-03', 'general', null,      'requested', null, null, 'Consultation', 'app', 2, 'morning', null),
    ('DEMO-1002', 'dental',     null,      'requested', null, null, 'Contrôle', 'app', 4, 'afternoon', null),
    ('DEMO-1009', 'general',    'doctor',  'done',      -1, '10:00', 'Consultation', 'platform', null, null, null),
    ('DEMO-1001', 'dental',     'dentist', 'done',      -3, '09:00', 'Soins', 'platform', null, null, null),
    ('DEMO-1017', 'general',    'doctor',  'missed',    -2, '09:00', 'Consultation', 'platform', null, null, null),
    ('DEMO-1014', 'psychology', 'psy',     'cancelled',  1, '14:00', 'Entretien', 'platform', null, null, 'Indisponibilité du psychologue')
  ) as t(ext, service, staff, status, day, at, reason, source, preferred, slot, cancel_reason)
  loop
    insert into public.appointments (beneficiary_id, service, status, starts_at, staff_id, reason, source,
                                     preferred_date, preferred_slot, cancel_reason)
    values (pg_temp.demo_b(r.ext), r.service, r.status,
            case when r.day is not null then pg_temp.demo_at(v_today + r.day, r.at::time) end,
            case r.staff when 'doctor' then v_doctor when 'nurse' then v_nurse when 'dentist' then v_dentist when 'psy' then v_psy end,
            r.reason, r.source, case when r.preferred is not null then v_today + r.preferred end, r.slot, r.cancel_reason);
  end loop;

  -- -------------------------------------------------------------------------
  -- 7. Consultations, acts and documents
  -- -------------------------------------------------------------------------
  -- General medicine (Dr Karim Saadi)
  perform pg_temp.demo_as(v_doctor);
  for r in select * from (values
    ('DEMO-4001',    2, 'care',      'Contrôle de la tension', '{"bp": "150/90", "pulse": "78"}', 'Tension élevée sous traitement', 'HTA déséquilibrée', 'Ajustement du traitement', null),
    ('DEMO-1004',    6, 'care',      'Fièvre, maux de gorge', '{"temperature": "38.4", "pulse": "92"}', 'Gorge érythémateuse', 'Rhinopharyngite', 'Traitement symptomatique', null),
    ('DEMO-4002',    8, 'care',      'Douleur de l''oreille', '{"temperature": "38.1"}', 'Tympan congestif', 'Otite moyenne aiguë', 'Antibiotique 7 jours', null),
    ('DEMO-1009',   12, 'emergency', 'Malaise sur chantier', '{"bp": "95/60", "pulse": "110", "temperature": "39.2"}', 'Déshydratation', 'Coup de chaleur', 'Réhydratation, repos', 2),
    ('DEMO-1015',   15, 'care',      'Douleur lombaire aiguë', '{"bp": "130/80"}', 'Contracture paravertébrale', 'Lombalgie aiguë', 'Anti-inflammatoire, repos', 3),
    ('DEMO-1001-02', 18, 'care',     'Fièvre et angine', '{"temperature": "38.6"}', 'Amygdales érythémateuses', 'Angine', 'Antibiotique 6 jours', null),
    ('DEMO-3002',   20, 'care',      'Douleur de la cheville après un faux pas', '{"pulse": "76"}', 'Œdème latéral', 'Entorse bénigne', 'Strapping, glace', null),
    ('DEMO-1006',   28, 'follow_up', 'Suivi du diabète', '{"glycemia": "1.45", "bp": "135/85"}', 'Bon état général', 'Diabète de type 2 équilibré', 'Poursuite du traitement', null),
    ('DEMO-2002',   33, 'follow_up', 'Suivi cardiologique', '{"bp": "125/75", "pulse": "64"}', 'Pas de douleur thoracique', 'Coronaropathie stable', 'Poursuite du traitement', null),
    ('DEMO-1005-01', 35, 'care',     'Vomissements, diarrhée', '{"temperature": "37.9"}', 'Abdomen souple', 'Gastro-entérite', 'Réhydratation orale', null),
    ('DEMO-1013',   40, 'follow_up', 'Suivi de la fracture de la main', '{}', 'Consolidation en cours', 'Fracture en voie de consolidation', 'Rééducation', null),
    ('DEMO-1010',   50, 'care',      'Gêne respiratoire', '{"spo2": "95", "pulse": "88"}', 'Sibilants discrets', 'Crise d''asthme légère', 'Bronchodilatateur', null),
    ('DEMO-1003',   60, 'follow_up', 'Contrôle tensionnel', '{"bp": "145/92"}', 'Tension limite', 'HTA à surveiller', 'Avis cardiologique', null)
  ) as t(ext, ago, nature, reason, vitals, findings, diagnosis, treatment, stop)
  loop
    insert into public.consultations (beneficiary_id, service, consultation_date, nature, reason, vitals, findings, diagnosis, treatment, work_stoppage_days)
    values (pg_temp.demo_b(r.ext), 'general', v_today - r.ago, r.nature, r.reason, r.vitals::jsonb, r.findings, r.diagnosis, r.treatment, r.stop)
    returning id into v_c;

    -- Documents of some of these consultations.
    if r.ext = 'DEMO-4001' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'prescription', '{"items": [{"medicine": "Amlodipine 10 mg", "dosage": "1 comprimé le matin", "duration": "30 jours"}, {"medicine": "Hydrochlorothiazide 12,5 mg", "dosage": "1 comprimé le matin", "duration": "30 jours"}], "notes": "Contrôle de la tension dans un mois."}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1004' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'prescription', '{"items": [{"medicine": "Paracétamol 1 g", "dosage": "1 comprimé 3 fois par jour", "duration": "5 jours"}, {"medicine": "Pastilles pour la gorge", "dosage": "4 par jour", "duration": "5 jours"}], "notes": ""}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1009' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'medical_certificate', jsonb_build_object('kind', 'sick_leave', 'days', '2', 'from', v_today - r.ago, 'to', v_today - r.ago + 1, 'employer_service', 'Champ de Guellala', 'company', 'Sonatrach'))
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'evacuation', '{"function": "Opérateur", "structure": "Champ de Guellala", "home": "Ouargla", "hospital": "EPH d’Ouargla (exemple)", "specialist": "Urgences", "delay": "Immédiat", "reason": "illness", "other_reason": "", "transport": ["ambulance"], "nurse": "Yasmine Belaid", "assistant": ""}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1015' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'imaging_request', '{"modality": "radiography", "exams": ["Radiographie Rachis Lombaire"], "region": "Rachis lombaire", "indication": "Lombalgie aiguë", "comments": ""}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'medical_certificate', jsonb_build_object('kind', 'sick_leave', 'days', '3', 'from', v_today - r.ago, 'to', v_today - r.ago + 2, 'employer_service', 'Région Haoud Berkaoui', 'company', 'Sonatrach'))
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1006' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'lab_request', '{"scope": "internal", "tests": ["Glycémie à jeun", "Bilan lipidique complet", "Créatinine", "Microalbuminurie"], "other_tests": "HbA1c", "comments": "Bilan de suivi semestriel"}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1013' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'consultation_report', '{"nature": "follow_up", "specialty": "Médecine générale", "diagnosis": "Fracture de la main gauche en voie de consolidation.", "work_stoppage_days": ""}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1003' then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'referral', '{"specialty": "Cardiologie", "recipient": "Dr Rachid Hamdi", "purpose": "opinion", "summary": "Hypertension artérielle traitée, chiffres limites. Merci de votre avis."}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    elsif r.ext = 'DEMO-1010' then
      -- A prescription cancelled (wrong dosage) and the one written instead.
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'prescription', '{"items": [{"medicine": "Salbutamol 100 µg", "dosage": "4 bouffées 4 fois par jour", "duration": "1 mois"}], "notes": ""}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
      v_cancel := v_id;
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'prescription', '{"items": [{"medicine": "Salbutamol 100 µg", "dosage": "2 bouffées en cas de gêne", "duration": "1 mois"}], "notes": "Consulter si plus de 3 prises par jour."}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    end if;
  end loop;

  -- Return to work after the accident (no consultation).
  insert into public.documents (beneficiary_id, doc_type, content) values
    (pg_temp.demo_b('DEMO-1013'), 'medical_certificate', jsonb_build_object('kind', 'return_to_work', 'return_date', v_today - 25, 'accident_date', v_today - 45, 'employer_service', 'Région Haoud Berkaoui', 'company', 'Sonatrach'))
  returning id into v_id;
  v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - 25);

  -- Nursing care (Yasmine Belaid)
  perform pg_temp.demo_as(v_nurse);
  for r in select * from (values
    ('DEMO-1006',  1, 'care',      'Contrôle', '{"glycemia": "1.32", "bp": "130/80"}', array['blood_glucose', 'blood_pressure']),
    ('DEMO-1003',  5, 'care',      'Contrôle tensionnel', '{"bp": "138/86"}', array['blood_pressure', 'ecg']),
    ('DEMO-4001',  9, 'care',      'Injection prescrite', '{}', array['injection_im']),
    ('DEMO-1009', 12, 'emergency', 'Malaise sur chantier', '{"bp": "95/60", "spo2": "94"}', array['infusion', 'oxygen']),
    ('DEMO-3003', 14, 'care',      'Vaccination', '{}', array['vaccination']),
    ('DEMO-3002', 20, 'care',      'Soins de la cheville', '{}', array['dressing_simple']),
    ('DEMO-1013', 30, 'care',      'Ablation des fils', '{}', array['suture_removal']),
    ('DEMO-1013', 42, 'care',      'Pansement de la main', '{}', array['dressing_complex', 'wound_care'])
  ) as t(ext, ago, nature, reason, vitals, acts)
  loop
    insert into public.consultations (beneficiary_id, service, consultation_date, nature, reason, vitals)
    values (pg_temp.demo_b(r.ext), 'nursing', v_today - r.ago, r.nature, r.reason, r.vitals::jsonb)
    returning id into v_c;
    insert into public.consultation_acts (consultation_id, act_code) select v_c, unnest(r.acts);
  end loop;

  -- Dental care (Dr Samir Kaci): the chart of DEMO-1001 and a child's milk teeth.
  perform pg_temp.demo_as(v_dentist);
  for r in select * from (values
    ('DEMO-1001',    60, 'Examen et détartrage', array['dental_exam:', 'scaling:']),
    ('DEMO-1001',    30, 'Carie', array['filling_composite:36', 'dental_xray:36']),
    ('DEMO-1001',    10, 'Douleur dentaire', array['root_canal:46', 'filling_amalgam:46']),
    ('DEMO-1001',     3, 'Dent de sagesse', array['extraction_simple:18']),
    ('DEMO-1007',    90, 'Examen', array['dental_exam:']),
    ('DEMO-3004',    25, 'Dent de sagesse incluse', array['extraction_surgical:38']),
    ('DEMO-1001-02', 20, 'Carie (dent de lait)', array['dental_exam:', 'filling_composite:75']),
    ('DEMO-2003',    45, 'Prothèse', array['prosthesis:']),
    ('DEMO-1012',     8, 'Abcès', array['abscess_drainage:27', 'dental_dressing:27'])
  ) as t(ext, ago, reason, acts)
  loop
    insert into public.consultations (beneficiary_id, service, consultation_date, nature, reason)
    values (pg_temp.demo_b(r.ext), 'dental', v_today - r.ago, 'care', r.reason)
    returning id into v_c;
    insert into public.consultation_acts (consultation_id, act_code, tooth)
    select v_c, split_part(a, ':', 1), nullif(split_part(a, ':', 2), '')::smallint from unnest(r.acts) a;
    if r.ext = 'DEMO-1001' and r.ago = 10 then
      insert into public.documents (beneficiary_id, consultation_id, doc_type, content) values
        (pg_temp.demo_b(r.ext), v_c, 'prescription', '{"items": [{"medicine": "Amoxicilline 1 g", "dosage": "1 comprimé 2 fois par jour", "duration": "7 jours"}, {"medicine": "Ibuprofène 400 mg", "dosage": "1 comprimé 3 fois par jour", "duration": "3 jours"}], "notes": ""}')
      returning id into v_id;
      v_doc_ids := v_doc_ids || v_id; v_doc_days := v_doc_days || (v_today - r.ago);
    end if;
  end loop;

  -- Psychology (Lynda Ouali)
  perform pg_temp.demo_as(v_psy);
  insert into public.consultations (beneficiary_id, service, consultation_date, nature, reason, findings) values
    (pg_temp.demo_b('DEMO-1012'), 'psychology', v_today - 115, 'specific', 'Entretien après l''incident H2S', 'Anxiété réactionnelle, sommeil perturbé.'),
    (pg_temp.demo_b('DEMO-1016'), 'psychology', v_today - 14, 'specific', 'Stress professionnel', 'Charge de travail ressentie comme élevée.'),
    (pg_temp.demo_b('DEMO-1016'), 'psychology', v_today - 4, 'follow_up', 'Entretien de suivi', 'Amélioration, techniques de gestion du stress acquises.'),
    (pg_temp.demo_b('DEMO-1018'), 'psychology', v_today - 30, 'specific', 'Entretien', 'Difficultés familiales, orientation vers le service social.');

  -- Documents are dated the day they are written: those of the past keep the day of their
  -- consultation. The guard against changing a document is set aside for this, then restored.
  alter table public.documents disable trigger documents_guard_update;
  update public.documents d set issued_on = x.issued, created_at = pg_temp.demo_at(x.issued, time '10:00')
    from unnest(v_doc_ids, v_doc_days) as x(id, issued) where d.id = x.id;
  alter table public.documents enable trigger documents_guard_update;
  -- The wrong prescription is cancelled the normal way.
  perform pg_temp.demo_as(v_doctor);
  update public.documents set cancelled_at = now(), cancel_reason = 'Erreur de posologie : ordonnance refaite.'
   where id = v_cancel;

  -- -------------------------------------------------------------------------
  -- 8. Medicines (those not already there) and their movements
  -- -------------------------------------------------------------------------
  perform pg_temp.demo_as(v_nurse);
  for r in select * from (values
    -- name, generic, form, strength, category, unit, threshold, location, prescription, receipt, expiry (days), dispensed, extra
    ('Paracétamol', 'Paracétamol', 'tablet', '500 mg', 'Antalgiques', 'box', 20, 'Armoire A', false, 100, 540, 12, null),
    ('Amoxicilline', 'Amoxicilline', 'tablet', '1 g', 'Antibiotiques', 'box', 10, 'Armoire A', true, 30, 365, 25, null),
    ('Ibuprofène', 'Ibuprofène', 'tablet', '400 mg', 'Anti-inflammatoires', 'box', 10, 'Armoire A', false, 40, 20, 6, null),
    ('Oméprazole', 'Oméprazole', 'capsule', '20 mg', 'Gastro-entérologie', 'box', 5, 'Armoire B', true, 25, 730, 0, null),
    ('Amlodipine', 'Amlodipine', 'tablet', '5 mg', 'Cardiologie', 'box', 5, 'Armoire B', true, 20, 400, 2, null),
    ('Metformine', 'Metformine', 'tablet', '850 mg', 'Diabétologie', 'box', 5, 'Armoire B', true, 30, 420, 4, null),
    ('Salbutamol', 'Salbutamol', 'inhaler', '100 µg', 'Pneumologie', 'unit', 3, 'Armoire B', true, 10, 300, 1, null),
    ('Diclofénac', 'Diclofénac', 'injection', '75 mg/3 ml', 'Anti-inflammatoires', 'ampoule', 10, 'Salle de soins', true, 20, 250, 3, null),
    ('Sérum physiologique', 'Chlorure de sodium', 'infusion', '0,9 % 500 ml', 'Solutés', 'bottle', 10, 'Salle de soins', false, 50, 600, 8, null),
    ('Compresses stériles', null, 'dressing', '10 × 10 cm', 'Pansements', 'box', 20, 'Salle de soins', false, 100, 900, 30, null),
    ('Vitamine B12', 'Cyanocobalamine', 'injection', '1000 µg', 'Vitamines', 'ampoule', 5, 'Salle de soins', true, 10, -60, 0, 'discard'),
    ('Povidone iodée', 'Povidone iodée', 'other', '10 %', 'Antiseptiques', 'bottle', 4, 'Salle de soins', false, 12, 500, 0, 'adjust')
  ) as t(name, generic, form, strength, category, unit, threshold, location, rx, received, expiry, dispensed, extra)
  loop
    if exists (select 1 from public.medicines m
                where lower(trim(m.name)) = lower(r.name) and lower(coalesce(trim(m.strength), '')) = lower(r.strength) and coalesce(m.form, '') = r.form) then
      continue;
    end if;
    insert into public.medicines (name, generic_name, form, strength, category, unit, threshold, location, prescription_required)
    values (r.name, r.generic, r.form, r.strength, r.category, r.unit, r.threshold, r.location, r.rx)
    returning id into v_id;
    perform pg_temp.demo_track('medicines', v_id);
    insert into public.medicine_movements (medicine_id, kind, quantity, movement_date, lot_number, expiry_date, reference)
    values (v_id, 'in', r.received, v_today - 75, 'LOT-DEMO-' || upper(left(r.name, 3)), v_today + r.expiry, 'Bon de livraison BL-DEMO-0412');
    if r.dispensed > 0 then
      insert into public.medicine_movements (medicine_id, kind, quantity, movement_date, reference)
      values (v_id, 'out', r.dispensed, v_today - 10, 'Ordonnances du mois');
    end if;
    if r.extra = 'discard' then
      insert into public.medicine_movements (medicine_id, kind, quantity, movement_date, notes)
      values (v_id, 'discard', 4, v_today - 5, 'Ampoules périmées détruites');
    elsif r.extra = 'adjust' then
      insert into public.medicine_movements (medicine_id, kind, quantity, movement_date, notes)
      values (v_id, 'adjust', -2, v_today - 7, 'Écart constaté à l''inventaire');
    end if;
  end loop;
  if not exists (select 1 from public.medicines where lower(name) = 'sirop antitussif') then
    insert into public.medicines (name, form, strength, category, unit, threshold, active, notes)
    values ('Sirop antitussif', 'syrup', '150 ml', 'Pneumologie', 'bottle', 0, false, 'Plus commandé.')
    returning id into v_id;
    perform pg_temp.demo_track('medicines', v_id);
  end if;

  -- -------------------------------------------------------------------------
  -- 9. Contracted doctors and care coverage requests in every state
  -- -------------------------------------------------------------------------
  for r in select * from (values
    ('Dr Rachid Hamdi (exemple)',          'Cardiologie',          'Cité des 500 logements, Ouargla (exemple)', true),
    ('Dr Samia Belkacem (exemple)',        'Ophtalmologie',        'Centre-ville, Hassi Messaoud (exemple)', true),
    ('Laboratoire Ennour (exemple)',       'Analyses médicales',   'Rue principale, Ouargla (exemple)', true),
    ('Centre d''imagerie El Amel (exemple)', 'Radiologie',         'Hassi Messaoud (exemple)', true),
    ('Dr Mourad Taleb (exemple)',          'Rhumatologie',         null, false)
  ) as t(name, specialty, address, active)
  loop
    insert into public.contracted_doctors (full_name, specialty, address, active, notes)
    values (r.name, r.specialty, r.address, r.active, 'Médecin de démonstration')
    returning id into v_id;
    perform pg_temp.demo_track('contracted_doctors', v_id);
  end loop;

  perform pg_temp.demo_as(v_doctor);
  for r in select * from (values
    -- ext, doctor, prestation, source, state, made (days ago), reviewed (days ago), used (days ago)
    ('DEMO-1003',    'Cardiologie',        'Consultation de cardiologie',        'platform', 'pending',  0, null, null),
    ('DEMO-1001-02', 'Ophtalmologie',      'Examen ophtalmologique',             'app',      'pending',  1, null, null),
    ('DEMO-1006',    'Analyses médicales', 'Bilan sanguin de suivi',             'platform', 'pending',  2, null, null),
    ('DEMO-2002',    'Cardiologie',        'Échographie cardiaque',              'platform', 'approved', 4, 3, null),
    ('DEMO-1013',    'Analyses médicales', 'Bilan biologique',                   'platform', 'approved', 1, 0, null),
    ('DEMO-1015',    'Radiologie',         'Radiographie du rachis lombaire',    'platform', 'used',    14, 13, 5),
    ('DEMO-1004',    'Ophtalmologie',      'Examen ophtalmologique',             'app',      'used',    20, 19, 12),
    ('DEMO-3002',    'Radiologie',         'Radiographie de la cheville',        'platform', 'expired', 35, 33, null),
    ('DEMO-1009',    'Cardiologie',        'Consultation de cardiologie',        'platform', 'refused', 11, 10, null)
  ) as t(ext, specialty, prestation, source, state, made, reviewed, used)
  loop
    perform pg_temp.demo_as(case when r.source = 'app' then null else v_doctor end);
    insert into public.care_requests (beneficiary_id, contracted_doctor_id, prestation, source)
    values (pg_temp.demo_b(r.ext),
            (select d.id from public.contracted_doctors d join demo.records x on x.id = d.id and x.kind = 'contracted_doctors'
              where d.specialty = r.specialty limit 1),
            r.prestation, r.source)
    returning id into v_id;
    -- What the review and the contracted doctor would have done, on their days.
    update public.care_requests set
      created_at = pg_temp.demo_at(v_today - r.made, time '09:15'),
      status = case r.state when 'refused' then 'refused' when 'pending' then 'pending' else 'approved' end,
      reviewed_at = case when r.reviewed is not null then pg_temp.demo_at(v_today - r.reviewed, time '11:30') end,
      reviewer_name = case when r.reviewed is not null then 'Administration du centre' end,
      refusal_reason = case when r.state = 'refused' then 'Prestation non couverte par la convention' end,
      qr_token = case when r.state in ('approved', 'used', 'expired') then replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') end,
      valid_until = case when r.state = 'expired' then v_today - 3
                         when r.state in ('approved', 'used') then v_today - r.reviewed + 30 end,
      used_at = case when r.used is not null then pg_temp.demo_at(v_today - r.used, time '10:45') end,
      use_count = case when r.used is not null then 1 else 0 end
     where id = v_id;
  end loop;

  -- -------------------------------------------------------------------------
  -- 10. Social service: cases, programmes, resources
  -- -------------------------------------------------------------------------
  perform pg_temp.demo_as(v_social);
  for r in select * from (values
    ('DEMO-1013', 'financial',   'urgent', 40, 'Difficultés financières après l’accident du travail : retard de remboursement.', null, null, null),
    ('DEMO-1008', 'housing',     'normal', 12, 'Demande de logement plus proche de la base pour la famille.', null, null, null),
    ('DEMO-1002', 'family',      'normal', 70, 'Garde des enfants pendant les rotations.', 35, 'Place en crèche d’entreprise obtenue.', 5),
    ('DEMO-2002', 'health',      'normal', 25, 'Aide aux démarches pour les frais de suivi cardiologique.', null, null, null),
    ('DEMO-1016', 'addiction',   'normal', 90, 'Accompagnement vers l’arrêt du tabac.', 10, 'Sevrage engagé, suivi par le groupe de parole.', 4),
    ('DEMO-1021', 'bereavement', 'urgent',  3, 'Décès d’un parent : démarches administratives et soutien.', null, null, null),
    ('DEMO-3006', 'work',        'normal', 55, 'Tensions avec l’encadrement de l’entreprise sous-traitante.', 40, 'Médiation réussie, situation apaisée.', 3)
  ) as t(ext, category, priority, opened, summary, closed, outcome, satisfaction)
  loop
    insert into public.social_cases (beneficiary_id, category, priority, opened_on, summary)
    values (pg_temp.demo_b(r.ext), r.category, r.priority, v_today - r.opened, r.summary)
    returning id into v_c;
    -- Follow-up notes, before any closing.
    insert into public.social_case_notes (case_id, note_date, kind, note)
    select v_c, v_today - n.ago, n.kind, n.note
      from (values
        ('DEMO-1013', 38, 'interview',  'Premier entretien : situation financière tendue, deux enfants scolarisés.'),
        ('DEMO-1013', 30, 'call',       'Appel à la CNAS : dossier de remboursement complet, paiement en attente.'),
        ('DEMO-1013', 20, 'aid',        'Avance sur prestations accordée par les œuvres sociales.'),
        ('DEMO-1002', 68, 'interview',  'Besoin de garde pendant les rotations de 4 semaines.'),
        ('DEMO-1002', 50, 'referral',   'Orientation vers la crèche d’entreprise.'),
        ('DEMO-2002', 20, 'home_visit', 'Visite à domicile : constitution du dossier de remboursement.'),
        ('DEMO-2002', 15, 'referral',   'Orientation vers la caisse des retraites pour la prise en charge.'),
        ('DEMO-1016', 88, 'interview',  'Motivation à l’arrêt, inscription au groupe de parole proposée.'),
        ('DEMO-1016', 40, 'other',      'Point à mi-parcours : réduction importante de la consommation.'),
        ('DEMO-1021',  2, 'call',       'Appel de soutien, rendez-vous fixé pour les démarches.'),
        ('DEMO-3006', 54, 'interview',  'Entretien avec le travailleur.'),
        ('DEMO-3006', 45, 'other',      'Réunion de médiation avec l’entreprise.')
      ) as n(ext, ago, kind, note)
     where n.ext = r.ext;
    if r.closed is not null then
      update public.social_cases set status = 'closed', outcome = r.outcome, satisfaction = r.satisfaction where id = v_c;
      -- Closed on its day (the first closing is stamped today).
      update public.social_cases set closed_on = v_today - r.closed where id = v_c;
    end if;
  end loop;

  for r in select * from (values
    ('Groupe de parole : arrêt du tabac', 'support_group', -75, -40, 'Salle de réunion du CMS', 'Agents fumeurs volontaires', null, 'Lynda Ouali (psychologue)', null,
       'Huit séances d’échange et de soutien, avec l’équipe médicale.'),
    ('Kermesse des familles', 'family', -20, null, 'Base 24 Février', 'Familles des agents', null, 'Service social', null,
       'Journée récréative pour les enfants et leurs parents.'),
    ('Préparation à la retraite', 'retirement', -1, 2, 'Auditorium de la région', 'Agents à moins de deux ans de la retraite', 15, 'Service social et CNR', null,
       'Démarches, pension, couverture sociale, vie après la carrière.'),
    ('Sensibilisation : le stress au travail', 'awareness', 12, null, 'Base 24 Février', 'Agents de la Base 24 Février', 30, 'Lynda Ouali (psychologue)', null,
       'Reconnaître les signes du stress et savoir à qui s’adresser.'),
    ('Atelier : gérer le budget familial', 'workshop', 20, null, 'Salle de formation', 'Agents et conjoints', 3, 'Nadia Cherif', null,
       'Établir un budget, prévoir les dépenses de la rentrée.'),
    ('Collecte de sang', 'solidarity', 5, null, 'CMS Haoud Berkaoui', 'Tous les agents volontaires', null, 'Service social', 'Reportée à la demande du centre de transfusion.',
       'Collecte en partenariat avec le centre de transfusion sanguine.')
  ) as t(title, kind, starts, ends, location, audience, capacity, facilitator, cancel, description)
  loop
    insert into public.social_programmes (title, kind, description, starts_on, ends_on, location, audience, capacity, facilitator)
    values (r.title, r.kind, r.description, v_today + r.starts, case when r.ends is not null then v_today + r.ends end,
            r.location, r.audience, r.capacity, r.facilitator)
    returning id into v_id;
    perform pg_temp.demo_track('social_programmes', v_id);
    insert into public.social_programme_participants (programme_id, beneficiary_id, attendance, satisfaction)
    select v_id, pg_temp.demo_b(p.ext), p.attendance, p.satisfaction
      from (values
        ('arrêt du tabac', 'DEMO-1016', 'attended', 5), ('arrêt du tabac', 'DEMO-1009', 'attended', 4),
        ('arrêt du tabac', 'DEMO-3006', 'attended', 3), ('arrêt du tabac', 'DEMO-1017', 'absent', null),
        ('arrêt du tabac', 'DEMO-1005', 'attended', 4), ('arrêt du tabac', 'DEMO-1003', 'registered', null),
        ('Kermesse', 'DEMO-1001', 'attended', 5), ('Kermesse', 'DEMO-1002', 'attended', 5), ('Kermesse', 'DEMO-1005', 'attended', 4),
        ('retraite', 'DEMO-1019', 'attended', null), ('retraite', 'DEMO-1006', 'attended', null),
        ('retraite', 'DEMO-1015', 'registered', null), ('retraite', 'DEMO-1003', 'registered', null),
        ('stress', 'DEMO-1007', 'registered', null), ('stress', 'DEMO-1011', 'registered', null),
        ('stress', 'DEMO-1022', 'registered', null), ('stress', 'DEMO-3002', 'registered', null),
        ('budget', 'DEMO-1002', 'registered', null), ('budget', 'DEMO-1008', 'registered', null), ('budget', 'DEMO-3004', 'registered', null),
        ('Collecte', 'DEMO-1001', 'registered', null), ('Collecte', 'DEMO-1013', 'registered', null)
      ) as p(programme, ext, attendance, satisfaction)
     where position(p.programme in r.title) > 0;
    if r.cancel is not null then
      update public.social_programmes set cancel_reason = r.cancel where id = v_id;
    end if;
  end loop;

  for r in select * from (values
    ('link',    'Caisse nationale des retraites (CNR)', 'work', 'Démarches de retraite, simulation de pension.', 'https://www.cnr.dz', null, null, null),
    ('link',    'CNAS — assurances sociales', 'health', 'Remboursements, accidents du travail, carte Chifa.', 'https://www.cnas.dz', null, null, null),
    ('link',    'Ministère du Travail, de l’Emploi et de la Sécurité sociale', 'work', null, 'https://www.mtess.gov.dz', null, null, null),
    ('contact', 'Association d’aide aux personnes diabétiques (exemple)', 'health', 'Éducation thérapeutique, groupes de patients.', null, '029 00 00 01', null, 'Ouargla (adresse d’exemple)'),
    ('contact', 'Centre de soins en addictologie (exemple)', 'addiction', 'Consultations de sevrage, soutien aux familles.', null, '029 00 00 02', 'addictologie@example.org', 'Ouargla (adresse d’exemple)'),
    ('contact', 'Service du logement (exemple)', 'housing', 'Dossiers de demande de logement.', null, null, 'logement@example.org', 'Hassi Messaoud (adresse d’exemple)')
  ) as t(kind, title, topic, description, url, phone, email, address)
  loop
    insert into public.social_resources (kind, title, topic, description, url, phone, email, address)
    values (r.kind, r.title, r.topic, r.description, r.url, r.phone, r.email, r.address)
    returning id into v_id;
    perform pg_temp.demo_track('social_resources', v_id);
  end loop;

  -- -------------------------------------------------------------------------
  -- 11. Messages between the demo accounts, and a welcome to each administration account
  -- -------------------------------------------------------------------------
  for r in select * from (values
    ('doctor',  'social', 2, '09:12', true,  'Bonjour Nadia, M. Mansouri (DEMO-1013) a des difficultés depuis son accident. Pouvez-vous le recevoir ?'),
    ('social',  'doctor', 2, '10:05', true,  'Bonjour docteur, oui : je l’ai inscrit pour jeudi matin.'),
    ('doctor',  'social', 1, '16:40', false, 'Merci. Il reprend avec des restrictions : un poste adapté est à prévoir avec son service.'),
    ('dentist', 'doctor', 1, '08:20', true,  'Le fauteuil n° 2 sera en maintenance vendredi matin.'),
    ('doctor',  'dentist', 1, '08:45', true, 'Bien noté, merci. Je préviens l’accueil.'),
    ('nurse',   'doctor', 0, '08:05', false, 'Le stock d’amoxicilline est sous le seuil d’alerte : commande à prévoir.'),
    ('psy',     'social', 3, '14:30', true,  'Le groupe de parole reprend le mois prochain, je t’envoie la liste des inscrits.'),
    ('social',  'psy',    3, '15:02', true,  'Parfait, merci Lynda.')
  ) as t(sender, recipient, ago, at, read, body)
  loop
    perform pg_temp.demo_as(case r.sender when 'doctor' then v_doctor when 'social' then v_social when 'dentist' then v_dentist
                                            when 'nurse' then v_nurse else v_psy end);
    insert into public.staff_messages (recipient_id, body)
    values (case r.recipient when 'doctor' then v_doctor when 'social' then v_social when 'dentist' then v_dentist
                             when 'nurse' then v_nurse else v_psy end, r.body)
    returning id into v_id;
    update public.staff_messages
       set created_at = pg_temp.demo_at(v_today - r.ago, r.at::time),
           read_at = case when r.read then pg_temp.demo_at(v_today - r.ago, r.at::time) + interval '25 minutes' end
     where id = v_id;
  end loop;
  perform pg_temp.demo_as(v_doctor);
  insert into public.staff_messages (recipient_id, body)
  select p.id, 'Bonjour, ceci est un message de démonstration : la messagerie relie les comptes du centre, et seuls les deux '
               'interlocuteurs lisent la conversation. Les données de démonstration se retirent avec supabase/seed/demo_remove.sql.'
    from public.profiles p
    join public.roles ro on ro.id = p.role_id
   where p.active and ro.code = 'admin' and p.id not in (select id from demo.records where kind = 'staff');

  -- -------------------------------------------------------------------------
  -- 12. Workers' app: an activation code for DEMO-1001 (Karim BENALI and his family)
  -- -------------------------------------------------------------------------
  perform pg_temp.demo_as(v_social);
  v_code := public.new_activation_code();
  insert into public.worker_invitations (beneficiary_id, code_hash, expires_at)
  values (pg_temp.demo_b('DEMO-1001'), public.activation_code_hash(v_code), now() + interval '7 days');

  perform pg_temp.demo_as(null);
  insert into demo.info values ('loaded_by_script', 'supabase/seed/demo_data.sql');

  -- The logins (the password is kept nowhere else).
  return query
    select x.role, x.login,
           case when x.login = any (v_new) then v_password else '(mot de passe déjà défini dans l''application)' end,
           'Compte du personnel (démonstration)'::text
      from (values (1, 'Médecin du travail', 'demo.medecin'), (2, 'Infirmière', 'demo.infirmier'),
                   (3, 'Chirurgien-dentiste', 'demo.dentiste'), (4, 'Psychologue', 'demo.psy'),
                   (5, 'Assistante sociale', 'demo.social')) as x(ord, role, login)
     order by x.ord;
  return query
    select 'Application des travailleurs'::text, 'DEMO-1001'::text, substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5),
           'Code d''activation valable 7 jours : ouvrir /app, « J''ai un code d''activation », saisir le matricule, ce code et un mot de passe au choix.'::text;
end
$demo$;

-- Loads the demonstration and shows the logins.
select * from pg_temp.demo_load();
