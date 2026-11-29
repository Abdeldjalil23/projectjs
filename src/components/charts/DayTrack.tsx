// The working day as a track: each appointment is a pill at its time (done in near-black, the one
// under way in the brand colour, the next ones light, missed ones hatched), a line marks the time
// now. Each pill links to its appointment's day. Time runs from the start of the reading direction.
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { motion } from '@/lib/motion';

export interface TrackItem {
  id: string;
  /** Minutes since midnight. */
  start: number;
  end: number;
  state: 'done' | 'now' | 'next' | 'missed';
  title: string;
  href?: string;
}

interface DayTrackProps {
  items: TrackItem[];
  /** Minutes since midnight shown at each end. */
  from: number;
  to: number;
  now: number | null;
  nowLabel: string;
  delay?: number;
}

const STATE_CLASS: Record<TrackItem['state'], string> = {
  done: 'bg-foreground',
  now: 'bg-gradient-to-r from-[hsl(var(--brand-300))] to-primary shadow-glow ring-[6px] ring-primary/15 rtl:bg-gradient-to-l',
  next: 'bg-[hsl(var(--brand-200))]',
  missed: 'bg-[repeating-linear-gradient(135deg,hsl(var(--muted-foreground)/0.35)_0_4px,transparent_4px_8px)] ring-1 ring-inset ring-muted-foreground/30',
};

export const DayTrack = ({ items, from, to, now, nowLabel, delay = 0 }: DayTrackProps) => {
  const { i18n } = useTranslation();
  const at = (m: number) => `${(Math.min(Math.max(m, from), to) - from) / (to - from) * 100}%`;
  const hours: number[] = [];
  for (let h = Math.ceil(from / 60); h * 60 <= to; h += 2) hours.push(h);
  return (
    <div className="relative mb-2 h-24" dir={i18n.dir()}>
      <div className="absolute inset-x-0 top-9 h-10 rounded-full bg-muted shadow-[inset_0_0_0_1px_hsl(var(--border))]" aria-hidden />
      {items.map((item, i) => {
        const pill = (
          <span
            className={cn('motion absolute top-[2.625rem] h-7 rounded-full', STATE_CLASS[item.state])}
            style={{ ...motion('pop', delay + i * 70), insetInlineStart: at(item.start), width: `max(1.75rem, calc(${at(item.end)} - ${at(item.start)} - 4px))` }}
            title={item.title}
          />
        );
        return item.href ? (
          <Link key={item.id} to={item.href} aria-label={item.title}>
            {pill}
          </Link>
        ) : (
          <span key={item.id} aria-label={item.title}>
            {pill}
          </span>
        );
      })}
      {now !== null && now >= from && now <= to && (
        <>
          <span className="absolute bottom-2 top-1 w-0.5 -translate-x-1/2 rounded bg-gradient-to-b from-primary to-primary/10 rtl:translate-x-1/2" style={{ insetInlineStart: at(now) }} aria-hidden />
          <span
            className="motion absolute top-0 -translate-x-1/2 rounded-full bg-foreground px-2 py-0.5 text-[11px] font-bold tabular-nums text-background rtl:translate-x-1/2"
            style={{ ...motion('pop', delay + 500), insetInlineStart: at(now) }}
          >
            {nowLabel}
          </span>
        </>
      )}
      {hours.map((h) => (
        <span key={h} className="absolute bottom-0 -translate-x-1/2 text-[10.5px] font-semibold text-muted-foreground rtl:translate-x-1/2" style={{ insetInlineStart: at(h * 60) }} aria-hidden>
          {h} h
        </span>
      ))}
    </div>
  );
};

export default DayTrack;
