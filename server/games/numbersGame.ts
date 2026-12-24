import {
  DEAL_MS,
  LARGE,
  MAX_LARGE,
  NUMBERS_GAME,
  SMALL,
  TARGET_MAX,
  TARGET_MIN,
  TILE_COUNT,
  work,
  type DrawnTile,
  type Made,
  type NumbersHostView,
  type NumbersInput,
  type NumbersModeId,
  type NumbersPhase,
  type NumbersPlayerView,
  type Step,
} from '../../shared/games/numbersGame';
import { puzzlePoints } from '../../shared/scoring';
import { PUZZLE_RESULT_MS, ROUND_SCORES_MS } from '../../shared/timing';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';
import { solve } from './numbersGame/solver';

/** Time to say how many large numbers, before it's picked for them. */
const PICK_MS = 10_000;
/** A picker who's dropped out gets it picked for them quickly. */
const AWAY_PICK_MS = 800;
const SOLVE_MS = 30_000;
/** A little longer than other games: there are sums to read. */
const REVEAL_MS = PUZZLE_RESULT_MS + 4_000;

/**
 * The show's 10, 7 and 5 points on the shared scale: 1,000 for the target (or for getting as close
 * as the tiles allow, if it can't be made), 700 within 5 of it, 500 within 10.
 */
export function pointsFor(off: number, bestOff: number): number {
  if (off <= bestOff) return puzzlePoints(1);
  return off <= 5 ? puzzlePoints(0.7) : off <= 10 ? puzzlePoints(0.5) : 0;
}

/** Draws `large` tiles from the top row and the rest from the small ones, no tile twice. */
export function drawTiles(mode: NumbersModeId, large: number): DrawnTile[] {
  const take = (row: DrawnTile[], n: number) => {
    for (let i = row.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [row[i], row[j]] = [row[j], row[i]];
    }
    return row.slice(0, n);
  };
  // Which number's behind which tile is shuffled too, as the board's face down.
  const behind = (values: number[], first: number) => {
    const slots = values.map((_, i) => first + i);
    return take(slots.map((slot) => ({ slot, value: 0 })), slots.length).map((t, i) => ({ ...t, value: values[i] }));
  };
  const tops = LARGE[mode];
  return [...take(behind(tops, 0), large), ...take(behind(SMALL, tops.length), TILE_COUNT - large)];
}

