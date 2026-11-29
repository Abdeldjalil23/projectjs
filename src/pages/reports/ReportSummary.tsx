// The summary drawn above the tables of a report, from the same figures: for the monthly report of
// the CMS, the activity of each service as rings, the path of care from the centre to the
// evacuations, and the share of each category of beneficiaries; for the quarterly consolidation,
// the fitness decisions around a half disc of graduations and the coverage of periodic visits; for
// the social service, the cases and the satisfaction, the programmes and the attendance. Only
// counts: the summary shows no patient. The printable report and the Excel file stay the tables.
import type { ComponentType, ReactNode, SVGProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, HardHat, ListChecks, Syringe } from 'lucide-react';
import ConcentricSteps from '@/components/charts/ConcentricSteps';
import TickRing from '@/components/charts/TickRing';
import { polar, shade } from '@/components/charts/geometry';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { SERVICES } from '@/lib/consultations';
import { motion } from '@/lib/motion';
import { type CmsData, type OccupationalData, REPORT_CATEGORIES, type ReportData, type SocialData } from '@/lib/reports';
import { cn } from '@/lib/utils';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const total = (rows: { count: number }[]) => rows.reduce((sum, r) => sum + r.count, 0);
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : 0);

/** A part of the summary: its number in light figures, its title, and an optional note. */
const Section = ({ n, title, aside, delay = 0, children }: { n: number; title: string; aside?: ReactNode; delay?: number; children: ReactNode }) => (
  <section className="motion rounded-card border border-border/60 bg-card p-5 shadow-soft sm:p-7" style={motion('fade-up', delay)}>
    <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-2">
      <span className="text-4xl font-light tracking-tight text-muted-foreground/40 tabular-nums">{String(n).padStart(2, '0')}</span>
      <h3 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h3>
      {aside && <div className="ms-auto">{aside}</div>}
    </div>
    {children}
  </section>
);

const Chip = ({ children }: { children: ReactNode }) => (
  <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground/80">{children}</span>
);

/** A bar of small segments, lit in proportion (on a logarithmic scale, for very different counts). */
const Segments = ({ value, max, strong, delay }: { value: number; max: number; strong?: boolean; delay: number }) => {
  const lit = value > 0 ? Math.max(1, Math.round((40 * Math.log10(value + 1)) / Math.log10(Math.max(max, 1) + 1))) : 0;
  return (
    <div className="mt-2 flex gap-[3px]" aria-hidden>
      {Array.from({ length: 40 }, (_, k) => (
        <span
          key={k}
          className={cn('motion h-2 flex-1 rounded-full', k < lit ? (strong ? 'bg-primary' : 'bg-[hsl(var(--brand-300))]') : 'bg-muted')}
          style={motion('fade', delay + k * 12, 300)}
        />
      ))}
    </div>
  );
};

/** One line of a ranked list: its number in the colour of its ring, its name, a bar and the count. */
const RankRow = ({ index, count, label, value, max, delay }: { index: number; count: number; label: string; value: number; max: number; delay: number }) => {
  const number = useNumberFormat();
  const t = count > 1 ? index / (count - 1) : 0;
  return (
    <li className="motion grid grid-cols-[2.25rem_1fr_auto] items-center gap-4 border-b border-border/70 py-3 last:border-0" style={motion('fade-up', delay)}>
      <span className="grid h-9 w-9 place-items-center rounded-full text-xs font-bold" style={{ background: shade(0.05 + t * 0.9), color: t > 0.5 ? '#fff' : 'hsl(var(--brand-800))' }}>
        {String(index + 1).padStart(2, '0')}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{label}</p>
        <Segments value={value} max={max} strong={index === 0} delay={delay + 150} />
      </div>
      <p className="text-2xl font-bold tabular-nums tracking-tight">{number(value)}</p>
    </li>
  );
};

