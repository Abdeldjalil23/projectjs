// Bars with round ends, one per day (or measure): the highlighted one in the brand colour, the
// highest in near-black, the others light; an optional dashed line marks a reference value. The
// bars rise one after another.
import { cn } from '@/lib/utils';
import { motion } from '@/lib/motion';

interface PillBarsProps {
  values: number[];
  labels: string[];
  /** Full text of each bar for screen readers and the tooltip. */
  titles?: string[];
  max?: number;
  height?: number;
  highlight?: number;
  reference?: { value: number; label: string };
  format?: (n: number) => string;
  delay?: number;
}

export const PillBars = ({ values, labels, titles, max, height = 200, highlight = values.length - 1, reference, format = String, delay = 0 }: PillBarsProps) => {
  const top = Math.max(max ?? 0, ...values, reference?.value ?? 0, 1);
  const peak = values.some((v) => v > 0) ? values.indexOf(Math.max(...values)) : -1;
  // The line at the height a bar of the reference value would reach (bars stand on a 22px label).
  const ref = reference ? height - 22 - 22 - ((height - 44) * reference.value) / top : null;
  return (
    <div className="relative" style={{ height: height + 30 }}>
      {/* Bars start 22px down, under the legend of the reference line. */}
      {ref !== null && (
        <>
          <div className="absolute inset-x-0 border-t-[1.5px] border-dashed border-muted-foreground/30" style={{ top: ref + 22 }} aria-hidden />
          <span className="absolute end-0 top-0 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="w-4 border-t-[1.5px] border-dashed border-muted-foreground/50" aria-hidden />
            {reference!.label}
          </span>
        </>
      )}
      <ul className="absolute inset-x-0 top-[22px] flex items-end justify-between gap-2 sm:gap-4" style={{ height: height - 22 }}>
        {values.map((v, i) => (
          <li key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={titles?.[i]}>
            <span
              className={cn('motion mb-1.5 text-[11px] font-semibold tabular-nums', i === highlight || i === peak ? 'text-foreground' : 'text-muted-foreground')}
              style={motion('fade', delay + 400 + i * 70)}
            >
              {format(v)}
            </span>
            <span
              className={cn(
                'motion block w-full max-w-[3.25rem] origin-bottom rounded-full',
                i === highlight ? 'bg-gradient-to-b from-[hsl(var(--brand-300))] to-primary shadow-glow' : i === peak ? 'bg-foreground' : 'bg-muted-foreground/15',
              )}
              style={{ ...motion('rise', delay + i * 70), height: Math.max(14, ((height - 44) * v) / top) }}
              aria-hidden
            />
            <span className="sr-only">{titles?.[i]}</span>
          </li>
        ))}
      </ul>
      <div className="absolute inset-x-0 bottom-0 flex justify-between gap-2 sm:gap-4" aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className={cn('flex-1 text-center text-[11px] font-semibold uppercase tracking-wider', i === highlight ? 'text-primary' : 'text-muted-foreground')}>
            {l}
          </span>
        ))}
      </div>
    </div>
  );
};

export default PillBars;
