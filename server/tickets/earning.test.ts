import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { external } from '../games/external';
import { GAMES } from '../games';
import { copyCat } from '../games/copyCat';
import { fruitPoints } from '../games/fruitRush';
import { perfectSong } from '../games/noteRush';
import { handShares } from '../games/twentyOne';
import { moneyShare } from '../games/caseClosed';
import type { GameContext, RoundResult } from '../games/MiniGame';
import { handOutResult, startingSplit, type ExternalPlayerView } from '../../shared/games/external';
import type { PlayerInfo } from '../../shared/protocol';
import { LISTED_GAMES, Payout, awayPot, potFor, potOf, sharesOf, type PuzzleResult } from '../../shared/tickets/tickets';

const pot = (id: string, puzzles: number, mode = 'standard') => potFor(id, mode, puzzles).total;
const shares = (id: string, ...results: Partial<PuzzleResult>[]) => sharesOf(potOf(id), results.map((r, i) => ({ id: `p${i}`, ...r })));

describe('the pot', () => {
  it('matches the sheet at 1, 3 and 5 puzzles', () => {
    assert.deepEqual([1, 3, 5].map((n) => pot('wordle-race', n)), [30, 90, 150]);
    assert.deepEqual([1, 3, 5].map((n) => pot('lens-lab', n, '3')), [75, 150, 150]);
    assert.deepEqual([1, 3, 5].map((n) => pot('trivia', n)), [10, 25, 40]);
  });

  it('leaves the puzzles out of a whole-game pot, and Blockbusters is fixed', () => {
    for (const n of [1, 3, 5]) {
      assert.equal(pot('case-closed', n), 60);
      assert.equal(pot('blockbusters', n), 100);
      assert.equal(potFor('wrong-turn', 'standard', n, 5).total, 50);
    }
  });

  it('goes by the level of the Wumble puzzles, puzzle by puzzle for Rising', () => {
    const { minutes } = potOf('two-doors');
    const flat = ['1', '2', '3', '4'].map((m) => potFor('two-doors', m, 1).total);
    assert.deepEqual(flat, [1, 1.25, 1.5, 1.5].map((d) => Math.round((minutes * 10 * d) / 5) * 5));
    const rising = potFor('two-doors', 'rising', 3);
    assert.ok(Math.abs(rising.parts[0] * 1.25 - rising.parts[1]) < 1e-9);
    assert.ok(Math.abs(rising.parts[0] * 1.5 - rising.parts[2]) < 1e-9);
    assert.ok(Math.abs(rising.parts.reduce((a, b) => a + b) - rising.total) < 1e-9);
  });

  it('has every game in it, and only games there are', () => {
    const ids = GAMES.filter((g) => !g.info.afterRounds).map((g) => g.info.id);
    assert.deepEqual(ids.filter((id) => !LISTED_GAMES.includes(id)), []);
    assert.deepEqual(LISTED_GAMES.filter((id) => !ids.includes(id)), []);
    assert.equal(potOf(copyCat.info.id).rule, 'score');
  });
});

describe('the rules', () => {
  it('score: points out of 850', () => {
    assert.deepEqual(shares('trivia', { points: 425 }, { points: 850 }, { points: 1000 }, {}), [0.5, 1, 1, 0]);
  });
  it('target: whoever wins', () => {
    assert.deepEqual(shares('stacker', { score: 6 }, { score: 30 }), [0.5, 1]);
  });
  it('time: still in at the end is all of it', () => {
    assert.deepEqual(shares('snow-chase', { lastedMs: 40_000 }, { lastedMs: 70_000, stillIn: true }), [0.5, 1]);
  });
  it('time: going past the target pays more where it says so', () => {
    const [short, on, past] = shares('cave-flyer', { lastedMs: 15_000 }, { lastedMs: 30_000 }, { lastedMs: 50_000 });
    assert.deepEqual([short, on, Math.round(past * 100)], [0.5, 1, 120]);
  });
  it('last one standing gets it all, alone it goes by time', () => {
    assert.deepEqual(shares('hex-heat', { lastedMs: 30_000 }, { lastedMs: 31_000, stillIn: true }), [0.5, 1]);
    assert.deepEqual(shares('hex-heat', { lastedMs: 30_000 }), [0.5]);
  });
  it('winner: a tie splits it, and alone it goes by time or grabs', () => {
    assert.deepEqual(shares('light-trails', { won: true, lastedMs: 9_000 }, { lastedMs: 8_000 }), [1, 0]);
    assert.deepEqual(shares('light-trails', { won: true }, { won: true }, {}), [0.5, 0.5, 0]);
    assert.deepEqual(shares('light-trails', { won: true, lastedMs: 9_000 }), [0.2]);
    assert.deepEqual(shares('snatch', { won: true, score: 2 }), [0.4]);
    assert.deepEqual(shares('castle-siege', {}, {}), [0, 0]);
  });
  it('Twenty-One: closest, a bit more for 21, ties split, all on 21 all get it', () => {
    assert.deepEqual(handShares([20, 18, 23]), [1, 0, 0]);
    assert.deepEqual(handShares([21, 18]), [1.15, 0]);
    assert.deepEqual(handShares([20, 20, 5]), [0.5, 0.5, 0]);
    assert.deepEqual(handShares([21, 21, 5]), [0.575, 0.575, 0]);
    assert.deepEqual(handShares([21, 21]), [1, 1]);
    assert.deepEqual(handShares([25, 26]), [0, 0]);
  });
  it('Case Closed: by the money', () => {
    assert.deepEqual([1, 999, 1_000, 10_000, 50_000, 100_000, 250_000, 1_000_000].map((d) => moneyShare(d * 100)), [0.1, 0.1, 0.2, 0.4, 0.6, 0.8, 1, 1]);
  });
  it('Note Rush and Fruit Rush: what there was to get', () => {
    // Nine at 100, ten at 105, one at 110.
    assert.equal(perfectSong(20), 9 * 100 + 10 * 105 + 110);
    assert.ok(fruitPoints(100) > 100);
  });
});

