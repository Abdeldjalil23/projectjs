// Home page of every workspace: the day at a glance, from the database. Each card appears only
// when the account's role has the permission it needs, so the same page serves the
// administration, doctors, nurses, dentists, psychologists and social workers. The greeting, the
// appointments of the day (a ring and a track), the last days (bars), the visits of the month (a
// calendar of pills) and the hours of the day (a clock) are drawn in DashboardCards; every figure
// comes from the database.
import type { ComponentType, ReactNode, SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Activity, ArrowUpRight, CalendarCheck, CalendarClock, CalendarHeart, CalendarX, ClipboardCheck, Clock, Contact, FileStack, HandHeart, Siren, Stethoscope, UserCog } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import AccountsOverview from '@/components/dashboard/AccountsOverview';
import MedicinesOverview from '@/pages/medicines/MedicinesOverview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ActivityCard, AgendaCard, HeroCard, HoursCard, Panel, TodayRingCard, VisitsMonthCard } from '@/components/dashboard/DashboardCards';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { fetchAccounts } from '@/lib/accounts';
import { personLabel } from '@/lib/beneficiaries';
import { countPendingCareRequests } from '@/lib/careRequests';
import { centreParts, countRequestedAppointments, fetchDayAppointments as fetchTimedAppointments } from '@/lib/appointments';
import { countActiveCases } from '@/lib/socialCases';
import { countCurrentProgrammes } from '@/lib/socialProgrammes';
import { SERVICES, SERVICE_PERMISSION } from '@/lib/consultations';
import {
  DAY_LIST_LIMIT,
  countActiveBeneficiaries,
  countDueVisits,
  countMissedAppointments,
  fetchDayAppointments,
  fetchDayConsultations,
  fetchDayDocuments,
} from '@/lib/dashboard';
import { intlLocale } from '@/lib/format';
import { motion } from '@/lib/motion';
import { today } from '@/lib/visits';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/**
 * One figure of the day, linking to the page where it can be worked on: the icon in a soft
 * brand-coloured square, the figure large, its name under it.
 */
const StatTile = ({ icon: Icon, label, value, to, index = 0 }: { icon: Icon; label: string; value: string; to?: string; index?: number }) => {
  const body = (
    <Card className="motion group h-full p-4 transition-all hover:-translate-y-0.5 hover:shadow-lg sm:p-5" style={motion('fade-up', 120 + index * 50)}>
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-secondary text-primary">
          <Icon className="h-5 w-5" strokeWidth={1.8} />
        </span>
        {to && <ArrowUpRight className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 rtl:-scale-x-100" aria-hidden />}
      </div>
      <p className="mt-4 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs font-semibold leading-snug text-muted-foreground sm:text-[13px]">{label}</p>
    </Card>
  );
  return to ? (
    <Link to={to} className="block rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    body
  );
};

/** Card with a list of the day, its loading and error states. */
const DayCard = ({
  title,
  icon,
  action,
  query,
  empty,
  delay,
  children,
}: {
  title: string;
  icon: Icon;
  action?: ReactNode;
  query: { isLoading: boolean; isError: boolean; error: unknown; data?: unknown[] };
  empty: string;
  delay?: number;
  children: ReactNode;
}) => {
  const { t } = useTranslation();
  return (
    <Panel icon={icon} title={title} action={action} delay={delay} className="self-start lg:col-span-6">
      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      ) : query.isError ? (
        <p className="text-sm text-destructive">{errorText(query.error, t('dashboard.loadFailed'))}</p>
      ) : (query.data?.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <>
          {children}
          {(query.data?.length ?? 0) >= DAY_LIST_LIMIT && (
            <p className="pt-2 text-xs text-muted-foreground">{t('dashboard.listLimited', { count: DAY_LIST_LIMIT })}</p>
          )}
        </>
      )}
    </Panel>
  );
};

