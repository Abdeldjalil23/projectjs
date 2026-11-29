// Parts of the workers' app drawn from the person's appointments: the next appointment on a card of
// the brand colour, a ring that fills as its day comes closer, and a month where the days with an
// appointment stand out. Only what the person's own appointments say (fetchWorkerAppointments).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarClock, ChevronLeft, ChevronRight, ClipboardList, Plus, UserRound } from 'lucide-react';
import ContourArt from '@/components/charts/ContourArt';
import MonthPills, { type MonthDay } from '@/components/charts/MonthPills';
import TickRing from '@/components/charts/TickRing';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { intlLocale } from '@/lib/format';
import { motion } from '@/lib/motion';
import { addMonths, today } from '@/lib/visits';
import type { WorkerAppointment } from '@/lib/worker';

/** The day (YYYY-MM-DD) of a moment at the centre (Algeria keeps UTC+1). */
const centreDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date(iso));

/** The day of an appointment: the visit's day, or the day of the consultation's time. */
const appointmentDay = (a: WorkerAppointment) => (a.kind === 'visit' ? a.scheduled_on : a.starts_at ? centreDay(a.starts_at) : null);

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Appointments still to come with a day set, soonest first. */
const upcomingAppointments = (list: WorkerAppointment[]) => {
  const now = Date.now();
  const day = today();
  return list
    .filter((a) => a.status === 'scheduled')
    .filter((a) => (a.starts_at ? new Date(a.starts_at).getTime() >= now : (appointmentDay(a) ?? '') >= day))
    .sort((a, b) => (a.starts_at ?? `${appointmentDay(a)}T23:59`).localeCompare(b.starts_at ?? `${appointmentDay(b)}T23:59`));
};

export const NextAppointmentCards = ({ appointments }: { appointments: WorkerAppointment[] }) => {
  const { t, i18n } = useTranslation();
  const number = useNumberFormat();
  const upcoming = upcomingAppointments(appointments);
  const next = upcoming[0];
  const requested = appointments.filter((a) => a.status === 'requested').length;
  const locale = intlLocale(i18n.language);

  if (!next) {
    return (
      <Card className="motion flex items-center gap-4 p-5" style={motion('fade-up', 80)} data-testid="next-appointment">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-secondary text-primary">
          <CalendarClock className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t('worker.home.noNext')}</p>
          {requested > 0 && <p className="text-xs text-muted-foreground">{t('worker.home.requested', { count: number(requested) })}</p>}
        </div>
        <Button asChild size="sm">
          <Link to="/app/appointments">
            <Plus />
            {t('worker.home.ask')}
          </Link>
        </Button>
      </Card>
    );
  }

  const day = appointmentDay(next)!;
  const days = Math.max(0, daysBetween(today(), day));
  const what = next.kind === 'visit' ? t(`reports.visitTypes.${next.visit_type}`) : t(`consultations.services.${next.service}`);
  const date = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
  const time = next.starts_at ? new Intl.DateTimeFormat(locale, { timeStyle: 'short', hourCycle: 'h23', timeZone: 'Africa/Algiers' }).format(new Date(next.starts_at)) : null;
  const when = days === 0 ? t('worker.home.today') : days === 1 ? t('worker.home.tomorrow') : null;

  return (
    <div className="space-y-3">
      <Card
        className="motion relative overflow-hidden border-0 bg-gradient-to-br from-primary to-[hsl(var(--brand-300))] p-5 text-primary-foreground shadow-glow"
        style={motion('fade-up', 80)}
        data-testid="next-appointment"
      >
        <ContourArt seed={5} layers={9} delay={300} className="absolute -start-20 -top-16 w-80 opacity-40 mix-blend-screen grayscale" />
        <div className="relative">
          <p className="text-xs font-semibold opacity-90">{t('worker.home.next')}</p>
          <p className="mt-1 text-2xl font-bold leading-tight">{what}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-[13px] font-semibold">
            <span className="rounded-full bg-white/20 px-3 py-1 first-letter:uppercase">{date}</span>
            {time && (
              <span className="rounded-full bg-white/20 px-3 py-1 tabular-nums" dir="ltr">
                {time}
              </span>
            )}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[13px] opacity-95">
            <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {[next.beneficiary_name, next.staff_name].filter(Boolean).join(' · ')}
          </p>
          {next.reason && (
            <p className="mt-1 flex items-center gap-1.5 text-[13px] opacity-95">
              <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {next.reason}
            </p>
          )}
          <Button asChild variant="outline" className="mt-4 border-0 bg-white text-[hsl(var(--brand-700))] shadow-none hover:bg-white/90 hover:text-[hsl(var(--brand-800))]">
            <Link to="/app/appointments">{t('worker.home.seeAll')}</Link>
          </Button>
        </div>
      </Card>

      <Card className="motion flex items-center gap-4 p-4" style={motion('fade-up', 160)} data-testid="countdown">
        <TickRing value={30 - Math.min(days, 30)} max={30} size={104} ticks={60} delay={350} label={when ?? t('worker.home.daysLeftLabel', { count: number(days) })}>
          {when ? (
            <p className="px-2 text-sm font-bold leading-tight">{when}</p>
          ) : (
            <div>
              <p className="text-3xl font-bold leading-none tabular-nums">{number(days)}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">{t('worker.home.daysLeft')}</p>
            </div>
          )}
        </TickRing>
        <div className="min-w-0 space-y-1">
          <p className="font-bold leading-snug">{t('worker.home.until', { what })}</p>
          {upcoming.length > 1 && <p className="text-xs text-muted-foreground">{t('worker.home.others', { count: number(upcoming.length - 1) })}</p>}
          {requested > 0 && <p className="text-xs text-muted-foreground">{t('worker.home.requested', { count: number(requested) })}</p>}
        </div>
      </Card>
    </div>
  );
};

