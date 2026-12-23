import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { FIRST_MS, HONEST_CALLS, MAX_SAME, ROUND_MS, callsFor, otherFlag, refereeFlags, type FlagHostView } from '../../shared/games/flagSignal';
import type { PlayerInfo } from '../../shared/protocol';
import { READY_MS } from './boards';
import { flagSignal, newSignaller, raise, stepSignaller } from './flagSignal';
import type { GameContext, MiniGame } from './MiniGame';

describe('Flag Signal calls', () => {
  it('come one after another, each with less time than the last, inside the round', () => {
    for (let seed = 1; seed < 60; seed++) {
      const calls = callsFor(seed * 7_919);
      assert.ok(calls.length > 15, `${calls.length} calls`);
      assert.equal(calls[0].start, FIRST_MS);
      calls.forEach((c, n) => {
        assert.ok(c.start <= c.real && c.real < c.deadline && c.deadline < c.judge && c.judge < ROUND_MS);
        if (n) assert.ok(c.start > calls[n - 1].judge && c.deadline - c.real <= calls[n - 1].deadline - calls[n - 1].real);
      });
    }
  });

  it('start honest, then fake now and then, and never the same colour too many times running', () => {
    let fakes = 0;
    let all = 0;
    for (let seed = 1; seed < 200; seed++) {
      const calls = callsFor(seed * 104_729);
      assert.ok(calls.slice(0, HONEST_CALLS).every((c) => c.trick === 'plain'));
      for (let n = MAX_SAME; n < calls.length; n++) assert.ok(calls.slice(n - MAX_SAME, n + 1).some((c) => c.flag !== calls[n].flag));
      all += calls.length - HONEST_CALLS;
      fakes += calls.filter((c) => c.trick !== 'plain').length;
    }
    assert.ok(Math.abs(fakes / all - 1 / 3) < 0.05, `${fakes} of ${all}`);
  });

  it('the referee ends up with the right flag up and the other down; a fake shows the wrong one first', () => {
    const calls = Array.from({ length: 30 }, (_, i) => callsFor(i * 31 + 5)).find((c) => c.some((o) => o.trick === 'switch') && c.some((o) => o.trick === 'both'))!;
    for (const c of calls) {
      const end = refereeFlags(calls, c.deadline);
      assert.ok(end[c.flag] > 0.95 && end[otherFlag(c.flag)] < 0.01, c.trick);
      const early = refereeFlags(calls, c.start + 330);
      if (c.trick === 'switch') assert.ok(early[otherFlag(c.flag)] > 0.4 && early[c.flag] === 0);
      if (c.trick === 'both') assert.ok(early[otherFlag(c.flag)] > 0.35 && early[c.flag] > 0.35);
    }
    assert.deepEqual(refereeFlags(calls, 0), { white: 0, red: 0 });
  });
});

describe('Flag Signal players', () => {
  it('the right flag in time keeps you in; there is no changing it', () => {
    const s = newSignaller(11);
    const [first, second] = s.calls;
    stepSignaller(s, first.start - 10);
    assert.equal(raise(s, first.flag, first.start - 10), false, 'too soon');
    stepSignaller(s, first.start + 10);
    assert.equal(raise(s, first.flag, first.start + 10), true);
    assert.equal(raise(s, otherFlag(first.flag), first.start + 20), false);
    assert.equal(stepSignaller(s, first.judge), false);
    assert.equal(s.cleared, 1);
    stepSignaller(s, second.start + 1);
    assert.equal(s.raised, null);
  });

  it('the wrong flag, or none, is out once everyone is judged', () => {
    const wrong = newSignaller(11);
    const late = newSignaller(11);
    const c = wrong.calls[0];
    for (const s of [wrong, late]) stepSignaller(s, c.start + 10);
    raise(wrong, otherFlag(c.flag), c.start + 10);
    assert.equal(raise(late, c.flag, c.deadline + 1), false);
    assert.equal(stepSignaller(wrong, c.judge - 1), false);
    assert.equal(stepSignaller(wrong, c.judge), true);
    assert.equal(stepSignaller(late, c.judge), true);
    assert.deepEqual([wrong.out, late.out], ['wrong', 'late']);
  });
});

describe('Flag Signal rounds', () => {
  const running: MiniGame[] = [];
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 }));
  afterEach(() => {
    running.splice(0).forEach((g) => g.dispose());
    mock.timers.reset();
  });

  function play(answer: (id: string, right: 'white' | 'red', n: number) => 'white' | 'red' | null) {
    const room: PlayerInfo[] = ['A', 'B', 'C'].map((name, i) => ({ id: name, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
    let host = {} as FlagHostView;
    const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as FlagHostView), sendPlayer: () => {}, addScore: () => {}, finish: () => {}, showingQuestion: () => {} };
    const game = flagSignal.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    mock.timers.tick(READY_MS);
    const calls = callsFor(host.seed);
    let ms = 0;
    for (const [n, c] of calls.entries()) {
      mock.timers.tick(c.real + 200 - ms);
      ms = c.real + 200;
      // The tap was made now, but only gets here 300 ms later.
      const at = Date.now();
      mock.timers.tick(300);
      ms += 300;
      for (const p of room) {
        const flag = answer(p.id, c.flag, n);
        if (flag) game.onInput(p.id, { type: 'raise', flag, at });
      }
      mock.timers.tick(c.judge + 100 - ms);
      ms = c.judge + 100;
      if (host.phase !== 'play') break;
    }
    return host;
  }

  it('last one standing wins', () => {
    const host = play((id, right, n) => (id === 'A' ? right : id === 'B' ? (n < 2 ? right : otherFlag(right)) : n < 5 ? right : null));
    assert.equal(host.phase, 'result');
    assert.deepEqual(host.boards.map((b) => b.place), [1, 3, 2]);
    assert.deepEqual(host.boards.map((b) => b.state.out), [null, 'wrong', 'late']);
  });

  it('going out on the same call is a tie', () => {
    const host = play((_id, right, n) => (n < 1 ? right : otherFlag(right)));
    assert.deepEqual(host.boards.map((b) => b.place), [1, 1, 1]);
  });
});
