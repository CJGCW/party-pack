import { critterLevel } from '../critters';
import { EXTERNAL } from '../games/external';
import sheet from './pots.json';

// What games pay in tickets, and to whom. pots.json is the sheet (minutes, difficulty and the rule
// for each game); the sums are all here. A game says how everyone did at each puzzle (PuzzleResult,
// through GameContext.puzzleOver) and a Payout adds it up.

export type Difficulty = 'easy' | 'medium' | 'hard';
export type Rule = 'score' | 'target' | 'time' | 'winner' | 'own';

/** What a game pays (see pots.json). */
export interface Pot {
  name?: string;
  /** How long a puzzle (or, `per` game, the whole game) takes. */
  minutes: number;
  per: 'puzzle' | 'game';
  /** 'level' goes by the level of each puzzle played (the Wumble puzzles). */
  difficulty: Difficulty | 'level';
  rule: Rule;
  /** A fixed pot, whatever the minutes. */
  tickets?: number;
  target?: number;
  unit?: string;
  seconds?: number;
  extraPerSecond?: number;
  lastStandingGetsAll?: boolean;
  soloSeconds?: number;
  soloGrabs?: number;
  perfectBonus?: number;
}

/** How one player did at one puzzle. Which fields count depends on the game's rule. */
export interface PuzzleResult {
  id: string;
  /** What the puzzle scored, out of 1,000 (rule `score`). */
  points?: number;
  /** The game's own measure: rows, metres, dots (rule `target`). */
  score?: number;
  /** How long they lasted, and whether they were still in at the end (rule `time`, and `winner` alone). */
  lastedMs?: number;
  stillIn?: boolean;
  /** They won the puzzle, or tied for it (rule `winner`). */
  won?: boolean;
  /** Their share of the puzzle outright, 0 to 1: the game's worked it out itself. */
  share?: number;
  /** Tickets on top of the pot. */
  tickets?: number;
  /** They end the game with nothing at all, whatever they'd earned. */
  forfeit?: boolean;
  /** What to say they did, if it isn't `score` in the sheet's `unit`: an amount (added up over the puzzles) of something, e.g. 5 of 'checkpoints'. */
  did?: { amount: number; of: string };
}

/** What one puzzle paid a player: a line for the results file. */
export interface PuzzlePay {
  id: string;
  raw: number;
  share: number;
  tickets: number;
}

/** What a player takes away from a game, and what for ("5 checkpoints"). */
export interface Earned {
  id: string;
  tickets: number;
  note: string;
  /** Why it isn't what the game paid, a line each (see ./modifiers). */
  why?: string[];
}

export const TICKET_SETTINGS = sheet.settings;
const GAME_POTS = sheet.games as Record<string, Pot>;
/** Every game in the sheet. */
export const LISTED_GAMES = Object.keys(GAME_POTS);

export const potOf = (gameId: string): Pot => GAME_POTS[gameId] ?? (sheet.unlisted as Pot);

/** Sums like 0.6 × 3 × 10 land a hair under the half; this puts them back. */
const HAIR = 1e-9;
const toFive = (n: number) => Math.round(n / 5 + HAIR) * 5;
/** "1 row", "2 rows", "$500". */
const counted = (n: number, of: string) => (of === 'dollars' ? `$${n.toLocaleString('en-US')}` : `${n.toLocaleString('en-US')} ${n === 1 ? of.replace(/s\b/, '') : of}`);

/** The Wumble puzzles: Easy is easy, Medium is medium, and the two above are hard. */
const levelDifficulty = (level: number): Difficulty => (level <= 1 ? 'easy' : level === 2 ? 'medium' : 'hard');
const LEVELS = 4;

/** What a game pays: the pot, and each puzzle's part of it (`parts` of them, for a game that doesn't play one per puzzle). */
export function potFor(gameId: string, modeId: string, puzzles: number, parts = puzzles) {
  const pot = potOf(gameId);
  const { ticketsPerMinute, difficulty, mostPerGame } = TICKET_SETTINGS;
  // What each puzzle's worth next to the others: the same, unless their levels differ.
  const weights = Array.from({ length: Math.max(1, parts) }, (_, i) =>
    difficulty[pot.difficulty === 'level' ? levelDifficulty(critterLevel(modeId, i, LEVELS)) : pot.difficulty],
  );
  const all = weights.reduce((a, b) => a + b, 0);
  const minutes = pot.minutes * (pot.per === 'game' ? 1 : puzzles);
  const total = pot.tickets ?? toFive(Math.min(mostPerGame, (minutes * ticketsPerMinute * all) / weights.length));
  return { total, parts: weights.map((w) => (total * w) / all) };
}

