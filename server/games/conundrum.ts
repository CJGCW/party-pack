import {
  CONUNDRUM,
  CONUNDRUM_LETTERS,
  type ConundrumHostView,
  type ConundrumInput,
  type ConundrumPhase,
  type ConundrumPlayerView,
} from '../../shared/games/conundrum';
import type { ShownAnswer } from '../../shared/everyoneAnswers';
import { racePoints } from '../../shared/scoring';
import { PUZZLE_RESULT_MS, ROUND_SCORES_MS } from '../../shared/timing';
import { dealConundrum, scramble } from './conundrum/words';
import { define } from './definitions';
import { EveryoneAnswers } from './everyoneAnswers';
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

/** Just the letters, up to a whole word. */
const lettersOf = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, CONUNDRUM_LETTERS);

class Conundrum implements MiniGame {
  private phase: ConundrumPhase = 'ready';
  private puzzleIndex = 0;
  private word = '';
  private letters = '';
  /** What was on the clock when it last started or stopped. */
  private clockLeft = CLOCK_MS;
  private readonly buzz: EveryoneAnswers;
  private out = new Set<string>();
  private answers: ShownAnswer[] = [];
  private shares = new Map<string, number>();
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalPuzzles: number,
    private readonly tickets = false,
  ) {
    this.buzz = new EveryoneAnswers(
      ctx,
      (id) => !this.out.has(id),
      () => this.syncAll(),
      () => this.allIn(),
    );
  }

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
    this.out.clear();
    this.answers = [];
    this.shares.clear();
    this.setPhase('ready', READY_MS, () => this.runClock());
  }

  private runClock() {
    this.setPhase('solve', this.clockLeft, () => this.reveal());
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as ConundrumInput;
    if (input?.type === 'buzz') this.buzzIn(playerId);
    if (this.phase !== 'buzzed') return;
    if (input?.type === 'answer') this.buzz.answer(playerId, lettersOf(String(input.word ?? '')));
    else if (input?.type === 'wait') this.buzz.wait(playerId);
    else if (input?.type === 'think') this.buzz.think(playerId);
  }

  private buzzIn(playerId: string) {
    // First buzz wins; the server decides, so ties can't happen.
    if (this.phase !== 'solve' || this.out.has(playerId)) return;
    this.clockLeft = this.msLeft();
    this.answers = [];
    this.buzz.open(playerId);
    this.setPhase('buzzed', ANSWER_MS, () => this.allIn());
  }

  /** Every answer's in, or time's up: mark them all together. */
  private allIn() {
    const { answers, shares } = this.buzz.close(racePoints(this.clockLeft, CLOCK_MS, 0, 0), (text) => text === this.word);
    this.answers = answers;
    if (shares.size) {
      this.shares = shares;
      for (const a of answers) {
        if (!a.points) continue;
        this.gamePoints.set(a.playerId, (this.gamePoints.get(a.playerId) ?? 0) + a.points);
        this.ctx.addScore(a.playerId, a.points);
      }
      return this.reveal();
    }
    // Nobody had it: everyone who answered is out, and the clock starts again for anyone who waited.
    for (const a of answers) this.out.add(a.playerId);
    if (!this.anyoneIn()) return this.reveal();
    this.clockLeft = Math.max(this.clockLeft, LAST_CHANCE_MS);
    this.runClock();
  }

  /** As a wrong answer if they'd buzzed; otherwise they sit this one out. */
  giveUp(playerId: string) {
    if (!this.canGiveUp(playerId)) return;
    if (this.phase === 'buzzed') return this.buzz.answer(playerId, '');
    this.out.add(playerId);
    if (this.anyoneIn()) this.syncAll();
    else this.reveal();
  }

  private canGiveUp(playerId: string) {
    if (this.out.has(playerId)) return false;
    return this.phase === 'solve' || (this.phase === 'buzzed' && this.buzz.buzzerId === playerId && this.buzz.replyOf(playerId) === 'thinking');
  }

  private anyoneIn() {
    return this.ctx.players().some((p) => p.connected && !this.out.has(p.id));
  }

  private reveal() {
    this.ctx.puzzleOver?.(this.ctx.players().map((p) => ({ id: p.id, share: this.shares.get(p.id) ?? 0, did: { amount: this.shares.has(p.id) ? 1 : 0, of: 'solved' } })));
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
      buzzerId: this.buzz.buzzerId,
      answers: this.answers,
      players: this.ctx.players().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.score,
        gamePoints: this.gamePoints.get(p.id) ?? 0,
        out: this.out.has(p.id),
        reply: this.buzz.replyOf(p.id),
      })),
      answer: this.shownAnswer,
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const out = this.out.has(playerId);
    const { buzzerId } = this.buzz;
    const reply = this.buzz.replyOf(playerId);
    const view: ConundrumPlayerView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      letters: this.phase === 'ready' ? '' : this.letters,
      msLeft: this.msLeft(),
      canBuzz: this.phase === 'solve' && !out,
      answering: buzzerId === playerId && reply === 'thinking',
      out,
      buzzerName: buzzerId ? this.nameOf(buzzerId) : null,
      answers: this.answers,
      reply: buzzerId === playerId ? null : reply,
      myAnswer: this.buzz.textOf(playerId),
      tickets: this.tickets,
      answer: this.shownAnswer,
      points: this.phase === 'reveal' ? (this.answers.find((a) => a.playerId === playerId)?.points ?? 0) : 0,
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
    this.buzz.stop();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

export const conundrum: MiniGameDefinition = {
  info: CONUNDRUM,
  create: (ctx, _modeId, options) => new Conundrum(ctx, options.puzzles, options.tickets),
};
