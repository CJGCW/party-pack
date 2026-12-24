import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  BLOCKBUSTERS,
  boardSize,
  winningPath,
  type BlockbustersHex,
  type BlockbustersHostView,
  type BlockbustersInput,
  type BlockbustersPhase,
  type BlockbustersPlayerView,
  type Team,
} from '../../shared/games/blockbusters';
import { TRIVIA } from '../../shared/games/trivia';
import type { GameInfo } from '../../shared/protocol';
import { potOf } from '../../shared/tickets/tickets';
import { ROUND_SCORES_MS } from '../../shared/timing';
import { config } from '../config';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';
import { matchAnswer } from './pickEm';
import { loadQuestionFile, shuffle, type Question } from './questions';

/** Time for the team in control to pick a hexagon (then one is picked for them). */
const PICK_MS = 30_000;
/** Reading pace, about as fast as someone reading aloud. */
const CHAR_MS = 60;
/** Time left to buzz once the question has been read in full. */
const BUZZ_MS = 8_000;
/** Time to type an answer once you've buzzed. */
const ANSWER_MS = 15_000;
const RESULT_MS = 2_500;
const BOARD_END_MS = 5_000;
/** Questions tried on one hexagon before the team in control picks again. */
const QUESTIONS_PER_HEX = 2;
/**
 * On the shared scale: to whoever answers right, and to everyone on a team that wins a board, so
 * a board comes to about 1,000 for a winner who answered several.
 */
const CORRECT_POINTS = 100;
const WIN_POINTS = 500;
/** Tickets for everyone on the team for each game it wins: two win the match, and the whole pot. */
const WIN_TICKETS = potOf(BLOCKBUSTERS.id).tickets! / 2;

const other = (team: Team): Team => (team === 'red' ? 'white' : 'red');

/** The answer as shown, and the other ways to type it ("Spider-Man | Spiderman"). */
const answerParts = (answer: string) => answer.split('|').map((part) => part.trim()).filter(Boolean);

/** The answer as shown (its first form). */
export const shownAnswer = (answer: string) => answerParts(answer)[0] ?? answer;

/**
 * The initials on an answer's hexagon: one letter per capitalised word ("Albert Einstein" -> AE),
 * skipping a leading "The" and small lower-case words ("Statue of Liberty" -> SL, "Vincent van
 * Gogh" -> VG). A word in capitals gives every letter ("DNA" -> DNA, "H2O" -> HO), and hyphens
 * split words ("X-Ray" -> XR).
 */
export function answerInitials(answer: string): string {
  const words = shownAnswer(answer).replace(/^(the|a|an)\s+/i, '').split(/[\s-]+/);
  let initials = '';
  for (const word of words) {
    const clean = word.replace(/[^A-Za-z0-9]/g, '');
    if (/^[A-Z0-9]{2,}$/.test(clean)) initials += clean.replace(/[0-9]/g, '');
    else if (/^[A-Z]/.test(clean)) initials += clean[0];
  }
  return initials;
}

/** Ways to type an answer that count as right: any of its forms, with or without a leading "The" (the matcher forgives case, accents and small typos). */
export function answerForms(answer: string): string[] {
  const forms = new Set<string>();
  for (const part of answerParts(answer)) {
    forms.add(part);
    forms.add(part.replace(/^(the|a|an)\s+/i, ''));
  }
  return [...forms];
}

/** Whether a typed answer is right. */
export const isRightAnswer = (text: string, answer: string) => matchAnswer(text, [answerForms(answer)]) === 0;

/** Each file in ./blockbusters is a bank (a mode): questions with one answer each, as Q: and A: lines. */
const BANK_DIR = join(import.meta.dirname, 'blockbusters');
const BANKS = new Map<string, Question[]>(
  readdirSync(BANK_DIR)
    .filter((f) => f.endsWith('.txt'))
    .map((f) => [
      f.replace(/\.txt$/, ''),
      loadQuestionFile(join(BANK_DIR, f), (q) => q.correct.length === 1 && q.wrong.length === 0 && q.list.length === 0 && answerInitials(q.correct[0]).length > 0, 'blockbusters'),
    ]),
);

/** A bank's questions, by the initials of their answers. */
export function questionsByInitials(bankId: string) {
  const byInitials = new Map<string, Question[]>();
  for (const q of BANKS.get(bankId) ?? []) {
    const initials = answerInitials(q.correct[0]);
    byInitials.set(initials, [...(byInitials.get(initials) ?? []), q]);
  }
  return byInitials;
}

