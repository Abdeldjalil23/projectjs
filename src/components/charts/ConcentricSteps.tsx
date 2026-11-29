// Rings inside one another, each a little more towards one corner and a deeper shade of the brand
// colour, numbered from the outside in: the pictures of a list ranked from the largest (01). They
// open one after another. Decoration for a list read beside them: hidden from screen readers.
import { useTranslation } from 'react-i18next';
import { motion } from '@/lib/motion';
import { shade } from './geometry';

export const ConcentricSteps = ({ count, size = 360, delay = 0 }: { count: number; size?: number; delay?: number }) => {
  const { i18n } = useTranslation();
  const rtl = i18n.dir() === 'rtl';
  const c = size / 2;
  const focal: [number, number] = [rtl ? 0.66 : 0.34, 0.62];
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[22rem] overflow-visible" aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const t = count > 1 ? i / (count - 1) : 0;
        const r = (size / 2 - 6) * (1 - t * 0.78);
        const cx = c + (size * focal[0] - c) * t;
        const cy = c + (size * focal[1] - c) * t;
        return (
          <g key={i}>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              className="motion"
              style={{ ...motion('unfold', delay + i * 110, 1100), transformBox: 'view-box', transformOrigin: `${cx}px ${cy}px`, fill: shade(0.05 + t * 0.9) }}
            />
            <text
              x={cx}
              y={cy - r + 22}
              textAnchor="middle"
              fontSize={12}
              fontWeight={700}
              className="motion"
              style={{ ...motion('fade', delay + 500 + i * 110), fill: t > 0.5 ? '#fff' : 'hsl(var(--brand-800))' }}
            >
              {String(i + 1).padStart(2, '0')}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export default ConcentricSteps;