describe('the payout', () => {
  it('adds up the puzzles, rounds once, and pays at least a tenth to anyone who played', () => {
    const p = new Payout('wordle-race', 'standard', 3); // 90: 30 a puzzle
    for (const points of [[850, 0], [425, 0], [0, 0]]) p.add([{ id: 'a', points: points[0] }, { id: 'b', points: points[1] }]);
    assert.deepEqual(p.totals().map((t) => t.tickets), [45, 9]);
    assert.equal(p.totals()[0].note, '1,275 points');
  });

  it('keeps what someone who left had earned', () => {
    const p = new Payout('wordle-race', 'standard', 3);
    p.add([{ id: 'a', points: 850 }, { id: 'b', points: 850 }]);
    p.add([{ id: 'a', points: 850 }]);
    p.add([{ id: 'a', points: 850 }]);
    assert.deepEqual(p.totals().map((t) => t.tickets), [90, 30]);
  });

  it('pays extras on top, even past the pot', () => {
    const helix = new Payout('helix-drop', 'standard', 1);
    helix.add([{ id: 'a', share: 0, tickets: 15 * 30, did: { amount: 30, of: 'checkpoints' } }]);
    assert.deepEqual(helix.totals(), [{ id: 'a', tickets: 450, note: '30 checkpoints' }]);
    const face = new Payout('face-fix', 'standard', 1);
    face.add([{ id: 'a', score: 300, tickets: 10 }]);
    assert.equal(face.totals()[0].tickets, face.pot + 10);
  });

  it('shares a whole-game pot over the rounds it played', () => {
    const p = new Payout('wumble-rumble', 'standard', 1);
    for (const won of [true, false, true]) p.add([{ id: 'a', won }, { id: 'b', won: !won }], 3);
    const [a, b] = p.totals();
    assert.equal(a.tickets, Math.round((p.pot * 2) / 3));
    assert.equal(b.tickets, Math.round(p.pot / 3));
    assert.equal(a.note, 'Won 2 of 3');
  });

  it('says what they did, one or many', () => {
    const p = new Payout('walker-rescue', 'standard', 1);
    p.add([{ id: 'a', score: 1, did: { amount: 1, of: 'walkers saved' } }, { id: 'b', score: 5, did: { amount: 5, of: 'walkers saved' } }]);
    assert.deepEqual(p.totals().map((t) => t.note), ['1 walker saved', '5 walkers saved']);
    const t = new Payout('tempest-run', 'standard', 1);
    t.add([{ id: 'a', lastedMs: 41_300 }]);
    assert.equal(t.totals()[0].note, '41 seconds');
  });
});

