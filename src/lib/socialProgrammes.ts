// Programmes of the social service (collective actions) and their participants
// (supabase/migrations/20261203000001_social_services.sql). Only accounts with
// social_programmes.read get any row back: taking part in a support group is personal.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';
import type { PersonRef } from '@/lib/beneficiaries';

export const PROGRAMME_KINDS = ['awareness', 'support_group', 'workshop', 'solidarity', 'family', 'retirement', 'other'] as const;
export type ProgrammeKind = (typeof PROGRAMME_KINDS)[number];
export const PROGRAMME_STATES = ['upcoming', 'ongoing', 'finished', 'cancelled'] as const;
export type ProgrammeState = (typeof PROGRAMME_STATES)[number];
export const ATTENDANCES = ['registered', 'attended', 'absent'] as const;
export type Attendance = (typeof ATTENDANCES)[number];

export interface ProgrammeFields {
  title: string;
  kind: ProgrammeKind;
  description: string | null;
  starts_on: string;
  ends_on: string | null;
  location: string | null;
  audience: string | null;
  capacity: number | null;
  facilitator: string | null;
}

export interface Programme extends ProgrammeFields {
  id: string;
  cancelled_on: string | null;
  cancel_reason: string | null;
  author_name: string | null;
  updated_at: string;
  state: ProgrammeState;
  registered: number;
  attended: number;
  absent: number;
  /** Average of the ratings given, 1 to 5. */
  satisfaction: number | null;
}

export interface Participant {
  programme_id: string;
  beneficiary_id: string;
  attendance: Attendance;
  satisfaction: number | null;
  registered_on: string;
  registered_by_name: string | null;
  beneficiary: PersonRef | null;
}

/** A programme a person took part in, for the patient file. */
export interface Participation {
  attendance: Attendance;
  satisfaction: number | null;
  programme: Pick<Programme, 'id' | 'title' | 'kind' | 'starts_on' | 'ends_on' | 'cancel_reason'> | null;
}

/** Programmes to come and under way, finished ones, cancelled ones, or all. */
export type ProgrammeFilter = 'current' | 'finished' | 'cancelled' | 'all';

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string; code?: string } | null): never => {
  const message = error?.message ?? '';
  if (/programme is full/.test(message)) throw new Error(i18n.t('programmes.errors.full'));
  if (/programme is cancelled/.test(message)) throw new Error(i18n.t('programmes.errors.cancelled'));
  if (/once the programme has started/.test(message)) throw new Error(i18n.t('programmes.errors.notStarted'));
  if (/Attendance is already recorded/.test(message)) throw new Error(i18n.t('programmes.errors.started'));
  if (/Capacity below the (\d+)/.test(message)) throw new Error(i18n.t('programmes.errors.capacity', { count: Number(/Capacity below the (\d+)/.exec(message)![1]) }));
  if (/beneficiary is not active/.test(message)) throw new Error(i18n.t('careRequests.errors.beneficiaryInactive'));
  if (/social_programmes_check/.test(message)) throw new Error(i18n.t('programmes.errors.dates'));
  if (error?.code === '23505') throw new Error(i18n.t('programmes.errors.already'));
  throw new Error(message || i18n.t('common.requestFailed'));
};

const one = <T>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);

/** Most programmes listed at once. */
export const PROGRAMME_LIMIT = 200;

