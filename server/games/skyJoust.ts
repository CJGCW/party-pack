import {
  AIR_DRAG,
  BODY_HALF,
  BODY_UP,
  BOUNCE_SPEED,
  CLASH_MARGIN,
  FLAP_SPEED,
  GRAVITY,
  LAVA_Y,
  LEDGES,
  LEDGE_H,
  LIVES,
  MAX_VX,
  RESPAWN_MS,
  RIDER_R,
  ROUND_MS,
  SAFE_MS,
  SKY_JOUST,
  SPAWN_LEDGES,
  STEER_ACCEL,
  TICK_HZ,
  WORLD_W,
  type JoustInput,
  type JoustPlayerState,
  type JoustWorld,
} from '../../shared/games/skyJoust';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

/** Everyone moves in this many small steps a tick, so a clash is judged as they first touch and nobody skips through a ledge. */
const SUBSTEPS = 4;
/** Coming back, you want a ledge with nobody this near. */
const SPAWN_ROOM = 220;

export interface Jouster {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  steer: number;
  lives: number;
  /** Down (lost a life) until this time; safe from clashes until this time (ms into the round). */
  downUntil: number;
  safeUntil: number;
  flaps: number;
  knocks: number;
  spawn: number;
  /** Knocked down and due back on a ledge once `downUntil` has passed. */
  returning: boolean;
}

export interface Cave {
  riders: Jouster[];
  /** Pairs touching since their last clash (by id), who can't clash again till they've come apart. */
  touching: Set<string>;
  /** Counts up with each level bounce (for its sound). */
  bounces: number;
}

/** Puts a rider on top of their spawn ledge, standing still. */
function place(j: Jouster) {
  const [left, top, width] = LEDGES[SPAWN_LEDGES[j.spawn % SPAWN_LEDGES.length]];
  j.x = left + width / 2;
  j.y = top - RIDER_R;
  j.vx = j.vy = 0;
}

/** How far it is from `a` to `b`, the short way round the cave. */
export function across(a: number, b: number) {
  const d = (((b - a) % WORLD_W) + WORLD_W) % WORLD_W;
  return d > WORLD_W / 2 ? d - WORLD_W : d;
}

export function newCave(playerIds: string[]): Cave {
  return {
    touching: new Set(),
    bounces: 0,
    riders: playerIds.map((playerId, i) => {
      const j: Jouster = { playerId, x: 0, y: 0, vx: 0, vy: 0, steer: 0, lives: LIVES, downUntil: 0, safeUntil: 0, flaps: 0, knocks: 0, spawn: i, returning: false };
      place(j);
      return j;
    }),
  };
}

export function flap(j: Jouster) {
  j.vy = Math.min(j.vy - FLAP_SPEED * 0.6, -FLAP_SPEED);
  j.flaps++;
}

/** Loses a life: down for a moment, then back on a ledge (unless that was the last). Returns true if they're out. */
function knockDown(j: Jouster, ms: number) {
  j.lives--;
  j.downUntil = ms + RESPAWN_MS;
  j.safeUntil = ms + RESPAWN_MS + SAFE_MS;
  j.spawn += 3;
  j.returning = true;
  return j.lives <= 0;
}

/** Back from being knocked down: on the next ledge round with nobody on or near it. */
function comeBack(j: Jouster, others: Jouster[]) {
  j.returning = false;
  for (let k = 0; k < SPAWN_LEDGES.length; k++, j.spawn++) {
    place(j);
    if (others.every((o) => o === j || Math.hypot(across(o.x, j.x), o.y - j.y) > SPAWN_ROOM)) return;
  }
  place(j);
}

/** Keeps a rider out of the ledges, having come from (`px`, `py`): landing on top, bumping underneath, stopping at the ends. */
function hitLedges(j: Jouster, px: number, py: number, h: number) {
  for (const [left, top, width] of LEDGES) {
    const middle = left + width / 2;
    const dx = across(middle, j.x);
    const reach = width / 2 + BODY_HALF;
    const bottom = top + LEDGE_H;
    if (Math.abs(dx) >= reach || j.y + RIDER_R <= top || j.y - BODY_UP >= bottom) continue;
    if (py + RIDER_R <= top + 0.01) {
      j.y = top - RIDER_R;
      j.vy = 0;
      // The ground slows them down.
      j.vx *= Math.exp(-5 * h);
    } else if (py - BODY_UP >= bottom - 0.01) {
      j.y = bottom + BODY_UP;
      j.vy = Math.max(j.vy, 60);
    } else {
      // Ledges at the cave's edges join up, so there's no end to stop at there.
      const side = Math.sign(across(middle, px)) || 1;
      const end = middle + side * (width / 2 + 1);
      if (LEDGES.some(([l, t, w]) => t === top && Math.abs(across(l + w / 2, end)) < w / 2)) continue;
      j.x = (((middle + side * reach) % WORLD_W) + WORLD_W) % WORLD_W;
      if (j.vx * side < 0) j.vx *= -0.3;
    }
  }
}

