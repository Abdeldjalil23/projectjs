import { useDateFormat } from '@/hooks/useDateFormat';
import type { Programme } from '@/lib/socialProgrammes';

/**
 * The dates of a programme: "12 déc. 2026", or "12 déc. 2026 – 14 déc. 2026". A dash, not an arrow:
 * in Arabic the dates are read from right to left and an arrow would point the wrong way.
 */
export const useProgrammeDates = () => {
  const formatDate = useDateFormat();
  return (p: Pick<Programme, 'starts_on' | 'ends_on'>) =>
    p.ends_on && p.ends_on !== p.starts_on ? `${formatDate(p.starts_on)} – ${formatDate(p.ends_on)}` : formatDate(p.starts_on);
};
