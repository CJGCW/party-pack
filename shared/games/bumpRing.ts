import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { GameInfo } from '../protocol';

export const BUMP_RING: GameInfo = {
  id: 'bump-ring',
  name: 'Bump Ring',
  description: 'Everyone balances on a ball on a round platform. Tilt your phone to roll and bounce your rivals off. The faster you hit, the farther they fly. The platform might be plain, icy in the middle or full of rocky bumps. Late on, the edge starts to crumble. Last one on wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Last one on the platform wins.' }],
};

// A shared arena game (see shared/arena.ts), scored by survival: the round ends when only one is
// left on, or after a minute, when anyone still on shares the win. The world's a 1000 × 1000
// square with the platform in the middle.

export const ROUND_MS = 60_000;
export const TICK_HZ = 30;
export const WORLD = 1000;
export const CENTER = WORLD / 2;
/** The platform's radius: this until CRUMBLE_AT_MS, then crumbling to MIN_RADIUS at the end, so somebody wins. */
export const RADIUS = 440;
export const MIN_RADIUS = 50;
export const CRUMBLE_AT_MS = 40_000;
export const BALL_R = 42;
/** A full tilt pushes this hard (units/s²), and rolling slows by this share a second. */
export const ACCEL = 570;
export const FRICTION = 1.22;
/** Nobody's knocked faster than this. */
export const MAX_SPEED = 555;
/** A bump: each ball leaves with this much of the other's speed, less this much of its own. */
export const BUMP_GIVE = 1.1;
export const BUMP_KEEP = 0.4;
/** Tilt this small counts as level. */
export const DEAD_ZONE = 0.06;

/** The platform's radius `ms` into the round. */
export function radiusAt(ms: number) {
  const k = Math.max(0, Math.min(1, (ms - CRUMBLE_AT_MS) / (ROUND_MS - CRUMBLE_AT_MS)));
  return RADIUS + (MIN_RADIUS - RADIUS) * k;
}

/** What the platform's like this round. */
export type Surface = 'plain' | 'ice' | 'rocks';
export const SURFACES: Surface[] = ['plain', 'ice', 'rocks'];
/** The icy middle: hardly any grip, so tilting does half as much and nothing slows you. */
export const ICE_R = 250;
export const ICE_ACCEL = 0.5;
export const ICE_FRICTION = 0.06;
/** The rocky bumps: rolling up one slows you, and it rolls you back down. */
export const ROCK_R = 82;
export const ROCK_H = 34;
export const ROCK_PUSH = 3_000;
export const ROCKS: { x: number; y: number }[] = [
  { x: CENTER, y: CENTER },
  ...Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    return { x: CENTER + Math.cos(a) * 188, y: CENTER + Math.sin(a) * 188 };
  }),
];

/** Whether there's still platform under a rock (once there isn't, it's gone too). */
export const rockStands = (rock: { x: number; y: number }, radius: number) => Math.hypot(rock.x - CENTER, rock.y - CENTER) + ROCK_R <= radius;

/** The rock a point's on, if any (with the platform this big): how far up it the point is, and how hard and which way it rolls you off. */
export function rockAt(x: number, y: number, radius: number) {
  for (const rock of ROCKS) {
    if (!rockStands(rock, radius)) continue;
    const [dx, dy] = [x - rock.x, y - rock.y];
    const d = Math.hypot(dx, dy);
    if (d >= ROCK_R) continue;
    const slope = ((ROCK_H * Math.PI) / (2 * ROCK_R)) * Math.sin((Math.PI * d) / ROCK_R);
    const push = ROCK_PUSH * (1 - 1 / Math.hypot(1, slope));
    return { height: (ROCK_H * (1 + Math.cos((Math.PI * d) / ROCK_R))) / 2, ax: d ? (dx / d) * push : 0, ay: d ? (dy / d) * push : 0 };
  }
  return null;
}

// ---- Views ---------------------------------------------------------------------------------

export interface BallView {
  playerId: string;
  color: string;
  x: number;
  y: number;
  /** How fast it's going (units/s): once it's off, how it left. */
  vx: number;
  vy: number;
  on: boolean;
}

export interface RingWorld {
  surface: Surface;
  radius: number;
  balls: BallView[];
  /** How many bumps there have been, and where the last one was and how hard (0 to 1). */
  bumps: number;
  bump: { x: number; y: number; force: number } | null;
}

export type RingHostView = ArenaHostView<RingWorld>;
export type RingPlayerView = ArenaPlayerView<{ surface: Surface; bumps: number }>;
