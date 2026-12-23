import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { QUIET, ROUND_MS, SIZE, buildingFor, buildingPoints, isLit, shortest, tap, type BlackoutHostView } from '../../shared/games/blackout';
import type { GameContext, MiniGame } from './MiniGame';
import { blackout } from './blackout';
import { READY_MS } from './boards';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

function play(names: string[]) {
  const room: PlayerInfo[] = names.map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  let host = {} as BlackoutHostView;
  const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as BlackoutHostView), sendPlayer: () => {}, addScore: () => {}, finish: () => {}, showingQuestion: () => {} };
  const game = blackout.create(ctx, 'standard', { puzzles: 1 });
  running.push(game);
  game.start();
  mock.timers.tick(READY_MS);
  const windows = (mask: number) => Array.from({ length: SIZE * SIZE }, (_, i) => i).filter((i) => isLit(mask, i));
  const solve = (i: number) => {
    const { building } = host.boards[i].state;
    for (const window of windows(buildingFor(host.seed, building).answer)) game.onInput(`p${i}`, { type: 'tap', building, window });
  };
  return { game, host: () => host, solve };
}

describe('Blackout', () => {
  it('switches a plus, and only what’s there at the edges', () => {
    const lit = (n: number) => Array.from({ length: 25 }, (_, i) => i).filter((i) => isLit(n, i));
    assert.deepEqual(lit(tap(0, 12)), [7, 11, 12, 13, 17]);
    assert.deepEqual(lit(tap(0, 0)), [0, 1, 5]);
    assert.equal(tap(tap(0, 7), 7), 0);
  });

  it('knows the taps that change nothing', () => {
    for (const q of QUIET) {
      let lights = 0;
      for (let i = 0; i < 25; i++) if (isLit(q, i)) lights = tap(lights, i);
      assert.equal(lights, 0);
    }
  });

  it('makes buildings that can be done in the taps it says, and no fewer', () => {
    // Every building one or two taps from done, to check "no fewer" against.
    const near = new Set<number>();
    for (let a = 0; a < 25; a++) for (let b = a; b < 25; b++) near.add(b === a ? tap(0, a) : tap(tap(0, a), b));
    for (let seed = 1; seed < 40; seed++) {
      for (let n = 0; n < 20; n++) {
        const b = buildingFor(seed * 7717, n);
        let lights = b.lights;
        let taps = 0;
        for (let i = 0; i < 25; i++) if (isLit(b.answer, i)) [lights, taps] = [tap(lights, i), taps + 1];
        assert.equal(lights, 0);
        assert.equal(taps, b.fewest);
        assert.equal(shortest(b.answer), b.answer);
        assert.equal(near.has(b.lights), b.fewest <= 2);
      }
    }
  });

  it('scores a building by how few taps it took', () => {
    assert.equal(buildingPoints(3, 3), 100);
    assert.equal(buildingPoints(5, 3), 90);
    assert.equal(buildingPoints(60, 3), 40);
  });

  it('gives everyone the same buildings, moves on when the lights are out, and the most points wins', () => {
    const g = play(['A', 'B']);
    assert.equal(g.host().boards[0].state.lights, g.host().boards[1].state.lights);
    g.solve(0);
    g.solve(0);
    g.solve(1);
    assert.deepEqual(g.host().boards.map((b) => [b.state.building, b.boardScore]), [[2, 200], [1, 100]]);
    // A tap meant for the last building doesn't count on this one.
    g.game.onInput('p0', { type: 'tap', building: 1, window: 3 });
    assert.equal(g.host().boards[0].state.taps, 0);
    g.game.onInput('p0', { type: 'tap', building: 2, window: 3 });
    g.game.onInput('p0', { type: 'restart', building: 2 });
    assert.deepEqual([g.host().boards[0].state.taps, g.host().boards[0].state.lights], [0, buildingFor(g.host().seed, 2).lights]);
    mock.timers.tick(ROUND_MS);
    assert.deepEqual(g.host().boards.map((b) => [b.place, b.points]), [[1, 1000], [2, 500]]);
  });
});
