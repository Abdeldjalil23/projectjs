// Frame of the workers' app, made for a phone: a light bar over the page (blurred when it scrolls)
// with the brand, the notifications bell and the language, the page, and a floating bar with the
// main sections, the open one in the brand colour.
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Bell, ClipboardList, FileCheck2, Home, Phone, Stethoscope } from 'lucide-react';
import { BRAND_NAME, BrandMark, BrandName } from '@/components/shared/Brand';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import { fetchWorkerNotifications } from '@/lib/worker';

const NAV = [
  { to: '/app', icon: Home, label: 'home', end: true },
  { to: '/app/requests', icon: ClipboardList, label: 'requests', end: false },
  { to: '/app/documents', icon: FileCheck2, label: 'documents', end: false },
  { to: '/app/doctors', icon: Stethoscope, label: 'doctors', end: false },
  { to: '/app/contacts', icon: Phone, label: 'contacts', end: false },
] as const;

const useUnreadCount = () => {
  const notifications = useQuery({
    queryKey: ['worker', 'notifications'],
    queryFn: fetchWorkerNotifications,
    refetchInterval: 60_000,
  });
  return (notifications.data ?? []).filter((n) => !n.read_at).length;
};

export const WorkerLayout = ({ title, back, children }: { title?: string; back?: string; children: ReactNode }) => {
  const { t } = useTranslation();
  const unread = useUnreadCount();

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex h-16 max-w-xl items-center gap-3 px-4">
          {back ? (
            <Link to={back} className="grid h-10 w-10 place-items-center rounded-full bg-card shadow-soft hover:text-primary" aria-label={t('worker.back')}>
              <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
            </Link>
          ) : (
            <BrandMark className="h-9 w-9 rounded-[10px] shadow-glow" slot="hsl(var(--background))" />
          )}
          {back || title ? (
            <p className="min-w-0 flex-1 truncate font-bold uppercase tracking-wide">{title ?? BRAND_NAME}</p>
          ) : (
            <p className="min-w-0 flex-1 truncate text-[15px] leading-none">
              <BrandName />
            </p>
          )}
          <Link to="/app/notifications" className="relative grid h-10 w-10 place-items-center rounded-full bg-card shadow-soft hover:text-primary" aria-label={t('worker.nav.notifications')}>
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground ring-2 ring-background" data-testid="unread">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </Link>
          <LanguageSwitcher className="h-10 w-10 rounded-full bg-card shadow-soft hover:bg-card hover:text-primary" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-32 pt-3">{children}</main>

      <nav className="fixed inset-x-3 bottom-3 z-30" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label={t('worker.nav.label')}>
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1 rounded-[1.75rem] border border-white/60 bg-card/85 p-1.5 shadow-float backdrop-blur-xl">
          {NAV.map(({ to, icon: Icon, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-w-0 flex-col items-center gap-1 rounded-[1.25rem] px-1 py-2 text-[10px] font-semibold transition-colors ${
                  isActive ? 'bg-primary text-primary-foreground shadow-glow' : 'text-muted-foreground hover:text-foreground'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span className="w-full truncate text-center">{t(`worker.nav.${label}`)}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
};

/** Title of a section, with the short brand bar under it. */
export const SectionTitle = ({ children }: { children: ReactNode }) => (
  <div className="mb-3">
    <h2 className="text-base font-bold uppercase tracking-wide">{children}</h2>
    <span className="title-bar mt-1.5" aria-hidden />
  </div>
);

export default WorkerLayout;