export const StaffDashboard = () => {
  const { t, i18n } = useTranslation();
  const { fullName, can } = useAuth();
  const formatDate = useDateFormat();
  const number = useNumberFormat();
  const day = today();
  const time = new Intl.DateTimeFormat(intlLocale(i18n.language), { timeStyle: 'short', hourCycle: 'h23' });

  const services = SERVICES.filter((s) => can(`${SERVICE_PERMISSION[s]}.read`));
  const seesConsultations = services.length > 0;
  const seesDocuments = can('documents.read');
  const seesAppointments = can('appointments.read');
  const seesBeneficiaries = can('beneficiaries.read');
  const seesDueVisits = seesAppointments || can('visits.read');

  const consultations = useQuery({
    queryKey: ['dashboard', 'consultations', day],
    queryFn: () => fetchDayConsultations(day),
    enabled: seesConsultations,
  });
  const documents = useQuery({
    queryKey: ['dashboard', 'documents', day],
    queryFn: () => fetchDayDocuments(day),
    enabled: seesDocuments,
  });
  const appointments = useQuery({
    queryKey: ['dashboard', 'appointments', day],
    queryFn: () => fetchDayAppointments(day),
    enabled: seesAppointments,
  });
  // Appointments of the day with their time (consultations booked with a doctor).
  const timed = useQuery({
    queryKey: ['dashboard', 'timed', day],
    queryFn: () => fetchTimedAppointments(day, 'all'),
    enabled: seesAppointments,
  });
  const missed = useQuery({ queryKey: ['dashboard', 'missed'], queryFn: countMissedAppointments, enabled: seesAppointments });
  const due = useQuery({ queryKey: ['dashboard', 'due', day], queryFn: () => countDueVisits(day), enabled: seesDueVisits });
  const beneficiaries = useQuery({ queryKey: ['dashboard', 'beneficiaries'], queryFn: countActiveBeneficiaries, enabled: seesBeneficiaries });
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: fetchAccounts, enabled: can('users.manage') });
  // Care coverage requests waiting for the administration.
  const reviewsCare = can('care_requests.review');
  const pendingCare = useQuery({ queryKey: ['dashboard', 'care-requests'], queryFn: countPendingCareRequests, enabled: reviewsCare });
  // Appointments asked for in the workers' app, waiting for a time and a doctor.
  const booksAppointments = can('appointments.write');
  const appointmentRequests = useQuery({ queryKey: ['dashboard', 'appointment-requests'], queryFn: countRequestedAppointments, enabled: booksAppointments });

  /** A figure, "…" while it loads and "—" when it could not be read. */
  const seesSocial = can('social_cases.read');
  const social = useQuery({ queryKey: ['dashboard', 'social'], queryFn: countActiveCases, enabled: seesSocial });
  const seesProgrammes = can('social_programmes.read');
  const programmes = useQuery({ queryKey: ['dashboard', 'programmes'], queryFn: countCurrentProgrammes, enabled: seesProgrammes });

  const figure = (q: { isLoading: boolean; isError: boolean; data?: number }) =>
    q.isLoading ? '…' : q.isError || q.data === undefined ? '—' : number(q.data);
  const listFigure = (q: { isLoading: boolean; isError: boolean; data?: unknown[] }) =>
    figure({ ...q, data: q.data?.length }) + ((q.data?.length ?? 0) >= DAY_LIST_LIMIT ? '+' : '');

  const validDocuments = documents.data?.filter((d) => !d.cancelled_at);
  const byService = new Map<string, number>();
  for (const c of consultations.data ?? []) byService.set(c.service, (byService.get(c.service) ?? 0) + 1);

  // The next appointment of the day still to come, for the greeting (times carry their offset:
  // compared as moments, not as text).
  const nowMs = Date.now();
  const upcoming = (timed.data ?? []).find((a) => a.status === 'scheduled' && a.starts_at && new Date(a.starts_at).getTime() >= nowMs);
  const next = !seesAppointments
    ? undefined
    : upcoming
      ? {
          time: centreParts(upcoming.starts_at!).time,
          who: upcoming.beneficiary ? personLabel(upcoming.beneficiary) : '—',
          what: t(`consultations.services.${upcoming.service}`),
          href: upcoming.beneficiary ? `/beneficiaries/${upcoming.beneficiary.id}` : undefined,
        }
      : timed.isLoading
        ? undefined
        : null;
  const actions = [
    seesAppointments && { label: t('dashboard.hero.planning'), to: '/appointments', icon: CalendarClock, primary: true },
    seesBeneficiaries && { label: t('dashboard.hero.beneficiaries'), to: '/beneficiaries', icon: Contact },
    can('users.manage') && { label: t('dashboard.hero.accounts'), to: '/admin/accounts', icon: UserCog },
    seesSocial && { label: t('dashboard.hero.social'), to: '/social-cases', icon: HandHeart },
  ].filter(Boolean) as { label: string; to: string; icon: Icon; primary?: boolean }[];
  if (actions.length && !actions.some((a) => a.primary)) actions[0].primary = true;

  let tile = 0;
  const tiles = [
    seesConsultations && <StatTile key="c" index={tile++} icon={Stethoscope} label={t('dashboard.tiles.consultations')} value={listFigure(consultations)} />,
    seesDocuments && (
      <StatTile key="d" index={tile++} icon={FileStack} label={t('dashboard.tiles.documents')} value={listFigure({ ...documents, data: validDocuments })} to="/documents" />
    ),
    seesAppointments && (
      <StatTile key="a" index={tile++} icon={CalendarCheck} label={t('dashboard.tiles.appointments')} value={listFigure(appointments)} to="/visits?tab=appointments&status=scheduled" />
    ),
    seesAppointments && (
      <StatTile key="m" index={tile++} icon={CalendarX} label={t('dashboard.tiles.missed')} value={figure(missed)} to="/visits?tab=appointments&status=missed" />
    ),
    seesDueVisits && seesAppointments && <StatTile key="u" index={tile++} icon={CalendarClock} label={t('dashboard.tiles.due')} value={figure(due)} to="/visits" />,
    seesBeneficiaries && <StatTile key="b" index={tile++} icon={Contact} label={t('dashboard.tiles.beneficiaries')} value={figure(beneficiaries)} to="/beneficiaries" />,
    reviewsCare && (
      <StatTile key="r" index={tile++} icon={ClipboardCheck} label={t('dashboard.tiles.careRequests')} value={figure(pendingCare)} to="/care-requests?state=pending" />
    ),
    booksAppointments && (
      <StatTile key="q" index={tile++} icon={CalendarClock} label={t('dashboard.tiles.appointmentRequests')} value={figure(appointmentRequests)} to="/appointments?tab=requests" />
    ),
    seesSocial && <StatTile key="s" index={tile++} icon={HandHeart} label={t('dashboard.tiles.socialActive')} value={figure({ ...social, data: social.data?.active })} to="/social-cases" />,
    seesSocial && <StatTile key="x" index={tile++} icon={Siren} label={t('dashboard.tiles.socialUrgent')} value={figure({ ...social, data: social.data?.urgent })} to="/social-cases" />,
    seesProgrammes && <StatTile key="p" index={tile++} icon={CalendarHeart} label={t('dashboard.tiles.programmes')} value={figure(programmes)} to="/social/programmes" />,
  ].filter(Boolean);

  // Two cards side by side on wide screens; one alone takes the whole width.
  const pair = (both: boolean, wide: string, narrow: string) => (both ? wide : narrow);

  return (
    <AppLayout title={t('dashboard.title')}>
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-12">
        <HeroCard
          greeting={fullName ? t('dashboard.greeting', { name: fullName }) : t('dashboard.greetingNoName')}
          date={t('dashboard.today', { date: formatDate(day) })}
          next={next}
          actions={actions}
          className={pair(seesAppointments, 'lg:col-span-7', 'lg:col-span-12')}
        />
        {seesAppointments && <TodayRingCard query={timed} icon={Stethoscope} className="lg:col-span-5" />}

        {tiles.length > 0 && <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:col-span-12 xl:grid-cols-4">{tiles}</div>}

        {seesConsultations && <ActivityCard day={day} icon={Activity} className={pair(seesAppointments, 'lg:col-span-7', 'lg:col-span-12')} />}
        {seesAppointments && <VisitsMonthCard day={day} icon={CalendarCheck} className={pair(seesConsultations, 'lg:col-span-5', 'lg:col-span-12')} />}
        {seesConsultations && <HoursCard day={day} services={services} icon={Clock} className={pair(seesAppointments, 'lg:col-span-5', 'lg:col-span-12')} />}
        {seesAppointments && <AgendaCard query={timed} day={day} icon={CalendarClock} className={pair(seesConsultations, 'lg:col-span-7', 'lg:col-span-12')} />}

        {seesConsultations && (
          <DayCard title={t('dashboard.consultations.title')} icon={Stethoscope} query={consultations} empty={t('dashboard.consultations.empty')} delay={420}>
            {services.length > 1 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {services.map((s) => (
                  <Badge key={s} variant="secondary">
                    {t(`consultations.services.${s}`)} · {number(byService.get(s) ?? 0)}
                  </Badge>
                ))}
              </div>
            )}
            <ul className="max-h-[26rem] divide-y divide-border/70 overflow-y-auto pe-1">
              {(consultations.data ?? []).map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0 space-y-0.5">
                    {c.beneficiary ? (
                      <Link to={`/beneficiaries/${c.beneficiary.id}?tab=consultations`} className="font-medium hover:underline">
                        {personLabel(c.beneficiary)}
                      </Link>
                    ) : (
                      <span className="font-medium">—</span>
                    )}
                    <p className="truncate text-muted-foreground">
                      {[t(`consultations.services.${c.service}`), c.nature ? t(`consultations.natures.${c.nature}`) : null, c.author_name]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{time.format(new Date(c.created_at))}</span>
                </li>
              ))}
            </ul>
          </DayCard>
        )}

        {seesAppointments && (
          <DayCard
            title={t('dashboard.appointments.title')}
            icon={CalendarCheck}
            query={appointments}
            empty={t('dashboard.appointments.empty')}
            delay={460}
            action={
              <Button variant="outline" size="sm" asChild>
                <Link to="/visits?tab=appointments">{t('dashboard.appointments.open')}</Link>
              </Button>
            }
          >
            <ul className="divide-y divide-border/70">
              {(appointments.data ?? []).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  {a.beneficiary ? (
                    <Link to={`/beneficiaries/${a.beneficiary.id}?tab=visits`} className="font-medium hover:underline">
                      {personLabel(a.beneficiary)}
                    </Link>
                  ) : (
                    <span className="font-medium">—</span>
                  )}
                  <span className="text-muted-foreground">{t(`visits.types.${a.visit_type}`)}</span>
                </li>
              ))}
            </ul>
          </DayCard>
        )}

        {seesDocuments && (
          <DayCard
            title={t('dashboard.documents.title')}
            icon={FileStack}
            query={documents}
            empty={t('dashboard.documents.empty')}
            delay={500}
            action={
              <Button variant="outline" size="sm" asChild>
                <Link to="/documents">{t('dashboard.documents.open')}</Link>
              </Button>
            }
          >
            <ul className="divide-y divide-border/70">
              {(documents.data ?? []).map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0 space-y-0.5">
                    <Link
                      to={`/documents/${d.id}/print`}
                      className={`font-medium tabular-nums hover:underline ${d.cancelled_at ? 'text-muted-foreground line-through' : ''}`}
                    >
                      {d.serial}
                    </Link>
                    <p className="truncate text-muted-foreground">
                      {[t(`documents.types.${d.doc_type}`), d.beneficiary ? personLabel(d.beneficiary) : null].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {d.cancelled_at && <Badge variant="outline">{t('documents.stateCancelled')}</Badge>}
                </li>
              ))}
            </ul>
          </DayCard>
        )}

        {can('medicines.read') && (
          <div className="self-start lg:col-span-6">
            <MedicinesOverview />
          </div>
        )}
        {can('users.manage') && (
          <div className="self-start lg:col-span-6">
            <AccountsOverview accounts={accounts} />
          </div>
        )}
      </div>
    </AppLayout>
  );
};

export default StaffDashboard;
