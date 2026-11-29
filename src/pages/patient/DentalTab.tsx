// The dental tab of the patient file: the dental chart (FDI numbering, as the dentist faces the
// patient), each tooth coloured by the strongest act recorded on it, the history of a tooth on a
// click, and the acts done on the whole mouth (examination, scaling, prosthesis…). The chart is drawn
// flat, or in 3D on request (DentalChart3D, loaded only then); both share the tooth chosen.
import { Suspense, lazy, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Box, Grid3x3, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { cn } from '@/lib/utils';
import type { BeneficiaryDetails } from '@/lib/beneficiaries';
import { DentalAct, MILK_TEETH, PERMANENT_TEETH, TOOTH_STATES, ToothState, fetchDentalActs, toothStates } from '@/lib/consultations';
import ConsultationDialog from './ConsultationDialog';

// three.js is heavy: it is downloaded the first time the 3D view is opened, never before.
const DentalChart3D = lazy(() => import('./DentalChart3D'));

type View = '2d' | '3d';
const VIEW_KEY = 'medsuite.dentalView';

/** The view chosen last time on this browser (2D by default). */
const storedView = (): View => {
  try {
    return localStorage.getItem(VIEW_KEY) === '3d' ? '3d' : '2d';
  } catch {
    return '2d';
  }
};

const storeView = (view: View) => {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage can be unavailable (private mode, blocked site data): the choice stays for this visit.
  }
};

const STATE_CLASS: Record<ToothState, string> = {
  extracted: 'border-dashed border-muted-foreground/60 bg-muted text-muted-foreground line-through',
  root_canal: 'border-violet-500 bg-violet-500/15',
  filled: 'border-sky-500 bg-sky-500/15',
  care: 'border-amber-500 bg-amber-500/15',
};

const Tooth = ({ n, state, count, selected, onSelect }: { n: number; state?: ToothState; count: number; selected: boolean; onSelect: () => void }) => {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onSelect}
      title={state ? `${n} — ${t(`dental.states.${state}`)}` : String(n)}
      aria-pressed={selected}
      className={cn(
        'relative flex h-11 w-8 items-center justify-center rounded-md border text-xs font-semibold tabular-nums transition-colors sm:h-12 sm:w-9',
        state ? STATE_CLASS[state] : 'border-border bg-background hover:bg-muted/60',
        selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
      )}
    >
      {n}
      {count > 0 && <span className="absolute -top-1.5 end-[-0.35rem] rounded-full bg-foreground px-1 text-[9px] leading-4 text-background">{count}</span>}
    </button>
  );
};

