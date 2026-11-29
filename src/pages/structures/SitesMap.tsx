// The map of the structures: the outline of Algeria, a few towns to find one's way, and a point for
// each structure placed on the map, its size following the workforce and its colour the periodic
// visits of the last twelve months. Drawn by the page itself (no map service, nothing fetched): it
// works on a closed network. "Sites" zooms on the area of the structures.
//
// Outline: Natural Earth (public domain), 1:50m, through the world-atlas package (ISC licence),
// simplified to ~110 points and projected once (equirectangular, true at the middle latitude).
import { useEffect, useMemo, useRef, useState } from 'react';
import { coverageColor } from '@/lib/structures';
import { cn } from '@/lib/utils';

const FRAME = { west: -8.6851, east: 11.9683, south: 18.9873, north: 37.0921, width: 1000, height: 993.2 };
const OUTLINE = 'M835.8,8.5L837.0,14.2L829.4,18.2L817.8,31.4L824.8,39.7L819.8,70.8L826.9,103.6L822.9,110.1L819.8,129.3L813.8,138.7L800.1,147.1L795.7,155.7L784.4,165.2L783.7,178.8L794.8,209.8L813.3,221.4L823.9,249.5L858.5,275.4L881.5,376.5L871.4,382.7L887.2,409.0L895.2,434.2L900.6,510.5L892.5,535.5L899.6,562.0L899.1,573.9L897.9,578.2L880.1,590.2L876.8,600.4L904.7,645.1L906.0,660.5L917.0,685.8L923.8,691.6L937.9,688.0L977.7,700.9L1000.0,744.6L782.8,889.8L703.2,966.2L587.1,992.7L578.2,991.7L570.9,984.2L578.2,969.9L575.6,949.2L572.1,945.8L537.0,934.1L528.0,924.0L505.5,919.5L498.5,907.2L476.9,892.8L476.0,877.2L201.8,674.1L0.0,538.0L0.3,460.9L20.4,445.0L74.8,409.9L99.2,412.7L104.8,407.7L106.9,398.9L129.9,398.3L156.7,391.4L169.8,380.0L179.9,363.5L211.3,350.7L227.5,338.9L243.0,336.2L245.1,330.6L235.0,323.3L237.1,314.4L234.3,300.2L238.1,296.4L254.0,295.5L274.4,288.5L281.9,275.2L301.9,272.2L361.2,273.4L360.5,260.8L369.0,253.6L350.4,236.3L339.2,207.0L341.5,193.4L337.5,181.6L337.8,160.0L333.8,149.4L336.6,144.0L331.0,136.3L333.6,128.4L317.2,116.4L313.1,109.0L327.9,109.6L339.6,104.8L367.8,83.0L399.9,67.5L418.2,69.0L435.6,51.0L481.4,31.4L546.1,27.0L564.4,16.9L590.9,16.3L603.5,10.8L650.9,10.8L676.8,24.4L714.1,12.5L734.5,0.4L738.9,4.9L756.0,9.4L771.0,6.8L769.4,0.0L780.4,1.8L803.6,13.0L835.8,8.5Z';

/** A position on the map (SVG units), from degrees. */
const project = (latitude: number, longitude: number) => ({
  x: ((longitude - FRAME.west) / (FRAME.east - FRAME.west)) * FRAME.width,
  y: ((FRAME.north - latitude) / (FRAME.north - FRAME.south)) * FRAME.height,
});

