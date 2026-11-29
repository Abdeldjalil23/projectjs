// What the library page and the list under a case share: the icon of each kind of entry, and
// opening or saving a document through a link that expires after a minute.
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Building2, FileText, Link2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Resource, ResourceKind, fileLink } from '@/lib/socialResources';

export const KIND_ICON: Record<ResourceKind, LucideIcon> = { document: FileText, link: Link2, contact: Building2 };

/** The host of an address, for a short display: "www.cnas.dz". */
export const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Opens a document in a new tab (opened at once, or the browser would block it), or saves it. */
export const useFileActions = () => {
  const { t } = useTranslation();
  return {
    view: async (r: Resource) => {
      const tab = window.open('', '_blank');
      try {
        const url = await fileLink(r, false);
        if (tab) {
          tab.opener = null;
          tab.location.href = url;
        } else {
          window.location.assign(url);
        }
      } catch (e) {
        tab?.close();
        toast.error(errorText(e, t('common.requestFailed')));
      }
    },
    download: async (r: Resource) => {
      try {
        // The link asks the browser to save the file: the page stays where it is.
        window.location.assign(await fileLink(r, true));
      } catch (e) {
        toast.error(errorText(e, t('common.requestFailed')));
      }
    },
  };
};