export const fetchProgrammes = async ({ filter, kind, search }: { filter: ProgrammeFilter; kind: ProgrammeKind | 'all'; search: string }) => {
  let query = client().from('social_programme_overview').select('*');
  if (filter === 'current') query = query.in('state', ['upcoming', 'ongoing']);
  if (filter === 'finished') query = query.eq('state', 'finished');
  if (filter === 'cancelled') query = query.eq('state', 'cancelled');
  if (kind !== 'all') query = query.eq('kind', kind);
  const words = search.trim().replace(/[%_,()"\\*:]/g, ' ').split(/\s+/).filter(Boolean);
  for (const word of words) query = query.or(`title.ilike.%${word}%,location.ilike.%${word}%,audience.ilike.%${word}%`);
  // What comes next first; for the past, the most recent first.
  const { data, error } = await query.order('starts_on', { ascending: filter === 'current' }).limit(PROGRAMME_LIMIT);
  if (error) fail(error);
  return (data ?? []) as Programme[];
};

export const fetchProgramme = async (id: string) => {
  const { data, error } = await client().from('social_programme_overview').select('*').eq('id', id).single();
  if (error) fail(error);
  return data as Programme;
};

/** Programmes to come or under way, for the dashboard. */
export const countCurrentProgrammes = async () => {
  const { count, error } = await client()
    .from('social_programme_overview')
    .select('id', { count: 'exact', head: true })
    .in('state', ['upcoming', 'ongoing']);
  if (error) fail(error);
  return count ?? 0;
};

const clean = (fields: ProgrammeFields) => ({
  ...fields,
  title: fields.title.trim(),
  description: fields.description?.trim() || null,
  ends_on: fields.ends_on || null,
  location: fields.location?.trim() || null,
  audience: fields.audience?.trim() || null,
  facilitator: fields.facilitator?.trim() || null,
});

export const createProgramme = async (fields: ProgrammeFields) => {
  const { data, error } = await client().from('social_programmes').insert(clean(fields)).select('id').single();
  if (error) fail(error);
  return (data as { id: string }).id;
};

export const updateProgramme = async (id: string, fields: ProgrammeFields) => {
  const { error } = await client().from('social_programmes').update(clean(fields)).eq('id', id);
  if (error) fail(error);
};

/** Cancels a programme with its reason, or restores it (reason null). */
export const setCancelled = async (id: string, reason: string | null) => {
  const { error } = await client().from('social_programmes').update({ cancel_reason: reason?.trim() || null }).eq('id', id);
  if (error) fail(error);
};

export const fetchParticipants = async (programmeId: string): Promise<Participant[]> => {
  const { data, error } = await client()
    .from('social_programme_participants')
    .select('programme_id, beneficiary_id, attendance, satisfaction, registered_on, registered_by_name, beneficiary:beneficiaries(id, external_id, last_name, first_name)')
    .eq('programme_id', programmeId)
    .order('registered_on')
    .order('created_at');
  if (error) fail(error);
  return (data ?? [])
    .map((row) => {
      const r = row as unknown as Participant & { beneficiary: PersonRef | PersonRef[] | null };
      return { ...r, beneficiary: one(r.beneficiary) };
    })
    .sort((a, b) => (a.beneficiary?.last_name ?? '').localeCompare(b.beneficiary?.last_name ?? '') || (a.beneficiary?.first_name ?? '').localeCompare(b.beneficiary?.first_name ?? ''));
};

export const registerParticipant = async (programmeId: string, beneficiaryId: string) => {
  const { error } = await client().from('social_programme_participants').insert({ programme_id: programmeId, beneficiary_id: beneficiaryId });
  if (error) fail(error);
};

export const updateParticipant = async (programmeId: string, beneficiaryId: string, fields: { attendance?: Attendance; satisfaction?: number | null }) => {
  const { error } = await client()
    .from('social_programme_participants')
    .update(fields)
    .eq('programme_id', programmeId)
    .eq('beneficiary_id', beneficiaryId);
  if (error) fail(error);
};

export const removeParticipant = async (programmeId: string, beneficiaryId: string) => {
  const { error } = await client().from('social_programme_participants').delete().eq('programme_id', programmeId).eq('beneficiary_id', beneficiaryId);
  if (error) fail(error);
};

/** The programmes a person was registered for, the most recent first. */
export const fetchPersonParticipations = async (beneficiaryId: string): Promise<Participation[]> => {
  const { data, error } = await client()
    .from('social_programme_participants')
    .select('attendance, satisfaction, programme:social_programmes(id, title, kind, starts_on, ends_on, cancel_reason)')
    .eq('beneficiary_id', beneficiaryId);
  if (error) fail(error);
  return (data ?? [])
    .map((row) => {
      const r = row as unknown as Participation & { programme: unknown };
      return { ...r, programme: one(r.programme as Participation['programme'] | Participation['programme'][]) };
    })
    .sort((a, b) => (b.programme?.starts_on ?? '').localeCompare(a.programme?.starts_on ?? ''));
};
