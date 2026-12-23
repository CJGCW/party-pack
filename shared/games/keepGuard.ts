import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { GameInfo } from '../protocol';

export const KEEP_GUARD: GameInfo = {
  id: 'keep-guard',
  name: 'Keep Guard',
  description: 'Everyone has a keep against a wall of the arena, ringed by bricks, with a shield to swing round it. Turn your phone to move the shield and bat the balls away, or hold CATCH to catch one and let go to fire it at a rival. A ball that reaches your keep knocks you out. More balls join as time goes on. Last keep standing wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Last keep standing wins.' }],
};

// A shared arena game (see shared/arena.ts), scored by survival. The arena's a rectangle filling the
// TV; the keeps sit along its walls, never in a corner, so each has the same half circle to guard.
// Each keep's laid out in its own polar coordinates: angle 0 points into the arena, ±90° along its wall.

export const ROUND_MS = 90_000;
export const TICK_HZ = 30;
export const WORLD_W = 1440;
export const WORLD_H = 900;
/** The walls are this far in from the edge of the world. */
export const WALL = 20;
export const BALL_R = 12;
/** The keep (hit it and you're out), the two rings of bricks round it, and where the shield swings. */
export const CORE_R = 46;
export const BRICK_RINGS: [number, number][] = [
  [64, 90],
  [90, 116],
];
export const BRICKS_PER_RING = 7;
export const SHIELD_R = 150;
/** Half the shield's width (radians), and how far either way it can swing. */
export const SHIELD_HALF = 0.28;
export const SHIELD_SWING = Math.PI / 2 - 0.2;
/** A fallen keep's left as a mound of rubble this big, which balls bounce off. */
export const RUBBLE_R = 116;
/** Balls start at BALL_SPEED and speed up by this much a second, to MAX_BALL_SPEED. */
export const BALL_SPEED = 470;
export const BALL_SPEEDUP = 5;
export const MAX_BALL_SPEED = 800;
/** When each ball comes in (ms into the round). */
export const BALL_TIMES = [0, 15_000, 30_000, 45_000, 60_000];
/** A caught ball stays on the shield this long at most, then it goes anyway. */
export const CATCH_HOLD_MS = 3_000;
/** Full steering is this far round (radians). */
export const STEER_FULL = 1.1;

type Side = 'left' | 'right' | 'top' | 'bottom';
/** Which walls the keeps are on, and how far along, for each number of players: spread out, and the same both sides where they can be. */
const LAYOUTS: [Side, number][][] = [
  [],
  [['left', 1 / 2]],
  [['left', 1 / 2], ['right', 1 / 2]],
  [['top', 1 / 5], ['top', 4 / 5], ['bottom', 1 / 2]],
  [['top', 1 / 4], ['top', 3 / 4], ['bottom', 3 / 4], ['bottom', 1 / 4]],
  [['left', 1 / 2], ['top', 2 / 5], ['top', 4 / 5], ['bottom', 4 / 5], ['bottom', 2 / 5]],
  [['left', 1 / 2], ['top', 1 / 3], ['top', 2 / 3], ['right', 1 / 2], ['bottom', 2 / 3], ['bottom', 1 / 3]],
  [['left', 1 / 2], ['top', 1 / 3], ['top', 2 / 3], ['right', 1 / 2], ['bottom', 3 / 4], ['bottom', 1 / 2], ['bottom', 1 / 4]],
  [['left', 1 / 2], ['top', 1 / 4], ['top', 1 / 2], ['top', 3 / 4], ['right', 1 / 2], ['bottom', 3 / 4], ['bottom', 1 / 2], ['bottom', 1 / 4]],
];
const FACING: Record<Side, number> = { left: 0, top: Math.PI / 2, right: Math.PI, bottom: -Math.PI / 2 };

const spotFor = (i: number, n: number) => LAYOUTS[Math.min(n, LAYOUTS.length - 1)][i];

/** The middle of keep `i` of `n`, on its wall. */
export function keepCenter(i: number, n: number) {
  const [side, along] = spotFor(i, n);
  if (side === 'left' || side === 'right') return { x: side === 'left' ? WALL : WORLD_W - WALL, y: WORLD_H * along };
  return { x: WORLD_W * along, y: side === 'top' ? WALL : WORLD_H - WALL };
}

/** A keep's "into the arena" direction (radians, screen angle). */
export const keepFacing = (i: number, n: number) => FACING[spotFor(i, n)[0]];

// ---- Views ---------------------------------------------------------------------------------

export interface KeepView {
  playerId: string;
  color: string;
  /** The shield's angle from the keep's facing (radians). */
  shield: number;
  /** Bricks standing, ring by ring ('1' standing, '0' gone). */
  bricks: string;
  alive: boolean;
}

export interface GuardWorld {
  keeps: KeepView[];
  balls: { id: number; x: number; y: number; hot: boolean }[];
  /** Counts up with each ball batted off a shield, and each off a wall (for their sounds). */
  bats: number;
  bounces: number;
}

export interface GuardPlayerState {
  bricks: number;
  balls: number;
  /** Got a ball on the shield. */
  holding: boolean;
}

export type GuardHostView = ArenaHostView<GuardWorld>;
export type GuardPlayerView = ArenaPlayerView<GuardPlayerState>;

export type GuardInput = { type: 'steer'; angle: number } | { type: 'catch'; held: boolean };
