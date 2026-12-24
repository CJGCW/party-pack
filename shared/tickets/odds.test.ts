import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as o from './odds';

/** The same every time. */
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const near = (got: number, want: number, by: number, what: string) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got.toFixed(4)}, not ${want}`);
const mean = (n: number, play: () => number) => {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += play();
  return sum / n;
};

describe('Money Cards', () => {
  /** Always the likelier call, betting this much of the bank each time. */
  const play = (share: number, random: () => number) => () => {
    const deck = Array.from({ length: 52 }, (_, i) => 2 + (i % 13));
    for (let i = 51; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    let bank = 1;
    let card = deck.pop()!;
    for (let i = 0; i < o.MONEY_CALLS; i++) {
      const higher = deck.filter((r) => r > card).length >= deck.filter((r) => r < card).length;
      const pays = o.callPays(card, deck, higher);
      const next = deck.pop()!;
      if (next !== card) bank += bank * share * (next > card === higher ? pays : -1);
      card = next;
    }
    return bank;
  };
  it('pays 90% to someone who bets it all every time, and more to the careful', () => {
    near(mean(150_000, play(1, seeded(1))), 0.9, 0.02, 'all in');
    near(mean(60_000, play(0.5, seeded(2))), 0.95, 0.015, 'half');
  });
  it("doesn't pay for a call that can't lose", () => assert.equal(o.callPays(14, [2, 3, 9, 14], false), 0));
});

it('Robot Scratch pays 90% for the whole card, and never over 100%', () => {
  let worth = 1;
  o.SCRATCH_STEPS.forEach((step, i) => {
    const left = o.SCRATCH_SPOTS - i;
    worth *= (step.reduce((a, b) => a + b) / step.length) * ((left - o.SCRATCH_ROBOTS) / left);
    assert.ok(worth <= 1 && worth > 0.895, `stopping after ${i + 1}: ${worth}`);
  });
  near(worth, 0.9, 0.004, 'all seven');
});

it('Wumble Derby pays 90% on every racer, and its offers are worth the same as holding on', () => {
  assert.ok(Math.abs(o.DERBY_SPEEDS.reduce((a, b) => a + b) - 1) < 1e-9);
  o.derbyChances([0, 0, 0, 0]).forEach((c, i) => near(c * o.DERBY_PAYS[i], 0.9, 0.005, `racer ${i + 1}`));
  const random = seeded(4);
  for (const racer of [0, 3]) {
    const taken = mean(80_000, () => {
      const at = [0, 0, 0, 0];
      while (Math.max(...at) < o.DERBY_OFFERS_AT[1]) at[o.derbySurge(random)]++;
      return o.derbyOffer(at, racer);
    });
    near(taken, 0.9, 0.03, `taking the second offer on racer ${racer + 1}`);
  }
});

it('Case Closed averages 90%', () => {
  near(o.caseOffer(o.CASES), 0.9, 1e-9, 'the cases');
  assert.equal(o.CASE_ROUNDS.reduce((a, b) => a + b) + 2, o.CASES.length);
});

it('Three Curtains is worth the same whichever they choose', () => {
  near(o.CURTAINS.stay / 3, 0.9, 1e-9, 'stay');
  near((o.CURTAINS.switch * 2) / 3, 0.9, 1e-9, 'switch');
});

it('Twenty-One pays just under 90% to a perfect player', () => {
  const cards = Array.from({ length: 13 }, (_, i) => Math.min(10, i + 1));
  type Hand = readonly [total: number, soft: boolean];
  const add = ([t, soft]: Hand, c: number): Hand => {
    if (c === 1 && t + 11 <= 21) return [t + 11, true];
    return t + c > 21 && soft ? [t + c - 10, false] : [t + c, soft];
  };
  const queens = new Map<string, Map<number, number>>();
  const queen = (h: Hand): Map<number, number> => {
    if (h[0] > 21) return new Map([[0, 1]]);
    if (h[0] >= o.QUEEN_STANDS) return new Map([[h[0], 1]]);
    const seen = queens.get(h.join());
    if (seen) return seen;
    const out = new Map<number, number>();
    for (const c of cards) for (const [t, p] of queen(add(h, c))) out.set(t, (out.get(t) ?? 0) + p / 13);
    queens.set(h.join(), out);
    return out;
  };
  const memo = new Map<string, number>();
  const best = (h: Hand, up: number): number => {
    if (h[0] > 21) return 0;
    const key = `${h.join()}|${up}`;
    const seen = memo.get(key);
    if (seen !== undefined) return seen;
    let hold = 0;
    for (const [t, p] of queen(add([0, false], up))) if (t < h[0]) hold += p * o.TWENTY_ONE_PAYS.win;
    const draw = cards.reduce((sum, c) => sum + best(add(h, c), up) / 13, 0);
    memo.set(key, Math.max(hold, draw));
    return Math.max(hold, draw);
  };
  let worth = 0;
  for (const up of cards)
    for (const a of cards)
      for (const b of cards) worth += ((a === 1 && b === 10) || (a === 10 && b === 1) ? o.TWENTY_ONE_PAYS.natural : best(add(add([0, false], a), b), up)) / 13 ** 3;
  near(worth, 0.898, 0.003, 'perfect play');
});

it('The Big Wheel pays 90% to a perfect player', () => {
  const n = o.WHEEL_SPACES;
  const spaces = Array.from({ length: n }, (_, i) => i + 1);
  /** The chance the Queen doesn't catch this. */
  const safe = (t: number) => 1 - spaces.reduce((sum, a) => sum + (a >= t ? 1 : spaces.filter((b) => a + b >= t && a + b <= n).length / n) / n, 0);
  const worth = (t: number) => (t > n ? 0 : t === n ? o.WHEEL_PAYS.hundred : safe(t) * o.WHEEL_PAYS.win);
  const all = spaces.reduce((sum, a) => sum + Math.max(worth(a), spaces.reduce((s, b) => s + worth(a + b), 0) / n) / n, 0);
  near(all, 0.9, 0.006, 'perfect play');
});

describe("The Queen's Dare", () => {
  it('needs fifteen results, and gets harder as it pays more', () => {
    assert.equal(o.dares([1, 2, 3]), null);
    const d = o.dares([5, 8, 9, 7, 12, 6, 10, 8, 11, 9, 8, 7, 9, 10, 6])!;
    assert.deepEqual(d.map((x) => x.target), [10, 11, 12]);
    d.forEach((x, i) => assert.ok(x.pays >= o.DARE_PAYS[i] && x.pays <= 10, `${x.pays}`));
  });
  it("isn't fooled by playing badly on purpose", () => {
    const good = Array.from({ length: 40 }, (_, i) => 8 + (i % 6));
    assert.ok(o.dares([...good, ...Array(20).fill(1)])![0].target >= 9);
  });
  it('pays back about 90% to someone who plays as they have', () => {
    const random = seeded(5);
    const score = () => Math.floor(4 + 12 * ((random() + random()) / 2));
    for (const i of [0, 1, 2]) {
      const back = mean(20_000, () => {
        const d = o.dares(Array.from({ length: 30 }, score))![i];
        return score() >= d.target ? d.pays : 0;
      });
      assert.ok(back > 0.7 && back < 1, `dare ${i + 1}: ${back.toFixed(3)}`);
    }
  });
});
