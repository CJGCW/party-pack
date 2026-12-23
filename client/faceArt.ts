// Ball, the cat in Fix Yo' Ball, drawn on a canvas for the phones and the TV alike. He's a list of layers
// from back to front, drawn on a plain face (see GRIPS in shared/games/faceFix.ts for the scale).
// Every outline is turned into points once; to draw a pulled face, the points are moved by
// `stretch` first, so every tooth, stripe and whisker goes along with the skin.

import { stretch, type Face, type Point } from '../shared/games/faceFix';

const INK = '#1b1230';

type Paint = string | { from: string; to: string; /** Straight down, or out from a spot (in face units). */ out?: [number, number, number] };
type Layer =
  | { k: 'fill'; pts: Point[]; paint: Paint; line?: number; ink?: string; alpha?: number }
  /** A brush stroke: thick in the middle, fine at the ends. */
  | { k: 'brush'; pts: Point[]; w: number; color: string; alpha?: number }
  /** A soft patch of light or colour. */
  | { k: 'glow'; at: Point; rx: number; ry: number; color: string; alpha: number }
  /** Only shows inside an outline. */
  | { k: 'inside'; pts: Point[]; layers: Layer[] }
  /** Moves with where he's looking. */
  | { k: 'gaze'; at: Point; reach: number; layers: Layer[] };

// ---------- Outlines ----------

/** A smooth curve through points (closed, or open for brush strokes). */
function curve(through: Point[], closed = true, steps = 6): Point[] {
  const n = through.length;
  const at = (i: number) => (closed ? through[(i + n) % n] : through[Math.max(0, Math.min(n - 1, i))]);
  const out: Point[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(through[n - 1]);
  return out;
}

function oval(x: number, y: number, rx: number, ry = rx, turn = 0, n = 28): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const [px, py] = [Math.cos(a) * rx, Math.sin(a) * ry];
    return [x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn)];
  });
}

const flip = (pts: Point[]): Point[] => pts.map(([x, y]) => [-x, y]);
/** The right half of an outline, from top to bottom, and its mirror image. */
const whole = (right: Point[]): Point[] => [...right, ...flip(right.filter(([x]) => x !== 0)).reverse()];

// ---------- Layers ----------

const fill = (pts: Point[], paint: Paint, line = 0.022, ink = INK, alpha = 1): Layer => ({ k: 'fill', pts, paint, line, ink, alpha });
const flat = (pts: Point[], paint: Paint, alpha = 1): Layer => ({ k: 'fill', pts, paint, alpha });
const brush = (through: Point[], w = 0.022, color = INK, alpha = 1): Layer => ({ k: 'brush', pts: curve(through, false), w, color, alpha });
const glow = (x: number, y: number, rx: number, ry: number, color: string, alpha: number): Layer => ({ k: 'glow', at: [x, y], rx, ry, color, alpha });
const inside = (pts: Point[], ...layers: Layer[]): Layer => ({ k: 'inside', pts, layers });

function mirror(l: Layer): Layer {
  if (l.k === 'glow') return { ...l, at: [-l.at[0], l.at[1]] };
  if (l.k === 'inside') return { ...l, pts: flip(l.pts), layers: l.layers.map(mirror) };
  // Eyes shine on the same side, so what's in them isn't flipped, only moved.
  if (l.k === 'gaze') return { ...l, at: [-l.at[0], l.at[1]], layers: l.layers.map((o) => shift(o, -2 * l.at[0])) };
  return { ...l, pts: flip(l.pts), ...(l.k === 'fill' && typeof l.paint !== 'string' && l.paint.out ? { paint: { ...l.paint, out: [-l.paint.out[0], l.paint.out[1], l.paint.out[2]] as [number, number, number] } } : {}) } as Layer;
}
function shift(l: Layer, dx: number): Layer {
  const move = (pts: Point[]) => pts.map(([x, y]): Point => [x + dx, y]);
  if (l.k === 'glow') return { ...l, at: [l.at[0] + dx, l.at[1]] };
  if (l.k === 'inside' || l.k === 'gaze') return { ...l, ...(l.k === 'inside' ? { pts: move(l.pts) } : { at: [l.at[0] + dx, l.at[1]] as Point }), layers: l.layers.map((o) => shift(o, dx)) } as Layer;
  return { ...l, pts: move(l.pts), ...(l.k === 'fill' && typeof l.paint !== 'string' && l.paint.out ? { paint: { ...l.paint, out: [l.paint.out[0] + dx, l.paint.out[1], l.paint.out[2]] as [number, number, number] } } : {}) } as Layer;
}
/** These, and the same on the other side. */
const both = (...layers: Layer[]): Layer[] => [...layers, ...layers.map(mirror)];

