import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CALL_MS_MIN, HOP, LAYOUT, PLAYER_R, SINK_DEPTH, TICK_HZ, TILE_COLORS, WAIT_MS, callMs, riseMs, sinkMs, tileAt } from '../../shared/games/hexHeat';
import { colorFloor, heatOn, newFloor, nextCall, type Floor } from './hexHeat';

const DT = 1 / TICK_HZ;
/** Runs the floor from `from` until `until` says stop. Returns when that was, and who went out. */
function run(f: Floor, from: number, until: (ms: number) => boolean, each: () => void = () => {}) {
  const out: string[] = [];
  let ms = from;
  for (; ms < from + 60_000 && !until(ms); ms += 1000 * DT) {
    each();
    out.push(...heatOn(f, DT, ms));
  }
  return { ms, out };
}
const stand = (f: Floor, i: number, tile: number) => Object.assign(f.rollers[i], { x: LAYOUT.tiles[tile].x, y: LAYOUT.tiles[tile].y, vx: 0, vy: 0 });

describe('Hot Hexes', () => {
  it('has one hex of each colour', () => {
    assert.equal(LAYOUT.tiles.length, TILE_COLORS.length);
    for (const tile of LAYOUT.tiles) assert.equal(tile.points.length, 6);
    for (let seed = 0; seed < 50; seed++) assert.deepEqual([...colorFloor(seed)].sort((a, b) => a - b), TILE_COLORS.map((_, i) => i));
  });

  it('the colour called is random but never the same twice running', () => {
    for (let seed = 0; seed < 20; seed++) {
      const seen = new Set<number>();
      let last = -1;
      for (let n = 0; n < 40; n++) {
        const called = nextCall(seed, n, last);
        assert.notEqual(called, last);
        seen.add(called);
        last = called;
      }
      assert.ok(seen.size >= 5, 'it should get around the colours');
    }
  });

  it('every call is quicker than the last, to a point', () => {
    assert.ok(sinkMs(0) > 4_000 && sinkMs(20) < 700);
    for (let n = 1; n < 11; n++) assert.ok(sinkMs(n) < sinkMs(n - 1));
    assert.ok(riseMs(5) < riseMs(0));
    assert.equal(callMs(100), CALL_MS_MIN);
  });

  it('goes round: wait, flag, sink, down, back up, and a new colour', () => {
    const f = newFloor(3, ['a']);
    stand(f, 0, f.colors.indexOf(f.called));
    const first = f.called;
    const stages = [f.stage as string];
    run(f, 0, () => f.calls === 1, () => stages.at(-1) !== f.stage && stages.push(f.stage));
    assert.deepEqual(stages, ['wait', 'call', 'sink', 'down', 'rise']);
    assert.equal(f.stage, 'wait');
    assert.notEqual(f.called, first);
    assert.equal(f.depth, 0);
  });

  it('those on the colour called stay up; the rest go down with theirs, and are out at the bottom', () => {
    const f = newFloor(9, ['on', 'off']);
    stand(f, 0, f.colors.indexOf(f.called));
    stand(f, 1, f.colors.findIndex((c) => c !== f.called));
    const sinking = run(f, 0, () => f.stage === 'down');
    assert.equal(f.rollers[0].z, 0);
    assert.ok(f.rollers[1].z < -SINK_DEPTH * 0.8, `rides it down to ${f.rollers[1].z}`);
    assert.deepEqual([...sinking.out, ...run(f, sinking.ms, () => f.stage === 'rise').out], ['off']);
  });

  it('you can hop up while yours is only a little lower; after that it is a wall', () => {
    const climb = (depth: number) => {
      const f = newFloor(9, ['a']);
      const right = f.colors.indexOf(f.called);
      const beside = LAYOUT.tiles.findIndex((t, i) => i !== right && Math.hypot(t.x - LAYOUT.tiles[right].x, t.y - LAYOUT.tiles[right].y) < 300);
      stand(f, 0, beside);
      const at = run(f, 0, () => f.depth >= depth);
      const r = f.rollers[0];
      run(f, at.ms, (ms) => ms > at.ms + 700, () => {
        const [dx, dy] = [LAYOUT.tiles[right].x - r.x, LAYOUT.tiles[right].y - r.y];
        const d = Math.max(60, Math.hypot(dx, dy));
        r.tilt = { x: dx / d, y: dy / d };
      });
      return tileAt(LAYOUT, r.x, r.y) === right;
    };
    assert.equal(climb(2), true);
    assert.equal(climb(HOP + 20), false);
  });

  it('rolling into someone shoves them', () => {
    const f = newFloor(1, ['a', 'b']);
    const [a, b] = f.rollers;
    const mid = LAYOUT.tiles.find((t) => t.x === 500 && t.y === 500)!;
    Object.assign(a, { x: mid.x - PLAYER_R * 2, y: mid.y, vx: 400, vy: 0 });
    Object.assign(b, { x: mid.x + 4, y: mid.y, vx: 0, vy: 0 });
    for (let i = 0; i < 3; i++) heatOn(f, DT, WAIT_MS / 2);
    assert.ok(b.vx > 200 && a.vx < 150, `${a.vx} into ${b.vx}`);
  });

  it('rolling off the floor altogether drops you', () => {
    const f = newFloor(1, ['a']);
    f.rollers[0].tilt = { x: 1, y: 0 };
    let out: string[] = [];
    for (let i = 0; i < TICK_HZ * 3 && !out.length; i++) out = heatOn(f, DT, 0);
    assert.deepEqual(out, ['a']);
  });
});
