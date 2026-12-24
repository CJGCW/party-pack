import {
  CRASH_COURSE,
  CRASH_DIST,
  DOTS,
  GAP,
  GAS_SPEED,
  LANES,
  LIVES,
  OWN_WORTH,
  REACH,
  REFILL_MS,
  ROUND_MS,
  SAFE_MS,
  SHARED_WORTH,
  SPEED,
  SWITCH_MS,
  TICK_HZ,
  WORLD_W,
  WRECK_MS,
  quarterOf,
  trackAt,
  type CarView,
  type CrashInput,
  type CrashPlayerState,
  type CrashWorld,
  type DotKind,
  type RacerView,
} from '../../shared/games/crashCourse';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

/** Everything moves in steps of at most this many seconds, so cars can't pass through each other. */
const STEP = 1 / 120;
/** The most to move on by in one tick, in seconds: a longer stall is skipped, not caught up. */
const MOST_DT = 0.5;
/** A player's car. */
export interface Racer {
  playerId: string;
  score: number;
  /** Player 1 drives a mirror image of the track, so they go the other way. */
  mirror: boolean;
  /** Where it is (see trackAt), with `lane` between two while it changes. */
  lane: number;
  k: number;
  u: number;
  /** The lane it's moving over to, or null. */
  to: number | null;
  /** Lanes still to move over at gaps: above 0 in, below 0 out. */
  next: number;
  gas: boolean;
  /** Blown up: when it's back, or null while it's driving. */
  backAt: number | null;
  safeUntil: number;
}

export interface Track {
  racers: Racer[];
  kinds: DotKind[];
  dots: boolean[];
  movedTo: number;
  crashes: number;
  switches: number;
  refills: number;
  crashAt: { x: number; y: number } | null;
  /** When the shared dots come back, or null while there are any. */
  refillAt: number | null;
}

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where they start, on the outside lane: one at the bottom and one at the top, as a gap opens, so
 * there's time to change lanes in it.
 */
const startAt = (mirror: boolean) => ({ lane: 0, k: mirror ? 3 : 1, u: quarterOf(0) - GAP, to: null, next: 0 });

/**
 * Whose the dots are. The innermost ring's shared. In the others, each stretch between two gaps is
 * one player's or the other's. The top half's the bottom half with the players swapped, and so are
 * their starts, so they both have the same to do.
 */
export function dealDots(random: () => number): DotKind[] {
  const inner = LANES - 1;
  // The two stretches along the bottom: each player gets at least one lane of each.
  const bottom = [1, 2].map(() => {
    const odd = Math.floor(random() * inner);
    const most: DotKind = random() < 0.5 ? '0' : '1';
    return Array.from({ length: inner }, (_, lane): DotKind => (lane === odd ? (most === '0' ? '1' : '0') : most));
  });
  return DOTS.map((d) => {
    if (d.lane === inner) return 's';
    if (d.k === 1 || d.k === 2) return bottom[d.k - 1][d.lane];
    return bottom[d.k === 0 ? 0 : 1][d.lane] === '0' ? '1' : '0';
  });
}

export function newTrack(seed: number, playerIds: string[]): Track {
  return {
    racers: playerIds.slice(0, 2).map((playerId, i) => ({ playerId, score: 0, mirror: i === 1, ...startAt(i === 1), gas: false, backAt: null, safeUntil: 0 })),
    kinds: dealDots(seeded(seed)),
    dots: DOTS.map(() => true),
    movedTo: 0,
    crashes: 0,
    switches: 0,
    refills: 0,
    crashAt: null,
    refillAt: null,
  };
}

