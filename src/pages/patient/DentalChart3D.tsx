// The dental chart in three dimensions: each tooth drawn from its anatomy (toothGeometry), on the arch
// of its jaw, with the gums and the palate; FDI numbering, the dentist facing the patient. The state of
// a tooth shows where it is on it (a filling in the grooves or at the edge, a treated canal in its
// roots, a dressing for care under way) and as a dot by its number; an extracted tooth is a faint
// trace in its place.
//
// Views: the face, or the chewing surfaces of the upper or lower teeth, each fitted to the canvas; the
// roots can be shown through the gums. A click on a tooth or on its number opens its history, a double
// click (or "zoom") brings it close, and the wheel zooms where the pointer is. The view can be enlarged
// to the whole screen, with the history beside it. This file and three.js are loaded only when the 3D
// view is opened: nothing may import it other than through React.lazy.
import { Component, type ElementRef, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Bone, Crosshair, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import type { ToothState } from '@/lib/consultations';
import { cn } from '@/lib/utils';
import { type PlacedTooth, STATE_COLORS, colourise, gumGeometry, palateGeometry, toothGeometry, toothSpec, toothTilt } from './toothGeometry';

export type View3D = 'front' | 'upper' | 'lower';

// The numbers are page elements laid over the drawing. Their anchor is set to the left edge, or in
// Arabic (right to left) they would hang one label width off their tooth.
const LABEL_STYLE = { left: 0, top: 0, pointerEvents: 'none' } as const;

const GAP = 0.012;
/** Half the opening between the jaws at the chewing surfaces. */
const BITE = 0.02;
/** The arch is drawn around z = 0: its back is behind, the incisors in front. */
const SHIFT_Z = -1.3;
// The level of the edges and cusps along the arch, by place (1 = central incisor): the lower front
// teeth and the last molars a little higher than the premolars (the curve of the bite)…
const SPEE = [0.09, 0.08, 0.07, 0.02, 0, 0, 0.02, 0.05];
// …and the upper front teeth coming down over the lower ones.
const OVERBITE = [0.17, 0.16, 0.15, 0.04];
const MILK_OVERBITE = [0.07, 0.06, 0.05];
const UP = new THREE.Vector3(0, 1, 0);

/** The angle reached after a given length along a quarter ellipse (front of the mouth at angle 0). */
const archPlacer = (rx: number, rz: number) => {
  const steps = 1200;
  const lengths: number[] = [0];
  for (let i = 1; i <= steps; i++) {
    const mid = ((i - 0.5) / steps) * (Math.PI / 2);
    lengths.push(lengths[i - 1] + Math.hypot(rx * Math.cos(mid), rz * Math.sin(mid)) * (Math.PI / 2 / steps));
  }
  return (distance: number) => {
    const i = lengths.findIndex((l) => l >= distance);
    return ((i < 0 ? steps : i) / steps) * (Math.PI / 2);
  };
};

/**
 * One jaw: `teeth` from the patient's right to left (18 … 11, 21 … 28). Each side goes back from the
 * midline along the arch, tooth after tooth at its real width; the neck of each tooth is placed so
 * that the crowns meet along the curve of the bite, the upper front teeth over and in front of the
 * lower ones, the upper back teeth a little outside the lower ones.
 */
const placeJaw = (teeth: number[], lower: boolean, radius = 1): PlacedTooth[] => {
  const rx = (lower ? 2.72 : 2.95) * radius;
  const rz = (lower ? 3.34 : 3.45) * radius;
  const toAngle = archPlacer(rx, rz);
  const half = teeth.length / 2;
  const side = (list: number[], sign: 1 | -1) => {
    let distance = GAP / 2;
    return list.map((n) => {
      const spec = toothSpec(n);
      const angle = toAngle(distance + spec.w / 2) * sign;
      distance += spec.w + GAP;
      const level = (spec.milk ? 0 : SPEE[spec.pos - 1]) - (lower ? 0 : ((spec.milk ? MILK_OVERBITE : OVERBITE)[spec.pos - 1] ?? 0));
      // The neck: the height of the crown below (lower jaw) or above (upper jaw) its edge.
      const y = lower ? level - BITE - spec.h : level + BITE + spec.h;
      return { n, spec, angle, x: rx * Math.sin(angle), y, z: rz * Math.cos(angle) + SHIFT_Z };
    });
  };
  // Seen from the front, the patient's right is on the viewer's left (negative x).
  return [...side(teeth.slice(0, half).reverse(), -1), ...side(teeth.slice(half), 1)];
};

const smoothstep = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Hits on a hidden part of a mesh (the roots, unless they are shown) do not count. */
function raycastVisible(this: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
  const before = hits.length;
  THREE.Mesh.prototype.raycast.call(this, raycaster, hits);
  const materials = this.material;
  if (!Array.isArray(materials)) return;
  for (let i = hits.length - 1; i >= before; i--) {
    const face = hits[i].face;
    if (face && !materials[face.materialIndex]?.visible) hits.splice(i, 1);
  }
}

// Scratch vectors for the numbers, reused at each frame.
const anchor = new THREE.Vector3();
const toCamera = new THREE.Vector3();
const facing = new THREE.Vector3();

const ToothMesh = ({
  tooth,
  state,
  count,
  selected,
  view,
  roots,
  compact,
  onSelect,
  onFocus,
}: {
  tooth: PlacedTooth;
  state: ToothState | undefined;
  count: number;
  selected: boolean;
  view: View3D;
  roots: boolean;
  /** A narrow canvas (phone): smaller numbers. */
  compact: boolean;
  onSelect: (n: number) => void;
  onFocus: (n: number) => void;
}) => {
  const [hovered, setHovered] = useState(false);
  // The cursor is the page's: give it back when the 3D view closes under the pointer.
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  const { spec } = tooth;
  const geometry = useMemo(() => {
    const g = toothGeometry(spec);
    return { body: colourise(g.body, spec, state, 'body'), roots: g.roots.map((r) => colourise(r, spec, state, 'root')) };
  }, [spec, state]);
  useEffect(
    () => () => {
      geometry.body.dispose();
      geometry.roots.forEach((r) => r.dispose());
    },
    [geometry],
  );
  const extracted = state === 'extracted';
  const upper = !spec.lower;
  // Turned along the arch; mirrored on the patient's right so that each tooth keeps its front
  // (towards the middle) forwards, upside down in the upper jaw, and leaning as in the mouth.
  const mirror = tooth.angle < 0 ? -1 : 1;
  const tilt = toothTilt(spec);
  const showRoots = roots && !extracted;
  // A see-through material is made anew (key): three.js keeps the shader of an opaque one.
  const look = {
    vertexColors: true,
    roughness: 0.3,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.8,
    transparent: extracted,
    opacity: extracted ? 0.16 : 1,
    depthWrite: !extracted,
    emissive: selected ? '#ff8500' : hovered ? '#ffffff' : '#000000',
    emissiveIntensity: selected ? 0.35 : hovered ? 0.06 : 0,
  };
  const events = {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect(tooth.n);
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onFocus(tooth.n);
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setHovered(true);
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      setHovered(false);
      document.body.style.cursor = '';
    },
  };
  // The number: on the gums in front of the tooth, or beside its chewing surface seen from below or
  // above.
  const occlusalView = view !== 'front';
  const label: [number, number, number] = occlusalView
    ? [0, (upper ? -1 : 1) * spec.h * 0.9, spec.d / 2 + (spec.milk ? 0.1 : 0.2)]
    : [0, (upper ? 1 : -1) * (spec.milk ? 0.2 : 0.3), spec.d / 2 + 0.14];

  // The number fades out as its side of the tooth turns away from the camera (the back teeth seen
  // from the front, the far side of a turned model).
  const group = useRef<THREE.Group>(null);
  const number = useRef<HTMLButtonElement>(null);
  const shown = useRef(-1);
  useFrame(({ camera }) => {
    const g = group.current;
    const el = number.current;
    if (!g || !el) return;
    g.updateWorldMatrix(true, false);
    anchor.set(...label).applyMatrix4(g.matrixWorld);
    toCamera.copy(camera.position).sub(anchor).normalize();
    facing.set(Math.sin(tooth.angle), 0, Math.cos(tooth.angle));
    if (occlusalView) facing.multiplyScalar(0.5).addScaledVector(UP, upper ? -1 : 1).normalize();
    const opacity = Math.round(smoothstep((facing.dot(toCamera) - 0.04) / 0.22) * 20) / 20;
    if (opacity !== shown.current) {
      shown.current = opacity;
      el.style.opacity = String(opacity);
      el.style.pointerEvents = opacity > 0.4 ? 'auto' : 'none';
    }
  });

  return (
    <group ref={group} position={[tooth.x, tooth.y, tooth.z]} rotation={[0, tooth.angle, 0]}>
      <group rotation={[upper ? -tilt : tilt, 0, 0]} scale={[mirror, upper ? -1 : 1, 1]} {...events}>
        <mesh geometry={geometry.body} raycast={raycastVisible}>
          <meshPhysicalMaterial key={`crown-${extracted}`} attach="material-0" {...look} />
          <meshPhysicalMaterial key={`root-${extracted}`} attach="material-1" {...look} visible={showRoots} />
        </mesh>
        {showRoots &&
          geometry.roots.map((g, i) => (
            <mesh key={i} geometry={g}>
              <meshPhysicalMaterial {...look} />
            </mesh>
          ))}
      </group>
      <Html position={label} center zIndexRange={[20, 0]} style={LABEL_STYLE}>
        <button
          ref={number}
          type="button"
          tabIndex={-1}
          data-tooth={tooth.n}
          onClick={() => onSelect(tooth.n)}
          onDoubleClick={() => onFocus(tooth.n)}
          className={cn(
            'pointer-events-auto flex select-none items-center gap-0.5 whitespace-nowrap rounded font-semibold tabular-nums transition-opacity',
            compact ? 'px-0.5 text-[8px] leading-3' : cn('px-1 leading-4', spec.milk ? 'text-[9px]' : 'text-[10px]'),
            selected ? 'bg-primary text-primary-foreground' : count > 0 ? 'bg-background/85 text-foreground' : 'bg-background/60 text-muted-foreground',
          )}
        >
          {state && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: STATE_COLORS[state] }} />}
          {tooth.n}
        </button>
      </Html>
    </group>
  );
};

