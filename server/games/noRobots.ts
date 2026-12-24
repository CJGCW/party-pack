import {
  NO_ROBOTS,
  PLAIN_MODIFIER_POINTS,
  ROBOTS_AND_OUT,
  SHIELD_OF_WHITE,
  SPINS,
  SQUARES,
  WHITE_SHOWING,
  WHITE_SQUARES,
  nextDoor,
  type Face,
  type Kept,
  type Landed,
  type RobotsHostView,
  type RobotsInput,
  type RobotsPhase,
  type RobotsPlayerView,
} from '../../shared/games/noRobots';
import type { ModifierId } from '../../shared/tickets/modifiers';
import { ROUND_SCORES_MS } from '../../shared/timing';
import type { GameContext, GameOptions, MiniGame, MiniGameDefinition } from './MiniGame';
import { shuffle } from './questions';

const INTRO_MS = 3_200;
const READY_MS = 1_800;
/** Stop presses itself after this. */
export const RUN_MS = 8_000;
/** The light slowing down, and a moment on the square. */
const SLOW_MS = 1_450;
/** Any other choice. */
export const CHOICE_MS = 10_000;
/** The last spin's landed, so there's nothing to choose. */
const SHOW_MS = 2_000;
const ROBOT_MS = 3_200;
const KEPT_MS = 2_600;
const RESULT_MS = 5_000;
/** The board turns over this often while the light's going. */
const TURN_OVER_MS = 1_000;
/** A puzzle's over after this many spins, just in case. */
export const MOST_SPINS = 60;

export interface Seat {
  id: string;
  bank: number;
  modifiers: ModifierId[];
  /** Their own spins, and ones passed to them, which go first and have to be used. */
  spins: number;
  passed: number;
  robots: number;
  out: boolean;
  /** They've had their turn (they can still be passed another). */
  played: boolean;
}

/** One round of everyone's spins: the rules, without the clock. */
export class RobotsPuzzle {
  readonly seats: Seat[];
  faces: number[];
  white: { square: number; id: ModifierId } | null = null;
  seat: Seat | null = null;
  pile = 0;
  pileModifiers: ModifierId[] = [];
  target: number | null = null;
  landed: Landed | null = null;
  landings = 0;
  kept: Kept | null = null;
  totalSpins = 0;
  /** Passed spins after they'd had their turn, so they're on next. */
  private again: Seat | null = null;

  constructor(
    /** In turn order. */
    ids: string[],
    /** Modifiers this player could find: none of the ones they hold. */
    private readonly finds: (id: string) => ModifierId[] = () => [],
    private readonly random: () => number = Math.random,
  ) {
    this.seats = ids.map((id) => ({ id, bank: 0, modifiers: [], spins: SPINS, passed: 0, robots: 0, out: false, played: false }));
    this.faces = SQUARES.map((s, i) => (WHITE_SQUARES.includes(i) ? this.plain(i) : Math.floor(this.random() * s.faces.length)));
  }

  /** The other side of a square that can have a modifier on it. */
  private plain(square: number) {
    return SQUARES[square].faces.findIndex((f) => f.is !== 'modifier');
  }
  face(square: number): Face {
    return SQUARES[square].faces[this.faces[square]];
  }

  /** What could come up on a white square now. */
  private findable() {
    if (!this.seat) return [];
    const has = [...this.seat.modifiers, ...this.pileModifiers];
    return this.finds(this.seat.id).filter((id) => !has.includes(id));
  }

  private setWhite(white: { square: number; id: ModifierId } | null) {
    this.white = white;
    for (const i of WHITE_SQUARES) this.faces[i] = white?.square === i ? SQUARES[i].faces.findIndex((f) => f.is === 'modifier') : this.plain(i);
  }

