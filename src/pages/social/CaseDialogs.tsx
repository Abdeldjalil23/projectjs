// Dialogs of the social case files: opening a case for a beneficiary, and a case with its
// follow-up notes, where it is updated, closed with its outcome, or reopened.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { UseQueryResult, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FolderOpen, Lock, LockOpen, Plus } from 'lucide-react';
import PersonPicker from '@/components/shared/PersonPicker';
import { SatisfactionInput, SatisfactionStars } from '@/components/shared/Satisfaction';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { PersonRef, personLabel } from '@/lib/beneficiaries';
import { searchActiveBeneficiaries } from '@/lib/careRequests';
import {
  CASE_CATEGORIES,
  CASE_PRIORITIES,
  CaseCategory,
  CaseNote,
  CasePriority,
  CaseStatus,
  NOTE_KINDS,
  NoteKind,
  SocialCase,
  addNote,
  fetchCase,
  fetchNotes,
  openCase,
  updateCase,
} from '@/lib/socialCases';
import { today } from '@/lib/visits';
import RelatedResources from './RelatedResources';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export const StatusBadge = ({ status }: { status: CaseStatus }) => {
  const { t } = useTranslation();
  const variant = status === 'closed' ? 'secondary' : status === 'open' ? 'default' : 'outline';
  return <Badge variant={variant}>{t(`social.statuses.${status}`)}</Badge>;
};

export const PriorityBadge = ({ priority }: { priority: CasePriority }) => {
  const { t } = useTranslation();
  return priority === 'urgent' ? <Badge variant="destructive">{t('social.priorities.urgent')}</Badge> : null;
};

