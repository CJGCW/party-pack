import {
  ALONG,
  APART,
  BALLS,
  BALL_R,
  DIZZY_MS,
  END_PAD,
  FASTEST,
  HIT_HALF,
  LIFT_MS,
  ROLL_SPEED,
  ROUND_MS,
  RUN_SPEED,
  SAFE_MS,
  SLOWEST,
  START_X,
  TABLE_L,
  TABLE_W,
  THROW_MS,
  TICK_HZ,
  WUMBLE_RUMBLE,
  type FighterView,
  type RumbleInput,
  type RumblePlayerState,
  type RumbleWorld,
} from '../../shared/games/wumbleRumble';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

/** Everything moves in steps of at most this many seconds, so balls can't pass through each other. */
const STEP = 1 / 120;
/** The most to move on by in one tick, in seconds: a longer stall is skipped, not caught up. */
const MOST_DT = 0.5;

export interface Ball {
  id: number;
  x: number;
  y: number;
  /** How it's rolling (units/s): vy is positive going away from player 0. */
  vx: number;
  vy: number;
  at: 'rest' | 'held' | 'roll';
  /** Whose end it's at (or left). */
  side: number;
}

export interface Fighter {
  playerId: string;
  x: number;
  /** Where they're off to: a ball, or just a spot. */
  target: { ball: number } | { x: number } | null;
  held: number | null;
  /** When what they're doing is done (ms into the round): lifting, then the throw. */
  liftUntil: number;
  throwUntil: number;
  dizzyUntil: number;
  safeUntil: number;
  running: boolean;
}

export interface Table {
  fighters: Fighter[];
  balls: Ball[];
  movedTo: number;
  /** Whose end all ten ended up at, or null. */
  swamped: number | null;
  throws: number;
  hits: number;
  clacks: number;
  hitAt: { x: number; y: number } | null;
  clackAt: { x: number; y: number } | null;
}

const endY = (side: number) => (side === 0 ? 0 : TABLE_L);

export function newTable(playerIds: string[]): Table {
  return {
    fighters: playerIds.slice(0, 2).map((playerId) => ({ playerId, x: TABLE_W / 2, target: null, held: null, liftUntil: 0, throwUntil: 0, dizzyUntil: 0, safeUntil: 0, running: false })),
    balls: Array.from({ length: BALLS }, (_, id) => {
      const side = id < BALLS / 2 ? 0 : 1;
      return { id, x: START_X[id % (BALLS / 2)], y: endY(side), vx: 0, vy: 0, at: 'rest', side };
    }),
    movedTo: 0,
    swamped: null,
    throws: 0,
    hits: 0,
    clacks: 0,
    hitAt: null,
    clackAt: null,
  };
}

/** The end a ball's at, or rolling to. */
const endFor = (b: Ball) => (b.at !== 'roll' ? b.side : b.vy > 0 ? 1 : 0);

/** Balls at an end: lying there, held there, or rolling to it. */
export const ballsAt = (t: Table, side: number) => t.balls.filter((b) => endFor(b) === side).length;

/** Lays a ball at an end, as near to where it is as there's room. */
function settle(t: Table, b: Ball, side: number) {
  const there = t.balls.filter((o) => o !== b && o.side === side && o.at === 'rest').map((o) => o.x);
  const [min, max] = [END_PAD, TABLE_W - END_PAD];
  const x = Math.max(min, Math.min(max, b.x));
  let best = x;
  for (const apart of APART) {
    // Where it is, or just clear of one that's there.
    const spots = [x, ...there.flatMap((o) => [o - apart, o + apart]), min, max]
      .filter((s) => s >= min && s <= max && there.every((o) => Math.abs(o - s) > apart - 0.01))
      .sort((p, q) => Math.abs(p - x) - Math.abs(q - x));
    if (!spots.length) continue;
    best = spots[0];
    if (Math.abs(best - x) <= apart) break;
  }
  Object.assign(b, { side, at: 'rest', x: best, y: endY(side), vx: 0, vy: 0 });
}

function moveFighter(t: Table, f: Fighter, side: number, h: number, ms: number) {
  f.running = false;
  if (ms < f.dizzyUntil || ms < f.throwUntil) return;
  const held = f.held === null ? null : t.balls[f.held];
  if (held) {
    if (ms < f.liftUntil) return;
    // Off it goes, straight down the table.
    Object.assign(held, { at: 'roll', y: endY(side), vx: 0, vy: side === 0 ? ROLL_SPEED : -ROLL_SPEED });
    f.held = null;
    f.throwUntil = ms + THROW_MS;
    t.throws++;
    return;
  }
  if (!f.target) return;
  const ball = 'ball' in f.target ? t.balls[f.target.ball] : null;
  const to = 'ball' in f.target ? ball!.x : f.target.x;
  const step = RUN_SPEED * h;
  if (Math.abs(to - f.x) > step) {
    f.x += Math.sign(to - f.x) * step;
    f.running = true;
    return;
  }
  f.x = to;
  f.target = null;
  if (!ball) return;
  ball.at = 'held';
  f.held = ball.id;
  f.liftUntil = ms + LIFT_MS;
}

