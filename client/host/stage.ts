// A 3D look from plain 2D drawing: a pretend camera looking down at a flat floor. A game keeps its
// flat world (x across, y toward the viewer) and adds a height (z, up); `at` says where that lands
// on screen and how big things are there. Draw from the back to the front and it reads as 3D.

import Phaser from 'phaser';
import { INK, shade, softShadow } from './art';

type G = Phaser.GameObjects.Graphics;
export type Point = [number, number];
/** Where something lands on screen, and how many screen pixels a world unit is there. */
export interface Spot {
  x: number;
  y: number;
  s: number;
}

export interface CameraOptions {
  /** Where the camera looks, on the floor (world units), and where that is on screen. */
  lookX: number;
  lookY: number;
  screenX: number;
  screenY: number;
  /** How steeply it looks down, in degrees (90 is straight down). */
  pitch: number;
  /** How far away it is (world units): nearer makes the back look smaller next to the front. */
  distance: number;
  /** Screen pixels to a world unit, at the point it looks at. */
  zoom: number;
}

export class Camera {
  readonly sin: number;
  readonly cos: number;

  constructor(private readonly o: CameraOptions) {
    this.sin = Math.sin((o.pitch * Math.PI) / 180);
    this.cos = Math.cos((o.pitch * Math.PI) / 180);
  }

  at(x: number, y: number, z = 0): Spot {
    const o = this.o;
    const depth = Math.max(o.distance * 0.1, o.distance - (y - o.lookY) * this.cos - z * this.sin);
    const s = (o.zoom * o.distance) / depth;
    return { x: o.screenX + (x - o.lookX) * s, y: o.screenY + ((y - o.lookY) * this.sin - z * this.cos) * s, s };
  }

  /** A flat shape on the floor (or at height z), as screen points. */
  flat(points: Point[], z = 0) {
    return points.map(([x, y]) => {
      const p = this.at(x, y, z);
      return new Phaser.Math.Vector2(p.x, p.y);
    });
  }
}

/** Points round a circle. */
export function circle(x: number, y: number, r: number, n = 48): Point[] {
  return Array.from({ length: n }, (_, i): Point => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);
}

/**
 * A solid with a flat top (a slab, a column): the sides that face the viewer, then the top.
 * `points` go clockwise as seen from above (screen-style: y down).
 */
export function solid(g: G, cam: Camera, points: Point[], top: number, bottom: number, color: number, side = shade(color, -0.45), outline = 5) {
  const up = cam.flat(points, top);
  const down = cam.flat(points, bottom);
  const n = points.length;
  const cx = points.reduce((t, p) => t + p[0], 0) / n;
  const cy = points.reduce((t, p) => t + p[1], 0) / n;
  // The outline first, a little bigger than everything, so it only shows round the edge.
  if (outline) {
    g.lineStyle(outline * 2, INK, 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if ((points[i][1] + points[j][1]) / 2 > cy) g.strokePoints([up[i], down[i], down[j], up[j]], true);
    }
    g.strokePoints(up, true);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [mx, my] = [(points[i][0] + points[j][0]) / 2 - cx, (points[i][1] + points[j][1]) / 2 - cy];
    if (my <= 0) continue;
    // Lit from the upper left: sides turned to the right are darker.
    g.fillStyle(shade(side, -0.22 * (mx / Math.hypot(mx, my) + 1)), 1).fillPoints([up[i], up[j], down[j], down[i]], true);
  }
  g.fillStyle(color, 1).fillPoints(up, true);
}

/** Which way up a ball is, so its spots turn as it rolls: a rotation matrix, by rows. */
export type Turn = number[];
export const noTurn = (): Turn => [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** The turn after rolling (dx, dy) along the floor on a ball of radius r. */
export function rollTurn(m: Turn, dx: number, dy: number, r: number): Turn {
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) return m;
  const a = d / r;
  // Rolling toward +x turns the top toward +x: about the axis (-dy, dx, 0), with z up and y toward the viewer.
  const [ux, uy] = [-dy / d, dx / d];
  const [c, s, k] = [Math.cos(a), Math.sin(a), 1 - Math.cos(a)];
  const q = [c + ux * ux * k, ux * uy * k, uy * s, ux * uy * k, c + uy * uy * k, -ux * s, -uy * s, ux * s, c];
  const out: Turn = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out.push(q[i * 3] * m[j] + q[i * 3 + 1] * m[3 + j] + q[i * 3 + 2] * m[6 + j]);
  return out;
}

/** Where a ball's spots are: the corners of an icosahedron, so they're evenly spread. */
const SPOTS = (() => {
  const f = (1 + Math.sqrt(5)) / 2;
  const l = Math.hypot(1, f);
  const out: [number, number, number][] = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) out.push([0, a / l, b / l], [a / l, b / l, 0], [b / l, 0, a / l]);
  return out;
})();
const SPOT_SIZE = 0.36;

/** A shaded ball resting on the floor at (x, y, z), its spots turned by `turn`. */
export function rollingBall(g: G, cam: Camera, x: number, y: number, z: number, r: number, color: number, turn: Turn, alpha = 1) {
  const p = cam.at(x, y, z + r);
  const R = r * p.s;
  g.fillStyle(INK, alpha).fillCircle(p.x, p.y, R * 1.1);
  g.fillStyle(shade(color, -0.38), alpha).fillCircle(p.x, p.y, R);
  g.fillStyle(color, alpha).fillCircle(p.x - R * 0.07, p.y - R * 0.09, R * 0.89);
  g.fillStyle(shade(color, 0.6), 0.85 * alpha);
  for (const [a, b, c] of SPOTS) {
    const n = [0, 3, 6].map((i) => turn[i] * a + turn[i + 1] * b + turn[i + 2] * c);
    // Towards the viewer, across and up the screen.
    const near = n[1] * cam.cos + n[2] * cam.sin;
    if (near < 0.12) continue;
    const across = n[0];
    const up = -n[1] * cam.sin + n[2] * cam.cos;
    // A circle on the ball's skin, seen at an angle: squashed toward the ball's middle.
    const flat = Math.hypot(across, up) || 1;
    const [ex, ey] = [across / flat, up / flat];
    const pts = Array.from({ length: 12 }, (_, i) => {
      const t = (i / 12) * Math.PI * 2;
      const [along, off] = [Math.cos(t) * SPOT_SIZE * near, Math.sin(t) * SPOT_SIZE];
      return new Phaser.Math.Vector2(p.x + (across * 0.93 + ex * along - ey * off) * R, p.y - (up * 0.93 + ey * along + ex * off) * R);
    });
    g.fillPoints(pts, true);
  }
  g.fillStyle(0xffffff, 0.55 * alpha).fillEllipse(p.x - R * 0.34, p.y - R * 0.46, R * 0.5, R * 0.3);
}

/** The shadow under something at (x, y), on floor at height z. */
export function floorShadow(g: G, cam: Camera, x: number, y: number, z: number, r: number, alpha = 0.34) {
  const p = cam.at(x + r * 0.12, y + r * 0.1, z);
  softShadow(g, p.x, p.y, r * 2.1 * p.s, r * 2.1 * p.s * cam.sin, alpha);
}