export const DentalTab = ({ beneficiary }: { beneficiary: BeneficiaryDetails }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const formatDate = useDateFormat();
  // Under the consultations key: saving a consultation refreshes the chart.
  const acts = useQuery({ queryKey: ['consultations', beneficiary.id, 'dental-chart'], queryFn: () => fetchDentalActs(beneficiary.id) });
  const [selected, setSelected] = useState<number | null>(null);
  const [showMilk, setShowMilk] = useState(false);
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<View>(storedView);

  const states = useMemo(() => toothStates(acts.data ?? []), [acts.data]);
  const byTooth = useMemo(() => {
    const map = new Map<number, DentalAct[]>();
    for (const a of acts.data ?? []) if (a.tooth) map.set(a.tooth, [...(map.get(a.tooth) ?? []), a]);
    return map;
  }, [acts.data]);
  const hasMilk = [...byTooth.keys()].some((n) => n >= 51);
  const milk = showMilk || hasMilk;
  const mouthActs = (acts.data ?? []).filter((a) => !a.tooth).reverse();
  const counts = TOOTH_STATES.map((s) => [s, [...states.values()].filter((v) => v === s).length] as const);
  const actCounts = useMemo(() => new Map([...byTooth].map(([n, list]) => [n, list.length])), [byTooth]);
  const select = (n: number) => setSelected((current) => (current === n ? null : n));

  const row = (teeth: number[]) => (
    <div className="flex items-center justify-center gap-1">
      {teeth.map((n, i) => (
        <div key={n} className={cn('flex', i === teeth.length / 2 && 'ms-2 border-s border-border ps-2 sm:ms-3 sm:ps-3')}>
          <Tooth n={n} state={states.get(n)} count={actCounts.get(n) ?? 0} selected={selected === n} onSelect={() => select(n)} />
        </div>
      ))}
    </div>
  );

  // The history of the chosen tooth: under the chart, and beside the 3D view when it fills the screen.
  const history = (
    <>
      <h3 className="text-sm font-semibold">{selected ? t('dental.toothTitle', { n: selected }) : t('dental.chooseTooth')}</h3>
      {selected &&
        ((byTooth.get(selected) ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('dental.noActTooth')}</p>
        ) : (
          <ul className="mt-2 divide-y">{[...(byTooth.get(selected) ?? [])].reverse().map((a) => actLine(a))}</ul>
        ))}
    </>
  );

  function actLine(a: DentalAct) {
    return (
      <li key={a.id} className="flex flex-wrap items-baseline gap-x-2 py-1.5 text-sm">
        <span className="w-24 shrink-0 text-xs text-muted-foreground">{formatDate(a.consultation?.consultation_date)}</span>
        <span className="font-medium">{t(`consultations.actNames.${a.act_code}`, { defaultValue: a.act_code })}</span>
        {a.quantity > 1 && <span className="text-muted-foreground">× {a.quantity}</span>}
        {a.notes && <span className="text-muted-foreground">— {a.notes}</span>}
        {a.consultation?.author_name && <span className="ms-auto text-xs text-muted-foreground">{a.consultation.author_name}</span>}
      </li>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base">{t('dental.title')}</CardTitle>
        {can('dental.write') && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="me-2 h-4 w-4" />
            {t('dental.newConsultation')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        {acts.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : acts.isError ? (
          <p className="text-sm text-destructive">{acts.error instanceof Error ? acts.error.message : t('common.requestFailed')}</p>
        ) : (
          <>
            <div className="space-y-2">
              <div className="flex justify-end">
                <ToggleGroup
                  type="single"
                  size="sm"
                  variant="outline"
                  value={view}
                  onValueChange={(value) => {
                    if (value !== '2d' && value !== '3d') return;
                    setView(value);
                    storeView(value);
                  }}
                  aria-label={t('dental.view')}
                >
                  <ToggleGroupItem value="2d" className="gap-1.5 px-2.5 text-xs" data-testid="dental-view-2d">
                    <Grid3x3 className="h-3.5 w-3.5" />
                    {t('dental.view2d')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="3d" className="gap-1.5 px-2.5 text-xs" data-testid="dental-view-3d">
                    <Box className="h-3.5 w-3.5" />
                    {t('dental.view3d')}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              {view === '3d' ? (
                <Suspense
                  fallback={<div className="flex h-[340px] sm:h-[420px] items-center justify-center rounded-lg border bg-muted/20 text-sm text-muted-foreground">{t('dental.loading3d')}</div>}
                >
                  <DentalChart3D
                    upper={PERMANENT_TEETH.upper}
                    lower={PERMANENT_TEETH.lower}
                    milkUpper={milk ? MILK_TEETH.upper : undefined}
                    milkLower={milk ? MILK_TEETH.lower : undefined}
                    states={states}
                    counts={actCounts}
                    selected={selected}
                    onSelect={select}
                    aside={history}
                    texts={{
                      label: t('dental.model3d'),
                      unavailable: t('dental.no3d'),
                      hint: t('dental.hint3d'),
                      frontView: t('dental.frontView'),
                      views: { front: t('dental.views.front'), upper: t('dental.views.upper'), lower: t('dental.views.lower') },
                      roots: t('dental.roots'),
                      expand: t('dental.expand'),
                      collapse: t('dental.collapse'),
                      focus: t('dental.focus', { n: '{{n}}' }),
                      states: Object.fromEntries(TOOTH_STATES.map((s) => [s, t(`dental.states.${s}`)])) as Record<ToothState, string>,
                    }}
                  />
                </Suspense>
              ) : (
                // The chart keeps the dentist's view in every language: the patient's right on the left.
                <div dir="ltr" className="overflow-x-auto rounded-lg border bg-muted/20 p-4">
                  <div className="mx-auto w-max space-y-3">
                    <div className="flex justify-between px-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                      <span>{t('dental.patientRight')}</span>
                      <span>{t('dental.patientLeft')}</span>
                    </div>
                    {milk && row(MILK_TEETH.upper)}
                    {row(PERMANENT_TEETH.upper)}
                    <div className="border-t border-dashed" />
                    {row(PERMANENT_TEETH.lower)}
                    {milk && row(MILK_TEETH.lower)}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              {counts.map(([s, n]) => (
                <span key={s} className="inline-flex items-center gap-1.5">
                  <span className={cn('inline-block h-3.5 w-3.5 rounded border', STATE_CLASS[s])} />
                  {t(`dental.states.${s}`)}
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                    {n}
                  </Badge>
                </span>
              ))}
              {!hasMilk && (
                <span className="ms-auto inline-flex items-center gap-2">
                  <Checkbox id="dental-milk" checked={showMilk} onCheckedChange={(v) => setShowMilk(v === true)} />
                  <Label htmlFor="dental-milk" className="text-xs font-normal">
                    {t('dental.showMilk')}
                  </Label>
                </span>
              )}
            </div>

            <section className="rounded-md border p-4">{history}</section>

            <section>
              <h3 className="mb-2 text-sm font-semibold">{t('dental.mouthActs')}</h3>
              {mouthActs.length === 0 ? <p className="text-sm text-muted-foreground">{t('dental.noMouthAct')}</p> : <ul className="divide-y">{mouthActs.map(actLine)}</ul>}
            </section>
          </>
        )}
      </CardContent>
      {creating && (
        <ConsultationDialog beneficiaryId={beneficiary.id} service="dental" canWrite onClose={() => setCreating(false)} />
      )}
    </Card>
  );
};

export default DentalTab;
