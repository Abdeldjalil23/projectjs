// The resources library of the social service: guides and forms (files kept private), useful links,
// and the partner bodies people are referred to, by subject. The subjects are the reasons of the
// case files, so a case shows what may help it (RelatedResources).
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Download, ExternalLink, Eye, Globe, Mail, MapPin, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react';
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
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useAuth } from '@/context/AuthContext';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useDebounced } from '@/hooks/useDebounced';
import { KIND_ICON, hostOf, useFileActions } from './resourceFiles';
import {
  FILE_ACCEPT,
  RESOURCE_KINDS,
  RESOURCE_LIMIT,
  RESOURCE_TOPICS,
  Resource,
  ResourceFields,
  ResourceKind,
  ResourceTopic,
  deleteResource,
  fetchResources,
  fileProblem,
  fileSizeLabel,
  saveResource,
} from '@/lib/socialResources';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** An address typed without its scheme gets https. */
const withScheme = (url: string) => {
  const value = url.trim();
  return value && !/^https?:\/\//i.test(value) ? `https://${value}` : value;
};
const VALID_URL = /^https?:\/\/[^\s/?#]+[^\s]*$/i;
const VALID_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const ResourceCard = ({ r, onEdit, onDelete }: { r: Resource; onEdit?: () => void; onDelete?: () => void }) => {
  const { t, i18n } = useTranslation();
  const formatDate = useDateFormat();
  const files = useFileActions();
  const Icon = KIND_ICON[r.kind];
  return (
    <article className="flex h-full flex-col gap-3 rounded-lg border bg-card p-4" data-testid="resource-card">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{r.title}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge variant="outline">{t(`resources.kinds.${r.kind}`)}</Badge>
            <Badge variant="secondary">{t(`social.categories.${r.topic}`)}</Badge>
          </div>
        </div>
      </div>
      {r.description && <p className="line-clamp-3 whitespace-pre-line text-sm text-muted-foreground">{r.description}</p>}

      {r.kind === 'document' && (
        <div className="space-y-2">
          <p className="truncate text-xs text-muted-foreground" title={r.file_name ?? ''}>
            {r.file_name} · {fileSizeLabel(r.file_size, i18n.language)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => files.view(r)}>
              <Eye className="me-1.5 h-4 w-4" />
              {t('resources.view')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => files.download(r)}>
              <Download className="me-1.5 h-4 w-4" />
              {t('resources.download')}
            </Button>
          </div>
        </div>
      )}
      {r.kind === 'link' && r.url && (
        <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
          <ExternalLink className="h-4 w-4 shrink-0" />
          <span className="truncate">{hostOf(r.url)}</span>
        </a>
      )}
      {r.kind === 'contact' && (
        <ul className="space-y-1 text-sm">
          {r.phone && (
            <li className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className="hover:underline" dir="ltr">
                {r.phone}
              </a>
            </li>
          )}
          {r.email && (
            <li className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <a href={`mailto:${r.email}`} className="truncate hover:underline" dir="ltr">
                {r.email}
              </a>
            </li>
          )}
          {r.address && (
            <li className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="whitespace-pre-line">{r.address}</span>
            </li>
          )}
          {r.url && (
            <li className="flex items-center gap-2">
              <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="truncate text-primary hover:underline">
                {hostOf(r.url)}
              </a>
            </li>
          )}
        </ul>
      )}

      <div className="mt-auto flex items-center gap-2 border-t pt-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {formatDate(r.updated_at)}
          {r.author_name ? ` · ${r.author_name}` : ''}
        </span>
        {onEdit && (
          <Button variant="ghost" size="icon" className="h-7 w-7" title={t('resources.edit')} aria-label={t('resources.edit')} onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        {onDelete && (
          <Button variant="ghost" size="icon" className="h-7 w-7 hover:text-destructive" title={t('resources.delete')} aria-label={t('resources.delete')} onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </article>
  );
};

const ResourceDialog = ({ current, onClose }: { current?: Resource; onClose: () => void }) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [f, setF] = useState<ResourceFields>(
    current ?? { kind: 'document', title: '', topic: 'other', description: null, url: null, phone: null, email: null, address: null },
  );
  const [file, setFile] = useState<File | null>(null);
  const set = <K extends keyof ResourceFields>(key: K, value: ResourceFields[K]) => setF((x) => ({ ...x, [key]: value }));

  const save = useMutation({
    mutationFn: () => saveResource({ ...f, url: f.url ? withScheme(f.url) : null }, file, current),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['social-resources'] });
      toast.success(current ? t('resources.saved') : t('resources.added'));
      onClose();
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });

  const check = () => {
    if (f.title.trim().length < 2) return t('resources.errors.title');
    if (f.kind === 'document' && !current && !file) return t('resources.errors.file');
    if (file) {
      const problem = fileProblem(file);
      if (problem) return problem;
    }
    const url = f.url ? withScheme(f.url) : '';
    if (f.kind === 'link' && !url) return t('resources.errors.url');
    if (url && !VALID_URL.test(url)) return t('resources.errors.url');
    if (f.kind === 'contact') {
      if (![f.phone, f.email, f.address, f.url].some((v) => v?.trim())) return t('resources.errors.contact');
      if (f.email?.trim() && !VALID_EMAIL.test(f.email.trim())) return t('resources.errors.email');
    }
    return null;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {/* The browser's own checks would refuse an address typed without https://, which is added here. */}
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
            <DialogTitle>{current ? t('resources.edit') : t('resources.add')}</DialogTitle>
            <DialogDescription>{t('resources.addHint')}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 grid gap-4">
            {!current && (
              <div className="grid gap-2">
                <Label>{t('resources.kind')}</Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={f.kind}
                  onValueChange={(v) => v && set('kind', v as ResourceKind)}
                  className="justify-start"
                  aria-label={t('resources.kind')}
                >
                  {RESOURCE_KINDS.map((k) => {
                    const Icon = KIND_ICON[k];
                    return (
                      <ToggleGroupItem key={k} value={k} className="gap-1.5 text-xs">
                        <Icon className="h-3.5 w-3.5" />
                        {t(`resources.kinds.${k}`)}
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="resource-title">{f.kind === 'contact' ? t('resources.fields.partner') : t('resources.fields.title')} *</Label>
              <Input id="resource-title" maxLength={200} value={f.title} onChange={(e) => set('title', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="resource-topic">{t('resources.fields.topic')}</Label>
              <Select value={f.topic} onValueChange={(v) => set('topic', v as ResourceTopic)}>
                <SelectTrigger id="resource-topic">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESOURCE_TOPICS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(`social.categories.${c}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {f.kind === 'document' && (
              <div className="grid gap-2">
                <Label htmlFor="resource-file">
                  {current ? t('resources.fields.replaceFile') : t('resources.fields.file')}
                  {!current && ' *'}
                </Label>
                {current?.file_name && (
                  <p className="truncate text-xs text-muted-foreground">
                    {t('resources.fields.currentFile', { name: current.file_name, size: fileSizeLabel(current.file_size, i18n.language) })}
                  </p>
                )}
                <Input id="resource-file" type="file" accept={FILE_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                <p className="text-xs text-muted-foreground">{t('resources.fields.fileHint')}</p>
              </div>
            )}
            {f.kind === 'contact' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="resource-phone">{t('resources.fields.phone')}</Label>
                  <Input id="resource-phone" type="tel" dir="ltr" maxLength={60} value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="resource-email">{t('resources.fields.email')}</Label>
                  <Input id="resource-email" type="email" dir="ltr" maxLength={200} value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} />
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label htmlFor="resource-address">{t('resources.fields.address')}</Label>
                  <Textarea id="resource-address" rows={2} maxLength={300} value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} />
                </div>
              </div>
            )}
            {f.kind !== 'document' && (
              <div className="grid gap-2">
                <Label htmlFor="resource-url">
                  {f.kind === 'link' ? `${t('resources.fields.url')} *` : t('resources.fields.website')}
                </Label>
                <Input id="resource-url" type="url" dir="ltr" maxLength={1000} placeholder="https://" value={f.url ?? ''} onChange={(e) => set('url', e.target.value)} />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="resource-description">{f.kind === 'contact' ? t('resources.fields.services') : t('resources.fields.description')}</Label>
              <Textarea id="resource-description" rows={3} maxLength={2000} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} />
            </div>
          </div>
          <DialogFooter className="mt-6 gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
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

const KIND_FILTERS = ['all', ...RESOURCE_KINDS] as const;

export const ResourcesPage = () => {
  const { t } = useTranslation();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const writes = can('social_resources.write');
  const [params, setParams] = useSearchParams();
  const kind = (KIND_FILTERS as readonly string[]).includes(params.get('kind') ?? '') ? (params.get('kind') as ResourceKind | 'all') : 'all';
  const topic = (RESOURCE_TOPICS as readonly string[]).includes(params.get('topic') ?? '') ? (params.get('topic') as ResourceTopic) : 'all';
  const [search, setSearch] = useState('');
  const words = useDebounced(search.trim());
  const [editing, setEditing] = useState<Resource | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Resource | null>(null);
  const setFilter = (key: 'kind' | 'topic', value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const list = useQuery({ queryKey: ['social-resources', kind, topic, words], queryFn: () => fetchResources({ kind, topic, search: words }) });
  const remove = useMutation({
    mutationFn: deleteResource,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['social-resources'] });
      setDeleting(null);
      toast.success(t('resources.deleted'));
    },
    onError: (e) => toast.error(errorText(e, t('common.requestFailed'))),
  });

  return (
    <AppLayout title={t('resources.title')}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('resources.intro')}</p>
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-end gap-4">
              <Tabs value={kind} onValueChange={(v) => setFilter('kind', v)}>
                <TabsList className="h-auto flex-wrap">
                  {KIND_FILTERS.map((k) => (
                    <TabsTrigger key={k} value={k}>
                      {t(`resources.filters.${k}`)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <div className="grid gap-2">
                <Label htmlFor="resource-filter-topic">{t('resources.fields.topic')}</Label>
                <Select value={topic} onValueChange={(v) => setFilter('topic', v)}>
                  <SelectTrigger id="resource-filter-topic" className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('resources.allTopics')}</SelectItem>
                    {RESOURCE_TOPICS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`social.categories.${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="ps-9" placeholder={t('resources.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {writes && (
                <Button onClick={() => setEditing('new')}>
                  <Plus className="me-2 h-4 w-4" />
                  {t('resources.add')}
                </Button>
              )}
            </div>

            {list.isLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
            ) : list.isError ? (
              <p className="py-6 text-center text-sm text-destructive">{errorText(list.error, t('common.requestFailed'))}</p>
            ) : (list.data ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t('resources.empty')}</p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {list.data!.map((r) => (
                    <ResourceCard key={r.id} r={r} onEdit={writes ? () => setEditing(r) : undefined} onDelete={writes ? () => setDeleting(r) : undefined} />
                  ))}
                </div>
                {list.data!.length >= RESOURCE_LIMIT && <p className="text-xs text-muted-foreground">{t('resources.limited', { count: RESOURCE_LIMIT })}</p>}
              </>
            )}
          </CardContent>
        </Card>
      </div>
      {editing && <ResourceDialog current={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('resources.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('resources.deleteText', { title: deleting?.title ?? '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting)}>
              {t('resources.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default ResourcesPage;
