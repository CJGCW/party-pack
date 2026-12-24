import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HIDDEN,
  TOSS_UP,
  layoutPuzzle,
  normalizeAnswer,
  type TossUpHostView,
  type TossUpInput,
  type TossUpPhase,
  type TossUpPlayerView,
} from '../../shared/games/tossUp';
import type { ShownAnswer } from '../../shared/everyoneAnswers';
import { EveryoneAnswers } from './everyoneAnswers';
import { PUZZLE_RESULT_MS, ROUND_SCORES_MS } from '../../shared/timing';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';

/**
 * Every puzzle is worth the same: there's no way to tell how hard a puzzle is, so
 * none should count for more.
 */
const PUZZLE_VALUE = 750;

const INTRO_MS = 4_000;
/** Time between letters appearing. */
const REVEAL_INTERVAL_MS = 2_000;
/** Time the buzzer gets to type their answer. */
const ANSWER_MS = 45_000;
/** Pause after a wrong answer before letters start appearing again. */
const WRONG_PAUSE_MS = 2_500;
/** …and longer for each more there is to read. */
const MORE_WRONG_MS = 700;
/** Last chance to buzz once every letter is showing. */
const FULL_BOARD_GRACE_MS = 5_000;

// ---- Puzzle bank -------------------------------------------------------------

interface Puzzle {
  category: string;
  text: string;
  lines: string[];
}

function loadPuzzles(): Puzzle[] {
  const file = readFileSync(join(import.meta.dirname, 'puzzles.txt'), 'utf8');
  const puzzles: Puzzle[] = [];
  for (const raw of file.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [category, text] = line.split('|').map((s) => s.trim().toUpperCase());
    const lines = text && category ? layoutPuzzle(text) : null;
    if (!lines || !/[A-Z]/.test(text)) {
      console.warn(`[letter drop] Skipping puzzle that doesn't fit the board: ${line}`);
      continue;
    }
    puzzles.push({ category, text, lines });
  }
  return puzzles;
}

const PUZZLES = loadPuzzles();

