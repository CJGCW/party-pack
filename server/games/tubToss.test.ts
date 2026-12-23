import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { BALL_R, OPENING, PATTERN_MS, POINTS, RELOAD_MS, RIM, ROUND_MS, SLING_Y, TUB_H, WORLD_W, goldTubs, ownTubs, patternsFor, tubAt, tubsFor, type TossHostView } from '../../shared/games/tubToss';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { fire, newToss, step, tubToss, type Toss } from './tubToss';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
/** Drops a player's ball from just over a tub, `off` from its middle. */
function drop(t: Toss, who: number, tub: number, off = 0, ms = 1_000) {
  const before = t.slings[who].score;
  step(t, 1 / 30, ms);
  t.balls = [{ id: t.nextId++, who, x: t.tubs[tub].x + off, y: t.tubs[tub].y - 20, vx: 0, vy: 300 }];
  for (let k = 0; k < 8 && t.balls.length && t.balls[0].vy > 0; k++) step(t, 1 / 30, ms);
  return t.slings[who].score - before;
}

/** Timers on Windows run slow: 60 a second is more like 46. (Undone when the mock timers are.) */
function slowTimers() {
  const timer = globalThis.setInterval;
  globalThis.setInterval = ((fn: () => void, ms: number) => timer(fn, ms * 1.3)) as typeof setInterval;
}

