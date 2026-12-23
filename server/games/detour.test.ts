import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { BOTTOM, CHUTES, FREEZE_MS, LINK_HURRY, ROUND_MS, STAGE_PARCELS, TOP, WAIT_MS, along, canLink, parcelsFor, routeFor, stageFor, type DetourHostView, type Link, type Parcel } from '../../shared/games/detour';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { detour } from './detour';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

let dice = 7;
const random = () => ((dice = (Math.imul(dice, 1664525) + 1013904223) >>> 0) / 2 ** 32);

/** Links to add so that every parcel gets home, found by trying things. */
function solve(links: Link[], parcels: Parcel[], vans: (number | null)[], speed: number): Link[] | null {
  for (let tries = 0; tries < 3_000; tries++) {
    const added: Link[] = [];
    for (let k = tries % 7; k > 0; k--) {
      const y = Math.round(TOP + 22 + random() * (BOTTOM - TOP - 44));
      const l = { c: Math.floor(random() * 3), y1: y, y2: y, at: 0 };
      if (canLink([...links, ...added], l)) added.push(l);
    }
    if (parcels.every((p) => vans[routeFor([...links, ...added], p.chute, speed, 0).end] === p.stamp)) return added;
  }
  return null;
}

function play(names: string[]) {
  const room: PlayerInfo[] = names.map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  let host = {} as DetourHostView;
  const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as DetourHostView), sendPlayer: () => {}, addScore: () => {}, finish: () => {}, showingQuestion: () => {} };
  const game = detour.create(ctx, 'standard', { puzzles: 1 });
  running.push(game);
  game.start();
  mock.timers.tick(READY_MS);
  const board = (i: number) => {
    game.syncHost();
    return host.boards[i];
  };
  return { game, host: () => host, board };
}

describe('Detour', () => {
  it('only takes links that fit', () => {
    const one = [{ c: 1, y1: 300, y2: 320, at: 0 }];
    assert.ok(canLink([], { c: 0, y1: 300, y2: 300 }));
    assert.ok(!canLink([], { c: 3, y1: 300, y2: 300 }), 'no chute to go to');
    assert.ok(!canLink([], { c: 0, y1: 300, y2: 500 }), 'too steep');
    assert.ok(!canLink([], { c: 0, y1: TOP, y2: TOP }), 'too high');
    assert.ok(!canLink(one, { c: 1, y1: 280, y2: 340 }), 'crosses it');
    assert.ok(!canLink(one, { c: 0, y1: 260, y2: 305 }), 'ends too close to it');
    assert.ok(canLink(one, { c: 1, y1: 330, y2: 350 }));
  });

  it('sends parcels across every link they meet, and none that were drawn too late', () => {
    const links = [{ c: 0, y1: 300, y2: 300, at: 0 }, { c: 1, y1: 400, y2: 400, at: 0 }];
    assert.deepEqual([0, 1, 2, 3].map((c) => routeFor(links, c, 200, 0).end), [2, 0, 1, 3]);
    // At 200 a second it passes 300 after 0.9 seconds.
    assert.equal(routeFor([{ c: 0, y1: 300, y2: 300, at: 800 }], 0, 200, 0).end, 1);
    assert.equal(routeFor([{ c: 0, y1: 300, y2: 300, at: 1000 }], 0, 200, 0).end, 0);
    const r = routeFor(links, 0, 200, 0);
    assert.deepEqual(along(r, 0), { x: 75, y: TOP, at: 0 });
    assert.equal(Math.round(r.downAt), ((BOTTOM - TOP + 300 / LINK_HURRY) / 200) * 1000);
    assert.equal(along(r, r.downAt + 1).y, BOTTOM);
  });

  it('never sends two parcels out of the same chute, or round for ever', () => {
    for (let k = 0; k < 300; k++) {
      const links: Link[] = [];
      for (let i = 0; i < 60; i++) {
        const y = TOP + 25 + random() * 540;
        const l = { c: Math.floor(random() * 3), y1: y, y2: y + (random() - 0.5) * 200, at: 0 };
        if (canLink(links, l)) links.push(l);
      }
      const ends = [0, 1, 2, 3].map((c) => routeFor(links, c, 200, 0));
      assert.equal(new Set(ends.map((r) => r.end)).size, CHUTES);
      for (const r of ends) assert.equal(r.points[r.points.length - 1].y, BOTTOM);
    }
  });

  it('makes stages where every lot can get home', () => {
    for (let seed = 1; seed < 30; seed++) {
      for (let n = 0; n < 16; n++) {
        const stage = stageFor(seed * 7717, n);
        for (let go = 0; go < 6; go++) {
          const parcels = parcelsFor(seed * 7717, n, go);
          assert.ok(parcels.length >= 1 && new Set(parcels.map((p) => p.stamp)).size === parcels.length);
          assert.ok(solve(stage.links, parcels, stage.vans, stage.speed), `seed ${seed}, stage ${n}, go ${go}`);
        }
      }
    }
  });

  it('counts parcels home, starts a stage when enough are, and stops a while for a lost one', () => {
    const g = play(['A', 'B']);
    let lostAt = -1;
    for (let ms = 0; ms < ROUND_MS - 1_000; ms += 100) {
      mock.timers.tick(100);
      const b = g.board(0).state;
      const now = g.host().roundMs;
      if (now < b.from - 100) {
        const plan = stageFor(g.host().seed, b.stage);
        const parcels = parcelsFor(g.host().seed, b.stage, b.go);
        if (parcels.some((p) => plan.vans[routeFor(b.links, p.chute, plan.speed, b.from).end] !== p.stamp)) {
          for (const l of solve(b.links, parcels, plan.vans, plan.speed) ?? []) g.game.onInput('p0', { type: 'link', stage: b.stage, ...l, at: now });
        }
      }
      const other = g.board(1).state;
      if (other.lost && lostAt < 0) {
        lostAt = now;
        assert.ok(other.from >= lostAt + FREEZE_MS + WAIT_MS - 200);
      }
    }
    const [a, b] = [g.board(0), g.board(1)];
    assert.ok(a.state.stage >= 1 && a.boardScore >= STAGE_PARCELS, `${a.boardScore} home`);
    assert.ok(lostAt > 0);
    assert.ok(a.boardScore > b.boardScore);
    mock.timers.tick(1_100);
    assert.equal(g.host().phase, 'result');
    assert.equal(g.host().boards[0].points, 1000);
  });
});