export function whereIs(c: Racer) {
  const p = trackAt(c.lane, c.k, c.u);
  return c.mirror ? { x: WORLD_W - p.x, y: p.y, angle: Math.PI - p.angle } : p;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
function drive(t: Track, c: Racer, h: number) {
  const speed = c.gas ? GAS_SPEED : SPEED;
  c.u += speed * h;
  const quarter = quarterOf(c.lane);
  if (c.u >= quarter) {
    c.u -= quarter;
    c.k = (c.k + 1) % 4;
  }
  // How far past the middle of the gap it's nearest (below 0 coming up to it).
  const past = c.u > quarter / 2 ? c.u - quarter : c.u;
  if (c.to === null && c.next && past > -GAP && past + (speed * SWITCH_MS) / 1000 < GAP + 4) {
    c.to = c.lane + Math.sign(c.next);
    c.next -= Math.sign(c.next);
    t.switches++;
  }
  if (c.to === null) return;
  const over = (h * 1000) / SWITCH_MS;
  c.lane = Math.abs(c.to - c.lane) <= over ? c.to : c.lane + Math.sign(c.to - c.lane) * over;
  if (c.lane === c.to) c.to = null;
  // The same place along the gap, measured on the lane it's on now.
  c.u = past < 0 ? quarterOf(c.lane) + past : past;
}

const canTake = (t: Track, i: number, side: number) => t.dots[i] && (t.kinds[i] === 's' || t.kinds[i] === String(side));

/** The last crash, or everyone's own dots all gone. */
export const over = (t: Track) => t.crashes >= LIVES || DOTS.every((_, i) => !t.dots[i] || t.kinds[i] === 's');

/** Moves everything on by `dt` seconds, to `ms` into the round. */
export function step(t: Track, dt: number, ms: number) {
  const steps = Math.max(1, Math.ceil(dt / STEP));
  const h = dt / steps;
  for (let n = 1; n <= steps && !over(t); n++) {
    const now = ms - dt * 1000 * (1 - n / steps);
    for (const c of t.racers) {
      if (c.backAt !== null && now >= c.backAt) Object.assign(c, startAt(c.mirror), { backAt: null, safeUntil: now + SAFE_MS });
      if (c.backAt === null) drive(t, c, h);
    }
    if (t.refillAt !== null && now >= t.refillAt) {
      t.kinds.forEach((k, i) => k === 's' && (t.dots[i] = true));
      t.refillAt = null;
      t.refills++;
    }

    const at = t.racers.map(whereIs);
    DOTS.forEach((d, i) => {
      if (!t.dots[i]) return;
      // Whoever's nearer gets one they both reach.
      let who = -1;
      let near = REACH;
      t.racers.forEach((r, side) => {
        const away = dist(at[side], d);
        if (r.backAt === null && canTake(t, i, side) && away < near) [who, near] = [side, away];
      });
      if (who < 0) return;
      t.dots[i] = false;
      t.racers[who].score += t.kinds[i] === 's' ? SHARED_WORTH : OWN_WORTH;
    });

    if (t.refillAt === null && !t.dots.some((there, i) => there && t.kinds[i] === 's')) t.refillAt = now + REFILL_MS;

    const [a, b] = t.racers;
    if (!b || [a, b].some((c) => c.backAt !== null || now < c.safeUntil) || dist(at[0], at[1]) >= CRASH_DIST) continue;
    t.crashes++;
    t.crashAt = { x: Math.round((at[0].x + at[1].x) / 2), y: Math.round((at[0].y + at[1].y) / 2) };
    for (const c of t.racers) Object.assign(c, { backAt: now + WRECK_MS, next: 0 });
  }
}

/** A press on the phone. */
export function press(c: Racer | undefined, input: CrashInput): boolean {
  if (!c) return false;
  if (input.type === 'gas') {
    c.gas = input.on === true;
    return true;
  }
  if (input.type !== 'lane' || (input.by !== 1 && input.by !== -1) || c.backAt !== null) return false;
  // Never past the inside or the outside lane.
  const lane = c.to ?? c.lane;
  c.next = Math.max(-lane, Math.min(LANES - 1 - lane, c.next + input.by)) || 0;
  return true;
}

class CrashCourseGame extends ArenaGame<Track, CrashWorld, CrashPlayerState> {
  constructor(ctx: GameContext, modeId: string) {
    super(ctx, modeId === 'quick' ? 1 : 3, { roundMs: ROUND_MS, scoring: 'best', tickHz: TICK_HZ });
  }

  protected newWorld(seed: number, playerIds: string[]) {
    return newTrack(seed, playerIds);
  }

  protected stepWorld(t: Track, _dt: number, roundMs: number) {
    // By the clock: timers run late (on Windows, 30 a second is more like 25).
    step(t, Math.min(MOST_DT, (roundMs - t.movedTo) / 1000), roundMs);
    t.movedTo = roundMs;
    return [];
  }

  protected finished(t: Track) {
    return over(t);
  }

  protected worldInput(t: Track, playerId: string, input: unknown) {
    return press(t.racers.find((r) => r.playerId === playerId), input as CrashInput);
  }

  protected score(t: Track, playerId: string) {
    return t.racers.find((r) => r.playerId === playerId)?.score ?? 0;
  }

  protected get ticketParts() {
    return this.totalPuzzles;
  }

  /** Tickets go by how many of their own dots they got (not the shared ones). */
  protected ticketResult(t: Track, playerId: string) {
    const side = String(t.racers.findIndex((r) => r.playerId === playerId));
    const own = t.kinds.filter((k) => k === side).length;
    const got = t.kinds.filter((k, i) => k === side && !t.dots[i]).length;
    return { score: own ? got / own : 0, did: { amount: got, of: 'dots' } };
  }

  private car(c: Racer): CarView {
    const p = whereIs(c);
    return {
      x: Math.round(p.x),
      y: Math.round(p.y),
      angle: Math.round(p.angle * 1000) / 1000,
      lane: c.to ?? c.lane,
      next: c.next,
      gas: c.gas,
      wrecked: c.backAt !== null,
      safe: c.backAt === null && this.roundMs() < c.safeUntil,
    };
  }

  private racer(r: Racer): RacerView {
    return { ...this.car(r), score: r.score };
  }

  private there(t: Track) {
    return t.dots.map((there) => (there ? '1' : '0')).join('');
  }

  protected hostState(t: Track): CrashWorld {
    return {
      cars: t.racers.map((r) => {
        const p = this.ctx.players().find((o) => o.id === r.playerId);
        return { ...this.racer(r), playerId: r.playerId, color: p?.color ?? '#ffffff', name: p?.name ?? '' };
      }),
      kinds: t.kinds.join(''),
      dots: this.there(t),
      crashes: t.crashes,
      switches: t.switches,
      refills: t.refills,
      crashAt: t.crashAt,
    };
  }

  protected playerState(t: Track, playerId: string): CrashPlayerState {
    const side = t.racers.findIndex((r) => r.playerId === playerId) === 1 ? 1 : 0;
    const me = t.racers[side];
    const them = t.racers[1 - side] ?? me;
    const other = this.ctx.players().find((p) => p.id === them.playerId);
    return {
      side,
      me: this.racer(me),
      them: { ...this.racer(them), next: 0 },
      themName: other?.name ?? '',
      themColor: other?.color ?? '#ffffff',
      crashes: t.crashes,
      kinds: t.kinds.join(''),
      dots: this.there(t),
    };
  }
}

export const crashCourse: MiniGameDefinition = {
  info: CRASH_COURSE,
  create: (ctx, modeId) => new CrashCourseGame(ctx, modeId),
};
