// Chronic diseases (supabase/migrations/20261202000001_chronic_diseases.sql): the editable list of
// diseases by group, each person's chronic diseases, and the general observations of the record.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';

export interface DiseaseGroup {
  code: string;
  label_fr: string;
  label_ar: string;
  label_en: string;
  sort: number;
  active: boolean;
}

export interface Disease extends DiseaseGroup {
  group_code: string;
  icd10: string | null;
}

export interface Catalogue {
  groups: DiseaseGroup[];
  diseases: Disease[];
}

export const CONDITION_STATES = ['active', 'controlled', 'remission'] as const;
export type ConditionState = (typeof CONDITION_STATES)[number];

export interface ChronicCondition {
  id?: string;
  beneficiary_id: string;
  group_code: string;
  disease_code: string | null;
  other_label: string | null;
  diagnosed_on: string | null;
  treatment: string | null;
  follow_up_doctor: string | null;
  last_follow_up_on: string | null;
  work_restriction: boolean;
  restriction_details: string | null;
  state: ConditionState;
  notes: string | null;
  updated_at?: string;
}

/** The group "Other": the disease is then given in words. */
export const OTHER_GROUP = 'other';

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string; code?: string } | null): never => {
  const message = error?.message ?? '';
  if (/does not belong to the group/.test(message)) throw new Error(i18n.t('chronic.errors.group'));
  if (/Name the disease/.test(message)) throw new Error(i18n.t('chronic.errors.otherLabel'));
  if (/no longer in the list/.test(message)) throw new Error(i18n.t('chronic.errors.inactive'));
  if (/chronic_conditions_check/.test(message)) throw new Error(i18n.t('chronic.errors.dates'));
  if (/icd10_check/.test(message)) throw new Error(i18n.t('catalogues.errors.icd10'));
  if (error?.code === '23505') throw new Error(i18n.t('catalogues.errors.code'));
  throw new Error(message || i18n.t('common.requestFailed'));
};

/** The label of a group or a disease in the language of the interface. */
export const labelOf = (item: { label_fr: string; label_ar: string; label_en: string } | undefined, lang: string) =>
  !item ? '' : lang.startsWith('ar') ? item.label_ar : lang.startsWith('en') ? item.label_en : item.label_fr;

export const fetchCatalogue = async (): Promise<Catalogue> => {
  const [groups, diseases] = await Promise.all([
    client().from('chronic_disease_groups').select('*').order('sort').order('code'),
    client().from('chronic_diseases').select('*').order('sort').order('code'),
  ]);
  if (groups.error) fail(groups.error);
  if (diseases.error) fail(diseases.error);
  return { groups: (groups.data ?? []) as DiseaseGroup[], diseases: (diseases.data ?? []) as Disease[] };
};

/** What a person's disease is called: the disease, else the group, with the words given. */
export const conditionLabel = (c: Pick<ChronicCondition, 'group_code' | 'disease_code' | 'other_label'>, catalogue: Catalogue | undefined, lang: string) => {
  const disease = catalogue?.diseases.find((d) => d.code === c.disease_code);
  const group = catalogue?.groups.find((g) => g.code === c.group_code);
  const main = disease ? labelOf(disease, lang) : c.group_code === OTHER_GROUP ? '' : labelOf(group, lang);
  return [main, c.other_label].filter(Boolean).join(' — ') || c.group_code;
};

export const fetchConditions = async (beneficiaryId: string): Promise<ChronicCondition[]> => {
  const { data, error } = await client()
    .from('chronic_conditions')
    .select('*')
    .eq('beneficiary_id', beneficiaryId)
    .order('created_at');
  if (error) fail(error);
  return (data ?? []) as ChronicCondition[];
};

const CONDITION_FIELDS = [
  'group_code',
  'disease_code',
  'other_label',
  'diagnosed_on',
  'treatment',
  'follow_up_doctor',
  'last_follow_up_on',
  'work_restriction',
  'restriction_details',
  'state',
  'notes',
] as const;

export const saveCondition = async (condition: ChronicCondition) => {
  const fields = Object.fromEntries(CONDITION_FIELDS.map((k) => [k, condition[k] === '' ? null : condition[k]]));
  const { error } = condition.id
    ? await client().from('chronic_conditions').update(fields).eq('id', condition.id)
    : await client().from('chronic_conditions').insert({ ...fields, beneficiary_id: condition.beneficiary_id });
  if (error) fail(error);
};

