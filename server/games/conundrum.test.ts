import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { ConundrumHostView, ConundrumPlayerView } from '../../shared/games/conundrum';
import type { PlayerInfo } from '../../shared/protocol';
import { conundrum } from './conundrum';
import { CONUNDRUMS, drawable, scramble } from './conundrum/words';
import { hasDefinition } from './definitions';
import { checkWord } from './longestWord/solver';
import type { GameContext, MiniGame } from './MiniGame';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

function play(players: number) {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, ConundrumPlayerView>();
  let host = {} as ConundrumHostView;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => (host = v as ConundrumHostView),
    sendPlayer: (id, v) => views.set(id, v as ConundrumPlayerView),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => {},
    showingQuestion: () => {},
  };
  const game = conundrum.create(ctx, 'standard', { puzzles: 2 });
  running.push(game);
  game.start();
  return { game, room, view: (id: string) => views.get(id)!, host: () => host, word: () => (game as unknown as { word: string }).word };
}
const sorted = (s: string) => [...s].sort().join('');

describe('Conundrum', () => {
  it('has plenty of familiar words, each the only answer, from Longest Word’s letters', () => {
    assert.ok(CONUNDRUMS.length > 1000, `${CONUNDRUMS.length}`);
    assert.equal(new Set(CONUNDRUMS.map(sorted)).size, CONUNDRUMS.length);
    for (const w of CONUNDRUMS) {
      assert.equal(w.length, 9);
      assert.ok(drawable(w), w);
      assert.equal(checkWord(w, [...w]), null);
      assert.ok(hasDefinition(w), `${w} has no definition`);
    }
    // Only one K comes off the piles.
    assert.equal(drawable('KNAPSACKS'), false);
  });

  it('mixes the letters up without giving the word away', () => {
    for (const w of CONUNDRUMS) {
      const mixed = scramble(w);
      assert.equal(sorted(mixed), sorted(w));
      for (let i = 0; i + 3 < 9; i++) assert.ok(!w.includes(mixed.slice(i, i + 4)), `${mixed} for ${w}`);
    }
  });

  it('keeps the letters face down until the clock starts, and the word secret until the end', () => {
    const g = play(2);
    assert.equal(g.host().letters, '');
    g.game.onInput('p0', { type: 'buzz' });
    assert.equal(g.host().phase, 'ready', 'no buzzing early');
    mock.timers.tick(3_000);
    assert.equal(sorted(g.host().letters), sorted(g.word()));
    assert.equal(g.host().answer, null);
    mock.timers.tick(30_000);
    assert.equal(g.host().phase, 'reveal');
    assert.equal(g.host().answer?.word, g.word());
    assert.deepEqual(g.host().answers, []);
  });

  it('the first to buzz stops the clock, and scores more for being quick', () => {
    const g = play(2);
    mock.timers.tick(3_000);
    mock.timers.tick(15_000);
    g.game.onInput('p1', { type: 'buzz' });
    g.game.onInput('p0', { type: 'buzz' });
    assert.equal(g.view('p1').answering, true);
    assert.equal(g.view('p0').canBuzz, false);
    mock.timers.tick(10_000);
    assert.equal(g.host().clockLeft, 15_000, 'the clock has stopped');
    g.game.onInput('p0', { type: 'answer', word: g.word() });
    assert.equal(g.host().phase, 'buzzed', 'nothing’s settled till the buzzer answers');
    g.game.onInput('p1', { type: 'answer', word: g.word().toLowerCase() });
    assert.deepEqual(g.host().answers.map((a) => [a.playerId, a.correct, a.points]), [['p1', true, 650], ['p0', true, 325]]);
    assert.deepEqual(g.room.map((p) => p.score), [325, 650]);
  });

  it('a wrong answer or running out of time puts you out, and the clock carries on', () => {
    const g = play(3);
    mock.timers.tick(3_000);
    mock.timers.tick(10_000);
    g.game.onInput('p0', { type: 'buzz' });
    g.game.onInput('p1', { type: 'wait' });
    g.game.onInput('p2', { type: 'wait' });
    g.game.onInput('p0', { type: 'answer', word: 'ABCDEFGHI' });
    assert.equal(g.host().phase, 'solve');
    assert.equal(g.host().msLeft, 20_000);
    assert.equal(g.view('p0').canBuzz, false);
    g.game.onInput('p0', { type: 'buzz' });
    assert.equal(g.host().phase, 'solve');
    mock.timers.tick(19_000);
    g.game.onInput('p1', { type: 'buzz' });
    mock.timers.tick(12_000);
    assert.equal(g.view('p1').out, true);
    assert.equal(g.host().msLeft, 3_000, 'a last chance for the others');
    g.game.giveUp!('p2');
    assert.equal(g.host().phase, 'reveal', 'nobody left in');
  });
});
