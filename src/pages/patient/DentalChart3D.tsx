// The dental chart in three dimensions, back from the first version of the platform and rebuilt on
// the real chart: the teeth stand along the arch of each jaw (FDI numbering, the dentist facing the
// patient), each kind with its own shape, coloured by the same states as the 2D chart (lib/consultations
// toothStates); an extracted tooth is a faint trace in its place. Drag to turn, scroll to zoom, click a
// tooth to see its history. This file and three.js are loaded only when the 3D view is opened: nothing
// may import it other than through React.lazy.
import { Component, type ElementRef, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, type ThreeEvent, useThree } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import type { ToothState } from '@/lib/consultations';

// The same hues as the 2D chart (violet, sky, amber); a healthy tooth is ivory.
const STATE_COLORS: Record<ToothState | 'healthy', string> = {
  healthy: '#f6f1e7',
  extracted: '#9ca3af',
  root_canal: '#8b5cf6',
  filled: '#38bdf8',
  care: '#f59e0b',
};

type Kind = 'incisor' | 'canine' | 'premolar' | 'molar';

/** Kind and crown width of a tooth (FDI): position 1–2 incisors, 3 canine, 4–5 premolars, 6–8 molars. */
const anatomy = (n: number, lower: boolean): { kind: Kind; width: number } => {
  const p = n % 10;
  if (n > 50) {
    if (p <= 2) return { kind: 'incisor', width: 0.34 };
    if (p === 3) return { kind: 'canine', width: 0.36 };
    return { kind: 'molar', width: 0.44 };
  }
  if (p === 1) return { kind: 'incisor', width: lower ? 0.42 : 0.56 };
  if (p === 2) return { kind: 'incisor', width: lower ? 0.45 : 0.48 };
  if (p === 3) return { kind: 'canine', width: 0.5 };
  if (p <= 5) return { kind: 'premolar', width: 0.5 };
  return { kind: 'molar', width: p === 6 ? (lower ? 0.7 : 0.66) : p === 7 ? 0.62 : 0.58 };
};

// The numbers are page elements laid over the drawing. Their anchor is set to the left edge, or in
// Arabic (right to left) they would hang one label width off their tooth.
const LABEL_STYLE = { left: 0, top: 0, pointerEvents: 'none' } as const;

const GAP = 0.05;
/** Half the opening between the jaws. */
const BITE = 0.16;
/** The arch is drawn around z = 0: its back is behind, the incisors in front. */
const SHIFT_Z = -1.3;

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

interface Placed {
  n: number;
  x: number;
  z: number;
  angle: number;
  kind: Kind;
  width: number;
  milk: boolean;
}

/**
 * One jaw: `teeth` from the patient's right to left (18 … 11, 21 … 28), as in PERMANENT_TEETH. The
 * midline is between the two middle teeth; each side goes back along the arch, tooth after tooth.
 * `radius` makes the smaller arch of the milk teeth, inside the other.
 */
const placeJaw = (teeth: number[], lower: boolean, radius = 1): Placed[] => {
  const rx = (lower ? 2.85 : 3.0) * radius;
  const rz = (lower ? 3.3 : 3.5) * radius;
  const toAngle = archPlacer(rx, rz);
  const half = teeth.length / 2;
  const side = (list: number[], sign: 1 | -1) => {
    let distance = GAP / 2;
    return list.map((n) => {
      const { kind, width } = anatomy(n, lower);
      const angle = toAngle(distance + width / 2) * sign;
      distance += width + GAP;
      return { n, kind, width, angle, x: rx * Math.sin(angle), z: rz * Math.cos(angle) + SHIFT_Z, milk: n > 50 };
    });
  };
  // Seen from the front, the patient's right is on the viewer's left (negative x).
  return [...side(teeth.slice(0, half).reverse(), -1), ...side(teeth.slice(half), 1)];
};

const heightOf = (tooth: Placed) => (tooth.kind === 'molar' ? 0.72 : tooth.kind === 'canine' ? 0.95 : 0.85) * (tooth.milk ? 0.8 : 1);

