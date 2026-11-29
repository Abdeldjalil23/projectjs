// The programmes of the social service (collective actions): those to come and under way, finished
// ones, cancelled ones, by kind; organising a new one; and each programme with its participants.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CalendarDays, MapPin, Plus, Search, ShieldAlert, Users } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { SatisfactionStars } from '@/components/shared/Satisfaction';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useDebounced } from '@/hooks/useDebounced';
import { cn } from '@/lib/utils';
import { PROGRAMME_KINDS, PROGRAMME_LIMIT, Programme, ProgrammeFilter, ProgrammeKind, fetchProgrammes } from '@/lib/socialProgrammes';
import { useProgrammeDates } from '@/hooks/useProgrammeDates';
import { NewProgrammeDialog, ProgrammeDialog, StateBadge } from './ProgrammeDialogs';

const FILTERS: ProgrammeFilter[] = ['current', 'finished', 'cancelled', 'all'];

const ProgrammeCard = ({ p, onOpen }: { p: Programme; onOpen: () => void }) => {
  const { t } = useTranslation();
  const dates = useProgrammeDates();
  const filled = p.capacity ? Math.min(100, Math.round((p.registered / p.capacity) * 100)) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'flex h-full flex-col gap-3 rounded-lg border bg-card p-4 text-start transition-colors hover:border-primary/60 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        p.state === 'cancelled' && 'opacity-70',
      )}
    >
      <div className="flex w-full flex-wrap items-center gap-2">
        <Badge variant="outline">{t(`programmes.kinds.${p.kind}`)}</Badge>
        <StateBadge state={p.state} />
      </div>
      <p className={cn('font-semibold leading-snug', p.state === 'cancelled' && 'line-through')}>{p.title}</p>
      <div className="space-y-1 text-sm text-muted-foreground">
        <p className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" />
          {dates(p)}
        </p>
        {p.location && (
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{p.location}</span>
          </p>
        )}
        {p.audience && <p className="line-clamp-1">{p.audience}</p>}
      </div>
      <div className="mt-auto w-full space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            {p.capacity !== null ? t('programmes.places', { count: p.registered, capacity: p.capacity }) : t('programmes.registeredCount', { count: p.registered })}
          </span>
          {p.state === 'finished' && p.registered > 0 && <span className="text-muted-foreground">{t('programmes.attendedCount', { count: p.attended, absent: p.absent })}</span>}
        </div>
        {filled !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className={cn('h-full rounded-full', filled >= 100 ? 'bg-destructive' : 'bg-primary')} style={{ width: `${filled}%` }} />
          </div>
        )}
        <SatisfactionStars value={p.satisfaction} />
      </div>
    </button>
  );
};

export const ProgrammesPage = () => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const filter = (FILTERS as string[]).includes(params.get('state') ?? '') ? (params.get('state') as ProgrammeFilter) : 'current';
  const [kind, setKind] = useState<ProgrammeKind | 'all'>('all');
  const [search, setSearch] = useState('');
  const words = useDebounced(search.trim());
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['social-programmes', filter, kind, words],
    queryFn: () => fetchProgrammes({ filter, kind, search: words }),
  });

  return (
    <AppLayout title={t('programmes.title')}>
      <div className="space-y-4">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldAlert className="h-4 w-4 shrink-0 text-primary" />
          {t('programmes.confidential')}
        </p>
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-end gap-4">
              <Tabs value={filter} onValueChange={(v) => setParams({ state: v }, { replace: true })}>
                <TabsList className="h-auto flex-wrap">
                  {FILTERS.map((f) => (
                    <TabsTrigger key={f} value={f}>
                      {t(`programmes.filters.${f}`)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div className="grid gap-2">
                <Label htmlFor="programme-filter-kind">{t('programmes.fields.kind')}</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as ProgrammeKind | 'all')}>
                  <SelectTrigger id="programme-filter-kind" className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('programmes.allKinds')}</SelectItem>
                    {PROGRAMME_KINDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {t(`programmes.kinds.${k}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="ps-9" placeholder={t('programmes.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {can('social_programmes.write') && (
                <Button onClick={() => setCreating(true)}>
                  <Plus className="me-2 h-4 w-4" />
                  {t('programmes.new')}
                </Button>
              )}
            </div>

            {list.isLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : list.isError ? (
              <p className="py-6 text-center text-sm text-destructive">{list.error instanceof Error ? list.error.message : t('common.requestFailed')}</p>
            ) : (list.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t(`programmes.empty.${filter}`)}</p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="programme-list">
                  {list.data!.map((p) => (
                    <ProgrammeCard key={p.id} p={p} onOpen={() => setOpenId(p.id)} />
                  ))}
                </div>
                {list.data!.length >= PROGRAMME_LIMIT && <p className="text-xs text-muted-foreground">{t('programmes.limited', { count: PROGRAMME_LIMIT })}</p>}
              </>
            )}
          </CardContent>
        </Card>
      </div>
      {creating && <NewProgrammeDialog onClose={() => setCreating(false)} onCreated={setOpenId} />}
      {openId && <ProgrammeDialog programmeId={openId} onClose={() => setOpenId(null)} />}
    </AppLayout>
  );
};

export default ProgrammesPage;