describe('Tub Toss', () => {
  it('gives everyone their own tubs, and shares the gold ones', () => {
    for (let n = 1; n <= 8; n++) {
      const tubs = tubsFor(n);
      for (let i = 0; i < n; i++) assert.equal(tubs.filter((t) => t.owner === i).length, ownTubs(n));
      assert.equal(tubs.filter((t) => t.owner === null).length, goldTubs(n));
    }
  });

  it('keeps tubs in the yard and on the move, without jumps', () => {
    for (const seed of [3, 77, 991, 4242]) {
      const patterns = patternsFor(seed);
      assert.equal(new Set(patterns).size, 4);
      for (let n = 1; n <= 8; n++) {
        for (const tub of tubsFor(n)) {
          let last = tubAt(seed, tub, n, 0);
          for (let k = 0; k < 4; k++) {
            let went = 0;
            for (let ms = k * PATTERN_MS; ms < (k + 1) * PATTERN_MS; ms += 50) {
              const p = tubAt(seed, tub, n, ms);
              assert.ok(p.x > RIM && p.x < WORLD_W - RIM && p.y > 60 && p.y < 720);
              const by = Math.hypot(p.x - last.x, p.y - last.y);
              assert.ok(by < 80, 'no jumps between patterns');
              went += by;
              last = p;
            }
            assert.ok(went > 1_800, `${n} players, pattern ${patterns[k]}: only ${Math.round(went)}`);
          }
        }
      }
    }
    assert.ok(PATTERN_MS * 4 === ROUND_MS);
  });

  it('never lets one of your tubs sit on another', () => {
    for (const seed of [3, 77, 991, 4242]) {
      for (let n = 1; n <= 8; n++) {
        const own = tubsFor(n).filter((t) => t.owner !== null);
        for (let ms = 0; ms < ROUND_MS; ms += 100) {
          if (ms > PATTERN_MS && ms % PATTERN_MS < 2_500) continue;
          const at = own.map((t) => tubAt(seed, t, n, ms));
          at.forEach((a, i) => at.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) > RIM * 1.7 || Math.abs(a.y - b.y) > TUB_H * 1.2, `${n} at ${ms}, patterns ${patternsFor(seed)}`)));
        }
      }
    }
  });

  it('scores your own tub 1 and a gold one 3, with a bonus for the ball that tips it', () => {
    const t = newToss(5, ids(2));
    const mine = t.tubs.findIndex((b) => b.owner === 0);
    const gold = t.tubs.findIndex((b) => b.owner === null);
    assert.deepEqual([1, 2, 3, 4, 5].map(() => drop(t, 0, mine)), [1, 1, 1, 1 + POINTS.own.tip, 1]);
    assert.deepEqual([drop(t, 0, gold), drop(t, 0, gold), drop(t, 0, gold)], [3, 3, 3]);
    assert.equal(drop(t, 1, gold), 3 + POINTS.gold.tip, 'the fourth is a rival’s, and so’s the bonus');
    assert.deepEqual([t.tubs[mine].tips, t.tubs[gold].tips], [1, 1]);
  });

  it('bounces balls off the rim, and off the tubs of others', () => {
    const t = newToss(5, ids(2));
    const mine = t.tubs.findIndex((b) => b.owner === 0);
    assert.equal(drop(t, 0, mine, OPENING + 8), 0);
    assert.ok(t.balls[0].vy < 0 && t.balls[0].vx > 0);
    assert.equal(drop(t, 1, mine), 0);
    assert.ok(t.balls[0].vy < 0);
    assert.equal(t.tubs[mine].inside.length, 0);
  });

  it('knocks balls off each other', () => {
    const t = newToss(5, ids(2));
    t.balls = [
      { id: 1, who: 0, x: 780, y: 700, vx: 400, vy: 0 },
      { id: 2, who: 1, x: 820, y: 700, vx: -400, vy: 0 },
    ];
    step(t, 1 / 30, 1_000);
    const [a, b] = t.balls;
    assert.ok(a.vx < -300 && b.vx > 300);
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= BALL_R * 2 - 0.5);
    assert.equal(t.events[0].kind, 'clack');
  });

  it('takes a moment to reload, and can reach the gold tubs', () => {
    const t = newToss(5, ids(8));
    assert.ok(fire(t, 0, 0.7, 1, 1_000));
    assert.ok(!fire(t, 0, 0.7, 1, 1_000 + RELOAD_MS - 10));
    assert.ok(!fire(t, 1, 0, 0.05, 1_000), 'hardly a pull at all');
    let [top, far] = [SLING_Y, 0];
    for (let ms = 1_000; ms < 4_000 && t.balls.length; ms += 33) {
      step(t, 1 / 30, ms);
      if (t.balls[0]) [top, far] = [Math.min(top, t.balls[0].y), Math.max(far, t.balls[0].x)];
    }
    assert.ok(top < 330 && far > WORLD_W * 0.6, `${top} ${far}`);
  });

  it('plays a round: most points wins', () => {
    const room: PlayerInfo[] = ids(3).map((id, i) => ({ id, name: id, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
    let host = {} as TossHostView;
    const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as TossHostView), sendPlayer: () => {}, addScore: (id, p) => (room.find((o) => o.id === id)!.score += p), finish: () => {}, showingQuestion: () => {} };
    const game = tubToss.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    mock.timers.tick(READY_MS);
    for (let ms = 0; ms < ROUND_MS; ms += 100) {
      if (ms % 600 === 0) game.onInput('p0', { type: 'fire', angle: ((ms / 600) % 7) * 0.05 - 0.15, power: 0.72 });
      mock.timers.tick(100);
    }
    mock.timers.tick(100);
    assert.equal(host.phase, 'result');
    assert.ok(host.players[0].score > 5, `${host.players[0].score}`);
    assert.deepEqual([host.players[0].points, host.players[1].points, room[0].score], [1000, 0, 1000]);
  });

  it('flies balls by the clock, however slow the timer is', () => {
    const at = (late: number) => {
      const t = newToss(5, ids(8));
      fire(t, 0, 0.3, 1, 0);
      for (let ms = 0; ms < 600; ms += late) step(t, late / 1000, ms + late);
      return t.balls[0];
    };
    const [good, bad] = [at(20), at(60)];
    assert.ok(Math.hypot(good.x - bad.x, good.y - bad.y) < 8, `${Math.hypot(good.x - bad.x, good.y - bad.y)}`);

    // And in a real round.
    slowTimers();
    const room: PlayerInfo[] = ids(1).map((id) => ({ id, name: id, color: '#fff', score: 0, connected: true, isVip: true }));
    let host = {} as TossHostView;
    const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as TossHostView), sendPlayer: () => {}, addScore: () => {}, finish: () => {}, showingQuestion: () => {} };
    const game = tubToss.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    mock.timers.tick(READY_MS + 100);
    game.onInput('p0', { type: 'fire', angle: 0, power: 1 });
    mock.timers.tick(500);
    game.syncHost();
    // Half a second up: 1750 / 2 - 1500 / 8 = 687, give or take a tick of about 40.
    const up = SLING_Y - host.world.balls[0].y;
    assert.ok(Math.abs(up - 687) < 50, `up ${up}`);
  });
});
