// The work structures followed by the centre: where they are, how many workers each has, how many
// were seen in a periodic visit in the last twelve months, the fitness restrictions in force and the
// work accidents of the year. Counts only. The administration (catalogues.manage) keeps the list:
// places on the map, and the other spellings of each unit found in the files.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AlertTriangle, Building2, Link2, MapPin, Pencil, Phone, Plus, ShieldCheck, Stethoscope, Trash2, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import {
  LATITUDE,
  LONGITUDE,
  STRUCTURE_KINDS,
  Structure,
  StructureFields,
  StructureFigures,
  StructureKind,
  addSpelling,
  coverage,
  coverageColor,
  deleteStructure,
  fetchOverview,
  fetchStructures,
  saveStructure,
} from '@/lib/structures';
import { cn } from '@/lib/utils';
import SitesMap, { Site } from './SitesMap';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const percent = (c: number | null) => (c === null ? '—' : `${Math.round(c * 100)} %`);
const EMPTY_FIGURES = { workforce: 0, agents: 0, contractors: 0, examined: 0, unfit_temporary: 0, unfit_permanent: 0, reservations: 0, accidents: 0 };

const Tile = ({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint?: string }) => (
  <Card>
    <CardContent className="flex items-start gap-3 p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold tabular-nums">{value}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
    </CardContent>
  </Card>
);

const CoverageBar = ({ value }: { value: number | null }) => (
  <div className="flex items-center gap-2">
    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" aria-hidden>
      {value !== null && <div className="h-full rounded-full" style={{ width: `${Math.round(value * 100)}%`, background: coverageColor(value) }} />}
    </div>
    <span className="tabular-nums">{percent(value)}</span>
  </div>
);

const toFields = (s?: Partial<Structure>): StructureFields => ({
  name: s?.name ?? '',
  kind: s?.kind ?? 'site',
  wilaya: s?.wilaya ?? null,
  latitude: s?.latitude ?? null,
  longitude: s?.longitude ?? null,
  address: s?.address ?? null,
  phone: s?.phone ?? null,
  aliases: s?.aliases ?? [],
  active: s?.active ?? true,
});

