// Chronic diseases of the medical record, as the first version of the platform had them: for each
// disease, its group and precise type, the date of diagnosis, the current treatment, the doctor who
// follows it, the last follow-up, the restrictions at work, a state and notes; and general
// observations. The list of diseases is the editable reference list (lib/chronic.ts).
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { HardHat, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useDateFormat } from '@/hooks/useDateFormat';
import {
  CHECKLIST_MATCH,
  CONDITION_STATES,
  Catalogue,
  ChronicCondition,
  ConditionState,
  OTHER_GROUP,
  conditionLabel,
  deleteCondition,
  fetchCatalogue,
  fetchChronicObservations,
  fetchConditions,
  labelOf,
  saveChronicObservations,
  saveCondition,
} from '@/lib/chronic';
import { fetchMedicalRecord } from '@/lib/records';
import { today } from '@/lib/visits';

const NONE = '__none__';

const STATE_CLASS: Record<ConditionState, string> = {
  active: 'border-primary/40 bg-primary/10 text-foreground',
  controlled: 'border-emerald-500/40 bg-emerald-500/10 text-foreground',
  remission: 'border-border bg-muted text-muted-foreground',
};

const blank = (beneficiaryId: string, group = '', disease: string | null = null): ChronicCondition => ({
  beneficiary_id: beneficiaryId,
  group_code: group,
  disease_code: disease,
  other_label: null,
  diagnosed_on: null,
  treatment: null,
  follow_up_doctor: null,
  last_follow_up_on: null,
  work_restriction: false,
  restriction_details: null,
  state: 'active',
  notes: null,
});

/** The chronic diseases still followed, for the header of the patient file. */
export const useActiveConditions = (beneficiaryId: string, enabled: boolean) => {
  const conditions = useQuery({ queryKey: ['chronic', beneficiaryId], queryFn: () => fetchConditions(beneficiaryId), enabled });
  const catalogue = useQuery({ queryKey: ['chronic-catalogue'], queryFn: fetchCatalogue, enabled, staleTime: 600_000 });
  return { conditions: (conditions.data ?? []).filter((c) => c.state !== 'remission'), catalogue: catalogue.data };
};