/** An eye: all iris, with a big dark pupil, black round the rim and a heavy top lid. */
function eye(x: number, y: number, r: number, { iris, irisDark, lid, open = 0.92, tilt = 0.1 }: { iris: string; irisDark: string; lid: string; open?: number; tilt?: number }): Layer[] {
  const side = Math.sign(x);
  // Round, with a small corner toward the nose.
  const ball = curve([[x - side * r * 1.2, y + r * 0.34], [x - side * r * 0.82, y - r * 0.56], [x - side * r * 0.1, y - r], [x + side * r * 0.7, y - r * 0.76], [x + side * r * 1.05, y - r * 0.06], [x + side * r * 0.76, y + r * 0.7], [x, y + r], [x - side * r * 0.76, y + r * 0.76]]);
  const lidY = y + r * (1 - 2 * open);
  const slope = side * tilt * r;
  const lidLine: Point[] = [[x - r * 1.5, lidY + slope + r * 0.3], [x - r * 0.6, lidY + slope * 0.5], [x, lidY - r * 0.06], [x + r * 0.6, lidY - slope * 0.5], [x + r * 1.5, lidY - slope + r * 0.3]];
  const above: Point[] = [[x + r * 1.7, y - r * 1.6], [x - r * 1.7, y - r * 1.6]];
  return [
    fill(ball, { from: iris, to: irisDark, out: [x, y + r * 0.1, r * 1.25] }, 0.05),
    inside(
      ball,
      {
        k: 'gaze',
        at: [x, y],
        reach: r * 0.3,
        layers: [flat(oval(x, y + r * 0.06, r * 0.46, r * 0.62), INK), flat(oval(x - r * 0.2, y - r * 0.22, r * 0.17), '#ffffff'), flat(oval(x + r * 0.16, y + r * 0.34, r * 0.08), '#ffffff', 0.8)],
      },
      // The lid, and the shadow it throws.
      flat(curve([...lidLine.map(([px, py]): Point => [px, py + r * 0.2]), ...above]), INK, 0.22),
      flat(curve([...lidLine, ...above]), lid),
      brush(lidLine, 0.045),
    ),
  ];
}

// ---------- Ball ----------