const GUM = '#d98a8b';
const PALATE = '#eab1ae';
const stop = (e: ThreeEvent<MouseEvent | PointerEvent>) => e.stopPropagation();

const Gums = ({ gum, palate, roots }: { gum: THREE.BufferGeometry; palate: THREE.BufferGeometry | null; roots: boolean }) => {
  // Seen through when the roots are shown (a material made anew: three.js keeps the shader of an
  // opaque one); otherwise what they cover cannot be clicked through them.
  const see = roots ? { transparent: true, opacity: 0.22, depthWrite: false } : { transparent: false, opacity: 1, depthWrite: true };
  const kind = roots ? 'see-through' : 'solid';
  const block = roots ? {} : { onClick: stop, onDoubleClick: stop, onPointerOver: stop };
  return (
    <>
      <mesh geometry={gum} renderOrder={1} {...block}>
        <meshPhysicalMaterial key={kind} color={GUM} roughness={0.42} sheen={0.5} sheenColor="#ffd6d6" clearcoat={0.25} clearcoatRoughness={0.45} envMapIntensity={0.5} {...see} />
      </mesh>
      {palate && (
        <mesh geometry={palate} renderOrder={1} {...block}>
          <meshPhysicalMaterial key={kind} color={PALATE} roughness={0.5} sheen={0.4} sheenColor="#ffe3e3" envMapIntensity={0.75} side={THREE.DoubleSide} {...see} />
        </mesh>
      )}
    </>
  );
};

