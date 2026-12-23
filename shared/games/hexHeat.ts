import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { GameInfo } from '../protocol';

export const HEX_HEAT: GameInfo = {
  id: 'hex-heat',
  name: 'Hot Hexes',
  description: 'Seven hexes over lava, one of each colour. When the flag goes up, tilt your phone to roll onto its colour: all the others sink, faster every time. Once yours is too low you can\'t climb out. Shove your rivals off. Last one standing wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Last one standing wins.' }],
};

// A shared arena game (see shared/arena.ts), scored by survival. The world's 1000 × 1000; the
// floor's colours and every colour called come from the round's seed.

export const ROUND_MS = 90_000;
export const TICK_HZ = 30;
export const WORLD = 1000;
/** One hex of each. */
export const TILE_COLORS = ['#ff5d73', '#ffd166', '#4cd37a', '#5ec8f2', '#b48cff', '#ff9a3d', '#f4f1ff'];
export const PLAYER_R = 32;
export const ACCEL = 1500;
export const FRICTION = 1.6;
export const MAX_SPEED = 620;
export const DEAD_ZONE = 0.06;
/** Shoving someone: how springy it is (0 = dead stop, 1 = bounce right off). */
export const SHOVE = 0.6;

/** The sunk hexes stop here, down in the lava (units below the floor). */
export const SINK_DEPTH = 240;
/** You can still hop up onto a hex this much higher than you. */
export const HOP = 72;
/** Before each call, with every hex up and no flag. */
export const WAIT_MS = 660;
/** The flag's up this long before the others start to sink (a little less each call). */
export const CALL_MS = 1_500;
export const CALL_SHRINK = 33;
export const CALL_MS_MIN = 1_170;
/** They're down this long; anyone still on one is out. */
export const DOWN_MS = 1_330;

/** How long the hexes take to sink on call `n` (0 is the first): slow to start with, then faster and faster. */
export function sinkMs(n: number) {
  return Math.round((500 / Math.min(25, 4 + 2 * n) / 30) * 1000);
}

/** How long they take to come back up after call `n`: twice as quick as they went down, to a point. */
export function riseMs(n: number) {
  return Math.round((500 / Math.min(25, 2 * (4 + 2 * n)) / 30) * 1000);
}

/** How long the flag's up before the hexes start to sink on call `n`. */
export function callMs(n: number) {
  return Math.max(CALL_MS_MIN, CALL_MS - n * CALL_SHRINK);
}

export interface Tile {
  x: number;
  y: number;
  /** Its outline (for drawing), clockwise. */
  points: [number, number][];
}

export interface Layout {
  tiles: Tile[];
  /** How far from a tile's middle still counts as on it. */
  reach: number;
}

/** Seven big hexes, one in the middle and six around it: one for each colour. */
function hexes(): Layout {
  const r = 165;
  const w = Math.sqrt(3) * r;
  const tiles: Tile[] = [];
  for (let q = -1; q <= 1; q++)
    for (let s = Math.max(-1, -q - 1); s <= Math.min(1, -q + 1); s++) {
      const x = WORLD / 2 + w * (q + s / 2);
      const y = WORLD / 2 + r * 1.5 * s;
      const inner = r - 4;
      tiles.push({ x, y, points: Array.from({ length: 6 }, (_, k): [number, number] => [x + inner * Math.cos(((k * 60 - 30) * Math.PI) / 180), y + inner * Math.sin(((k * 60 - 30) * Math.PI) / 180)]) });
    }
  return { tiles, reach: r };
}

export const LAYOUT = hexes();

/** The tile a point's on (the nearest, if it's within reach), or -1 if it's off the floor. */
export function tileAt(layout: Layout, x: number, y: number) {
  let best = -1;
  let bestD = layout.reach;
  layout.tiles.forEach((t, i) => {
    const d = Math.hypot(t.x - x, t.y - y);
    if (d < bestD) [best, bestD] = [i, d];
  });
  return best;
}

/** A repeatable random number in [0, 1) for (seed, n). */
export function hash(seed: number, n: number) {
  let t = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

// ---- Views ---------------------------------------------------------------------------------

/** 'wait': every hex up, no flag. 'call': the flag's up. 'sink': the others go down. 'down': they're under. 'rise': they come back. */
export type HeatStage = 'wait' | 'call' | 'sink' | 'down' | 'rise';

export interface HeatWorld {
  /** Each tile's colour (an index into TILE_COLORS). */
  colors: number[];
  /** The colour called, what's happening now, and how long it has left (ms). */
  called: number;
  stage: HeatStage;
  stageMs: number;
  stageLength: number;
  /** How far the other hexes have sunk, 0 (up) to SINK_DEPTH. */
  depth: number;
  players: {
    playerId: string;
    color: string;
    x: number;
    y: number;
    /** How high they are: 0 on the floor, below it on a sunk hex. */
    z: number;
    /** How fast they're going (units/s): once they're out, how they went. */
    vx: number;
    vy: number;
    in: boolean;
  }[];
}

export type HeatHostView = ArenaHostView<HeatWorld>;
export type HeatPlayerView = ArenaPlayerView<HeatPhone>;
/** What a phone gets: the call, and whether they're standing on it. */
export interface HeatPhone {
  called: number;
  stage: HeatStage;
  safe: boolean;
}
