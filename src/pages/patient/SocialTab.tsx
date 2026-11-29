// The social tab of the patient file, for the social service: the person's case files, and the
// programmes they were registered for (with their attendance and satisfaction).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { SatisfactionStars } from '@/components/shared/Satisfaction';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useProgrammeDates } from '@/hooks/useProgrammeDates';
import type { BeneficiaryDetails } from '@/lib/beneficiaries';
import { fetchPersonCases } from '@/lib/socialCases';
import { fetchPersonParticipations } from '@/lib/socialProgrammes';
import { CaseDialog, NewCaseDialog, PriorityBadge, StatusBadge } from '@/pages/social/CaseDialogs';
import { ProgrammeDialog } from '@/pages/social/ProgrammeDialogs';

const Cases = ({ beneficiary }: { beneficiary: BeneficiaryDetails }) => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const formatDate = useDateFormat();
  const list = useQuery({ queryKey: ['social-cases', 'person', beneficiary.id], queryFn: () => fetchPersonCases(beneficiary.id) });
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base">{t('social.title')}</CardTitle>
        {can('social_cases.write') && beneficiary.active && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="me-2 h-4 w-4" />
            {t('social.new')}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {list.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : list.isError ? (
          <p className="text-sm text-destructive">{list.error instanceof Error ? list.error.message : t('common.requestFailed')}</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('social.emptyPerson')}</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {list.data!.map((c) => (
              <li key={c.id}>
                <button type="button" className="flex w-full flex-wrap items-center gap-3 p-3 text-start hover:bg-muted/40" onClick={() => setOpenId(c.id)}>
                  <span className="font-mono text-xs">{c.number}</span>
                  <span className="font-medium">{t(`social.categories.${c.category}`)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{c.summary}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(c.opened_on)}</span>
                  <StatusBadge status={c.status} />
                  <PriorityBadge priority={c.priority} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {creating && <NewCaseDialog person={beneficiary} onClose={() => setCreating(false)} onOpened={setOpenId} />}
      {openId && <CaseDialog caseId={openId} onClose={() => setOpenId(null)} />}
    </Card>
  );
};

const Programmes = ({ beneficiary }: { beneficiary: BeneficiaryDetails }) => {
  const { t } = useTranslation();
  const dates = useProgrammeDates();
  const list = useQuery({ queryKey: ['social-programmes', 'person', beneficiary.id], queryFn: () => fetchPersonParticipations(beneficiary.id) });
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('programmes.personTitle')}</CardTitle>
      </CardHeader>
      <CardContent>
        {list.isLoading ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : list.isError ? (
          <p className="text-sm text-destructive">{list.error instanceof Error ? list.error.message : t('common.requestFailed')}</p>
        ) : (list.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('programmes.personEmpty')}</p>
        ) : (
          <ul className="divide-y rounded-md border" data-testid="person-programmes">
            {list.data!.map(
              (x) =>
                x.programme && (
                  <li key={x.programme.id}>
                    <button type="button" className="flex w-full flex-wrap items-center gap-3 p-3 text-start hover:bg-muted/40" onClick={() => setOpenId(x.programme!.id)}>
                      <span className="min-w-0 flex-1 font-medium">{x.programme.title}</span>
                      <span className="text-sm text-muted-foreground">{t(`programmes.kinds.${x.programme.kind}`)}</span>
                      <span className="text-xs text-muted-foreground">{dates(x.programme)}</span>
                      {x.programme.cancel_reason ? (
                        <Badge variant="destructive">{t('programmes.states.cancelled')}</Badge>
                      ) : (
                        <Badge variant={x.attendance === 'attended' ? 'default' : x.attendance === 'absent' ? 'secondary' : 'outline'}>
                          {t(`programmes.attendances.${x.attendance}`)}
                        </Badge>
                      )}
                      <SatisfactionStars value={x.satisfaction} />
                    </button>
                  </li>
                ),
            )}
          </ul>
        )}
      </CardContent>
      {openId && <ProgrammeDialog programmeId={openId} onClose={() => setOpenId(null)} />}
    </Card>
  );
};

export const SocialTab = ({ beneficiary }: { beneficiary: BeneficiaryDetails }) => {
  const { can } = useAuth();
  return (
    <div className="space-y-6">
      {can('social_cases.read') && <Cases beneficiary={beneficiary} />}
      {can('social_programmes.read') && <Programmes beneficiary={beneficiary} />}
    </div>
  );
};

export default SocialTab;
