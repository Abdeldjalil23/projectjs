// Dialogs of the social programmes: organising one, and a programme with its participants, where
// people are registered, their attendance and satisfaction recorded, and the programme cancelled or
// restored.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Ban, CalendarDays, FolderOpen, MapPin, RotateCcw, Trash2, UserPlus, Users } from 'lucide-react';
import PersonPicker from '@/components/shared/PersonPicker';
import { SatisfactionInput, SatisfactionStars } from '@/components/shared/Satisfaction';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useProgrammeDates } from '@/hooks/useProgrammeDates';
import { PersonRef, personLabel } from '@/lib/beneficiaries';
import { searchActiveBeneficiaries } from '@/lib/careRequests';
import {
  ATTENDANCES,
  Attendance,
  PROGRAMME_KINDS,
  Participant,
  Programme,
  ProgrammeFields,
  ProgrammeKind,
  ProgrammeState,
  createProgramme,
  fetchParticipants,
  fetchProgramme,
  registerParticipant,
  removeParticipant,
  setCancelled,
  updateParticipant,
  updateProgramme,
} from '@/lib/socialProgrammes';
import { today } from '@/lib/visits';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

const invalidate = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: ['social-programmes'] });
  queryClient.invalidateQueries({ queryKey: ['social-programme'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard', 'programmes'] });
};

export const StateBadge = ({ state }: { state: ProgrammeState }) => {
  const { t } = useTranslation();
  const variant = state === 'ongoing' ? 'default' : state === 'cancelled' ? 'destructive' : state === 'finished' ? 'secondary' : 'outline';
  return <Badge variant={variant}>{t(`programmes.states.${state}`)}</Badge>;
};

const EMPTY: ProgrammeFields = {
  title: '',
  kind: 'awareness',
  description: null,
  starts_on: today(),
  ends_on: null,
  location: null,
  audience: null,
  capacity: null,
  facilitator: null,
};

/** The fields of a programme; `onSubmit` gets them checked. */
const ProgrammeForm = ({
  initial,
  disabled,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial: ProgrammeFields;
  disabled?: boolean;
  submitLabel: string;
  pending: boolean;
  onSubmit: (fields: ProgrammeFields) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation();
  const [f, setF] = useState<ProgrammeFields>(initial);
  const set = <K extends keyof ProgrammeFields>(key: K, value: ProgrammeFields[K]) => setF((x) => ({ ...x, [key]: value }));
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (f.title.trim().length < 3) return void toast.error(t('programmes.errors.title'));
        if (!f.starts_on) return void toast.error(t('programmes.errors.start'));
        if (f.ends_on && f.ends_on < f.starts_on) return void toast.error(t('programmes.errors.dates'));
        if (f.capacity !== null && (!Number.isInteger(f.capacity) || f.capacity < 1 || f.capacity > 5000)) return void toast.error(t('programmes.errors.capacityRange'));
        onSubmit(f);
      }}
    >
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="programme-title">{t('programmes.fields.title')} *</Label>
        <Input id="programme-title" maxLength={200} value={f.title} disabled={disabled} onChange={(e) => set('title', e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="programme-kind">{t('programmes.fields.kind')}</Label>
        <Select value={f.kind} onValueChange={(v) => set('kind', v as ProgrammeKind)} disabled={disabled}>
          <SelectTrigger id="programme-kind">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PROGRAMME_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {t(`programmes.kinds.${k}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="programme-capacity">{t('programmes.fields.capacity')}</Label>
        <Input
          id="programme-capacity"
          type="number"
          inputMode="numeric"
          min={1}
          max={5000}
          placeholder={t('programmes.fields.capacityHint')}
          value={f.capacity ?? ''}
          disabled={disabled}
          onChange={(e) => set('capacity', e.target.value === '' ? null : Number(e.target.value))}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="programme-start">{t('programmes.fields.starts')} *</Label>
        <Input id="programme-start" type="date" value={f.starts_on} disabled={disabled} onChange={(e) => set('starts_on', e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="programme-end">{t('programmes.fields.ends')}</Label>
        <Input id="programme-end" type="date" min={f.starts_on} value={f.ends_on ?? ''} disabled={disabled} onChange={(e) => set('ends_on', e.target.value || null)} />
        <p className="text-xs text-muted-foreground">{t('programmes.fields.endsHint')}</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="programme-location">{t('programmes.fields.location')}</Label>
        <Input id="programme-location" maxLength={200} value={f.location ?? ''} disabled={disabled} onChange={(e) => set('location', e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="programme-facilitator">{t('programmes.fields.facilitator')}</Label>
        <Input
          id="programme-facilitator"
          maxLength={200}
          placeholder={t('programmes.fields.facilitatorHint')}
          value={f.facilitator ?? ''}
          disabled={disabled}
          onChange={(e) => set('facilitator', e.target.value)}
        />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="programme-audience">{t('programmes.fields.audience')}</Label>
        <Input
          id="programme-audience"
          maxLength={300}
          placeholder={t('programmes.fields.audienceHint')}
          value={f.audience ?? ''}
          disabled={disabled}
          onChange={(e) => set('audience', e.target.value)}
        />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor="programme-description">{t('programmes.fields.description')}</Label>
        <Textarea id="programme-description" rows={3} maxLength={4000} value={f.description ?? ''} disabled={disabled} onChange={(e) => set('description', e.target.value)} />
      </div>
      {!disabled && (dirty || onCancel) && (
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          )}
          {dirty && (
            <Button type="submit" disabled={pending}>
              {pending ? t('common.saving') : submitLabel}
            </Button>
          )}
        </div>
      )}
    </form>
  );
};

export const NewProgrammeDialog = ({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: createProgramme,
    onSuccess: (id) => {
      invalidate(queryClient);
      toast.success(t('programmes.created'));
      onClose();
      onCreated?.(id);
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('programmes.new')}</DialogTitle>
          <DialogDescription>{t('programmes.newHint')}</DialogDescription>
        </DialogHeader>
        <div className="mt-2">
          <ProgrammeForm initial={EMPTY} submitLabel={t('programmes.create')} pending={create.isPending} onSubmit={(f) => create.mutate(f)} onCancel={onClose} />
        </div>
      </DialogContent>
    </Dialog>
  );
};

/** One programme: its details, its participants, and cancelling or restoring it. */
export const ProgrammeDialog = ({ programmeId, onClose }: { programmeId: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const current = useQuery({ queryKey: ['social-programme', programmeId], queryFn: () => fetchProgramme(programmeId) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl" data-testid="programme-dialog">
        {current.isLoading || current.isError ? (
          <>
            <DialogTitle className="sr-only">{t('programmes.title')}</DialogTitle>
            {current.isLoading ? (
              <p className="py-10 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : (
              <p className="py-10 text-center text-sm text-destructive">{errorText(current.error, t('common.requestFailed'))}</p>
            )}
          </>
        ) : (
          // A new key after each save: the form starts again from what was saved.
          <ProgrammeBody key={current.data!.updated_at} programme={current.data!} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
};

const ProgrammeBody = ({ programme: p, onClose }: { programme: Programme; onClose: () => void }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const formatDate = useDateFormat();
  const dates = useProgrammeDates();
  const queryClient = useQueryClient();
  const writes = can('social_programmes.write');
  const cancelled = p.state === 'cancelled';
  const started = p.starts_on <= today();
  const full = p.capacity !== null && p.registered >= p.capacity;
  const participants = useQuery({ queryKey: ['social-programme', p.id, 'participants'], queryFn: () => fetchParticipants(p.id) });
  const [person, setPerson] = useState<PersonRef | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [removing, setRemoving] = useState<Participant | null>(null);
  const changed = () => invalidate(queryClient);

  const save = useMutation({
    mutationFn: (fields: ProgrammeFields) => updateProgramme(p.id, fields),
    onSuccess: () => {
      changed();
      toast.success(t('programmes.saved'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const register = useMutation({
    mutationFn: (who: PersonRef) => registerParticipant(p.id, who.id),
    onSuccess: (_, who) => {
      changed();
      setPerson(null);
      toast.success(t('programmes.registered', { name: personLabel(who) }));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const mark = useMutation({
    mutationFn: ({ who, fields }: { who: Participant; fields: { attendance?: Attendance; satisfaction?: number | null } }) =>
      updateParticipant(p.id, who.beneficiary_id, fields),
    onSuccess: changed,
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const remove = useMutation({
    mutationFn: (who: Participant) => removeParticipant(p.id, who.beneficiary_id),
    onSuccess: () => {
      changed();
      setRemoving(null);
      toast.success(t('programmes.removed'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const cancel = useMutation({
    mutationFn: (value: string | null) => setCancelled(p.id, value),
    onSuccess: (_, value) => {
      changed();
      setCancelling(false);
      setReason('');
      toast.success(value ? t('programmes.cancelledDone') : t('programmes.restored'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });

  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="text-lg">{p.title}</DialogTitle>
          <StateBadge state={p.state} />
        </div>
        <DialogDescription className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-medium text-foreground">{t(`programmes.kinds.${p.kind}`)}</span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5" />
            {dates(p)}
          </span>
          {p.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {p.location}
            </span>
          )}
          {p.author_name && <span>{t('programmes.by', { name: p.author_name })}</span>}
        </DialogDescription>
      </DialogHeader>

      {cancelled && (
        <p className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <span className="font-semibold">{t('programmes.cancelledOn', { date: formatDate(p.cancelled_on) })}</span> — {p.cancel_reason}
        </p>
      )}

      <section className="mt-4 rounded-md border p-4">
        <ProgrammeForm
          initial={{
            title: p.title,
            kind: p.kind,
            description: p.description,
            starts_on: p.starts_on,
            ends_on: p.ends_on,
            location: p.location,
            audience: p.audience,
            capacity: p.capacity,
            facilitator: p.facilitator,
          }}
          disabled={!writes || cancelled}
          submitLabel={t('common.save')}
          pending={save.isPending}
          onSubmit={(f) => save.mutate(f)}
        />
      </section>

      <section className="mt-6" aria-labelledby="programme-participants">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h3 id="programme-participants" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {t('programmes.participants')}
          </h3>
          <Badge variant="outline" className="gap-1">
            <Users className="h-3.5 w-3.5" />
            {p.capacity !== null ? t('programmes.places', { count: p.registered, capacity: p.capacity }) : t('programmes.registeredCount', { count: p.registered })}
          </Badge>
          {started && p.registered > 0 && (
            <span className="text-xs text-muted-foreground">{t('programmes.attendedCount', { count: p.attended, absent: p.absent })}</span>
          )}
          <SatisfactionStars value={p.satisfaction} />
        </div>

        {writes && !cancelled && (
          <form
            className="mb-4 flex flex-wrap items-end gap-2 rounded-md border border-dashed p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!person) return void toast.error(t('social.choosePerson'));
              register.mutate(person);
            }}
          >
            <div className="grid min-w-[240px] flex-1 gap-1.5">
              <Label htmlFor="programme-person" className="text-xs">
                {t('programmes.addPerson')}
              </Label>
              <PersonPicker
                id="programme-person"
                value={person}
                onChange={setPerson}
                search={searchActiveBeneficiaries}
                queryKey="programme-beneficiaries"
                placeholder={t('careRequests.form.beneficiaryPlaceholder')}
                searchPlaceholder={t('careRequests.form.beneficiarySearch')}
                empty={t('careRequests.form.beneficiaryNone')}
                clearLabel={t('careRequests.form.beneficiaryClear')}
              />
            </div>
            <Button type="submit" disabled={register.isPending || full}>
              <UserPlus className="me-2 h-4 w-4" />
              {full ? t('programmes.full') : t('programmes.register')}
            </Button>
          </form>
        )}
        {writes && !cancelled && !started && <p className="mb-3 text-xs text-muted-foreground">{t('programmes.attendanceLater')}</p>}

        {participants.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : participants.isError ? (
          <p className="text-sm text-destructive">{errorText(participants.error, t('common.requestFailed'))}</p>
        ) : (participants.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('programmes.noParticipants')}</p>
        ) : (
          <ul className="divide-y rounded-md border" data-testid="programme-participants">
            {participants.data!.map((x) => {
              const name = x.beneficiary ? personLabel(x.beneficiary) : '—';
              const editable = writes && !cancelled;
              return (
                <li key={x.beneficiary_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
                  {/* At least 12rem for the name: on a phone the buttons go to the next line instead. */}
                  <div className="min-w-[12rem] flex-1">
                    <p className="truncate font-medium">{name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('programmes.registeredOn', { date: formatDate(x.registered_on) })}
                      {x.registered_by_name ? ` · ${x.registered_by_name}` : ''}
                    </p>
                  </div>
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    value={x.attendance}
                    disabled={!editable || !started || mark.isPending}
                    onValueChange={(v) => v && v !== x.attendance && mark.mutate({ who: x, fields: { attendance: v as Attendance } })}
                    aria-label={t('programmes.attendance', { name })}
                  >
                    {ATTENDANCES.map((a) => (
                      <ToggleGroupItem key={a} value={a} className="px-2 text-xs">
                        {t(`programmes.attendances.${a}`)}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  {x.attendance === 'attended' &&
                    (editable ? (
                      <SatisfactionInput
                        value={x.satisfaction}
                        disabled={mark.isPending}
                        label={t('programmes.satisfactionOf', { name })}
                        onChange={(v) => mark.mutate({ who: x, fields: { satisfaction: v } })}
                      />
                    ) : (
                      <SatisfactionStars value={x.satisfaction} />
                    ))}
                  <div className="flex items-center gap-1">
                    {x.beneficiary && can('beneficiaries.read') && (
                      <Button asChild variant="ghost" size="icon" className="h-8 w-8" title={t('social.openFile')}>
                        <Link to={`/beneficiaries/${x.beneficiary.id}?tab=social`} onClick={onClose} aria-label={t('social.openFile')}>
                          <FolderOpen className="h-4 w-4" />
                        </Link>
                      </Button>
                    )}
                    {editable && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" title={t('programmes.remove')} aria-label={t('programmes.remove')} onClick={() => setRemoving(x)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {writes && cancelling && (
        <section className="mt-6 grid gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-4">
          <Label htmlFor="programme-cancel-reason">{t('programmes.cancelReason')} *</Label>
          <Textarea id="programme-cancel-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('programmes.cancelHint')} />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setCancelling(false)}>
              {t('programmes.keep')}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() => (reason.trim().length < 3 ? toast.error(t('programmes.errors.reason')) : cancel.mutate(reason))}
            >
              {t('programmes.confirmCancel')}
            </Button>
          </div>
        </section>
      )}

      <DialogFooter className="mt-6 gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('visits.close')}
        </Button>
        {writes && !cancelled && !cancelling && (
          <Button type="button" variant="secondary" onClick={() => setCancelling(true)}>
            <Ban className="me-2 h-4 w-4" />
            {t('programmes.cancel')}
          </Button>
        )}
        {writes && cancelled && (
          <Button type="button" variant="secondary" disabled={cancel.isPending} onClick={() => cancel.mutate(null)}>
            <RotateCcw className="me-2 h-4 w-4" />
            {t('programmes.restore')}
          </Button>
        )}
      </DialogFooter>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('programmes.removeTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('programmes.removeText', { name: removing?.beneficiary ? personLabel(removing.beneficiary) : '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && remove.mutate(removing)}>{t('programmes.remove')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
