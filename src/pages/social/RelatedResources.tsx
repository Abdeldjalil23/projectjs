// What the library holds on the subject of a case, shown under the case: guides, links and
// partners for its reason, with a link to the whole library on that subject.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ResourceTopic, fetchResources } from '@/lib/socialResources';
import { KIND_ICON, useFileActions } from './resourceFiles';

export const RelatedResources = ({ topic }: { topic: ResourceTopic }) => {
  const { t } = useTranslation();
  const files = useFileActions();
  const list = useQuery({ queryKey: ['social-resources', 'all', topic, ''], queryFn: () => fetchResources({ kind: 'all', topic, search: '' }) });
  const items = list.data ?? [];
  if (list.isLoading || list.isError || items.length === 0) return null;
  return (
    <section className="mt-6 rounded-md border bg-muted/20 p-4" data-testid="related-resources">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t('resources.related')}</h3>
        <Link to={`/social/resources?topic=${topic}`} className="text-xs text-primary hover:underline">
          {t('resources.relatedAll', { count: items.length })}
        </Link>
      </div>
      <ul className="space-y-1.5 text-sm">
        {items.slice(0, 5).map((r) => {
          const Icon = KIND_ICON[r.kind];
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
              {r.kind === 'document' ? (
                <button type="button" className="text-start font-medium hover:underline" onClick={() => files.view(r)}>
                  {r.title}
                </button>
              ) : r.kind === 'link' && r.url ? (
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">
                  {r.title}
                </a>
              ) : (
                <span className="font-medium">{r.title}</span>
              )}
              {r.kind === 'contact' && r.phone && (
                <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className="text-muted-foreground hover:underline" dir="ltr">
                  {r.phone}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default RelatedResources;