const invalidate = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: ['social-cases'] });
  queryClient.invalidateQueries({ queryKey: ['social-case'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard', 'social'] });
};

/** Opens a case; `person` is fixed when the dialog is opened from the patient file. */
export const NewCaseDialog = ({ person: fixed, onClose, onOpened }: { person?: PersonRef; onClose: () => void; onOpened?: (id: string) => void }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [person, setPerson] = useState<PersonRef | null>(fixed ?? null);
  const [category, setCategory] = useState<CaseCategory>('financial');
  const [priority, setPriority] = useState<CasePriority>('normal');
  const [summary, setSummary] = useState('');

  const save = useMutation({
    mutationFn: () => openCase({ beneficiary_id: person!.id, category, priority, summary }),
    onSuccess: (c) => {
      invalidate(queryClient);
      toast.success(t('social.openedToast', { number: c.number }));
      onClose();
      onOpened?.(c.id);
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!person) return void toast.error(t('social.choosePerson'));
            if (summary.trim().length < 3) return void toast.error(t('social.errors.summary'));
            save.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('social.new')}</DialogTitle>
            <DialogDescription>{t('social.confidential')}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="case-person">{t('social.person')} *</Label>
              {fixed ? (
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{personLabel(fixed)}</p>
              ) : (
                <PersonPicker
                  id="case-person"
                  value={person}
                  onChange={setPerson}
                  search={searchActiveBeneficiaries}
                  queryKey="social-beneficiaries"
                  placeholder={t('careRequests.form.beneficiaryPlaceholder')}
                  searchPlaceholder={t('careRequests.form.beneficiarySearch')}
                  empty={t('careRequests.form.beneficiaryNone')}
                  clearLabel={t('careRequests.form.beneficiaryClear')}
                />
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="case-category">{t('social.category')}</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as CaseCategory)}>
                  <SelectTrigger id="case-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CASE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`social.categories.${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="case-priority">{t('social.priority')}</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as CasePriority)}>
                  <SelectTrigger id="case-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CASE_PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>
                        {t(`social.priorities.${p}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="case-summary">{t('social.summary')} *</Label>
              <Textarea id="case-summary" rows={5} maxLength={4000} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder={t('social.summaryHint')} />
            </div>
          </div>
          <DialogFooter className="mt-6 gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? t('common.saving') : t('social.openCase')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** One case: its situation, its notes, and closing or reopening it. */
export const CaseDialog = ({ caseId, onClose }: { caseId: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const formatDate = useDateFormat();
  const queryClient = useQueryClient();
  const writes = can('social_cases.write');
  const current = useQuery({ queryKey: ['social-case', caseId], queryFn: () => fetchCase(caseId) });
  const notes = useQuery({ queryKey: ['social-case', caseId, 'notes'], queryFn: () => fetchNotes(caseId) });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl" data-testid="case-dialog">
        {current.isLoading || current.isError ? (
          <>
            <DialogTitle className="sr-only">{t('social.title')}</DialogTitle>
            {current.isLoading ? (
              <p className="py-10 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : (
              <p className="py-10 text-center text-sm text-destructive">{errorText(current.error, t('common.requestFailed'))}</p>
            )}
          </>
        ) : (
          <CaseBody
            item={current.data!}
            notes={notes}
            writes={writes}
            formatDate={formatDate}
            onChanged={() => invalidate(queryClient)}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

const CaseBody = ({
  item,
  notes,
  writes,
  formatDate,
  onChanged,
  onClose,
}: {
  item: SocialCase;
  notes: UseQueryResult<CaseNote[]>;
  writes: boolean;
  formatDate: (v: string | null | undefined) => string;
  onChanged: () => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const closed = item.status === 'closed';
  const editable = writes && !closed;
  const [category, setCategory] = useState<CaseCategory>(item.category);
  const [priority, setPriority] = useState<CasePriority>(item.priority);
  const [summary, setSummary] = useState(item.summary);
  const dirty = category !== item.category || priority !== item.priority || summary.trim() !== item.summary;
  const [note, setNote] = useState<{ date: string; kind: NoteKind; text: string }>({ date: today(), kind: 'interview', text: '' });
  const [closing, setClosing] = useState(false);
  const [outcome, setOutcome] = useState('');
  const [satisfaction, setSatisfaction] = useState<number | null>(null);

  const save = useMutation({
    mutationFn: () => updateCase(item.id, { category, priority, summary: summary.trim() }),
    onSuccess: () => {
      onChanged();
      toast.success(t('social.saved'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const write = useMutation({
    mutationFn: () => addNote({ case_id: item.id, note_date: note.date, kind: note.kind, note: note.text }),
    onSuccess: () => {
      onChanged();
      setNote({ date: today(), kind: 'interview', text: '' });
      toast.success(t('social.noteAdded'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const setStatus = useMutation({
    mutationFn: (status: CaseStatus) => updateCase(item.id, status === 'closed' ? { status, outcome: outcome.trim(), satisfaction } : { status }),
    onSuccess: (_, status) => {
      onChanged();
      setClosing(false);
      toast.success(status === 'closed' ? t('social.closedDone') : t('social.reopened'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });

  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="font-mono text-base">{item.number}</DialogTitle>
          <StatusBadge status={item.status} />
          <PriorityBadge priority={item.priority} />
        </div>
        <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium text-foreground">{item.beneficiary ? personLabel(item.beneficiary) : '—'}</span>
          <span>
            {t('social.openedOn', { date: formatDate(item.opened_on) })}
            {item.worker_name ? ` — ${item.worker_name}` : ''}
          </span>
          {item.beneficiary && can('beneficiaries.read') && (
            <Link to={`/beneficiaries/${item.beneficiary.id}?tab=social`} className="inline-flex items-center gap-1 text-primary hover:underline" onClick={onClose}>
              <FolderOpen className="h-3.5 w-3.5" />
              {t('social.openFile')}
            </Link>
          )}
        </DialogDescription>
      </DialogHeader>

      <section className="mt-4 grid gap-4 rounded-md border p-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="case-edit-category">{t('social.category')}</Label>
          <Select value={category} onValueChange={(v) => setCategory(v as CaseCategory)} disabled={!editable}>
            <SelectTrigger id="case-edit-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CASE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(`social.categories.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="case-edit-priority">{t('social.priority')}</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as CasePriority)} disabled={!editable}>
            <SelectTrigger id="case-edit-priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CASE_PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {t(`social.priorities.${p}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="case-edit-summary">{t('social.summary')}</Label>
          <Textarea id="case-edit-summary" rows={4} maxLength={4000} value={summary} onChange={(e) => setSummary(e.target.value)} disabled={!editable} />
        </div>
        {editable && dirty && (
          <div className="sm:col-span-2">
            <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending || summary.trim().length < 3}>
              {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        )}
        {closed && (
          <div className="rounded-md bg-muted/50 p-3 text-sm sm:col-span-2">
            <p className="font-semibold">{t('social.outcomeOn', { date: formatDate(item.closed_on) })}</p>
            <p className="mt-1 whitespace-pre-line">{item.outcome}</p>
            {item.satisfaction !== null && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {t('social.satisfaction')}
                <SatisfactionStars value={item.satisfaction} />
              </p>
            )}
          </div>
        )}
      </section>

      <section className="mt-6">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t('social.followUp')}</h3>
        {editable && (
          <form
            className="mb-4 grid gap-3 rounded-md border border-dashed p-3 sm:grid-cols-[10rem_12rem_1fr]"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.text.trim().length < 2) return void toast.error(t('social.errors.note'));
              write.mutate();
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="note-date" className="text-xs">
                {t('social.noteDate')}
              </Label>
              <Input id="note-date" type="date" max={today()} value={note.date} onChange={(e) => setNote((n) => ({ ...n, date: e.target.value }))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="note-kind" className="text-xs">
                {t('social.noteKind')}
              </Label>
              <Select value={note.kind} onValueChange={(v) => setNote((n) => ({ ...n, kind: v as NoteKind }))}>
                <SelectTrigger id="note-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NOTE_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`social.noteKinds.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5 sm:col-span-3">
              <Label htmlFor="note-text" className="text-xs">
                {t('social.note')}
              </Label>
              <Textarea id="note-text" rows={3} maxLength={4000} value={note.text} onChange={(e) => setNote((n) => ({ ...n, text: e.target.value }))} />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" size="sm" disabled={write.isPending}>
                <Plus className="me-2 h-4 w-4" />
                {t('social.addNote')}
              </Button>
            </div>
          </form>
        )}
        {notes.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : notes.isError ? (
          <p className="text-sm text-destructive">{errorText(notes.error, t('common.requestFailed'))}</p>
        ) : (notes.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('social.noNotes')}</p>
        ) : (
          <ol className="relative space-y-4 border-s ps-5">
            {notes.data!.map((n) => (
              <li key={n.id} className="relative">
                <span className="absolute -start-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{t(`social.noteKinds.${n.kind}`)}</span> · {formatDate(n.note_date)}
                  {n.author_name ? ` · ${n.author_name}` : ''}
                </p>
                <p className="mt-1 whitespace-pre-line text-sm">{n.note}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {can('social_resources.read') && <RelatedResources topic={item.category} />}

      {writes && closing && (
        <section className="mt-6 grid gap-2 rounded-md border border-primary/40 bg-primary/5 p-4">
          <Label htmlFor="case-outcome">{t('social.outcome')} *</Label>
          <Textarea id="case-outcome" rows={3} maxLength={2000} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder={t('social.outcomeHint')} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-sm">{t('social.satisfactionAsk')}</span>
            <SatisfactionInput value={satisfaction} onChange={setSatisfaction} label={t('social.satisfaction')} />
            <span className="text-xs text-muted-foreground">{t('social.satisfactionHint')}</span>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setClosing(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              disabled={setStatus.isPending}
              onClick={() => (outcome.trim().length < 3 ? toast.error(t('social.errors.outcome')) : setStatus.mutate('closed'))}
            >
              {t('social.confirmClose')}
            </Button>
          </div>
        </section>
      )}

      <DialogFooter className="mt-6 gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('visits.close')}
        </Button>
        {writes && !closed && !closing && (
          <Button type="button" variant="secondary" onClick={() => setClosing(true)}>
            <Lock className="me-2 h-4 w-4" />
            {t('social.closeCase')}
          </Button>
        )}
        {writes && closed && (
          <Button type="button" variant="secondary" disabled={setStatus.isPending} onClick={() => setStatus.mutate('in_progress')}>
            <LockOpen className="me-2 h-4 w-4" />
            {t('social.reopen')}
          </Button>
        )}
      </DialogFooter>
    </>
  );
};
