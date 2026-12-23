import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RELEASE_MS, ROUND_MS, TICK_HZ, WALKER_LEVELS, WALKERS } from '../../shared/games/walkerRescue';
import { newRescue, place, tickRescue, type Rescue } from './walkerRescue';

const TICK_MS = 1000 / TICK_HZ;

/** Runs a level, calling `plan` each tick to place skills. Returns how many were saved. */
function run(r: Rescue, plan: (r: Rescue, ms: number) => void = () => {}) {
  for (let ms = 0; ms < ROUND_MS; ms += TICK_MS) {
    plan(r, ms);
    if (tickRescue(r, ms)) break;
  }
  return r.saved;
}

describe('Walker Rescue', () => {
  it('runs 5% slower than 15 ticks a second', () => {
    assert.equal(TICK_HZ, 14.25);
    assert.ok(RELEASE_MS > 1400);
  });

  it('left alone, no level saves anyone', () => {
    for (let level = 0; level < WALKER_LEVELS.length; level++) assert.equal(run(newRescue(level)), 0, WALKER_LEVELS[level].name);
  });

  it('Dig Down: a dig on the floor opens the way for everyone', () => {
    const r = newRescue(0);
    // Tapped a little above the floor: it goes on the ground.
    assert.ok(place(r, 'dig', 32, 14));
    assert.deepEqual(r.marks, [{ skill: 'dig', x: 32, y: 17 }]);
    assert.ok(run(r) >= WALKERS - 1, `${r.saved} saved`);
    assert.equal(r.marks.length, 0, 'the first walker there took it');
  });

  it('Mind the Gap: steps at the edge bridge the gap', () => {
    const r = newRescue(1);
    assert.ok(place(r, 'build', 32, 29));
    assert.ok(run(r) >= WALKERS - 2, `${r.saved} saved`);
  });

  it('Over the Wall: steps over it', () => {
    const r = newRescue(2);
    assert.ok(place(r, 'build', 27, 31));
    assert.ok(run(r) >= WALKERS - 2, `${r.saved} saved`);
  });

  it('a block turns walkers round without using one up', () => {
    const r = newRescue(1);
    assert.ok(place(r, 'block', 30, 29));
    for (let ms = 0; ms < 8000; ms += TICK_MS) tickRescue(r, ms);
    assert.ok(r.walkers.every((w) => w.x < 30), 'nobody got past');
    assert.equal(r.marks.length, 1, 'still there');
    assert.ok(r.walkers.some((w) => w.dir === -1), 'turned round');
  });

  it('a float catches walkers as they go past', () => {
    const r = newRescue(2);
    assert.ok(place(r, 'float', 20, 30), 'goes where it was put');
    assert.equal(r.marks[0].y, 30);
    run(r);
    assert.ok(r.walkers.some((w) => w.floater));
  });

  it('skills run out, and tapping a placed one takes it back', () => {
    const r = newRescue(0);
    assert.ok(place(r, 'block', 20, 17));
    assert.equal(place(r, 'block', 50, 17), false, 'none left');
    assert.ok(place(r, null, 21, 16), 'taken back');
    assert.equal(r.skills.block, 1);
    assert.equal(r.marks.length, 0);
    assert.equal(place(r, 'dig', 20, 0), false, 'no ground near the top');
  });
});
