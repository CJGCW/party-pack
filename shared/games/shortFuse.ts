import type { BoardsHostView, BoardsPlayerView } from '../boards';
import type { Traits } from '../critters';
import type { GameInfo } from '../protocol';

export const SHORT_FUSE: GameInfo = {
  id: 'short-fuse',
  name: 'Short Fuse',
  description: 'Wumbles and their robot cousins keep wandering in, and every one has a lit fuse. Drag Wumbles to the left room and robots to the right before they go off. Use as many fingers as you like. One bang and you’re out!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Sort as many as you can. Most sorted wins.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored by how many are sorted. Who arrives,
// when, and how they wander all come from the round's seed, so everyone faces the same thing. The
// phone draws the yard and says who went in which room; the server knows who's who and when each
// fuse runs out.

export const ROUND_MS = 90_000;
export const FUSE_MS = 8_500;
/** They flash for this long before they go off. */
export const FLASH_MS = 1_500;
/** The server lets a fuse run this much over, for the time a drop takes to reach it. */
export const GRACE_MS = 400;

/** The yard, with a room down each side. Everyone's about 100 tall. */
export const YARD_W = 600;
export const YARD_H = 990;
export const ROOM_W = 130;
/** How close to the yard's edges they wander. */
const EDGE = 46;

export type Kind = 'w' | 'b';

export interface Arrival {
  id: number;
  kind: Kind;
  /** Which of the round's five looks for its kind. */
  look: number;
  /** When it arrives, ms into the round. */
  at: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const rand = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
};

/** How many arrive a second, `s` seconds in, and how many turn up together. */
const rate = (s: number) => 0.65 + s * 0.026;
const together = (s: number) => (s < 12 ? 1 : s < 35 ? 2 : s < 62 ? 3 : 4);

/** Everyone who'll turn up in a round, in order. */
export function arrivalsFor(seed: number): Arrival[] {
  const random = rand(seed);
  random();
  const list: Arrival[] = [];
  let run = 0;
  for (let s = 0.5; s < ROUND_MS / 1000; s += together(s) / rate(s)) {
    const n = together(s);
    const top = list.length % 2 === 0 || random() < 0.5;
    for (let k = 0; k < n; k++) {
      let kind: Kind = random() < 0.5 ? 'w' : 'b';
      // Never more than four of a kind running.
      if (list.length && kind === list[list.length - 1].kind && ++run >= 4) kind = kind === 'w' ? 'b' : 'w';
      if (list.length && kind !== list[list.length - 1].kind) run = 0;
      const speed = 55 + s * 0.6 + random() * 25;
      const angle = Math.PI * (0.25 + 0.5 * random());
      list.push({
        id: list.length,
        kind,
        look: Math.floor(random() * 5),
        at: Math.round(s * 1000),
        x: YARD_W / 2 + (k - (n - 1) / 2) * 84,
        y: top ? EDGE : YARD_H - EDGE,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * (top ? 1 : -1),
      });
    }
  }
  return list;
}

/** The five looks each kind has in a round (see critters.ts for what the traits are). */
export function looksFor(seed: number): Record<Kind, Traits[]> {
  const random = rand(seed + 77);
  random();
  const five = () => {
    const turns = [0, 1, 2, 3].map(() => Math.floor(random() * 5));
    return Array.from({ length: 5 }, (_, i) => turns.map((t, k) => (t + i * (k === 2 ? 2 : 1)) % 5));
  };
  return { w: five(), b: five() };
}

/** To and fro between two walls. */
function between(v: number, lo: number, hi: number) {
  const span = hi - lo;
  const m = (((v - lo) % (span * 2)) + span * 2) % (span * 2);
  return lo + (m > span ? span * 2 - m : m);
}

/** Where someone's wandered to, `ms` after setting off from (x, y). */
export function wander(from: { x: number; y: number; vx: number; vy: number }, ms: number) {
  const t = Math.max(0, ms) / 1000;
  return { x: between(from.x + from.vx * t, ROOM_W + EDGE, YARD_W - ROOM_W - EDGE), y: between(from.y + from.vy * t, EDGE, YARD_H - EDGE) };
}

/** The room at x: 'w' on the left, 'b' on the right, null for the yard. */
export const roomAt = (x: number): Kind | null => (x < ROOM_W ? 'w' : x > YARD_W - ROOM_W ? 'b' : null);

export interface FuseState {
  /** How many are home in each room. */
  w: number;
  b: number;
  /** Who's in the yard, waiting to be sorted. */
  waiting: number[];
  /** Who went off, if anyone has. */
  bang: number | null;
}

export type FuseHostView = BoardsHostView<FuseState>;
export type FusePlayerView = BoardsPlayerView<FuseState>;
export type FuseInput = { type: 'sort'; id: number; room: Kind };
