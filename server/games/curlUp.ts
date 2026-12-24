import {
  AUTO_POWER,
  CURL,
  CURL_UP,
  DRAG,
  HOG_X,
  LINE_UP,
  MAX_ANGLE,
  PAUSE_MS,
  SHEET_H,
  SHEET_W,
  SPEED,
  STONE_R,
  TEE,
  THROW_MS,
  THROW_X,
  TICK_HZ,
  scoreStones,
  stonesEach,
  type CurlHostView,
  type CurlInput,
  type CurlPhase,
  type CurlPlayer,
  type CurlPlayerView,
  type Stone,
} from '../../shared/games/curlUp';
import { bestPoints } from '../../shared/boards';
import { ROUND_SCORES_MS } from '../../shared/timing';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';

const SCORE_MS = 7_000;
/** The TV gets the ice every this many ticks. */
const HOST_EVERY = 2;
/** The most steps in one tick, so a stall is caught up a bit at a time. */
const MOST_STEPS = TICK_HZ;
const BOUNCE = 0.94;
/** Slower than this is stopped. */
const STILL = 4;

export interface Rock extends Stone {
  vx: number;
  vy: number;
  /** How it curls: -1 to 1, down the TV being positive. */
  curl: number;
}

export interface Knock {
  id: number;
  x: number;
  y: number;
  hard: number;
}

/** A stone, thrown. Right on the phone is down on the TV. */
export function thrown(id: number, who: number, lineUp: number, angle: number, power: number, curl: number): Rock {
  const speed = SPEED.min + (SPEED.max - SPEED.min) * power;
  return { id, who, x: THROW_X, y: TEE.y + lineUp * LINE_UP, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, curl };
}

