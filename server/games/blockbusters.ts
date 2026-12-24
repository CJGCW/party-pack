import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  BLOCKBUSTERS,
  WINS_NEEDED,
  boardSize,
  winningPath,
  type BlockbustersHex,
  type BlockbustersHostView,
  type BlockbustersInput,
  type BlockbustersPhase,
  type BlockbustersPlayerView,
  type GoldView,
  type Team,
} from '../../shared/games/blockbusters';
import { TRIVIA } from '../../shared/games/trivia';
import type { GameInfo } from '../../shared/protocol';
import { potOf } from '../../shared/tickets/tickets';
import { ROUND_SCORES_MS } from '../../shared/timing';
import { config } from '../config';
import { answerInitials, isRightAnswer, shownAnswer } from './blockbusters/answers';
import { GoldRush } from './goldRush';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';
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
/** Tickets for everyone on the team for each game it wins: enough games to win the match win the whole pot. */
const MATCH_TICKETS = potOf(BLOCKBUSTERS.id).tickets!;
const WIN_TICKETS = MATCH_TICKETS / WINS_NEEDED;
/** Gold Rush: time to take the offer (or they keep what they have), and to play it. */
const OFFER_MS = 60_000;
export const GOLD_MS = 60_000;
const GOLD_END_MS = 7_000;
/** How often to look for whoever's deciding having left. */
const PRESENCE_CHECK_MS = 1_000;

