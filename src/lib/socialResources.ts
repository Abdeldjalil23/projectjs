// The resources library of the social service (supabase/migrations/20261203000001_social_services.sql):
// documents kept in the private storage bucket "social-resources", useful links, and the directory
// of partner bodies people are referred to. Files are opened through links that expire after a
// minute, never through a public address.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';
import { intlLocale } from '@/lib/format';
import { CASE_CATEGORIES, type CaseCategory } from '@/lib/socialCases';

export const RESOURCE_KINDS = ['document', 'link', 'contact'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
/** The subjects are those of the case files: what helps a case is found by its reason. */
export const RESOURCE_TOPICS = CASE_CATEGORIES;
export type ResourceTopic = CaseCategory;

export const RESOURCE_BUCKET = 'social-resources';
export const MAX_FILE_SIZE = 10 * 1024 * 1024;
/** What the bucket accepts (the same list as in the migration). */
export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export const FILE_ACCEPT = Object.keys(FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(',');

export interface ResourceFields {
  kind: ResourceKind;
  title: string;
  topic: ResourceTopic;
  description: string | null;
  url: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

export interface Resource extends ResourceFields {
  id: string;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  author_name: string | null;
  updated_at: string;
}

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string } | null): never => {
  const message = error?.message ?? '';
  if (/url_check/.test(message)) throw new Error(i18n.t('resources.errors.url'));
  if (/email_check/.test(message)) throw new Error(i18n.t('resources.errors.email'));
  if (/social_resources_check4/.test(message)) throw new Error(i18n.t('resources.errors.contact'));
  if (/not in the storage/.test(message)) throw new Error(i18n.t('resources.errors.upload'));
  if (/mime type|not supported/i.test(message)) throw new Error(i18n.t('resources.errors.fileType'));
  if (/exceeded the maximum|too large|Payload too large/i.test(message)) throw new Error(i18n.t('resources.errors.fileSize'));
  throw new Error(message || i18n.t('common.requestFailed'));
};

const extension = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** Why a file cannot be added, or null. */
export const fileProblem = (file: File): string | null => {
  if (!FILE_TYPES[extension(file.name)]) return i18n.t('resources.errors.fileType');
  if (file.size === 0) return i18n.t('resources.errors.fileEmpty');
  if (file.size > MAX_FILE_SIZE) return i18n.t('resources.errors.fileSize');
  return null;
};

/** A name safe for a storage path: accents removed, other signs replaced, extension kept. */
export const safeFileName = (name: string) => {
  const ext = extension(name);
  const base = name
    .slice(0, ext ? -(ext.length + 1) : undefined)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|_+$/g, '')
    .slice(0, 100);
  return `${base || 'document'}${ext ? `.${ext}` : ''}`;
};

/** Most entries listed at once. */
export const RESOURCE_LIMIT = 300;

export const fetchResources = async ({ kind, topic, search }: { kind: ResourceKind | 'all'; topic: ResourceTopic | 'all'; search: string }) => {
  let query = client().from('social_resources').select('*');
  if (kind !== 'all') query = query.eq('kind', kind);
  if (topic !== 'all') query = query.eq('topic', topic);
  const words = search.trim().replace(/[%_,()"\\*:]/g, ' ').split(/\s+/).filter(Boolean);
  for (const word of words) query = query.or(`title.ilike.%${word}%,description.ilike.%${word}%,address.ilike.%${word}%`);
  const { data, error } = await query.order('title').limit(RESOURCE_LIMIT);
  if (error) fail(error);
  return (data ?? []) as Resource[];
};

const textFields = (fields: ResourceFields) => {
  const contact = fields.kind === 'contact';
  return {
    title: fields.title.trim(),
    topic: fields.topic,
    description: fields.description?.trim() || null,
    url: fields.kind === 'document' ? null : fields.url?.trim() || null,
    phone: contact ? fields.phone?.trim() || null : null,
    email: contact ? fields.email?.trim() || null : null,
    address: contact ? fields.address?.trim() || null : null,
  };
};

const upload = async (file: File) => {
  const path = `resources/${crypto.randomUUID()}/${safeFileName(file.name)}`;
  const { error } = await client()
    .storage.from(RESOURCE_BUCKET)
    .upload(path, file, { contentType: FILE_TYPES[extension(file.name)], upsert: false });
  if (error) fail(error);
  return { file_path: path, file_name: file.name.slice(0, 180), file_size: file.size, mime_type: FILE_TYPES[extension(file.name)] };
};

const removeFile = async (path: string | null) => {
  if (!path) return;
  // A file left behind takes room but shows nothing: the entry that pointed to it is gone.
  await client().storage.from(RESOURCE_BUCKET).remove([path]);
};

/**
 * Adds an entry, or changes one. A document's file is sent first (its entry checks it is there);
 * when the entry cannot be saved, the file just sent is taken away again. A replaced file is
 * removed once the entry points to the new one.
 */
export const saveResource = async (fields: ResourceFields, file: File | null, current?: Resource) => {
  const sent = file ? await upload(file) : null;
  try {
    if (current) {
      const { error } = await client()
        .from('social_resources')
        .update({ ...textFields(fields), ...(sent ?? {}) })
        .eq('id', current.id);
      if (error) fail(error);
    } else {
      const { error } = await client().from('social_resources').insert({ kind: fields.kind, ...textFields(fields), ...(sent ?? {}) });
      if (error) fail(error);
    }
  } catch (e) {
    if (sent) await removeFile(sent.file_path);
    throw e;
  }
  if (sent && current?.file_path) await removeFile(current.file_path);
};

export const deleteResource = async (resource: Resource) => {
  const { error } = await client().from('social_resources').delete().eq('id', resource.id);
  if (error) fail(error);
  await removeFile(resource.file_path);
};

/** A link to the file, valid one minute: shown in the browser, or saved under its name. */
export const fileLink = async (resource: Resource, download: boolean) => {
  if (!resource.file_path) throw new Error(i18n.t('common.requestFailed'));
  const { data, error } = await client()
    .storage.from(RESOURCE_BUCKET)
    .createSignedUrl(resource.file_path, 60, download ? { download: resource.file_name ?? true } : undefined);
  if (error || !data?.signedUrl) fail(error);
  return data!.signedUrl;
};

/** "2.4 MB", "830 KB". */
export const fileSizeLabel = (bytes: number | null, lang: string) => {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  const format = (n: number) => new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
  return mb >= 1 ? `${format(mb)} ${i18n.t('resources.mb')}` : `${format(Math.max(1, bytes / 1024))} ${i18n.t('resources.kb')}`;
};
