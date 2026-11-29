// The cards of the dashboard drawn from its data: the greeting, the appointments of the day as a
// ring and as a track, the consultations of the last days as bars, the visits of the month as a
// calendar of pills and the hours of the day as a clock. Each card is shown by StaffDashboard only
// to the accounts allowed to read what it counts.
import { type ComponentType, type ReactNode, type SVGProps, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import ContourArt from '@/components/charts/ContourArt';
import DayTrack, { type TrackItem } from '@/components/charts/DayTrack';
import HourPetals from '@/components/charts/HourPetals';
import { PETAL_FILLS } from '@/components/charts/geometry';
import MonthPills, { type MonthDay } from '@/components/charts/MonthPills';
import PillBars from '@/components/charts/PillBars';
import TickRing from '@/components/charts/TickRing';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { type Appointment, centreParts } from '@/lib/appointments';
import { personLabel } from '@/lib/beneficiaries';
import type { Service } from '@/lib/consultations';
import { fetchDailyConsultations, fetchHourlyConsultations, fetchMonthVisits } from '@/lib/dashboard';
import { intlLocale } from '@/lib/format';
import { motion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { addMonths } from '@/lib/visits';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** A card of the dashboard: an icon and a title in capitals, a line under it, an action. */
export const Panel = ({
  icon: Icon,
  title,
  sub,
  action,
  className,
  delay = 0,
  children,
  testId,
}: {
  icon: Icon;
  title: string;
  sub?: string;
  action?: ReactNode;
  className?: string;
  delay?: number;
  children: ReactNode;
  testId?: string;
}) => (
  <Card className={cn('motion relative overflow-hidden p-5 sm:p-6', className)} style={motion('fade-up', delay)} data-testid={testId}>
    <div className="mb-5 flex items-start gap-3">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.12em]">
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          {title}
        </h3>
        {sub && <p className="mt-1.5 text-xs text-muted-foreground">{sub}</p>}
      </div>
      {action && <div className="ms-auto shrink-0">{action}</div>}
    </div>
    {children}
  </Card>
);

const State = ({ loading, error, empty, children }: { loading: boolean; error: unknown; empty?: string | false; children: ReactNode }) => {
  const { t } = useTranslation();
  if (loading) return <p className="py-6 text-sm text-muted-foreground">{t('common.loading')}</p>;
  if (error) return <p className="py-6 text-sm text-destructive">{errorText(error, t('dashboard.loadFailed'))}</p>;
  if (empty) return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;
  return <>{children}</>;
};

const Figure = ({ label, value, className, ltr }: { label: string; value: string; className?: string; ltr?: boolean }) => (
  <div>
    <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
    {/* A signed figure ("−11 %") keeps its sign before it in Arabic too. */}
    <p className={cn('mt-1 text-xl font-bold tabular-nums tracking-tight', className)}>{ltr ? <bdi dir="ltr">{value}</bdi> : value}</p>
  </div>
);

/** Minutes since midnight at the centre of a moment. */
const minutesOf = (iso: string) => {
  const [h, m] = centreParts(iso).time.split(':').map(Number);
  return h * 60 + m;
};

/** The time now at the centre, in minutes since midnight. */
const nowMinutes = () => minutesOf(new Date().toISOString());

type Visit = 'done' | 'now' | 'next' | 'missed';

/** Where an appointment of today stands: done, under way, to come or missed. */
const stateOf = (a: Appointment, now: number): Visit => {
  if (a.status === 'done') return 'done';
  if (a.status === 'missed') return 'missed';
  const start = minutesOf(a.starts_at!);
  return now >= start && now < start + a.duration_minutes ? 'now' : 'next';
};

// ---------------------------------------------------------------------------
// Greeting
// ---------------------------------------------------------------------------

export const HeroCard = ({
  greeting,
  date,
  next,
  actions,
  className,
}: {
  greeting: string;
  date: string;
  /** The next appointment of the day, if any. */
  next?: { time: string; who: string; what: string; href?: string } | null;
  actions: { label: string; to: string; icon: Icon; primary?: boolean }[];
  className?: string;
}) => {
  const { t } = useTranslation();
  return (
    <Card
      className={cn('motion relative min-h-[15rem] overflow-hidden bg-gradient-to-br from-card from-50% to-[hsl(var(--brand-50))] p-6 sm:p-8', className)}
      style={motion('fade-up', 40)}
      data-testid="dashboard-hero"
    >
      <div className="motion-loop pointer-events-none absolute -end-28 -top-44 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,hsl(var(--brand-300)/0.75),transparent_70%)] blur-3xl" style={motion('breathe', 0, 9000)} aria-hidden />
      <ContourArt seed={11} layers={12} delay={250} className="absolute -bottom-28 -end-24 hidden w-[25rem] sm:block" />
      <div className="relative max-w-md">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{date}</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{greeting}</h2>
        {next !== undefined && (
          <div className="mt-5 inline-flex max-w-full items-center gap-3 rounded-2xl border border-border/70 bg-card/80 px-4 py-3 backdrop-blur-sm">
            {next ? (
              <>
                <span className="rounded-full bg-foreground px-2.5 py-1 text-xs font-bold tabular-nums text-background">{next.time}</span>
                <div className="min-w-0">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('dashboard.hero.next')}</p>
                  <p className="truncate text-sm font-semibold">
                    {next.href ? (
                      <Link to={next.href} className="hover:text-primary hover:underline">
                        {next.who}
                      </Link>
                    ) : (
                      next.who
                    )}
                    <span className="font-normal text-muted-foreground"> · {next.what}</span>
                  </p>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t('dashboard.hero.noNext')}</p>
            )}
          </div>
        )}
        {actions.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2.5">
            {actions.map(({ label, to, icon: ActionIcon, primary }) => (
              <Button key={to} asChild variant={primary ? 'default' : 'outline'} className={primary ? undefined : 'bg-card/90'}>
                <Link to={to}>
                  <ActionIcon />
                  {label}
                </Link>
              </Button>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
};

// ---------------------------------------------------------------------------
// Appointments of the day: ring and track
// ---------------------------------------------------------------------------

export const TodayRingCard = ({
  query,
  icon,
  className,
}: {
  query: { isLoading: boolean; error: unknown; data?: Appointment[] };
  icon: Icon;
  className?: string;
}) => {
  const { t } = useTranslation();
  const number = useNumberFormat();
  const list = (query.data ?? []).filter((a) => a.status !== 'cancelled' && a.starts_at);
  const done = list.filter((a) => a.status === 'done').length;
  const missed = list.filter((a) => a.status === 'missed').length;
  const waiting = list.length - done - missed;
  const rows: [string, number, string][] = [
    [t('dashboard.todayCard.done'), done, 'bg-primary'],
    [t('dashboard.todayCard.waiting'), waiting, 'bg-[hsl(var(--brand-200))]'],
    [t('dashboard.todayCard.missed'), missed, 'bg-muted-foreground/25'],
  ];
  return (
    <Panel
      icon={icon}
      title={t('dashboard.todayCard.title')}
      sub={list.length ? t('dashboard.todayCard.sub', { percent: number(Math.round((100 * done) / list.length)) }) : undefined}
      className={className}
      delay={100}
      testId="dashboard-today"
      action={
        <Button asChild variant="outline" size="sm">
          <Link to="/appointments">
            {t('dashboard.appointments.open')}
            <ArrowUpRight className="rtl:-scale-x-100" />
          </Link>
        </Button>
      }
    >
      <State loading={query.isLoading} error={query.error}>
        <div className="flex flex-col items-center gap-6 sm:flex-row">
          <TickRing value={done} max={Math.max(list.length, 1)} size={184} ticks={96} delay={250} label={t('dashboard.todayCard.ring', { done: number(done), total: number(list.length) })}>
            <div>
              <p className="text-4xl font-bold leading-none tabular-nums tracking-tight">
                {number(done)}
                <span className="text-lg text-muted-foreground">/{number(list.length)}</span>
              </p>
              <p className="mt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('dashboard.todayCard.center')}</p>
            </div>
          </TickRing>
          <ul className="w-full flex-1 divide-y divide-border/70 text-sm">
            {rows.map(([label, value, swatch]) => (
              <li key={label} className="flex items-center gap-3 py-2.5">
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-[4px]', swatch)} aria-hidden />
                {label}
                <b className="ms-auto tabular-nums">{number(value)}</b>
              </li>
            ))}
          </ul>
        </div>
        {list.length === 0 && <p className="mt-4 text-center text-sm text-muted-foreground">{t('dashboard.todayCard.none')}</p>}
      </State>
    </Panel>
  );
};

const STATE_CHIP: Record<Visit, string> = {
  done: 'bg-emerald-50 text-emerald-700',
  now: 'bg-primary text-primary-foreground',
  next: 'bg-muted text-foreground',
  missed: 'bg-muted text-muted-foreground line-through',
};

export const AgendaCard = ({
  query,
  day,
  icon,
  className,
}: {
  query: { isLoading: boolean; error: unknown; data?: Appointment[] };
  day: string;
  icon: Icon;
  className?: string;
}) => {
  const { t } = useTranslation();
  const list = (query.data ?? []).filter((a) => a.status !== 'cancelled' && a.starts_at);
  const now = nowMinutes();
  const items: TrackItem[] = list.map((a) => {
    const start = minutesOf(a.starts_at!);
    return {
      id: a.id,
      start,
      end: start + a.duration_minutes,
      state: stateOf(a, now),
      title: `${centreParts(a.starts_at!).time} · ${a.beneficiary ? personLabel(a.beneficiary) : '—'} · ${t(`consultations.services.${a.service}`)}`,
      href: `/appointments?day=${day}`,
    };
  });
  const from = Math.min(8 * 60, ...items.map((i) => i.start));
  const to = Math.max(16 * 60 + 30, ...items.map((i) => i.end));
  const nowLabel = centreParts(new Date().toISOString()).time;
  return (
    <Panel
      icon={icon}
      title={t('dashboard.agenda.title')}
      sub={list.length ? t('dashboard.agenda.sub', { from: centreParts(list[0].starts_at!).time, to: centreParts(list[list.length - 1].starts_at!).time }) : undefined}
      className={className}
      delay={380}
      testId="dashboard-agenda"
      action={
        <Button asChild variant="outline" size="sm">
          <Link to={`/appointments?day=${day}`}>
            {t('dashboard.agenda.open')}
            <ArrowUpRight className="rtl:-scale-x-100" />
          </Link>
        </Button>
      }
    >
      <State loading={query.isLoading} error={query.error} empty={list.length === 0 && t('dashboard.agenda.empty')}>
        <DayTrack items={items} from={from} to={to} now={now} nowLabel={nowLabel} delay={500} />
        <ul className="divide-y divide-border/70">
          {list.slice(0, 6).map((a, i) => {
            const state = stateOf(a, now);
            const who = a.beneficiary ? personLabel(a.beneficiary) : '—';
            return (
              <li key={a.id} className="motion grid grid-cols-[3.25rem_2.5rem_1fr_auto] items-center gap-3 py-2.5" style={motion('fade-up', 600 + i * 70)}>
                <span className={cn('text-sm font-bold tabular-nums', state === 'done' && 'text-muted-foreground')}>{centreParts(a.starts_at!).time}</span>
                <span
                  className={cn(
                    'grid h-10 w-10 place-items-center rounded-full text-xs font-bold',
                    state === 'now' ? 'bg-gradient-to-br from-[hsl(var(--brand-300))] to-primary text-primary-foreground' : 'bg-muted text-foreground/80',
                  )}
                  aria-hidden
                >
                  {(a.beneficiary?.last_name?.[0] ?? '') + (a.beneficiary?.first_name?.[0] ?? '')}
                </span>
                <div className="min-w-0">
                  {a.beneficiary ? (
                    <Link to={`/beneficiaries/${a.beneficiary.id}`} className="block truncate text-sm font-semibold hover:text-primary hover:underline">
                      {who}
                    </Link>
                  ) : (
                    <p className="text-sm font-semibold">—</p>
                  )}
                  <p className="truncate text-xs text-muted-foreground">
                    {[t(`consultations.services.${a.service}`), a.staff_name, a.reason].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-semibold', STATE_CHIP[state])}>{t(`dashboard.agenda.state.${state}`)}</span>
              </li>
            );
          })}
        </ul>
        {list.length > 6 && (
          <p className="pt-2 text-xs text-muted-foreground">{t('dashboard.agenda.more', { count: list.length - 6 })}</p>
        )}
      </State>
    </Panel>
  );
};

// ---------------------------------------------------------------------------
// Consultations of the last days
// ---------------------------------------------------------------------------

export const ActivityCard = ({ day, icon, className }: { day: string; icon: Icon; className?: string }) => {
  const { t, i18n } = useTranslation();
  const number = useNumberFormat();
  const query = useQuery({ queryKey: ['dashboard', 'daily', day], queryFn: () => fetchDailyConsultations(day, 7) });
  const locale = intlLocale(i18n.language);
  const short = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const days = query.data?.days ?? [];
  const values = days.map((d) => d.count);
  const total = values.reduce((a, b) => a + b, 0);
  const peak = values.length ? values.indexOf(Math.max(...values)) : -1;
  const previous = query.data?.previousTotal ?? 0;
  const change = previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
  const date = (iso: string) => new Date(`${iso}T12:00:00Z`);
  return (
    <Panel icon={icon} title={t('dashboard.activity.title')} sub={t('dashboard.activity.sub')} className={className} delay={200} testId="dashboard-activity">
      <State loading={query.isLoading} error={query.error}>
        <PillBars
          values={values}
          labels={days.map((d) => short.format(date(d.date)))}
          titles={days.map((d) => t('dashboard.activity.day', { date: long.format(date(d.date)), count: number(d.count) }))}
          height={230}
          reference={total > 0 ? { value: total / 7, label: t('dashboard.activity.average', { value: number(Math.round((total / 7) * 10) / 10) }) } : undefined}
          format={(n) => number(n)}
          delay={350}
        />
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3 border-t border-border/70 pt-4">
          <Figure label={t('dashboard.activity.total')} value={number(total)} />
          {peak >= 0 && total > 0 && (
            <Figure label={t('dashboard.activity.peak')} value={`${new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(date(days[peak].date))} · ${number(values[peak])}`} />
          )}
          {change !== null && <Figure ltr label={t('dashboard.activity.previous')} value={`${change > 0 ? '+' : change < 0 ? '−' : ''}${number(Math.abs(change))} %`} />}
        </div>
      </State>
    </Panel>
  );
};

// ---------------------------------------------------------------------------
// Medical visits of the month
// ---------------------------------------------------------------------------

export const VisitsMonthCard = ({ day, icon, className }: { day: string; icon: Icon; className?: string }) => {
  const { t, i18n } = useTranslation();
  const number = useNumberFormat();
  const [shift, setShift] = useState(0);
  const month = addMonths(`${day.slice(0, 7)}-01`, shift).slice(0, 7);
  const query = useQuery({ queryKey: ['dashboard', 'month-visits', month], queryFn: () => fetchMonthVisits(month) });
  const [year, m] = month.split('-').map(Number);
  const locale = intlLocale(i18n.language);
  const days = useMemo(() => {
    const map = new Map<number, MonthDay>();
    for (const v of query.data ?? []) {
      const d = Number(v.scheduled_on.slice(8, 10));
      const info = map.get(d) ?? { count: 0, missed: 0 };
      info.count += 1;
      if (v.status === 'missed') info.missed += 1;
      map.set(d, info);
    }
    return map;
  }, [query.data]);
  const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, m - 1, 1)));
  const dayName = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const describe = (d: number, info: MonthDay | undefined) => {
    const date = dayName.format(new Date(Date.UTC(year, m - 1, d)));
    if (!info) return t('dashboard.month.dayEmpty', { date });
    return info.missed
      ? t('dashboard.month.dayMissed', { date, count: number(info.count), missed: number(info.missed) })
      : t('dashboard.month.day', { date, count: number(info.count) });
  };
  const total = (query.data ?? []).length;
  const missed = (query.data ?? []).filter((v) => v.status === 'missed').length;
  const rtl = i18n.dir() === 'rtl';
  return (
    <Panel icon={icon} title={t('dashboard.month.title')} sub={t('dashboard.month.sub')} className={className} delay={260} testId="dashboard-month">
      <div className="mb-4 flex items-center justify-between rounded-full bg-muted px-2 py-1.5">
        <Button variant="ghost" size="icon" className="h-8 w-8 bg-card shadow-sm" onClick={() => setShift((s) => s - 1)} aria-label={t('dashboard.month.previous')}>
          {rtl ? <ChevronRight /> : <ChevronLeft />}
        </Button>
        <b className="text-sm capitalize" aria-live="polite">
          {title}
        </b>
        <Button variant="ghost" size="icon" className="h-8 w-8 bg-card shadow-sm" onClick={() => setShift((s) => s + 1)} aria-label={t('dashboard.month.next')}>
          {rtl ? <ChevronLeft /> : <ChevronRight />}
        </Button>
      </div>
      <State loading={query.isLoading} error={query.error}>
        <div role="group" aria-label={t('dashboard.month.label', { month: title })}>
          <MonthPills key={month} year={year} month={m - 1} days={days} today={shift === 0 ? Number(day.slice(8, 10)) : undefined} describe={describe} delay={300} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11.5px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full bg-[hsl(var(--brand-300))]" aria-hidden />
            {t('dashboard.month.legendDays')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-foreground" aria-hidden />
            {t('dashboard.month.legendMissed')}
          </span>
          {shift === 0 && (
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-foreground" aria-hidden />
              {t('dashboard.month.legendToday')}
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3 border-t border-border/70 pt-4">
          <Figure label={t('dashboard.month.total')} value={number(total)} />
          <Figure label={t('dashboard.month.missed')} value={number(missed)} />
          <Button asChild variant="outline" size="sm" className="ms-auto">
            <Link to="/visits?tab=appointments">
              {t('dashboard.month.open')}
              <ArrowUpRight className="rtl:-scale-x-100" />
            </Link>
          </Button>
        </div>
      </State>
    </Panel>
  );
};

// ---------------------------------------------------------------------------
// Hours of the day
// ---------------------------------------------------------------------------

export const HoursCard = ({ day, services, icon, className }: { day: string; services: readonly Service[]; icon: Icon; className?: string }) => {
  const { t } = useTranslation();
  const number = useNumberFormat();
  const query = useQuery({ queryKey: ['dashboard', 'hourly', day], queryFn: () => fetchHourlyConsultations(day, 28) });
  // The busiest services first: they are drawn underneath, the smaller ones over them.
  const series = services
    .map((s) => ({ key: s, label: t(`consultations.services.${s}`), values: query.data?.byService.get(s) ?? Array<number>(24).fill(0) }))
    .filter((s) => s.values.some((v) => v > 0))
    .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0))
    .slice(0, 4);
  const sum = Array.from({ length: 24 }, (_, h) => series.reduce((acc, s) => acc + s.values[h], 0));
  const peak = sum.indexOf(Math.max(...sum));
  const round = (n: number) => Math.round(n * 10) / 10;
  return (
    <Panel icon={icon} title={t('dashboard.hours.title')} sub={t('dashboard.hours.sub')} className={className} delay={320} testId="dashboard-hours">
      <State loading={query.isLoading} error={query.error} empty={series.length === 0 && t('dashboard.hours.empty')}>
        <div className="flex justify-center">
          <HourPetals
            series={series}
            size={330}
            label={t('dashboard.hours.label')}
            format={(n) => number(round(n))}
            delay={400}
            center={
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t('dashboard.hours.peak')}</p>
                <p className="text-2xl font-bold tabular-nums" dir="ltr">
                  {peak} h
                </p>
                <p className="text-[11px] text-muted-foreground">{t('dashboard.hours.perDay', { value: number(round(sum[peak])) })}</p>
              </div>
            }
          />
        </div>
        <ul className="mt-2 flex flex-wrap justify-center gap-2">
          {series.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[11.5px] font-semibold">
              <span
                className={cn('h-2.5 w-2.5 rounded-full', i >= PETAL_FILLS.length && 'border-[1.5px] border-dashed border-foreground')}
                style={i < PETAL_FILLS.length ? { background: PETAL_FILLS[i] } : undefined}
                aria-hidden
              />
              {s.label}
            </li>
          ))}
        </ul>
      </State>
    </Panel>
  );
};