const other = (team: Team): Team => (team === 'red' ? 'white' : 'red');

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
  private sides = new Map<string, Team>();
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
  /** Right answers this match, and when each player got to that many (counting answers). */
  private rights = new Map<string, { count: number; at: number }>();
  private rightSoFar = 0;
  private gold: { team: Team; playerId: string; rush: GoldRush | null; result: GoldView['result'] } | null = null;
  private goldChecker: NodeJS.Timeout | null = null;
  private byLetter: Map<string, Question[]>;
  /** Questions already asked this game, so they don't come round again too soon. */
  private asked = new Set<Question>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly bankId: string,
    private readonly tickets = false,
  ) {
    this.byLetter = questionsByInitials(bankId);
  }

  start() {
    // Teams: alternate down a shuffled list, so with an odd number Red is the smaller team.
    const players = shuffle(this.ctx.players().filter((p) => p.connected));
    players.forEach((p, i) => this.sides.set(p.id, i % 2 === 0 ? 'white' : 'red'));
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
    const team = this.sides.get(playerId);
    if (!input || !team) return;
    if (this.gold) return this.goldInput(playerId, input);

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
    const team = this.sides.get(playerId)!;
    this.passed.add(playerId);
    const teammates = this.ctx.players().filter((p) => p.connected && this.sides.get(p.id) === team);
    if (teammates.every((p) => this.passed.has(p.id))) {
      this.lockedOut.add(team);
      if (this.lockedOut.has(other(team)) || !this.hasPlayers(other(team))) return this.noAnswer();
    }
    this.syncAll();
  }

  private canGiveUp(playerId: string) {
    const team = this.sides.get(playerId);
    if (!team) return false;
    if (this.phase === 'answer') return this.buzzer === playerId;
    return this.phase === 'question' && !this.lockedOut.has(team) && !this.passed.has(playerId);
  }

  private answer(text: string | null) {
    const team = this.sides.get(this.buzzer!)!;
    this.guess = text;
    this.correct = !!text && isRightAnswer(text, this.question!.correct[0]);
    if (this.correct) {
      this.showWholeQuestion();
      this.award(this.buzzer!, CORRECT_POINTS);
      this.rights.set(this.buzzer!, { count: (this.rights.get(this.buzzer!)?.count ?? 0) + 1, at: ++this.rightSoFar });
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
    return this.ctx.players().some((p) => p.connected && this.sides.get(p.id) === team);
  }

  teams() {
    return (['red', 'white'] as const).map((team) => ({ members: [...this.sides].filter(([, t]) => t === team).map(([id]) => id), score: this.wins[team] }));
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
      for (const [id, team] of this.sides) if (team === winner) this.award(id, WIN_POINTS);
      // The losers start the next board.
      this.control = other(winner);
    }
    // Tickets are for games won, the same for the whole team.
    this.ctx.puzzleOver?.([...this.sides].map(([id, team]) => ({ id, share: 0, tickets: team === winner ? WIN_TICKETS : 0, did: { amount: team === winner ? 1 : 0, of: 'games won' } })));
    const won = !!winner && this.wins[winner] >= WINS_NEEDED;
    this.setPhase('boardEnd', BOARD_END_MS, () => {
      if (!won) this.startBoard(this.board + 1);
      else if (this.tickets && this.hasPlayers(winner)) this.offerGold(winner);
      else this.showScores();
    });
  }

  private showScores() {
    this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
  }

  // ---- Gold Rush -------------------------------------------------------------

  private offerGold(team: Team) {
    this.gold = { team, playerId: this.goldPlayer(team), rush: null, result: null };
    this.watchGold();
    this.setPhase('goldOffer', OFFER_MS, () => this.keepTickets());
  }

  /** The most right answers this match, the first to get that many, of whoever's still here. */
  private goldPlayer(team: Team) {
    const rank = (id: string) => this.rights.get(id) ?? { count: 0, at: Infinity };
    const members = this.ctx.players().filter((p) => this.sides.get(p.id) === team);
    const here = members.filter((p) => p.connected);
    return (here.length ? here : members).sort((a, b) => rank(b.id).count - rank(a.id).count || (rank(a.id).at < rank(b.id).at ? -1 : 1))[0].id;
  }

  /** If whoever's playing leaves, the next one takes over (and the clock runs on). */
  private watchGold() {
    this.goldChecker = setTimeout(() => {
      const gold = this.gold!;
      if (!this.ctx.players().some((p) => p.id === gold.playerId && p.connected) && this.hasPlayers(gold.team)) {
        gold.playerId = this.goldPlayer(gold.team);
        this.syncAll();
      }
      this.watchGold();
    }, PRESENCE_CHECK_MS);
  }

  private stopWatching() {
    if (this.goldChecker) clearTimeout(this.goldChecker);
    this.goldChecker = null;
  }

  private keepTickets() {
    this.stopWatching();
    this.showScores();
  }

  private goldInput(playerId: string, input: BlockbustersInput) {
    const gold = this.gold!;
    if (playerId !== gold.playerId) return;
    if (this.phase === 'goldOffer' && input.type === 'gold') {
      if (!input.play) return this.keepTickets();
      gold.rush = new GoldRush();
      return this.setPhase('goldRush', GOLD_MS, () => this.endGold('time'));
    }
    if (this.phase !== 'goldRush') return;
    const rush = gold.rush!;
    if (input.type === 'pick') {
      if (!rush.pick(input.index)) return;
      this.ctx.showingQuestion({ banner: rush.hexes[rush.current!].letter, question: rush.question!.question, answers: rush.question!.correct });
    } else if (input.type === 'pass') rush.answer(null);
    else if (input.type === 'answer' && typeof input.text === 'string' && input.text.trim()) rush.answer(input.text.trim().slice(0, 80));
    else return;
    if (rush.path) this.endGold('won');
    else if (rush.blocked) this.endGold('blocked');
    else this.syncAll();
  }

  /** Double for the whole team, or nothing at all from the match. */
  private endGold(result: NonNullable<GoldView['result']>) {
    this.stopWatching();
    const { team } = this.gold!;
    this.gold!.result = result;
    this.ctx.puzzleOver?.(
      [...this.sides]
        .filter(([, t]) => t === team)
        .map(([id]) => ({ id, share: 0, did: { amount: 0, of: 'games won' }, ...(result === 'won' ? { tickets: MATCH_TICKETS } : { forfeit: true }) })),
    );
    this.setPhase('goldEnd', GOLD_END_MS, () => this.showScores());
  }

  private goldView(): GoldView | null {
    const { gold } = this;
    if (!gold) return null;
    const { rush } = gold;
    return {
      player: { id: gold.playerId, name: this.ctx.players().find((p) => p.id === gold.playerId)?.name ?? '?' },
      team: gold.team,
      keep: MATCH_TICKETS,
      play: MATCH_TICKETS * 2,
      hexes: rush?.hexes ?? [],
      current: rush?.current ?? null,
      clue: rush?.question?.question ?? null,
      last: rush?.last ?? null,
      path: rush?.path ?? [],
      result: gold.result,
    };
  }

  private msLeft() {
    return Math.max(0, this.phaseEndsAt - Date.now());
  }

  private base() {
    const buzzer = this.buzzer ? this.ctx.players().find((p) => p.id === this.buzzer) : undefined;
    return {
      phase: this.phase,
      board: this.board,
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
      buzzer: buzzer ? { id: buzzer.id, name: buzzer.name, team: this.sides.get(buzzer.id)! } : null,
      lockedOut: [...this.lockedOut],
      correct: this.phase === 'result' ? this.correct : null,
      answer: this.phase === 'result' && this.question ? shownAnswer(this.question.correct[0]) : null,
      gold: this.goldView(),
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
        team: this.sides.get(p.id) ?? null,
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
      myTeam: this.sides.get(playerId) ?? null,
      myGold: this.gold?.playerId === playerId,
      isBuzzer: this.buzzer === playerId,
      canGiveUp: this.canGiveUp(playerId),
      gaveUp: this.phase === 'question' && this.passed.has(playerId) && !this.lockedOut.has(this.sides.get(playerId)!),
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
    this.stopWatching();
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
  create: (ctx, modeId, options) => new Blockbusters(ctx, modeId, options.tickets),
};