/** A ball coming in at an end: it stops there, and knocks silly whoever's in the way. */
function arrive(t: Table, b: Ball, side: number, ms: number) {
  const f = t.fighters[side];
  if (f && Math.abs(b.x - f.x) < HIT_HALF && ms >= f.safeUntil) {
    f.dizzyUntil = ms + DIZZY_MS;
    f.safeUntil = f.dizzyUntil + SAFE_MS;
    f.target = null;
    t.hits++;
    t.hitAt = { x: Math.round(f.x), y: endY(side) };
    if (f.held !== null) settle(t, t.balls[f.held], side);
    f.held = null;
  }
  settle(t, b, side);
}

/** Keeps a ball's speed within bounds, and enough of it along the table. */
function tame(b: Ball) {
  const speed = Math.hypot(b.vx, b.vy) || 1;
  const want = Math.max(ROLL_SPEED * SLOWEST, Math.min(ROLL_SPEED * FASTEST, speed));
  let [ux, uy] = [b.vx / speed, b.vy / speed];
  if (Math.abs(uy) < ALONG) {
    uy = (uy || (b.id % 2 ? 1 : -1)) > 0 ? ALONG : -ALONG;
    ux = Math.sign(ux || 1) * Math.sqrt(1 - ALONG * ALONG);
  }
  [b.vx, b.vy] = [ux * want, uy * want];
}

/** Balls that meet bounce off each other: met square on, each goes back the way it came; off to a side, they're knocked apart. */
function bounce(t: Table) {
  const rolling = t.balls.filter((b) => b.at === 'roll');
  for (let i = 0; i < rolling.length; i++) {
    for (let k = i + 1; k < rolling.length; k++) {
      const [a, b] = [rolling[i], rolling[k]];
      const gap = Math.hypot(b.x - a.x, b.y - a.y);
      if (gap >= BALL_R * 2) continue;
      let line = Math.atan2(b.y - a.y, b.x - a.x);
      // Never dead straight, or two in a line would only ever trade places.
      if (Math.abs(b.x - a.x) < BALL_R * 0.2) line += t.clacks % 2 ? 0.16 : -0.16;
      const [nx, ny] = [Math.cos(line), Math.sin(line)];
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (closing <= 0) continue;
      // The same weight each, so they swap what they had along the line between them.
      a.vx -= closing * nx;
      a.vy -= closing * ny;
      b.vx += closing * nx;
      b.vy += closing * ny;
      const apart = (BALL_R * 2 - gap) / 2;
      a.x -= nx * apart;
      a.y -= ny * apart;
      b.x += nx * apart;
      b.y += ny * apart;
      tame(a);
      tame(b);
      t.clacks++;
      t.clackAt = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
    }
  }
}

/** Moves the table on by `dt` seconds, to `ms` into the round. */
export function roll(t: Table, dt: number, ms: number) {
  const steps = Math.max(1, Math.ceil(dt / STEP));
  const h = dt / steps;
  for (let n = 1; n <= steps && t.swamped === null; n++) {
    const at = ms - dt * 1000 * (1 - n / steps);
    t.fighters.forEach((f, side) => moveFighter(t, f, side, h, at));
    for (const b of t.balls) {
      if (b.at !== 'roll') {
        // One being held goes with them.
        const f = t.fighters[b.side];
        if (f?.held === b.id) b.x = f.x;
        continue;
      }
      b.y += b.vy * h;
      b.x += b.vx * h;
      if (b.x < BALL_R || b.x > TABLE_W - BALL_R) {
        b.x = Math.max(BALL_R, Math.min(TABLE_W - BALL_R, b.x));
        b.vx = -b.vx;
      }
    }
    bounce(t);
    for (const b of t.balls) {
      if (b.at !== 'roll') continue;
      if (b.vy > 0 && b.y >= TABLE_L) arrive(t, b, 1, at);
      else if (b.vy < 0 && b.y <= 0) arrive(t, b, 0, at);
    }
    // All ten lying at one end: that's that.
    for (const side of [0, 1]) if (t.balls.every((b) => b.at === 'rest' && b.side === side)) t.swamped = side;
  }
}

