import {
  BALL_R,
  GRAVITY,
  MAX_LEAN,
  MIN_PULL,
  OPENING,
  POINTS,
  RELOAD_MS,
  RIM,
  ROUND_MS,
  SLING_Y,
  TICK_HZ,
  TIP,
  TUB_TOSS,
  WORLD_H,
  WORLD_W,
  slingX,
  throwOf,
  tubAt,
  tubsFor,
  type TossEvent,
  type TossInput,
  type TossPlayerState,
  type TossWorld,
  type TubSpec,
} from '../../shared/games/tubToss';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

/** Steps to a tick (more if it's late): enough that nothing jumps over a rim or through another ball. */
const STEPS = 4;
/** The most to move on by in one tick, in seconds. */
const MOST_DT = 0.5;
/** How lively balls are off each other, and off a rim. */
const BOUNCE = 0.9;
const RIM_BOUNCE = 0.55;

interface Ball {
  id: number;
  who: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Tub extends TubSpec {
  x: number;
  y: number;
  /** Where it was a step ago, for which way it's going. */
  wasX: number;
  wasY: number;
  inside: number[];
  tips: number;
}

interface Slinger {
  playerId: string;
  x: number;
  angle: number;
  power: number;
  loadedAt: number;
  score: number;
  scored: number;
}

export interface Toss {
  seed: number;
  slings: Slinger[];
  tubs: Tub[];
  balls: Ball[];
  events: TossEvent[];
  nextId: number;
  /** How far into the round everything's been moved to, in ms. */
  movedTo: number;
}

export function newToss(seed: number, playerIds: string[]): Toss {
  const n = playerIds.length;
  return {
    seed,
    slings: playerIds.map((playerId, i) => ({ playerId, x: slingX(i, n), angle: 0, power: 0, loadedAt: 0, score: 0, scored: 0 })),
    tubs: tubsFor(n).map((t) => {
      const { x, y } = tubAt(seed, t, n, 0);
      return { ...t, x, y, wasX: x, wasY: y, inside: [], tips: 0 };
    }),
    balls: [],
    events: [],
    nextId: 1,
    movedTo: 0,
  };
}

const fuss = (t: Toss, e: Omit<TossEvent, 'id'>) => {
  t.events.push({ id: t.nextId++, ...e });
  if (t.events.length > 14) t.events.shift();
};

/** Fires, if the slingshot's loaded. */
export function fire(t: Toss, who: number, angle: number, power: number, ms: number) {
  const s = t.slings[who];
  if (ms < s.loadedAt || power < MIN_PULL) return false;
  s.loadedAt = ms + RELOAD_MS;
  t.balls.push({ id: t.nextId++, who, x: s.x, y: SLING_Y, ...throwOf(angle, power) });
  return true;
}

/** A ball coming down at a tub: in, off the rim, or off the lid of somebody else's. Returns true if it went in. */
function meet(t: Toss, b: Ball, tub: Tub) {
  const dx = b.x - tub.x;
  // Only from above: balls going up pass behind.
  const was = b.y - (tub.y - tub.wasY);
  if (b.vy <= 0 || Math.abs(dx) > RIM + BALL_R * 0.6 || b.y < tub.y || was > tub.y + 26) return false;
  const mine = tub.owner === null || tub.owner === b.who;
  if (mine && Math.abs(dx) <= OPENING) {
    const s = t.slings[b.who];
    const points = tub.owner === null ? POINTS.gold : POINTS.own;
    let won: number = points.ball;
    tub.inside.push(b.who);
    const tipped = tub.inside.length >= TIP;
    if (tipped) {
      won += points.tip;
      tub.inside = [];
      tub.tips++;
    }
    s.score += won;
    s.scored++;
    fuss(t, { kind: tipped ? 'tip' : 'in', x: tub.x, y: tub.y, who: b.who, points: won });
    return true;
  }
  b.y = tub.y;
  b.vy = -Math.max(180, b.vy * RIM_BOUNCE);
  b.vx = b.vx * 0.5 + Math.sign(dx || 1) * (mine ? 190 : 120);
  return false;
}

/** Moves everything on by `dt` seconds, to `ms` into the round. */
export function step(t: Toss, dt: number, ms: number) {
  const steps = Math.max(STEPS, Math.ceil(dt * TICK_HZ * STEPS - 1e-6));
  const h = dt / steps;
  for (let k = 1; k <= steps; k++) {
    const at = Math.max(0, ms - dt * 1000 * (1 - k / steps));
    for (const tub of t.tubs) {
      [tub.wasX, tub.wasY] = [tub.x, tub.y];
      Object.assign(tub, tubAt(t.seed, tub, t.slings.length, at));
    }
    for (const b of t.balls) {
      b.vy += GRAVITY * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      // The yard has walls, but no roof.
      if (b.x < BALL_R || b.x > WORLD_W - BALL_R) [b.x, b.vx] = [Math.max(BALL_R, Math.min(WORLD_W - BALL_R, b.x)), -b.vx * 0.7];
    }
    // Balls off each other: they weigh the same, so they swap how fast they're closing.
    for (let i = 0; i < t.balls.length; i++) {
      for (let j = i + 1; j < t.balls.length; j++) {
        const [a, b] = [t.balls[i], t.balls[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= BALL_R * 2 || d === 0) continue;
        const [nx, ny] = [dx / d, dy / d];
        const over = (BALL_R * 2 - d) / 2;
        a.x -= nx * over;
        a.y -= ny * over;
        b.x += nx * over;
        b.y += ny * over;
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing <= 0) continue;
        const push = (closing * (1 + BOUNCE)) / 2;
        a.vx -= push * nx;
        a.vy -= push * ny;
        b.vx += push * nx;
        b.vy += push * ny;
        if (closing > 200 && a.who !== b.who) fuss(t, { kind: 'clack', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, who: a.who, points: 0 });
      }
    }
    t.balls = t.balls.filter((b) => b.y < WORLD_H + 60 && !t.tubs.some((tub) => meet(t, b, tub)));
  }
}

class TubToss extends ArenaGame<Toss, TossWorld, TossPlayerState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'best', tickHz: TICK_HZ });
  }

  protected newWorld(seed: number, playerIds: string[]) {
    return newToss(seed, playerIds);
  }

  protected stepWorld(t: Toss, _dt: number, roundMs: number) {
    // By the clock, as the tubs are: timers run late (on Windows, 30 a second is more like 25), and
    // the balls would fly slower than they should. A long stall is skipped, not caught up.
    step(t, Math.min(MOST_DT, (roundMs - t.movedTo) / 1000), roundMs);
    t.movedTo = roundMs;
    return [];
  }

  protected worldInput(t: Toss, playerId: string, raw: unknown) {
    const input = raw as TossInput;
    const who = t.slings.findIndex((s) => s.playerId === playerId);
    if (who < 0 || !Number.isFinite(input.angle) || !Number.isFinite(input.power)) return false;
    const angle = Math.max(-MAX_LEAN, Math.min(MAX_LEAN, input.angle));
    const power = Math.max(0, Math.min(1, input.power));
    if (input.type === 'aim') Object.assign(t.slings[who], { angle, power });
    else if (input.type === 'fire') {
      if (this.phase === 'play') fire(t, who, angle, power, this.roundMs());
      Object.assign(t.slings[who], { angle, power: 0 });
    }
    return false;
  }

  protected score(t: Toss, playerId: string) {
    return t.slings.find((s) => s.playerId === playerId)?.score ?? 0;
  }

  protected hostState(t: Toss): TossWorld {
    const ms = this.roundMs();
    const round = (v: number) => Math.round(v * 10) / 10;
    return {
      slings: t.slings.map((s) => ({ playerId: s.playerId, color: this.ctx.players().find((p) => p.id === s.playerId)?.color ?? '#ffffff', angle: s.angle, power: s.power, ready: ms >= s.loadedAt })),
      balls: t.balls.map((b) => ({ id: b.id, x: round(b.x), y: round(b.y), who: b.who })),
      tubs: t.tubs.map((b) => ({ x: round(b.x), y: round(b.y), owner: b.owner, inside: [...b.inside], tips: b.tips })),
      events: [...t.events],
    };
  }

  protected playerState(t: Toss, playerId: string): TossPlayerState {
    const place = t.slings.findIndex((s) => s.playerId === playerId);
    const s = t.slings[place];
    return { place, players: t.slings.length, score: s?.score ?? 0, scored: s?.scored ?? 0 };
  }
}

export const tubToss: MiniGameDefinition = {
  info: TUB_TOSS,
  create: (ctx, _modeId, options) => new TubToss(ctx, options.puzzles),
};
