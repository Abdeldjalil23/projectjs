// A month where the days that have something (visits planned or done) join into pills, week by
// week; a dot marks a day with a missed visit, today is a dark disc with a brand-coloured dot.
// Weeks run from Sunday to Saturday, the working week of the centre first. The pills slide in one
// week after the other (from the right in Arabic).
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { motion } from '@/lib/motion';
import { intlLocale } from '@/lib/format';

export interface MonthDay {
  count: number;
  missed: number;
}

interface MonthPillsProps {
  year: number;
  /** 0 = January. */
  month: number;
  days: Map<number, MonthDay>;
  /** Day of the month of today, when today is in this month. */
  today?: number;
  /** Text of a day for screen readers and the tooltip. */
  describe: (day: number, info: MonthDay | undefined) => string;
  delay?: number;
}

export const MonthPills = ({ year, month, days, today, describe, delay = 0 }: MonthPillsProps) => {
  const { i18n } = useTranslation();
  const rtl = i18n.dir() === 'rtl';
  const locale = intlLocale(i18n.language);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
  // 2026-11-01 is a Sunday: the names of the days from Sunday on.
  const names = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(Date.UTC(2026, 10, 1 + i))));
  const offset = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weeks = Math.ceil((offset + length) / 7);
  const busy = (d: number) => d >= 1 && d <= length && (days.get(d)?.count ?? 0) > 0;

  return (
    <div className="w-full">
      <div className="mb-2 grid grid-cols-7" aria-hidden>
        {names.map((n, i) => (
          <span key={i} className="text-center text-[11px] font-semibold uppercase text-muted-foreground">
            {n}
          </span>
        ))}
      </div>
      {Array.from({ length: weeks }, (_, w) => {
        const day = (col: number) => w * 7 + col - offset + 1;
        // Runs of busy days in this week, drawn as one pill each.
        const runs: [number, number][] = [];
        for (let c = 0; c < 7; c++) {
          if (!busy(day(c))) continue;
          let e = c;
          while (e + 1 < 7 && busy(day(e + 1))) e++;
          runs.push([c, e]);
          c = e;
        }
        return (
          <div key={w} className="relative mb-1.5 grid h-11 grid-cols-7">
            {runs.map(([a, b]) => (
              <span
                key={a}
                aria-hidden
                className="motion absolute inset-y-0.5 rounded-full bg-gradient-to-r from-[hsl(var(--brand-200))] to-[hsl(var(--brand-400))] rtl:bg-gradient-to-l"
                style={{
                  ...motion(rtl ? 'sweep-rtl' : 'sweep', delay + w * 110, 800),
                  insetInlineStart: `calc(${(a / 7) * 100}% + 2px)`,
                  width: `calc(${((b - a + 1) / 7) * 100}% - 4px)`,
                }}
              />
            ))}
            {Array.from({ length: 7 }, (_, c) => {
              const d = day(c);
              if (d < 1 || d > length) return <span key={c} />;
              const info = days.get(d);
              const isToday = d === today;
              return (
                <span key={c} className="relative grid place-items-center" title={describe(d, info)}>
                  {isToday && (
                    <>
                      <span className="motion absolute h-9 w-9 rounded-full bg-foreground shadow-lg" style={motion('pop', delay + 600)} aria-hidden />
                      <span className="motion absolute top-0 h-2 w-2 rounded-full bg-primary ring-2 ring-card" style={motion('pop', delay + 750)} aria-hidden />
                    </>
                  )}
                  {(info?.missed ?? 0) > 0 && !isToday && <span className="absolute top-0.5 h-1.5 w-1.5 rounded-full bg-foreground" aria-hidden />}
                  <span
                    className={cn(
                      'relative text-[13px] tabular-nums',
                      isToday ? 'font-bold text-background' : busy(d) ? 'font-bold text-foreground' : 'text-muted-foreground',
                    )}
                    aria-label={describe(d, info)}
                  >
                    {d}
                  </span>
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

export default MonthPills;