/** A tap: a ball lying at their own end, or a spot along it. */
export function tap(t: Table, side: number, input: RumbleInput): boolean {
  const f = t.fighters[side];
  if (!f) return false;
  if (input.type === 'ball') {
    const b = Number.isInteger(input.id) ? t.balls[input.id] : undefined;
    if (!b || b.side !== side || b.at !== 'rest') return false;
    f.target = { ball: b.id };
    return true;
  }
  if (input.type !== 'go' || typeof input.x !== 'number' || !Number.isFinite(input.x)) return false;
  const x = Math.max(BALL_R, Math.min(TABLE_W - BALL_R, input.x));
  f.target = { x: side === 0 ? x : TABLE_W - x };
  return true;
}

class WumbleRumbleGame extends ArenaGame<Table, RumbleWorld, RumblePlayerState> {
  constructor(ctx: GameContext, modeId: string) {
    super(ctx, modeId === 'quick' ? 1 : 3, { roundMs: ROUND_MS, scoring: 'best', tickHz: TICK_HZ, lastOneStanding: true });
  }

  protected newWorld(_seed: number, playerIds: string[]) {
    return newTable(playerIds);
  }

  protected stepWorld(t: Table, _dt: number, roundMs: number) {
    // By the clock: timers run late (on Windows, 30 a second is more like 25).
    roll(t, Math.min(MOST_DT, (roundMs - t.movedTo) / 1000), roundMs);
    t.movedTo = roundMs;
    return t.swamped === null ? [] : [t.fighters[t.swamped].playerId];
  }

  protected worldInput(t: Table, playerId: string, input: unknown) {
    if (this.phase !== 'play') return false;
    return tap(t, t.fighters.findIndex((f) => f.playerId === playerId), input as RumbleInput);
  }

  /** Balls you've got rid of: the ones that aren't at your end. */
  protected score(t: Table, playerId: string) {
    const side = t.fighters.findIndex((f) => f.playerId === playerId);
    return side < 0 ? 0 : BALLS - ballsAt(t, side);
  }

  protected get ticketParts() {
    return this.totalPuzzles;
  }

  private fighter(f: Fighter): FighterView {
    const ms = this.roundMs();
    // Before the first tick of a round nobody's doing anything.
    const doing = this.phase === 'ready' ? 'stand' : ms < f.dizzyUntil ? 'dizzy' : f.held !== null ? 'lift' : ms < f.throwUntil ? 'throw' : f.running ? 'run' : 'stand';
    return { x: Math.round(f.x), doing, safe: ms >= f.dizzyUntil && ms < f.safeUntil };
  }

  protected hostState(t: Table): RumbleWorld {
    return {
      fighters: t.fighters.map((f) => {
        const p = this.ctx.players().find((o) => o.id === f.playerId);
        return { ...this.fighter(f), playerId: f.playerId, color: p?.color ?? '#ffffff', name: p?.name ?? '' };
      }),
      balls: this.balls(t, 0),
      throws: t.throws,
      hits: t.hits,
      clacks: t.clacks,
      hitAt: t.hitAt,
      clackAt: t.clackAt,
    };
  }

  /** The balls as seen from one end. */
  private balls(t: Table, side: number): RumbleWorld['balls'] {
    return t.balls.map((b) => ({
      id: b.id,
      x: Math.round(side === 0 ? b.x : TABLE_W - b.x),
      y: Math.round(side === 0 ? b.y : TABLE_L - b.y),
      at: b.at,
      end: endFor(b) === side ? 0 : 1,
    }));
  }

  protected playerState(t: Table, playerId: string): RumblePlayerState {
    const side = Math.max(0, t.fighters.findIndex((f) => f.playerId === playerId));
    const me = t.fighters[side];
    const them = t.fighters[1 - side] ?? me;
    const seen = (f: Fighter) => {
      const v = this.fighter(f);
      return side === 0 ? v : { ...v, x: TABLE_W - v.x };
    };
    const other = this.ctx.players().find((p) => p.id === them.playerId);
    return {
      side,
      me: seen(me),
      them: seen(them),
      themName: other?.name ?? '',
      themColor: other?.color ?? '#ffffff',
      balls: this.balls(t, side),
      target: me.target && 'ball' in me.target ? me.target.ball : null,
    };
  }
}

export const wumbleRumble: MiniGameDefinition = {
  info: WUMBLE_RUMBLE,
  create: (ctx, modeId) => new WumbleRumbleGame(ctx, modeId),
};
