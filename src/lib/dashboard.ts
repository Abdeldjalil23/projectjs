// Data for the dashboards: what happened today and what needs attention. Every query goes through
// the same row level security as the other pages, so each account only counts what it may read.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';
import type { DocType, Nature, Service } from '@/lib/consultations';
import type { PersonRef } from '@/lib/beneficiaries';
import { centreParts } from '@/lib/appointments';
import { type VisitType, addDays, addMonths } from '@/lib/visits';

/** Most rows shown in a list of the day; the counts above them stay exact. */
export const DAY_LIST_LIMIT = 200;

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string } | null): never => {
  throw new Error(error?.message || i18n.t('common.requestFailed'));
};

/** Supabase returns a joined row as an object or, for some relations, as a one-item array. */
const one = <T>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);

export interface DayConsultation {
  id: string;
  service: Service;
  nature: Nature | null;
  reason: string | null;
  author_name: string | null;
  created_at: string;
  beneficiary: PersonRef | null;
}

export interface DayDocument {
  id: string;
  doc_type: DocType;
  serial: string;
  author_name: string | null;
  cancelled_at: string | null;
  beneficiary: PersonRef | null;
}

export interface DayAppointment {
  id: string;
  visit_type: VisitType;
  status: string;
  beneficiary: PersonRef | null;
}

const PERSON = 'beneficiary:beneficiaries(id, external_id, last_name, first_name)';

/** Consultations of the day in the services the account may read, newest first. */
export const fetchDayConsultations = async (day: string): Promise<DayConsultation[]> => {
  const { data, error } = await client()
    .from('consultations')
    .select(`id, service, nature, reason, author_name, created_at, ${PERSON}`)
    .eq('consultation_date', day)
    .order('created_at', { ascending: false })
    .limit(DAY_LIST_LIMIT);
  if (error) fail(error);
  return ((data ?? []) as unknown as (DayConsultation & { beneficiary: unknown })[]).map((c) => ({
    ...c,
    beneficiary: one(c.beneficiary as PersonRef | PersonRef[] | null),
  }));
};

/** Documents issued on the day, newest first. */
export const fetchDayDocuments = async (day: string): Promise<DayDocument[]> => {
  const { data, error } = await client()
    .from('documents')
    .select(`id, doc_type, serial, author_name, cancelled_at, ${PERSON}`)
    .eq('issued_on', day)
    .order('created_at', { ascending: false })
    .limit(DAY_LIST_LIMIT);
  if (error) fail(error);
  return ((data ?? []) as unknown as (DayDocument & { beneficiary: unknown })[]).map((d) => ({
    ...d,
    beneficiary: one(d.beneficiary as PersonRef | PersonRef[] | null),
  }));
};

/** Visits planned for the day that have not taken place yet. */
export const fetchDayAppointments = async (day: string): Promise<DayAppointment[]> => {
  const { data, error } = await client()
    .from('visit_appointments')
    .select(`id, visit_type, status, ${PERSON}`)
    .eq('scheduled_on', day)
    .eq('status', 'scheduled')
    .order('created_at')
    .limit(DAY_LIST_LIMIT);
  if (error) fail(error);
  return ((data ?? []) as unknown as (DayAppointment & { beneficiary: unknown })[]).map((a) => ({
    ...a,
    beneficiary: one(a.beneficiary as PersonRef | PersonRef[] | null),
  }));
};

const count = async (query: PromiseLike<{ count: number | null; error: { message?: string } | null }>) => {
  const { count: n, error } = await query;
  if (error) fail(error);
  return n ?? 0;
};

/** Beneficiaries who can receive care. */
export const countActiveBeneficiaries = () =>
  count(client().from('beneficiaries').select('id', { count: 'exact', head: true }).eq('active', true));

/** Visits whose date has passed without the person coming. */
export const countMissedAppointments = () =>
  count(client().from('visit_appointments').select('id', { count: 'exact', head: true }).eq('status', 'missed'));

/** People whose periodic visit is due by the day and who have no visit planned yet. */
export const countDueVisits = async (day: string) => {
  const { data, error } = await client().rpc('visits_due', {
    p_until: day,
    p_include_never: false,
    p_search: null,
    p_limit: 1000,
  });
  if (error) fail(error);
  return ((data ?? []) as { appointment_id: string | null }[]).filter((v) => !v.appointment_id).length;
};

/** Rows of a query read page after page: the server sends at most 1000 at a time. */
const readAll = async <T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message?: string } | null }>,
  max = 10_000,
): Promise<T[]> => {
  const rows: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) fail(error);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return rows;
};

export interface DailyActivity {
  /** One entry per day, oldest first, ending on the day asked for. */
  days: { date: string; count: number }[];
  /** Consultations of the same number of days just before, to compare. */
  previousTotal: number;
}

/** Consultations recorded on each of the last days (in the services the account may read). */
export const fetchDailyConsultations = async (day: string, length = 7): Promise<DailyActivity> => {
  const dates = Array.from({ length }, (_, i) => addDays(day, i - length + 1));
  const head = () => client().from('consultations').select('id', { count: 'exact', head: true });
  const [counts, previousTotal] = await Promise.all([
    Promise.all(dates.map((date) => count(head().eq('consultation_date', date)))),
    count(head().gte('consultation_date', addDays(day, -2 * length + 1)).lte('consultation_date', addDays(day, -length))),
  ]);
  return { days: dates.map((date, i) => ({ date, count: counts[i] })), previousTotal };
};

export interface HourlyActivity {
  /** For each service, 24 numbers: consultations at each hour of the centre, on average per working day. */
  byService: Map<Service, number[]>;
  /** Days with at least one consultation in the span read. */
  workingDays: number;
}

/** When in the day consultations are recorded, by service, over the last weeks. */
export const fetchHourlyConsultations = async (day: string, span = 28): Promise<HourlyActivity> => {
  const rows = await readAll<{ service: Service; created_at: string; consultation_date: string }>((from, to) =>
    client()
      .from('consultations')
      .select('service, created_at, consultation_date')
      .gte('consultation_date', addDays(day, -span + 1))
      .lte('consultation_date', day)
      .order('created_at')
      .range(from, to),
  );
  const workingDays = new Set(rows.map((r) => r.consultation_date)).size;
  const byService = new Map<Service, number[]>();
  for (const r of rows) {
    const hour = Number(centreParts(r.created_at).time.slice(0, 2));
    const hours = byService.get(r.service) ?? Array<number>(24).fill(0);
    hours[hour] += 1;
    byService.set(r.service, hours);
  }
  for (const [service, hours] of byService) byService.set(service, hours.map((n) => n / Math.max(1, workingDays)));
  return { byService, workingDays };
};

export interface MonthVisit {
  scheduled_on: string;
  status: string;
}

/** Medical visits planned in a month (YYYY-MM), cancelled ones left out. */
export const fetchMonthVisits = async (month: string): Promise<MonthVisit[]> => {
  const first = `${month}-01`;
  const last = addDays(addMonths(first, 1), -1);
  return readAll<MonthVisit>((from, to) =>
    client()
      .from('visit_appointments')
      .select('scheduled_on, status')
      .gte('scheduled_on', first)
      .lte('scheduled_on', last)
      .neq('status', 'cancelled')
      .order('scheduled_on')
      .range(from, to),
  );
};
