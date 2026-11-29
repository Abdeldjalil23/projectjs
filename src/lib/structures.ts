// The work structures followed by the centre (supabase/migrations/20261205000001_structures.sql):
// the reference list with places on the map, and their occupational health indicators — counts only,
// for reports.read.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';

export const STRUCTURE_KINDS = ['direction', 'region', 'base', 'site', 'other'] as const;
export type StructureKind = (typeof STRUCTURE_KINDS)[number];

export interface StructureFields {
  name: string;
  kind: StructureKind;
  wilaya: string | null;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  phone: string | null;
  /** Other spellings of the unit in the beneficiaries' files. */
  aliases: string[];
  active: boolean;
}

export interface Structure extends StructureFields {
  id: string;
}

export interface StructureFigures {
  id: string;
  workforce: number;
  agents: number;
  contractors: number;
  /** Seen in a periodic visit in the last twelve months. */
  examined: number;
  unfit_temporary: number;
  unfit_permanent: number;
  reservations: number;
  /** Work accidents of the last twelve months. */
  accidents: number;
}

export interface Overview {
  as_of: string;
  structures: StructureFigures[];
  unmatched: { unit: string; workforce: number }[];
  without_unit: number;
  all: { workforce: number; examined: number };
}

/** Algeria, roughly: positions outside are refused (the same bounds as the migration). */
export const LATITUDE = { min: 18.9, max: 37.2 };
export const LONGITUDE = { min: -8.7, max: 12.0 };

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string } | null): never => {
  const message = error?.message ?? '';
  const used = /Name already used by the structure (.*)$/.exec(message);
  if (used) throw new Error(i18n.t('structures.errors.used', { name: used[1] }));
  if (/structures_name_key|duplicate key/.test(message)) throw new Error(i18n.t('structures.errors.used', { name: '' }));
  if (/latitude_check|longitude_check|structures_check/.test(message)) throw new Error(i18n.t('structures.errors.position'));
  if (/Not allowed to read reports/.test(message)) throw new Error(i18n.t('reports.errors.notAllowed'));
  throw new Error(message || i18n.t('common.requestFailed'));
};

const numberOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export const fetchStructures = async (): Promise<Structure[]> => {
  const { data, error } = await client()
    .from('structures')
    .select('id, name, kind, wilaya, latitude, longitude, address, phone, aliases, active')
    .order('name');
  if (error) fail(error);
  // Postgres numerics arrive as text: positions are made numbers here.
  return ((data ?? []) as Structure[]).map((s) => ({ ...s, latitude: numberOrNull(s.latitude), longitude: numberOrNull(s.longitude), aliases: s.aliases ?? [] }));
};

export const fetchOverview = async (): Promise<Overview> => {
  const { data, error } = await client().rpc('structure_overview');
  if (error) fail(error);
  return data as Overview;
};

const clean = (f: StructureFields) => ({
  name: f.name.trim(),
  kind: f.kind,
  wilaya: f.wilaya?.trim() || null,
  latitude: f.latitude,
  longitude: f.longitude,
  address: f.address?.trim() || null,
  phone: f.phone?.trim() || null,
  aliases: f.aliases.map((a) => a.trim()).filter(Boolean),
  active: f.active,
});

export const saveStructure = async (fields: StructureFields, id?: string) => {
  const { error } = id
    ? await client().from('structures').update(clean(fields)).eq('id', id)
    : await client().from('structures').insert(clean(fields));
  if (error) fail(error);
};

/** Adds a spelling found in the files to a structure: its workers are then counted with it. */
export const addSpelling = async (structure: Structure, unit: string) => {
  await saveStructure({ ...structure, aliases: [...structure.aliases, unit] }, structure.id);
};

export const deleteStructure = async (id: string) => {
  const { error } = await client().from('structures').delete().eq('id', id);
  if (error) fail(error);
};

/** Share of the workforce seen in a periodic visit in the last twelve months (0 to 1), or null. */
export const coverage = (f: Pick<StructureFigures, 'workforce' | 'examined'> | undefined) =>
  f && f.workforce > 0 ? f.examined / f.workforce : null;

/** Green from 80 %, amber from 50 %, red below; grey without workforce. */
export const coverageColor = (c: number | null) => (c === null ? '#9ca3af' : c >= 0.8 ? '#16a34a' : c >= 0.5 ? '#f59e0b' : '#dc2626');
