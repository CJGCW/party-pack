import type { GameInfo } from '../protocol';
import type { VolleyHostView, VolleyPlayerView } from '../volleys';

export const FACE_FIX: GameInfo = {
  id: 'face-fix',
  name: "Fix Yo' Ball",
  description: "The TV shows Ball the cat pulling a face. Grab him on your phone and pull his eyebrows, cheeks, nose and mouth about until he matches, then lock it in. Closest match wins. Three faces a round.",
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Three faces a round; closest matches win.' }],
};

// A volleys game (see shared/volleys.ts): each volley's a face to copy. A face is made of rubber:
// there are six places to grab, and pulling one drags the skin around it along. So a face is how
// far each place has been pulled. The target comes from the seed; everyone starts with none pulled.
// The face is Ball's, a tabby cat, drawn in client/faceArt.ts. (The game was called Face Fix, and
// the code still calls it that.)

export const FACES = 3;
/** The TV shows the plain face, then pulls it into shape: this long each. */
export const PLAIN_MS = 1_000;
export const MORPH_MS = 1_700;
/** Half a minute, once there's something to copy. */
export const FIX_MS = 30_000 + PLAIN_MS + MORPH_MS;
export const REVEAL_MS = 6_000;
/** A match below this doesn't count. */
export const PASS = 50;

/** Pulls this near to where a part started, across or down, snap to it: so a nose can be pulled dead straight, and a perfect match is possible. */
export const SNAP = 0.035;

export type Point = [number, number];

export interface Grip {
  name: string;
  /** Where it is. The middle of the face is (0, 0), its edge is about 1 away, and y goes down. */
  at: Point;
  /** How far it can be pulled each way: left, right, up, down. */
  reach: [number, number, number, number];
  /** How much of the skin around it comes along. */
  skin: number;
}

/** Eyebrows and cheeks pull further out than in; the nose and mouth, about the same each way. */
export const GRIPS: Grip[] = [
  { name: 'left eyebrow', at: [-0.4, -0.42], reach: [0.26, 0.06, 0.29, 0.12], skin: 0.25 },
  { name: 'right eyebrow', at: [0.4, -0.42], reach: [0.06, 0.26, 0.29, 0.12], skin: 0.25 },
  { name: 'left cheek', at: [-0.68, 0.24], reach: [0.39, 0.09, 0.21, 0.33], skin: 0.32 },
  { name: 'right cheek', at: [0.68, 0.24], reach: [0.09, 0.39, 0.21, 0.33], skin: 0.32 },
  { name: 'nose', at: [0, 0.14], reach: [0.22, 0.22, 0.3, 0.2], skin: 0.22 },
  { name: 'mouth', at: [0, 0.6], reach: [0.26, 0.26, 0.19, 0.21], skin: 0.3 },
];

/** How far each grip's been pulled, in the same order. */
export type Face = Point[];

export const plainFace = (): Face => GRIPS.map(() => [0, 0]);

const rand = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
};

/**
 * Every face there is to copy. They're the same on both sides, and what's pulled is pulled as far
 * as it goes: eyebrows to a corner; cheeks to a corner, or left alone; the nose up, down or left
 * alone; and the mouth up or down.
 */
const TARGETS: Face[] = (() => {
  const all: Face[] = [];
  const corners = (i: number): Point[] => {
    const [, out, up, down] = GRIPS[i].reach;
    const back = GRIPS[i].reach[0];
    return [[out, -up], [out, down], [-back, -up], [-back, down]];
  };
  const pair = ([x, y]: Point): Point[] => [[0 - x, y], [x, y]];
  for (const brow of corners(1))
    for (const cheek of [[0, 0] as Point, ...corners(3)])
      for (const nose of [0, -GRIPS[4].reach[2], GRIPS[4].reach[3]])
        for (const mouth of [-GRIPS[5].reach[2], GRIPS[5].reach[3]]) {
          const face: Face = [...pair(brow), ...pair(cheek), [0, nose], [0, mouth]];
          if (!folds(face)) all.push(face);
        }
  return all;
})();

/** Face number `n`'s target. A round's faces are all different. */
export function targetFor(seed: number, n: number): Face {
  const random = rand(seed);
  const left = TARGETS.map((_, i) => i);
  let at = 0;
  for (let i = 0; i <= n; i++) [at] = left.splice(Math.floor(random() * left.length), 1);
  return TARGETS[at];
}

/** A grip's pull, kept within its reach. */
export function clampPull(i: number, [x, y]: Point): Point {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return [0, 0];
  const [l, r, u, d] = GRIPS[i].reach;
  const snap = (v: number) => (Math.abs(v) < SNAP ? 0 : v);
  return [snap(Math.max(-l, Math.min(r, x))), snap(Math.max(-u, Math.min(d, y)))];
}

/** A face from a phone's input, or null if it isn't one. */
export function readFace(raw: unknown): Face | null {
  if (!Array.isArray(raw) || raw.length !== GRIPS.length || !raw.every((p) => Array.isArray(p) && p.length === 2)) return null;
  return raw.map((p, i) => clampPull(i, [Number(p[0]), Number(p[1])]));
}

/** How close a face is to the target: 100 spot on, and a point off for every 0.03 it's out, all six added up. A face nobody's touched is 0. */
export function matchScore(face: Face, target: Face) {
  if (face.every(([x, y]) => !x && !y)) return 0;
  const off = target.reduce((sum, [x, y], i) => sum + Math.hypot(face[i][0] - x, face[i][1] - y), 0);
  return Math.max(0, Math.round(100 - off / 0.03));
}

/** Where a spot on the plain face ends up once the face has been pulled. */
export function stretch(face: Face, x: number, y: number): Point {
  let [dx, dy] = [0, 0];
  for (let i = 0; i < GRIPS.length; i++) {
    const [px, py] = face[i];
    if (!px && !py) continue;
    const { at, skin } = GRIPS[i];
    const pull = Math.exp(-((x - at[0]) ** 2 + (y - at[1]) ** 2) / (2 * skin * skin));
    dx += px * pull;
    dy += py * pull;
  }
  return [x + dx, y + dy];
}

/** Whether the skin's folded over itself anywhere on the face, which would hide things. */
export function folds(face: Face) {
  const step = 0.02;
  for (let y = -0.8; y <= 1; y += 0.1)
    for (let x = -0.8; x <= 0.8; x += 0.1) {
      const [a, b] = stretch(face, x, y);
      const [ax, ay] = stretch(face, x + step, y);
      const [bx, by] = stretch(face, x, y + step);
      if ((ax - a) * (by - b) - (ay - b) * (bx - a) < 0.05 * step * step) return true;
    }
  return false;
}

export interface FixAim {
  /** Null until they've touched it. */
  face: Face | null;
}

export interface FixBoardState {
  done: boolean;
  /** At the reveal: their face and its match. */
  face: Face | null;
  match: number | null;
}

export interface FixPlayerState {
  face: number;
  match: number | null;
}

export type FixHostView = VolleyHostView<FixBoardState, { face: number }>;
export type FixPlayerView = VolleyPlayerView<FixPlayerState>;

export type FixInput = { type: 'aim' | 'fire'; face: Face };
