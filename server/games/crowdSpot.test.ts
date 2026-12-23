import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { CROWDS, FIELD_H, FIELD_W, MOST_MS, PAUSE_MS, ROUND_MS, START_MS, clockAt, crowdFor, crowdKind, personAt, personUnder, type SpotHostView } from '../../shared/games/crowdSpot';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { crowdSpot } from './crowdSpot';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

function play(names: string[]) {
  const room: PlayerInfo[] = names.map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  let host = {} as SpotHostView;
  const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as SpotHostView), sendPlayer: () => {}, addScore: (id, p) => (room.find((o) => o.id === id)!.score += p), finish: () => {}, showingQuestion: () => {} };
  const game = crowdSpot.create(ctx, 'standard', { puzzles: 1 });
  running.push(game);
  game.start();
  mock.timers.tick(READY_MS);
  const tap = (i: number, right = true) => {
    game.syncHost?.();
    const crowd = host.boards[i].state.found;
    const { answer, people } = crowdFor(host.seed, crowd);
    game.onInput(`p${i}`, { type: 'tap', crowd, who: right ? answer : (answer + 1) % people.length });
    game.syncHost?.();
  };
  const left = (i: number) => {
    game.syncHost?.();
    return Math.round(clockAt(host.boards[i].state, host.roundMs) / 1000);
  };
  return { room, host: () => host, tap, left };
}

describe('Crowd Spot', () => {
  it('has exactly one of the wanted robot, in a crowd of three lookalikes', () => {
    for (let seed = 1; seed < 30; seed++) {
      for (let n = 0; n < 30; n++) {
        const { cast, people, answer } = crowdFor(seed * 7919, n);
        assert.equal(people.length, CROWDS[crowdKind(seed * 7919, n)].many);
        assert.deepEqual(people.flatMap((p, i) => (p.who === 0 ? [i] : [])), [answer]);
        assert.ok(people.every((p) => p.who >= 0 && p.who < 4));
        // Each of the others has something in common with it: colour, then mark and top, then base.
        const alike = cast.slice(1).map((t) => t.flatMap((o, trait) => (o === cast[0][trait] ? [trait] : [])));
        assert.deepEqual(alike, [[0], [1, 2], [3]]);
      }
      assert.deepEqual(crowdFor(seed, 0).people.map((p) => p.who).sort(), [0, 1, 2, 3]);
    }
  });

  it('works through the crowds in order, then keeps to the hard ones without repeating', () => {
    for (let seed = 1; seed < 20; seed++) {
      const kinds = Array.from({ length: 60 }, (_, n) => crowdKind(seed, n));
      assert.deepEqual(kinds.slice(0, 20), CROWDS.map((_, i) => i));
      kinds.slice(20).forEach((k, i) => assert.ok(k >= 10 && k < 20 && (i === 0 || k !== kinds[19 + i])));
    }
  });

  it('can always be found with a tap, however they move and whoever’s in front', () => {
    for (let n = 0; n < 24; n++) {
      const crowd = crowdFor(99, n);
      for (let ms = 0; ms < 12_000; ms += 370) {
        crowd.people.forEach((_, i) => {
          const at = personAt(crowd, i, ms);
          assert.ok(at.x >= -61 && at.x <= FIELD_W + 61 && at.y >= -61 && at.y <= FIELD_H + 61);
        });
        const at = personAt(crowd, crowd.answer, ms);
        assert.equal(personUnder(crowd, at.x, at.y, ms), crowd.answer);
      }
    }
    assert.equal(personUnder(crowdFor(99, 0), 5, 5, 0), -1);
  });

  it('gives 5 seconds for a find (never past 50), and stops the clock till the next crowd', () => {
    const g = play(['A']);
    assert.equal(g.left(0), START_MS / 1000);
    mock.timers.tick(2_000);
    g.tap(0);
    assert.equal(g.host().boards[0].boardScore, 1);
    assert.equal(g.left(0), 13);
    // Too soon: the next crowd isn't there yet.
    g.tap(0);
    assert.equal(g.host().boards[0].boardScore, 1);
    mock.timers.tick(PAUSE_MS);
    assert.equal(g.left(0), 13);
    for (let i = 0; i < 12; i++) {
      g.tap(0);
      mock.timers.tick(PAUSE_MS);
    }
    assert.equal(g.left(0), MOST_MS / 1000);
  });

  it('takes 10 seconds for a wrong tap, once for each robot', () => {
    const g = play(['A', 'B']);
    g.tap(0);
    mock.timers.tick(PAUSE_MS);
    g.tap(0, false);
    assert.equal(g.left(0), 5);
    g.tap(0, false);
    assert.equal(g.left(0), 5);
    // At the start, there's only 10 to lose.
    g.tap(1, false);
    assert.notEqual(g.host().boards[1].endedAtMs, null);
  });

  it('ends when every clock has run out, and most finds wins', () => {
    const g = play(['A', 'B', 'C']);
    g.tap(0);
    g.tap(1);
    mock.timers.tick(PAUSE_MS);
    g.tap(0);
    mock.timers.tick(10_000);
    assert.notEqual(g.host().boards[2].endedAtMs, null);
    assert.equal(g.host().phase, 'play');
    mock.timers.tick(15_000);
    assert.equal(g.host().phase, 'result');
    assert.deepEqual(g.host().boards.map((b) => [b.boardScore, b.place, b.points]), [[2, 1, 1000], [1, 2, 500], [0, 3, 0]]);
  });

  it('is over by the end of the round, however good anyone is', () => {
    const g = play(['A']);
    for (let ms = 0; ms < ROUND_MS; ms += PAUSE_MS) {
      g.tap(0);
      mock.timers.tick(PAUSE_MS);
    }
    mock.timers.tick(100);
    assert.equal(g.host().phase, 'result');
  });
});
