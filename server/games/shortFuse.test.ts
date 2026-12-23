import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { FUSE_MS, GRACE_MS, ROOM_W, ROUND_MS, YARD_H, YARD_W, arrivalsFor, looksFor, roomAt, wander, type FuseHostView } from '../../shared/games/shortFuse';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { shortFuse } from './shortFuse';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

function play(names: string[]) {
  const room: PlayerInfo[] = names.map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  let host = {} as FuseHostView;
  const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as FuseHostView), sendPlayer: () => {}, addScore: () => {}, finish: () => {}, showingQuestion: () => {} };
  const game = shortFuse.create(ctx, 'standard', { puzzles: 1 });
  running.push(game);
  game.start();
  mock.timers.tick(READY_MS);
  const board = (i: number) => {
    game.syncHost();
    return host.boards[i];
  };
  const sort = (i: number, id: number, right = true) => {
    const { kind } = arrivalsFor(host.seed)[id];
    game.onInput(`p${i}`, { type: 'sort', id, room: right === (kind === 'w') ? 'w' : 'b' });
  };
  return { host: () => host, board, sort };
}

describe('Short Fuse', () => {
  it('sends a fair mix, one at a time at first and faster and faster', () => {
    for (let seed = 1; seed < 40; seed++) {
      const list = arrivalsFor(seed * 7717);
      assert.deepEqual(list.map((a) => a.id), list.map((_, i) => i));
      const wumbles = list.filter((a) => a.kind === 'w').length;
      assert.ok(wumbles > list.length * 0.3 && wumbles < list.length * 0.7);
      for (let i = 4; i < list.length; i++) assert.ok(new Set(list.slice(i - 4, i + 1).map((a) => a.kind)).size === 2, 'never five of a kind running');
      const during = (from: number, to: number) => list.filter((a) => a.at >= from && a.at < to).length;
      assert.ok(during(0, 10_000) <= 9);
      assert.ok(during(80_000, 90_000) >= 2.5 * during(0, 10_000));
      assert.equal(new Set(list.slice(0, 6).map((a) => a.at)).size, 6);
    }
  });

  it('keeps everyone in the yard, out of the rooms', () => {
    for (const a of arrivalsFor(5)) {
      for (let ms = 0; ms < FUSE_MS; ms += 130) {
        const p = wander(a, ms);
        assert.ok(p.x > ROOM_W && p.x < YARD_W - ROOM_W && p.y > 0 && p.y < YARD_H);
        assert.equal(roomAt(p.x), null);
      }
    }
    assert.deepEqual([roomAt(10), roomAt(YARD_W - 10)], ['w', 'b']);
  });

  it('gives each kind five different looks', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { w, b } = looksFor(seed);
      for (const five of [w, b]) for (let k = 0; k < 4; k++) assert.equal(new Set(five.map((t) => t[k])).size, 5);
    }
  });

  it('counts the ones in the right room', () => {
    const g = play(['A']);
    mock.timers.tick(5_000);
    const { waiting } = g.board(0).state;
    assert.ok(waiting.length >= 2);
    g.sort(0, waiting[0]);
    g.sort(0, waiting[0]);
    g.sort(0, waiting[1]);
    assert.equal(g.board(0).boardScore, 2);
    // Nobody can be sorted before they've turned up.
    g.sort(0, 60);
    assert.equal(g.board(0).boardScore, 2);
    assert.equal(g.board(0).endedAtMs, null);
  });

  it('ends a run on the wrong room, or a fuse that runs out', () => {
    const g = play(['A', 'B', 'C']);
    mock.timers.tick(3_000);
    g.sort(0, 0, false);
    assert.equal(g.board(0).state.bang, 0);
    assert.notEqual(g.board(0).endedAtMs, null);
    g.sort(1, 0);
    const at = arrivalsFor(g.host().seed)[0].at;
    mock.timers.tick(at + FUSE_MS + GRACE_MS + 200 - 3_000);
    assert.equal(g.board(2).state.bang, 0);
    assert.equal(g.board(1).endedAtMs, null);
  });

  it('can be played right to the end, and most sorted wins', () => {
    const g = play(['A', 'B']);
    for (let ms = 0; ms < ROUND_MS; ms += 500) {
      mock.timers.tick(500);
      if (g.host().phase !== 'play') break;
      for (const id of [...g.board(0).state.waiting]) g.sort(0, id);
      if (ms < 20_000) for (const id of [...g.board(1).state.waiting]) g.sort(1, id);
    }
    assert.equal(g.host().phase, 'result');
    const [a, b] = g.host().boards;
    assert.ok(a.boardScore > 100 && a.endedAtMs === null);
    assert.deepEqual([a.place, b.place], [1, 2]);
    assert.ok(b.boardScore > 5 && b.boardScore < 40);
  });
});
