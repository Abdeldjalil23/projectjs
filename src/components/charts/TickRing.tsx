// A ring of graduations lit up to a value, from pale to deep brand colour, with a dot at its head;
// whatever is given as children sits in the middle. The graduations light up one after another.
import type { ReactNode } from 'react';
import { motion } from '@/lib/motion';
import { polar, shade } from './geometry';

interface TickRingProps {
  value: number;
  max: number;
  size?: number;
  ticks?: number;
  /** Inner radius of the long graduations, in parts of the outer one. */
  inner?: number;
  delay?: number;
  label: string;
  children?: ReactNode;
}

export const TickRing = ({ value, max, size = 180, ticks = 90, inner = 0.8, delay = 0, label, children }: TickRingProps) => {
  const c = size / 2;
  const outer = c - 3;
  const lit = max > 0 ? Math.round((ticks * Math.min(value, max)) / max) : 0;
  const head = lit > 0 ? polar(c, c, outer, ((lit - 1) * 360) / ticks) : null;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible" aria-hidden>
        {Array.from({ length: ticks }, (_, i) => {
          const long = i % 6 === 0;
          const from = outer - (c - c * inner) * (long ? 1 : 0.72);
          const [x1, y1] = polar(c, c, from, (i * 360) / ticks);
          const [x2, y2] = polar(c, c, outer, (i * 360) / ticks);
          const on = i < lit;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={on && i > lit - 4 ? 3.4 : 2.4}
              strokeLinecap="round"
              className="motion"
              style={{
                ...motion('tick', delay + i * 8, 420),
                stroke: on ? shade(0.25 + (0.75 * i) / Math.max(1, lit - 1)) : 'hsl(var(--border))',
              }}
            />
          );
        })}
        {head && (
          <circle
            cx={head[0]}
            cy={head[1]}
            r={4.5}
            strokeWidth={2.5}
            className="motion fill-card"
            style={{ ...motion('pop', delay + lit * 8 + 120), stroke: 'hsl(var(--primary))' }}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
};

export default TickRing;
