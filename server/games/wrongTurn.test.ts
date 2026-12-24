import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { CAUGHT_MS, LAST_CALL_MS, ROUND_MS, SIZES, SPEED, WAYS, along, lengthOf, makeMaze, type Maze, type Point, type TurnHostView, type TurnPlayerView, type Way } from '../../shared/games/wrongTurn';
import { MONSTERS } from '../../shared/monsterArt';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { lastCall, newRace, pick, step, wrongTurn, type Race } from './wrongTurn';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

const SIZE = SIZES[1];
function run(race: Race, ms: number, each?: () => void) {
  while (race.movedTo < ms) {
    const at = Math.min(ms, race.movedTo + 1000 / 30);
    each?.();
    step(race, (at - race.movedTo) / 1000, at);
    race.movedTo = at;
  }
}
const wrongWay = (m: Maze, j: number) => m.junctions[j].ways.find((w) => w !== m.junctions[j].right)!;

/** Every path, to a junction, out or to a monster. */
const paths = (m: Maze): Point[][] => [...m.legs, ...m.junctions.flatMap((j) => Object.values(j.wrong).map((w) => w!.path))];

describe('Wrong Turn mazes', () => {
  it('are the same from the same seed, with the junctions asked for', () => {
    for (let seed = 1; seed < 200; seed++) {
      for (const size of SIZES) {
        const m = makeMaze(seed, size);
        assert.equal(m.junctions.length, size.junctions);
        assert.equal(m.junctions.filter((j) => j.ways.length === 3).length, size.triples);
        for (const j of m.junctions) {
          assert.ok(j.ways.length >= 2 && j.ways.includes(j.right));
          assert.deepEqual(Object.keys(j.wrong).sort(), j.ways.filter((w) => w !== j.right).sort());
        }
      }
    }
    assert.deepEqual(makeMaze(9, SIZE), makeMaze(9, SIZE));
  });

  it('have open floor all along every path, that never runs into another', () => {
    for (let seed = 1; seed < 200; seed++) {
      const m = makeMaze(seed, SIZES[2]);
      const dug = new Set<string>();
      for (const p of paths(m)) {
        for (let s = 0; s <= lengthOf(p); s += 0.5) {
          const at = along(p, s);
          const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
          assert.equal(m.cells[y * m.size + x], 0);
          dug.add(`${x},${y}`);
        }
      }
      // Nothing's open but the paths, so there's no other way round.
      assert.equal(m.cells.filter((c) => c === 0).length, dug.size);
      // No loops: as many cells as there'd be joining up a tree.
      let joins = 0;
      for (const c of dug) {
        const [x, y] = c.split(',').map(Number);
        joins += Number(dug.has(`${x + 1},${y}`)) + Number(dug.has(`${x},${y + 1}`));
      }
      assert.equal(joins, dug.size - 1);
      assert.equal(m.cells.filter((c) => c === 2).length, 1);
    }
  });

  it('look the same down every way out of a junction', () => {
    const m = makeMaze(3, SIZES[2]);
    m.junctions.forEach((j, i) => {
      const corner = (p: Point[]) => Math.abs(p[1].x - p[0].x) + Math.abs(p[1].y - p[0].y);
      for (const p of [m.legs[i + 1], ...Object.values(j.wrong).map((w) => w!.path)]) assert.equal(corner(p), 2);
    });
  });

  it('point left, ahead and right the way you’d see them', () => {
    for (let seed = 1; seed < 60; seed++) {
      const m = makeMaze(seed, SIZE);
      m.junctions.forEach((j, i) => {
        const came = along(m.legs[i], lengthOf(m.legs[i])).angle;
        const turn = { left: -Math.PI / 2, ahead: 0, right: Math.PI / 2 };
        const go = (way: Way) => (way === j.right ? m.legs[i + 1] : j.wrong[way]!.path);
        for (const way of j.ways) {
          const off = along(go(way), 1).angle - came - turn[way];
          assert.ok(Math.abs(Math.sin(off)) < 1e-6 && Math.cos(off) > 0.99);
        }
      });
    }
  });

  it('use every monster in the pool, and don’t repeat one till they’ve all been', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const ids = makeMaze(seed, SIZES[2]).junctions.flatMap((j) => Object.values(j.wrong).map((w) => w!.monster));
      assert.equal(new Set(ids).size, ids.length);
      ids.forEach((id) => seen.add(id));
    }
    assert.equal(seen.size, MONSTERS.length);
  });
});

