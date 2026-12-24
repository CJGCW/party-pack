// The odds for the gambling games. Everything pays back 90% of what's bet, on average, or a touch
// more for someone who stops early: never more than 100%, however it's played. All of it is pure
// sums, so it can be shared by the server, the TV and the phones. Pays are × the bet, and include it.

/** What the games aim to pay back. */
export const PAYBACK = 0.9;

export type Random = () => number;

// ---- Money Cards ---------------------------------------------------------------------------

export const MONEY_CALLS = 7;
/** What the house keeps from each call: seven all-in calls come to 90%. */
const CALL_EDGE = 0.015;

/**
 * What a right call adds, as a share of what's bet on it (0.3 is +30%), from the cards still
 * unseen (ranks 2 to 14). A matching card costs nothing. 0: it can't lose, so it pays nothing.
 */
export function callPays(card: number, unseen: number[], higher: boolean): number {
  const above = unseen.filter((r) => r > card).length / unseen.length;
  const below = unseen.filter((r) => r < card).length / unseen.length;
  const [win, lose] = higher ? [above, below] : [below, above];
  // Can't be right: don't offer it.
  return win === 0 ? 0 : Math.max(0, (lose - CALL_EDGE) / win);
}

// ---- Robot Scratch -------------------------------------------------------------------------

export const SCRATCH_SPOTS = 9;
export const SCRATCH_ROBOTS = 2;
/** What the first good spot can be, then the second...: each of the four as likely, and each riskier than the last. */
export const SCRATCH_STEPS = [
  [1.1, 1.2, 1.3, 1.5],
  [1.1, 1.2, 1.4, 1.5],
  [1.2, 1.3, 1.4, 1.6],
  [1.3, 1.4, 1.5, 1.7],
  [1.4, 1.6, 1.7, 1.9],
  [1.7, 1.9, 2, 2.3],
  [2.5, 2.8, 3, 3.5],
];

/** The multiplier on the `n`th good spot uncovered (from 0). They all multiply together. */
export const scratchSpot = (n: number, random: Random) => SCRATCH_STEPS[n][Math.floor(random() * 4)];

// ---- Wumble Derby --------------------------------------------------------------------------

/** First to this many lengths wins. */
export const DERBY_LENGTHS = 7;
export const DERBY_PAYS = [2, 3, 6, 9];
/** Each time someone gains a length, how likely it's each of them. */
export const DERBY_SPEEDS = [0.3092, 0.2715, 0.2213, 0.198];
/** The Queen makes an offer the first time the leader gets to each of these. */
export const DERBY_OFFERS_AT = [3, 5];

const derbySeen = new Map<string, number[]>();
/** Each racer's chance of winning from here. */
export function derbyChances(at: readonly number[]): number[] {
  const key = at.join();
  const seen = derbySeen.get(key);
  if (seen) return seen;
  const winner = at.findIndex((n) => n >= DERBY_LENGTHS);
  const out = [0, 0, 0, 0];
  if (winner >= 0) out[winner] = 1;
  else
    DERBY_SPEEDS.forEach((speed, i) => {
      derbyChances(at.map((n, j) => (j === i ? n + 1 : n))).forEach((c, j) => (out[j] += speed * c));
    });
  derbySeen.set(key, out);
  return out;
}

/** Who gains the next length. */
export function derbySurge(random: Random): number {
  let r = random();
  for (let i = 0; i < 3; i++) if ((r -= DERBY_SPEEDS[i]) < 0) return i;
  return 3;
}

/** What the Queen offers for a bet on `racer`: exactly what it's worth. */
export const derbyOffer = (at: readonly number[], racer: number) => derbyChances(at)[racer] * DERBY_PAYS[racer];

// ---- Case Closed ---------------------------------------------------------------------------

export const CASES = [0, 0, 0.1, 0.2, 0.2, 0.5, 0.5, 1, 1.5, 5];
/** Cases to open before each offer. Then it's the player's own, or the last one. */
export const CASE_ROUNDS = [3, 2, 2, 1];
/** The offer: the average of what's left, theirs included. */
export const caseOffer = (left: number[]) => left.reduce((a, b) => a + b, 0) / left.length;

// ---- Three Curtains ------------------------------------------------------------------------

/** One curtain in three wins. The Queen opens a bad one that isn't the player's. */
export const CURTAINS = { stay: 2.7, switch: 1.35, leave: 0.9 };

// ---- Twenty-One ----------------------------------------------------------------------------

/** The Queen draws to 17 (aces high counting), and wins ties. No doubling, no splitting. */
export const QUEEN_STANDS = 17;
/** A natural always pays, whatever the Queen has. */
export const TWENTY_ONE_PAYS = { win: 2, natural: 2.5 };

// ---- The Big Wheel -------------------------------------------------------------------------

/** 5 to 100, in fives. One spin, or two; the Queen spins again whenever she isn't winning, and wins ties. */
export const WHEEL_SPACES = 20;
export const WHEEL_PAYS = { win: 1.9, hundred: 3 };

// ---- The Queen's Dare ----------------------------------------------------------------------

/** The least each dare pays. */
export const DARE_PAYS = [2, 3, 5];
/** The most: past this, there isn't enough to go on. */
const DARE_MOST = 10;
/** Results someone needs in a game before she can dare them on it. */
export const DARE_RESULTS = 15;
const DARE_LATEST = 20;

/** How likely they are to reach a target, going by these. */
const reach = (results: number[], target: number) => (results.filter((r) => r >= target).length + 0.5) / (results.length + 1);

/**
 * Three dares from their past results in a game (oldest first), easiest first: the lowest whole
 * target that's hard enough for each, paying what it's worth (scores are whole numbers, so that
 * can be a bit more than the least). Their latest twenty and all of them are both looked at, and
 * the better counts, so playing badly on purpose for a while doesn't make it easier. Null: not
 * enough to go on.
 */
export function dares(results: number[]): { target: number; pays: number }[] | null {
  if (results.length < DARE_RESULTS) return null;
  const chance = (target: number) => Math.max(reach(results, target), reach(results.slice(-DARE_LATEST), target));
  let target = 0;
  return DARE_PAYS.map((least) => {
    do target++;
    while (chance(target) > PAYBACK / least);
    return { target, pays: Math.min(DARE_MOST, Math.floor((10 * PAYBACK) / chance(target) + 1e-9) / 10) };
  });
}