/** Initials for a board, all different, favouring ones with more questions to choose from. */
export function pickLetters(byLetter: Map<string, Question[]>, count: number): string[] {
  const pool = [...byLetter].map(([letter, qs]) => ({ letter, weight: Math.min(4, qs.length) }));
  const letters: string[] = [];
  while (letters.length < count && pool.length) {
    let r = Math.random() * pool.reduce((sum, p) => sum + p.weight, 0);
    const i = pool.findIndex((p) => (r -= p.weight) < 0);
    letters.push(pool.splice(i < 0 ? pool.length - 1 : i, 1)[0].letter);
  }
  // A bank with too few letters: repeat some rather than leave gaps.
  while (letters.length < count) letters.push(letters[letters.length % Math.max(1, letters.length)] ?? 'A');
  return shuffle(letters);
}

class Blockbusters implements MiniGame {
  private phase: BlockbustersPhase = 'pick';
  private board = 0;
  private cols = 4;
  private rows = 4;
  private hexes: BlockbustersHex[] = [];
  private teams = new Map<string, Team>();
  private control: Team = 'red';
  private current: number | null = null;
  private question: Question | null = null;
  private guess: string | null = null;
  /** How much of the question has been read out: `readFrom` characters, plus more since `readStartedAt` while reading. */
  private readFrom = 0;
  private readStartedAt = 0;
  private reading = false;
  private questionsOnHex = 0;
  private buzzer: string | null = null;
  private lockedOut = new Set<Team>();
  /** Players who gave up on this question: once a whole team has, it's out of the question. */
  private passed = new Set<string>();
  private correct: boolean | null = null;
  private winner: Team | null = null;
  private path: number[] = [];
  private wins: Record<Team, number> = { red: 0, white: 0 };
  private gamePoints = new Map<string, number>();
  private byLetter: Map<string, Question[]>;
  /** Questions already asked this game, so they don't come round again too soon. */
  private asked = new Set<Question>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly bankId: string,
    private readonly totalBoards: number,
  ) {
    this.byLetter = questionsByInitials(bankId);
  }

  start() {
    // Teams: alternate down a shuffled list, so with an odd number Red is the smaller team.
    const players = shuffle(this.ctx.players().filter((p) => p.connected));
    players.forEach((p, i) => this.teams.set(p.id, i % 2 === 0 ? 'white' : 'red'));
    const size = boardSize(players.length);
    this.cols = size.cols;
    this.rows = size.rows;
    this.control = Math.random() < 0.5 ? 'red' : 'white';
    this.startBoard(1);
  }

  private setPhase(phase: BlockbustersPhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private startBoard(board: number) {
    this.board = board;
    this.hexes = pickLetters(this.byLetter, this.cols * this.rows).map((letter) => ({ letter, owner: null }));
    this.winner = null;
    this.path = [];
    this.startPick();
  }

  private startPick() {
    this.current = null;
    this.question = null;
    this.guess = null;
    this.buzzer = null;
    this.correct = null;
    this.setPhase('pick', PICK_MS, () => {
      // Nobody chose in time: pick for them.
      const open = this.hexes.flatMap((h, i) => (h.owner ? [] : [i]));
      this.choose(open[Math.floor(Math.random() * open.length)]);
    });
  }

  private choose(index: number) {
    this.current = index;
    this.questionsOnHex = 0;
    this.askQuestion();
  }

  /**
   * A question whose answer has the hexagon's initials, never one already asked. If those
   * initials have run out of questions, the hexagon gets new initials (not already on the board)
   * that still have some.
   */
  private askQuestion() {
    const hex = this.hexes[this.current!];
    const unasked = (letter: string) => (this.byLetter.get(letter) ?? []).filter((q) => !this.asked.has(q));
    if (!unasked(hex.letter).length) {
      const onBoard = new Set(this.hexes.map((h) => h.letter));
      const spare = [...this.byLetter.keys()].filter((l) => !onBoard.has(l) && unasked(l).length);
      if (spare.length) hex.letter = spare[Math.floor(Math.random() * spare.length)];
    }
    // Every question in the bank asked (a very long game): reuse them rather than stop.
    const fresh = unasked(hex.letter);
    const question = shuffle([...(fresh.length ? fresh : (this.byLetter.get(hex.letter) ?? []))])[0] ?? null;
    if (!question) return this.startPick();
    this.asked.add(question);
    this.question = question;
    this.ctx.showingQuestion({ banner: hex.letter, question: question.question, answers: question.correct });
    this.questionsOnHex++;
    this.buzzer = null;
    this.correct = null;
    this.lockedOut.clear();
    this.passed.clear();
    this.openBuzzers();
  }

  /** Reads the question out (on from `from` characters), then leaves a moment to buzz. */
  private openBuzzers(from = 0) {
    this.buzzer = null;
    this.guess = null;
    const length = this.question!.question.length;
    this.readFrom = Math.min(from, length);
    this.readStartedAt = Date.now();
    this.reading = this.readFrom < length;
    this.setPhase('question', (length - this.readFrom) * CHAR_MS + BUZZ_MS, () => this.noAnswer());
  }

  /** Characters of the question read out so far. */
  private revealedNow() {
    const length = this.question?.question.length ?? 0;
    if (!this.reading) return Math.min(this.readFrom, length);
    return Math.min(length, this.readFrom + Math.floor((Date.now() - this.readStartedAt) / CHAR_MS));
  }

  /** Stops reading (someone buzzed): the question stays as far as it got. */
  private stopReading() {
    this.readFrom = this.revealedNow();
    this.reading = false;
  }

  /** At the end of a question, everyone sees all of it. */
  private showWholeQuestion() {
    this.readFrom = this.question?.question.length ?? 0;
    this.reading = false;
  }

  /** Nobody (else) buzzed: show the answer, then another question or back to picking. */
  private noAnswer() {
    this.showWholeQuestion();
    this.correct = null;
    this.buzzer = null;
    this.setPhase('result', RESULT_MS, () => (this.questionsOnHex < QUESTIONS_PER_HEX ? this.askQuestion() : this.startPick()));
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as BlockbustersInput;
    const team = this.teams.get(playerId);
    if (!input || !team) return;

    if (this.phase === 'pick' && input.type === 'pick' && team === this.control) {
      const hex = this.hexes[input.index];
      if (Number.isInteger(input.index) && hex && !hex.owner) this.choose(input.index);
      return;
    }
    if (this.phase === 'question' && input.type === 'buzz' && !this.lockedOut.has(team) && !this.passed.has(playerId)) {
      this.buzzer = playerId;
      this.stopReading();
      this.setPhase('answer', ANSWER_MS, () => this.answer(null));
      return;
    }
    if (this.phase === 'answer' && input.type === 'answer' && playerId === this.buzzer && typeof input.text === 'string') {
      this.answer(input.text.trim().slice(0, 80));
    }
  }

  /**
   * Giving up: the buzzer answering gives the question away (as a wrong answer would). Before
   * anyone buzzes, a player sits the question out, and once their whole team has, the team's
   * out of it: the other team gets it to themselves, or if they're out too, nobody gets it.
   */
  giveUp(playerId: string) {
    if (!this.canGiveUp(playerId)) return;
    if (this.phase === 'answer') return this.answer(null);
    const team = this.teams.get(playerId)!;
    this.passed.add(playerId);
    const teammates = this.ctx.players().filter((p) => p.connected && this.teams.get(p.id) === team);
    if (teammates.every((p) => this.passed.has(p.id))) {
      this.lockedOut.add(team);
      if (this.lockedOut.has(other(team)) || !this.hasPlayers(other(team))) return this.noAnswer();
    }
    this.syncAll();
  }

  private canGiveUp(playerId: string) {
    const team = this.teams.get(playerId);
    if (!team) return false;
    if (this.phase === 'answer') return this.buzzer === playerId;
    return this.phase === 'question' && !this.lockedOut.has(team) && !this.passed.has(playerId);
  }

  private answer(text: string | null) {
    const team = this.teams.get(this.buzzer!)!;
    this.guess = text;
    this.correct = !!text && isRightAnswer(text, this.question!.correct[0]);
    if (this.correct) {
      this.showWholeQuestion();
      this.award(this.buzzer!, CORRECT_POINTS);
      this.hexes[this.current!].owner = team;
      this.control = team;
      const path = winningPath(
        this.hexes.map((h) => h.owner),
        team,
        this.cols,
        this.rows,
      );
      this.setPhase('result', RESULT_MS, () => (path ? this.endBoard(team, path) : this.boardFull() ? this.endBoard(null, []) : this.startPick()));
      return;
    }
    // Wrong (or too slow): their team is out of this question; the other team gets a go.
    this.lockedOut.add(team);
    const bothOut = this.lockedOut.has('red') && this.lockedOut.has('white');
    const handOver = !bothOut && this.hasPlayers(other(team));
    // The other team hears the rest of the question read out; otherwise show it all.
    if (!handOver) this.showWholeQuestion();
    this.setPhase('result', RESULT_MS, () => {
      if (handOver) this.openBuzzers(this.readFrom);
      else if (this.questionsOnHex < QUESTIONS_PER_HEX) this.askQuestion();
      else this.startPick();
    });
  }

  private hasPlayers(team: Team) {
    return this.ctx.players().some((p) => p.connected && this.teams.get(p.id) === team);
  }

  private boardFull() {
    return this.hexes.every((h) => h.owner);
  }

  private award(playerId: string, points: number) {
    this.gamePoints.set(playerId, (this.gamePoints.get(playerId) ?? 0) + points);
    this.ctx.addScore(playerId, points);
  }

  private endBoard(winner: Team | null, path: number[]) {
    this.winner = winner;
    this.path = path;
    if (winner) {
      this.wins[winner]++;
      for (const [id, team] of this.teams) if (team === winner) this.award(id, WIN_POINTS);
      // The losers start the next board.
      this.control = other(winner);
    }
    // Tickets are for games won, the same for the whole team.
    this.ctx.puzzleOver?.([...this.teams].map(([id, team]) => ({ id, share: 0, tickets: team === winner ? WIN_TICKETS : 0, did: { amount: team === winner ? 1 : 0, of: 'games won' } })));
    const isLast = this.board >= this.totalBoards;
    this.setPhase('boardEnd', BOARD_END_MS, () => {
      if (!isLast) this.startBoard(this.board + 1);
      else this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
    });
  }

  private msLeft() {
    return Math.max(0, this.phaseEndsAt - Date.now());
  }

  private base() {
    const buzzer = this.buzzer ? this.ctx.players().find((p) => p.id === this.buzzer) : undefined;
    return {
      phase: this.phase,
      board: this.board,
      totalBoards: this.totalBoards,
      cols: this.cols,
      rows: this.rows,
      hexes: this.hexes,
      control: this.control,
      current: this.current,
      question: this.question?.question ?? null,
      revealed: this.revealedNow(),
      reading: this.phase === 'question' && this.reading,
      charMs: CHAR_MS,
      guess: this.phase === 'result' ? this.guess : null,
      buzzer: buzzer ? { id: buzzer.id, name: buzzer.name, team: this.teams.get(buzzer.id)! } : null,
      lockedOut: [...this.lockedOut],
      correct: this.phase === 'result' ? this.correct : null,
      answer: this.phase === 'result' && this.question ? shownAnswer(this.question.correct[0]) : null,
      winner: this.winner,
      winningPath: this.path,
      wins: { ...this.wins },
      msLeft: this.msLeft(),
    };
  }

  syncHost() {
    const view: BlockbustersHostView = {
      ...this.base(),
      topic: BLOCKBUSTERS.modes.find((m) => m.id === this.bankId)?.name ?? '',
      players: this.ctx.players().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        team: this.teams.get(p.id) ?? null,
        score: p.score,
        gamePoints: this.gamePoints.get(p.id) ?? 0,
      })),
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const view: BlockbustersPlayerView = {
      ...this.base(),
      myTeam: this.teams.get(playerId) ?? null,
      isBuzzer: this.buzzer === playerId,
      canGiveUp: this.canGiveUp(playerId),
      gaveUp: this.phase === 'question' && this.passed.has(playerId) && !this.lockedOut.has(this.teams.get(playerId)!),
      gamePoints: this.gamePoints.get(playerId) ?? 0,
      score: player.score,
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

/**
 * With themes off (see config.blockbustersThemes), General Knowledge only. With them on, a topic
 * per question file, named like the Trivia topic with the same id where there is one.
 */
function topics(): GameInfo['modes'] {
  const general = BLOCKBUSTERS.modes[0];
  if (!config.blockbustersThemes) return [general];
  const titleCase = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return [...BANKS.keys()]
    .sort((a, b) => Number(b === general.id) - Number(a === general.id) || a.localeCompare(b))
    .map((id) =>
      id === general.id
        ? general
        : { id, name: TRIVIA.modes.find((m) => m.id === id)?.name ?? titleCase(id), description: `${BANKS.get(id)!.length} questions.` },
    );
}

export const blockbusters: MiniGameDefinition = {
  info: { ...BLOCKBUSTERS, modes: topics() },
  create: (ctx, modeId, options) => new Blockbusters(ctx, modeId, options.puzzles),
};
