import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { BALLS, BALL_R, DIZZY_MS, END_PAD, FASTEST, ROLL_SPEED, ROUND_MS, SLOWEST, START_X, TABLE_L, TABLE_W, type RumbleHostView, type RumblePlayerView } from '../../shared/games/wumbleRumble';
import type { GameContext, MiniGame } from './MiniGame';
import { READY_MS } from './boards';
import { ballsAt, newTable, roll, tap, wumbleRumble, type Table } from './wumbleRumble';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

/** Runs a table on to `ms` into the round, as the ticks would. */
function run(t: Table, ms: number, each?: (at: number) => void) {
  while (t.movedTo < ms) {
    const at = Math.min(ms, t.movedTo + 1000 / 30);
    each?.(at);
    roll(t, (at - t.movedTo) / 1000, at);
    t.movedTo = at;
  }
}
const spread = (t: Table) => {
  for (const side of [0, 1]) {
    const lying = t.balls.filter((b) => b.at === 'rest' && b.side === side).map((b) => b.x).sort((a, b) => a - b);
    lying.forEach((x, i) => assert.ok(x >= END_PAD && x <= TABLE_W - END_PAD && (!i || x - lying[i - 1] > 49.9), 'too close to tap'));
  }
};

function start(modeId = 'standard') {
  const players: PlayerInfo[] = ['a', 'b'].map((id) => ({ id, name: id, color: '#ffffff', score: 0, connected: true, isVip: id === 'a' }));
  const seen: { host?: RumbleHostView; phone: Record<string, RumblePlayerView>; finished: boolean } = { phone: {}, finished: false };
  const ctx = {
    players: () => players,
    sendHost: (v: unknown) => (seen.host = v as RumbleHostView),
    sendPlayer: (id: string, v: unknown) => (seen.phone[id] = v as RumblePlayerView),
    addScore: () => {},
    finish: () => (seen.finished = true),
    showingQuestion: () => {},
  } as unknown as GameContext;
  const game = wumbleRumble.create(ctx, modeId, {} as never);
  running.push(game);
  game.start();
  return { game, seen };
}