function cat(): Layer[] {
  const FUR = '#9c8a6c';
  const LIGHT = '#c4b18d';
  const DARK = '#5f5341';
  const STRIPE = '#2b2524';
  const CREAM = '#efe3c8';
  const WHITE = '#fffdf6';
  const NOSE = '#d9785a';
  const head = curve(whole([[0, -0.76], [0.36, -0.75], [0.66, -0.56], [0.84, -0.22], [0.92, 0.12], [0.93, 0.4], [0.82, 0.68], [0.58, 0.9], [0.3, 1.0], [0, 1.03]]));
  const ear = curve([[0.22, -0.66], [0.38, -0.98], [0.62, -1.24], [0.8, -1.3], [0.92, -1.16], [0.95, -0.8], [0.88, -0.42], [0.7, -0.3], [0.48, -0.5]]);
  const inEar = curve([[0.44, -0.7], [0.55, -0.94], [0.7, -1.12], [0.81, -1.14], [0.84, -0.82], [0.78, -0.5], [0.62, -0.54]]);
  const pad = curve([[0, 0.24], [0.18, 0.24], [0.38, 0.32], [0.5, 0.45], [0.44, 0.58], [0.26, 0.6], [0.1, 0.55], [0, 0.48]]);
  const chin = curve(whole([[0, 0.46], [0.28, 0.5], [0.42, 0.62], [0.4, 0.8], [0.22, 0.94], [0, 0.97]]));
  const nose = curve([[0, 0.31], [-0.08, 0.25], [-0.17, 0.15], [-0.16, 0.08], [0, 0.06], [0.16, 0.08], [0.17, 0.15], [0.08, 0.25]]);
  const brow = curve([[0.12, -0.31], [0.13, -0.41], [0.3, -0.48], [0.52, -0.55], [0.7, -0.51], [0.66, -0.43], [0.46, -0.39], [0.27, -0.32]]);
  const mouth: Point[] = [[0, 0.5], [0.1, 0.565], [0.23, 0.605], [0.35, 0.685]];
  return [
    ...both(
      fill(ear, { from: LIGHT, to: DARK, out: [0.6, -0.95, 0.7] }, 0.034),
      flat(inEar, { from: '#e6d4c6', to: '#c99a8c' }),
      brush([[0.5, -0.6], [0.6, -0.8], [0.68, -0.98]], 0.07, CREAM),
      brush([[0.62, -0.54], [0.7, -0.72], [0.75, -0.88]], 0.06, CREAM),
    ),
    fill(head, { from: LIGHT, to: FUR, out: [-0.1, -0.25, 1.1] }, 0.034),
    inside(
      head,
      glow(0.98, 0.35, 0.42, 0.9, DARK, 0.6),
      glow(-1.02, 0.4, 0.34, 0.85, DARK, 0.45),
      // Pale round the eyes.
      glow(0.38, -0.08, 0.4, 0.34, CREAM, 1),
      glow(-0.38, -0.08, 0.4, 0.34, CREAM, 1),
      // Black stripes: five up the forehead, and lines from the eyes round the cheeks.
      brush([[0, -0.84], [0, -0.66], [0, -0.5]], 0.075, STRIPE),
      ...both(
        brush([[0.13, -0.84], [0.14, -0.64], [0.09, -0.42]], 0.08, STRIPE),
        brush([[0.3, -0.84], [0.3, -0.7], [0.25, -0.57]], 0.08, STRIPE),
        brush([[0.6, -0.1], [0.78, -0.13], [1.0, -0.04]], 0.075, STRIPE),
        brush([[0.62, 0.08], [0.76, 0.17], [1.0, 0.2]], 0.075, STRIPE),
        brush([[0.96, 0.44], [0.82, 0.43], [0.68, 0.5]], 0.08, STRIPE),
      ),
    ),
    flat(chin, { from: WHITE, to: '#e6dcc8' }),
    // Mouth: shut, turned down, and two fangs that don't quite fit.
    ...both(fill(curve([[0.2, 0.59], [0.285, 0.64], [0.272, 0.675], [0.25, 0.72], [0.215, 0.65]]), '#ffffff', 0.018)),
    ...both(flat(pad, { from: WHITE, to: '#dccbab', out: [0.16, 0.36, 0.48] }), brush([mouth[0], mouth[1], mouth[2], mouth[3]], 0.05), ...([[0.2, 0.38], [0.31, 0.41], [0.24, 0.48]] as Point[]).map(([x, y]) => flat(oval(x, y, 0.017), DARK))),
    brush([[0, 0.28], [0, 0.4], [0, 0.52]], 0.036),
    glow(0, 0.02, 0.2, 0.26, '#a8683c', 1),
    glow(0, 0.06, 0.15, 0.16, '#a8683c', 0.8),
    ...both(...eye(0.38, -0.08, 0.205, { iris: '#e0ebb2', irisDark: '#93ad78', lid: '#b9a582' })),
    ...both(fill(brow, { from: '#3d3431', to: STRIPE }, 0.02)),
    fill(nose, { from: '#eb9573', to: NOSE, out: [-0.04, 0.12, 0.22] }, 0.034),
    ...both(flat(oval(0.085, 0.185, 0.034, 0.022, -0.5), INK)),
    glow(-0.05, 0.105, 0.06, 0.03, '#ffffff', 0.85),
    // Whiskers: long, and plenty of them.
    ...both(...[[0.38, 0.26, 0.12], [0.44, 0.42, 0.38], [0.5, 0.58, 0.64]].flatMap(([y, y2, y3]) => [brush([[0.32, y], [0.76, y2], [1.26, y3]], 0.046, INK), brush([[0.32, y], [0.76, y2], [1.24, y3]], 0.026, '#ffffff')])),
  ];
}

