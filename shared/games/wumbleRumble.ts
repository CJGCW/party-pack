import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { Traits } from '../critters';
import type { GameInfo } from '../protocol';

export const WUMBLE_RUMBLE: GameInfo = {
  id: 'wumble-rumble',
  name: 'Wumble Rumble',
  description:
    'Two players, one long table, five balls each. Tap a ball on your side and your Wumble (or robot) runs over and rolls it at the other end. Tap an empty spot to run there and dodge: balls bounce off each other, and one that hits you leaves you dizzy. When time’s up, whoever has fewer balls on their side wins, and if all ten end up on yours, you lose on the spot.',
  minPlayers: 2,
  maxPlayers: 2,
  modes: [
    { id: 'standard', name: 'Standard', description: 'Three rounds, 30 seconds each.' },
    { id: 'quick', name: 'Quick', description: 'One round.' },
  ],
};

// A shared arena game (see shared/arena.ts) for two. The table's laid out as player 0 sees it: x runs
// 0 to TABLE_W from their left, y from their end (0) to the other's (TABLE_L). Player 1's phone turns
// it round (see `turned`), so each player's own end is always the near one.

export const ROUND_MS = 30_000;
export const TICK_HZ = 30;
export const TABLE_W = 1000;
export const TABLE_L = 1300;
export const BALLS = 10;
export const BALL_R = 42;

/** Balls come to rest along each end where they come in, this far from the sides at least and nudged off any that are already there. */
export const END_PAD = 40;
/** How far apart to leave them: the most there's room for nearby. (The last always fits all ten.) */
export const APART = [BALL_R * 2, 66, 50];
/** Where each side's five start. */
export const START_X = [132, 316, 500, 684, 868];

/** How fast they run, and balls roll down the table (units/s): the table's 1.7 seconds wide and 1.5 long. */
export const RUN_SPEED = 590;
export const ROLL_SPEED = TABLE_L / 1.5;
/** Picking a ball up, and how long after letting go before they can move. */
export const LIFT_MS = 220;
export const THROW_MS = 160;
/** A ball that comes in this close to the middle of someone hits them. */
export const HIT_HALF = 72;
export const DIZZY_MS = 2_700;
/** After being dizzy, they can't be hit again for this long. */
export const SAFE_MS = 900;
/** Balls that meet bounce off each other, and go between these times as fast as a throw afterwards. */
export const SLOWEST = 0.6;
export const FASTEST = 1.5;
/** However they bounce, at least this much of a ball's speed is along the table, so it always gets to an end. */
export const ALONG = 0.38;

/** Who's at an end: a Wumble at player 0's, a robot at player 1's, a new pair each round. */
export function fighterArt(side: number, round: number): { kind: 'w' | 'b'; traits: Traits } {
  const n = (round - 1) % 5;
  return side === 0 ? { kind: 'w', traits: [n, (n * 2) % 5, (n * 3 + 1) % 5, (n + 3) % 5] } : { kind: 'b', traits: [(n * 2 + 3) % 5, (n + 1) % 5, n, (n * 2 + 1) % 5] };
}

/** How a table's drawn: a trapezium, narrower at the far end. */
export interface TableView {
  middle: number;
  nearY: number;
  farY: number;
  nearW: number;
  farW: number;
}

/** Where a spot on the table is in a view of it from player 0's end, and how many pixels a unit is there. */
export function onTable(v: TableView, x: number, y: number) {
  const ratio = v.nearW / v.farW;
  // Things get smaller with distance as they would: by one over it.
  const s = 1 / (1 + (y / TABLE_L) * (ratio - 1));
  const far = 1 / ratio;
  const scale = (v.nearW / TABLE_W) * s;
  return { x: v.middle + (x - TABLE_W / 2) * scale, y: v.farY + ((v.nearY - v.farY) * (s - far)) / (1 - far), scale };
}

// ---- Input (phone → server) -------------------------------------------------------------------

/** Tap a ball to fetch and roll it, or a spot along your end (x as you see it) to run there. */
export type RumbleInput = { type: 'ball'; id: number } | { type: 'go'; x: number };

// ---- Views (server → screens) -----------------------------------------------------------------

export interface FighterView {
  x: number;
  /** What they're up to: a ball held up (just before it's rolled) or let go of. */
  doing: 'stand' | 'run' | 'lift' | 'throw' | 'dizzy';
  safe: boolean;
}

export interface BallView {
  id: number;
  x: number;
  y: number;
  /** Lying at an end, being held, or rolling. */
  at: 'rest' | 'held' | 'roll';
  /** The end it's at or on its way to: 0 the near one in this view of the table, 1 the far one. */
  end: 0 | 1;
}

export interface RumbleWorld {
  fighters: (FighterView & { playerId: string; color: string; name: string })[];
  balls: BallView[];
  /** These count up as things happen (for effects and sounds). */
  throws: number;
  hits: number;
  clacks: number;
  /** Where the last hit and the last clack were. */
  hitAt: { x: number; y: number } | null;
  clackAt: { x: number; y: number } | null;
}

/** Your end of the table, turned so it's the near one. */
export interface RumblePlayerState {
  /** Which end: 0 the Wumble's, 1 the robot's. */
  side: number;
  me: FighterView;
  them: FighterView;
  themName: string;
  themColor: string;
  balls: BallView[];
  /** The ball your fighter's on the way to, or null. */
  target: number | null;
}

export type RumbleHostView = ArenaHostView<RumbleWorld>;
export type RumblePlayerView = ArenaPlayerView<RumblePlayerState>;