  /** Every square might turn over. */
  turnOver() {
    this.faces = this.faces.map((f, i) => (!WHITE_SQUARES.includes(i) && this.random() < 0.5 ? 1 - f : f));
    const can = this.findable();
    if (!can.length || this.random() >= WHITE_SHOWING) return this.setWhite(null);
    const square = WHITE_SQUARES[Math.floor(this.random() * WHITE_SQUARES.length)];
    // (One that's up already doesn't change into another.)
    if (this.white?.square === square && can.includes(this.white.id)) return;
    const rest = can.filter((id) => id !== 'shield');
    const shield = can.includes('shield') && this.random() < SHIELD_OF_WHITE;
    if (!shield && !rest.length) return this.setWhite(null);
    this.setWhite({ square, id: shield ? 'shield' : rest[Math.floor(this.random() * rest.length)] });
  }

  begin(seat: Seat) {
    this.seat = seat;
    seat.played = true;
    this.pileModifiers = [];
    this.pile = 0;
    // Spins from someone else have to be earned: what's banked is back in the pile until they're used.
    if (seat.passed > 0) {
      this.pile = seat.bank;
      seat.bank = 0;
    }
    this.target = null;
    this.landed = null;
    this.kept = null;
    if (this.white && !this.findable().includes(this.white.id)) this.setWhite(null);
  }

  /** Who's on next, passing over anyone who's gone (they give up their spins). Null when everyone's had their turn. */
  next(here: (id: string) => boolean): Seat | null {
    const again = this.again;
    this.again = null;
    for (const s of this.seats) {
      if (here(s.id)) continue;
      s.spins = s.passed = 0;
      s.played = true;
    }
    if (again && again.passed > 0) return again;
    return this.seats.find((s) => !s.played && !s.out) ?? null;
  }

  get canSpin() {
    return !!this.seat && !this.seat.out && this.seat.spins + this.seat.passed > 0 && this.totalSpins < MOST_SPINS;
  }
  get canKeep() {
    return !!this.seat && this.seat.passed === 0 && (this.pile > 0 || this.pileModifiers.length > 0);
  }

  /** Uses a spin: the light stops on a square, any as likely as another. */
  stop() {
    const seat = this.seat!;
    if (seat.passed > 0) seat.passed--;
    else seat.spins--;
    this.totalSpins++;
    this.target = Math.floor(this.random() * SQUARES.length);
  }

  side(way: -1 | 1) {
    this.target = nextDoor(this.target!, way);
    return this.land();
  }

  /** Whatever's on the square the light's stopped on. */
  land(): Landed {
    const seat = this.seat!;
    const face = this.face(this.target!);
    this.landings++;
    this.landed = this.take(seat, face);
    return this.landed;
  }

  private take(seat: Seat, face: Face): Landed {
    switch (face.is) {
      case 'points':
        this.pile += face.points;
        if (face.spin) seat.spins++;
        return { is: 'points', points: face.points, spin: !!face.spin, jackpot: !!face.jackpot };
      case 'double':
        this.pile *= 2;
        return { is: 'double' };
      case 'mystery': {
        const points = face.from + face.step * Math.floor(this.random() * ((face.to - face.from) / face.step + 1));
        this.pile += points;
        return { is: 'mystery', points };
      }
      case 'sides':
        return { is: 'sides' };
      case 'modifier': {
        const id = this.white?.id;
        if (!id || !this.findable().includes(id)) {
          this.pile += PLAIN_MODIFIER_POINTS;
          return { is: 'points', points: PLAIN_MODIFIER_POINTS, spin: false, jackpot: false };
        }
        this.pileModifiers.push(id);
        return { is: 'modifier', id };
      }
      case 'robot': {
        const lost = this.pile;
        const lostModifiers = this.pileModifiers;
        this.pile = 0;
        this.pileModifiers = [];
        seat.spins += seat.passed;
        seat.passed = 0;
        seat.out = ++seat.robots >= ROBOTS_AND_OUT;
        return { is: 'robot', lost, lostModifiers, out: seat.out };
      }
    }
  }

  /** The spin's landed and been seen: a modifier that's been taken isn't there for the next. */
  spinAgain() {
    this.target = null;
    this.landed = null;
    if (this.white && !this.findable().includes(this.white.id)) this.setWhite(null);
  }

