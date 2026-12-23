import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { GameInfo } from '../protocol';

export const TUB_TOSS: GameInfo = {
  id: 'tub-toss',
  name: 'Tub Toss',
  description: 'Pull back your slingshot and lob balls into moving tubs. The ones in your colour are yours alone. The gold ones are worth three times as much, and anyone can have them. Every fourth ball tips a tub for a bonus. Balls knock into each other, so get in the way!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Most points in 60 seconds wins.' }],
};

// A shared arena game (see shared/arena.ts), scored by points. Everyone's slingshot stands along
// the bottom of one yard, seen from the side, and the server runs every ball. Where the tubs are
// is worked out from the round's seed and the clock.

export const ROUND_MS = 60_000;
export const TICK_HZ = 30;
export const WORLD_W = 1600;
export const WORLD_H = 1000;
export const GRAVITY = 1500;
export const BALL_R = 17;
/** Where balls leave the slingshots. */
export const SLING_Y = 905;
/** How hard a full pull throws, and the least that counts (units a second). */
export const MAX_SPEED = 1750;
export const MIN_PULL = 0.15;
/** How far from straight up a slingshot can point (radians). */
export const MAX_LEAN = 1.2;
export const RELOAD_MS = 500;

/** From the middle of a tub: its opening's half width, then the rim's. */
export const OPENING = 44;
export const RIM = 62;
export const TUB_H = 62;
/** Balls it takes to tip a tub. */
export const TIP = 4;
export const POINTS = { own: { ball: 1, tip: 2 }, gold: { ball: 3, tip: 5 } } as const;

/** The tubs change how they move this often. */
export const PATTERN_MS = 15_000;

/** Tubs of their own each player gets, and gold ones to share. */
export const ownTubs = (players: number) => (players <= 4 ? 2 : 1);
export const goldTubs = (players: number) => (players <= 4 ? 2 : 3);
export const slingX = (i: number, players: number) => ((i + 0.5) * WORLD_W) / players;

export interface TubSpec {
  /** Whose it is (a place in the line of slingshots), or null for gold. */
  owner: number | null;
  /** Which of its owner's (or the gold ones) it is. */
  n: number;
}
export const tubsFor = (players: number): TubSpec[] => [
  ...Array.from({ length: players }, (_, owner) => Array.from({ length: ownTubs(players) }, (_, n) => ({ owner, n }))).flat(),
  ...Array.from({ length: goldTubs(players) }, (_, n) => ({ owner: null, n })),
];

/** The four patterns of a round, in order: six there are, and never one twice. */
export function patternsFor(seed: number): number[] {
  const left = [0, 1, 2, 3, 4, 5];
  let s = seed >>> 0 || 1;
  return Array.from({ length: Math.ceil(ROUND_MS / PATTERN_MS) }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return left.splice(Math.floor((s / 2 ** 32) * left.length), 1)[0];
  });
}

/** How far round a pattern has got: it speeds up a little each time. */
const turnAt = (ms: number) => {
  const k = Math.min(3, Math.floor(ms / PATTERN_MS));
  let turn = 0;
  for (let i = 0; i < k; i++) turn += (PATTERN_MS / 1000) * (0.9 + i * 0.22);
  return turn + ((ms - k * PATTERN_MS) / 1000) * (0.9 + k * 0.22);
};

/** Where a tub is (the middle of its opening), `ms` into the round. */
export function tubAt(seed: number, tub: TubSpec, players: number, ms: number): { x: number; y: number } {
  const patterns = patternsFor(seed);
  const k = Math.min(patterns.length - 1, Math.floor(ms / PATTERN_MS));
  const now = shape(patterns[k], tub, players, turnAt(ms));
  // Ease from the last pattern into this one.
  const into = (ms - k * PATTERN_MS) / 2_500;
  if (k === 0 || into >= 1) return now;
  const was = shape(patterns[k - 1], tub, players, turnAt(ms));
  const t = into * into * (3 - 2 * into);
  return { x: was.x + (now.x - was.x) * t, y: was.y + (now.y - was.y) * t };
}