export const ChronicSection = ({ beneficiaryId, canWrite }: { beneficiaryId: string; canWrite: boolean }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const formatDate = useDateFormat();
  // French puts a space before the colon; Arabic and English do not.
  const sep = lang.startsWith('fr') ? '\u00a0: ' : ': ';
  const queryClient = useQueryClient();
  const catalogue = useQuery({ queryKey: ['chronic-catalogue'], queryFn: fetchCatalogue, staleTime: 600_000 });
  const conditions = useQuery({ queryKey: ['chronic', beneficiaryId], queryFn: () => fetchConditions(beneficiaryId) });
  const record = useQuery({ queryKey: ['medical-record', beneficiaryId], queryFn: () => fetchMedicalRecord(beneficiaryId) });
  const observations = useQuery({ queryKey: ['chronic-observations', beneficiaryId], queryFn: () => fetchChronicObservations(beneficiaryId) });

  const [editing, setEditing] = useState<ChronicCondition | null>(null);
  const [removing, setRemoving] = useState<ChronicCondition | null>(null);
  const [notes, setNotes] = useState('');
  useEffect(() => setNotes(observations.data ?? ''), [observations.data]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['chronic', beneficiaryId] });
  const remove = useMutation({
    mutationFn: (id: string) => deleteCondition(id),
    onSuccess: () => {
      refresh();
      setRemoving(null);
      toast.success(t('chronic.deleted'));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t('common.requestFailed')),
  });
  const saveNotes = useMutation({
    mutationFn: () => saveChronicObservations(beneficiaryId, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chronic-observations', beneficiaryId] });
      toast.success(t('chronic.observationsSaved'));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t('common.requestFailed')),
  });

  // Boxes ticked in the checklist of the general part, not detailed here yet.
  const suggestions = useMemo(() => {
    const list = record.data?.chronic_conditions ?? [];
    const done = conditions.data ?? [];
    return list
      .filter((code) => CHECKLIST_MATCH[code])
      .filter((code) => {
        const m = CHECKLIST_MATCH[code];
        return !done.some((c) => c.group_code === m.group && (!m.disease || c.disease_code === m.disease));
      });
  }, [record.data, conditions.data]);

  return (
    <Card data-section="chronic">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base">{t('record.sections.chronic')}</CardTitle>
        {canWrite && (
          <Button size="sm" onClick={() => setEditing(blank(beneficiaryId))}>
            <Plus className="me-2 h-4 w-4" />
            {t('chronic.add')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite && suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-3 text-sm">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="text-muted-foreground">{t('chronic.suggestions')}</span>
            {suggestions.map((code) => (
              <Button
                key={code}
                size="sm"
                variant="outline"
                className="h-7"
                onClick={() => setEditing(blank(beneficiaryId, CHECKLIST_MATCH[code].group, CHECKLIST_MATCH[code].disease ?? null))}
              >
                <Plus className="me-1 h-3.5 w-3.5" />
                {t(`record.chronic.${code}`)}
              </Button>
            ))}
          </div>
        )}

        {conditions.isLoading || catalogue.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : conditions.isError ? (
          <p className="text-sm text-destructive">{conditions.error instanceof Error ? conditions.error.message : t('common.requestFailed')}</p>
        ) : (conditions.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('chronic.empty')}</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {conditions.data!.map((c) => {
              const disease = catalogue.data?.diseases.find((d) => d.code === c.disease_code);
              const group = catalogue.data?.groups.find((g) => g.code === c.group_code);
              return (
                <li key={c.id} className="rounded-lg border p-4" data-condition={c.disease_code ?? c.group_code}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">{conditionLabel(c, catalogue.data, lang)}</p>
                      {c.disease_code && <p className="text-xs text-muted-foreground">{labelOf(group, lang)}</p>}
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {disease?.icd10 && (
                        <Badge variant="outline" className="font-mono" title={t('chronic.icd10')}>
                          {disease.icd10}
                        </Badge>
                      )}
                      <Badge variant="outline" className={STATE_CLASS[c.state]}>
                        {t(`chronic.states.${c.state}`)}
                      </Badge>
                    </div>
                  </div>
                  <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="inline text-muted-foreground">{t('chronic.fields.diagnosed')}{sep}</dt>
                      <dd className="inline">{formatDate(c.diagnosed_on)}</dd>
                    </div>
                    <div>
                      <dt className="inline text-muted-foreground">{t('chronic.fields.lastFollowUp')}{sep}</dt>
                      <dd className="inline">{formatDate(c.last_follow_up_on)}</dd>
                    </div>
                    {c.follow_up_doctor && (
                      <div className="sm:col-span-2">
                        <dt className="inline text-muted-foreground">{t('chronic.fields.doctor')}{sep}</dt>
                        <dd className="inline">{c.follow_up_doctor}</dd>
                      </div>
                    )}
                    {c.treatment && (
                      <div className="sm:col-span-2">
                        <dt className="inline text-muted-foreground">{t('chronic.fields.treatment')}{sep}</dt>
                        <dd className="inline whitespace-pre-line">{c.treatment}</dd>
                      </div>
                    )}
                    {c.notes && (
                      <div className="sm:col-span-2">
                        <dt className="inline text-muted-foreground">{t('chronic.fields.notes')}{sep}</dt>
                        <dd className="inline whitespace-pre-line">{c.notes}</dd>
                      </div>
                    )}
                  </dl>
                  {c.work_restriction && (
                    <p className="mt-3 flex items-start gap-2 rounded-md bg-amber-500/10 p-2 text-sm">
                      <HardHat className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        <span className="font-semibold">{t('chronic.fields.restriction')}</span>
                        {c.restriction_details ? ` — ${c.restriction_details}` : ''}
                      </span>
                    </p>
                  )}
                  {canWrite && (
                    <div className="mt-3 flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                        <Pencil className="me-1 h-3.5 w-3.5" />
                        {t('chronic.edit')}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRemoving(c)}>
                        <Trash2 className="me-1 h-3.5 w-3.5" />
                        {t('chronic.delete')}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="grid gap-2">
          <Label htmlFor="chronic-observations">{t('chronic.observations')}</Label>
          <Textarea
            id="chronic-observations"
            rows={3}
            maxLength={4000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={!canWrite || observations.isLoading}
            placeholder={t('chronic.observationsHint')}
          />
          {canWrite && notes !== (observations.data ?? '') && (
            <div>
              <Button size="sm" onClick={() => saveNotes.mutate()} disabled={saveNotes.isPending}>
                {saveNotes.isPending ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          )}
        </div>
      </CardContent>

      {editing && catalogue.data && (
        <ConditionDialog condition={editing} catalogue={catalogue.data} onClose={() => setEditing(null)} onSaved={refresh} />
      )}

      <AlertDialog open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('chronic.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {removing ? conditionLabel(removing, catalogue.data, lang) : ''} — {t('chronic.deleteText')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing?.id && remove.mutate(removing.id)}>{t('chronic.delete')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};

const ConditionDialog = ({
  condition,
  catalogue,
  onClose,
  onSaved,
}: {
  condition: ChronicCondition;
  catalogue: Catalogue;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [form, setForm] = useState<ChronicCondition>(condition);
  const set = <K extends keyof ChronicCondition>(key: K, value: ChronicCondition[K]) => setForm((f) => ({ ...f, [key]: value }));
  // A new entry offers what is in the list; an entry kept from before shows its own group and disease.
  const groups = catalogue.groups.filter((g) => g.active || g.code === condition.group_code);
  const diseases = catalogue.diseases.filter((d) => d.group_code === form.group_code && (d.active || d.code === condition.disease_code));
  const isOther = form.group_code === OTHER_GROUP;

  const save = useMutation({
    mutationFn: () => saveCondition(form),
    onSuccess: () => {
      onSaved();
      toast.success(t('chronic.saved'));
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t('common.requestFailed')),
  });

  const submit = () => {
    if (!form.group_code) return void toast.error(t('chronic.errors.chooseGroup'));
    if (isOther && !form.other_label?.trim()) return void toast.error(t('chronic.errors.otherLabel'));
    if (form.diagnosed_on && form.diagnosed_on > today()) return void toast.error(t('chronic.errors.future'));
    if (form.last_follow_up_on && form.last_follow_up_on > today()) return void toast.error(t('chronic.errors.future'));
    if (form.diagnosed_on && form.last_follow_up_on && form.last_follow_up_on < form.diagnosed_on) return void toast.error(t('chronic.errors.dates'));
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{form.id ? t('chronic.editTitle') : t('chronic.add')}</DialogTitle>
          </DialogHeader>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="chronic-group">{t('chronic.fields.group')} *</Label>
              <Select value={form.group_code || undefined} onValueChange={(v) => setForm((f) => ({ ...f, group_code: v, disease_code: null }))}>
                <SelectTrigger id="chronic-group">
                  <SelectValue placeholder={t('chronic.chooseGroup')} />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((g) => (
                    <SelectItem key={g.code} value={g.code}>
                      {labelOf(g, lang)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!isOther && (
              <div className="grid gap-2">
                <Label htmlFor="chronic-disease">{t('chronic.fields.disease')}</Label>
                <Select value={form.disease_code ?? NONE} onValueChange={(v) => set('disease_code', v === NONE ? null : v)} disabled={!form.group_code}>
                  <SelectTrigger id="chronic-disease">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t('chronic.unspecified')}</SelectItem>
                    {diseases.map((d) => (
                      <SelectItem key={d.code} value={d.code}>
                        {labelOf(d, lang)}
                        {d.icd10 ? ` · ${d.icd10}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className={`grid gap-2 ${isOther ? '' : 'sm:col-span-2'}`}>
              <Label htmlFor="chronic-other">
                {isOther ? `${t('chronic.fields.otherLabel')} *` : t('chronic.fields.precision')}
              </Label>
              <Input id="chronic-other" maxLength={200} value={form.other_label ?? ''} onChange={(e) => set('other_label', e.target.value || null)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="chronic-diagnosed">{t('chronic.fields.diagnosed')}</Label>
              <Input id="chronic-diagnosed" type="date" max={today()} value={form.diagnosed_on ?? ''} onChange={(e) => set('diagnosed_on', e.target.value || null)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="chronic-state">{t('chronic.fields.state')}</Label>
              <Select value={form.state} onValueChange={(v) => set('state', v as ConditionState)}>
                <SelectTrigger id="chronic-state">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONDITION_STATES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`chronic.states.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="chronic-treatment">{t('chronic.fields.treatment')}</Label>
              <Textarea id="chronic-treatment" rows={2} maxLength={2000} value={form.treatment ?? ''} onChange={(e) => set('treatment', e.target.value || null)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="chronic-doctor">{t('chronic.fields.doctor')}</Label>
              <Input id="chronic-doctor" maxLength={200} value={form.follow_up_doctor ?? ''} onChange={(e) => set('follow_up_doctor', e.target.value || null)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="chronic-follow-up">{t('chronic.fields.lastFollowUp')}</Label>
              <Input id="chronic-follow-up" type="date" max={today()} value={form.last_follow_up_on ?? ''} onChange={(e) => set('last_follow_up_on', e.target.value || null)} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox checked={form.work_restriction} onCheckedChange={(v) => set('work_restriction', v === true)} />
                {t('chronic.fields.restriction')}
              </label>
              {form.work_restriction && (
                <Textarea
                  aria-label={t('chronic.fields.restrictionDetails')}
                  placeholder={t('chronic.fields.restrictionDetails')}
                  rows={2}
                  maxLength={1000}
                  value={form.restriction_details ?? ''}
                  onChange={(e) => set('restriction_details', e.target.value || null)}
                />
              )}
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="chronic-notes">{t('chronic.fields.notes')}</Label>
              <Textarea id="chronic-notes" rows={2} maxLength={2000} value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value || null)} />
            </div>
          </div>
          <DialogFooter className="mt-6 gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ChronicSection;
