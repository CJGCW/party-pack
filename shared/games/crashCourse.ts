import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { GameInfo } from '../protocol';

export const CRASH_COURSE: GameInfo = {
  id: 'crash-course',
  name: 'Crash Course',
  description:
    'Two cars, one track, and you’re driving at each other. Dots in your color are only yours. The stars in the innermost ring are worth double, go to whoever gets there first, and come back when they’re gone. The lanes only join at the four gaps: press OUT or IN before one to change lanes there, and hold GAS to speed up. Hit each other and you both blow up; the third crash ends the round.',
  minPlayers: 2,
  maxPlayers: 2,
  modes: [
    { id: 'standard', name: 'Standard', description: 'Three rounds, up to 45 seconds each.' },
    { id: 'quick', name: 'Quick', description: 'One round.' },
  ],
};

// A shared arena game (see shared/arena.ts) for two. The track's four lanes, one inside another, with
// walls between them. The walls are open at the middle of each side (the gaps), which is the only
// place to change lanes. Player 0 drives clockwise; player 1's a mirror image, so they go anticlockwise.

export const ROUND_MS = 45_000;
export const TICK_HZ = 30;
export const WORLD_W = 1500;
export const WORLD_H = 935;
export const LANES = 4;
export const LANE_W = 84;
/** Half the outer lane's size, along the middle of the lane, and how round its corners are. */
const HALF = { x: 698, y: 415 };
export const CORNER = 38;
/** The gaps reach this far either side of the middle of each side of the track. */
export const GAP = 122;

/** How fast they drive (units/s), and with their foot down. */
export const SPEED = 470;
export const GAS_SPEED = 790;
/** How long one lane over takes. There's time for two in a gap at a normal speed, and one with your foot down. */
export const SWITCH_MS = 170;
/** Cars this close crash. */
export const CRASH_DIST = 62;
/** How near a dot they collect it. */
export const REACH = 36;
/** How long a crash puts a car out, and how long after that it can't crash again. */
export const WRECK_MS = 1_500;
export const SAFE_MS = 900;
/** How many cars each has. They only ever lose them together, so the last crash ends the round. */
export const LIVES = 3;
/** What a dot of your own is worth, and a shared one. */
export const OWN_WORTH = 1;
export const SHARED_WORTH = 2;
/** How long after the last of the shared ones goes they all come back. */
export const REFILL_MS = 4_000;

/** Half the size of a lane (0 is the outside one; between two while changing). */
export const halfOf = (lane: number) => ({ x: HALF.x - lane * LANE_W, y: HALF.y - lane * LANE_W });
/** How far it is along a lane from the middle of one gap to the middle of the next. */
export const quarterOf = (lane: number) => {
  const h = halfOf(lane);
  return h.x + h.y - 2 * CORNER + (Math.PI / 2) * CORNER;
};

/**
 * Where a car is: `u` along a lane, clockwise, from the middle of gap `k` (0 top, 1 right, 2 bottom,
 * 3 left), and which way it's facing (radians, 0 is right).
 */
export function trackAt(lane: number, k: number, u: number) {
  const h = halfOf(lane);
  // As if it started at the top; the others are the same, turned.
  const [a, b] = k % 2 ? [h.y, h.x] : [h.x, h.y];
  const along = a - CORNER;
  let x: number;
  let y: number;
  let angle: number;
  if (u <= along) [x, y, angle] = [u, -b, 0];
  else if (u <= along + (Math.PI / 2) * CORNER) {
    angle = (u - along) / CORNER;
    [x, y] = [along + Math.sin(angle) * CORNER, -b + CORNER - Math.cos(angle) * CORNER];
  } else [x, y, angle] = [a, -b + CORNER + (u - along - (Math.PI / 2) * CORNER), Math.PI / 2];
  for (let i = 0; i < k % 4; i++) [x, y] = [-y, x];
  return { x: WORLD_W / 2 + x, y: WORLD_H / 2 + y, angle: angle + ((k % 4) * Math.PI) / 2 };
}

export interface Dot {
  x: number;
  y: number;
  /** Which stretch it's in: a lane, between gap `k` and the next. */
  lane: number;
  k: number;
}

/** The dots: evenly along each lane between the gaps, the same each side. */
export const DOTS: Dot[] = Array.from({ length: LANES }, (_, lane) => {
  const from = GAP + 34;
  const length = quarterOf(lane) - from * 2;
  const n = Math.round(length / 82);
  return [0, 1, 2, 3].flatMap((k) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const { x, y } = trackAt(lane, k, from + (i * length) / n);
      return { x: Math.round(x), y: Math.round(y), lane, k };
    }),
  );
}).flat();

/** Whose dot it is: player 0's, player 1's or anyone's. */
export type DotKind = '0' | '1' | 's';

// ---- Input (phone → server) -------------------------------------------------------------------

/** Change lanes at the next gap (1 in, -1 out; another adds to it), or the pedal going down or up. */
export type CrashInput = { type: 'lane'; by: 1 | -1 } | { type: 'gas'; on: boolean };

// ---- Views (server → screens) -----------------------------------------------------------------

export interface CarView {
  x: number;
  y: number;
  /** Which way it's facing (radians, 0 is right). */
  angle: number;
  lane: number;
  /** Lanes still to move over: above 0 in, below 0 out. */
  next: number;
  gas: boolean;
  /** Blown up, and not back yet. */
  wrecked: boolean;
  safe: boolean;
}

export interface RacerView extends CarView {
  score: number;
}

export interface CrashWorld {
  cars: (RacerView & { playerId: string; color: string; name: string })[];
  /** Whose each of DOTS is, a DotKind each; and which are still there, a '1' or '0' each. */
  kinds: string;
  dots: string;
  /** These count up: crashes, lanes changed, and times the stars came back. */
  crashes: number;
  switches: number;
  refills: number;
  crashAt: { x: number; y: number } | null;
}

export interface CrashPlayerState {
  /** Which car's yours: 0 or 1. */
  side: 0 | 1;
  me: RacerView;
  them: RacerView;
  themName: string;
  themColor: string;
  crashes: number;
  kinds: string;
  dots: string;
}

export type CrashHostView = ArenaHostView<CrashWorld>;
export type CrashPlayerView = ArenaPlayerView<CrashPlayerState>;
