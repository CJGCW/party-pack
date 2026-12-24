import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import type { PuzzleResult } from '../../shared/tickets/tickets';
import type { TossUpHostView, TossUpPlayerView } from '../../shared/games/tossUp';
import type { ConundrumHostView, ConundrumPlayerView } from '../../shared/games/conundrum';
import { conundrum } from './conundrum';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';
import { tossUp } from './tossUp';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

type Host = TossUpHostView | ConundrumHostView;
type Phone = TossUpPlayerView | ConundrumPlayerView;

/** Either game, past its introduction and ready for a buzz. The same rules for both, so the same tests. */
function play(def: MiniGameDefinition, players: number, tickets = false) {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, Phone>();
  const results: PuzzleResult[][] = [];
  let host = {} as Host;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => (host = v as Host),
    sendPlayer: (id, v) => views.set(id, v as Phone),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => {},
    showingQuestion: () => {},
    puzzleOver: (r) => void results.push(r),
  };
  const game = def.create(ctx, 'standard', { puzzles: 2, tickets });
  running.push(game);
  game.start();
  mock.timers.tick(4_000);
  const secret = () => {
    const g = game as unknown as { word?: string; puzzle?: { text: string } };
    return g.word ?? g.puzzle!.text;
  };
  const say = (id: string, right: boolean) => {
    const text = right ? secret() : 'WRONGWORD';
    game.onInput(`p${id}`, def === tossUp ? { type: 'answer', text } : { type: 'answer', word: text });
  };
  return {
    game,
    room,
    host: () => host,
    view: (i: number) => views.get(`p${i}`)!,
    buzz: (i: number) => game.onInput(`p${i}`, { type: 'buzz' }),
    right: (i: number) => say(`${i}`, true),
    wrong: (i: number) => say(`${i}`, false),
    wait: (i: number) => game.onInput(`p${i}`, { type: 'wait' }),
    think: (i: number) => game.onInput(`p${i}`, { type: 'think' }),
    shares: () => results.at(-1)?.map((r) => r.share),
    scores: () => room.map((p) => p.score),
    results,
  };
}

for (const def of [tossUp, conundrum]) {
  const open = def === tossUp ? 'revealing' : 'solve';
  const over = def === tossUp ? 'solved' : 'reveal';
  describe(`${def.info.name}: everyone can answer`, () => {
    it('the buzzer right gets all of it, anyone else right half', () => {
      const g = play(def, 4);
      g.buzz(0);
      g.right(1);
      g.wrong(2);
      g.wait(3);
      assert.equal(g.host().phase, 'buzzed', 'waits for the buzzer');
      g.right(0);
      assert.equal(g.host().phase, over);
      assert.deepEqual(g.shares(), [1, 0.5, 0, 0]);
      const [full, half, ...rest] = g.scores();
      assert.ok(full > 0);
      assert.equal(half, Math.round(full / 2));
      assert.deepEqual(rest, [0, 0]);
    });

    it('the buzzer wrong and one other right: it’s all theirs', () => {
      const g = play(def, 3);
      g.buzz(0);
      g.wrong(0);
      g.right(1);
      g.wrong(2);
      assert.deepEqual(g.shares(), [0, 1, 0]);
      assert.equal(g.scores()[0], 0);
      assert.ok(g.scores()[1] > 0);
    });

    it('the buzzer wrong and several others right: three quarters each', () => {
      const g = play(def, 4);
      g.buzz(3);
      g.right(0);
      g.right(1);
      g.wait(2);
      g.wrong(3);
      assert.deepEqual(g.shares(), [0.75, 0.75, 0, 0]);
      assert.equal(g.scores()[0], g.scores()[1]);
    });

    it('nobody right: everyone who answered is out, and it carries on for whoever waited', () => {
      const g = play(def, 4);
      g.buzz(0);
      g.wrong(1);
      g.wait(2);
      g.wrong(0);
      assert.equal(g.host().phase, 'buzzed', 'one still to decide');
      mock.timers.tick(45_000);
      assert.equal(g.host().phase, open);
      assert.equal(g.results.length, 0);
      assert.deepEqual([0, 1, 2, 3].map((i) => g.view(i).canBuzz), [false, false, true, true]);
      assert.deepEqual(g.host().answers.map((a) => a.playerId), ['p0', 'p1']);
      // The next buzz asks only who's left.
      g.buzz(3);
      assert.deepEqual([0, 1, 2, 3].map((i) => g.view(i).reply), [null, null, 'thinking', null]);
      g.right(1);
      g.right(3);
      assert.equal(g.host().phase, 'buzzed');
      g.wait(2);
      assert.deepEqual(g.shares(), [0, 0, 0, 1]);
    });

    it('nobody right and nobody waited: that’s the end of it', () => {
      const g = play(def, 2);
      g.buzz(0);
      g.wrong(1);
      g.wrong(0);
      assert.equal(g.host().phase, def === tossUp ? 'unsolved' : 'reveal');
      assert.deepEqual(g.shares(), [0, 0]);
    });

    it('minds can be changed until time’s up; doing nothing is waiting', () => {
      const g = play(def, 3);
      g.buzz(0);
      g.wrong(1);
      g.think(1);
      assert.equal(g.view(1).reply, 'thinking');
      g.wrong(1);
      g.wait(1);
      g.wait(2);
      g.right(2);
      mock.timers.tick(45_000);
      assert.deepEqual(g.shares(), [0, 0, 1], 'the buzzer ran out of time; the last thing anyone did counts');
    });

    it('keeps answers off the TV, and off everyone else’s phone, until they’re all in', () => {
      const g = play(def, 3);
      g.buzz(0);
      g.wrong(1);
      assert.deepEqual(g.host().players.map((p) => p.reply), ['thinking', 'answered', 'thinking']);
      assert.ok(!JSON.stringify([g.host(), g.view(0), g.view(2)]).includes('WRONGWORD'));
      assert.equal(g.view(1).myAnswer, 'WRONGWORD');
      g.wrong(0);
      assert.ok(!JSON.stringify([g.host(), g.view(2)]).includes('WRONGWORD'));
      g.wrong(0);
      g.right(0);
      assert.equal(g.view(0).myAnswer, 'WRONGWORD', 'the buzzer’s first answer is final');
    });

    it('alone, it’s as it always was', () => {
      const g = play(def, 1);
      g.buzz(0);
      g.right(0);
      assert.deepEqual(g.shares(), [1]);
      const h = play(def, 1);
      h.buzz(0);
      h.wrong(0);
      assert.deepEqual(h.shares(), [0]);
    });

    it('someone who’s left doesn’t hold it up', () => {
      const g = play(def, 3);
      g.buzz(0);
      g.right(0);
      g.wait(1);
      assert.equal(g.host().phase, 'buzzed');
      g.room[2].connected = false;
      mock.timers.tick(1_000);
      assert.equal(g.host().phase, over);
      assert.deepEqual(g.shares(), [1, 0, 0]);
    });
  });
}
