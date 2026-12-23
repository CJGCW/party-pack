import type { BoardsHostView, BoardsPlayerView } from '../boards';
import type { GameInfo } from '../protocol';

export const FLAG_SIGNAL: GameInfo = {
  id: 'flag-signal',
  name: 'Flag Signal',
  description: 'The referee on the TV raises a white flag or a red one. Raise the same one on your phone before time runs out. Watch out: sometimes it is a fake, and you only get one go. It gets quicker every time. Get it wrong and the trapdoor opens. Last one standing wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Last one standing wins.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored by survival, with everyone in step:
// the referee's calls all come from the round's seed, so the TV and the server work out the same
// schedule. Each call: the referee raises a flag (maybe after a fake), everyone has until the
// deadline to raise the same one, then everyone's judged at once.

export const ROUND_MS = 90_000;
export const TICK_HZ = 20;

export type Flag = 'white' | 'red';
export const FLAGS: Flag[] = ['white', 'red'];
export const otherFlag = (f: Flag): Flag => (f === 'white' ? 'red' : 'white');

/**
 * 'plain': straight up. 'switch': the wrong flag starts up, then drops as the right one goes up.
 * 'both': both start up and waver before one drops.
 */
export type Trick = 'plain' | 'switch' | 'both';
/** How long each trick holds things up before the real flag shows. */
export const TRICK_MS: Record<Trick, number> = { plain: 0, switch: 570, both: 1_170 };
/** This many calls before the first fake, then one in FAKE_IN. */
export const HONEST_CALLS = 3;
export const FAKE_IN = 3;
/** Never more than this many of a colour running. */
export const MAX_SAME = 3;

/** The countdown before the first call is part of the round. */
export const FIRST_MS = 1_200;
/** A flag takes this long to go all the way up. */
export const RAISE_MS = 500;
/** Taps made in time but still on their way get this long to arrive. */
export const GRACE_MS = 250;
/** After judging, a moment for anyone who's wrong to drop. */
export const DROP_MS = 900;

/** Once the flag's up, how long there is left to raise yours: a second at first, then a tenth less each call. */
export const answerMs = (n: number) => Math.max(200, 1_000 - n * 100);
/** The pause before the next call. */
export const restMs = (n: number) => Math.max(900, 1_300 - n * 130);

export interface Call {
  flag: Flag;
  trick: Trick;
  /** ms into the round: the first flag moves, the real one starts up, the last moment to raise yours, and when everyone's judged. */
  start: number;
  real: number;
  deadline: number;
  judge: number;
}

/** Every call of the round, from its seed. */
export function callsFor(seed: number): Call[] {
  let s = seed >>> 0 || 1;
  const random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const calls: Call[] = [];
  let start = FIRST_MS;
  for (let n = 0; start < ROUND_MS; n++) {
    let flag: Flag = random() < 0.5 ? 'white' : 'red';
    const last = calls.slice(-MAX_SAME);
    if (last.length === MAX_SAME && last.every((c) => c.flag === flag)) flag = otherFlag(flag);
    const fake = random() * FAKE_IN < 1;
    const which: Trick = random() < 0.5 ? 'switch' : 'both';
    const trick = n >= HONEST_CALLS && fake ? which : 'plain';
    const real = start + TRICK_MS[trick];
    const deadline = real + RAISE_MS + answerMs(n);
    const judge = deadline + GRACE_MS;
    // A call there isn't time to finish doesn't start.
    if (judge >= ROUND_MS) break;
    calls.push({ flag, trick, start, real, deadline, judge });
    start = judge + DROP_MS + restMs(n);
  }
  return calls;
}

/** How far up each of the referee's flags is `ms` into the round (0 down, 1 right up). */
export function refereeFlags(calls: Call[], ms: number): Record<Flag, number> {
  const up = { white: 0, red: 0 };
  const call = calls.filter((c) => ms >= c.start).at(-1);
  if (!call) return up;
  const smooth = (v: number) => {
    const k = Math.max(0, Math.min(1, v));
    return k * k * (3 - 2 * k);
  };
  const [right, wrong] = [call.flag, otherFlag(call.flag)];
  const [since, real] = [ms - call.start, ms - call.real];
  const down = 1 - smooth((ms - call.judge - 350) / 300);
  const waver = call.trick === 'both' && real < 0 ? 0.07 * Math.sin(since / 55) : 0;
  const teased = call.trick === 'plain' ? 0 : 0.55 * smooth(since / 330);
  up[wrong] = Math.max(0, teased * (1 - smooth(real / 200)) + waver * smooth(since / 330)) * down;
  const from = call.trick === 'both' ? teased - waver * smooth(since / 330) : 0;
  up[right] = Math.max(0, from + (1 - from) * smooth(real / RAISE_MS)) * down;
  return up;
}

export interface FlagState {
  /** Which call it is (0 is the first; -1 before it). */
  call: number;
  /** Whether a flag can go up now. */
  open: boolean;
  /** The flag they've raised this call. There's no changing it. */
  raised: Flag | null;
  /** Out: raised the wrong one, or didn't raise one in time. */
  out: 'wrong' | 'late' | null;
}

export type FlagHostView = BoardsHostView<FlagState>;
export type FlagPlayerView = BoardsPlayerView<FlagState>;

/** `at`: when it was tapped, by the server's clock (see client/clock.ts). */
export type FlagInput = { type: 'raise'; flag: Flag; at: number };