/** Dealt from a shuffled deck so puzzles don't repeat until every one has been used. */
let deck: Puzzle[] = [];
function dealPuzzle(): Puzzle {
  if (deck.length === 0) {
    deck = [...PUZZLES];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  return deck.pop()!;
}

// ---- Game -------------------------------------------------------------------

class TossUp implements MiniGame {
  private phase: TossUpPhase = 'intro';
  private puzzleIndex = 0;
  private puzzle!: Puzzle;
  /** Positions ("line:col") of letters still hidden, in the random order they'll appear. */
  private hiddenOrder: string[] = [];
  private hidden = new Set<string>();
  private lockedOut = new Set<string>();
  /** Points each player has earned in this game (shown on the round scores screen). */
  private gamePoints = new Map<string, number>();
  private readonly buzz: EveryoneAnswers;
  private answers: ShownAnswer[] = [];
  private shares = new Map<string, number>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalPuzzles: number,
    private readonly tickets = false,
  ) {
    this.buzz = new EveryoneAnswers(
      ctx,
      (id) => !this.lockedOut.has(id),
      () => this.syncAll(),
      () => this.allIn(),
    );
  }

  start() {
    this.startPuzzle(0);
  }

  private get value() {
    return PUZZLE_VALUE;
  }

  private schedule(ms: number, next: () => void) {
    if (this.timer) clearTimeout(this.timer);
    this.phaseEndsAt = Date.now() + ms;
    this.timer = setTimeout(next, ms);
  }

  private startPuzzle(index: number) {
    this.puzzleIndex = index;
    this.puzzle = dealPuzzle();
    this.lockedOut.clear();
    this.answers = [];
    this.shares.clear();

    const positions: string[] = [];
    this.puzzle.lines.forEach((line, l) => {
      [...line].forEach((ch, c) => {
        if (/[A-Z]/.test(ch)) positions.push(`${l}:${c}`);
      });
    });
    this.hidden = new Set(positions);
    this.hiddenOrder = positions.sort(() => Math.random() - 0.5);

    this.phase = 'intro';
    this.schedule(INTRO_MS, () => this.resumeRevealing(REVEAL_INTERVAL_MS));
    this.syncAll();
  }

  /** Continue showing letters after `delayMs`. */
  private resumeRevealing(delayMs: number) {
    this.phase = 'revealing';
    this.schedule(delayMs, () => this.revealNext());
    this.syncAll();
  }

  private revealNext() {
    const next = this.hiddenOrder.shift();
    if (next) this.hidden.delete(next);

    if (this.hiddenOrder.length > 0) {
      this.schedule(REVEAL_INTERVAL_MS, () => this.revealNext());
    } else {
      // Every letter is showing; give one last chance to buzz.
      this.schedule(FULL_BOARD_GRACE_MS, () => this.finishPuzzle(false));
    }
    this.syncAll();
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as TossUpInput;
    if (input?.type === 'buzz') this.buzzIn(playerId);
    if (this.phase !== 'buzzed') return;
    if (input?.type === 'answer' && typeof input.text === 'string') this.buzz.answer(playerId, input.text.trim().slice(0, 80));
    else if (input?.type === 'wait') this.buzz.wait(playerId);
    else if (input?.type === 'think') this.buzz.think(playerId);
  }

  /** Giving up: out of this puzzle; or if they've buzzed, that's a wrong answer. */
  giveUp(playerId: string) {
    if (!this.canGiveUp(playerId)) return;
    if (this.phase === 'buzzed') return this.buzz.answer(playerId, '');
    this.lockedOut.add(playerId);
    const stillIn = this.ctx.players().filter((p) => p.connected && !this.lockedOut.has(p.id));
    if (stillIn.length === 0) this.finishPuzzle(false);
    else this.syncAll();
  }

  /** Before anyone's buzzed (or while answering yourself), and not already out. */
  private canGiveUp(playerId: string) {
    if (this.lockedOut.has(playerId)) return false;
    return this.phase === 'intro' || this.phase === 'revealing' || (this.phase === 'buzzed' && this.buzz.buzzerId === playerId && this.buzz.replyOf(playerId) === 'thinking');
  }

  private buzzIn(playerId: string) {
    // First buzz wins; the server decides, so ties can't happen.
    if (this.phase !== 'revealing' || this.lockedOut.has(playerId)) return;
    this.phase = 'buzzed';
    this.answers = [];
    this.buzz.open(playerId);
    this.schedule(ANSWER_MS, () => this.allIn());
    this.syncAll();
  }

  /** Every answer's in, or time's up: mark them all together. */
  private allIn() {
    const wanted = normalizeAnswer(this.puzzle.text);
    const { answers, shares } = this.buzz.close(this.value, (text) => normalizeAnswer(text) === wanted);
    this.answers = answers;
    if (shares.size) {
      this.shares = shares;
      for (const a of answers) {
        if (!a.points) continue;
        this.ctx.addScore(a.playerId, a.points);
        this.gamePoints.set(a.playerId, (this.gamePoints.get(a.playerId) ?? 0) + a.points);
      }
      return this.finishPuzzle(true);
    }
    // Nobody had it: everyone who answered is out, and it carries on for anyone who waited.
    for (const a of answers) this.lockedOut.add(a.playerId);
    const stillIn = this.ctx.players().filter((p) => p.connected && !this.lockedOut.has(p.id));
    if (stillIn.length === 0) {
      this.finishPuzzle(false);
    } else if (this.hiddenOrder.length === 0) {
      // Board is already full: just reopen buzzing for the grace period.
      this.phase = 'revealing';
      this.schedule(FULL_BOARD_GRACE_MS, () => this.finishPuzzle(false));
      this.syncAll();
    } else {
      this.resumeRevealing(WRONG_PAUSE_MS + MORE_WRONG_MS * (answers.length - 1));
    }
  }

  private finishPuzzle(solved: boolean) {
    this.hidden.clear();
    this.hiddenOrder = [];
    this.phase = solved ? 'solved' : 'unsolved';

    this.ctx.puzzleOver?.(this.ctx.players().map((p) => ({ id: p.id, share: this.shares.get(p.id) ?? 0, did: { amount: this.shares.has(p.id) ? 1 : 0, of: 'solved' } })));
    const isLast = this.puzzleIndex >= this.totalPuzzles - 1;
    this.schedule(PUZZLE_RESULT_MS, () => {
      if (!isLast) return this.startPuzzle(this.puzzleIndex + 1);
      // With a single puzzle, round scores would just repeat the result, so skip them.
      if (this.totalPuzzles === 1) return this.ctx.finish();
      this.phase = 'gameEnd';
      this.schedule(ROUND_SCORES_MS, () => this.ctx.finish());
      this.syncAll();
    });
    this.syncAll();
  }

  private nameOf(playerId: string) {
    return this.ctx.players().find((p) => p.id === playerId)?.name ?? '?';
  }

  /** Board lines with unrevealed letters masked. */
  private maskedLines(): string[] {
    return this.puzzle.lines.map((line, l) =>
      [...line].map((ch, c) => (this.hidden.has(`${l}:${c}`) ? HIDDEN : ch)).join(''),
    );
  }

  private msLeft() {
    return Math.max(0, this.phaseEndsAt - Date.now());
  }

  syncHost() {
    const view: TossUpHostView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      value: this.value,
      category: this.puzzle.category,
      lines: this.maskedLines(),
      buzzerId: this.buzz.buzzerId,
      msLeft: this.msLeft(),
      answers: this.answers,
      players: this.ctx.players().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.score,
        lockedOut: this.lockedOut.has(p.id),
        gamePoints: this.gamePoints.get(p.id) ?? 0,
        reply: this.buzz.replyOf(p.id),
      })),
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const lockedOut = this.lockedOut.has(playerId);
    const { buzzerId } = this.buzz;
    const reply = this.buzz.replyOf(playerId);
    const view: TossUpPlayerView = {
      phase: this.phase,
      puzzleNumber: this.puzzleIndex + 1,
      totalPuzzles: this.totalPuzzles,
      value: this.value,
      category: this.puzzle.category,
      lines: this.maskedLines(),
      msLeft: this.msLeft(),
      score: player.score,
      gamePoints: this.gamePoints.get(playerId) ?? 0,
      canBuzz: this.phase === 'revealing' && !lockedOut,
      answering: buzzerId === playerId && reply === 'thinking',
      lockedOut,
      buzzerName: buzzerId ? this.nameOf(buzzerId) : null,
      answers: this.answers,
      reply: buzzerId === playerId ? null : reply,
      myAnswer: this.buzz.textOf(playerId),
      gotPoints: this.answers.find((a) => a.playerId === playerId)?.points ?? 0,
      tickets: this.tickets,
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

export const tossUp: MiniGameDefinition = {
  info: TOSS_UP,
  create: (ctx, _modeId, options) => new TossUp(ctx, options.puzzles, options.tickets),
};

/** For tests and tooling. */
export const puzzleCount = () => PUZZLES.length;
