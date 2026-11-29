// Style for an element with the .motion (or .motion-loop) class of src/index.css: which animation,
// after how long and for how long. Parts of a chart get growing delays so that they arrive in turn.
import type { CSSProperties } from 'react';

export type MotionName = 'fade-up' | 'fade' | 'rise' | 'tick' | 'pop' | 'sweep' | 'sweep-rtl' | 'unfold' | 'bloom' | 'draw' | 'breathe' | 'halo';

export const motion = (name: MotionName, delay = 0, duration?: number, extra?: Record<string, string>): CSSProperties =>
  ({
    '--motion': `motion-${name}`,
    '--motion-delay': `${Math.round(delay)}ms`,
    ...(duration ? { '--motion-duration': `${Math.round(duration)}ms` } : {}),
    ...extra,
  }) as CSSProperties;
