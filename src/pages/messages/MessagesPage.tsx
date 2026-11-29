// Messages between colleagues: the conversations (the most recent first, with what is unread), one
// conversation, and writing to a colleague. Only the two people of a conversation read it. On a
// phone, the list and the conversation take the screen in turn.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { toast } from 'sonner';
import { ArrowLeft, Check, CheckCheck, Lock, MessageSquarePlus, Search, Send, ShieldAlert } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { intlLocale } from '@/lib/format';
import { Contact, MAX_MESSAGE, Message, Thread, fetchContacts, fetchConversation, fetchThreads, markRead, sendMessage } from '@/lib/messages';
import { cn } from '@/lib/utils';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

const initials = (name: string | null | undefined) =>
  (name ?? '?')
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w[0] ?? ''))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

const Avatar = ({ name, muted }: { name: string | null | undefined; muted?: boolean }) => (
  <span
    className={cn(
      'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
      muted ? 'bg-muted text-muted-foreground' : 'bg-primary/15 text-primary',
    )}
    aria-hidden
  >
    {initials(name)}
  </span>
);

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Hours, dates and day names in the language of the page. */
const useTimes = () => {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const longDate = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return {
    /** In the list: the hour today, else the date. */
    short: (iso: string) => {
      const d = new Date(iso);
      return sameDay(d, new Date()) ? time.format(d) : shortDate.format(d);
    },
    time: (iso: string) => time.format(new Date(iso)),
    /** Above the messages of a day. */
    day: (iso: string) => {
      const d = new Date(iso);
      const now = new Date();
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      if (sameDay(d, now)) return t('messages.today');
      if (sameDay(d, yesterday)) return t('messages.yesterday');
      return longDate.format(d);
    },
  };
};

const roleName = (t: TFunction, code: string | null | undefined) => (code ? t(`roles.${code}`, { defaultValue: code }) : '');

