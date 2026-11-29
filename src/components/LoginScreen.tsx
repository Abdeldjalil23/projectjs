// LoginScreen component for SONACARE (Sonatrach)
import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowRight, CalendarClock, FileText, ServerOff, ShieldCheck, UserRound } from 'lucide-react';
import { BrandMark, BrandName } from '@/components/shared/Brand';
import ContourArt from '@/components/charts/ContourArt';
import { motion } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { dashboardPathFor } from '@/lib/roles';
import { isSupabaseConfigured } from '@/lib/supabase';
import PageLoader from '@/components/shared/PageLoader';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';

// What the platform offers, floating over the drawing (wide screens only).
const FEATURES = [
  { key: 'appointments', icon: CalendarClock, place: 'start-[56%] top-[24%]' },
  { key: 'secrecy', icon: ShieldCheck, place: 'start-[10%] top-[46%]' },
  { key: 'reports', icon: FileText, place: 'start-[58%] top-[60%]' },
] as const;

export const LoginScreen = () => {
  const { t } = useTranslation();
  const { signIn, isLoggedIn, userRole, loading } = useAuth();
  const location = useLocation();

  const [ID, setID] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // The role and permissions come from the account in the database.
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ID.trim()) {
      toast.error(t('login.errors.enterId'));
      return;
    }
    if (!password) {
      toast.error(t('login.errors.enterPassword'));
      return;
    }

    setSubmitting(true);
    const error = await signIn(ID, password);
    setSubmitting(false);
    if (error) {
      toast.error(error);
      setPassword('');
    }
  };

  if (loading) {
    return <PageLoader />;
  }

  // Once logged in, go back to the page that was requested before login, otherwise to the dashboard.
  if (isLoggedIn) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== '/' ? from : dashboardPathFor(userRole)} replace />;
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.3fr_1fr]">
      {/* Brand panel: a sand-coloured page where a shape drawn in contour lines unfolds in the brand
          colour, a few promises float over it, and the headline sits below, its strong part in
          the brand colour; the tiled band of sonatrach.com closes it. */}
      <section className="relative flex min-h-[22rem] flex-col overflow-hidden bg-[hsl(36_38%_94%)] px-6 py-7 sm:px-10 lg:min-h-0 lg:px-14 lg:py-12">
        <div className="relative z-10 flex items-center gap-3">
          <BrandMark className="h-11 w-11 rounded-xl shadow-glow" slot="hsl(36 38% 94%)" />
          <div>
            <p className="text-lg leading-tight">
              <BrandName />
            </p>
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Sonatrach</p>
          </div>
        </div>

        <ContourArt seed={23} layers={15} focal={[0.4, 0.42]} delay={150} className="absolute start-[6%] top-[12%] w-[88%] max-w-[46rem] opacity-90 lg:top-[9%]" />
        <ul className="pointer-events-none absolute inset-0 hidden lg:block" aria-hidden>
          {FEATURES.map(({ key, icon: Icon, place }, i) => (
            <li
              key={key}
              className={`motion absolute flex items-center gap-2.5 rounded-2xl bg-white/70 px-4 py-3 text-[13px] font-semibold shadow-soft backdrop-blur-md ${place}`}
              style={motion('fade-up', 1300 + i * 150)}
            >
              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground shadow-glow">
                <Icon className="h-4 w-4" />
              </span>
              {t(`login.features.${key}`)}
            </li>
          ))}
        </ul>

        <div className="relative z-10 mt-auto max-w-xl pt-40 lg:pt-0">
          <h1 className="motion text-3xl font-bold leading-[1.1] tracking-tight sm:text-5xl" style={motion('fade-up', 300)}>
            {t('login.heroLead')} <span className="text-primary">{t('login.heroStrong')}</span>
          </h1>
          <p className="motion mt-5 hidden max-w-md leading-relaxed text-foreground/75 sm:block" style={motion('fade-up', 450)}>
            {t('login.heroText')}
          </p>
        </div>
        <div className="brand-pattern relative z-10 mt-8 hidden h-9 opacity-60 lg:block" aria-hidden />
      </section>

      <section className="relative flex flex-col items-center justify-center bg-[hsl(36_30%_97%)] px-5 py-10 sm:px-10">
        <div className="motion w-full max-w-md rounded-[1.875rem] border border-border/60 bg-card px-6 py-8 shadow-soft sm:px-10 sm:py-10" style={motion('fade-up', 200)}>
          <div className="mb-6 flex justify-end">
            <LanguageSwitcher showName className="rounded-full bg-muted" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{t('login.staffHint')}</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight">{t('login.welcome')}</h2>
          <span className="title-bar mt-2" aria-hidden />

          <div className="mt-7">
            {!isSupabaseConfigured ? (
              // Without the server keys nobody can sign in: say what is missing instead of a form that cannot work.
              <div className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4" role="alert">
                <ServerOff className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div className="space-y-1">
                  <p className="font-medium">{t('common.serverNotConfigured')}</p>
                  <p className="text-sm text-muted-foreground">{t('login.serverMissing')}</p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSignIn}>
                <div className="grid gap-5">
                  <div className="grid gap-2">
                    <Label htmlFor="ID" className="text-[11px] font-bold uppercase tracking-[0.12em]">
                      {t('login.id')}
                    </Label>
                    <div className="relative">
                      <UserRound className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        id="ID"
                        className="h-14 rounded-2xl bg-muted/60 ps-11 focus-visible:bg-card"
                        placeholder={t('login.idPlaceholder')}
                        autoComplete="username"
                        value={ID}
                        onChange={(e) => setID(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="password" className="text-[11px] font-bold uppercase tracking-[0.12em]">
                      {t('login.password')}
                    </Label>
                    <div className="relative">
                      <ShieldCheck className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        id="password"
                        type="password"
                        className="h-14 rounded-2xl bg-muted/60 ps-11 focus-visible:bg-card"
                        placeholder={t('login.passwordPlaceholder')}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                  </div>

                  <Button type="submit" size="lg" disabled={submitting} className="mt-1 h-14 rounded-2xl text-[15px]">
                    {submitting ? t('login.signingIn') : t('login.signIn')}
                    {!submitting && <ArrowRight className="rtl:-scale-x-100" />}
                  </Button>
                  <p className="flex items-start gap-2.5 rounded-2xl bg-secondary px-4 py-3 text-xs leading-relaxed text-secondary-foreground">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {t('login.forgotHint')}
                  </p>
                </div>
              </form>
            )}
          </div>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">{t('footer', { year: String(new Date().getFullYear()) })}</p>
      </section>
    </div>
  );
};

export default LoginScreen;