const StructureDialog = ({ current, initialName, onClose }: { current?: Structure; initialName?: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [f, setF] = useState<StructureFields>(toFields(current ?? { name: initialName ?? '' }));
  const [spellings, setSpellings] = useState((current?.aliases ?? []).join('\n'));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof StructureFields>(key: K, value: StructureFields[K]) => setF((x) => ({ ...x, [key]: value }));
  const done = (message: string) => {
    queryClient.invalidateQueries({ queryKey: ['structures'] });
    toast.success(message);
    onClose();
  };
  const save = useMutation({
    mutationFn: () => saveStructure({ ...f, aliases: spellings.split('\n') }, current?.id),
    onSuccess: () => done(t('structures.saved')),
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const remove = useMutation({
    mutationFn: () => deleteStructure(current!.id),
    onSuccess: () => done(t('structures.deleted')),
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  const coordinate = (value: string) => (value.trim() === '' ? null : Number(value.replace(',', '.')));

  const check = () => {
    if (f.name.trim().length < 2) return t('structures.errors.name');
    if ((f.latitude === null) !== (f.longitude === null)) return t('structures.errors.both');
    if (f.latitude !== null && (Number.isNaN(f.latitude) || f.latitude < LATITUDE.min || f.latitude > LATITUDE.max)) return t('structures.errors.position');
    if (f.longitude !== null && (Number.isNaN(f.longitude) || f.longitude < LONGITUDE.min || f.longitude > LONGITUDE.max)) return t('structures.errors.position');
    return null;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const problem = check();
            if (problem) return void toast.error(problem);
            save.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{current ? t('structures.edit') : t('structures.add')}</DialogTitle>
            <DialogDescription>{t('structures.editHint')}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="structure-name">{t('structures.fields.name')} *</Label>
              <Input id="structure-name" maxLength={150} value={f.name} onChange={(e) => set('name', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="structure-kind">{t('structures.fields.kind')}</Label>
              <Select value={f.kind} onValueChange={(v) => set('kind', v as StructureKind)}>
                <SelectTrigger id="structure-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRUCTURE_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`structures.kinds.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="structure-wilaya">{t('structures.fields.wilaya')}</Label>
              <Input id="structure-wilaya" maxLength={80} value={f.wilaya ?? ''} onChange={(e) => set('wilaya', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="structure-lat">{t('structures.fields.latitude')}</Label>
              <Input
                id="structure-lat"
                inputMode="decimal"
                dir="ltr"
                placeholder="31.85"
                defaultValue={f.latitude ?? ''}
                onChange={(e) => set('latitude', coordinate(e.target.value))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="structure-lon">{t('structures.fields.longitude')}</Label>
              <Input
                id="structure-lon"
                inputMode="decimal"
                dir="ltr"
                placeholder="5.68"
                defaultValue={f.longitude ?? ''}
                onChange={(e) => set('longitude', coordinate(e.target.value))}
              />
            </div>
            <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">{t('structures.fields.positionHint')}</p>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="structure-address">{t('structures.fields.address')}</Label>
              <Input id="structure-address" maxLength={300} value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="structure-phone">{t('structures.fields.phone')}</Label>
              <Input id="structure-phone" type="tel" dir="ltr" maxLength={60} value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
            </div>
            <div className="flex items-end gap-3 pb-2">
              <Switch id="structure-active" checked={f.active} onCheckedChange={(v) => set('active', v)} />
              <Label htmlFor="structure-active">{t('structures.fields.active')}</Label>
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="structure-aliases">{t('structures.fields.aliases')}</Label>
              <Textarea id="structure-aliases" rows={3} value={spellings} onChange={(e) => setSpellings(e.target.value)} placeholder={t('structures.fields.aliasesPlaceholder')} />
              <p className="text-xs text-muted-foreground">{t('structures.fields.aliasesHint')}</p>
            </div>
          </div>
          <DialogFooter className="mt-6 gap-2">
            {current && (
              <Button type="button" variant="ghost" className="me-auto text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="me-2 h-4 w-4" />
                {t('structures.delete')}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('structures.deleteTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{t('structures.deleteText', { name: current?.name ?? '' })}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={() => remove.mutate()}>{t('structures.delete')}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
};

/** A unit written in the files that no structure matches: create its structure, or attach it. */
const UnmatchedRow = ({ unit, workforce, structures, canEdit, onCreate }: { unit: string; workforce: number; structures: Structure[]; canEdit: boolean; onCreate: () => void }) => {
  const { t } = useTranslation();
  const number = useNumberFormat();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState('');
  const attach = useMutation({
    mutationFn: () => addSpelling(structures.find((s) => s.id === target)!, unit),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['structures'] });
      toast.success(t('structures.attached', { unit }));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5" data-testid="unmatched">
      <div className="min-w-[10rem] flex-1">
        <p className="font-medium">« {unit} »</p>
        <p className="text-xs text-muted-foreground">{t('structures.workers', { count: number(workforce) })}</p>
      </div>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="h-8 w-52 text-xs" aria-label={t('structures.attachTo', { unit })}>
              <SelectValue placeholder={t('structures.attachPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {structures.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" disabled={!target || attach.isPending} onClick={() => attach.mutate()}>
            <Link2 className="me-1.5 h-3.5 w-3.5" />
            {t('structures.attach')}
          </Button>
          <Button size="sm" variant="ghost" onClick={onCreate}>
            <Plus className="me-1.5 h-3.5 w-3.5" />
            {t('structures.create')}
          </Button>
        </div>
      )}
    </li>
  );
};

type SortKey = 'name' | 'workforce' | 'coverage' | 'restrictions' | 'accidents';

export const StructuresPage = () => {
  const { t, i18n } = useTranslation();
  const { can } = useAuth();
  const number = useNumberFormat();
  const formatDate = useDateFormat();
  const canEdit = can('catalogues.manage');
  const structures = useQuery({ queryKey: ['structures', 'list'], queryFn: fetchStructures });
  const overview = useQuery({ queryKey: ['structures', 'overview'], queryFn: fetchOverview });
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState<'country' | 'sites'>('sites');
  const [sort, setSort] = useState<SortKey>('workforce');
  const [editing, setEditing] = useState<{ current?: Structure; name?: string } | null>(null);

  const figures = useMemo(() => new Map((overview.data?.structures ?? []).map((f) => [f.id, f])), [overview.data]);
  const rows = useMemo(() => {
    const list = (structures.data ?? []).map((s) => ({ s, f: { ...EMPTY_FIGURES, ...(figures.get(s.id) ?? {}) } as StructureFigures }));
    const restrictions = (f: StructureFigures) => f.unfit_temporary + f.unfit_permanent + f.reservations;
    const by: Record<SortKey, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      name: (a, b) => a.s.name.localeCompare(b.s.name),
      workforce: (a, b) => b.f.workforce - a.f.workforce,
      coverage: (a, b) => (coverage(a.f) ?? 2) - (coverage(b.f) ?? 2),
      restrictions: (a, b) => restrictions(b.f) - restrictions(a.f),
      accidents: (a, b) => b.f.accidents - a.f.accidents,
    };
    return list.sort((a, b) => by[sort](a, b) || a.s.name.localeCompare(b.s.name));
  }, [structures.data, figures, sort]);

  const sites: Site[] = rows
    .filter(({ s }) => s.active && s.latitude !== null && s.longitude !== null)
    .map(({ s, f }) => ({ id: s.id, name: s.name, latitude: s.latitude!, longitude: s.longitude!, workforce: f.workforce, coverage: coverage(f) }));
  // The largest structure is shown until another is chosen.
  const current = rows.find((r) => r.s.id === selected) ?? rows.find((r) => r.s.active);
  const all = overview.data?.all;
  const totalRestrictions = rows.reduce((n, { f }) => n + f.unfit_temporary + f.unfit_permanent, 0);
  const totalAccidents = rows.reduce((n, { f }) => n + f.accidents, 0);
  const loading = structures.isLoading || overview.isLoading;
  const failed = structures.error ?? overview.error;

  const describe = (s: Site) =>
    t('structures.siteLabel', { name: s.name, workforce: number(s.workforce), coverage: percent(s.coverage) });

  return (
    <AppLayout title={t('structures.title')}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t('structures.intro')}
            {overview.data && <span className="ms-1">{t('structures.asOf', { date: formatDate(overview.data.as_of) })}</span>}
          </p>
          {canEdit && (
            <Button onClick={() => setEditing({})}>
              <Plus className="me-2 h-4 w-4" />
              {t('structures.add')}
            </Button>
          )}
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : failed ? (
          <p className="py-10 text-center text-sm text-destructive">{errorText(failed, t('common.requestFailed'))}</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Tile icon={Building2} label={t('structures.tiles.structures')} value={number(rows.filter((r) => r.s.active).length)} hint={t('structures.tiles.onMap', { count: number(sites.length) })} />
              <Tile icon={Users} label={t('structures.tiles.workforce')} value={number(all?.workforce ?? 0)} hint={t('structures.tiles.workforceHint')} />
              <Tile
                icon={Stethoscope}
                label={t('structures.tiles.coverage')}
                value={percent(all && all.workforce > 0 ? all.examined / all.workforce : null)}
                hint={t('structures.tiles.coverageHint')}
              />
              <Tile
                icon={AlertTriangle}
                label={t('structures.tiles.restrictions')}
                value={number(totalRestrictions)}
                hint={t('structures.tiles.accidents', { count: number(totalAccidents) })}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-5">
              <Card className="lg:col-span-3">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
                  <CardTitle className="text-base">{t('structures.map')}</CardTitle>
                  <ToggleGroup type="single" size="sm" variant="outline" value={zoom} onValueChange={(v) => v && setZoom(v as 'country' | 'sites')} aria-label={t('structures.map')}>
                    <ToggleGroupItem value="sites" className="px-2.5 text-xs">
                      {t('structures.zoomSites')}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="country" className="px-2.5 text-xs">
                      {t('structures.zoomCountry')}
                    </ToggleGroupItem>
                  </ToggleGroup>
                </CardHeader>
                <CardContent className="space-y-3">
                  <SitesMap
                    className="h-[360px] sm:h-[440px]"
                    sites={sites}
                    selected={current?.s.id ?? null}
                    onSelect={setSelected}
                    zoom={zoom}
                    lang={i18n.language}
                    label={t('structures.map')}
                    describe={describe}
                  />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>{t('structures.legend.size')}</span>
                    {([0.9, 0.6, 0.2, null] as const).map((c) => (
                      <span key={String(c)} className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-3 w-3 rounded-full" style={{ background: coverageColor(c) }} />
                        {t(`structures.legend.${c === null ? 'none' : c >= 0.8 ? 'good' : c >= 0.5 ? 'medium' : 'low'}`)}
                      </span>
                    ))}
                  </div>
                  {sites.length < rows.filter((r) => r.s.active).length && <p className="text-xs text-muted-foreground">{t('structures.notOnMap')}</p>}
                </CardContent>
              </Card>

              <Card className="lg:col-span-2" data-testid="structure-details">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">{current ? current.s.name : t('structures.details')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {!current ? (
                    <p className="text-sm text-muted-foreground">{t('structures.choose')}</p>
                  ) : (
                    <div className="space-y-4 text-sm">
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline">{t(`structures.kinds.${current.s.kind}`)}</Badge>
                        {current.s.wilaya && <Badge variant="secondary">{current.s.wilaya}</Badge>}
                        {!current.s.active && <Badge variant="destructive">{t('structures.inactive')}</Badge>}
                      </div>
                      {(current.s.address || current.s.phone) && (
                        <ul className="space-y-1 text-muted-foreground">
                          {current.s.address && (
                            <li className="flex items-start gap-2">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              {current.s.address}
                            </li>
                          )}
                          {current.s.phone && (
                            <li className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 shrink-0" />
                              <a href={`tel:${current.s.phone.replace(/[^\d+]/g, '')}`} dir="ltr" className="hover:underline">
                                {current.s.phone}
                              </a>
                            </li>
                          )}
                        </ul>
                      )}
                      <dl className="grid grid-cols-2 gap-3">
                        {(
                          [
                            ['workforce', number(current.f.workforce), t('structures.split', { agents: number(current.f.agents), contractors: number(current.f.contractors) })],
                            ['coverage', percent(coverage(current.f)), t('structures.examinedOf', { count: number(current.f.examined), total: number(current.f.workforce) })],
                            ['overdue', number(Math.max(0, current.f.workforce - current.f.examined)), t('structures.overdueHint')],
                            ['unfit', number(current.f.unfit_temporary + current.f.unfit_permanent), t('structures.unfitSplit', { temporary: number(current.f.unfit_temporary), permanent: number(current.f.unfit_permanent) })],
                            ['reservations', number(current.f.reservations), ''],
                            ['accidents', number(current.f.accidents), t('structures.lastYear')],
                          ] as const
                        ).map(([key, value, hint]) => (
                          <div key={key} className="rounded-md border p-2.5">
                            <dt className="text-xs text-muted-foreground">{t(`structures.columns.${key}`)}</dt>
                            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                            {hint && <dd className="text-[11px] text-muted-foreground">{hint}</dd>}
                          </div>
                        ))}
                      </dl>
                      {current.s.aliases.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {t('structures.alsoWritten')} {current.s.aliases.map((a) => `« ${a} »`).join(', ')}
                        </p>
                      )}
                      {canEdit && (
                        <Button size="sm" variant="outline" onClick={() => setEditing({ current: current.s })}>
                          <Pencil className="me-2 h-3.5 w-3.5" />
                          {t('structures.edit')}
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
                <CardTitle className="text-base">{t('structures.table')}</CardTitle>
                <div className="flex items-center gap-2">
                  <Label htmlFor="structures-sort" className="text-xs text-muted-foreground">
                    {t('structures.sort')}
                  </Label>
                  <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                    <SelectTrigger id="structures-sort" className="h-8 w-48 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['workforce', 'coverage', 'restrictions', 'accidents', 'name'] as const).map((k) => (
                        <SelectItem key={k} value={k}>
                          {t(`structures.sorts.${k}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                {rows.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">{canEdit ? t('structures.emptyAdmin') : t('structures.empty')}</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('structures.columns.structure')}</TableHead>
                          <TableHead className="text-end">{t('structures.columns.workforce')}</TableHead>
                          <TableHead>{t('structures.columns.coverage')}</TableHead>
                          <TableHead className="text-end">{t('structures.columns.overdue')}</TableHead>
                          <TableHead className="text-end">{t('structures.columns.unfit')}</TableHead>
                          <TableHead className="text-end">{t('structures.columns.reservations')}</TableHead>
                          <TableHead className="text-end">{t('structures.columns.accidents')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map(({ s, f }) => (
                          <TableRow
                            key={s.id}
                            data-testid="structure-row"
                            data-state={s.id === current?.s.id ? 'selected' : undefined}
                            className={cn('cursor-pointer', !s.active && 'opacity-60')}
                            onClick={() => setSelected(s.id)}
                          >
                            <TableCell>
                              <p className="font-medium">{s.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {t(`structures.kinds.${s.kind}`)}
                                {s.wilaya ? ` · ${s.wilaya}` : ''}
                                {s.latitude === null ? ` · ${t('structures.noPosition')}` : ''}
                              </p>
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {number(f.workforce)}
                              <p className="text-[11px] text-muted-foreground">{t('structures.split', { agents: number(f.agents), contractors: number(f.contractors) })}</p>
                            </TableCell>
                            <TableCell>
                              <CoverageBar value={coverage(f)} />
                            </TableCell>
                            <TableCell className="text-end tabular-nums">{number(Math.max(0, f.workforce - f.examined))}</TableCell>
                            <TableCell className="text-end tabular-nums">{number(f.unfit_temporary + f.unfit_permanent)}</TableCell>
                            <TableCell className="text-end tabular-nums">{number(f.reservations)}</TableCell>
                            <TableCell className="text-end tabular-nums">{number(f.accidents)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {t('structures.privacy')}
                </p>
              </CardContent>
            </Card>

            {(overview.data!.unmatched.length > 0 || overview.data!.without_unit > 0) && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{t('structures.unmatchedTitle')}</CardTitle>
                  <p className="text-sm text-muted-foreground">{canEdit ? t('structures.unmatchedHintAdmin') : t('structures.unmatchedHint')}</p>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y">
                    {overview.data!.unmatched.map((u) => (
                      <UnmatchedRow
                        key={u.unit}
                        unit={u.unit}
                        workforce={u.workforce}
                        structures={structures.data ?? []}
                        canEdit={canEdit}
                        onCreate={() => setEditing({ name: u.unit })}
                      />
                    ))}
                  </ul>
                  {overview.data!.without_unit > 0 && (
                    <p className="mt-2 text-xs text-muted-foreground">{t('structures.withoutUnit', { count: number(overview.data!.without_unit) })}</p>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
      {editing && <StructureDialog current={editing.current} initialName={editing.name} onClose={() => setEditing(null)} />}
    </AppLayout>
  );
};

export default StructuresPage;
