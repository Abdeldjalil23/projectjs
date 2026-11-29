// The occupational health visits of a person along a track, oldest first: a pill per visit (dark
// once concluded, light while pending), its kind, date and decision beside it, and the next visit
// set at the last one, glowing at the end. Pills are evenly spaced: the order and the dates tell
// the story, not the distance.
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { useDateFormat } from '@/hooks/useDateFormat';
import { motion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { type Visit, today } from '@/lib/visits';
import { DecisionBadge } from './VisitsTab';

const SHOWN = 6;

export const VisitTimeline = ({ visits }: { visits: Visit[] }) => {
  const { t, i18n } = useTranslation();
  const formatDate = useDateFormat();
  const rtl = i18n.dir() === 'rtl';
  const ordered = [...visits].sort((a, b) => a.visit_date.localeCompare(b.visit_date) || (a.created_at ?? '').localeCompare(b.created_at ?? ''));
  const last = ordered[ordered.length - 1];
  const next = last?.next_visit_date && last.next_visit_date >= today() ? last.next_visit_date : null;
  const shown = ordered.slice(-SHOWN);
  const points = [...shown.map((v) => ({ key: v.id ?? v.visit_date, date: v.visit_date, title: t(`visits.types.${v.visit_type}`), visit: v as Visit | null })), ...(next ? [{ key: 'next', date: next, title: t('patient.timeline.planned'), visit: null }] : [])];
  if (points.length === 0) return null;
  const at = (i: number) => (points.length === 1 ? 50 : 6 + (88 * i) / (points.length - 1));

  return (
    <Card className="motion overflow-hidden p-5 sm:p-6" style={motion('fade-up', 40)} data-testid="visit-timeline">
      <div className="mb-2 flex items-start gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-[0.12em]">{t('patient.timeline.title')}</h3>
          <p className="mt-1.5 text-xs text-muted-foreground">{t('patient.timeline.sub', { date: formatDate(ordered[0]?.visit_date) })}</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="relative h-60 min-w-[34rem]">
          <div className="absolute inset-x-0 top-[6.5rem] h-12 rounded-full bg-muted shadow-[inset_0_0_0_1px_hsl(var(--border))]" aria-hidden />
          {points.length > 1 && (
            <div
              className="motion absolute top-[7.75rem] h-1 rounded-full bg-gradient-to-r from-foreground to-[hsl(var(--brand-300))] rtl:bg-gradient-to-l"
              style={{ ...motion(rtl ? 'sweep-rtl' : 'sweep', 300, 1400), insetInlineStart: `${at(0)}%`, width: `${at(points.length - 1) - at(0)}%` }}
              aria-hidden
            />
          )}
          {points.map((p, i) => {
            const up = i % 2 === 0;
            const pending = p.visit && !p.visit.decision;
            return (
              <div key={p.key}>
                <span
                  className={cn(
                    'motion absolute top-[6.875rem] grid h-9 w-16 -translate-x-1/2 place-items-center rounded-full text-[11px] font-bold tabular-nums rtl:translate-x-1/2',
                    !p.visit ? 'bg-gradient-to-r from-[hsl(var(--brand-300))] to-primary text-primary-foreground shadow-glow ring-8 ring-primary/15' : pending ? 'bg-[hsl(var(--brand-200))] text-[hsl(var(--brand-800))]' : 'bg-foreground text-background',
                  )}
                  style={{ ...motion('pop', 500 + i * 140), insetInlineStart: `${at(i)}%` }}
                  aria-hidden
                >
                  {p.date.slice(0, 4)}
                </span>
                <span className="absolute h-4 w-px bg-border" style={{ insetInlineStart: `${at(i)}%`, top: up ? '5.375rem' : '9.375rem' }} aria-hidden />
                <div
                  className="motion absolute w-40 text-center"
                  style={{ ...motion('fade-up', 600 + i * 140), insetInlineStart: `clamp(0px, calc(${at(i)}% - 5rem), calc(100% - 10rem))`, top: up ? '0.25rem' : '10.75rem' }}
                >
                  <p className="text-[13px] font-semibold leading-tight">{p.title}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{formatDate(p.date)}</p>
                  <div className="mt-1.5">{p.visit ? <DecisionBadge decision={p.visit.decision} /> : <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-secondary-foreground">{t('patient.timeline.next')}</span>}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-8 gap-y-3 border-t border-border/70 pt-4">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('patient.timeline.count')}</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{visits.length}</p>
        </div>
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('patient.timeline.next')}</p>
          <p className="mt-1 text-xl font-bold">{next ? formatDate(next) : '—'}</p>
        </div>
        {ordered.length > SHOWN && <p className="self-end text-xs text-muted-foreground">{t('patient.timeline.older', { count: ordered.length - SHOWN })}</p>}
      </div>
    </Card>
  );
};

export default VisitTimeline;