/** Slides everything on by `dt` seconds. Returns the bangs. */
export function slide(rocks: Rock[], dt: number): Knock[] {
  const knocks: Knock[] = [];
  for (const r of rocks) {
    const speed = Math.hypot(r.vx, r.vy);
    if (speed < STILL) {
      r.vx = r.vy = 0;
      continue;
    }
    const slower = Math.max(0, speed - DRAG * dt) / speed;
    // A curling stone bends more as it slows.
    const pull = r.curl * CURL * (1.5 - speed / SPEED.max) * dt;
    const [nx, ny] = [r.vx / speed, r.vy / speed];
    r.vx = r.vx * slower - ny * pull;
    r.vy = r.vy * slower + nx * pull;
    r.x += r.vx * dt;
    r.y += r.vy * dt;
  }
  for (let i = 0; i < rocks.length; i++) {
    for (let j = i + 1; j < rocks.length; j++) {
      const [a, b] = [rocks[i], rocks[j]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const d = Math.hypot(dx, dy);
      if (d >= STONE_R * 2 || d === 0) continue;
      const [nx, ny] = [dx / d, dy / d];
      const over = (STONE_R * 2 - d) / 2;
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
      // Once it's been hit, it goes straight.
      a.curl = b.curl = 0;
      knocks.push({ id: 0, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, hard: Math.min(1, closing / 350) });
    }
  }
  return knocks;
}

const isStill = (r: Rock) => r.vx === 0 && r.vy === 0;
/** Over the side or the far end. */
const isOff = (r: Stone) => r.y < STONE_R * 0.4 || r.y > SHEET_H - STONE_R * 0.4 || r.x > SHEET_W - STONE_R;

class CurlUp implements MiniGame {
  private phase: CurlPhase = 'aim';
  private puzzleIndex = 0;
  /** Player ids, in the order they throw this end. */
  private order: string[] = [];
  private left: number[] = [];
  private turn = 0;
  private lineUp = 0;
  private ice: Rock[] = [];
  private moving: number | null = null;
  private knocks: Knock[] = [];
  private nextId = 1;
  private points = new Map<string, number>();
  private places = new Map<string, number>();
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private ticks = 0;
  /** When the stone was thrown, and the steps taken since. */
  private thrownAt = 0;
  private steps = 0;
  private timer: NodeJS.Timeout | null = null;
  private ticker: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalPuzzles: number,
  ) {}

  start() {
    this.startEnd(0);
  }

  private setPhase(phase: CurlPhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
  }

  private startEnd(index: number) {
    this.puzzleIndex = index;
    const ids = this.ctx.players().map((p) => p.id);
    // The last stone's the best to have, so it goes to whoever's behind. The first end's is drawn by lot.
    const lots = new Map(ids.map((id) => [id, Math.random()]));
    this.order = ids.sort((a, b) => (this.gamePoints.get(b) ?? 0) - (this.gamePoints.get(a) ?? 0) || lots.get(a)! - lots.get(b)!);
    this.left = this.order.map(() => stonesEach(this.order.length));
    this.turn = 0;
    this.ice = [];
    this.points.clear();
    this.places.clear();
    this.startTurn();
  }

  private startTurn() {
    this.lineUp = 0;
    this.moving = null;
    // Someone who's dropped out doesn't hold everyone up for long.
    const here = this.ctx.players().find((p) => p.id === this.order[this.turn])?.connected ?? false;
    // Out of time: it goes from where it's lined up, straight and gently.
    this.setPhase('aim', here ? THROW_MS : 2_000, () => this.throwStone(0, AUTO_POWER, 0));
    this.syncAll();
  }

  private throwStone(angle: number, power: number, curl: number) {
    if (this.phase !== 'aim') return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.phase = 'slide';
    this.phaseEndsAt = 0;
    this.left[this.turn]--;
    const rock = thrown(this.nextId++, this.turn, this.lineUp, angle, power, curl);
    this.ice.push(rock);
    this.moving = rock.id;
    this.ticks = 0;
    this.thrownAt = Date.now();
    this.steps = 0;
    this.syncAll();
    this.ticker = setInterval(() => this.tick(), 1000 / TICK_HZ);
  }

  private tick() {
    // By the clock, not by the tick: timers run late (on Windows, 60 a second is more like 46), and
    // the phone, which slides the stone in real time, would hand it over long before it got to the TV.
    const due = Math.min(MOST_STEPS, Math.floor(((Date.now() - this.thrownAt) * TICK_HZ) / 1000 + 1e-6) - this.steps);
    let still = false;
    for (let k = 0; k < due && !still; k++) {
      this.steps++;
      for (const knock of slide(this.ice, 1 / TICK_HZ)) this.knocks.push({ ...knock, id: this.nextId++ });
      this.ice = this.ice.filter((r) => !isOff(r));
      still = this.ice.every(isStill);
    }
    if (still) this.ice = this.ice.filter((r) => r.x >= HOG_X);
    if (++this.ticks % HOST_EVERY === 0 || still) this.syncHost();
    if (still) this.stopped();
  }

  private stopped() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.moving = null;
    const more = this.left.some((n) => n > 0);
    this.setPhase('slide', PAUSE_MS, () => {
      if (!more) return this.scoreEnd();
      this.turn = (this.turn + 1) % this.order.length;
      this.startTurn();
    });
    this.syncAll();
  }

  private worth() {
    const worth = this.order.map(() => 0);
    for (const s of scoreStones(this.ice)) worth[s.who] += s.points;
    return worth;
  }

  private scoreEnd() {
    const worth = this.worth();
    const best = Math.max(0, ...worth);
    this.order.forEach((id, i) => {
      const points = bestPoints(worth[i], best);
      this.points.set(id, points);
      this.places.set(id, 1 + worth.filter((w) => w > worth[i]).length);
      this.gamePoints.set(id, (this.gamePoints.get(id) ?? 0) + points);
      if (points) this.ctx.addScore(id, points);
    });
    const stones = stonesEach(this.order.length);
    this.ctx.puzzleOver?.(this.order.map((id, i) => ({ id, score: worth[i] / stones, did: { amount: worth[i], of: 'points' } })));
    const isLast = this.puzzleIndex >= this.totalPuzzles - 1;
    this.setPhase('score', SCORE_MS, () => {
      if (!isLast) return this.startEnd(this.puzzleIndex + 1);
      if (this.totalPuzzles === 1) return this.ctx.finish();
      this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
      this.syncAll();
    });
    this.syncAll();
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as CurlInput;
    if (!input || this.order[this.turn] !== playerId) return;
    const within = (v: number, most: number) => (Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : 0);
    if (this.phase === 'aim' && input.type === 'lineUp') {
      this.lineUp = within(input.y, 1);
      this.syncHost();
    } else if (this.phase === 'aim' && input.type === 'throw') {
      this.lineUp = within(input.y, 1);
      this.throwStone(within(input.angle, MAX_ANGLE), Math.max(0, within(input.power, 1)), within(input.curl, 1));
    }
  }

  private view() {
    const worth = this.worth();
    const players = this.order.map((id, i): CurlPlayer => {
      const p = this.ctx.players().find((o) => o.id === id);
      return { id, name: p?.name ?? '', color: p?.color ?? '#ffffff', left: this.left[i], worth: worth[i], points: this.points.get(id) ?? 0, place: this.places.get(id) ?? null, gamePoints: this.gamePoints.get(id) ?? 0 };
    });
    const stones = this.order.length * stonesEach(this.order.length);
    return {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      msLeft: Math.max(0, this.phaseEndsAt - Date.now()),
      players,
      turn: this.turn,
      lineUp: this.lineUp,
      stone: Math.min(stones, stones - this.left.reduce((a, b) => a + b, 0) + (this.phase === 'aim' ? 1 : 0)),
      stones,
    };
  }

  syncHost() {
    const round = (v: number) => Math.round(v * 10) / 10;
    const view: CurlHostView = { ...this.view(), ice: this.ice.map(({ id, who, x, y }) => ({ id, who, x: round(x), y: round(y) })), moving: this.moving, knocks: this.knocks };
    this.knocks = [];
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const view: CurlPlayerView = { ...this.view(), me: this.order.indexOf(playerId), score: player.score };
    this.ctx.sendPlayer(playerId, view);
  }

  private syncAll() {
    this.syncHost();
    for (const p of this.ctx.players()) this.syncPlayer(p.id);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    if (this.ticker) clearInterval(this.ticker);
    this.timer = this.ticker = null;
  }
}

export const curlUp: MiniGameDefinition = {
  info: CURL_UP,
  create: (ctx, _modeId, options) => new CurlUp(ctx, options.puzzles),
};