/** Shares of a whole, each on a pill track that fills from the start of the line. */
const ShareBars = ({ rows, delay = 0, columns }: { rows: { key: string; label: string; value: number }[]; delay?: number; columns?: boolean }) => {
  const { i18n } = useTranslation();
  const number = useNumberFormat();
  const whole = rows.reduce((sum, r) => sum + r.value, 0);
  const rtl = i18n.dir() === 'rtl';
  return (
    <ul className={cn('grid gap-x-10 gap-y-4', columns && 'lg:grid-cols-2')}>
      {rows.map((r, i) => {
        const p = percent(r.value, whole);
        return (
          <li key={r.key} className="motion" style={motion('fade-up', delay + i * 80)}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold">{r.label}</span>
              <span className="text-lg font-bold tabular-nums">
                <bdi dir="ltr">{number(p)} %</bdi>
                <span className="ms-2 text-xs font-semibold text-muted-foreground">{number(r.value)}</span>
              </span>
            </div>
            <div className="relative mt-2 h-7 overflow-hidden rounded-full bg-muted shadow-[inset_0_0_0_1px_hsl(var(--border))]">
              {r.value > 0 && (
                <span
                  className={cn(
                    'motion absolute inset-y-1 start-1 rounded-full',
                    i === 0 ? 'bg-gradient-to-r from-[hsl(var(--brand-300))] to-primary rtl:bg-gradient-to-l' : 'bg-[hsl(var(--brand-200))]',
                  )}
                  style={{ ...motion(rtl ? 'sweep-rtl' : 'sweep', delay + 200 + i * 100, 1000), width: `max(1.25rem, calc(${p}% - 0.5rem))` }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * Levels of care inside one another, from the centre outwards; on each, its name on a dark pill
 * and its figures below. On narrow screens, a plain list.
 */
const NestedLevels = ({ levels, delay = 0 }: { levels: { name: string; value: string; details: string[] }[]; delay?: number }) => {
  const sizes = [
    { w: '100%', h: 300 },
    { w: '68%', h: 232 },
    { w: '36%', h: 150 },
  ];
  const starts = ['3%', '36%', '69%'];
  return (
    <>
      <div className="relative hidden h-[330px] sm:block" role="list">
        {sizes.map((s, i) => (
          <span
            key={i}
            aria-hidden
            className="motion absolute start-0 rounded-[46%_54%_52%_48%/50%_46%_54%_50%]"
            style={{
              ...motion('unfold', delay + i * 150, 1100),
              width: s.w,
              height: s.h,
              top: 165 - s.h / 2,
              transformOrigin: 'left center',
              background: `radial-gradient(120% 120% at 18% 50%, ${shade(0.12 + i * 0.3)}, ${shade(0.02 + i * 0.2, 0.55)})`,
            }}
          />
        ))}
        <span className="absolute inset-x-0 top-[165px] h-px bg-foreground/50" aria-hidden />
        {levels.map((l, i) => (
          <div key={l.name} role="listitem" className="absolute" style={{ insetInlineStart: starts[i], top: 147 }}>
            <span className="motion inline-block whitespace-nowrap rounded-full bg-foreground px-4 py-2 text-[12.5px] font-bold text-background" style={motion('pop', delay + 700 + i * 140)}>
              {l.name}
            </span>
            <div className="motion mt-3 max-w-[15rem] ps-1 text-xs leading-relaxed text-foreground/80" style={motion('fade-up', delay + 850 + i * 140)}>
              <p className="text-xl font-bold tabular-nums text-foreground">{l.value}</p>
              {l.details.map((d) => (
                <p key={d}>• {d}</p>
              ))}
            </div>
          </div>
        ))}
      </div>
      <ol className="space-y-3 sm:hidden">
        {levels.map((l, i) => (
          <li key={l.name} className="rounded-2xl p-4" style={{ background: shade(0.05 + i * 0.18, 0.6) }}>
            <p className="text-sm font-bold">{l.name}</p>
            <p className="text-xl font-bold tabular-nums">{l.value}</p>
            {l.details.map((d) => (
              <p key={d} className="text-xs text-foreground/80">
                • {d}
              </p>
            ))}
          </li>
        ))}
      </ol>
    </>
  );
};

// ---------------------------------------------------------------------------
// Monthly report of the CMS
// ---------------------------------------------------------------------------

const CmsSummary = ({ d }: { d: CmsData }) => {
  const { t } = useTranslation();
  const number = useNumberFormat();
  const services = SERVICES.map((s) => ({ key: s, label: t(`consultations.services.${s}`), value: total(d.consultations.filter((c) => c.service === s)) }));
  const consultations = services.reduce((sum, s) => sum + s.value, 0);
  const documents = total(d.documents);
  const evacuations = total(d.documents.filter((x) => x.type === 'evacuation'));
  // Ranked from the largest: the rings are numbered from the outside in.
  const rows = [...services, { key: 'documents', label: t('reports.summary.documents'), value: documents }].sort((a, b) => b.value - a.value);
  const max = Math.max(...rows.map((r) => r.value), 1);
  const categories = REPORT_CATEGORIES.map((c) => ({ key: c, label: t(`reports.categories.${c}`), value: total(d.consultations.filter((x) => x.category === c)) }));

  return (
    <div className="space-y-5" data-testid="report-summary">
      <Section n={1} title={t('reports.summary.activity')} aside={<Chip>{t('reports.summary.consultationsTotal', { count: number(consultations) })}</Chip>}>
        <div className="grid items-center gap-8 lg:grid-cols-[22rem_1fr]">
          <div className="mx-auto w-full max-w-[22rem]">
            <ConcentricSteps count={rows.length} delay={200} />
          </div>
          <div>
            <ol>
              {rows.map((r, i) => (
                <RankRow key={r.key} index={i} count={rows.length} label={r.label} value={r.value} max={max} delay={350 + i * 90} />
              ))}
            </ol>
            <p className="mt-2 text-[11px] text-muted-foreground">{t('reports.summary.logNote')}</p>
          </div>
        </div>
      </Section>

      <div className="grid gap-5">
        <Section n={2} title={t('reports.summary.pathway')} delay={120}>
          <NestedLevels
            delay={300}
            levels={[
              { name: t('reports.summary.centre'), value: number(consultations), details: [t('reports.summary.consultationsLine'), t('reports.summary.documentsLine', { count: number(documents) })] },
              {
                name: t('reports.summary.contracted'),
                value: number(d.care_requests.made),
                details: [t('reports.summary.approvedLine', { count: number(d.care_requests.approved) }), t('reports.summary.usedLine', { count: number(d.care_requests.used) })],
              },
              { name: t('reports.summary.evacuations'), value: number(evacuations), details: [t('reports.summary.evacuationsLine')] },
            ]}
          />
        </Section>
        <Section n={3} title={t('reports.summary.byCategory')} delay={180}>
          <ShareBars rows={categories} delay={300} columns />
        </Section>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Quarterly consolidation of occupational medicine
// ---------------------------------------------------------------------------

const DECIDED = ['fit', 'fit_with_reservations', 'temporarily_unfit', 'permanently_unfit'] as const;

/** Figures of the fitness decisions joined to a half disc of graduations, with key counts beside it. */
const AptitudeFigure = ({ figures, cards }: { figures: { key: string; percent: number; label: string; note: string }[]; cards: { icon: Icon; label: string; value: string; note?: string }[] }) => {
  const { i18n } = useTranslation();
  const number = useNumberFormat();
  const rtl = i18n.dir() === 'rtl';
  const W = 360;
  const H = 420;
  const cx = W - 8;
  const cy = H / 2;
  const rows = figures.length;
  const ys = figures.map((_, i) => ((i + 0.5) * H) / rows);
  const arcPath = (r: number) => {
    const [x1, y1] = polar(cx, cy, r, 180);
    const [x2, y2] = polar(cx, cy, r, 360);
    return `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`;
  };
  const ticks = Array.from({ length: 83 }, (_, i) => 180 + i * 2.2);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22.5rem_minmax(0,0.85fr)] lg:gap-0">
      <ul className="flex flex-col justify-around gap-6 lg:h-[420px]">
        {figures.map((f, i) => (
          <li key={f.key} className="motion" style={motion('fade-up', 300 + i * 140)}>
            <p className="flex flex-wrap items-baseline gap-x-3 leading-none">
              <span className="text-5xl font-medium tabular-nums tracking-tighter">
                <bdi dir="ltr">{number(f.percent)} %</bdi>
              </span>
              <span className="text-sm font-semibold">{f.label}</span>
            </p>
            <p className="mt-2 text-xs text-muted-foreground">{f.note}</p>
          </li>
        ))}
      </ul>
      <div className="relative hidden lg:block" aria-hidden>
        <div
          className="motion-loop absolute -end-24 top-1/2 h-[26rem] w-[26rem] -translate-y-1/2 rounded-full blur-3xl"
          style={{ ...motion('breathe', 0, 8000), background: `radial-gradient(circle at ${rtl ? 70 : 30}% 50%, ${shade(0.85)}, ${shade(0.55, 0.5)} 42%, transparent 70%)` }}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className={cn('relative h-[420px] w-full overflow-visible', rtl && '-scale-x-100')}>
          <path d={`${arcPath(122)} L${cx},${cy}Z`} className="motion" style={{ ...motion('fade', 200), fill: shade(0.22), opacity: 0.75 }} />
          {ticks.map((a, i) => {
            const [x1, y1] = polar(cx, cy, 128, a);
            const [x2, y2] = polar(cx, cy, 178, a);
            return (
              <line
                key={a}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                strokeWidth={2.2}
                strokeLinecap="round"
                className="motion"
                style={{ ...motion('tick', 300 + i * 9, 400), stroke: shade(0.35 + 0.45 * Math.sin((Math.PI * i) / (ticks.length - 1))) }}
              />
            );
          })}
          <path d={arcPath(202)} fill="none" strokeWidth={1.4} strokeDasharray="2 5" style={{ stroke: shade(0.6) }} />
          {ys.map((y, i) => {
            const dy = y - cy;
            const x = cx - Math.sqrt(Math.max(0, 202 * 202 - dy * dy));
            return (
              <g key={i}>
                <path d={`M0,${y} L${x},${y}`} strokeWidth={1.3} fill="none" className="motion" style={{ ...motion('draw', 700 + i * 160, 900, { '--motion-length': '400' }), strokeDasharray: 400, stroke: shade(0.55) }} />
                <circle cx={x} cy={y} r={5} className="motion" style={{ ...motion('pop', 1300 + i * 160), fill: shade(0.8) }} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="grid grid-cols-2 gap-3 lg:flex lg:h-[420px] lg:flex-col lg:justify-center lg:gap-3">
        {cards.map(({ icon: CardIcon, label, value, note }, i) => (
          <li
            key={label}
            className="motion flex items-center justify-between gap-3 rounded-[1.6rem] border border-white/60 bg-card/75 p-4 shadow-soft backdrop-blur-md"
            style={motion('fade-up', 800 + i * 120)}
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold leading-snug">{label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
              {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
            </div>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-glow">
              <CardIcon className="h-5 w-5" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const OccupationalSummary = ({ d }: { d: OccupationalData }) => {
  const { t } = useTranslation();
  const number = useNumberFormat();
  const decided = d.visits.filter((v) => (DECIDED as readonly string[]).includes(v.decision));
  const decidedTotal = total(decided);
  const figures = DECIDED.map((x) => ({ key: x, count: total(decided.filter((v) => v.decision === x)) }))
    .filter((f) => f.key !== 'permanently_unfit' || f.count > 0)
    .map((f) => ({ key: f.key, percent: percent(f.count, decidedTotal), label: t(`reports.decisions.${f.key}`), note: t('reports.summary.decisionLine', { count: number(f.count), total: number(decidedTotal) }) }));
  const subject = d.periodic.reduce((s, p) => s + p.subject, 0);
  const examined = d.periodic.reduce((s, p) => s + p.examined, 0);
  const groups = ['agent', 'contractor'] as const;
  return (
    <div className="space-y-5" data-testid="report-summary">
      <Section n={1} title={t('reports.summary.aptitude')} aside={<Chip>{t('reports.summary.decided', { count: number(decidedTotal) })}</Chip>}>
        {decidedTotal === 0 ? (
          <p className="text-sm text-muted-foreground">{t('reports.summary.none')}</p>
        ) : (
          <AptitudeFigure
            figures={figures}
            cards={[
              { icon: ListChecks, label: t('reports.summary.visits'), value: number(total(d.visits)) },
              { icon: HardHat, label: t('reports.summary.accidents'), value: number(d.accidents.with_stop + d.accidents.without_stop), note: t('reports.summary.daysOff', { count: number(d.accidents.days_off) }) },
              { icon: ArrowRightLeft, label: t('reports.summary.referrals'), value: number(total(d.referrals)) },
              { icon: Syringe, label: t('reports.summary.vaccinations'), value: number(d.vaccinations.reduce((s, v) => s + v.doses, 0)) },
            ]}
          />
        )}
      </Section>
      <Section n={2} title={t('reports.summary.periodic')} delay={120}>
        <div className="flex flex-col items-center gap-8 sm:flex-row">
          <TickRing value={examined} max={Math.max(subject, 1)} size={200} delay={300} label={t('reports.summary.periodicRing', { examined: number(examined), subject: number(subject) })}>
            <div>
              <p className="text-4xl font-bold leading-none tabular-nums">
                <bdi dir="ltr">{number(percent(examined, subject))} %</bdi>
              </p>
              <p className="mt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('reports.summary.coverage')}</p>
            </div>
          </TickRing>
          <ul className="w-full flex-1 divide-y divide-border/70">
            {groups.map((g) => {
              const p = d.periodic.find((x) => x.group === g);
              return (
                <li key={g} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="font-semibold">{t(`reports.occupational.groups.${g}`)}</span>
                  <span className="tabular-nums text-muted-foreground">
                    <b className="text-lg text-foreground">{number(p?.examined ?? 0)}</b> / {number(p?.subject ?? 0)} {t('reports.summary.examined')}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </Section>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Social service
// ---------------------------------------------------------------------------

const Figures = ({ items }: { items: { label: string; value: string }[] }) => (
  <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-4">
    {items.map((i) => (
      <div key={i.label}>
        <dt className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{i.label}</dt>
        <dd className="mt-1 text-2xl font-bold tabular-nums">{i.value}</dd>
      </div>
    ))}
  </dl>
);

const SocialSummary = ({ d }: { d: SocialData }) => {
  const { t } = useTranslation();
  const number = useNumberFormat();
  const registered = d.programmes.reduce((s, p) => s + p.registered, 0);
  const attended = d.programmes.reduce((s, p) => s + p.attended, 0);
  const programmes = d.programmes.reduce((s, p) => s + p.programmes, 0);
  return (
    <div className="grid gap-5 xl:grid-cols-2" data-testid="report-summary">
      <Section n={1} title={t('reports.summary.cases')}>
        <div className="flex flex-col items-center gap-8 sm:flex-row">
          <TickRing value={d.cases.satisfied} max={Math.max(d.cases.rated, 1)} size={176} delay={300} label={t('reports.summary.satisfactionRing', { satisfied: number(d.cases.satisfied), rated: number(d.cases.rated) })}>
            <div>
              <p className="text-3xl font-bold leading-none tabular-nums">
                <bdi dir="ltr">{d.cases.rated ? `${number(percent(d.cases.satisfied, d.cases.rated))} %` : '—'}</bdi>
              </p>
              <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('reports.summary.satisfied')}</p>
            </div>
          </TickRing>
          <Figures
            items={[
              { label: t('reports.summary.opened'), value: number(d.cases.opened) },
              { label: t('reports.summary.urgent'), value: number(d.cases.urgent) },
              { label: t('reports.summary.closed'), value: number(d.cases.closed) },
              { label: t('reports.summary.openAtEnd'), value: number(d.cases.open_at_end) },
            ]}
          />
        </div>
      </Section>
      <Section n={2} title={t('reports.summary.programmes')} delay={120}>
        <div className="flex flex-col items-center gap-8 sm:flex-row">
          <TickRing value={attended} max={Math.max(registered, 1)} size={176} delay={400} label={t('reports.summary.attendanceRing', { attended: number(attended), registered: number(registered) })}>
            <div>
              <p className="text-3xl font-bold leading-none tabular-nums">
                <bdi dir="ltr">{registered ? `${number(percent(attended, registered))} %` : '—'}</bdi>
              </p>
              <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('reports.summary.attendance')}</p>
            </div>
          </TickRing>
          <Figures
            items={[
              { label: t('reports.summary.programmesHeld'), value: number(programmes) },
              { label: t('reports.summary.registered'), value: number(registered) },
              { label: t('reports.summary.attended'), value: number(attended) },
              { label: t('reports.summary.cancelled'), value: number(d.programmes_cancelled) },
            ]}
          />
        </div>
      </Section>
    </div>
  );
};

export const ReportSummary = ({ report }: { report: ReportData }) =>
  report.type === 'cms' ? <CmsSummary d={report.data} /> : report.type === 'occupational' ? <OccupationalSummary d={report.data} /> : <SocialSummary d={report.data} />;

export default ReportSummary;
