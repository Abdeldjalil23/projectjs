// Decoration: a shape drawn in layers like the contour lines of a map, pale at its edge and deep
// brand colour at its heart, which unfolds layer after layer and then breathes slowly. Drawn from
// a seed, so the same seed always gives the same shape.
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { motion } from '@/lib/motion';
import { type Point, seeded, shade, smoothPath } from './geometry';

interface ContourArtProps {
  seed?: number;
  layers?: number;
  /** Where the heart of the shape lies, in parts of the width and height. */
  focal?: [number, number];
  className?: string;
  delay?: number;
}

const W = 520;
const H = 440;

export const ContourArt = ({ seed = 7, layers = 13, focal = [0.38, 0.4], className, delay = 0 }: ContourArtProps) => {
  const paths = useMemo(() => {
    const random = seeded(seed);
    const waves = [2, 3, 4, 5].map((k) => ({ k, a: (0.05 + random() * 0.1) / (k * 0.55), p: random() * Math.PI * 2 }));
    const cx = W * 0.52;
    const cy = H * 0.53;
    const base = H * 0.46;
    return Array.from({ length: layers }, (_, layer) => {
      const t = layer / (layers - 1);
      const scale = 1 - t * 0.82;
      const ox = cx + (W * focal[0] - cx) * t ** 0.8;
      const oy = cy + (H * focal[1] - cy) * t ** 0.8;
      const points: Point[] = [];
      for (let i = 0; i < 72; i++) {
        const th = (i / 72) * Math.PI * 2;
        let r = 1;
        for (const { k, a, p } of waves) r += a * Math.sin(k * th + p + t * 0.9) * (1 - t * 0.35);
        points.push([ox + Math.cos(th) * base * scale * r * 1.08, oy + Math.sin(th) * base * scale * r]);
      }
      return { d: smoothPath(points), t, ox, oy };
    });
  }, [seed, layers, focal]);

  return (
    <div className={cn('motion-loop pointer-events-none', className)} style={motion('breathe', 0, 10000)} aria-hidden>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible">
        {paths.map(({ d, t, ox, oy }, i) => (
          <path
            key={i}
            d={d}
            className="motion"
            style={{
              ...motion('unfold', delay + i * 70, 1100),
              transformBox: 'view-box',
              transformOrigin: `${ox}px ${oy}px`,
              fill: shade(0.03 + t * 0.97),
              fillOpacity: 0.92,
            }}
          />
        ))}
      </svg>
    </div>
  );
};

export default ContourArt;