type Lang = 'fr' | 'ar' | 'en';
/** Towns to find one's way; the first ones also on the map of the whole country. */
const TOWNS: { name: Record<Lang, string>; lat: number; lon: number; country?: boolean }[] = [
  { name: { fr: 'Alger', ar: 'الجزائر', en: 'Algiers' }, lat: 36.754, lon: 3.059, country: true },
  { name: { fr: 'Oran', ar: 'وهران', en: 'Oran' }, lat: 35.697, lon: -0.631, country: true },
  { name: { fr: 'Constantine', ar: 'قسنطينة', en: 'Constantine' }, lat: 36.365, lon: 6.615, country: true },
  { name: { fr: "Hassi R'Mel", ar: 'حاسي الرمل', en: "Hassi R'Mel" }, lat: 32.93, lon: 3.269, country: true },
  { name: { fr: 'Ouargla', ar: 'ورقلة', en: 'Ouargla' }, lat: 31.949, lon: 5.325, country: true },
  { name: { fr: 'Hassi Messaoud', ar: 'حاسي مسعود', en: 'Hassi Messaoud' }, lat: 31.68, lon: 6.071, country: true },
  { name: { fr: 'Béchar', ar: 'بشار', en: 'Béchar' }, lat: 31.617, lon: -2.217, country: true },
  { name: { fr: 'Adrar', ar: 'أدرار', en: 'Adrar' }, lat: 27.874, lon: -0.294, country: true },
  { name: { fr: 'In Amenas', ar: 'عين أمناس', en: 'In Amenas' }, lat: 28.05, lon: 9.55, country: true },
  { name: { fr: 'Illizi', ar: 'إليزي', en: 'Illizi' }, lat: 26.483, lon: 8.467, country: true },
  { name: { fr: 'Tamanrasset', ar: 'تمنراست', en: 'Tamanrasset' }, lat: 22.785, lon: 5.523, country: true },
  { name: { fr: 'Annaba', ar: 'عنابة', en: 'Annaba' }, lat: 36.9, lon: 7.767 },
  { name: { fr: 'Béjaïa', ar: 'بجاية', en: 'Béjaïa' }, lat: 36.751, lon: 5.057 },
  { name: { fr: 'Skikda', ar: 'سكيكدة', en: 'Skikda' }, lat: 36.876, lon: 6.909 },
  { name: { fr: 'Arzew', ar: 'أرزيو', en: 'Arzew' }, lat: 35.854, lon: -0.321 },
  { name: { fr: 'Laghouat', ar: 'الأغواط', en: 'Laghouat' }, lat: 33.8, lon: 2.865 },
  { name: { fr: 'Ghardaïa', ar: 'غرداية', en: 'Ghardaïa' }, lat: 32.491, lon: 3.674 },
  { name: { fr: 'Touggourt', ar: 'تقرت', en: 'Touggourt' }, lat: 33.1, lon: 6.067 },
  { name: { fr: 'El Oued', ar: 'الوادي', en: 'El Oued' }, lat: 33.368, lon: 6.867 },
  { name: { fr: 'Biskra', ar: 'بسكرة', en: 'Biskra' }, lat: 34.85, lon: 5.733 },
  { name: { fr: 'In Salah', ar: 'عين صالح', en: 'In Salah' }, lat: 27.195, lon: 2.483 },
  { name: { fr: 'Djanet', ar: 'جانت', en: 'Djanet' }, lat: 24.554, lon: 9.485 },
  { name: { fr: 'Tindouf', ar: 'تندوف', en: 'Tindouf' }, lat: 27.671, lon: -8.147 },
];

export interface Site {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  workforce: number;
  /** Share seen in a periodic visit in the last twelve months, 0 to 1; null without workforce. */
  coverage: number | null;
}

const COUNTRY = { x: -20, y: -20, w: FRAME.width + 40, h: FRAME.height + 40 };

/**
 * The area of the sites with a margin, shaped like the map on screen (width / height), so that the
 * sites spread over it; the whole country when there is no site.
 */
const sitesBox = (sites: Site[], aspect: number) => {
  if (sites.length === 0) return COUNTRY;
  const points = sites.map((s) => project(s.latitude, s.longitude));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // At least about 75 km across, and room around the outer sites for their names.
  let w = Math.max(36, (maxX - minX) * 1.4 + 34);
  let h = Math.max(36, (maxY - minY) * 1.4 + 22);
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
};

type Box = { x1: number; y1: number; x2: number; y2: number };
const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

let measure: CanvasRenderingContext2D | null | undefined;
/** Width of a name on screen, in pixels (bold 12 px), measured once by the browser. */
const textWidth = (text: string, size = 12, weight = 600) => {
  if (measure === undefined) {
    try {
      measure = document.createElement('canvas').getContext('2d');
    } catch {
      measure = null;
    }
  }
  if (!measure) return text.length * size * 0.6;
  measure.font = `${weight} ${size}px Montserrat, Tajawal, sans-serif`;
  return measure.measureText(text).width;
};

/** The size of an element on screen, followed as it changes. */
const useSize = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 600, height: 400 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
};