class NumbersGame implements MiniGame {
  private phase: NumbersPhase = 'pick';
  private puzzleIndex = 0;
  private pickerId = '';
  private tiles: DrawnTile[] = [];
  private target = 0;
  private best: Made = { value: 0, steps: [] };
  /** Each player's sums as they stand, and the closest they've made at any point, which counts. */
  private steps = new Map<string, Step[]>();
  private made = new Map<string, Made>();
  private locked = new Set<string>();
  private gaveUp = new Set<string>();
  private lastPoints = new Map<string, number>();
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private phaseMs = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly mode: NumbersModeId,
    private readonly totalPuzzles: number,
  ) {}

  start() {
    this.startPuzzle(0);
  }

  private setPhase(phase: NumbersPhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseMs = ms;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private startPuzzle(index: number) {
    this.puzzleIndex = index;
    this.tiles = [];
    for (const m of [this.steps, this.made, this.locked, this.gaveUp, this.lastPoints]) m.clear();
    // The picker goes round the players still here, one per puzzle.
    const here = this.ctx.players().filter((p) => p.connected);
    const pool = here.length > 0 ? here : this.ctx.players();
    const picker = pool[index % pool.length];
    this.pickerId = picker?.id ?? '';
    this.setPhase('pick', picker?.connected ? PICK_MS : AWAY_PICK_MS, () => this.deal(Math.floor(Math.random() * (MAX_LARGE + 1))));
  }

  private deal(large: number) {
    this.tiles = drawTiles(this.mode, large);
    this.target = TARGET_MIN + Math.floor(Math.random() * (TARGET_MAX - TARGET_MIN + 1));
    this.best = solve(this.numbers, this.target);
    this.setPhase('deal', DEAL_MS, () => this.setPhase('solve', SOLVE_MS, () => this.reveal()));
  }

  private get numbers() {
    return this.tiles.map((t) => t.value);
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as NumbersInput;
    if (input?.type === 'pick') {
      const { large } = input;
      if (this.phase === 'pick' && playerId === this.pickerId && Number.isInteger(large) && large >= 0 && large <= MAX_LARGE) this.deal(large);
      return;
    }
    if (this.phase !== 'solve' || this.locked.has(playerId)) return;
    if (input?.type === 'work') this.takeWork(playerId, input);
    else if (input?.type === 'lock' && this.made.has(playerId)) this.lock(playerId);
  }

  /** Checks the sums here rather than trusting the phone, and keeps the closest number they've ever made. */
  private takeWork(playerId: string, input: Extract<NumbersInput, { type: 'work' }>) {
    if (!Array.isArray(input.steps) || input.steps.length >= TILE_COUNT) return;
    const steps = input.steps.map((s) => ({ a: Number(s?.a), op: s?.op, b: Number(s?.b) }));
    const done = work(this.numbers, steps);
    if (!done) return;
    this.steps.set(playerId, steps);
    const offer = (value: number, using: Step[]) => {
      const was = this.made.get(playerId);
      if (!was || this.off(value) < this.off(was.value)) this.made.set(playerId, { value, steps: using });
    };
    steps.forEach((_, i) => offer(done.values[TILE_COUNT + i], this.needed(steps, i)));
    if (Number.isInteger(input.hold) && input.hold! >= 0 && input.hold! < TILE_COUNT) offer(this.numbers[input.hold!], []);
    if (this.made.has(playerId) && this.off(this.made.get(playerId)!.value) === 0) this.lock(playerId);
    // Working only matters to their own phone (the TV doesn't show it).
    else this.syncPlayer(playerId);
  }

  /** Just the sums that go into sum `last`, renumbered to follow on from the tiles. */
  private needed(steps: Step[], last: number): Step[] {
    const uses = new Set<number>();
    const visit = (i: number) => {
      uses.add(i);
      for (const n of [steps[i].a, steps[i].b]) if (n >= TILE_COUNT) visit(n - TILE_COUNT);
    };
    visit(last);
    const order = [...uses].sort((p, q) => p - q);
    const id = (n: number) => (n < TILE_COUNT ? n : TILE_COUNT + order.indexOf(n - TILE_COUNT));
    return order.map((i) => ({ a: id(steps[i].a), op: steps[i].op, b: id(steps[i].b) }));
  }

  private off(value: number) {
    return Math.abs(value - this.target);
  }

  giveUp(playerId: string) {
    if (this.phase !== 'solve' || this.locked.has(playerId)) return;
    this.gaveUp.add(playerId);
    this.made.delete(playerId);
    this.lock(playerId);
  }

  /** Reveal as soon as everyone still here is done. */
  private lock(playerId: string) {
    this.locked.add(playerId);
    const connected = this.ctx.players().filter((p) => p.connected);
    if (connected.every((p) => this.locked.has(p.id))) this.reveal();
    else this.syncAll();
  }

  private reveal() {
    for (const [playerId, { value }] of this.made) {
      const points = pointsFor(this.off(value), this.off(this.best.value));
      if (points === 0) continue;
      this.lastPoints.set(playerId, points);
      this.gamePoints.set(playerId, (this.gamePoints.get(playerId) ?? 0) + points);
      this.ctx.addScore(playerId, points);
    }
    this.ctx.puzzleOver?.(this.ctx.players().map((p) => ({ id: p.id, points: this.lastPoints.get(p.id) ?? 0 })));
    const isLast = this.puzzleIndex >= this.totalPuzzles - 1;
    this.setPhase('reveal', REVEAL_MS, () => {
      if (!isLast) this.startPuzzle(this.puzzleIndex + 1);
      // With a single puzzle, round scores would just repeat the reveal, so skip them.
      else if (this.totalPuzzles === 1) this.ctx.finish();
      else this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
    });
  }

  private msLeft() {
    return Math.max(0, this.phaseEndsAt - Date.now());
  }

  private get revealing() {
    return this.phase === 'reveal' || this.phase === 'gameEnd';
  }

  /** The target stays secret while it's spinning. */
  private get shownTarget() {
    return this.phase === 'solve' || this.revealing ? this.target : null;
  }

  private pickerName() {
    return this.ctx.players().find((p) => p.id === this.pickerId)?.name ?? '';
  }

  syncHost() {
    const view: NumbersHostView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      tiles: this.tiles,
      target: this.shownTarget,
      pickerName: this.pickerName(),
      msLeft: this.msLeft(),
      phaseMs: this.phaseMs,
      players: this.ctx.players().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.score,
        gamePoints: this.gamePoints.get(p.id) ?? 0,
        locked: this.locked.has(p.id),
        made: this.revealing ? (this.made.get(p.id)?.value ?? null) : null,
        points: this.lastPoints.get(p.id) ?? 0,
      })),
      best: this.revealing ? this.best : null,
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const view: NumbersPlayerView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      tiles: this.numbers,
      target: this.shownTarget,
      isPicker: playerId === this.pickerId,
      pickerName: this.pickerName(),
      msLeft: this.msLeft(),
      steps: this.steps.get(playerId) ?? [],
      made: this.made.get(playerId) ?? null,
      locked: this.locked.has(playerId),
      points: this.lastPoints.get(playerId) ?? 0,
      gamePoints: this.gamePoints.get(playerId) ?? 0,
      score: player.score,
      best: this.revealing ? this.best : null,
      canGiveUp: this.phase === 'solve' && !this.locked.has(playerId),
      gaveUp: this.phase === 'solve' && this.gaveUp.has(playerId),
    };
    this.ctx.sendPlayer(playerId, view);
  }

  private syncAll() {
    this.syncHost();
    for (const p of this.ctx.players()) this.syncPlayer(p.id);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

export const numbersGame: MiniGameDefinition = {
  info: NUMBERS_GAME,
  create: (ctx, modeId, options) => new NumbersGame(ctx, modeId === 'nasty' ? 'nasty' : 'standard', options.puzzles),
};
