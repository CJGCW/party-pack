import {
  ACCEL,
  BALL_R,
  BUMP_GIVE,
  BUMP_KEEP,
  BUMP_RING,
  CENTER,
  DEAD_ZONE,
  FRICTION,
  ICE_ACCEL,
  ICE_FRICTION,
  ICE_R,
  MAX_SPEED,
  ROUND_MS,
  SURFACES,
  TICK_HZ,
  radiusAt,
  rockAt,
  type RingWorld,
  type Surface,
} from '../../shared/games/bumpRing';
import type { TiltInput } from '../../shared/games/tileTilt';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

export interface Ball {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: { x: number; y: number };
  on: boolean;
  /** Bumps this ball's been in (its phone buzzes for each). */
  bumps: number;
}

export interface Ring {
  surface: Surface;
  radius: number;
  balls: Ball[];
  bumps: number;
  bump: RingWorld['bump'];
}

/** Everyone round a circle, well out toward the edge. */
export function newRing(playerIds: string[], surface: Surface = 'plain'): Ring {
  const n = playerIds.length;
  return {
    surface,
    radius: radiusAt(0),
    balls: playerIds.map((playerId, i) => {
      const a = (i / n) * Math.PI * 2 + Math.PI / 4;
      return { playerId, x: CENTER + Math.cos(a) * 340, y: CENTER + Math.sin(a) * 340, vx: 0, vy: 0, tilt: { x: 0, y: 0 }, on: true, bumps: 0 };
    }),
    bumps: 0,
    bump: null,
  };
}

/** Rolls everyone on by `dt` seconds, `roundMs` into the round. Returns those who fell off. */
export function roll(w: Ring, dt: number, roundMs: number): string[] {
  w.radius = radiusAt(roundMs);
  const balls = w.balls.filter((b) => b.on);
  const dead = (v: number) => (Math.abs(v) < DEAD_ZONE ? 0 : v);
  for (const b of balls) {
    const icy = w.surface === 'ice' && Math.hypot(b.x - CENTER, b.y - CENTER) < ICE_R;
    const tx = dead(b.tilt.x);
    const ty = dead(b.tilt.y);
    // Tipping toward a corner doesn't push harder than tipping straight.
    const push = ((icy ? ICE_ACCEL : 1) * ACCEL * dt) / Math.max(1, Math.hypot(tx, ty));
    const keep = Math.exp(-(icy ? ICE_FRICTION : FRICTION) * dt);
    b.vx = (b.vx + tx * push) * keep;
    b.vy = (b.vy + ty * push) * keep;
    const rock = w.surface === 'rocks' ? rockAt(b.x, b.y, w.radius) : null;
    if (rock) {
      b.vx += rock.ax * dt;
      b.vy += rock.ay * dt;
    }
    limit(b);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  // Bumps: balls that meet swap speeds, with extra, and lose some of their own. So the faster you
  // hit someone the farther they fly, you bounce back a bit, and head on you both do.
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      if (d >= BALL_R * 2) continue;
      const nx = (b.x - a.x) / d;
      const ny = (b.y - a.y) / d;
      const overlap = (BALL_R * 2 - d) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (closing <= 0) continue;
      const [avx, avy] = [a.vx, a.vy];
      a.vx = b.vx * BUMP_GIVE - avx * BUMP_KEEP;
      a.vy = b.vy * BUMP_GIVE - avy * BUMP_KEEP;
      b.vx = avx * BUMP_GIVE - b.vx * BUMP_KEEP;
      b.vy = avy * BUMP_GIVE - b.vy * BUMP_KEEP;
      limit(a);
      limit(b);
      // Two resting against each other aren't bumping.
      if (closing < 40) continue;
      a.bumps++;
      b.bumps++;
      w.bumps++;
      w.bump = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), force: Math.min(1, Math.round((closing / MAX_SPEED) * 100) / 100) };
    }
  }
  // Off the edge: the ball's middle past the platform's edge.
  const fell: string[] = [];
  for (const b of balls) {
    if (Math.hypot(b.x - CENTER, b.y - CENTER) <= w.radius) continue;
    b.on = false;
    fell.push(b.playerId);
  }
  return fell;
}

function limit(b: Ball) {
  const speed = Math.hypot(b.vx, b.vy);
  if (speed <= MAX_SPEED) return;
  b.vx *= MAX_SPEED / speed;
  b.vy *= MAX_SPEED / speed;
}

type Phone = { surface: Surface; bumps: number };

class BumpRing extends ArenaGame<Ring, RingWorld, Phone> {
  /** The first round's platform is picked at random; the rounds after take turns. */
  private first = -1;

  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'survival', tickHz: TICK_HZ, hostEveryTicks: 2, lastOneStanding: true });
  }

  protected newWorld(seed: number, playerIds: string[]) {
    if (this.first < 0) this.first = seed % SURFACES.length;
    return newRing(playerIds, SURFACES[(this.first + this.puzzleIndex) % SURFACES.length]);
  }

  protected stepWorld(w: Ring, dt: number, roundMs: number) {
    return roll(w, dt, roundMs);
  }

  protected worldInput(w: Ring, playerId: string, raw: unknown) {
    const input = raw as TiltInput;
    const b = w.balls.find((o) => o.playerId === playerId);
    if (!b || input.type !== 'tilt' || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return false;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    b.tilt = { x: clamp(input.x), y: clamp(input.y) };
    return false;
  }

  protected hostState(w: Ring): RingWorld {
    return {
      surface: w.surface,
      radius: Math.round(w.radius),
      balls: w.balls.map((b) => ({
        playerId: b.playerId,
        color: this.ctx.players().find((p) => p.id === b.playerId)?.color ?? '#ffffff',
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        on: b.on,
      })),
      bumps: w.bumps,
      bump: w.bump,
    };
  }

  protected playerState(w: Ring, playerId: string): Phone {
    return { surface: w.surface, bumps: w.balls.find((b) => b.playerId === playerId)?.bumps ?? 0 };
  }
}

export const bumpRing: MiniGameDefinition = {
  info: BUMP_RING,
  create: (ctx, _modeId, options) => new BumpRing(ctx, options.puzzles),
};
