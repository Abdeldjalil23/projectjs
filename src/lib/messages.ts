// Messages between staff accounts (supabase/migrations/20261204000001_staff_messages.sql). A message
// is read only by its sender and its recipient; the server gives the sender and the time, and the
// recipient marks it read. The page asks for news every few seconds while it is open.
import { supabase } from '@/lib/supabase';
import i18n from '@/i18n';

export interface Contact {
  id: string;
  full_name: string;
  role_code: string;
  specialty: string | null;
}

export interface Thread {
  other_id: string;
  full_name: string | null;
  role_code: string | null;
  /** False once the colleague's account is closed: the conversation stays, writing stops. */
  active: boolean;
  last_body: string;
  last_at: string;
  last_from_me: boolean;
  unread: number;
}

export interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export const MAX_MESSAGE = 4000;
/** Messages of a conversation loaded at once, the most recent ones. */
export const CONVERSATION_LIMIT = 200;

const client = () => {
  if (!supabase) throw new Error(i18n.t('common.serverNotConfigured'));
  return supabase;
};

const fail = (error: { message?: string } | null): never => {
  const message = error?.message ?? '';
  if (/cannot receive messages/.test(message)) throw new Error(i18n.t('messages.errors.recipient'));
  if (/Not allowed to use messages|row-level security/.test(message)) throw new Error(i18n.t('messages.errors.notAllowed'));
  if (/staff_messages_body_check/.test(message)) throw new Error(i18n.t('messages.errors.length'));
  throw new Error(message || i18n.t('common.requestFailed'));
};

export const fetchContacts = async (): Promise<Contact[]> => {
  const { data, error } = await client().rpc('message_contacts');
  if (error) fail(error);
  return (data ?? []) as Contact[];
};

export const fetchThreads = async (): Promise<Thread[]> => {
  const { data, error } = await client().rpc('message_threads');
  if (error) fail(error);
  return ((data ?? []) as Thread[]).map((t) => ({ ...t, unread: Number(t.unread) }));
};

/** The conversation with one colleague, oldest first (the last CONVERSATION_LIMIT messages). */
export const fetchConversation = async (otherId: string): Promise<Message[]> => {
  // Only one's own messages come back (row level security): those sent by or to the colleague are
  // the conversation.
  const { data, error } = await client()
    .from('staff_messages')
    .select('id, sender_id, recipient_id, body, created_at, read_at')
    .or(`sender_id.eq.${otherId},recipient_id.eq.${otherId}`)
    .order('created_at', { ascending: false })
    .limit(CONVERSATION_LIMIT);
  if (error) fail(error);
  return ((data ?? []) as Message[]).reverse();
};

export const sendMessage = async (recipientId: string, body: string) => {
  const { error } = await client().from('staff_messages').insert({ recipient_id: recipientId, body: body.trim() });
  if (error) fail(error);
};

/** Marks read what the colleague sent; returns how many messages were unread. */
export const markRead = async (otherId: string) => {
  const { data, error } = await client().rpc('mark_messages_read', { p_from: otherId });
  if (error) fail(error);
  return Number(data ?? 0);
};

/** Messages received and not read yet, for the menu. */
export const countUnread = async () => {
  // The Auth id of the account (the "userId" of the app is the staff login name).
  const { data: auth } = await client().auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return 0;
  const { count, error } = await client()
    .from('staff_messages')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_id', me)
    .is('read_at', null);
  if (error) fail(error);
  return count ?? 0;
};
