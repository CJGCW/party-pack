import {
  CONUNDRUM,
  CONUNDRUM_LETTERS,
  type ConundrumGuess,
  type ConundrumHostView,
  type ConundrumInput,
  type ConundrumPhase,
  type ConundrumPlayerView,
} from '../../shared/games/conundrum';
import { racePoints } from '../../shared/scoring';
import { PUZZLE_RESULT_MS, ROUND_SCORES_MS } from '../../shared/timing';
import { dealConundrum, scramble } from './conundrum/words';
import { define } from './definitions';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';

/** Letters face down, fingers on buzzers. */
const READY_MS = 3_000;
/** The clock. It stops while someone's answering. */
const CLOCK_MS = 30_000;
/** Time to spell the word after buzzing. */
const ANSWER_MS = 12_000;
/** Someone else gets at least this long after a wrong answer, even with the clock nearly out. */
const LAST_CHANCE_MS = 3_000;
const REVEAL_MS = PUZZLE_RESULT_MS + 2_000;

class Conundrum implements MiniGame {
  private phase: ConundrumPhase = 'ready';
  private puzzleIndex = 0;
  private word = '';
  private letters = '';
  /** What was on the clock when it last started or stopped. */
  private clockLeft = CLOCK_MS;
  private buzzerId: string | null = null;
  private out = new Set<string>();
  private lastGuess: ConundrumGuess | null = null;
  private solvedBy: string | null = null;
  private points = 0;
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalPuzzles: number,
  ) {}

  start() {
    this.startPuzzle(0);
  }

  private setPhase(phase: ConundrumPhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private startPuzzle(index: number) {
    this.puzzleIndex = index;
    this.word = dealConundrum();
    this.letters = scramble(this.word);
    this.clockLeft = CLOCK_MS;
    this.buzzerId = null;
    this.out.clear();
    this.lastGuess = null;
    this.solvedBy = null;
    this.points = 0;
    this.setPhase('ready', READY_MS, () => this.runClock());
  }

  private runClock() {
    this.buzzerId = null;
    this.setPhase('solve', this.clockLeft, () => this.reveal());
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as ConundrumInput;
    if (input?.type === 'buzz') this.buzz(playerId);
    else if (input?.type === 'answer') this.answer(playerId, String(input.word ?? ''));
  }

  private buzz(playerId: string) {
    // First buzz wins; the server decides, so ties can't happen.
    if (this.phase !== 'solve' || this.out.has(playerId)) return;
    this.clockLeft = this.msLeft();
    this.buzzerId = playerId;
    this.lastGuess = null;
    this.setPhase('buzzed', ANSWER_MS, () => this.wrong(playerId, ''));
  }

  private answer(playerId: string, text: string) {
    if (this.phase !== 'buzzed' || this.buzzerId !== playerId) return;
    const word = text
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, CONUNDRUM_LETTERS);
    if (word !== this.word) return this.wrong(playerId, word);
    this.lastGuess = { playerId, name: this.nameOf(playerId), text: word, correct: true };
    this.solvedBy = playerId;
    this.points = racePoints(this.clockLeft, CLOCK_MS, 0, 0);
    this.gamePoints.set(playerId, (this.gamePoints.get(playerId) ?? 0) + this.points);
    this.ctx.addScore(playerId, this.points);
    this.reveal();
  }

  /** Out of this one; the clock starts again for anyone left. */
  private wrong(playerId: string, text: string) {
    this.out.add(playerId);
    this.lastGuess = { playerId, name: this.nameOf(playerId), text, correct: false };
    if (!this.anyoneIn()) return this.reveal();
    this.clockLeft = Math.max(this.clockLeft, LAST_CHANCE_MS);
    this.runClock();
  }

  /** As a wrong answer if they'd buzzed; otherwise they sit this one out. */
  giveUp(playerId: string) {
    if (!this.canGiveUp(playerId)) return;
    if (this.phase === 'buzzed') return this.wrong(playerId, '');
    this.out.add(playerId);
    if (this.anyoneIn()) this.syncAll();
    else this.reveal();
  }

  private canGiveUp(playerId: string) {
    if (this.out.has(playerId)) return false;
    return this.phase === 'solve' || (this.phase === 'buzzed' && this.buzzerId === playerId);
  }

  private anyoneIn() {
    return this.ctx.players().some((p) => p.connected && !this.out.has(p.id));
  }

  private reveal() {
    this.buzzerId = null;
    this.ctx.puzzleOver?.(this.ctx.players().map((p) => ({ id: p.id, share: p.id === this.solvedBy ? 1 : 0, did: { amount: p.id === this.solvedBy ? 1 : 0, of: 'solved' } })));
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

  private nameOf(playerId: string | null) {
    return this.ctx.players().find((p) => p.id === playerId)?.name ?? '?';
  }

  private get shownAnswer() {
    return this.phase === 'reveal' || this.phase === 'gameEnd' ? { word: this.word, definition: define(this.word) } : null;
  }

  syncHost() {
    const view: ConundrumHostView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      letters: this.phase === 'ready' ? '' : this.letters,
      msLeft: this.msLeft(),
      clockLeft: this.phase === 'solve' ? this.msLeft() : this.clockLeft,
      clockMs: CLOCK_MS,
      buzzerId: this.buzzerId,
      lastGuess: this.lastGuess,
      players: this.ctx.players().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.score,
        gamePoints: this.gamePoints.get(p.id) ?? 0,
        out: this.out.has(p.id),
      })),
      answer: this.shownAnswer,
      solvedBy: this.solvedBy,
      points: this.points,
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const out = this.out.has(playerId);
    const view: ConundrumPlayerView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      letters: this.phase === 'ready' ? '' : this.letters,
      msLeft: this.msLeft(),
      canBuzz: this.phase === 'solve' && !out,
      answering: this.phase === 'buzzed' && this.buzzerId === playerId,
      out,
      buzzerName: this.buzzerId ? this.nameOf(this.buzzerId) : null,
      lastGuess: this.lastGuess,
      answer: this.shownAnswer,
      solvedByName: this.solvedBy ? this.nameOf(this.solvedBy) : null,
      points: this.solvedBy === playerId ? this.points : 0,
      gamePoints: this.gamePoints.get(playerId) ?? 0,
      score: player.score,
      canGiveUp: this.canGiveUp(playerId),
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

export const conundrum: MiniGameDefinition = {
  info: CONUNDRUM,
  create: (ctx, _modeId, options) => new Conundrum(ctx, options.puzzles),
};
