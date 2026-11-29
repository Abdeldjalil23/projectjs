// The patient file: everything about one beneficiary, in tabs. Each tab is shown only to roles
// with the matching permission (medical content stays with the care team).
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, HardHat, MapPin } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { BeneficiaryDetails, Category, PersonRef, ageOn, fetchBeneficiary } from '@/lib/beneficiaries';
import BeneficiaryInfo from '@/pages/beneficiaries/BeneficiaryInfo';
import BeneficiaryDialog from '@/pages/beneficiaries/BeneficiaryDialog';
import BeneficiaryNumber from '@/pages/beneficiaries/BeneficiaryNumber';
import { useActiveConditions } from './ChronicSection';
import { conditionLabel } from '@/lib/chronic';
import { motion } from '@/lib/motion';
import { WORKER_CATEGORIES } from '@/lib/workerAccess';
import WorkerAccessCard from './WorkerAccessCard';
import { PATIENT_TABS } from './tabs';

type DialogState =
  | { mode: 'create'; preset: { category: Category; holder: PersonRef; company?: string | null } }
  | { mode: 'edit'; beneficiary: BeneficiaryDetails }
  | null;

/** The chronic diseases still followed, as a reminder at the top of the file (medical roles only). */
const ChronicReminder = ({ beneficiaryId }: { beneficiaryId: string }) => {
  const { t, i18n } = useTranslation();
  const { can } = useAuth();
  const { conditions, catalogue } = useActiveConditions(beneficiaryId, can('medical_records.read'));
  if (conditions.length === 0) return null;
  return (
    <div className="flex w-full flex-wrap items-center gap-1.5" data-testid="chronic-reminder">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('chronic.reminder')}</span>
      {conditions.map((c) => (
        <Badge key={c.id} variant="outline" className="gap-1 border-primary/40 bg-primary/5 font-normal">
          {c.work_restriction && <HardHat className="h-3 w-3 text-amber-600" aria-label={t('chronic.fields.restriction')} />}
          {conditionLabel(c, catalogue, i18n.language)}
        </Badge>
      ))}
    </div>
  );
};

export const PatientFilePage = () => {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { can } = useAuth();
  const [dialog, setDialog] = useState<DialogState>(null);

  const details = useQuery({ queryKey: ['beneficiary', id], queryFn: () => fetchBeneficiary(id), enabled: Boolean(id) });
  const b = details.data;


  const tabs = PATIENT_TABS.filter((tab) => tab.visible(can));
  const current = tabs.some((tab) => tab.value === params.get('tab')) ? params.get('tab')! : 'info';
  const age = b ? ageOn(b.birth_date) : null;

  return (
    <AppLayout title={b ? `${b.last_name} ${b.first_name}` : t('patient.title')}>
      <div className="space-y-4">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/beneficiaries">
            <ArrowLeft className="me-2 h-4 w-4 rtl:rotate-180" />
            {t('patient.back')}
          </Link>
        </Button>

        {details.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : details.isError || !b ? (
          <p className="py-8 text-center text-sm text-destructive">
            {details.error instanceof Error ? details.error.message : t('patient.notFound')}
          </p>
        ) : (
          <>
            {/* The person at the top of the file: initials in a disc of the brand colour, the name
                large, then what identifies them, and the chronic diseases still followed. */}
            <Card className="motion relative overflow-hidden bg-gradient-to-r from-card from-55% to-[hsl(var(--brand-50))] rtl:bg-gradient-to-l" style={motion('fade-up', 40)}>
              <div
                className="motion-loop pointer-events-none absolute -top-40 end-16 h-80 w-80 rounded-full bg-[radial-gradient(circle,hsl(var(--brand-200)/0.8),transparent_70%)] blur-3xl"
                style={motion('breathe', 0, 9000)}
                aria-hidden
              />
              <CardContent className="relative flex flex-wrap items-center gap-x-5 gap-y-3 p-5 sm:p-7">
                <span
                  className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[hsl(var(--brand-300))] to-[hsl(var(--brand-700))] text-lg font-bold text-white shadow-glow sm:h-16 sm:w-16 sm:text-xl"
                  aria-hidden
                >
                  {(b.last_name[0] ?? '') + (b.first_name[0] ?? '')}
                </span>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <h2 className="text-xl font-bold tracking-tight sm:text-2xl" data-testid="patient-name">
                      {b.last_name} {b.first_name}
                    </h2>
                    <span className="rounded-full bg-muted px-2.5 py-1 font-mono text-xs">
                      <BeneficiaryNumber beneficiary={b} />
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <Badge variant="outline" className="rounded-full bg-card/70">{t(`beneficiaries.categories.${b.category}`)}</Badge>
                    {(b.sex || age !== null) && (
                      <span className="rounded-full bg-muted px-2.5 py-1 text-foreground/80">
                        {[b.sex ? t(`beneficiaries.sexes.${b.sex}`) : null, age !== null ? t('beneficiaries.years', { age }) : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                    {(b.company || b.unit) && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-foreground/80">
                        <MapPin className="h-3 w-3" aria-hidden />
                        {[b.company, b.unit].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    {!b.active && <Badge variant="secondary">{t('common.inactive')}</Badge>}
                  </div>
                </div>
                <ChronicReminder beneficiaryId={b.id} />
              </CardContent>
            </Card>

            <Tabs value={current} onValueChange={(value) => setParams({ tab: value }, { replace: true })}>
              <TabsList className="h-auto flex-wrap">
                {tabs.map((tab) => (
                  <TabsTrigger key={tab.value} value={tab.value}>
                    {t(`patient.tabs.${tab.value}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value="info" className="mt-4 space-y-4">
                <Card>
                  <CardContent className="p-6">
                    <BeneficiaryInfo
                      beneficiary={b}
                      onOpen={(other) => navigate(`/beneficiaries/${other}`)}
                      onEdit={(beneficiary) => setDialog({ mode: 'edit', beneficiary })}
                      onAddDependent={(preset) => setDialog({ mode: 'create', preset })}
                    />
                  </CardContent>
                </Card>
                {/* Access to the workers' app, for workers and retirees (dependents use theirs). */}
                {can('worker_access.manage') && b.active && WORKER_CATEGORIES.includes(b.category) && <WorkerAccessCard beneficiaryId={b.id} />}
              </TabsContent>
              {tabs
                .filter((tab) => tab.value !== 'info')
                .map((tab) => (
                  <TabsContent key={tab.value} value={tab.value} className="mt-4">
                    {tab.render(b)}
                  </TabsContent>
                ))}
            </Tabs>
          </>
        )}
      </div>

      {dialog?.mode === 'create' && (
        <BeneficiaryDialog preset={dialog.preset} onClose={() => setDialog(null)} onSaved={(newId) => navigate(`/beneficiaries/${newId}`)} />
      )}
      {dialog?.mode === 'edit' && <BeneficiaryDialog beneficiary={dialog.beneficiary} onClose={() => setDialog(null)} />}
    </AppLayout>
  );
};

export default PatientFilePage;
