// The SONACARE identity: the orange block of Sonatrach's visual language crossed by a white slot
// that beats like a pulse, and the name SONA + CARE. One place for the mark: the sidebar, the
// sign-in screens, the workers' app and the verification page all draw it from here. The same
// drawing is in public/favicon.svg and the app icons (public/icons, public/logo.png).
import { cn } from '@/lib/utils';

/** The orange of the mark: fixed, whatever colour theme the user picked. */
export const BRAND_ORANGE = '#FF8500';
export const BRAND_NAME = 'SONACARE';

/**
 * The mark. The slot takes the colour of what is behind the mark (`slot`), as if cut through it.
 * Without `label` it is decoration, hidden from screen readers.
 */
export const BrandMark = ({ className, slot = '#FFFFFF', label }: { className?: string; slot?: string; label?: string }) => (
  <svg
    viewBox="0 0 120 120"
    className={cn('shrink-0', className)}
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
  >
    <rect width="120" height="120" rx="14" fill={BRAND_ORANGE} />
    <polyline
      points="-6,62 36,62 46,38 59,88 69,62 96,62"
      fill="none"
      style={{ stroke: slot }}
      strokeWidth="11"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** The name, SONA in bold and CARE in orange, always written left to right. */
export const BrandName = ({ className }: { className?: string }) => (
  <span dir="ltr" className={cn('uppercase tracking-wider', className)}>
    <span className="font-extrabold">SONA</span>
    <span className="font-normal" style={{ color: BRAND_ORANGE }}>
      CARE
    </span>
  </span>
);