/** What's handed out after a game played away from the app. */
export function awayPot() {
  const { awayGame, ticketsPerMinute, difficulty } = TICKET_SETTINGS;
  return toFive(awayGame.minutes * ticketsPerMinute * difficulty[awayGame.difficulty as Difficulty]);
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Seconds lasted against the target. Still in at the end is all of it; some games pay for going past it. */
function timeShare(r: PuzzleResult, seconds: number, extraPerSecond = 0) {
  const lasted = (r.lastedMs ?? 0) / 1000;
  const share = lasted <= seconds ? lasted / seconds : 1 + extraPerSecond * (lasted - seconds);
  return r.stillIn ? Math.max(1, share) : share;
}

/** Everyone's share of a puzzle, by the game's rule. */
export function sharesOf(pot: Pot, results: PuzzleResult[]): number[] {
  const winners = results.filter((r) => r.won).length;
  return results.map((r) => {
    if (r.share !== undefined) return Math.max(0, r.share);
    switch (pot.rule) {
      case 'target':
        return clamp((r.score ?? 0) / pot.target!);
      case 'time':
        return timeShare(r, pot.seconds!, pot.extraPerSecond);
      case 'winner':
        // (Tank Yard's Gravity rounds aren't about lasting: alone, those go by points.)
        if (results.length === 1 && pot.soloSeconds) return clamp(r.lastedMs === undefined ? (r.points ?? 0) / TICKET_SETTINGS.pointsForFullPot : timeShare(r, pot.soloSeconds));
        if (results.length === 1 && pot.soloGrabs) return clamp((r.score ?? 0) / pot.soloGrabs);
        return r.won ? 1 / winners : 0;
      // A game with a rule of its own usually sends the share; without one, it's by the points.
      default:
        return clamp((r.points ?? 0) / TICKET_SETTINGS.pointsForFullPot);
    }
  });
}

/** The plain word for what the sheet's targets count ("points of 300" is just points). */
const wordFor = (unit = 'points') => unit.split(' ')[0];

/** What they did, as an amount of something, for the note and the results file. */
function didWhat(pot: Pot, r: PuzzleResult): { amount: number; of: string } {
  if (r.did) return r.did;
  if (pot.rule === 'target') return { amount: r.score ?? 0, of: wordFor(pot.unit) };
  if (r.lastedMs !== undefined && pot.rule !== 'score') return { amount: Math.round(r.lastedMs / 1000), of: 'seconds' };
  if (pot.rule === 'winner') return { amount: r.score ?? 0, of: '' };
  return { amount: r.points ?? 0, of: 'points' };
}

/** Adds up one game's tickets, puzzle by puzzle. */
export class Payout {
  readonly pot: number;
  private readonly rules: Pot;
  private readonly away: boolean;
  private puzzle = 0;
  private readonly sums = new Map<string, { tickets: number; amount: number; of: string; won: number; forfeit: boolean }>();
  private alone = true;

  constructor(
    private readonly gameId: string,
    private readonly modeId: string,
    private readonly puzzles: number,
  ) {
    this.away = gameId === EXTERNAL.id;
    this.rules = potOf(gameId);
    this.pot = this.away ? awayPot() : potFor(gameId, modeId, puzzles).total;
  }

  /** A puzzle's over. `parts`: how many make up the game, if it isn't the lobby's number of puzzles. */
  add(results: PuzzleResult[], parts = this.puzzles): PuzzlePay[] {
    const part = this.away ? 0 : (potFor(this.gameId, this.modeId, this.puzzles, parts).parts[this.puzzle] ?? 0);
    this.puzzle++;
    if (results.length > 1) this.alone = false;
    const shares = this.away ? results.map(() => 0) : sharesOf(this.rules, results);
    return results.map((r, i) => {
      const tickets = part * shares[i] + (r.tickets ?? 0);
      const did = didWhat(this.rules, r);
      const sum = this.sums.get(r.id) ?? { tickets: 0, amount: 0, of: did.of, won: 0, forfeit: false };
      sum.tickets += tickets;
      sum.amount += did.amount;
      sum.of = did.of;
      if (r.won) sum.won++;
      if (r.forfeit) sum.forfeit = true;
      this.sums.set(r.id, sum);
      return { id: r.id, raw: did.amount, share: Math.round(shares[i] * 1000) / 1000, tickets: Math.round(tickets * 10) / 10 };
    });
  }

  private note({ amount, of, won }: { amount: number; of: string; won: number }) {
    if (this.away) return '';
    if (this.rules.rule !== 'winner' || (this.alone && of)) return of ? counted(Math.round(amount), of) : '';
    if (this.puzzle === 1) return won ? 'Won' : "Didn't win";
    return `Won ${won} of ${this.puzzle}`;
  }

  /** What everyone who played takes away: rounded once, here, and at least a tenth of the pot. */
  totals(): Earned[] {
    const least = this.away ? 0 : Math.ceil(this.pot * TICKET_SETTINGS.minimumShare - HAIR);
    return [...this.sums].map(([id, sum]) => ({
      id,
      tickets: sum.forfeit ? 0 : Math.max(least, Math.round(sum.tickets + HAIR)),
      note: this.note(sum),
    }));
  }
}
