import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { DEAL_MS, LARGE, SMALL, apply, sumLines, work, type NumbersHostView, type NumbersPlayerView, type Step } from '../../shared/games/numbersGame';
import type { PlayerInfo } from '../../shared/protocol';
import type { GameContext, MiniGame } from './MiniGame';
import { drawTiles, numbersGame, pointsFor } from './numbersGame';
import { solve } from './numbersGame/solver';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

function play(players: number, puzzles = 2, mode = 'standard') {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, NumbersPlayerView>();
  let host = {} as NumbersHostView;
  let finished = false;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => (host = v as NumbersHostView),
    sendPlayer: (id, v) => views.set(id, v as NumbersPlayerView),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => (finished = true),
    showingQuestion: () => {},
  };
  const game = numbersGame.create(ctx, mode, { puzzles });
  running.push(game);
  game.start();
  return { game, room, view: (id: string) => views.get(id)!, host: () => host, finished: () => finished };
}
/** Deals known numbers: picks, then swaps in these tiles and target before the clock starts. */
function rig(g: ReturnType<typeof play>, values: number[], target: number) {
  g.game.onInput('p0', { type: 'pick', large: 2 });
  const inside = g.game as unknown as { tiles: { slot: number; value: number }[]; target: number; best: unknown };
  inside.tiles.forEach((t, i) => (t.value = values[i]));
  inside.target = target;
  inside.best = solve(values, target);
  mock.timers.tick(DEAL_MS);
}

