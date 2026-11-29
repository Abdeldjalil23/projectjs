// The social worker's case files and their follow-up notes
// (supabase/migrations/20261201000001_social_cases.sql). Only accounts with social_cases.read get
// any row back; notes are added, never changed.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';
import { PersonRef, searchTerms } from '@/lib/beneficiaries';

export const CASE_CATEGORIES = ['financial', 'housing', 'family', 'health', 'disability', 'bereavement', 'work', 'addiction', 'other'] as const;
export type CaseCategory = (typeof CASE_CATEGORIES)[number];
export const CASE_STATUSES = ['open', 'in_progress', 'closed'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
export const CASE_PRIORITIES = ['normal', 'urgent'] as const;
export type CasePriority = (typeof CASE_PRIORITIES)[number];
export const NOTE_KINDS = ['interview', 'home_visit', 'call', 'referral', 'aid', 'other'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export interface SocialCase {
  id: string;
  number: string;
  beneficiary_id: string;
  category: CaseCategory;
  priority: CasePriority;
  status: CaseStatus;
  opened_on: string;
  summary: string;
  closed_on: string | null;
  outcome: string | null;
  /** How satisfied the person was, 1 to 5, asked at closing (optional). */
  satisfaction: number | null;
  worker_name: string | null;
  updated_at: string;
  beneficiary: PersonRef | null;
}

export interface CaseNote {
  id: string;
  case_id: string;
  note_date: string;
  kind: NoteKind;
  note: string;
  author_name: string | null;
  created_at: string;
}

/** Cases still being followed, or closed ones, or all. */
export type CaseFilter = 'active' | 'closed' | 'all';

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string } | null): never => {
  const message = error?.message ?? '';
  if (/needs its outcome/.test(message)) throw new Error(i18n.t('social.errors.outcome'));
  if (/case is closed/.test(message)) throw new Error(i18n.t('social.errors.closed'));
  if (/beneficiary is not active/.test(message)) throw new Error(i18n.t('careRequests.errors.beneficiaryInactive'));
  throw new Error(message || i18n.t('common.requestFailed'));
};

const COLUMNS =
  'id, number, beneficiary_id, category, priority, status, opened_on, summary, closed_on, outcome, satisfaction, worker_name, updated_at';

const toCase = (row: unknown): SocialCase => {
  const r = row as SocialCase & { beneficiary: unknown };
  const b = r.beneficiary as PersonRef | PersonRef[] | null;
  return { ...r, beneficiary: Array.isArray(b) ? b[0] ?? null : b ?? null };
};

/** Most cases listed at once. */
export const CASE_LIMIT = 300;

/** Cases by status and category, urgent ones first, then the most recently opened. */
export const fetchCases = async ({ filter, category, search }: { filter: CaseFilter; category: CaseCategory | 'all'; search: string }) => {
  const terms = searchTerms(search);
  let query = client()
    .from('social_cases')
    .select(`${COLUMNS}, beneficiary:beneficiaries${terms.length ? '!inner' : ''}(id, external_id, last_name, first_name)`);
  if (filter === 'active') query = query.neq('status', 'closed');
  if (filter === 'closed') query = query.eq('status', 'closed');
  if (category !== 'all') query = query.eq('category', category);
  for (const term of terms) query = query.ilike('beneficiary.search_text', term);
  const { data, error } = await query
    .order('priority', { ascending: false })
    .order('opened_on', { ascending: false })
    .order('number', { ascending: false })
    .limit(CASE_LIMIT);
  if (error) fail(error);
  return (data ?? []).map(toCase);
};

/** The cases of one person, newest first. */
export const fetchPersonCases = async (beneficiaryId: string) => {
  const { data, error } = await client()
    .from('social_cases')
    .select(`${COLUMNS}, beneficiary:beneficiaries(id, external_id, last_name, first_name)`)
    .eq('beneficiary_id', beneficiaryId)
    .order('opened_on', { ascending: false });
  if (error) fail(error);
  return (data ?? []).map(toCase);
};

export const fetchCase = async (id: string) => {
  const { data, error } = await client()
    .from('social_cases')
    .select(`${COLUMNS}, beneficiary:beneficiaries(id, external_id, last_name, first_name)`)
    .eq('id', id)
    .single();
  if (error) fail(error);
  return toCase(data);
};

/** Notes of a case, newest first. */
export const fetchNotes = async (caseId: string): Promise<CaseNote[]> => {
  const { data, error } = await client()
    .from('social_case_notes')
    .select('id, case_id, note_date, kind, note, author_name, created_at')
    .eq('case_id', caseId)
    .order('note_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as CaseNote[];
};

/** Cases still being followed, and how many of them are urgent. */
export const countActiveCases = async () => {
  const active = await client().from('social_cases').select('id', { count: 'exact', head: true }).neq('status', 'closed');
  if (active.error) fail(active.error);
  const urgent = await client()
    .from('social_cases')
    .select('id', { count: 'exact', head: true })
    .neq('status', 'closed')
    .eq('priority', 'urgent');
  if (urgent.error) fail(urgent.error);
  return { active: active.count ?? 0, urgent: urgent.count ?? 0 };
};

export const openCase = async (input: { beneficiary_id: string; category: CaseCategory; priority: CasePriority; summary: string }) => {
  const { data, error } = await client()
    .from('social_cases')
    .insert({ ...input, summary: input.summary.trim() })
    .select('id, number')
    .single();
  if (error) fail(error);
  return data as { id: string; number: string };
};

export const updateCase = async (
  id: string,
  fields: Partial<Pick<SocialCase, 'category' | 'priority' | 'status' | 'summary' | 'outcome' | 'satisfaction'>>,
) => {
  const { error } = await client().from('social_cases').update(fields).eq('id', id);
  if (error) fail(error);
};

export const addNote = async (input: { case_id: string; note_date: string; kind: NoteKind; note: string }) => {
  const { error } = await client().from('social_case_notes').insert({ ...input, note: input.note.trim() });
  if (error) fail(error);
};