describe('after a game played away from the app', () => {
  it('starts as even as fives allow, or with all of it each', () => {
    assert.equal(awayPot(), 50);
    assert.deepEqual(startingSplit(50, 2, false), [25, 25]);
    assert.deepEqual(startingSplit(50, 3, false), [20, 15, 15]);
    assert.deepEqual(startingSplit(50, 3, true), [50, 50, 50]);
  });

  it('turns into points in proportion, and who won and lost', () => {
    assert.deepEqual(handOutResult({ a: 30, b: 15, c: 5 }, false, 3000), { points: { a: 3000, b: 1500, c: 500 }, winners: ['a'], losers: ['c'] });
    assert.deepEqual(handOutResult({ a: 25, b: 25 }, false, 1000), { points: { a: 1000, b: 1000 }, winners: [], losers: [] });
    assert.deepEqual(handOutResult({ a: 50, b: 50 }, true, 1000).winners, ['a', 'b']);
    assert.deepEqual(handOutResult({ a: 0, b: 0 }, true, 1000), { points: { a: 0, b: 0 }, winners: [], losers: ['a', 'b'] });
  });

  function away(input: unknown, from = 'p0') {
    const players: PlayerInfo[] = ['B', 'VIP'].map((name, i) => ({ id: `p${1 - i}`, name, color: '#ffffff', score: 0, connected: true, isVip: i === 1 }));
    const out: { view?: ExternalPlayerView; paid?: PuzzleResult[]; result?: RoundResult; finished?: boolean } = {};
    const ctx: GameContext = {
      players: () => players,
      sendHost: () => {},
      sendPlayer: (_id, v) => (out.view = v as ExternalPlayerView),
      addScore: () => {},
      finish: () => (out.finished = true),
      setRoundResult: (r) => (out.result = r),
      puzzleOver: (r) => (out.paid = r),
      showingQuestion: () => {},
    };
    const game = external.create(ctx, 'standard', { puzzles: 3, externalGame: 'Uno', tickets: true });
    game.start();
    game.onInput(from, input);
    return out;
  }

  it('takes a hand-out from the VIP only, in fives, and all of it if it is split', () => {
    const good = away({ type: 'handOut', coop: false, tickets: { p0: 30, p1: 20 } });
    assert.deepEqual(good.view!.players.map((p) => p.id), ['p0', 'p1']);
    assert.deepEqual(good.paid!.map((r) => r.tickets), [20, 30]);
    assert.deepEqual(good.result, { winners: ['p0'], losers: ['p1'] });
    assert.ok(away({ type: 'handOut', coop: true, tickets: { p0: 50, p1: 0 } }).finished);
    for (const bad of [{ p0: 30, p1: 15 }, { p0: 27, p1: 23 }, { p0: 55, p1: -5 }]) assert.ok(!away({ type: 'handOut', coop: false, tickets: bad }).finished);
    assert.ok(!away({ type: 'handOut', coop: false, tickets: { p0: 25, p1: 25 } }, 'p1').finished);
    assert.ok(!away({ type: 'finish', outcome: 'all-won', winners: [] }).finished);
  });
});

describe('every game', () => {
  /** Nobody does anything: every puzzle still ends, and says how everyone did. */
  for (const def of [...GAMES, copyCat]) {
    // (Blockbusters waits for its players, so it's in its own test.)
    if (def.info.afterRounds || def.info.id === 'blockbusters') continue;
    it(`${def.info.name} says how everyone did, once a puzzle`, () => {
      mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
      try {
        const n = Math.max(2, def.info.minPlayers);
        const players: PlayerInfo[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ff5d73', score: 0, connected: true, isVip: i === 0 }));
        const reports: { results: PuzzleResult[]; parts?: number }[] = [];
        let finished = false;
        const ctx: GameContext = {
          players: () => players,
          sendHost: () => {},
          sendPlayer: () => {},
          addScore: () => {},
          finish: () => (finished = true),
          puzzleOver: (results, parts) => reports.push({ results, parts }),
          showingQuestion: () => {},
        };
        const mode = def.info.modes[0].id;
        const game = def.create(ctx, mode, { puzzles: 2 });
        game.start();
        for (let i = 0; i < 80_000 && !finished; i++) {
          mock.timers.tick(50);
          // This one waits for a clue, however long it takes.
          if (def.info.id === 'clue-crew') for (const p of players) game.giveUp?.(p.id);
        }
        game.dispose();
        assert.ok(finished, 'it never finished');
        const parts = reports[0]?.parts ?? 2;
        // (Letting everyone run out of lives, or boards, can end some early.)
        assert.ok(reports.length >= 1 && (reports.length <= parts), `${reports.length} reports for ${parts} puzzles`);
        const pay = new Payout(def.info.id, mode, 2);
        for (const r of reports) {
          assert.deepEqual([...r.results.map((x) => x.id)].sort(), players.map((p) => p.id));
          for (const line of pay.add(r.results, r.parts)) assert.ok([line.raw, line.share, line.tickets].every(Number.isFinite), JSON.stringify(line));
        }
        for (const t of pay.totals()) assert.ok(t.tickets >= pay.pot * 0.1 - 1e-9 && Number.isInteger(t.tickets));
      } finally {
        mock.timers.reset();
      }
    });
  }
});