export const SitesMap = ({
  sites,
  selected,
  onSelect,
  zoom,
  lang,
  label,
  describe,
  className,
}: {
  sites: Site[];
  selected: string | null;
  onSelect: (id: string) => void;
  /** The whole country, or the area of the sites. */
  zoom: 'country' | 'sites';
  lang: string;
  label: string;
  /** What a point says to screen readers and on hover. */
  describe: (site: Site) => string;
  className?: string;
}) => {
  const screen = useSize();
  const box = useMemo(() => (zoom === 'sites' ? sitesBox(sites, screen.width / screen.height) : COUNTRY), [zoom, sites, screen.width, screen.height]);
  // Sizes are given in pixels of the screen, whatever the zoom: k is one pixel in map units.
  const k = 1 / Math.min(screen.width / box.w, screen.height / box.h);
  const language: Lang = lang.startsWith('ar') ? 'ar' : lang.startsWith('en') ? 'en' : 'fr';
  const inside = (x: number, y: number) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
  // Big points first, so that small ones stay clickable on top.
  const points = [...sites]
    .sort((a, b) => b.workforce - a.workforce)
    .map((s) => ({ ...s, ...project(s.latitude, s.longitude), r: Math.min(22, 6 + 1.3 * Math.sqrt(s.workforce)) * k }));

  // Names: the chosen structure first, then the largest. Each takes its side (on the left in the right
  // part of the map), else the other side, above or below; when all would cover another name or
  // point, it is left out — the point keeps it on hover and for screen readers.
  const labels = new Map<string, { x: number; y: number; anchor: 'start' | 'middle' | 'end' }>();
  const taken: Box[] = points.map((p) => ({ x1: p.x - p.r, y1: p.y - p.r, x2: p.x + p.r, y2: p.y + p.r }));
  for (const p of [...points].sort((a, b) => Number(b.id === selected) - Number(a.id === selected))) {
    const width = textWidth(p.name) * k;
    const top = p.y - 9 * k, bottom = p.y + 6 * k;
    const baseline = p.y + 4 * k;
    const right = { x1: p.x + p.r + 4 * k, x2: p.x + p.r + 4 * k + width, y1: top, y2: bottom, at: { x: p.x + p.r + 4 * k, y: baseline, anchor: 'start' as const } };
    const left = { x1: p.x - p.r - 4 * k - width, x2: p.x - p.r - 4 * k, y1: top, y2: bottom, at: { x: p.x - p.r - 4 * k, y: baseline, anchor: 'end' as const } };
    const above = { x1: p.x - width / 2, x2: p.x + width / 2, y1: p.y - p.r - 15 * k, y2: p.y - p.r - 2 * k, at: { x: p.x, y: p.y - p.r - 4 * k, anchor: 'middle' as const } };
    const below = { x1: p.x - width / 2, x2: p.x + width / 2, y1: p.y + p.r + 2 * k, y2: p.y + p.r + 15 * k, at: { x: p.x, y: p.y + p.r + 12 * k, anchor: 'middle' as const } };
    const sides = p.x > box.x + box.w * 0.6 ? [left, right, above, below] : [right, left, above, below];
    const own = taken.findIndex((t) => t.x1 === p.x - p.r && t.y1 === p.y - p.r);
    const free = (b: Box) =>
      b.x1 >= box.x && b.x2 <= box.x + box.w && b.y1 >= box.y && b.y2 <= box.y + box.h && taken.every((t, i) => i === own || !overlaps(t, b));
    const side = sides.find(free) ?? (p.id === selected ? sides[0] : undefined);
    if (!side) continue;
    taken.push(side);
    labels.set(p.id, side.at);
  }
  // Towns only where they hide no structure nor name.
  const towns = TOWNS.filter((t) => zoom === 'sites' || t.country)
    .map((t) => ({ ...t, ...project(t.lat, t.lon) }))
    .filter((t) => {
      if (!inside(t.x, t.y)) return false;
      const area = { x1: t.x - 3 * k, y1: t.y - 8 * k, x2: t.x + 5 * k + textWidth(t.name[language], 11, 400) * k, y2: t.y + 5 * k };
      return taken.every((b) => !overlaps(b, area));
    });

  return (
    // The map keeps north up and west on the left in every language.
    <div ref={screen.ref} dir="ltr" className={cn('overflow-hidden rounded-md border bg-sky-50/60 dark:bg-sky-950/20', className)}>
      <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="h-full w-full" role="group" aria-label={label} data-testid="sites-map">
        <path d={OUTLINE} fill="hsl(var(--card))" stroke="hsl(var(--muted-foreground) / 0.55)" strokeWidth={1.2 * k} strokeLinejoin="round" />
        {towns.map((t) => (
          <g key={t.name.fr} className="pointer-events-none">
            <circle cx={t.x} cy={t.y} r={2.5 * k} fill="hsl(var(--muted-foreground) / 0.6)" />
            <text x={t.x + 5 * k} y={t.y + 4 * k} fontSize={11 * k} fill="hsl(var(--muted-foreground))">
              {t.name[language]}
            </text>
          </g>
        ))}
        {points.map((s) => {
          const r = s.r;
          const active = s.id === selected;
          const label = labels.get(s.id);
          return (
            <g
              key={s.id}
              role="button"
              tabIndex={0}
              aria-label={describe(s)}
              aria-pressed={active}
              data-testid="site"
              className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-primary"
              onClick={() => onSelect(s.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(s.id);
                }
              }}
            >
              <title>{describe(s)}</title>
              <circle cx={s.x} cy={s.y} r={r} fill={coverageColor(s.coverage)} fillOpacity={0.8} stroke={active ? '#ff8500' : 'white'} strokeWidth={(active ? 3 : 1.5) * k} />
              {label && (
                <text
                  x={label.x}
                  y={label.y}
                  textAnchor={label.anchor}
                  fontSize={12 * k}
                  fontWeight={600}
                  fill="hsl(var(--foreground))"
                  stroke="hsl(var(--card))"
                  strokeWidth={3 * k}
                  paintOrder="stroke"
                >
                  {s.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export default SitesMap;