describe('Wrong Turn', () => {
  it('waits at a junction till they pick, and lets them pick on the way', () => {
    const race = newRace(4, SIZE, ['a', 'b']);
    const [a, b] = race.runners;
    pick(race, b, { type: 'go', way: race.maze.junctions[0].right });
    run(race, 6_000);
    assert.deepEqual([a.junction, a.s], [0, lengthOf(race.maze.legs[0])]);
    assert.equal(b.junction, 1);
    pick(race, a, { type: 'go', way: race.maze.junctions[0].right });
    run(race, 6_100);
    assert.equal(a.junction, 1);
  });

  it('gets out as fast as they can run if they get everything right', () => {
    const race = newRace(4, SIZE, ['a']);
    const [a] = race.runners;
    const far = race.maze.legs.reduce((n, l) => n + lengthOf(l), 0);
    run(race, 60_000, () => a.junction < SIZE.junctions && pick(race, a, { type: 'go', way: race.maze.junctions[a.junction].right }));
    assert.ok(Math.abs(a.outMs! - (far / SPEED) * 1000) < 5);
    assert.equal(a.falls, 0);
  });

  it('sends them back to the start from a wrong turn, and the maze doesn’t change', () => {
    const race = newRace(4, SIZE, ['a']);
    const [a] = race.runners;
    pick(race, a, { type: 'go', way: race.maze.junctions[0].right });
    run(race, 2_000);
    assert.equal(a.junction, 1);
    const before = JSON.stringify(race.maze.junctions);
    pick(race, a, { type: 'go', way: wrongWay(race.maze, 1) });
    let at = 2_000;
    while (a.caughtUntil === null) run(race, (at += 33));
    assert.equal(a.falls, 1);
    assert.equal(a.best, 1);
    assert.equal(pick(race, a, { type: 'go', way: 'left' }), false);
    run(race, at + CAUGHT_MS + 60);
    assert.deepEqual([a.junction, a.wrong, a.pick], [0, null, null]);
    assert.ok(a.s < 0.5);
    assert.equal(JSON.stringify(race.maze.junctions), before);
  });

  it('takes the last pick, and only ways there are', () => {
    const race = newRace(4, SIZE, ['a']);
    const [a] = race.runners;
    const j = race.maze.junctions[0];
    for (const way of WAYS) assert.equal(pick(race, a, { type: 'go', way }), j.ways.includes(way));
    pick(race, a, { type: 'go', way: j.right });
    assert.equal(a.pick, j.right);
    for (const bad of [{ type: 'go', way: 'back' }, { type: 'go' }, {}]) assert.equal(pick(race, a, bad as never), false);
  });

  it('gives the others a last call once someone’s out', () => {
    const race = newRace(4, SIZE, ['a', 'b']);
    assert.equal(lastCall(race), null);
    race.runners[1].outMs = 12_000;
    assert.equal(lastCall(race), 12_000 + LAST_CALL_MS);
  });

  it('is won by whoever’s out first, then by how far they got, and keeps the way secret on the TV', () => {
    const players: PlayerInfo[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, color: '#ffffff', score: 0, connected: true, isVip: id === 'a' }));
    const seen: { host?: TurnHostView; phone: Record<string, TurnPlayerView> } = { phone: {} };
    const ctx = {
      players: () => players,
      sendHost: (v: unknown) => (seen.host = v as TurnHostView),
      sendPlayer: (id: string, v: unknown) => (seen.phone[id] = v as TurnPlayerView),
      addScore: () => {},
      finish: () => {},
      showingQuestion: () => {},
    } as unknown as GameContext;
    const game = wrongTurn.create(ctx, 'quick', {} as never);
    running.push(game);
    game.start();
    mock.timers.tick(READY_MS + 50);
    let ms = 0;
    let outAt = 0;
    for (; seen.host!.phase === 'play' && ms < ROUND_MS; ms += 33) {
      const s = seen.phone.a.state!;
      const m = makeMaze(s.seed, s.size);
      if (s.junction < s.size.junctions) game.onInput('a', { type: 'go', way: m.junctions[s.junction].right });
      if (seen.phone.b.state!.junction === 0) game.onInput('b', { type: 'go', way: m.junctions[0].right });
      if (s.outMs !== null && !outAt) outAt = ms;
      const tv = JSON.stringify(seen.host!.world);
      assert.ok(!/"(left|ahead|right|wrong|pick|seed)"/.test(tv));
      mock.timers.tick(33);
    }
    assert.ok(outAt && Math.abs(ms - outAt - LAST_CALL_MS) < 200, 'it ends when the last call’s up');
    assert.equal(seen.host!.world.lastCallMs, null, 'nothing’s left to count down at the scores');
    const of = (id: string) => seen.host!.players.find((p) => p.playerId === id)!;
    assert.deepEqual([of('a').place, of('b').place, of('c').place], [1, 2, 3]);
    assert.equal(of('c').score, 0);
    assert.ok(of('a').score > 80 && of('b').score > 0 && of('b').score < 40);
  });
});