/** Choosing the colleague to write to. */
const ContactPicker = ({ onPick, onClose }: { onPick: (c: Contact) => void; onClose: () => void }) => {
  const { t } = useTranslation();
  const contacts = useQuery({ queryKey: ['messages', 'contacts'], queryFn: fetchContacts, staleTime: 60_000 });
  const [search, setSearch] = useState('');
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = (contacts.data ?? []).filter((c) => {
    const text = `${c.full_name} ${roleName(t, c.role_code)} ${c.specialty ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('messages.newTitle')}</DialogTitle>
          <DialogDescription>{t('messages.newHint')}</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus className="ps-9" placeholder={t('messages.searchContacts')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="max-h-80 overflow-y-auto rounded-md border">
          {contacts.isLoading ? (
            <p className="p-4 text-sm text-muted-foreground">{t('common.loading')}</p>
          ) : contacts.isError ? (
            <p className="p-4 text-sm text-destructive">{errorText(contacts.error, t('common.requestFailed'))}</p>
          ) : list.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{t('messages.noContact')}</p>
          ) : (
            <ul className="divide-y" data-testid="contacts">
              {list.map((c) => (
                <li key={c.id}>
                  <button type="button" className="flex w-full items-center gap-3 p-3 text-start hover:bg-muted/50" onClick={() => onPick(c)}>
                    <Avatar name={c.full_name} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.full_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {roleName(t, c.role_code)}
                        {c.specialty ? ` · ${c.specialty}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

const Conversation = ({ other, onBack }: { other: { id: string; name: string | null; role: string | null; active: boolean }; onBack: () => void }) => {
  const { t } = useTranslation();
  const times = useTimes();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const messages = useQuery({
    queryKey: ['messages', 'conversation', other.id],
    queryFn: () => fetchConversation(other.id),
    refetchInterval: 8_000,
  });
  const list = messages.data ?? [];
  const unreadFromOther = list.some((m) => m.sender_id === other.id && !m.read_at);

  // What the colleague sent is read once it is on screen.
  useEffect(() => {
    if (!unreadFromOther) return;
    markRead(other.id)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['messages', 'threads'] });
        queryClient.invalidateQueries({ queryKey: ['messages', 'unread'] });
      })
      .catch(() => undefined);
  }, [unreadFromOther, other.id, queryClient]);

  // The newest message in view.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [list.length, other.id]);

  const send = useMutation({
    mutationFn: () => sendMessage(other.id, text),
    onSuccess: () => {
      setText('');
      queryClient.invalidateQueries({ queryKey: ['messages', 'conversation', other.id] });
      queryClient.invalidateQueries({ queryKey: ['messages', 'threads'] });
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const submit = () => {
    if (!text.trim() || send.isPending) return;
    send.mutate();
  };
  // Between two people, a message the colleague did not send is one's own.
  const isMine = (m: Message) => m.sender_id !== other.id;
  const lastMine = [...list].reverse().find(isMine);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b p-3">
        <Button variant="ghost" size="icon" className="h-8 w-8 md:hidden" onClick={onBack} aria-label={t('messages.back')}>
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <Avatar name={other.name} muted={!other.active} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{other.name ?? t('messages.unknown')}</p>
          <p className="truncate text-xs text-muted-foreground">{other.active ? roleName(t, other.role) : t('messages.closedAccount')}</p>
        </div>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-muted/20 p-4" data-testid="conversation">
        {messages.isLoading ? (
          <p className="text-center text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : messages.isError ? (
          <p className="text-center text-sm text-destructive">{errorText(messages.error, t('common.requestFailed'))}</p>
        ) : list.length === 0 ? (
          <p className="pt-10 text-center text-sm text-muted-foreground">{t('messages.startHint', { name: other.name ?? '' })}</p>
        ) : (
          list.map((m: Message, i) => {
            const mine = isMine(m);
            const newDay = i === 0 || !sameDay(new Date(list[i - 1].created_at), new Date(m.created_at));
            return (
              <div key={m.id}>
                {newDay && (
                  <p className="my-3 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground first-letter:uppercase">{times.day(m.created_at)}</p>
                )}
                <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div
                    data-testid="message"
                    data-mine={mine}
                    className={cn(
                      'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[70%]',
                      mine ? 'rounded-ee-sm bg-primary text-primary-foreground' : 'rounded-es-sm border bg-card',
                    )}
                  >
                    {/* Each message in the direction of its own text: French stays left to right on an Arabic page. */}
                    <p dir="auto" className="whitespace-pre-wrap break-words">
                      {m.body}
                    </p>
                    <p className={cn('mt-1 flex items-center justify-end gap-1 text-[10px]', mine ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                      {times.time(m.created_at)}
                      {mine && m.id === lastMine?.id && (
                        <span className="inline-flex items-center gap-0.5" data-testid="receipt">
                          {m.read_at ? <CheckCheck className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                          {m.read_at ? t('messages.read') : t('messages.sent')}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {other.active ? (
        <form
          className="space-y-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="flex items-end gap-2">
            <Textarea
              id="message-body"
              // Empty, it follows the page (its hint is in the page's language); typed in, its text.
              dir={text ? 'auto' : undefined}
              rows={2}
              maxLength={MAX_MESSAGE}
              value={text}
              placeholder={t('messages.placeholder')}
              aria-label={t('messages.placeholder')}
              className="min-h-[2.75rem] resize-none"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift + Enter goes to the next line.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={!text.trim() || send.isPending} aria-label={t('messages.send')} title={t('messages.send')}>
              <Send className="h-4 w-4 rtl:-scale-x-100" />
            </Button>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            {t('messages.noMedical')}
          </p>
        </form>
      ) : (
        <p className="flex items-center gap-2 border-t p-3 text-sm text-muted-foreground">
          <Lock className="h-4 w-4" />
          {t('messages.cannotWrite')}
        </p>
      )}
    </div>
  );
};

export const MessagesPage = () => {
  const { t } = useTranslation();
  const times = useTimes();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('with');
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  // A colleague chosen for a first message, before the conversation exists.
  const [picked, setPicked] = useState<Contact | null>(null);

  const threads = useQuery({ queryKey: ['messages', 'threads'], queryFn: fetchThreads, refetchInterval: 15_000 });
  const contacts = useQuery({ queryKey: ['messages', 'contacts'], queryFn: fetchContacts, staleTime: 60_000, enabled: Boolean(selectedId) });
  const select = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('with', id);
    else next.delete('with');
    setParams(next, { replace: !id });
  };

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (threads.data ?? []).filter((th) => words.every((w) => `${th.full_name ?? ''} ${roleName(t, th.role_code)}`.toLowerCase().includes(w)));

  const other = useMemo(() => {
    if (!selectedId) return null;
    const thread = threads.data?.find((th) => th.other_id === selectedId);
    if (thread) return { id: thread.other_id, name: thread.full_name, role: thread.role_code, active: thread.active };
    const contact = (picked?.id === selectedId ? picked : null) ?? contacts.data?.find((c) => c.id === selectedId);
    if (contact) return { id: contact.id, name: contact.full_name, role: contact.role_code, active: true };
    return null;
  }, [selectedId, threads.data, contacts.data, picked]);

  return (
    <AppLayout title={t('messages.title')}>
      <div className="grid h-[calc(100dvh-10.5rem)] min-h-[480px] overflow-hidden rounded-lg border bg-card md:grid-cols-[20rem_1fr]">
        <aside className={cn('flex min-h-0 flex-col border-e', selectedId && 'hidden md:flex')} aria-label={t('messages.conversations')}>
          <div className="space-y-3 border-b p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{t('messages.conversations')}</h2>
              <Button size="sm" onClick={() => setPicking(true)}>
                <MessageSquarePlus className="me-2 h-4 w-4" />
                {t('messages.new')}
              </Button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="ps-9" placeholder={t('messages.searchThreads')} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {threads.isLoading ? (
              <p className="p-4 text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : threads.isError ? (
              <p className="p-4 text-sm text-destructive">{errorText(threads.error, t('common.requestFailed'))}</p>
            ) : shown.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">{(threads.data ?? []).length === 0 ? t('messages.noThread') : t('messages.noMatch')}</p>
            ) : (
              <ul className="divide-y">
                {shown.map((th: Thread) => (
                  <li key={th.other_id}>
                    <button
                      type="button"
                      data-testid="thread"
                      aria-current={th.other_id === selectedId}
                      onClick={() => select(th.other_id)}
                      className={cn('flex w-full items-start gap-3 p-3 text-start hover:bg-muted/50', th.other_id === selectedId && 'bg-primary/5')}
                    >
                      <Avatar name={th.full_name} muted={!th.active} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={cn('truncate', th.unread > 0 ? 'font-semibold' : 'font-medium')}>{th.full_name ?? t('messages.unknown')}</span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">{times.short(th.last_at)}</span>
                        </span>
                        <span className="flex items-center justify-between gap-2">
                          <span className={cn('flex min-w-0 gap-1 text-xs', th.unread > 0 ? 'text-foreground' : 'text-muted-foreground')}>
                            {th.last_from_me && <span className="shrink-0">{t('messages.you')}</span>}
                            {/* In the direction of its text, so that its beginning shows and the end is cut. */}
                            <span dir="auto" className="min-w-0 truncate">
                              {th.last_body}
                            </span>
                          </span>
                          {th.unread > 0 && (
                            <Badge className="h-5 min-w-5 shrink-0 justify-center rounded-full px-1.5 text-[10px]" aria-label={t('messages.unread', { count: th.unread })}>
                              {th.unread}
                            </Badge>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <section className={cn('min-h-0 flex-col', selectedId ? 'flex' : 'hidden md:flex')}>
          {other ? (
            <Conversation key={other.id} other={other} onBack={() => select(null)} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
              <MessageSquarePlus className="h-8 w-8 text-primary/60" />
              <p>{selectedId && (threads.isLoading || contacts.isLoading) ? t('common.loading') : t('messages.choose')}</p>
              <p className="flex max-w-sm items-center gap-1.5 text-xs">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                {t('messages.private')}
              </p>
            </div>
          )}
        </section>
      </div>
      {picking && (
        <ContactPicker
          onClose={() => setPicking(false)}
          onPick={(c) => {
            setPicked(c);
            setPicking(false);
            select(c.id);
          }}
        />
      )}
    </AppLayout>
  );
};

export default MessagesPage;