const ToothMesh = ({
  tooth,
  lower,
  state,
  count,
  selected,
  onSelect,
}: {
  tooth: Placed;
  lower: boolean;
  state: ToothState | undefined;
  count: number;
  selected: boolean;
  onSelect: (n: number) => void;
}) => {
  const [hovered, setHovered] = useState(false);
  // The cursor is the page's: give it back when the 3D view closes under the pointer.
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  const height = heightOf(tooth);
  const grow = selected ? 1.12 : hovered ? 1.06 : 1;
  const y = lower ? -BITE - height / 2 : BITE + height / 2;
  const extracted = state === 'extracted';
  const material = (
    <meshStandardMaterial
      color={STATE_COLORS[state ?? 'healthy']}
      roughness={state && !extracted ? 0.5 : 0.32}
      metalness={0.04}
      transparent={extracted}
      opacity={extracted ? 0.14 : 1}
      depthWrite={!extracted}
      emissive={selected ? '#ff8500' : hovered ? '#ffffff' : '#000000'}
      emissiveIntensity={selected ? 0.38 : hovered ? 0.08 : 0}
    />
  );
  const w = tooth.width;
  const shape =
    tooth.kind === 'molar' ? (
      <RoundedBox args={[w, height, w * 0.95]} radius={Math.min(0.1, w * 0.2)} smoothness={3}>
        {material}
      </RoundedBox>
    ) : tooth.kind === 'premolar' ? (
      <mesh>
        <cylinderGeometry args={[w * 0.5, w * 0.42, height, 24]} />
        {material}
      </mesh>
    ) : tooth.kind === 'canine' ? (
      // The cusp points to the other jaw.
      <mesh rotation={[lower ? 0 : Math.PI, 0, 0]}>
        <cylinderGeometry args={[w * 0.16, w * 0.5, height, 24]} />
        {material}
      </mesh>
    ) : (
      <RoundedBox args={[w * 0.92, height, tooth.milk ? 0.22 : 0.26]} radius={0.06} smoothness={3}>
        {material}
      </RoundedBox>
    );

  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(tooth.n);
  };

  return (
    <group position={[tooth.x, 0, tooth.z]} rotation={[0, tooth.angle, 0]}>
      <group
        position={[0, y, 0]}
        scale={grow}
        onClick={select}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = '';
        }}
      >
        {shape}
        {extracted && (
          <mesh>
            <boxGeometry args={[w * 0.9, height * 0.92, w * 0.55]} />
            <meshBasicMaterial color="#6b7280" wireframe transparent opacity={0.4} />
          </mesh>
        )}
      </group>
      {/* The number above the upper teeth, under the lower ones; the milk teeth inside the arch. */}
      <Html
        position={[0, (lower ? -1 : 1) * (tooth.milk ? 1.18 : 1.52), tooth.milk ? -0.12 : 0.14]}
        center
        zIndexRange={[20, 0]}
        style={LABEL_STYLE}
      >
        <span
          className={`block select-none whitespace-nowrap rounded px-1 font-semibold tabular-nums leading-4 ${tooth.milk ? 'text-[9px]' : 'text-[10px]'} ${
            selected ? 'bg-primary text-primary-foreground' : count > 0 ? 'text-foreground' : 'text-muted-foreground'
          }`}
        >
          {tooth.n}
        </span>
      </Html>
    </group>
  );
};

/**
 * The gums: a band along the necks of the teeth of a jaw, from the last tooth on one side to the last
 * on the other (rounded ends), leaving the crowns visible.
 */
const Gum = ({ teeth, lower }: { teeth: Placed[]; lower: boolean }) => {
  const milk = teeth[0]?.milk;
  const radius = milk ? 0.2 : 0.3;
  const { geometry, ends } = useMemo(() => {
    const y = (lower ? -1 : 1) * (BITE + (milk ? 0.7 : 0.9));
    // From the patient's right back tooth to the left one, along the arch.
    const ordered = [...teeth].sort((a, b) => a.angle - b.angle);
    const points = ordered.map((t) => new THREE.Vector3(t.x, y, t.z));
    return {
      geometry: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 160, radius, 16, false),
      ends: [points[0], points[points.length - 1]],
    };
  }, [teeth, lower, milk, radius]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = <meshStandardMaterial color="#dc8f8c" roughness={0.72} metalness={0} />;
  return (
    <group>
      <mesh geometry={geometry}>{material}</mesh>
      {ends.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[radius, 16, 12]} />
          {material}
        </mesh>
      ))}
    </group>
  );
};

let webgl: boolean | undefined;
/** Whether the browser can draw in 3D, asked once; the test context is released at once. */
/**
 * The view is drawn only when something changes (frameloop "demand"). The numbers are placed while
 * drawing, with the size the page had then: after a resize, or when teeth are added, one more drawing
 * once the page has caught up puts them back on their teeth.
 */
const Redraw = ({ on }: { on: unknown }) => {
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    invalidate();
  }, [size, on, invalidate]);
  return null;
};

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

export interface DentalChart3DProps {
  upper: number[];
  lower: number[];
  milkUpper?: number[];
  milkLower?: number[];
  states: Map<number, ToothState>;
  counts: Map<number, number>;
  selected: number | null;
  onSelect: (n: number) => void;
  texts: {
    /** The name of the view, for screen readers. */
    label: string;
    /** Shown when the browser cannot draw in 3D (WebGL). */
    unavailable: string;
    hint: string;
    frontView: string;
    patientRight: string;
    patientLeft: string;
  };
}

const CAMERA: [number, number, number] = [0, 3.2, 8.8];
const TARGET: [number, number, number] = [0, 0, 0.35];
const FOV = 40;
/** Half the width to keep in sight from the front: the arch and the numbers of its last teeth. */
const HALF_WIDTH = 3.7;

