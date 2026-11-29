// The reference lists the forms choose from, edited without a programmer: for now the chronic
// diseases, by group, in French, Arabic and English, with their ICD-10 code. A code is given once
// and never changes; what is not used any more is made inactive, never deleted, so the records that
// use it keep their meaning. Every change is written to the audit log.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ListTree, Pencil, Plus, Search } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Disease, DiseaseGroup, codeFrom, fetchCatalogue, labelOf, saveDisease, saveGroup } from '@/lib/chronic';

type Editing = { kind: 'group'; item: DiseaseGroup; isNew: boolean } | { kind: 'disease'; item: Disease; isNew: boolean };

export const CataloguesPage = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const queryClient = useQueryClient();
  const catalogue = useQuery({ queryKey: ['chronic-catalogue'], queryFn: fetchCatalogue });
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);

  const toggle = useMutation({
    mutationFn: (e: Editing) => (e.kind === 'group' ? saveGroup({ ...e.item, active: !e.item.active }, false) : saveDisease({ ...e.item, active: !e.item.active }, false)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chronic-catalogue'] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : t('common.requestFailed')),
  });

  const words = search.trim().toLowerCase();
  const matches = (d: Disease) =>
    !words || [d.code, d.label_fr, d.label_ar, d.label_en, d.icd10 ?? ''].some((v) => v.toLowerCase().includes(words));
  const groups = useMemo(() => catalogue.data?.groups ?? [], [catalogue.data]);
  const nextSort = (list: { sort: number }[]) => (list.length ? Math.max(...list.map((x) => x.sort)) + 10 : 10);

  return (
    <AppLayout title={t('catalogues.title')}>
      <div className="space-y-4">
        <p className="max-w-3xl text-sm text-muted-foreground">{t('catalogues.intro')}</p>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <ListTree className="h-4 w-4 text-primary" />
              {t('catalogues.chronic')}
              {catalogue.data && (
                <Badge variant="secondary">
                  {t('catalogues.count', { groups: catalogue.data.groups.length, diseases: catalogue.data.diseases.length })}
                </Badge>
              )}
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="w-72 ps-9" placeholder={t('catalogues.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Button
                variant="outline"
                onClick={() =>
                  setEditing({ kind: 'group', isNew: true, item: { code: '', label_fr: '', label_ar: '', label_en: '', sort: nextSort(groups), active: true } })
                }
              >
                <Plus className="me-2 h-4 w-4" />
                {t('catalogues.addGroup')}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {catalogue.isLoading ? (
              <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : catalogue.isError ? (
              <p className="text-sm text-destructive">{catalogue.error instanceof Error ? catalogue.error.message : t('common.requestFailed')}</p>
            ) : (
              groups.map((g) => {
                const diseases = catalogue.data!.diseases.filter((d) => d.group_code === g.code);
                const shown = diseases.filter(matches);
                if (words && shown.length === 0 && ![g.label_fr, g.label_ar, g.label_en, g.code].some((v) => v.toLowerCase().includes(words))) return null;
                return (
                  <section key={g.code} className={`rounded-lg border ${g.active ? '' : 'opacity-60'}`} data-group={g.code}>
                    <div className="flex flex-wrap items-center gap-3 border-b bg-muted/40 px-4 py-2">
                      <h3 className="font-semibold">{labelOf(g, lang)}</h3>
                      <span className="font-mono text-xs text-muted-foreground">{g.code}</span>
                      <div className="ms-auto flex items-center gap-2">
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Switch checked={g.active} onCheckedChange={() => toggle.mutate({ kind: 'group', item: g, isNew: false })} aria-label={t('catalogues.active')} />
                          {g.active ? t('catalogues.active') : t('catalogues.inactive')}
                        </label>
                        <Button size="sm" variant="ghost" onClick={() => setEditing({ kind: 'group', item: g, isNew: false })} aria-label={t('catalogues.editGroup')}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setEditing({
                              kind: 'disease',
                              isNew: true,
                              item: { code: '', group_code: g.code, label_fr: '', label_ar: '', label_en: '', icd10: null, sort: nextSort(diseases), active: true },
                            })
                          }
                        >
                          <Plus className="me-1 h-4 w-4" />
                          {t('catalogues.addDisease')}
                        </Button>
                      </div>
                    </div>
                    {shown.length > 0 && (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('catalogues.fields.label')}</TableHead>
                              <TableHead>{t('catalogues.fields.icd10')}</TableHead>
                              <TableHead>{t('catalogues.fields.code')}</TableHead>
                              <TableHead className="w-40" />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {shown.map((d) => (
                              <TableRow key={d.code} className={d.active ? '' : 'text-muted-foreground'}>
                                <TableCell>
                                  <span className="font-medium">{labelOf(d, lang)}</span>
                                  {!d.active && <Badge variant="secondary" className="ms-2">{t('catalogues.inactive')}</Badge>}
                                </TableCell>
                                <TableCell className="font-mono text-sm">{d.icd10 ?? '—'}</TableCell>
                                <TableCell className="font-mono text-xs text-muted-foreground">{d.code}</TableCell>
                                <TableCell>
                                  <div className="flex items-center justify-end gap-2">
                                    <Switch checked={d.active} onCheckedChange={() => toggle.mutate({ kind: 'disease', item: d, isNew: false })} aria-label={t('catalogues.active')} />
                                    <Button size="sm" variant="ghost" onClick={() => setEditing({ kind: 'disease', item: d, isNew: false })} aria-label={t('catalogues.editDisease')}>
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
      {editing && <ItemDialog editing={editing} groups={groups} onClose={() => setEditing(null)} />}
    </AppLayout>
  );
};

const ItemDialog = ({ editing, groups, onClose }: { editing: Editing; groups: DiseaseGroup[]; onClose: () => void }) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [item, setItem] = useState(editing.item);
  const [codeTouched, setCodeTouched] = useState(false);
  const isDisease = editing.kind === 'disease';
  const group = isDisease ? groups.find((g) => g.code === (item as Disease).group_code) : undefined;

  const setLabelFr = (value: string) =>
    setItem((x) => ({
      ...x,
      label_fr: value,
      code: editing.isNew && !codeTouched ? codeFrom(value) : x.code,
    }));

  const save = useMutation({
    mutationFn: () => (editing.kind === 'group' ? saveGroup(item as DiseaseGroup, editing.isNew) : saveDisease(item as Disease, editing.isNew)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chronic-catalogue'] });
      toast.success(t('catalogues.saved'));
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t('common.requestFailed')),
  });

  const submit = () => {
    if (![item.label_fr, item.label_ar, item.label_en].every((v) => v.trim().length >= 2)) return void toast.error(t('catalogues.errors.labels'));
    if (editing.isNew && !/^[a-z][a-z0-9_]{1,60}$/.test(item.code)) return void toast.error(t('catalogues.errors.codeFormat'));
    const icd = (item as Disease).icd10?.trim().toUpperCase();
    if (isDisease && icd && !/^[A-Z][0-9]{2}(\.[0-9]{1,2})?$/.test(icd)) return void toast.error(t('catalogues.errors.icd10'));
    save.mutate();
  };

  const field = (key: 'label_fr' | 'label_ar' | 'label_en', dir: 'ltr' | 'rtl') => (
    <div className="grid gap-2">
      <Label htmlFor={`cat-${key}`}>{t(`catalogues.fields.${key}`)} *</Label>
      <Input
        id={`cat-${key}`}
        dir={dir}
        maxLength={200}
        value={item[key]}
        onChange={(e) => (key === 'label_fr' ? setLabelFr(e.target.value) : setItem((x) => ({ ...x, [key]: e.target.value })))}
      />
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {editing.kind === 'group'
                ? editing.isNew
                  ? t('catalogues.addGroup')
                  : t('catalogues.editGroup')
                : editing.isNew
                  ? t('catalogues.addDisease')
                  : t('catalogues.editDisease')}
            </DialogTitle>
            {group && <DialogDescription>{labelOf(group, i18n.language)}</DialogDescription>}
          </DialogHeader>
          <div className="mt-4 grid gap-4">
            {field('label_fr', 'ltr')}
            {field('label_ar', 'rtl')}
            {field('label_en', 'ltr')}
            {isDisease && (
              <div className="grid gap-2">
                <Label htmlFor="cat-icd10">{t('catalogues.fields.icd10')}</Label>
                <Input
                  id="cat-icd10"
                  dir="ltr"
                  className="font-mono uppercase"
                  maxLength={6}
                  placeholder="E11"
                  value={(item as Disease).icd10 ?? ''}
                  onChange={(e) => setItem((x) => ({ ...x, icd10: e.target.value || null }))}
                />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="cat-code">{t('catalogues.fields.code')}</Label>
              <Input
                id="cat-code"
                dir="ltr"
                className="font-mono"
                value={item.code}
                readOnly={!editing.isNew}
                onChange={(e) => {
                  setCodeTouched(true);
                  setItem((x) => ({ ...x, code: e.target.value.toLowerCase() }));
                }}
              />
              <p className="text-xs text-muted-foreground">{editing.isNew ? t('catalogues.codeHint') : t('catalogues.codeFixed')}</p>
            </div>
          </div>
          <DialogFooter className="mt-6 gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CataloguesPage;