  /** Who gets the spins left over: whoever has the most banked, or the next of those in turn order. */
  heir(here: (id: string) => boolean): Seat | null {
    const seat = this.seat;
    if (!seat) return null;
    const at = this.seats.indexOf(seat);
    const others = [...this.seats.slice(at + 1), ...this.seats.slice(0, at)].filter((s) => !s.out && here(s.id));
    return others.reduce<Seat | null>((best, s) => (!best || s.bank > best.bank ? s : best), null);
  }

  /** The pile goes in the bank, and the turn's over. */
  keep(here: (id: string) => boolean): Kept {
    const seat = this.seat!;
    const spins = seat.out ? 0 : seat.spins;
    const to = spins > 0 ? this.heir(here) : null;
    this.kept = { points: this.pile, modifiers: this.pileModifiers, spins: to ? spins : 0, to: to?.id ?? null };
    this.bankPile();
    if (to) {
      to.passed += spins;
      if (to.played) this.again = to;
    }
    return this.kept;
  }

  /** They've gone, or the puzzle's been going on too long: nobody gets their spins. */
  bankPile() {
    const seat = this.seat;
    if (!seat) return;
    seat.bank += this.pile;
    seat.modifiers.push(...this.pileModifiers);
    this.pile = 0;
    this.pileModifiers = [];
    seat.spins = seat.passed = 0;
  }
}

