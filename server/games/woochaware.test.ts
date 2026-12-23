import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { LIVES, MICROGAMES, PLAYABLE, STAGE_LEVELS, STAGE_POINTS, pointsFor, type WoochaHostView, type WoochaPlayerView } from '../../shared/games/woochaware';
import type { GameContext } from './MiniGame';
import { readPic, woochaware } from './woochaware';

/** A game on mocked clocks. `play` says who makes each microgame. */
function setup(ids: string[], stages = 1, microgame?: string) {
  const players = ids.map((id, i) => ({ id, name: id, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  const phones = new Map<string, WoochaPlayerView>();
  const seen: WoochaHostView[] = [];
  let finished = false;
  const ctx = {
    players: () => players,
    sendHost: (v: unknown) => seen.push(structuredClone(v) as WoochaHostView),
    sendPlayer: (id: string, v: unknown) => phones.set(id, v as WoochaPlayerView),
    addScore: (id: string, points: number) => (players.find((p) => p.id === id)!.score += points),
    finish: () => (finished = true),
    showingQuestion: () => {},
  } as unknown as GameContext;
  const game = woochaware.create(ctx, 'standard', { puzzles: stages, microgame });
  const host = () => seen[seen.length - 1];
  /** Runs on until `phase` begins. */
  const until = (phase: string) => {
    for (let i = 0; i < 4000 && host()?.phase !== phase && !finished; i++) mock.timers.tick(20);
    assert.ok(finished || host().phase === phase, `got to ${phase}`);
  };
  const play = (won: (id: string) => boolean | null) => {
    until('play');
    const { round } = host();
    for (const p of host().players) {
      const w = p.out ? null : won(p.id);
      if (w !== null) game.onInput(p.id, { type: 'result', round, won: w });
    }
    until('result');
  };
  game.start();
  return { game, players, phones, seen, host, until, play, done: () => finished };
}

describe('WoochaWare', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
  afterEach(() => mock.timers.reset());

  it('plays only the pose games; the touch ones are kept but off', () => {
    assert.equal(PLAYABLE.length, 16);
    assert.equal(MICROGAMES.length, 41);
    const { seen, play, until, done, game } = setup(['a', 'b'], 2);
    while (!done()) {
      play(() => true);
      mock.timers.tick(1_600);
      if (seen[seen.length - 1].phase === 'stageEnd') until('pose');
    }
    const played = new Set(seen.map((v) => v.microgameId));
    assert.equal(played.size, 16, 'twenty microgames go through all sixteen');
    assert.ok([...played].every((id) => PLAYABLE.some((m) => m.id === id)));
    game.dispose();
  });

  it('explains each pose once, and warns about grip with the first', () => {
    const { seen, play, until, done, game } = setup(['a', 'b'], 2);
    while (!done()) {
      play(() => true);
      mock.timers.tick(1_600);
      if (seen[seen.length - 1].phase === 'stageEnd') until('pose');
    }
    const cards = seen.filter((v, i) => v.phase === 'pose' && seen[i - 1]?.round !== v.round);
    const explained = cards.filter((v) => v.poseNew).map((v) => PLAYABLE.find((m) => m.id === v.microgameId)!.pose);
    assert.equal(new Set(explained).size, explained.length);
    assert.deepEqual(new Set(explained), new Set(cards.map((v) => PLAYABLE.find((m) => m.id === v.microgameId)!.pose)));
    assert.deepEqual(cards.filter((v) => v.first), [cards[0]]);
    game.dispose();
  });

  it('is ten microgames that speed up twice, and lasting them all scores the lot', () => {
    const { host, play, until, players, game } = setup(['a', 'b']);
    const levels: number[] = [];
    for (let i = 0; i < STAGE_LEVELS.length; i++) {
      play((id) => id === 'a' || i % 4 !== 0);
      levels.push(host().level);
      if (i < 9) until('pose');
    }
    assert.deepEqual(levels, [...STAGE_LEVELS]);
    until('stageEnd');
    assert.deepEqual(host().players.map((p) => [p.lives, p.out, p.stagePoints]), [[LIVES, false, STAGE_POINTS], [LIVES - 3, false, STAGE_POINTS]]);
    assert.equal(players[1].score, STAGE_POINTS);
    game.dispose();
  });

  it('puts you out after four misses, to watch until the next stage', () => {
    const { host, play, until, phones, game } = setup(['a', 'b', 'c'], 2);
    for (let i = 0; i < LIVES; i++) {
      play((id) => id !== 'c');
      if (i < LIVES - 1) until('pose');
    }
    assert.equal(host().players[2].out, true);
    until('play');
    assert.equal(phones.get('c')!.out, true);
    const { round } = host();
    game.onInput('c', { type: 'result', round, won: true });
    assert.equal(host().players[2].result, null, 'nothing to play');
    // The other two reporting is everyone.
    game.onInput('a', { type: 'result', round, won: true });
    game.onInput('b', { type: 'result', round, won: true });
    assert.equal(host().phase, 'result');
    until('stageEnd');
    assert.equal(host().players[2].stagePoints, pointsFor(LIVES - 1));
    assert.ok(pointsFor(LIVES - 1) < pointsFor(8) && pointsFor(9) < STAGE_POINTS);
    until('pose');
    assert.deepEqual(host().players.map((p) => [p.lives, p.out]), [[LIVES, false], [LIVES, false], [LIVES, false]]);
    game.dispose();
  });

  it('ends the stage early once one player is left, but plays on when there is only one to begin with', () => {
    const two = setup(['a', 'b']);
    for (let i = 0; i < LIVES; i++) {
      two.play((id) => id === 'a');
      if (i < LIVES - 1) two.until('pose');
    }
    two.until('stageEnd');
    assert.equal(two.host().inStage, LIVES);
    assert.equal(two.players[0].score, STAGE_POINTS);
    two.game.dispose();
    const one = setup(['a']);
    one.play(() => true);
    one.until('pose');
    assert.equal(one.host().inStage, 1);
    one.game.dispose();
  });

  it('counts a phone that never answers as a miss', () => {
    const { host, play, game } = setup(['a', 'b']);
    play((id) => (id === 'a' ? true : null));
    assert.deepEqual(host().players.map((p) => p.lives), [LIVES, LIVES - 1]);
    game.dispose();
  });

  it('passes pictures on to the TV a few dozen times a second, and drops nonsense', () => {
    const { host, until, seen, game } = setup(['a', 'b']);
    until('play');
    const { round } = host();
    const before = seen.length;
    for (let i = 0; i < 100; i++) {
      game.onInput('a', { type: 'pic', round, t: i / 100, over: null, s: [i, 'x', null, true] });
      mock.timers.tick(10);
    }
    const sent = seen.length - before;
    assert.ok(sent >= 20 && sent <= 27, `${sent} in a second`);
    assert.deepEqual(host().players[0].pic?.s.slice(1), ['x', null, true]);
    game.onInput('b', { type: 'pic', round: round + 1, t: 0, over: null, s: [] });
    game.onInput('b', { type: 'pic', round, t: 0, over: null, s: Array(99).fill(1) });
    mock.timers.tick(100);
    assert.equal(host().players[1].pic, null);
    assert.equal(readPic({ t: Infinity, s: [] }), null);
    assert.equal(readPic({ t: 1, s: [{}] }), null);
    assert.equal(readPic({ t: 1, s: ['x'.repeat(5000)] }), null);
    game.dispose();
  });

  it('practises one microgame at each level, with no lives to lose', () => {
    const { host, play, until, done, game } = setup(['a'], 1, 'noon');
    for (const level of [1, 2, 3]) {
      play(() => false);
      assert.deepEqual([host().microgameId, host().level, host().players[0].lives], ['noon', level, LIVES]);
      if (level < 3) until('pose');
    }
    mock.timers.tick(2_000);
    assert.ok(done());
    game.dispose();
  });
});
