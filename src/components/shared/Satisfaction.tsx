// Satisfaction from 1 to 5, as stars: to give it (one button per level, a second click clears it),
// or to show it. Used for the participants of a social programme and at the closing of a case.
import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const LEVELS = [1, 2, 3, 4, 5] as const;

export const SatisfactionInput = ({
  value,
  onChange,
  disabled,
  label,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  /** What is rated, for screen readers. */
  label?: string;
}) => {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={label ?? t('satisfaction.label')} className="inline-flex items-center gap-0.5">
      {LEVELS.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={t(`satisfaction.levels.${n}`)}
          title={t(`satisfaction.levels.${n}`)}
          disabled={disabled}
          onClick={() => onChange(value === n ? null : n)}
          className="rounded p-0.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          <Star className={cn('h-4 w-4', value !== null && n <= value ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/50')} />
        </button>
      ))}
    </div>
  );
};

/** An average or a single rating, read only: stars and the figure. */
export const SatisfactionStars = ({ value, className }: { value: number | null; className?: string }) => {
  const { t, i18n } = useTranslation();
  if (value === null || value === undefined) return null;
  const text = t('satisfaction.outOf5', { value: formatNumber(Math.round(value * 10) / 10, i18n.language) });
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs', className)} title={text}>
      <span className="inline-flex" aria-hidden>
        {LEVELS.map((n) => (
          <Star key={n} className={cn('h-3.5 w-3.5', n <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} />
        ))}
      </span>
      <span className="tabular-nums text-muted-foreground">{text}</span>
    </span>
  );
};
