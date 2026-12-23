import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { HOG_X, NEAREST, RINGS, SHEET_H, STONE_R, TEE, THROW_MS, scoreStones, stonesEach, type CurlHostView } from '../../shared/games/curlUp';
import type { GameContext, MiniGame } from './MiniGame';
import { curlUp, slide, thrown, type Rock } from './curlUp';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

/** Timers on Windows run slow: 60 a second is more like 46. (Undone when the mock timers are.) */
function slowTimers() {
  const timer = globalThis.setInterval;
  globalThis.setInterval = ((fn: () => void, ms: number) => timer(fn, ms * 1.3)) as typeof setInterval;
}

/** Slides until everything's stopped. */
function settle(rocks: Rock[]) {
  let knocks = 0;
  for (let k = 0; k < 60 * 20 && rocks.some((r) => r.vx || r.vy); k++) knocks += slide(rocks, 1 / 60).length;
  return knocks;
}
/** The power that stops a straight stone nearest the middle. */
const DRAW = Array.from({ length: 101 }, (_, i) => i / 100).sort((a, b) => {
  const miss = (p: number) => {
    const r = [thrown(1, 0, 0, 0, p, 0)];
    settle(r);
    return Math.abs(r[0].x - TEE.x);
  };
  return miss(a) - miss(b);
})[0];

function play(n: number, puzzles = 1) {
  const room: PlayerInfo[] = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  let host = {} as CurlHostView;
  let done = false;
  const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as CurlHostView), sendPlayer: () => {}, addScore: (id, p) => (room.find((o) => o.id === id)!.score += p), finish: () => (done = true), showingQuestion: () => {} };
  const game = curlUp.create(ctx, 'standard', { puzzles });
  running.push(game);
  game.start();
  const phase = () => host.phase;
  const throwOne = (power: number, y = 0) => {
    assert.equal(phase(), 'aim');
    game.onInput(host.players[host.turn].id, { type: 'throw', y, angle: 0, power, curl: 0 });
    for (let k = 0; k < 400 && phase() === 'slide'; k++) mock.timers.tick(100);
  };
  return { room, game, host: () => host, done: () => done, throwOne };
}

describe('Curl Up', () => {
  it('can reach the middle, fall short and sail through', () => {
    assert.ok(DRAW > 0.35 && DRAW < 0.75, `draw weight is ${DRAW}`);
    const soft = [thrown(1, 0, 0, 0, 0, 0)];
    settle(soft);
    assert.ok(soft[0].x < HOG_X);
    const hard = [thrown(1, 0, 0, 0, 1, 0)];
    settle(hard);
    assert.ok(hard[0].x > TEE.x + 300);
  });

  it('bends the way it’s curled', () => {
    for (const way of [-1, 1]) {
      const r = [thrown(1, 0, 0, 0, 0.4, way)];
      settle(r);
      const bent = (r[0].y - TEE.y) * way;
      assert.ok(bent > 40 && bent < 200, `${bent}`);
    }
  });

  it('knocks stones on', () => {
    const rocks = [thrown(1, 0, 0, 0, 0.9, 0), { ...thrown(2, 1, 0, 0, 0, 0), x: TEE.x, y: TEE.y + 12, vx: 0, vy: 0 }];
    assert.ok(settle(rocks) >= 1);
    assert.ok(rocks[1].x > TEE.x + 60 && rocks[1].y > TEE.y + 12);
    assert.ok(Math.hypot(rocks[0].x - rocks[1].x, rocks[0].y - rocks[1].y) >= STONE_R * 2 - 0.5);
  });

  it('scores each stone by its ring, with extra for the nearest', () => {
    const at = (id: number, who: number, off: number) => ({ id, who, x: TEE.x + off, y: TEE.y });
    const got = scoreStones([at(1, 0, 20), at(2, 1, -60), at(3, 0, 150), at(4, 1, 215), at(5, 1, 260)]);
    assert.deepEqual(got.map((s) => s.points), [RINGS[0].points + NEAREST, 50, 30, 10, 0]);
    assert.deepEqual(scoreStones([at(1, 0, 300)]).map((s) => [s.points, s.nearest]), [[0, false]]);
  });

  it('takes turns until every stone’s thrown, then scores the end', () => {
    for (const n of [1, 2, 3, 8]) {
      const g = play(n);
      const total = n * stonesEach(n);
      for (let k = 0; k < total; k++) {
        assert.equal(g.host().turn, k % n);
        assert.equal(g.host().stone, k + 1);
        // Everyone's spread out, so nobody's knocked.
        g.throwOne(k === total - 1 ? DRAW : 0.3, k === total - 1 ? 0 : ((k % 4) - 1.5) / 1.6);
      }
      assert.equal(g.host().phase, 'score');
      const last = g.host().players[n - 1];
      assert.equal(last.place, 1);
      assert.equal(last.points, 1000);
      assert.ok(last.worth >= RINGS[0].points + NEAREST);
      mock.timers.tick(7_000);
      assert.ok(g.done());
      g.game.dispose();
    }
  });

  it('gives the last stone to whoever’s behind', () => {
    const g = play(2, 2);
    const winner = g.host().players[1].id;
    for (let k = 0; k < 8; k++) g.throwOne(k === 7 ? DRAW : 0, 0);
    assert.equal(g.host().players.find((p) => p.id === winner)!.points, 1000);
    mock.timers.tick(7_000);
    assert.equal(g.host().puzzleNumber, 2);
    assert.equal(g.host().players[0].id, winner);
  });

  it('takes away stones that stop short, and throws for anyone who doesn’t', () => {
    const g = play(2);
    g.throwOne(0);
    assert.equal(g.host().ice.length, 0);
    mock.timers.tick(THROW_MS);
    assert.equal(g.host().phase, 'slide');
    for (let k = 0; k < 400 && g.host().phase === 'slide'; k++) mock.timers.tick(100);
    assert.equal(g.host().ice.length, 1);
    assert.ok(g.host().ice[0].x > HOG_X && g.host().ice[0].x < TEE.x && g.host().ice[0].y === SHEET_H / 2);
    // Only whoever's turn it is can throw.
    g.game.onInput(g.host().players[1].id, { type: 'throw', y: 0, angle: 0, power: 1, curl: 0 });
    assert.equal(g.host().phase, 'aim');
  });

  it('slides stones by the clock, however slow the timer is', () => {
    slowTimers();
    const g = play(2);
    g.game.onInput(g.host().players[0].id, { type: 'throw', y: 0, angle: 0, power: DRAW, curl: 0 });
    mock.timers.tick(1_000);
    g.game.syncHost();
    const rock = thrown(1, 0, 0, 0, DRAW, 0);
    for (let k = 0; k < 60; k++) slide([rock], 1 / 60);
    assert.ok(Math.abs(g.host().ice[0].x - rock.x) < 16, `${g.host().ice[0].x}, not ${rock.x}`);
  });
});
