// The day as a clock: for each series (a service), a petal-shaped curve whose distance from the
// centre is the activity at each hour, all overlapping; the last series can be drawn as a dashed
// outline. Rings mark a third, two thirds and all of the highest value. The petals open one after
// another, turning from the centre.
import type { ReactNode } from 'react';
import { motion } from '@/lib/motion';
import { PETAL_FILLS, polar, smoothPath } from './geometry';

export interface PetalSeries {
  key: string;
  label: string;
  /** 24 values, one per hour from midnight. */
  values: number[];
}

interface HourPetalsProps {
  series: PetalSeries[];
  size?: number;
  label: string;
  center?: ReactNode;
  format?: (n: number) => string;
  delay?: number;
}

export const HourPetals = ({ series, size = 340, label, center, format = (n) => String(Math.round(n)), delay = 0 }: HourPetalsProps) => {
  const c = size / 2;
  const r0 = size * 0.17;
  const rMax = size / 2 - 30;
  const top = Math.max(1, ...series.flatMap((s) => s.values));
  // A floor keeps the curves round where nothing happens (the night), around the hole.
  const radius = (v: number) => r0 + 6 + ((rMax - r0 - 6) * v) / top;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        {[1 / 3, 2 / 3, 1].map((g) => (
          <g key={g}>
            <circle cx={c} cy={c} r={radius(top * g)} fill="none" strokeWidth={1} style={{ stroke: 'hsl(var(--border))' }} />
            <text x={c} y={c - radius(top * g) + 11} textAnchor="middle" fontSize={9.5} style={{ fill: 'hsl(var(--muted-foreground))' }}>
              {format(top * g)}
            </text>
          </g>
        ))}
        {series.map((s, i) => {
          const d = smoothPath(s.values.map((v, h) => polar(c, c, radius(v), h * 15)), true, 1.1);
          const outline = i >= PETAL_FILLS.length;
          return (
            <path
              key={s.key}
              d={d}
              className="motion"
              strokeWidth={outline ? 1.6 : 1}
              strokeDasharray={outline ? '4 4' : undefined}
              style={{
                ...motion('bloom', delay + i * 180, 1300),
                transformBox: 'view-box',
                transformOrigin: `${c}px ${c}px`,
                fill: outline ? 'none' : PETAL_FILLS[i],
                fillOpacity: outline ? undefined : 0.5,
                stroke: outline ? 'hsl(var(--foreground))' : PETAL_FILLS[i],
                strokeOpacity: outline ? 1 : 0.6,
                mixBlendMode: outline ? undefined : 'multiply',
              }}
            />
          );
        })}
        <circle cx={c} cy={c} r={r0} style={{ fill: 'hsl(var(--card))' }} />
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => {
          const [x, y] = polar(c, c, size / 2 - 10, h * 15);
          return (
            <text key={h} x={x} y={y + 4} textAnchor="middle" fontSize={10.5} fontWeight={600} style={{ fill: 'hsl(var(--muted-foreground))' }} direction="ltr">
              {String(h).padStart(2, '0')} h
            </text>
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{center}</div>
    </div>
  );
};

export default HourPetals;