describe('Wumble Rumble', () => {
  it('is for two, with five balls each', () => {
    assert.deepEqual([wumbleRumble.info.minPlayers, wumbleRumble.info.maxPlayers], [2, 2]);
    const t = newTable(['a', 'b']);
    assert.deepEqual([ballsAt(t, 0), ballsAt(t, 1)], [BALLS / 2, BALLS / 2]);
    spread(t);
  });

  it('fetches a tapped ball and rolls it straight to the other end', () => {
    const t = newTable(['a', 'b']);
    t.fighters[1].x = 900;
    const { x } = t.balls[0];
    assert.ok(tap(t, 0, { type: 'ball', id: 0 }));
    run(t, 1_050);
    assert.deepEqual([t.throws, t.fighters[0].x, t.balls[0].x, t.balls[0].at], [1, x, x, 'roll']);
    assert.equal(ballsAt(t, 1), 6);
    run(t, 4_000);
    assert.equal(t.balls[0].at, 'rest');
    assert.deepEqual([t.balls[0].side, t.balls[0].y], [1, TABLE_L]);
    spread(t);
  });

  it('only lets you have balls lying at your own end', () => {
    const t = newTable(['a', 'b']);
    assert.equal(tap(t, 0, { type: 'ball', id: 7 }), false);
    assert.equal(tap(t, 1, { type: 'ball', id: 0 }), false);
    for (const id of [-1, 99, 1.5, NaN, '2', null]) assert.equal(tap(t, 0, { type: 'ball', id } as never), false);
    assert.equal(tap(t, 0, { type: 'go', x: NaN }), false);
    assert.equal(tap(t, 0, { type: 'nope' } as never), false);
    tap(t, 0, { type: 'ball', id: 0 });
    run(t, 1_050);
    assert.equal(tap(t, 0, { type: 'ball', id: 0 }), false, 'not once it is rolling');
  });

  it('runs to a tapped spot, and turns the table round for the other end', () => {
    const t = newTable(['a', 'b']);
    tap(t, 0, { type: 'go', x: 200 });
    tap(t, 1, { type: 'go', x: 200 });
    run(t, 1_500);
    assert.deepEqual(t.fighters.map((f) => f.x), [200, TABLE_W - 200]);
    tap(t, 0, { type: 'go', x: -9e9 });
    run(t, 3_000);
    assert.equal(t.fighters[0].x, BALL_R);
  });

  it('leaves someone hit dizzy, drops what they held, and lets them get up', () => {
    const t = newTable(['a', 'b']);
    // Both in the middle, and a ball from the middle place.
    tap(t, 0, { type: 'ball', id: 2 });
    run(t, 1_500);
    const lift = 1_500;
    tap(t, 1, { type: 'go', x: 500 });
    let hitAt = 0;
    run(t, lift + 1_000, (at) => {
      if (!t.hits && t.fighters[1].held === null && at > 1_650) tap(t, 1, { type: 'ball', id: 7 });
      if (t.hits && !hitAt) hitAt = at;
    });
    assert.equal(t.hits, 1);
    assert.equal(t.fighters[1].held, null);
    assert.ok(t.fighters[1].dizzyUntil - hitAt <= DIZZY_MS && t.fighters[1].dizzyUntil > hitAt + DIZZY_MS - 100);
    spread(t);
    const x = t.fighters[1].x;
    tap(t, 1, { type: 'go', x: 50 });
    run(t, t.fighters[1].dizzyUntil - 40);
    assert.equal(t.fighters[1].x, x, 'no moving while dizzy');
    run(t, t.fighters[1].dizzyUntil + 1_500);
    assert.notEqual(t.fighters[1].x, x);
  });

  /** Two balls sent at each other, `off` apart across the table. */
  function meet(x: number, off: number) {
    const t = newTable(['a', 'b']);
    t.fighters.forEach((f) => (f.x = x < 500 ? 900 : 100));
    Object.assign(t.balls[0], { x, y: 200, vx: 0, vy: ROLL_SPEED, at: 'roll' });
    Object.assign(t.balls[9], { x: x + off, y: TABLE_L - 200, vx: 0, vy: -ROLL_SPEED, at: 'roll' });
    return t;
  }

  it('bounces balls that meet square on back the way they came', () => {
    for (const x of START_X) {
      const t = meet(x, 0);
      run(t, 3_000);
      assert.equal(t.clacks, 1);
      assert.deepEqual([t.balls[0].side, t.balls[9].side], [0, 1], 'each goes back to who threw it');
      spread(t);
    }
  });

  it('knocks balls that catch each other on one side apart, and keeps them on the table', () => {
    for (const x of START_X) {
      for (const off of [-78, -60, -30, 30, 60, 78]) {
        const t = meet(x, off);
        let apart = false;
        run(t, 5_000, () => {
          for (const b of t.balls) {
            assert.ok(b.x >= 0 && b.x <= TABLE_W);
            if (b.at !== 'roll') continue;
            const speed = Math.hypot(b.vx, b.vy) / ROLL_SPEED;
            assert.ok(speed > SLOWEST - 0.01 && speed < FASTEST + 0.01);
          }
          if (t.clacks && t.balls[0].at === 'roll') apart ||= Math.abs(t.balls[0].vx) > 100;
        });
        assert.ok(t.clacks >= 1 && apart);
        assert.ok(t.balls.every((b) => b.at === 'rest'), 'they all get to an end');
        spread(t);
      }
    }
  });

  it('passes balls that miss each other', () => {
    const t = meet(300, BALL_R * 2 + 4);
    run(t, 3_000);
    assert.equal(t.clacks, 0);
    assert.deepEqual([t.balls[0].side, t.balls[9].side], [1, 0]);
  });

  it('ends at once when all ten are lying at one end', () => {
    const { game, seen } = start('quick');
    mock.timers.tick(READY_MS + 50);
    for (let k = 0; k < 400 && seen.host!.phase === 'play'; k++) {
      const mine = seen.phone.a.state!.balls.find((b) => b.at === 'rest' && b.y < TABLE_L / 2);
      if (mine) game.onInput('a', { type: 'ball', id: mine.id });
      mock.timers.tick(100);
    }
    assert.equal(seen.host!.phase, 'result');
    const [a, b] = ['a', 'b'].map((id) => seen.host!.players.find((p) => p.playerId === id)!);
    assert.deepEqual([a.place, b.place, a.score, b.score], [1, 2, 10, 0]);
    assert.ok(b.endedAtMs !== null && b.endedAtMs < ROUND_MS / 2);
  });

  it('goes to whoever has fewer balls when time is up', () => {
    const { game, seen } = start('quick');
    mock.timers.tick(READY_MS + 50);
    game.onInput('b', { type: 'ball', id: 5 });
    for (let ms = 0; ms < ROUND_MS; ms += 100) mock.timers.tick(100);
    assert.equal(seen.host!.phase, 'result');
    const [a, b] = ['a', 'b'].map((id) => seen.host!.players.find((p) => p.playerId === id)!);
    assert.deepEqual([a.score, b.score, a.place, b.place], [4, 6, 2, 1]);
  });

  it('shows each player their own end as the near one', () => {
    const { game, seen } = start();
    mock.timers.tick(READY_MS + 50);
    for (const id of ['a', 'b']) assert.equal(seen.phone[id].state!.balls.filter((b) => b.y === 0).length, 5);
    game.onInput('b', { type: 'go', x: 100 });
    for (let k = 0; k < 15; k++) mock.timers.tick(100);
    assert.equal(seen.phone.b.state!.me.x, 100);
    assert.equal(seen.phone.a.state!.them.x, TABLE_W - 100);
  });

  it('never loses a ball or puts two in one place, however hard they play', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 30; n++) {
      const t = newTable(['a', 'b']);
      run(t, ROUND_MS, () => {
        for (const side of [0, 1]) if (rnd() < 0.2) tap(t, side, rnd() < 0.7 ? { type: 'ball', id: Math.floor(rnd() * BALLS) } : { type: 'go', x: rnd() * TABLE_W });
        assert.equal(ballsAt(t, 0) + ballsAt(t, 1), BALLS);
        spread(t);
      });
    }
  });
});