class NoRobots implements MiniGame {
  private phase: RobotsPhase = 'intro';
  private puzzleNumber = 0;
  /** Turn order, whoever starts. */
  private order: string[] = [];
  private puzzle!: RobotsPuzzle;
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private turning: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalPuzzles: number,
    private readonly finds: GameOptions['finds'],
  ) {}

  start() {
    this.order = shuffle(this.ctx.players().map((p) => p.id));
    this.startPuzzle();
  }

  private readonly here = (id: string) => !!this.ctx.players().find((p) => p.id === id)?.connected;

  private setPhase(phase: RobotsPhase, ms: number, next: () => void) {
    this.stopClocks();
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private startPuzzle() {
    // Anyone who's joined since goes last.
    for (const p of this.ctx.players()) if (!this.order.includes(p.id)) this.order.push(p.id);
    const first = this.puzzleNumber++ % this.order.length;
    const order = [...this.order.slice(first), ...this.order.slice(0, first)].filter(this.here);
    this.puzzle = new RobotsPuzzle(order, (id) => this.finds?.for(id) ?? []);
    const starts = this.puzzle.next(this.here);
    if (!starts) return this.endPuzzle();
    this.puzzle.begin(starts);
    this.setPhase('intro', INTRO_MS, () => this.run());
  }

  private nextTurn() {
    const seat = this.puzzle.totalSpins < MOST_SPINS ? this.puzzle.next(this.here) : null;
    if (!seat) return this.endPuzzle();
    this.puzzle.begin(seat);
    this.setPhase('ready', READY_MS, () => this.run());
  }

  /** Someone who's gone has their pile banked, and their spins are given up. */
  private gone() {
    if (this.here(this.puzzle.seat!.id)) return false;
    this.puzzle.bankPile();
    this.nextTurn();
    return true;
  }

  private run() {
    if (this.gone()) return;
    this.puzzle.spinAgain();
    this.setPhase('run', RUN_MS, () => this.gone() || this.stop());
    this.turning = setInterval(() => {
      this.puzzle.turnOver();
      this.syncHost();
    }, TURN_OVER_MS);
  }

  private stop() {
    this.puzzle.stop();
    this.setPhase('slow', SLOW_MS, () => {
      if (this.puzzle.face(this.puzzle.target!).is !== 'sides') return this.landed(this.puzzle.land());
      this.puzzle.land();
      this.setPhase('sides', CHOICE_MS, () => this.side(Math.random() < 0.5 ? -1 : 1));
    });
  }

  private side(way: -1 | 1) {
    this.landed(this.puzzle.side(way));
  }

  private landed(l: Landed) {
    const p = this.puzzle;
    if (l.is === 'robot') return this.setPhase('robot', ROBOT_MS, () => (p.canSpin ? this.ask() : this.nextTurn()));
    this.ask();
  }

  /** Spin again, or keep it: whichever of those they can do. */
  private ask() {
    const p = this.puzzle;
    this.setPhase('show', p.canSpin ? CHOICE_MS : SHOW_MS, () => {
      if (this.gone()) return;
      if (p.canSpin && !p.canKeep) this.run();
      else this.keep();
    });
  }

  private keep() {
    this.puzzle.keep(this.here);
    this.setPhase('kept', KEPT_MS, () => this.nextTurn());
  }

  private endPuzzle() {
    const { seats } = this.puzzle;
    this.puzzle.bankPile();
    this.puzzle.seat = null;
    for (const s of seats) {
      this.ctx.addScore(s.id, s.bank);
      this.gamePoints.set(s.id, (this.gamePoints.get(s.id) ?? 0) + s.bank);
      if (s.modifiers.length) this.finds?.give(s.id, s.modifiers);
    }
    this.ctx.puzzleOver?.(seats.map((s) => ({ id: s.id, score: s.bank })));
    this.setPhase('result', RESULT_MS, () => {
      if (this.puzzleNumber < this.totalPuzzles) this.startPuzzle();
      // With a single puzzle, round scores would just repeat the result, so skip them.
      else if (this.totalPuzzles === 1) this.ctx.finish();
      else this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
    });
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as RobotsInput;
    const p = this.puzzle;
    if (!input || p?.seat?.id !== playerId) return;
    if (input.type === 'stop' && this.phase === 'run') this.stop();
    else if (input.type === 'side' && this.phase === 'sides' && (input.way === -1 || input.way === 1)) this.side(input.way);
    else if (input.type === 'spin' && this.phase === 'show' && p.canSpin) this.run();
    else if (input.type === 'keep' && this.phase === 'show' && p.canKeep && p.canSpin) this.keep();
  }

  private base(): RobotsHostView {
    const p = this.puzzle;
    return {
      phase: this.phase,
      puzzleNumber: this.puzzleNumber,
      totalPuzzles: this.totalPuzzles,
      faces: p.faces,
      white: p.white,
      target: p.target,
      turn: p.seat?.id ?? null,
      pile: p.pile,
      pileModifiers: p.pileModifiers,
      spins: p.seat ? p.seat.spins + p.seat.passed : 0,
      passed: p.seat?.passed ?? 0,
      // (Where it's going to stop is said, so the light can get there; what's on a "?" isn't.)
      landed: p.landed,
      landings: p.landings,
      kept: p.kept,
      canSpin: p.canSpin,
      canKeep: p.canKeep,
      heir: p.seat && p.seat.spins > 0 ? (p.heir(this.here)?.id ?? null) : null,
      players: this.ctx.players().map((pl) => {
        const s = p.seats.find((o) => o.id === pl.id);
        return {
          id: pl.id,
          name: pl.name,
          color: pl.color,
          connected: pl.connected,
          playing: !!s,
          bank: s?.bank ?? 0,
          modifiers: s?.modifiers ?? [],
          robots: s?.robots ?? 0,
          out: !!s?.out,
          played: !s || s.played,
          spins: s ? s.spins + s.passed : 0,
          gamePoints: this.gamePoints.get(pl.id) ?? 0,
        };
      }),
      msLeft: Math.max(0, this.phaseEndsAt - Date.now()),
    };
  }

  syncHost() {
    this.ctx.sendHost(this.base());
  }

  syncPlayer(playerId: string) {
    this.ctx.sendPlayer(playerId, { ...this.base(), myId: playerId } satisfies RobotsPlayerView);
  }

  private syncAll() {
    this.syncHost();
    for (const p of this.ctx.players()) this.syncPlayer(p.id);
  }

  private stopClocks() {
    if (this.timer) clearTimeout(this.timer);
    if (this.turning) clearInterval(this.turning);
    this.timer = this.turning = null;
  }

  dispose() {
    this.stopClocks();
  }
}

export const noRobots: MiniGameDefinition = {
  info: NO_ROBOTS,
  create: (ctx, _modeId, options) => new NoRobots(ctx, options.puzzles, options.finds),
};
