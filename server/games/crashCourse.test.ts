import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { DOTS, GAP, GAS_SPEED, LANES, LIVES, REFILL_MS, ROUND_MS, SPEED, WORLD_H, WORLD_W, WRECK_MS, quarterOf, trackAt, type CrashHostView, type CrashPlayerView } from '../../shared/games/crashCourse';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { crashCourse, dealDots, newTrack, over, press, step, whereIs, type Track } from './crashCourse';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

function run(t: Track, ms: number, each?: (at: number) => void) {
  while (t.movedTo < ms) {
    const at = Math.min(ms, t.movedTo + 1000 / 30);
    each?.(at);
    step(t, (at - t.movedTo) / 1000, at);
    t.movedTo = at;
  }
}
const both = (seed = 1) => newTrack(seed, ['a', 'b']);
/** Two who can't hit each other, or one on their own. */
function quiet(ids = ['a', 'b']) {
  const t = newTrack(1, ids);
  for (const r of t.racers) r.safeUntil = Infinity;
  return t;
}
/** What the dots that have gone were worth. */
const worth = (t: Track) => t.dots.reduce((n, there, i) => n + (there ? 0 : t.kinds[i] === 's' ? 2 : 1), 0);

function start(modeId = 'standard') {
  const players: PlayerInfo[] = ['a', 'b'].map((id) => ({ id, name: id, color: '#ffffff', score: 0, connected: true, isVip: id === 'a' }));
  const seen: { host?: CrashHostView; phone: Record<string, CrashPlayerView> } = { phone: {} };
  const ctx = {
    players: () => players,
    sendHost: (v: unknown) => (seen.host = v as CrashHostView),
    sendPlayer: (id: string, v: unknown) => (seen.phone[id] = v as CrashPlayerView),
    addScore: () => {},
    finish: () => {},
    showingQuestion: () => {},
  } as unknown as GameContext;
  const game = crashCourse.create(ctx, modeId, {} as never);
  running.push(game);
  game.start();
  return { game, seen };
}