/** Soft reflections of a lit room on the enamel and the gums, made here: nothing to download. */
const Room = () => {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment(gl);
    const map = generator.fromScene(room, 0.04).texture;
    scene.environment = map;
    invalidate();
    return () => {
      scene.environment = null;
      map.dispose();
      room.dispose();
      generator.dispose();
    };
  }, [gl, scene, invalidate]);
  return null;
};

let webgl: boolean | undefined;
/** Whether the browser can draw in 3D, asked once; the test context is released at once. */
const hasWebGL = () => {
  if (webgl === undefined) {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      webgl = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
};

/** A 3D context lost or refused while drawing: the message replaces the view, the page goes on. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type Controls = ElementRef<typeof OrbitControls>;
type Goal = { position: THREE.Vector3; target: THREE.Vector3; key: string };

const FOV = 30;
/** From the target towards the camera, for each view: the dentist's eye, from below, from above. */
const VIEW_DIRECTION: Record<View3D, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.1, 1).normalize(),
  upper: new THREE.Vector3(0, -1, 0.08).normalize(),
  lower: new THREE.Vector3(0, 1, 0.08).normalize(),
};

/** Where the camera stands to see the whole of a box from a direction, filling most of the canvas. */
const fitGoal = (box: THREE.Box3, direction: THREE.Vector3, aspect: number, key: string): Goal => {
  const target = box.getCenter(new THREE.Vector3());
  const right = new THREE.Vector3().crossVectors(UP, direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right);
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const corner = new THREE.Vector3();
  let distance = 0;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target);
    // The buttons take the top and bottom of the canvas: less of its height is used.
    const depth = corner.dot(direction);
    distance = Math.max(distance, depth + Math.abs(corner.dot(right)) / (tan * aspect * 0.92), depth + Math.abs(corner.dot(up)) / (tan * 0.8));
  }
  return { target, position: target.clone().addScaledVector(direction, distance), key };
};

