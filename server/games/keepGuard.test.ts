import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BALL_R, BALL_TIMES, BRICK_RINGS, BRICKS_PER_RING, SHIELD_R, SHIELD_SWING, TICK_HZ, WALL, WORLD_H, WORLD_W, keepCenter, keepFacing } from '../../shared/games/keepGuard';
import { aim, bricksLeft, newArena, play, speedAt, type Arena } from './keepGuard';
import { CATCH_HOLD_MS } from '../../shared/games/keepGuard';

const DT = 1 / TICK_HZ;

/** Sends a ball straight at keep `i` from the middle (and stops any more coming in). */
function shootAt(a: Arena, i: number) {
  const k = a.keeps[i];
  const [cx, cy] = [WORLD_W / 2, WORLD_H / 2];
  const d = Math.hypot(k.x - cx, k.y - cy);
  a.balls = [{ id: 1, x: cx, y: cy, vx: (k.x - cx) / d, vy: (k.y - cy) / d }];
  a.launched = BALL_TIMES.length;
}

function run(a: Arena, ticks: number, ms = 1000) {
  const out: string[] = [];
  for (let i = 0; i < ticks; i++) out.push(...play(a, DT, ms));
  return out;
}

describe('Keep Guard', () => {
  it('holding CATCH catches a ball on the shield; letting go fires it the way the shield points, hot', () => {
    const a = newArena(1, ['a', 'b']);
    shootAt(a, 0);
    a.keeps[0].catching = true;
    run(a, 60);
    const k = a.keeps[0];
    const b = a.balls[0];
    assert.equal(k.held, b, 'caught');
    const at = { x: b.x, y: b.y };
    run(a, 10);
    assert.deepEqual({ x: b.x, y: b.y }, at, 'it stays put');
    k.catching = false;
    run(a, 1);
    assert.equal(k.held, null);
    assert.ok(b.hot);
    assert.ok(b.vx > 0, 'off toward the far side');
  });

  it('a caught ball can only be held so long', () => {
    const a = newArena(1, ['a', 'b']);
    shootAt(a, 0);
    a.keeps[0].catching = true;
    run(a, 60, 1000);
    run(a, 2, 1000 + CATCH_HOLD_MS + 1);
    assert.equal(a.keeps[0].held, null);
    assert.equal(a.keeps[0].catching, false, 'and you have to press again');
  });

  it('a hot ball takes the bricks behind the first; a fallen keep sends in another ball', () => {
    const a = newArena(1, ['a', 'b']);
    aim(a.keeps[0], 1);
    aim(a.keeps[1], 1);
    shootAt(a, 0);
    a.balls[0].hot = true;
    run(a, 40);
    assert.equal(bricksLeft(a.keeps[0]), BRICK_RINGS.length * BRICKS_PER_RING - BRICK_RINGS.length);
    a.keeps[0].bricks = a.keeps[0].bricks.map((ring) => ring.map(() => false));
    shootAt(a, 0);
    run(a, 60);
    assert.equal(a.keeps[0].alive, false);
    assert.equal(a.balls.length, 2);
  });

  it('keeps sit against the walls, clear of the corners and each other; two face each other', () => {
    assert.deepEqual([keepCenter(0, 2), keepCenter(1, 2)], [{ x: WALL, y: WORLD_H / 2 }, { x: WORLD_W - WALL, y: WORLD_H / 2 }]);
    const reach = SHIELD_R + BALL_R * 2;
    for (let n = 1; n <= 8; n++) {
      const keeps = Array.from({ length: n }, (_, i) => ({ ...keepCenter(i, n), a: keepFacing(i, n) }));
      keeps.forEach((k, i) => {
        // The way it faces is into the arena, and its half circle fits.
        for (const swing of [-SHIELD_SWING, 0, SHIELD_SWING]) {
          const [x, y] = [k.x + Math.cos(k.a + swing) * reach, k.y + Math.sin(k.a + swing) * reach];
          assert.ok(x > 0 && x < WORLD_W && y > 0 && y < WORLD_H, `${n} players, keep ${i}`);
        }
        for (const o of keeps.slice(i + 1)) assert.ok(Math.hypot(k.x - o.x, k.y - o.y) > reach * 2, `${n} players, room between keeps`);
      });
    }
  });

  it('a shield in the way bats the ball back', () => {
    const a = newArena(1, ['a', 'b']);
    shootAt(a, 0);
    const out = run(a, 60);
    assert.deepEqual(out, []);
    assert.equal(bricksLeft(a.keeps[0]), BRICK_RINGS.length * BRICKS_PER_RING);
    assert.ok(a.balls[0].x > a.keeps[0].x + SHIELD_R, 'kept out');
  });

  it('with the shield swung away, the ball breaks bricks, and in the end gets through to the keep', () => {
    const a = newArena(1, ['a', 'b']);
    aim(a.keeps[0], 1);
    aim(a.keeps[1], 1);
    shootAt(a, 0);
    run(a, 60);
    assert.ok(bricksLeft(a.keeps[0]) < BRICK_RINGS.length * BRICKS_PER_RING, 'broke a brick');
    // Clear its wall: straight at the keep now.
    a.keeps[0].bricks = a.keeps[0].bricks.map((ring) => ring.map(() => false));
    shootAt(a, 0);
    const out = run(a, 60);
    assert.deepEqual(out, ['a']);
    assert.equal(a.keeps[0].alive, false);
  });

  it('balls come in over time and speed up', () => {
    const a = newArena(3, ['a', 'b', 'c']);
    play(a, DT, 0);
    assert.equal(a.balls.length, 1);
    play(a, DT, BALL_TIMES[1]);
    assert.equal(a.balls.length, 2);
    assert.ok(speedAt(60_000) > speedAt(0));
    // Nothing gets out of the arena.
    for (let t = 0; t < 30 * TICK_HZ; t++) play(a, DT, BALL_TIMES[1] + t * 33);
    for (const b of a.balls) assert.ok(b.x > 0 && b.x < WORLD_W && b.y > 0 && b.y < WORLD_H);
  });
});