type Controls = ElementRef<typeof OrbitControls>;

/** The front view for a view of this shape: the camera steps back when the view is narrow (phones). */
const frontFor = (aspect: number) => {
  const target = new THREE.Vector3(...TARGET);
  const offset = new THREE.Vector3(...CAMERA).sub(target);
  const needed = HALF_WIDTH / (Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect);
  return target.add(offset.setLength(Math.max(offset.length(), needed)));
};

/**
 * Keeps the front view fitted to the size of the view. The camera itself is moved only until the
 * user turns or zooms the model; after that, only the "front view" button uses the new framing.
 */
const FrontView = ({ controls }: { controls: RefObject<Controls> }) => {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const { width, height } = useThree((state) => state.size);
  const moved = useRef(false);
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const onStart = () => {
      moved.current = true;
    };
    c.addEventListener('start', onStart);
    return () => c.removeEventListener('start', onStart);
  }, [controls]);
  useEffect(() => {
    const c = controls.current;
    if (!c || !width || !height) return;
    const front = frontFor(width / height);
    c.position0.copy(front);
    c.target0.set(...TARGET);
    if (!moved.current) {
      camera.position.copy(front);
      c.target.set(...TARGET);
      c.update();
    }
    invalidate();
  }, [width, height, camera, controls, invalidate]);
  return null;
};

export const DentalChart3D = ({ upper, lower, milkUpper = [], milkLower = [], states, counts, selected, onSelect, texts }: DentalChart3DProps) => {
  const controls = useRef<Controls>(null);
  const supported = hasWebGL();
  const jaws = useMemo(
    () => [
      { teeth: placeJaw(upper, false), lower: false },
      { teeth: placeJaw(lower, true), lower: true },
      ...(milkUpper.length ? [{ teeth: placeJaw(milkUpper, false, 0.56), lower: false }] : []),
      ...(milkLower.length ? [{ teeth: placeJaw(milkLower, true, 0.56), lower: true }] : []),
    ],
    [upper, lower, milkUpper, milkLower],
  );
  const fallback = <p className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">{texts.unavailable}</p>;
  if (!supported) {
    return (
      <div className="h-[340px] sm:h-[420px] rounded-lg border bg-muted/20" data-testid="dental-3d-unavailable">
        {fallback}
      </div>
    );
  }

  return (
    <div className="relative h-[340px] sm:h-[420px] overflow-hidden rounded-lg border bg-gradient-to-b from-muted/40 to-background" data-testid="dental-3d">
      <Guard fallback={fallback}>
        <Canvas dpr={[1, 2]} frameloop="demand" camera={{ position: CAMERA, fov: FOV }} aria-label={texts.label} role="img">
          <hemisphereLight args={['#ffffff', '#c9b8a8', 1.0]} />
          <directionalLight position={[3, 7, 8]} intensity={1.25} />
          <directionalLight position={[-6, -3, -5]} intensity={0.35} />
          {jaws.map(({ teeth, lower: isLower }) => (
            <group key={teeth[0].n}>
              <Gum teeth={teeth} lower={isLower} />
              {teeth.map((tooth) => (
                <ToothMesh
                  key={tooth.n}
                  tooth={tooth}
                  lower={isLower}
                  state={states.get(tooth.n)}
                  count={counts.get(tooth.n) ?? 0}
                  selected={selected === tooth.n}
                  onSelect={onSelect}
                />
              ))}
            </group>
          ))}
          {/* The sides of the patient turn with the model. */}
          {[
            { x: -4.6, text: texts.patientRight },
            { x: 4.6, text: texts.patientLeft },
          ].map(({ x, text }) => (
            <Html key={x} position={[x, 0, SHIFT_Z + 0.9]} center zIndexRange={[20, 0]} style={LABEL_STYLE}>
              <span className="block select-none whitespace-nowrap text-[10px] uppercase tracking-wide text-muted-foreground">{text}</span>
            </Html>
          ))}
          <OrbitControls ref={controls} enablePan={false} minDistance={6} maxDistance={16} target={TARGET} />
          <FrontView controls={controls} />
          <Redraw on={jaws} />
        </Canvas>
      </Guard>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-2">
        {/* Mouse words: not shown on phones, where a finger turns and pinches the model as expected. */}
        <p className="hidden rounded bg-background/80 px-2 py-1 text-[11px] text-muted-foreground sm:block">{texts.hint}</p>
        <button
          type="button"
          onClick={() => {
            const c = controls.current;
            if (!c) return;
            // The glide left by a drag is spent first, or it would carry on after the reset.
            c.enableDamping = false;
            c.update();
            c.reset();
            c.enableDamping = true;
          }}
          className="pointer-events-auto ms-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border bg-background/90 px-2 py-1 text-xs hover:bg-muted"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {texts.frontView}
        </button>
      </div>
    </div>
  );
};

export default DentalChart3D;