describe('Crash Course', () => {
  it('has a track with no jumps in it, all on the screen', () => {
    for (let lane = 0; lane < LANES; lane++) {
      let last = trackAt(lane, 3, quarterOf(lane));
      for (let k = 0; k < 4; k++) {
        for (let u = 0; u <= quarterOf(lane); u += 5) {
          const p = trackAt(lane, k, u);
          assert.ok(Math.hypot(p.x - last.x, p.y - last.y) < 11, `lane ${lane}, ${k}, ${u}`);
          assert.ok(p.x > 40 && p.x < WORLD_W - 40 && p.y > 40 && p.y < WORLD_H - 40);
          last = p;
        }
      }
    }
  });

  it('lays the dots out the same for both, clear of the gaps', () => {
    const has = (x: number, y: number) => DOTS.some((d) => Math.hypot(d.x - x, d.y - y) < 3);
    for (const d of DOTS) {
      assert.ok(has(WORLD_W - d.x, d.y) && has(d.x, WORLD_H - d.y));
      assert.ok(Math.abs(d.x - WORLD_W / 2) > GAP && Math.abs(d.y - WORLD_H / 2) > GAP * 0.6);
    }
  });

  it('shares the innermost ring, and splits the rest evenly, each half the other’s swapped', () => {
    for (let seed = 1; seed < 30; seed++) {
      const kinds = newTrack(seed, ['a', 'b']).kinds;
      const count = (k: string) => kinds.filter((x) => x === k).length;
      assert.equal(count('0'), count('1'));
      DOTS.forEach((d, i) => {
        assert.equal(kinds[i] === 's', d.lane === LANES - 1);
        const across = DOTS.findIndex((o) => Math.hypot(o.x - d.x, o.y - (WORLD_H - d.y)) < 3);
        assert.equal(kinds[across], { 0: '1', 1: '0', s: 's' }[kinds[i]]);
      });
      // Both have something to go for in every stretch.
      for (let k = 0; k < 4; k++) assert.equal(new Set(kinds.filter((_, i) => DOTS[i].k === k)).size, 3);
    }
    assert.notDeepEqual(newTrack(1, ['a', 'b']).kinds, newTrack(2, ['a', 'b']).kinds);
    assert.equal(dealDots(() => 0.5).length, DOTS.length);
  });

  it('sends them round opposite ways, from opposite sides', () => {
    const t = both();
    const [a, b] = t.racers.map(whereIs);
    assert.ok(a.y > WORLD_H / 2 && Math.abs(a.y - (WORLD_H - b.y)) < 1 && Math.abs(a.x - b.x) < 1);
    run(t, 300);
    const [a2, b2] = t.racers.map(whereIs);
    // Clockwise is leftward along the bottom; anticlockwise is leftward along the top.
    assert.ok(a2.x < a.x && b2.x < b.x);
  });

  it('gives you your own dots and the shared ones, and leaves the other player’s', () => {
    const t = quiet(['a']);
    run(t, 20_000);
    assert.equal(t.racers[0].score, worth(t));
    assert.ok(t.racers[0].score > 0);
    t.kinds.forEach((k, i) => assert.ok(k !== '1' || t.dots[i]));
  });

  it('goes faster on the gas', () => {
    for (const [on, speed] of [[false, SPEED], [true, GAS_SPEED]] as const) {
      const t = quiet(['a']);
      press(t.racers[0], { type: 'gas', on });
      const from = t.racers[0].u;
      run(t, 100);
      assert.ok(Math.abs(t.racers[0].u - from - speed / 10) < 2);
    }
  });

  it('only changes lanes in the gaps, up to two at a time, or one on the gas', () => {
    for (const [gas, most] of [[false, 2], [true, 1]] as const) {
      const t = quiet(['a']);
      const c = t.racers[0];
      run(t, 900);
      press(c, { type: 'gas', on: gas });
      press(c, { type: 'lane', by: 1 });
      press(c, { type: 'lane', by: 1 });
      const k = c.k;
      let reached = 0;
      run(t, 20_000, () => {
        const past = c.u > quarterOf(c.lane) / 2 ? c.u - quarterOf(c.lane) : c.u;
        if (c.to !== null) assert.ok(Math.abs(past) <= GAP + 12, `changing ${past} from a gap`);
        if (c.k === (k + 1) % 4 && c.u > GAP * 1.5 && !reached) reached = c.lane;
      });
      assert.equal(reached, most);
      assert.equal(c.lane, 2);
    }
  });

  it('has time to change lanes right from the start', () => {
    const t = quiet();
    for (const r of t.racers) press(r, { type: 'lane', by: 1 });
    run(t, 500);
    assert.deepEqual(t.racers.map((r) => r.lane), [1, 1]);
  });

  it('never leaves the track, and pressing the other way takes a change back', () => {
    const c = both().racers[0];
    press(c, { type: 'lane', by: -1 });
    assert.equal(c.next, 0);
    for (let i = 0; i < 9; i++) press(c, { type: 'lane', by: 1 });
    assert.equal(c.next, LANES - 1);
    press(c, { type: 'lane', by: -1 });
    assert.equal(c.next, LANES - 2);
    for (const bad of [{ type: 'lane', by: 5 }, { type: 'lane' }, { type: 'x' }]) assert.equal(press(c, bad as never), false);
  });

  it('blows both up when they meet in one lane, and starts them again with what they had', () => {
    const t = both();
    let at = 0;
    while (!t.crashes) run(t, (at += 33));
    const scores = t.racers.map((r) => r.score);
    assert.ok(t.racers.every((r) => r.backAt !== null));
    run(t, at + WRECK_MS - 100);
    assert.deepEqual(t.racers.map((r) => r.score), scores);
    assert.equal(press(t.racers[0], { type: 'lane', by: 1 }), false);
    run(t, at + WRECK_MS + 100);
    assert.ok(t.racers.every((r) => r.backAt === null && r.lane === 0));
  });

  it('lets them pass in different lanes', () => {
    const t = both();
    press(t.racers[1], { type: 'lane', by: 1 });
    run(t, 3_500);
    assert.equal(t.crashes, 0);
  });

  it('ends with the third crash, or when their own dots are all gone', () => {
    const t = both();
    run(t, ROUND_MS);
    assert.equal(t.crashes, LIVES, 'neither of them ever turned');
    assert.ok(over(t));
    const u = both();
    u.dots = u.kinds.map((k) => k === 's');
    assert.ok(over(u));
    u.dots[u.kinds.indexOf('1')] = true;
    assert.ok(!over(u));
  });

  it('brings the stars back a while after the last one goes', () => {
    const t = quiet(['a']);
    t.kinds.forEach((k, i) => k === 's' && (t.dots[i] = false));
    const stars = () => t.dots.filter((there, i) => there && t.kinds[i] === 's').length;
    run(t, REFILL_MS - 100);
    assert.equal(stars(), 0);
    run(t, REFILL_MS + 100);
    assert.equal(stars(), t.kinds.filter((k) => k === 's').length);
    assert.equal(t.refills, 1);
  });

  it('goes to the higher score', () => {
    const { game, seen } = start('quick');
    game.onInput('a', { type: 'lane', by: 1 });
    mock.timers.tick(READY_MS + 50);
    while (seen.host!.phase === 'play') mock.timers.tick(33);
    assert.equal(seen.host!.phase, 'result');
    const [a, b] = ['a', 'b'].map((id) => seen.host!.players.find((p) => p.playerId === id)!);
    assert.equal(a.score, seen.host!.world.cars[0].score);
    assert.equal(a.place! < b.place!, a.score > b.score);
    assert.equal(seen.phone.b.state!.them.score, a.score);
    assert.deepEqual([seen.phone.a.state!.side, seen.phone.b.state!.side], [0, 1]);
  });

  it('keeps count of every dot, however they drive', () => {
    const random = (() => {
      let s = 3;
      return () => (s = (s * 16807) % 2147483647) / 2147483647;
    })();
    for (let n = 0; n < 20; n++) {
      const t = both(n + 1);
      run(t, ROUND_MS, () => {
        for (const c of t.racers) if (random() < 0.1) press(c, random() < 0.3 ? { type: 'gas', on: random() < 0.5 } : { type: 'lane', by: random() < 0.5 ? 1 : -1 });
        for (const c of t.racers) assert.ok(c.lane >= 0 && c.lane <= LANES - 1);
      });
      const refilled = t.refills * 2 * t.kinds.filter((k) => k === 's').length;
      assert.equal(t.racers[0].score + t.racers[1].score, worth(t) + refilled);
    }
  });
});
