import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BALL_R, CENTER, CRUMBLE_AT_MS, ICE_R, MAX_SPEED, MIN_RADIUS, RADIUS, ROCKS, ROCK_H, ROUND_MS, SURFACES, TICK_HZ, radiusAt, rockAt } from '../../shared/games/bumpRing';
import { newRing, roll, type Ball } from './bumpRing';

const DT = 1 / TICK_HZ;
const put = (b: Ball, x: number, y: number, vx = 0, vy = 0) => Object.assign(b, { x: CENTER + x, y: CENTER + y, vx, vy });

describe('Bump Ring', () => {
  it('starts everyone apart on the platform, whatever it is; the edge crumbles in late on', () => {
    for (const surface of SURFACES) {
      const w = newRing(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], surface);
      for (const b of w.balls) {
        assert.ok(Math.hypot(b.x - CENTER, b.y - CENTER) < RADIUS - BALL_R);
        assert.equal(rockAt(b.x, b.y, RADIUS), null, 'nobody starts on a rock');
        for (const o of w.balls) if (o !== b) assert.ok(Math.hypot(b.x - o.x, b.y - o.y) > BALL_R * 2);
      }
    }
    assert.equal(radiusAt(CRUMBLE_AT_MS), RADIUS);
    assert.equal(radiusAt(ROUND_MS), MIN_RADIUS);
  });

  it('tilting rolls you; rolling off the edge puts you out', () => {
    const w = newRing(['a']);
    put(w.balls[0], 0, 0);
    w.balls[0].tilt = { x: 1, y: 0 };
    let fell: string[] = [];
    for (let i = 0; i < TICK_HZ * 5 && !fell.length; i++) fell = roll(w, DT, 0);
    assert.deepEqual(fell, ['a']);
  });

  it('the faster you hit someone the farther they fly, and you bounce back a bit', () => {
    const hit = (speed: number) => {
      const w = newRing(['a', 'b']);
      const [a, b] = w.balls;
      put(a, -100, 0, speed);
      put(b, -100 + BALL_R * 2 + 2, 0);
      for (let i = 0; i < 6 && !w.bumps; i++) roll(w, DT, 0);
      assert.equal(w.bumps, 1);
      return { a: a.vx, b: b.vx };
    };
    const [slow, fast] = [hit(200), hit(450)];
    assert.ok(slow.a < 0 && fast.a < slow.a, 'the one who hit bounces back');
    assert.ok(slow.b > 180 && fast.b > slow.b * 2, `${slow.b} then ${fast.b}`);
  });

  it('head on, both fly back faster than they came, but never past the limit', () => {
    const w = newRing(['a', 'b']);
    const [a, b] = w.balls;
    put(a, -50, 0, 300);
    put(b, 50, 0, -300);
    for (let i = 0; i < 4 && !w.bumps; i++) roll(w, DT, 0);
    assert.ok(a.vx < -330 && b.vx > 330, `${a.vx}, ${b.vx}`);
    put(a, -50, 0, 550);
    put(b, 50, 0, -550);
    for (let i = 0; i < 4; i++) roll(w, DT, 0);
    assert.ok(Math.hypot(a.vx, a.vy) <= MAX_SPEED + 1e-6);
  });

  it('the icy middle hardly slows you', () => {
    const after = (surface: 'plain' | 'ice') => {
      const w = newRing(['a'], surface);
      put(w.balls[0], -ICE_R + 20, 0, 200);
      for (let i = 0; i < TICK_HZ; i++) roll(w, DT, 0);
      return w.balls[0].vx;
    };
    assert.ok(after('ice') > 185);
    assert.ok(after('plain') < 80);
  });

  it('a rocky bump rolls you back down, and goes when the platform under it does', () => {
    const w = newRing(['a'], 'rocks');
    const rock = ROCKS[1];
    put(w.balls[0], rock.x - CENTER + 40, rock.y - CENTER);
    for (let i = 0; i < TICK_HZ / 2; i++) roll(w, DT, 0);
    assert.ok(w.balls[0].vx > 50, `rolling off at ${w.balls[0].vx}`);
    assert.ok(Math.abs(rockAt(rock.x, rock.y, RADIUS)!.height - ROCK_H) < 1e-9);
    assert.equal(rockAt(rock.x, rock.y, 200), null);
  });
});
