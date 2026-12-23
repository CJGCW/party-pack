import type { BoardsHostView, BoardsPlayerView } from '../boards';
import type { GameInfo } from '../protocol';

export const BLACKOUT: GameInfo = {
  id: 'blackout',
  name: 'Blackout',
  description: "Get the whole building to bed. Tap a window and it switches, along with the ones above, below, left and right. Turn every light off in as few taps as you can, then on to the next building.",
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'As many buildings as you can in 90 seconds.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored by points. It's Lights Out: five by
// five, and a tap switches a plus shape. Everyone gets the same chain of buildings at their own
// pace. A building is a number with a bit for each window that's lit.

export const ROUND_MS = 90_000;
export const SIZE = 5;

/** What a tap on each window switches: it and its neighbours. */
const PLUS = Array.from({ length: SIZE * SIZE }, (_, i) => {
  const row = Math.floor(i / SIZE);
  const col = i % SIZE;
  let mask = 1 << i;
  if (row > 0) mask |= 1 << (i - SIZE);
  if (row < SIZE - 1) mask |= 1 << (i + SIZE);
  if (col > 0) mask |= 1 << (i - 1);
  if (col < SIZE - 1) mask |= 1 << (i + 1);
  return mask;
});

export const tap = (lights: number, window: number) => lights ^ PLUS[window];
export const isLit = (lights: number, window: number) => ((lights >> window) & 1) === 1;

const bits = (rows: string[]) => rows.join('').split('').reduce((n, c, i) => (c === '1' ? n | (1 << i) : n), 0);
/**
 * Sets of taps that change nothing at all. Every building has four answers, which differ by
 * these, so the fewest taps is the shortest of the four.
 */
export const QUIET = [bits(['10101', '10101', '00000', '10101', '10101']), bits(['11011', '00000', '11011', '00000', '11011'])];
const count = (n: number) => {
  let c = 0;
  for (let k = n; k; k &= k - 1) c++;
  return c;
};
/** The shortest set of taps that does the same as this one. */
export const shortest = (taps: number) => [taps, taps ^ QUIET[0], taps ^ QUIET[1], taps ^ QUIET[0] ^ QUIET[1]].sort((a, b) => count(a) - count(b))[0];

const rand = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
};

/** The fewest taps each building in the chain needs. It stays at the last. */
const NEEDS = [1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8];

/** Building number `n` (from 0) of a round: what's lit, and the shortest set of taps that turns it all off. */
export function buildingFor(seed: number, n: number): { lights: number; answer: number; fewest: number } {
  const random = rand(seed + n * 7_919);
  random();
  const fewest = NEEDS[Math.min(n, NEEDS.length - 1)];
  for (;;) {
    // Made backwards from everything off, so it can always be done.
    let answer = 0;
    while (count(answer) < fewest) answer |= 1 << Math.floor(random() * SIZE * SIZE);
    if (count(shortest(answer)) < fewest) continue;
    let lights = 0;
    for (let i = 0; i < SIZE * SIZE; i++) if (isLit(answer, i)) lights = tap(lights, i);
    return { lights, answer, fewest };
  }
}

/** A building's points: 100, less 5 for each tap over the fewest, but never under 40. */
export const buildingPoints = (taps: number, fewest: number) => Math.max(40, 100 - 5 * (taps - fewest));

export interface BlackoutState {
  /** Which building they're on (from 0): also how many they've done. */
  building: number;
  lights: number;
  taps: number;
  fewest: number;
  /** What the last one scored. */
  last: number;
}

export type BlackoutHostView = BoardsHostView<BlackoutState>;
export type BlackoutPlayerView = BoardsPlayerView<BlackoutState>;

/** `building` is the one they were looking at, so a late tap can't land on the next. */
export type BlackoutInput = { type: 'tap'; building: number; window: number } | { type: 'restart'; building: number };