export const deleteCondition = async (id: string) => {
  const { error } = await client().from('chronic_conditions').delete().eq('id', id);
  if (error) fail(error);
};

/** General observations on the chronic diseases (a field of the medical record). */
export const fetchChronicObservations = async (beneficiaryId: string): Promise<string | null> => {
  const { data, error } = await client().from('medical_records').select('chronic_observations').eq('beneficiary_id', beneficiaryId).maybeSingle();
  if (error) fail(error);
  return (data as { chronic_observations: string | null } | null)?.chronic_observations ?? null;
};

/** Saves only the observations, creating the record of the person when there is none yet. */
export const saveChronicObservations = async (beneficiaryId: string, text: string) => {
  const value = text.trim() || null;
  const { data, error } = await client().from('medical_records').update({ chronic_observations: value }).eq('beneficiary_id', beneficiaryId).select('beneficiary_id');
  if (error) fail(error);
  if ((data ?? []).length === 0) {
    const created = await client().from('medical_records').insert({ beneficiary_id: beneficiaryId, chronic_observations: value });
    if (created.error) fail(created.error);
  }
};

/**
 * The short checklist of the general part of the record, matched with the list: a box ticked there
 * can be detailed here in one click.
 */
export const CHECKLIST_MATCH: Record<string, { group: string; disease?: string }> = {
  hypertension: { group: 'hypertension' },
  diabetes_t1: { group: 'diabetes', disease: 'diabetes_type1' },
  diabetes_t2: { group: 'diabetes', disease: 'diabetes_type2' },
  asthma: { group: 'asthma' },
  copd: { group: 'respiratory', disease: 'respiratory_copd' },
  heart_failure: { group: 'heart', disease: 'heart_failure' },
  coronary: { group: 'heart', disease: 'heart_coronary' },
  arrhythmia: { group: 'heart', disease: 'heart_arrhythmia' },
  stroke: { group: 'neurological', disease: 'neuro_stroke_sequelae' },
  epilepsy: { group: 'epilepsy' },
  depression: { group: 'mental', disease: 'mental_depression' },
  anxiety: { group: 'mental', disease: 'mental_anxiety' },
  hypothyroidism: { group: 'thyroid', disease: 'thyroid_hypo' },
  hyperthyroidism: { group: 'thyroid', disease: 'thyroid_hyper' },
  kidney_disease: { group: 'kidney', disease: 'kidney_failure' },
  hepatitis_b: { group: 'liver', disease: 'liver_hepatitis_b' },
  hepatitis_c: { group: 'liver', disease: 'liver_hepatitis_c' },
  cirrhosis: { group: 'liver', disease: 'liver_cirrhosis' },
  rheumatoid_arthritis: { group: 'joints', disease: 'joints_rheumatoid' },
  osteoarthritis: { group: 'joints', disease: 'joints_osteoarthritis' },
  gout: { group: 'joints', disease: 'joints_gout' },
  cancer: { group: 'cancer' },
};

// ---------------------------------------------------------------------------
// Editing the list (catalogues.manage)
// ---------------------------------------------------------------------------

/** A code made from a label: lower case letters, digits and "_", starting with a letter. */
export const codeFrom = (label: string, prefix = '') => {
  const base = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const code = [prefix, base].filter(Boolean).join('_');
  return /^[a-z]/.test(code) ? code : `x_${code}`;
};

export const saveGroup = async (group: DiseaseGroup, isNew: boolean) => {
  const { code, ...fields } = group;
  const { error } = isNew
    ? await client().from('chronic_disease_groups').insert(group)
    : await client().from('chronic_disease_groups').update(fields).eq('code', code);
  if (error) fail(error);
};

export const saveDisease = async (disease: Disease, isNew: boolean) => {
  const { code, group_code, ...fields } = disease;
  const icd10 = disease.icd10?.trim().toUpperCase() || null;
  const { error } = isNew
    ? await client().from('chronic_diseases').insert({ ...disease, icd10 })
    : await client().from('chronic_diseases').update({ ...fields, icd10 }).eq('code', code);
  void group_code;
  if (error) fail(error);
};
