import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BODY_HALF, BODY_UP, LAVA_Y, LEDGES, LEDGE_H, LIVES, RESPAWN_MS, RIDER_R, SAFE_MS, TICK_HZ, WORLD_W } from '../../shared/games/skyJoust';
import { flap, fly, newCave } from './skyJoust';

const DT = 1 / TICK_HZ;

/** Runs the cave on from `ms` for `n` ticks; returns the time reached and everyone who went out. */
function run(c: ReturnType<typeof newCave>, ms: number, n: number) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    ms += 1000 / TICK_HZ;
    out.push(...fly(c, DT, ms));
  }
  return { ms, out };
}

describe('Sky Joust', () => {
  it('riders stand on their ledges; flapping lifts them, and they land again', () => {
    const c = newCave(['a']);
    const j = c.riders[0];
    const y0 = j.y;
    let { ms } = run(c, 0, 30);
    assert.equal(j.y, y0, 'stays standing');
    flap(j);
    ({ ms } = run(c, ms, 5));
    assert.ok(j.y < y0 - 40, 'went up');
    run(c, ms, 60);
    assert.equal(j.y, y0, 'landed back');
    assert.equal(j.lives, LIVES);
  });

  it('the higher rider in a clash knocks the lower one down; level ones bounce apart', () => {
    const c = newCave(['high', 'low']);
    const [a, b] = c.riders;
    Object.assign(a, { x: 560, y: 600, vx: 0, vy: 0 });
    Object.assign(b, { x: 560, y: 600 + RIDER_R * 1.5, vx: 0, vy: 0 });
    run(c, 10_000, 1);
    assert.equal(a.knocks, 1);
    assert.equal(b.lives, LIVES - 1);
    assert.equal(a.lives, LIVES);

    const d = newCave(['l', 'r']);
    const [l, r] = d.riders;
    Object.assign(l, { x: 540, y: 600, vx: 0, vy: 0 });
    Object.assign(r, { x: 540 + RIDER_R * 1.5, y: 600, vx: 0, vy: 0 });
    run(d, 10_000, 1);
    assert.equal(l.lives + r.lives, LIVES * 2);
    assert.ok(l.vx < 0 && r.vx > 0, 'pushed apart');
  });

  it('lava costs a life; you come back on a ledge, safe for a moment; the last life puts you out', () => {
    const c = newCave(['a', 'b']);
    const [j, other] = c.riders;
    Object.assign(j, { x: 400, y: LAVA_Y - RIDER_R + 5, vy: 200 });
    let { ms, out } = run(c, 0, 1);
    assert.equal(j.lives, LIVES - 1);
    assert.deepEqual(out, []);
    ({ ms } = run(c, ms, Math.ceil((RESPAWN_MS / 1000) * TICK_HZ) + 1));
    assert.ok(LEDGES.some(([left, top, width]) => j.y === top - RIDER_R && j.x > left && j.x < left + width), 'back on a ledge');
    // Safe: a rival landing on them doesn't count.
    Object.assign(other, { x: j.x, y: j.y - RIDER_R * 1.5, vx: 0, vy: 0 });
    ({ ms } = run(c, ms, 1));
    assert.equal(j.lives, LIVES - 1);
    ms += SAFE_MS;
    for (let life = j.lives; life > 0; life--) {
      Object.assign(j, { x: 400, y: LAVA_Y - RIDER_R + 5, vy: 200, returning: false, downUntil: 0 });
      ({ ms, out } = run(c, ms, 1));
    }
    assert.equal(j.lives, 0);
    assert.deepEqual(out, ['a']);
  });

  it('only bodies that touch clash, once each time they meet, and level riders come clean apart', () => {
    const c = newCave(['a', 'b']);
    const [a, b] = c.riders;
    // Wing tips crossing: nothing.
    Object.assign(a, { x: 800, y: 560, vx: 0, vy: 0 });
    Object.assign(b, { x: 800 + BODY_HALF * 2 + 8, y: 560, vx: 0, vy: 0 });
    run(c, 10_000, 1);
    assert.equal(c.bounces, 0);
    // Flying straight at each other, level: one bounce, then away, nobody hurt.
    Object.assign(a, { x: 700, y: 560, vx: 400, vy: 0 });
    Object.assign(b, { x: 860, y: 560, vx: -400, vy: 0 });
    run(c, 10_000, 12);
    assert.equal(c.bounces, 1);
    assert.equal(a.lives + b.lives, LIVES * 2);
    assert.ok(b.x - a.x > BODY_HALF * 2);
  });

  it('ledges are solid from below and from the ends', () => {
    const [left, top, width] = LEDGES[2];
    const c = newCave(['a']);
    const j = c.riders[0];
    Object.assign(j, { x: left + width / 2, y: top + LEDGE_H + BODY_UP + 30, vx: 0, vy: -900 });
    run(c, 0, 3);
    assert.ok(j.y - BODY_UP >= top + LEDGE_H - 0.1, 'bumped its head');
    Object.assign(j, { x: left - BODY_HALF - 20, y: top + 10, vx: 450, vy: 0, steer: 1 });
    run(c, 0, 2);
    assert.ok(j.x <= left - BODY_HALF + 0.1, 'stopped at the end');
    // The two at the edges of the cave join up: no wall between them.
    Object.assign(j, { x: WORLD_W - 30, y: LEDGES[0][1] - RIDER_R, vx: 300, vy: 0, steer: 1 });
    run(c, 0, 8);
    assert.ok(j.x > 5 && j.x < 300 && j.y === LEDGES[0][1] - RIDER_R, `walked across the join to ${j.x}`);
  });

  it('coming back, you get a ledge to yourself', () => {
    const c = newCave(['a', 'b']);
    const [a, b] = c.riders;
    Object.assign(a, { x: 400, y: LAVA_Y - RIDER_R + 5, vy: 200 });
    let { ms } = run(c, 0, 1);
    // The other one waits on the very ledge it would have had.
    const [l, t, w] = LEDGES[[2, 3, 4, 5, 0, 1, 6, 7][a.spawn % 8]];
    Object.assign(b, { x: l + w / 2, y: t - RIDER_R, vx: 0, vy: 0 });
    ({ ms } = run(c, ms, Math.ceil((RESPAWN_MS / 1000) * TICK_HZ) + 1));
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 200);
  });

  it('the cave wraps round left to right', () => {
    const c = newCave(['a']);
    const j = c.riders[0];
    Object.assign(j, { x: WORLD_W - 5, y: 120, vx: 400, vy: -400, steer: 1 });
    run(c, 0, 1);
    assert.ok(j.x < 50, `wrapped to ${j.x}`);
  });
});