function shape(pattern: number, { owner, n }: TubSpec, players: number, a: number) {
  if (owner === null) {
    // Gold tubs go right across the yard, up high, so everyone gets the same goes at them.
    const count = goldTubs(players);
    const reach = WORLD_W / 2 - 110;
    const slow = a * 0.6 + (n * Math.PI * 2) / count + 0.6;
    const y = 170 + n * (count === 3 ? 45 : 70);
    if (pattern % 3 === 0) return { x: WORLD_W / 2 + Math.sin(slow) * reach, y: y + Math.sin(slow * 2) * 40 };
    if (pattern % 3 === 1) return { x: WORLD_W / 2 + Math.sin(slow) * reach, y: y + Math.sin(slow * 3) * 60 };
    return { x: WORLD_W / 2 + Math.cos(slow) * reach, y: 225 + Math.sin(slow) * 90 };
  }
  const count = ownTubs(players);
  // With two each, some patterns stay over your own slingshot. The rest, and all of them in a
  // crowd, send everyone's round the whole yard in one evenly spaced loop, so it's the same for all.
  if (count === 1 || pattern === 2 || pattern === 4) {
    const way = pattern % 2 ? -1 : 1;
    const round = way * a * (pattern % 3 === 2 ? 0.42 : 0.36) + ((owner + n * players) / (players * count)) * Math.PI * 2;
    const wave = pattern % 3 === 0 ? 0 : Math.sin(round * 3) * 40;
    return { x: WORLD_W / 2 + Math.cos(round) * (WORLD_W / 2 - 110), y: 555 + Math.sin(round) * (pattern % 3 === 0 ? 115 : 85) + wave };
  }
  const mid = slingX(owner, players);
  const swing = Math.min(400, WORLD_W / players / 2 - RIM - 6);
  // The further they've to go, the slower round, so they're never too quick to hit.
  const t = a * Math.min(1.5, 240 / swing);
  const side = n % 2 ? -1 : 1;
  const row = 525 + side * 75;
  switch (pattern) {
    case 0: // Crossing, one over the other.
      return { x: mid + Math.sin(t) * swing * side, y: row };
    case 1: // Round and round each other.
      return { x: mid + Math.cos(t) * swing * side, y: 540 + Math.sin(t) * 120 * side };
    case 3: {
      // Figures of eight, a quarter apart.
      const f = t + (n * Math.PI) / 2;
      return { x: mid + Math.sin(f) * swing, y: 540 + Math.sin(f * 2) * 110 };
    }
    default: // Side to side at one speed, bobbing.
      return { x: mid + (Math.asin(Math.sin(t * 1.3)) / (Math.PI / 2)) * swing * side, y: row + Math.sin(a * 1.6) * 35 };
  }
}

/** Where a slingshot's pointing, as speeds. */
export const throwOf = (angle: number, power: number) => ({ vx: Math.sin(angle) * power * MAX_SPEED, vy: -Math.cos(angle) * power * MAX_SPEED });

export interface TossWorld {
  /** Everyone's slingshot, in order along the bottom. */
  slings: { playerId: string; color: string; angle: number; power: number; ready: boolean }[];
  balls: { id: number; x: number; y: number; who: number }[];
  tubs: { x: number; y: number; owner: number | null; /** Whose balls are in it. */ inside: number[]; tips: number }[];
  /** The last few things to make a fuss about. */
  events: TossEvent[];
}

export interface TossEvent {
  id: number;
  kind: 'in' | 'tip' | 'clack';
  x: number;
  y: number;
  who: number;
  points: number;
}

export type TossHostView = ArenaHostView<TossWorld>;
export interface TossPlayerState {
  /** Where their slingshot is in the line, and how many there are. */
  place: number;
  players: number;
  score: number;
  /** Balls that have gone in, so the phone can buzz. */
  scored: number;
}
export type TossPlayerView = ArenaPlayerView<TossPlayerState>;

/** `angle` is from straight up, right being positive (radians); `power` is 0 to 1. */
export type TossInput = { type: 'aim' | 'fire'; angle: number; power: number };