const CAT = cat();

// ---------- Drawing ----------

/**
 * Draws the cat at (cx, cy), with `unit` pixels to a face unit (he's about 2.4 across, whiskers and
 * all, and 2.3 down). `look` is which way he's looking, -1 to 1 each way.
 */
export function drawFace(ctx: CanvasRenderingContext2D, face: Face, cx: number, cy: number, unit: number, look: Point = [0, 0]) {
  const put = ([x, y]: Point): Point => {
    const [a, b] = stretch(face, x, y);
    return [cx + a * unit, cy + b * unit];
  };
  const trace = (pts: Point[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  };
  const colour = (paint: Paint, pts: Point[], dx: number, dy: number) => {
    if (typeof paint === 'string') return paint;
    let g: CanvasGradient;
    if (paint.out) {
      const [x, y, r] = paint.out;
      const [px, py] = put([x + dx, y + dy]);
      g = ctx.createRadialGradient(px, py, 0, px, py, r * unit);
    } else {
      const ys = pts.map((p) => p[1]);
      g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    }
    g.addColorStop(0, paint.from);
    g.addColorStop(1, paint.to);
    return g;
  };
  const draw = (l: Layer, dx: number, dy: number) => {
    const to = (pts: Point[]) => pts.map((p) => put([p[0] + dx, p[1] + dy]));
    if (l.k === 'inside') {
      ctx.save();
      trace(to(l.pts));
      ctx.clip();
      for (const o of l.layers) draw(o, dx, dy);
      ctx.restore();
      return;
    }
    if (l.k === 'gaze') {
      for (const o of l.layers) draw(o, dx + look[0] * l.reach, dy + look[1] * l.reach);
      return;
    }
    ctx.globalAlpha = l.alpha ?? 1;
    if (l.k === 'glow') {
      const [x, y] = put(l.at);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, l.color);
      g.addColorStop(0.5, `${l.color}88`);
      g.addColorStop(1, `${l.color}00`);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(l.rx * unit, l.ry * unit);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    } else if (l.k === 'brush') {
      const pts = to(l.pts);
      const n = pts.length;
      const edge = (side: 1 | -1) =>
        pts.map(([x, y], i): Point => {
          const [ax, ay] = pts[Math.max(0, i - 1)];
          const [bx, by] = pts[Math.min(n - 1, i + 1)];
          const len = Math.hypot(bx - ax, by - ay) || 1;
          const w = (l.w * unit * (0.18 + 0.82 * Math.sin((i / (n - 1)) * Math.PI)) * side) / 2;
          return [x - ((by - ay) / len) * w, y + ((bx - ax) / len) * w];
        });
      trace([...edge(1), ...edge(-1).reverse()]);
      ctx.fillStyle = l.color;
      ctx.fill();
    } else {
      const pts = to(l.pts);
      trace(pts);
      ctx.fillStyle = colour(l.paint, pts, dx, dy);
      ctx.fill();
      if (l.line) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = l.line * unit;
        ctx.strokeStyle = l.ink ?? INK;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  };
  for (const l of CAT) draw(l, 0, 0);
}