/** A month of the person's appointments, browsable, today marked. */
export const AppointmentsMonth = ({ appointments }: { appointments: WorkerAppointment[] }) => {
  const { t, i18n } = useTranslation();
  const number = useNumberFormat();
  const now = today();
  // Opens on this month, or on the month of the next appointment when this one has none.
  const [shift, setShift] = useState(() => {
    const thisMonth = now.slice(0, 7);
    const days = appointments.filter((a) => a.status !== 'cancelled' && a.status !== 'requested').map(appointmentDay).filter((d): d is string => Boolean(d));
    if (days.some((d) => d.slice(0, 7) === thisMonth)) return 0;
    const later = days.filter((d) => d.slice(0, 7) > thisMonth).sort()[0];
    if (!later) return 0;
    const [y0, m0] = thisMonth.split('-').map(Number);
    const [y1, m1] = later.slice(0, 7).split('-').map(Number);
    return (y1 - y0) * 12 + (m1 - m0);
  });
  const month = addMonths(`${now.slice(0, 7)}-01`, shift).slice(0, 7);
  const [year, m] = month.split('-').map(Number);
  const locale = intlLocale(i18n.language);
  const rtl = i18n.dir() === 'rtl';
  const days = useMemo(() => {
    const map = new Map<number, MonthDay>();
    for (const a of appointments) {
      if (a.status === 'cancelled' || a.status === 'requested') continue;
      const day = appointmentDay(a);
      if (!day || day.slice(0, 7) !== month) continue;
      const d = Number(day.slice(8, 10));
      const info = map.get(d) ?? { count: 0, missed: 0 };
      info.count += 1;
      if (a.status === 'missed') info.missed += 1;
      map.set(d, info);
    }
    return map;
  }, [appointments, month]);
  const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, m - 1, 1)));
  const dayName = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const describe = (d: number, info: MonthDay | undefined) => {
    const date = dayName.format(new Date(Date.UTC(year, m - 1, d)));
    return info ? t('worker.month.day', { date, count: number(info.count) }) : date;
  };
  return (
    <Card className="motion p-4" style={motion('fade-up', 60)} data-testid="appointments-month">
      <div className="mb-3 flex items-center justify-between rounded-full bg-muted px-1.5 py-1">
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
      <div role="group" aria-label={title}>
        <MonthPills key={month} year={year} month={m - 1} days={days} today={shift === 0 ? Number(now.slice(8, 10)) : undefined} describe={describe} delay={200} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-5 rounded-full bg-[hsl(var(--brand-300))]" aria-hidden />
          {t('worker.month.legend')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-foreground" aria-hidden />
          {t('worker.month.missed')}
        </span>
      </div>
    </Card>
  );
};
