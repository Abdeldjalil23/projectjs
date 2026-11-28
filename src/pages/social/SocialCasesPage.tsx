// The social worker's case files: cases still followed (urgent first), closed ones, or all, by
// category and person; a new case; and each case with its follow-up notes.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Plus, Search, ShieldAlert } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useDebounced } from '@/hooks/useDebounced';
import { personLabel } from '@/lib/beneficiaries';
import { CASE_CATEGORIES, CASE_LIMIT, CaseCategory, CaseFilter, fetchCases } from '@/lib/socialCases';
import { CaseDialog, NewCaseDialog, PriorityBadge, StatusBadge } from './CaseDialogs';

const FILTERS: CaseFilter[] = ['active', 'closed', 'all'];

export const SocialCasesPage = () => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const formatDate = useDateFormat();
  const [params, setParams] = useSearchParams();
  const filter = (FILTERS as string[]).includes(params.get('state') ?? '') ? (params.get('state') as CaseFilter) : 'active';
  const [category, setCategory] = useState<CaseCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const words = useDebounced(search.trim());
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['social-cases', filter, category, words],
    queryFn: () => fetchCases({ filter, category, search: words }),
  });

  return (
    <AppLayout title={t('social.title')}>
      <div className="space-y-4">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldAlert className="h-4 w-4 shrink-0 text-primary" />
          {t('social.confidential')}
        </p>
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-end gap-4">
              <Tabs value={filter} onValueChange={(v) => setParams({ state: v }, { replace: true })}>
                <TabsList>
                  {FILTERS.map((f) => (
                    <TabsTrigger key={f} value={f}>
                      {t(`social.filters.${f}`)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div className="grid gap-2">
                <Label htmlFor="case-filter-category">{t('social.category')}</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as CaseCategory | 'all')}>
                  <SelectTrigger id="case-filter-category" className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('social.allCategories')}</SelectItem>
                    {CASE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`social.categories.${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="ps-9" placeholder={t('social.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {can('social_cases.write') && (
                <Button onClick={() => setCreating(true)}>
                  <Plus className="me-2 h-4 w-4" />
                  {t('social.new')}
                </Button>
              )}
            </div>

            {list.isLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : list.isError ? (
              <p className="py-6 text-center text-sm text-destructive">{list.error instanceof Error ? list.error.message : t('common.requestFailed')}</p>
            ) : (list.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('social.empty')}</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('social.number')}</TableHead>
                        <TableHead>{t('social.person')}</TableHead>
                        <TableHead>{t('social.category')}</TableHead>
                        <TableHead>{t('social.summary')}</TableHead>
                        <TableHead>{t('social.opened')}</TableHead>
                        <TableHead>{t('social.status')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {list.data!.map((c) => (
                        <TableRow key={c.id} className="cursor-pointer" onClick={() => setOpenId(c.id)}>
                          <TableCell className="whitespace-nowrap font-mono text-xs">{c.number}</TableCell>
                          <TableCell className="font-medium">{c.beneficiary ? personLabel(c.beneficiary) : '—'}</TableCell>
                          <TableCell>{t(`social.categories.${c.category}`)}</TableCell>
                          <TableCell className="max-w-[280px] truncate" title={c.summary}>
                            {c.summary}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{formatDate(c.opened_on)}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              <StatusBadge status={c.status} />
                              <PriorityBadge priority={c.priority} />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {list.data!.length >= CASE_LIMIT && (
                  <p className="text-xs text-muted-foreground">{t('social.limited', { count: CASE_LIMIT })}</p>
                )}
                <div className="text-xs text-muted-foreground">
                  <Badge variant="outline" className="me-2">{list.data!.length}</Badge>
                  {t(`social.filters.${filter}`)}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
      {creating && <NewCaseDialog onClose={() => setCreating(false)} onOpened={setOpenId} />}
      {openId && <CaseDialog caseId={openId} onClose={() => setOpenId(null)} />}
    </AppLayout>
  );
};

export default SocialCasesPage;
