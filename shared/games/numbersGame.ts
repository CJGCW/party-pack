import type { GameInfo, GiveUpView } from '../protocol';

export const NUMBERS_GAME: GameInfo = {
  id: 'numbers-game',
  name: 'Numbers Game',
  description: 'One player picks how many large numbers go with the small ones. Then everyone has 30 seconds to make the target from the six, adding, subtracting, multiplying and dividing.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [
    { id: 'standard', name: 'Standard', description: 'The large numbers are 25, 50, 75 and 100.' },
    { id: 'nasty', name: 'Nasty', description: 'The large numbers are 12, 37, 62 and 87.' },
  ],
};
export type NumbersModeId = 'standard' | 'nasty';

/** The four large tiles: the board's top row. */
export const LARGE: Record<NumbersModeId, number[]> = { standard: [25, 50, 75, 100], nasty: [12, 37, 62, 87] };
/** The twenty small tiles, two each of 1 to 10: the three rows underneath. */
export const SMALL = Array.from({ length: 20 }, (_, i) => Math.floor(i / 2) + 1);
/** Tiles drawn per round, and the most of them that can be large. */
export const TILE_COUNT = 6;
export const MAX_LARGE = 4;
export const TARGET_MIN = 100;
export const TARGET_MAX = 999;

/** How the deal's timed: the tiles turn over one by one, then the target spins and stops. */
export const TILE_MS = 500;
export const SPIN_MS = 2_200;
export const DEAL_MS = TILE_COUNT * TILE_MS + SPIN_MS;

export type Op = '+' | '-' | '*' | '/';
export const OPS: Op[] = ['+', '-', '*', '/'];
export const OP_SIGN: Record<Op, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };

/**
 * One sum. `a` and `b` say which numbers, counting the six tiles as 0 to 5 and each sum's
 * answer as the next one on (6 is the first sum's answer). Every number is used at most once.
 */
export interface Step {
  a: number;
  op: Op;
  b: number;
}

/**
 * What two numbers make, or null if the sum isn't allowed: answers are whole and above zero all
 * the way through. Takes the smaller from the larger, and divides the larger by the smaller,
 * whichever way round they're given.
 */
export function apply(a: number, op: Op, b: number): number | null {
  const [big, small] = a >= b ? [a, b] : [b, a];
  if (op === '+') return a + b;
  if (op === '*') return a * b;
  if (op === '-') return big === small ? null : big - small;
  return big % small === 0 ? big / small : null;
}

/** Works through the sums: every number so far (tiles, then answers), and which are used up. Null if any sum isn't allowed. */
export function work(tiles: number[], steps: Step[]): { values: number[]; used: boolean[] } | null {
  const values = [...tiles];
  const used = tiles.map(() => false);
  for (const { a, op, b } of steps) {
    if (a === b || !(a in values) || !(b in values) || used[a] || used[b] || !OPS.includes(op)) return null;
    const made = apply(values[a], op, values[b]);
    if (made === null) return null;
    used[a] = used[b] = true;
    values.push(made);
    used.push(false);
  }
  return { values, used };
}

/** The sums as they'd be read out, larger number first: "75 + 10 = 85". */
export function sumLines(tiles: number[], steps: Step[]): string[] {
  const values = work(tiles, steps)?.values ?? [];
  return steps.map(({ a, op, b }, i) => {
    const [x, y] = [values[a], values[b]];
    return `${Math.max(x, y)} ${OP_SIGN[op]} ${Math.min(x, y)} = ${values[tiles.length + i]}`;
  });
}

/** An answer: the number made, and the sums that made it (none if it's just a tile). */
export interface Made {
  value: number;
  steps: Step[];
}

/**
 * 'pick': one player picks how many of the six are large.
 * 'deal': the tiles turn over, then the target spins.
 * 'solve': everyone works towards the target, against the clock.
 * 'reveal': what everyone got, and how to get there.
 * 'gameEnd': round scores.
 */
export type NumbersPhase = 'pick' | 'deal' | 'solve' | 'reveal' | 'gameEnd';

/** A tile drawn from the board: where it was (0 to 3 along the top, 4 to 23 below) and its number. */
export interface DrawnTile {
  slot: number;
  value: number;
}

export interface NumbersHostPlayer {
  id: string;
  name: string;
  color: string;
  score: number;
  gamePoints: number;
  /** Finished: got it exactly, locked in or gave up. */
  locked: boolean;
  /** At the reveal: the closest they got (null for nothing), and the points it earned. */
  made: number | null;
  points: number;
}

export interface NumbersHostView {
  phase: NumbersPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  tiles: DrawnTile[];
  /** Null until the spin stops. */
  target: number | null;
  pickerName: string;
  msLeft: number;
  /** The whole length of this phase, for the clock. */
  phaseMs: number;
  players: NumbersHostPlayer[];
  /** At the reveal: the closest anyone could have got, with the fewest sums. */
  best: Made | null;
}

export interface NumbersPlayerView extends GiveUpView {
  phase: NumbersPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  tiles: number[];
  target: number | null;
  /** This player is picking. */
  isPicker: boolean;
  pickerName: string;
  msLeft: number;
  /** Their sums as they stand (so a refreshed phone can pick up where it was). */
  steps: Step[];
  /** The closest they've made so far, which is what counts. */
  made: Made | null;
  locked: boolean;
  points: number;
  gamePoints: number;
  score: number;
  best: Made | null;
}

export type NumbersInput =
  /** The picker says how many large numbers. */
  | { type: 'pick'; large: number }
  /** The sums as they stand. `hold` is a tile picked up, which counts as an answer by itself. */
  | { type: 'work'; steps: Step[]; hold: number | null }
  /** Happy with the closest so far. */
  | { type: 'lock' };
