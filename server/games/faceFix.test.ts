import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { FACES, GRIPS, PASS, folds, matchScore, plainFace, readFace, stretch, targetFor, type Face, type FixHostView } from '../../shared/games/faceFix';
import type { GameContext, MiniGame } from './MiniGame';
import { faceFix } from './faceFix';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

describe("Fix Yo' Ball", () => {
  it('has the six places to grab', () => {
    assert.deepEqual(GRIPS.map((g) => g.name), ['left eyebrow', 'right eyebrow', 'left cheek', 'right cheek', 'nose', 'mouth']);
  });

  it('gives a round different faces, the same on both sides, within reach and never folded', () => {
    for (let seed = 1; seed < 200; seed++) {
      const round = Array.from({ length: FACES }, (_, n) => targetFor(seed * 7919, n));
      assert.equal(new Set(round.map(String)).size, FACES);
      for (const face of round) {
        assert.deepEqual(readFace(face), face);
        for (const i of [0, 2]) assert.deepEqual([-face[i][0] + 0, face[i][1]], [face[i + 1][0] + 0, face[i + 1][1]]);
        assert.ok(face[4][0] === 0 && face[5][0] === 0 && !folds(face));
      }
    }
  });

  it('scores 100 for the same face, 0 for not touching it, and more the nearer it is', () => {
    for (let n = 0; n < FACES; n++) {
      const target = targetFor(5, n);
      const part = (k: number): Face => target.map(([x, y]) => [x * k, y * k]);
      assert.equal(matchScore(target, target), 100);
      assert.equal(matchScore(plainFace(), target), 0);
      const scores = [0.2, 0.5, 0.8].map((k) => matchScore(part(k), target));
      assert.ok(scores[0] < scores[1] && scores[1] < scores[2]);
      // One grip out by 0.3 is ten points off.
      const near = target.map((p) => [...p]) as Face;
      near[4] = [near[4][0] + 0.3, near[4][1]];
      assert.equal(matchScore(near, target), 90);
    }
  });

  it('a grip goes where it is pulled, and the far side of the face stays put', () => {
    const face = plainFace();
    face[3] = [0.3, 0.1];
    const [x, y] = stretch(face, ...GRIPS[3].at);
    assert.ok(Math.abs(x - (GRIPS[3].at[0] + 0.3)) < 1e-9 && Math.abs(y - (GRIPS[3].at[1] + 0.1)) < 1e-9);
    const [fx] = stretch(face, ...GRIPS[2].at);
    assert.ok(Math.abs(fx - GRIPS[2].at[0]) < 0.001);
  });

  it('can be matched perfectly by hand: past the limits, or a little off straight', () => {
    for (let seed = 1; seed < 40; seed++) {
      const target = targetFor(seed, 0);
      const rough = target.map(([x, y]) => [x ? x * 1.2 : 0.02, y ? y * 1.2 : -0.02]);
      assert.equal(matchScore(readFace(rough)!, target), 100);
    }
  });

  it('only takes real faces from phones, and keeps pulls within reach', () => {
    assert.equal(readFace(null), null);
    assert.equal(readFace([[0, 0]]), null);
    assert.equal(readFace(GRIPS.map(() => 3)), null);
    const wild = readFace(GRIPS.map(() => [9, NaN]))!;
    assert.deepEqual(wild[0], [0, 0]);
    assert.deepEqual(readFace(GRIPS.map(() => [9, -9]))![0], [GRIPS[0].reach[1], -GRIPS[0].reach[2]]);
  });

  it('the closest match wins the round', () => {
    const room: PlayerInfo[] = ['A', 'B', 'C'].map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
    let host = {} as FixHostView;
    const ctx: GameContext = { players: () => room, sendHost: (v) => (host = v as FixHostView), sendPlayer: () => {}, addScore: (id, p) => (room.find((o) => o.id === id)!.score += p), finish: () => {}, showingQuestion: () => {} };
    const game = faceFix.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    for (let n = 0; n < FACES; n++) {
      const target = targetFor(host.seed, n);
      game.onInput('p0', { type: 'fire', face: target });
      assert.equal(host.boards[0].state.face, null);
      game.onInput('p1', { type: 'aim', face: target.map(([x, y]) => [x * 0.8, y * 0.8]) });
      assert.equal(host.phase, 'aim');
      // C never touches it, so time runs out.
      mock.timers.tick(host.msLeft + 1);
      assert.equal(host.phase, 'fly');
      assert.equal(host.boards[0].state.match, 100);
      assert.ok(host.boards[1].state.match! < 100 && host.boards[1].state.match! >= PASS && host.boards[2].state.match === 0);
      mock.timers.tick(host.msLeft + 1);
    }
    assert.equal(host.phase, 'result');
    assert.deepEqual(host.boards.map((b) => b.place), [1, 2, 3]);
  });
});