describe('Numbers Game', () => {
  it('has four large tiles and two each of 1 to 10', () => {
    assert.deepEqual(LARGE.standard, [25, 50, 75, 100]);
    assert.deepEqual(LARGE.nasty, [12, 37, 62, 87]);
    assert.deepEqual(SMALL, [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10]);
  });

  it('draws as many large as asked, the rest small, never a tile twice', () => {
    for (const mode of ['standard', 'nasty'] as const) {
      for (let large = 0; large <= 4; large++) {
        for (let k = 0; k < 60; k++) {
          const tiles = drawTiles(mode, large);
          assert.equal(tiles.length, 6);
          assert.equal(new Set(tiles.map((t) => t.slot)).size, 6);
          assert.ok(tiles.every((t) => t.slot >= 0 && t.slot < 24));
          const top = tiles.filter((t) => t.slot < 4).map((t) => t.value);
          const small = tiles.filter((t) => t.slot >= 4).map((t) => t.value);
          assert.equal(top.length, large);
          assert.equal(new Set(top).size, large);
          assert.ok(top.every((v) => LARGE[mode].includes(v)));
          assert.ok(small.every((v) => v >= 1 && v <= 10 && small.filter((x) => x === v).length <= 2));
        }
      }
    }
  });

  it('only allows whole answers above zero, using each number once', () => {
    assert.equal(apply(3, '-', 10), 7);
    assert.equal(apply(5, '-', 5), null);
    assert.equal(apply(5, '/', 75), 15);
    assert.equal(apply(75, '/', 10), null);
    const tiles = [100, 75, 3, 2, 1, 4];
    assert.deepEqual(work(tiles, [{ a: 0, op: '*', b: 2 }, { a: 6, op: '-', b: 1 }])?.values.slice(6), [300, 225]);
    assert.equal(work(tiles, [{ a: 0, op: '*', b: 2 }, { a: 0, op: '+', b: 1 }]), null);
    assert.equal(work(tiles, [{ a: 0, op: '+', b: 0 }]), null);
    assert.equal(work(tiles, [{ a: 0, op: '+', b: 9 }]), null);
    assert.deepEqual(sumLines(tiles, [{ a: 2, op: '-', b: 1 }]), ['75 − 3 = 72']);
  });

  it('finds the shortest way there, and the closest when there isn’t one', () => {
    const check = (tiles: number[], target: number) => {
      const best = solve(tiles, target);
      assert.equal(best.steps.length ? work(tiles, best.steps)!.values.at(-1) : best.value, best.value);
      return best;
    };
    assert.deepEqual(check([100, 1, 2, 3, 4, 5], 100), { value: 100, steps: [] });
    assert.equal(check([75, 50, 2, 3, 8, 7], 150).steps.length, 1);
    // The show's best-known one.
    assert.equal(check([25, 50, 75, 100, 3, 6], 952).value, 952);
    // The most 1, 1, 2, 2, 3, 3 can make is (1+2)×(1+2)×3×3 = 81.
    assert.equal(check([1, 1, 2, 2, 3, 3], 900).value, 81);
  });

  it('the picker picks, the target stays secret until the clock starts', () => {
    const g = play(2);
    assert.equal(g.view('p0').isPicker, true);
    g.game.onInput('p1', { type: 'pick', large: 1 });
    g.game.onInput('p0', { type: 'pick', large: 5 });
    assert.equal(g.host().phase, 'pick');
    g.game.onInput('p0', { type: 'pick', large: 1 });
    assert.equal(g.host().phase, 'deal');
    assert.equal(g.host().tiles.filter((t) => t.slot < 4).length, 1);
    assert.equal(g.host().target, null);
    assert.equal(g.view('p1').target, null);
    mock.timers.tick(DEAL_MS);
    assert.equal(g.host().phase, 'solve');
    assert.ok(g.host().target! >= 100 && g.host().target! <= 999);
    assert.equal(g.host().best, null);
  });

  it('picks for a player who doesn’t', () => {
    const g = play(2);
    mock.timers.tick(10_000);
    assert.equal(g.host().phase, 'deal');
    assert.equal(g.host().tiles.length, 6);
  });

  it('keeps the closest ever made, even once undone, with just the sums it needed', () => {
    const g = play(2);
    rig(g, [100, 75, 3, 2, 1, 4], 305);
    const steps: Step[] = [{ a: 4, op: '+', b: 3 }, { a: 0, op: '*', b: 2 }];
    g.game.onInput('p0', { type: 'work', steps, hold: null });
    assert.deepEqual(g.view('p0').made, { value: 300, steps: [{ a: 0, op: '*', b: 2 }] });
    g.game.onInput('p0', { type: 'work', steps: [], hold: 1 });
    assert.equal(g.view('p0').made?.value, 300);
    // Sums that aren't allowed are ignored.
    g.game.onInput('p0', { type: 'work', steps: [{ a: 0, op: '*', b: 0 }], hold: null });
    assert.equal(g.view('p0').made?.value, 300);
    assert.equal(g.host().players[0].made, null, 'the TV gives nothing away');
  });

  it('hitting the target locks in, and scores 1,000; within 5 scores 700, within 10 500', () => {
    const g = play(4);
    rig(g, [100, 75, 3, 2, 1, 4], 304);
    const x3: Step = { a: 0, op: '*', b: 2 };
    g.game.onInput('p0', { type: 'work', steps: [x3, { a: 6, op: '+', b: 5 }], hold: null });
    assert.equal(g.view('p0').locked, true);
    g.game.onInput('p1', { type: 'work', steps: [x3], hold: null });
    g.game.onInput('p1', { type: 'lock' });
    g.game.onInput('p2', { type: 'lock' });
    assert.equal(g.view('p2').locked, false, 'nothing to lock in');
    g.game.giveUp!('p2');
    assert.equal(g.host().phase, 'solve');
    mock.timers.tick(30_000);
    assert.equal(g.host().phase, 'reveal');
    assert.deepEqual(g.room.map((p) => p.score), [1000, 700, 0, 0]);
    assert.deepEqual([0, 1, 5, 6, 10, 11].map((off) => pointsFor(off, 0)), [1000, 700, 700, 500, 500, 0]);
    // As close as anyone could get is as good as the target.
    assert.equal(pointsFor(3, 3), 1000);
  });

  it('ends early once everyone’s done, then moves to the next picker and finishes', () => {
    const g = play(2);
    rig(g, [100, 75, 3, 2, 1, 4], 100);
    for (const id of ['p0', 'p1']) g.game.onInput(id, { type: 'work', steps: [], hold: 0 });
    assert.equal(g.host().phase, 'reveal');
    mock.timers.tick(8_000);
    assert.equal(g.host().phase, 'pick');
    assert.equal(g.view('p1').isPicker, true);
    assert.equal(g.view('p0').made, null);
    mock.timers.tick(10_000);
    mock.timers.tick(DEAL_MS);
    mock.timers.tick(30_000);
    mock.timers.tick(8_000);
    assert.equal(g.host().phase, 'gameEnd');
    mock.timers.tick(4_000);
    assert.equal(g.finished(), true);
  });
});
