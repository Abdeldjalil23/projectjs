// The constants measured at the consultations of a person, one at a time: the last seven values of
// the chosen one as bars (the newest in the brand colour, the highest in near-black) with their
// average as a dashed line. Only constants measured at least twice are offered.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity } from 'lucide-react';
import PillBars from '@/components/charts/PillBars';
import { Card } from '@/components/ui/card';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { type Consultation, VITALS } from '@/lib/consultations';
import { intlLocale } from '@/lib/format';
import { motion } from '@/lib/motion';
import { cn } from '@/lib/utils';

const LAST = 7;

/** The number in a recorded value: "13/8" gives the systolic 13, "1,32" gives 1.32. */
const valueOf = (key: string, raw: string | undefined) => {
  if (!raw) return null;
  const text = key === 'bp' ? raw.split('/')[0] : raw;
  const n = Number.parseFloat(text.replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

export const VitalsTrend = ({ consultations }: { consultations: Consultation[] }) => {
  const { t, i18n } = useTranslation();
  const number = useNumberFormat();
  const series = VITALS.map((key) => ({
    key,
    points: [...consultations]
      .sort((a, b) => a.consultation_date.localeCompare(b.consultation_date) || a.created_at.localeCompare(b.created_at))
      .map((c) => ({ date: c.consultation_date, value: valueOf(key, c.vitals?.[key]) }))
      .filter((p): p is { date: string; value: number } => p.value !== null)
      .slice(-LAST),
  })).filter((s) => s.points.length >= 2);
  const [chosen, setChosen] = useState<string | null>(null);
  if (series.length === 0) return null;
  const current = series.find((s) => s.key === chosen) ?? series[0];
  const label = (key: string) => (key === 'bp' ? t('patient.vitals.systolic') : t(`consultations.vitals.${key}`));
  const values = current.points.map((p) => p.value);
  const average = values.reduce((a, b) => a + b, 0) / values.length;
  const short = new Intl.DateTimeFormat(intlLocale(i18n.language), { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat(intlLocale(i18n.language), { dateStyle: 'medium', timeZone: 'UTC' });
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
  // Bars start from a floor under the lowest value, so that small changes show.
  const low = Math.min(...values);
  const high = Math.max(...values);
  const floor = Math.max(0, low - (high - low || Math.abs(low) * 0.1 || 1) * 0.8);

  return (
    <Card className="motion p-5 sm:p-6" style={motion('fade-up', 40)} data-testid="vitals-trend">
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div>
          <h3 className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.12em]">
            <Activity className="h-4 w-4 text-primary" />
            {t('patient.vitals.title')}
          </h3>
          <p className="mt-1.5 text-xs text-muted-foreground">{t('patient.vitals.sub', { count: current.points.length })}</p>
        </div>
        <div className="ms-auto flex flex-wrap gap-1.5" role="group" aria-label={t('patient.vitals.title')}>
          {series.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={s.key === current.key}
              onClick={() => setChosen(s.key)}
              className={cn(
                'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                s.key === current.key ? 'bg-foreground text-background' : 'bg-muted text-foreground/80 hover:text-foreground',
              )}
            >
              {label(s.key)}
            </button>
          ))}
        </div>
      </div>
      <PillBars
        key={current.key}
        values={values.map((v) => v - floor)}
        labels={current.points.map((p) => short.format(day(p.date)))}
        titles={current.points.map((p) => t('patient.vitals.measure', { date: long.format(day(p.date)), value: number(p.value) }))}
        height={190}
        format={(n) => number(Math.round((n + floor) * 100) / 100)}
        reference={{ value: average - floor, label: t('patient.vitals.average', { value: number(Math.round(average * 100) / 100) }) }}
        delay={200}
      />
    </Card>
  );
};

export default VitalsTrend;