/** Close to one tooth: its outer face from the front, its chewing surface from below or above. */
const toothGoal = (tooth: PlacedTooth, view: View3D): Goal => {
  const { spec } = tooth;
  const upper = !spec.lower;
  const outward = new THREE.Vector3(Math.sin(tooth.angle), 0, Math.cos(tooth.angle));
  // The middle of the crown, leaning with it.
  const tilt = toothTilt(spec);
  const centre = new THREE.Vector3(tooth.x, tooth.y + (upper ? -1 : 1) * spec.h * 0.5 * Math.cos(tilt), tooth.z).addScaledVector(outward, spec.h * 0.5 * Math.sin(tilt));
  // From the front: the outer face, from a little above the bite for the front teeth; the back
  // teeth, whose chewing surfaces meet, from the cheek side.
  const rise = spec.kind === 'premolar' || spec.kind === 'molar' ? 0.12 : 0.3;
  const direction =
    view === 'front'
      ? outward.clone().add(new THREE.Vector3(0, upper ? -rise : rise, 0)).normalize()
      : new THREE.Vector3(0, upper ? -1 : 1, 0).addScaledVector(outward, 0.35).normalize();
  // The crown takes about 60% of the height of the canvas.
  const distance = Math.max(spec.h, spec.w) / (1.2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  return { target: centre, position: centre.clone().addScaledVector(direction, distance), key: `tooth-${tooth.n}-${view}` };
};

/**
 * Moves the camera to its goal in about half a second, then leaves it to the hand. The scene is drawn
 * only when something changes ("demand"): while moving, it asks for each next frame.
 */
const CameraRig = ({ controls, goal }: { controls: RefObject<Controls>; goal: Goal }) => {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const from = useRef<{ position: THREE.Vector3; target: THREE.Vector3; t: number } | null>(null);
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    from.current = { position: camera.position.clone(), target: c.target.clone(), t: 0 };
    invalidate();
  }, [goal, camera, controls, invalidate]);
  useFrame((_, delta) => {
    const c = controls.current;
    const move = from.current;
    if (!c || !move) return;
    move.t = Math.min(1, move.t + Math.min(delta, 0.05) / 0.55);
    const k = 1 - (1 - move.t) ** 3;
    camera.position.lerpVectors(move.position, goal.position, k);
    c.target.lerpVectors(move.target, goal.target, k);
    c.update();
    if (move.t < 1) invalidate();
    else from.current = null;
  });
  return null;
};

/** One more drawing after a resize or new teeth, so the numbers sit on their teeth again. */
const Redraw = ({ on }: { on: unknown }) => {
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    invalidate();
  }, [size, on, invalidate]);
  return null;
};

/** Keeps the shape of the canvas, to fit the views to it, and whether it is narrow (a phone). */
const Aspect = ({ onAspect, onNarrow }: { onAspect: (aspect: number) => void; onNarrow: (narrow: boolean) => void }) => {
  const { width, height } = useThree((state) => state.size);
  useEffect(() => {
    if (width > 0 && height > 0) {
      onAspect(Math.round((width / height) * 20) / 20);
      onNarrow(width < 560);
    }
  }, [width, height, onAspect, onNarrow]);
  return null;
};

export interface DentalChart3DProps {
  upper: number[];
  lower: number[];
  milkUpper?: number[];
  milkLower?: number[];
  states: Map<number, ToothState>;
  counts: Map<number, number>;
  selected: number | null;
  onSelect: (n: number) => void;
  /** Shown beside the view when it fills the screen: the history of the chosen tooth. */
  aside?: ReactNode;
  texts: {
    /** The name of the view, for screen readers. */
    label: string;
    /** Shown when the browser cannot draw in 3D (WebGL). */
    unavailable: string;
    hint: string;
    frontView: string;
    views: Record<View3D, string>;
    roots: string;
    expand: string;
    collapse: string;
    /** "Zoom on tooth {{n}}". */
    focus: string;
    states: Record<ToothState, string>;
  };
}

