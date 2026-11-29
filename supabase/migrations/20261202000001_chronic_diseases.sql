-- MedSuite: chronic diseases, back in the medical record as the first version of the platform had
-- them ("Maladies chroniques"), now kept in the database instead of the browser:
--   * an editable list of diseases, by group, in French, Arabic and English, with the WHO ICD-10
--     code (CIM-10) where it is certain. Codes never change; labels, codes ICD and the active flag
--     are edited by whoever has catalogues.manage (the administration by default). A disease is
--     never deleted, only made inactive, so the records that use it keep their meaning;
--   * each person's chronic diseases: the disease, the date of diagnosis, the current treatment,
--     the doctor who follows it, the last follow-up, the restrictions at work, a state and notes;
--   * general observations on the chronic diseases, in the medical record.
-- Reading and writing the diseases of a person follow the medical record (medical_records.*).
-- The short checklist of the general part of the record (medical_records.chronic_conditions) stays
-- as it is. Every change is written to the audit log.

-- ---------------------------------------------------------------------------
-- The list of diseases
-- ---------------------------------------------------------------------------

create table public.chronic_disease_groups (
  code      text primary key check (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  label_fr  text not null check (length(trim(label_fr)) between 2 and 150),
  label_ar  text not null check (length(trim(label_ar)) between 2 and 150),
  label_en  text not null check (length(trim(label_en)) between 2 and 150),
  sort      smallint not null default 100,
  active    boolean not null default true
);

create table public.chronic_diseases (
  code        text primary key check (code ~ '^[a-z][a-z0-9_]{1,60}$'),
  group_code  text not null references public.chronic_disease_groups(code) on update restrict on delete restrict,
  label_fr    text not null check (length(trim(label_fr)) between 2 and 200),
  label_ar    text not null check (length(trim(label_ar)) between 2 and 200),
  label_en    text not null check (length(trim(label_en)) between 2 and 200),
  -- WHO ICD-10 code: a letter, two digits, an optional decimal part (E11, O24.4, J84.1).
  icd10       text check (icd10 is null or icd10 ~ '^[A-Z][0-9]{2}(\.[0-9]{1,2})?$'),
  sort        smallint not null default 100,
  active      boolean not null default true
);

create index chronic_diseases_group_idx on public.chronic_diseases (group_code, sort);

-- ---------------------------------------------------------------------------
-- The chronic diseases of a person
-- ---------------------------------------------------------------------------

create table public.chronic_conditions (
  id                  uuid primary key default gen_random_uuid(),
  beneficiary_id      uuid not null references public.beneficiaries(id) on delete restrict,
  group_code          text not null references public.chronic_disease_groups(code),
  -- The precise disease of the group, when it is known.
  disease_code        text references public.chronic_diseases(code),
  -- The disease in words, for the group "Other" or to say more.
  other_label         text check (other_label is null or length(trim(other_label)) between 2 and 200),
  diagnosed_on        date check (diagnosed_on is null or diagnosed_on <= current_date + 1),
  treatment           text check (length(treatment) <= 2000),
  follow_up_doctor    text check (length(follow_up_doctor) <= 200),
  last_follow_up_on   date check (last_follow_up_on is null or last_follow_up_on <= current_date + 1),
  work_restriction    boolean not null default false,
  restriction_details text check (length(restriction_details) <= 1000),
  state               text not null default 'active' check (state in ('active', 'controlled', 'remission')),
  notes               text check (length(notes) <= 2000),
  created_at          timestamptz not null default now(),
  created_by          uuid default auth.uid(),
  updated_at          timestamptz not null default now(),
  updated_by          uuid default auth.uid(),
  check (last_follow_up_on is null or diagnosed_on is null or last_follow_up_on >= diagnosed_on)
);

create index chronic_conditions_beneficiary_idx on public.chronic_conditions (beneficiary_id);
create index chronic_conditions_disease_idx on public.chronic_conditions (group_code, disease_code);

-- General observations on the chronic diseases, as in the first version.
alter table public.medical_records
  add column chronic_observations text check (length(chronic_observations) <= 4000);

-- The disease must belong to the group; the group "Other" needs the disease in words; a new
-- entry (or a change of disease) takes only what is still in the list.
create function public.check_chronic_condition()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_group_active   boolean;
  v_disease_group  text;
  v_disease_active boolean;
begin
  new.other_label := nullif(trim(new.other_label), '');
  new.treatment := nullif(trim(new.treatment), '');
  new.follow_up_doctor := nullif(trim(new.follow_up_doctor), '');
  new.restriction_details := case when new.work_restriction then nullif(trim(new.restriction_details), '') end;
  new.notes := nullif(trim(new.notes), '');

  select active into v_group_active from public.chronic_disease_groups where code = new.group_code;
  if new.disease_code is not null then
    select group_code, active into v_disease_group, v_disease_active from public.chronic_diseases where code = new.disease_code;
    if v_disease_group is distinct from new.group_code then
      raise exception 'This disease does not belong to the group' using errcode = '23514';
    end if;
  end if;
  if new.group_code = 'other' and new.other_label is null then
    raise exception 'Name the disease' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' or new.group_code is distinct from old.group_code or new.disease_code is distinct from old.disease_code then
    if not coalesce(v_group_active, false) or (new.disease_code is not null and not coalesce(v_disease_active, false)) then
      raise exception 'This disease is no longer in the list' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger chronic_conditions_check before insert or update on public.chronic_conditions
  for each row execute function public.check_chronic_condition();
create trigger chronic_conditions_touch before update on public.chronic_conditions
  for each row execute function public.touch_row();

create trigger audit_chronic_conditions after insert or update or delete on public.chronic_conditions
  for each row execute function public.audit_row_change();
create trigger audit_chronic_disease_groups after insert or update or delete on public.chronic_disease_groups
  for each row execute function public.audit_row_change();
create trigger audit_chronic_diseases after insert or update or delete on public.chronic_diseases
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- Permission and access
-- ---------------------------------------------------------------------------

insert into public.permissions (code, module, description, is_medical) values
  ('catalogues.manage', 'administration', 'Edit the reference lists (chronic diseases…)', false)
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
 where r.code = 'admin' and p.code = 'catalogues.manage'
on conflict do nothing;

alter table public.chronic_disease_groups enable row level security;
alter table public.chronic_diseases enable row level security;
alter table public.chronic_conditions enable row level security;

-- The list itself says nothing about anyone: every signed-in account reads it.
create policy chronic_disease_groups_read on public.chronic_disease_groups
  for select to authenticated using (true);
create policy chronic_disease_groups_write on public.chronic_disease_groups
  for all to authenticated
  using (public.has_permission('catalogues.manage'))
  with check (public.has_permission('catalogues.manage'));
create policy chronic_diseases_read on public.chronic_diseases
  for select to authenticated using (true);
create policy chronic_diseases_write on public.chronic_diseases
  for all to authenticated
  using (public.has_permission('catalogues.manage'))
  with check (public.has_permission('catalogues.manage'));

create policy chronic_conditions_read on public.chronic_conditions
  for select to authenticated using (public.has_permission('medical_records.read'));
create policy chronic_conditions_write on public.chronic_conditions
  for all to authenticated
  using (public.has_permission('medical_records.write'))
  with check (public.has_permission('medical_records.write'));

revoke all on public.chronic_disease_groups, public.chronic_diseases, public.chronic_conditions from anon, authenticated;
grant select on public.chronic_disease_groups, public.chronic_diseases to authenticated;
-- Codes are given once and never change: only the labels, the ICD-10 code, the order and the
-- active flag can be edited. No delete: a disease that is not used any more is made inactive.
grant insert (code, label_fr, label_ar, label_en, sort, active) on public.chronic_disease_groups to authenticated;
grant update (label_fr, label_ar, label_en, sort, active) on public.chronic_disease_groups to authenticated;
grant insert (code, group_code, label_fr, label_ar, label_en, icd10, sort, active) on public.chronic_diseases to authenticated;
grant update (label_fr, label_ar, label_en, icd10, sort, active) on public.chronic_diseases to authenticated;
grant select, insert, update, delete on public.chronic_conditions to authenticated;
revoke execute on function public.check_chronic_condition() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The list of the first version, with the ICD-10 codes
-- ---------------------------------------------------------------------------

insert into public.chronic_disease_groups (code, label_fr, label_ar, label_en, sort) values
  ('diabetes',        'Diabète',                          'السكري',                    'Diabetes',                    10),
  ('hypertension',    'Hypertension artérielle',          'ارتفاع ضغط الدم الشرياني',   'Hypertension',                20),
  ('asthma',          'Asthme',                           'الربو',                     'Asthma',                      30),
  ('heart',           'Cardiopathie',                     'أمراض القلب',               'Heart disease',               40),
  ('joints',          'Arthrite',                         'أمراض المفاصل',             'Joint disease',               50),
  ('epilepsy',        'Épilepsie',                        'الصرع',                     'Epilepsy',                    60),
  ('kidney',          'Maladie rénale',                   'أمراض الكلى',               'Kidney disease',              70),
  ('liver',           'Maladie hépatique',                'أمراض الكبد',               'Liver disease',               80),
  ('thyroid',         'Maladie thyroïdienne',             'أمراض الغدة الدرقية',        'Thyroid disease',             90),
  ('respiratory',     'Maladie respiratoire chronique',   'أمراض تنفسية مزمنة',        'Chronic respiratory disease', 100),
  ('neurological',    'Maladie neurologique',             'أمراض عصبية',               'Neurological disease',        110),
  ('cancer',          'Cancer',                           'السرطان',                   'Cancer',                      120),
  ('autoimmune',      'Maladie auto-immune',              'أمراض المناعة الذاتية',      'Autoimmune disease',          130),
  ('mental',          'Maladie mentale',                  'الاضطرابات النفسية',        'Mental disorder',             140),
  ('other',           'Autre',                            'أخرى',                      'Other',                       999);

insert into public.chronic_diseases (code, group_code, label_fr, label_ar, label_en, icd10, sort) values
  ('diabetes_type1',            'diabetes',     'Diabète de type 1',                    'السكري من النوع الأول',                 'Type 1 diabetes',                 'E10',   10),
  ('diabetes_type2',            'diabetes',     'Diabète de type 2',                    'السكري من النوع الثاني',                'Type 2 diabetes',                 'E11',   20),
  ('diabetes_gestational',      'diabetes',     'Diabète gestationnel',                 'سكري الحمل',                            'Gestational diabetes',            'O24.4', 30),
  ('diabetes_lada',             'diabetes',     'Diabète LADA',                         'سكري المناعة الذاتية لدى البالغين (LADA)', 'LADA diabetes',                null,    40),
  ('diabetes_mody',             'diabetes',     'Diabète MODY',                         'سكري النضج لدى الشباب (MODY)',           'MODY diabetes',                   null,    50),
  ('hypertension_essential',    'hypertension', 'Hypertension essentielle',             'ارتفاع ضغط الدم الأساسي',               'Essential hypertension',          'I10',   10),
  ('hypertension_secondary',    'hypertension', 'Hypertension secondaire',              'ارتفاع ضغط الدم الثانوي',               'Secondary hypertension',          'I15',   20),
  ('hypertension_resistant',    'hypertension', 'Hypertension résistante',              'ارتفاع ضغط الدم المقاوم',               'Resistant hypertension',          null,    30),
  ('asthma_intermittent',       'asthma',       'Asthme intermittent',                  'ربو متقطع',                             'Intermittent asthma',             'J45',   10),
  ('asthma_mild_persistent',    'asthma',       'Asthme persistant léger',              'ربو مستمر خفيف',                        'Mild persistent asthma',          'J45',   20),
  ('asthma_moderate_persistent','asthma',       'Asthme persistant modéré',             'ربو مستمر متوسط',                       'Moderate persistent asthma',      'J45',   30),
  ('asthma_severe_persistent',  'asthma',       'Asthme persistant sévère',             'ربو مستمر شديد',                        'Severe persistent asthma',        'J45',   40),
  ('heart_coronary',            'heart',        'Cardiopathie coronarienne',            'مرض القلب التاجي',                      'Coronary heart disease',          'I25',   10),
  ('heart_valvular',            'heart',        'Cardiopathie valvulaire',              'مرض صمامات القلب',                      'Valvular heart disease',          null,    20),
  ('heart_congenital',          'heart',        'Cardiopathie congénitale',             'عيب خلقي في القلب',                     'Congenital heart disease',        null,    30),
  ('heart_failure',             'heart',        'Insuffisance cardiaque',               'قصور القلب',                            'Heart failure',                   'I50',   40),
  ('heart_arrhythmia',          'heart',        'Arythmie',                             'اضطراب نظم القلب',                      'Arrhythmia',                      'I49',   50),
  ('joints_rheumatoid',         'joints',       'Arthrite rhumatoïde',                  'التهاب المفاصل الروماتويدي',            'Rheumatoid arthritis',            'M06',   10),
  ('joints_osteoarthritis',     'joints',       'Arthrose',                             'الفصال العظمي (خشونة المفاصل)',         'Osteoarthritis',                  null,    20),
  ('joints_psoriatic',          'joints',       'Arthrite psoriasique',                 'التهاب المفاصل الصدفي',                 'Psoriatic arthritis',             'L40.5', 30),
  ('joints_gout',               'joints',       'Goutte',                               'النقرس',                                'Gout',                            'M10',   40),
  ('joints_spondyloarthritis',  'joints',       'Spondylarthrite',                      'التهاب الفقار',                         'Spondyloarthritis',               'M45',   50),
  ('epilepsy_generalised',      'epilepsy',     'Épilepsie généralisée',                'صرع معمم',                              'Generalised epilepsy',            'G40',   10),
  ('epilepsy_focal',            'epilepsy',     'Épilepsie focale',                     'صرع بؤري',                              'Focal epilepsy',                  'G40',   20),
  ('epilepsy_absence',          'epilepsy',     'Épilepsie absence',                    'صرع الغيبة',                            'Absence epilepsy',                'G40',   30),
  ('epilepsy_tonic_clonic',     'epilepsy',     'Épilepsie tonico-clonique',            'صرع توتري رمعي',                        'Tonic-clonic epilepsy',           'G40',   40),
  ('kidney_failure',            'kidney',       'Insuffisance rénale chronique',        'القصور الكلوي المزمن',                  'Chronic kidney failure',          'N18',   10),
  ('kidney_glomerulonephritis', 'kidney',       'Glomérulonéphrite',                    'التهاب كبيبات الكلى',                   'Glomerulonephritis',              'N03',   20),
  ('kidney_pyelonephritis',     'kidney',       'Pyélonéphrite chronique',              'التهاب الحويضة والكلية المزمن',         'Chronic pyelonephritis',          'N11',   30),
  ('kidney_polycystic',         'kidney',       'Polykystose rénale',                   'الكلى متعددة الكيسات',                  'Polycystic kidney disease',       'Q61',   40),
  ('liver_hepatitis_b',         'liver',        'Hépatite B',                           'التهاب الكبد الفيروسي ب',               'Hepatitis B',                     'B18.1', 10),
  ('liver_hepatitis_c',         'liver',        'Hépatite C',                           'التهاب الكبد الفيروسي ج',               'Hepatitis C',                     'B18.2', 20),
  ('liver_cirrhosis',           'liver',        'Cirrhose',                             'تليف الكبد',                            'Cirrhosis',                       'K74',   30),
  ('liver_steatosis',           'liver',        'Stéatose hépatique',                   'الكبد الدهني',                          'Fatty liver disease',             'K76.0', 40),
  ('thyroid_hypo',              'thyroid',      'Hypothyroïdie',                        'قصور الغدة الدرقية',                    'Hypothyroidism',                  'E03',   10),
  ('thyroid_hyper',             'thyroid',      'Hyperthyroïdie',                       'فرط نشاط الغدة الدرقية',                'Hyperthyroidism',                 'E05',   20),
  ('thyroid_hashimoto',         'thyroid',      'Thyroïdite de Hashimoto',              'التهاب الغدة الدرقية لهاشيموتو',         'Hashimoto''s thyroiditis',        'E06.3', 30),
  ('thyroid_graves',            'thyroid',      'Maladie de Basedow',                   'داء غريفز (بازدو)',                     'Graves'' disease',                'E05.0', 40),
  ('respiratory_copd',          'respiratory',  'Broncho-pneumopathie chronique obstructive (BPCO)', 'الانسداد الرئوي المزمن', 'COPD',                     'J44',   10),
  ('respiratory_emphysema',     'respiratory',  'Emphysème',                            'انتفاخ الرئة',                          'Emphysema',                       'J43',   20),
  ('respiratory_bronchiectasis','respiratory',  'Bronchectasie',                        'توسع القصبات',                          'Bronchiectasis',                  'J47',   30),
  ('respiratory_fibrosis',      'respiratory',  'Fibrose pulmonaire',                   'التليف الرئوي',                         'Pulmonary fibrosis',              'J84.1', 40),
  ('neuro_parkinson',           'neurological', 'Maladie de Parkinson',                 'داء باركنسون',                          'Parkinson''s disease',            'G20',   10),
  ('neuro_multiple_sclerosis',  'neurological', 'Sclérose en plaques',                  'التصلب المتعدد',                        'Multiple sclerosis',              'G35',   20),
  ('neuro_alzheimer',           'neurological', 'Maladie d''Alzheimer',                 'داء ألزهايمر',                          'Alzheimer''s disease',            'G30',   30),
  ('neuro_huntington',          'neurological', 'Maladie de Huntington',                'داء هنتنغتون',                          'Huntington''s disease',           'G10',   40),
  ('neuro_stroke_sequelae',     'neurological', 'Séquelles d''accident vasculaire cérébral', 'عقابيل السكتة الدماغية',          'Stroke sequelae',                 'I69',   50),
  ('cancer_lung',               'cancer',       'Cancer du poumon',                     'سرطان الرئة',                           'Lung cancer',                     'C34',   10),
  ('cancer_breast',             'cancer',       'Cancer du sein',                       'سرطان الثدي',                           'Breast cancer',                   'C50',   20),
  ('cancer_colon',              'cancer',       'Cancer du côlon',                      'سرطان القولون',                         'Colon cancer',                    'C18',   30),
  ('cancer_prostate',           'cancer',       'Cancer de la prostate',                'سرطان البروستاتا',                      'Prostate cancer',                 'C61',   40),
  ('cancer_skin',               'cancer',       'Cancer de la peau',                    'سرطان الجلد',                           'Skin cancer',                     null,    50),
  ('cancer_other',              'cancer',       'Autre type de cancer',                 'نوع آخر من السرطان',                    'Other cancer',                    null,    60),
  ('autoimmune_lupus',          'autoimmune',   'Lupus érythémateux',                   'الذئبة الحمامية',                       'Lupus erythematosus',             'M32',   10),
  ('autoimmune_scleroderma',    'autoimmune',   'Sclérodermie',                         'تصلب الجلد',                            'Scleroderma',                     'M34',   20),
  ('autoimmune_crohn',          'autoimmune',   'Maladie de Crohn',                     'داء كرون',                              'Crohn''s disease',                'K50',   30),
  ('autoimmune_ulcerative_colitis','autoimmune','Colite ulcérative',                    'التهاب القولون التقرحي',                'Ulcerative colitis',              'K51',   40),
  ('autoimmune_psoriasis',      'autoimmune',   'Psoriasis',                            'الصدفية',                               'Psoriasis',                       'L40',   50),
  ('mental_depression',         'mental',       'Dépression',                           'الاكتئاب',                              'Depression',                      'F32',   10),
  ('mental_bipolar',            'mental',       'Trouble bipolaire',                    'الاضطراب ثنائي القطب',                  'Bipolar disorder',                'F31',   20),
  ('mental_schizophrenia',      'mental',       'Schizophrénie',                        'الفصام',                                'Schizophrenia',                   'F20',   30),
  ('mental_anxiety',            'mental',       'Trouble anxieux',                      'اضطراب القلق',                          'Anxiety disorder',                'F41',   40),
  ('mental_ocd',                'mental',       'Trouble obsessionnel compulsif',       'اضطراب الوسواس القهري',                 'Obsessive-compulsive disorder',   'F42',   50);