/** Settles any clashes: the higher rider knocks the lower one down; level ones bounce apart. */
function clash(c: Cave, flying: Jouster[], ms: number, out: string[]) {
  const up = flying.filter((j) => j.lives > 0 && ms >= j.downUntil);
  for (let i = 0; i < up.length; i++) {
    for (let k = i + 1; k < up.length; k++) {
      const a = up[i];
      const b = up[k];
      if (ms < a.downUntil || ms < b.downUntil) continue;
      const pair = `${a.playerId}|${b.playerId}`;
      const dx = across(a.x, b.x);
      const dy = b.y - a.y;
      const inX = BODY_HALF * 2 - Math.abs(dx);
      const inY = BODY_UP + RIDER_R - Math.abs(dy);
      if (inX <= 0 || inY <= 0) {
        // A little way clear before they can clash again.
        if (inX < -6 || inY < -6) c.touching.delete(pair);
        continue;
      }
      if (c.touching.has(pair)) continue;
      // Someone who's just come back can't be hurt, or hurt anyone: they pass through each other.
      if (ms < a.safeUntil || ms < b.safeUntil) continue;
      c.touching.add(pair);
      if (Math.abs(dy) > CLASH_MARGIN) {
        const [winner, loser] = dy > 0 ? [a, b] : [b, a];
        winner.knocks++;
        winner.vy = -FLAP_SPEED * 0.6;
        if (knockDown(loser, ms)) out.push(loser.playerId);
        c.touching.delete(pair);
        continue;
      }
      const push = dx >= 0 ? 1 : -1;
      c.bounces++;
      [a.vx, b.vx] = [-push * BOUNCE_SPEED, push * BOUNCE_SPEED];
      a.vy = Math.min(a.vy, -120);
      b.vy = Math.min(b.vy, -120);
      // Apart straight away, so they don't stick.
      a.x = (((a.x - (push * inX) / 2) % WORLD_W) + WORLD_W) % WORLD_W;
      b.x = (((b.x + (push * inX) / 2) % WORLD_W) + WORLD_W) % WORLD_W;
    }
  }
}

/** Moves everyone on by `dt` seconds, `ms` into the round. Returns those who lost their last life. */
export function fly(c: Cave, dt: number, ms: number): string[] {
  const out: string[] = [];
  const flying = c.riders.filter((j) => j.lives > 0);
  const h = dt / SUBSTEPS;
  for (let step = 0; step < SUBSTEPS; step++) {
    for (const j of flying) {
      if (j.lives <= 0 || ms < j.downUntil) continue;
      if (j.returning) comeBack(j, flying.filter((o) => o.lives > 0 && ms >= o.downUntil && !o.returning));
      const [px, py] = [j.x, j.y];
      j.vx = Math.max(-MAX_VX, Math.min(MAX_VX, (j.vx + Math.max(-1, Math.min(1, j.steer * 2)) * STEER_ACCEL * h) * Math.exp(-AIR_DRAG * h)));
      j.vy += GRAVITY * h;
      j.x = (((j.x + j.vx * h) % WORLD_W) + WORLD_W) % WORLD_W;
      j.y += j.vy * h;
      if (j.y < BODY_UP) [j.y, j.vy] = [BODY_UP, Math.abs(j.vy) * 0.3];
      hitLedges(j, px, py, h);
      if (j.y + RIDER_R > LAVA_Y && knockDown(j, ms)) out.push(j.playerId);
    }
    clash(c, flying, ms, out);
  }
  return out;
}

class SkyJoust extends ArenaGame<Cave, JoustWorld, JoustPlayerState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'survival', tickHz: TICK_HZ, hostEveryTicks: 2, lastOneStanding: true });
  }

  protected newWorld(_seed: number, playerIds: string[]) {
    return newCave(playerIds);
  }

  protected stepWorld(c: Cave, dt: number, roundMs: number) {
    return fly(c, dt, roundMs);
  }

  protected worldInput(c: Cave, playerId: string, raw: unknown) {
    const input = raw as JoustInput;
    const j = c.riders.find((o) => o.playerId === playerId);
    if (!j) return false;
    if (input.type === 'steer' && Number.isFinite(input.angle)) j.steer = input.angle;
    else if (input.type === 'flap' && this.phase === 'play' && this.roundMs() >= j.downUntil) flap(j);
    return false;
  }

  protected score(c: Cave, playerId: string) {
    return c.riders.find((j) => j.playerId === playerId)?.knocks ?? 0;
  }

  protected hostState(c: Cave): JoustWorld {
    const ms = this.roundMs();
    return {
      bounces: c.bounces,
      riders: c.riders.map((j) => ({
        playerId: j.playerId,
        color: this.ctx.players().find((p) => p.id === j.playerId)?.color ?? '#fff',
        x: Math.round(j.x),
        y: Math.round(j.y),
        vx: Math.round(j.vx),
        lives: j.lives,
        down: ms < j.downUntil || j.lives <= 0,
        safe: ms < j.safeUntil,
        flaps: j.flaps,
        knocks: j.knocks,
      })),
    };
  }

  protected playerState(c: Cave, playerId: string): JoustPlayerState {
    const j = c.riders.find((o) => o.playerId === playerId);
    return { lives: j?.lives ?? 0, knocks: j?.knocks ?? 0 };
  }
}

export const skyJoust: MiniGameDefinition = {
  info: SKY_JOUST,
  create: (ctx, _modeId, options) => new SkyJoust(ctx, options.puzzles),
};