export const DentalChart3D = ({ upper, lower, milkUpper = [], milkLower = [], states, counts, selected, onSelect, aside, texts }: DentalChart3DProps) => {
  const controls = useRef<Controls>(null);
  const supported = hasWebGL();
  const [view, setView] = useState<View3D>('front');
  const [roots, setRoots] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [aspect, setAspect] = useState(1.8);
  const [narrow, setNarrow] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  // A new goal each time one is asked for, even the same view again (after the hand moved it).
  const [ask, setAsk] = useState(0);
  const jaws = useMemo(
    () => ({
      upper: placeJaw(upper, false),
      lower: placeJaw(lower, true),
      milkUpper: milkUpper.length ? placeJaw(milkUpper, false, 0.56) : [],
      milkLower: milkLower.length ? placeJaw(milkLower, true, 0.56) : [],
    }),
    [upper, lower, milkUpper, milkLower],
  );
  const all = useMemo(() => [...jaws.upper, ...jaws.lower, ...jaws.milkUpper, ...jaws.milkLower], [jaws]);
  // The gums of each jaw and the palate (on the innermost upper arch), made once per set of teeth.
  const soft = useMemo(
    () => ({
      upper: gumGeometry(jaws.upper, false),
      lower: gumGeometry(jaws.lower, true),
      milkUpper: jaws.milkUpper.length ? gumGeometry(jaws.milkUpper, false) : null,
      milkLower: jaws.milkLower.length ? gumGeometry(jaws.milkLower, true) : null,
      palate: palateGeometry(jaws.milkUpper.length ? jaws.milkUpper : jaws.upper),
    }),
    [jaws],
  );
  useEffect(
    () => () => [soft.upper, soft.lower, soft.milkUpper, soft.milkLower, soft.palate].forEach((g) => g?.dispose()),
    [soft],
  );
  // What each view keeps in sight: the gums of the jaws shown, down (or up) to the chewing level.
  const boxes = useMemo(() => {
    const box = (g: THREE.BufferGeometry) => {
      g.computeBoundingBox();
      return g.boundingBox!.clone();
    };
    const upperBox = box(soft.upper);
    const lowerBox = box(soft.lower);
    upperBox.min.y = Math.min(upperBox.min.y, -0.1);
    lowerBox.max.y = Math.max(lowerBox.max.y, 0.1);
    return { upper: upperBox, lower: lowerBox, front: upperBox.clone().union(lowerBox) };
  }, [soft]);
  const focused = focus !== null ? all.find((t) => t.n === focus) : undefined;
  const goal = useMemo(
    () => ({ ...(focused ? toothGoal(focused, view) : fitGoal(boxes[view], VIEW_DIRECTION[view], aspect, view)), ask }),
    [focused, view, aspect, ask, boxes],
  );

  // The whole screen: Escape gives the page back; the page behind does not scroll.
  useEffect(() => {
    if (!expanded) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', close);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', close);
    };
  }, [expanded]);

  const fallback = <p className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">{texts.unavailable}</p>;
  if (!supported) {
    return (
      <div className="h-[340px] rounded-lg border bg-muted/20 sm:h-[420px]" data-testid="dental-3d-unavailable">
        {fallback}
      </div>
    );
  }

  const showView = (v: View3D) => {
    setFocus(null);
    setView(v);
    setAsk((a) => a + 1);
  };
  const focusOn = (n: number) => {
    onSelect(n);
    setFocus(n);
    // A tooth of the jaw this view hides: its own jaw, from the same side.
    const lowerTooth = toothSpec(n).lower;
    if ((view === 'upper' && lowerTooth) || (view === 'lower' && !lowerTooth)) setView(lowerTooth ? 'lower' : 'upper');
    setAsk((a) => a + 1);
  };
  const showUpper = view !== 'lower';
  const showLower = view !== 'upper';
  const jaw = (list: PlacedTooth[], gum: THREE.BufferGeometry, palate: THREE.BufferGeometry | null) => (
    <>
      <Gums gum={gum} palate={palate} roots={roots} />
      {list.map((tooth) => (
        <ToothMesh
          key={tooth.n}
          tooth={tooth}
          state={states.get(tooth.n)}
          count={counts.get(tooth.n) ?? 0}
          selected={selected === tooth.n}
          view={view}
          roots={roots}
          compact={narrow}
          onSelect={onSelect}
          onFocus={focusOn}
        />
      ))}
    </>
  );
  const button = 'pointer-events-auto inline-flex items-center gap-1.5 rounded-md border bg-background/90 px-2 py-1 text-xs shadow-sm hover:bg-muted';

  return (
    <div
      className={cn(expanded ? 'fixed inset-0 z-50 flex bg-background' : 'relative h-[380px] sm:h-[520px]')}
      data-testid="dental-3d"
      data-expanded={expanded}
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded || undefined}
      aria-label={expanded ? texts.label : undefined}
    >
      <div className={cn('relative h-full min-w-0 flex-1 overflow-hidden bg-gradient-to-b from-muted/40 to-background', !expanded && 'rounded-lg border')}>
        <Guard fallback={fallback}>
          <Canvas
            dpr={[1, 2]}
            frameloop="demand"
            camera={{ position: [0, 1, 12], fov: FOV, near: 0.05, far: 80 }}
            gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
            aria-label={texts.label}
            role="img"
          >
            <Room />
            <hemisphereLight args={['#ffffff', '#c9a99b', 0.6]} />
            <directionalLight position={[2, 5, 9]} intensity={1.6} />
            <directionalLight position={[-7, 2, 3]} intensity={0.5} />
            <directionalLight position={[0, -8, 4]} intensity={0.7} />
            <directionalLight position={[0, 8, -6]} intensity={0.35} />
            {showUpper && jaw(jaws.upper, soft.upper, soft.milkUpper ? null : soft.palate)}
            {showLower && jaw(jaws.lower, soft.lower, null)}
            {showUpper && soft.milkUpper && jaw(jaws.milkUpper, soft.milkUpper, soft.palate)}
            {showLower && soft.milkLower && jaw(jaws.milkLower, soft.milkLower, null)}
            <OrbitControls ref={controls} minDistance={0.8} maxDistance={40} enablePan screenSpacePanning zoomToCursor makeDefault />
            <CameraRig controls={controls} goal={goal} />
            <Aspect onAspect={setAspect} onNarrow={setNarrow} />
            <Redraw on={`${jaws.upper.length}-${jaws.milkUpper.length}-${view}-${roots}-${expanded}`} />
          </Canvas>
        </Guard>

        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-wrap items-start gap-2 p-2">
          <div className="pointer-events-auto inline-flex overflow-hidden rounded-md border bg-background/90 text-xs shadow-sm" role="group" aria-label={texts.label}>
            {(['front', 'upper', 'lower'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v && focus === null}
                data-testid={`view-${v}`}
                onClick={() => showView(v)}
                className={cn('px-2.5 py-1 hover:bg-muted', view === v && 'bg-primary/10 font-semibold text-primary')}
              >
                {texts.views[v]}
              </button>
            ))}
          </div>
          <button type="button" aria-pressed={roots} onClick={() => setRoots((r) => !r)} className={cn(button, roots && 'border-primary/50 text-primary')} data-testid="roots">
            <Bone className="h-3.5 w-3.5" />
            {texts.roots}
          </button>
          {selected !== null && all.some((t) => t.n === selected) && (
            <button type="button" onClick={() => focusOn(selected)} className={button} data-testid="focus">
              <Crosshair className="h-3.5 w-3.5" />
              {texts.focus.replace('{{n}}', String(selected))}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className={cn(button, 'ms-auto')}
            data-testid="expand"
            aria-label={expanded ? texts.collapse : texts.expand}
            title={expanded ? texts.collapse : texts.expand}
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{expanded ? texts.collapse : texts.expand}</span>
          </button>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-wrap items-end justify-between gap-2 p-2">
          <div className="space-y-1">
            {expanded && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 rounded bg-background/80 px-2 py-1 text-[11px]">
                {(Object.keys(STATE_COLORS) as ToothState[]).map((s) => (
                  <span key={s} className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: STATE_COLORS[s], opacity: s === 'extracted' ? 0.5 : 1 }} />
                    {texts.states[s]}
                  </span>
                ))}
              </div>
            )}
            {/* Mouse words: not shown on phones, where a finger turns and pinches the model as expected. */}
            <p className="hidden rounded bg-background/80 px-2 py-1 text-[11px] text-muted-foreground sm:block">{texts.hint}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              const c = controls.current;
              // The glide left by a drag is spent first, or it would carry on after the move.
              if (c) {
                c.enableDamping = false;
                c.update();
                c.enableDamping = true;
              }
              showView('front');
            }}
            className={cn(button, 'ms-auto shrink-0')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {texts.frontView}
          </button>
        </div>
      </div>
      {expanded && aside && <aside className="hidden w-80 shrink-0 overflow-y-auto border-s bg-card p-4 lg:block">{aside}</aside>}
    </div>
  );
};

export default DentalChart3D;
