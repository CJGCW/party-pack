import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { GOLD_COLS, GOLD_ROWS, type BlockbustersHostView, type BlockbustersPlayerView, type Team } from '../../shared/games/blockbusters';
import type { PlayerInfo } from '../../shared/protocol';
import { Payout } from '../../shared/tickets/tickets';
import { blockbusters } from './blockbusters';
import { GoldRush, goldInitials } from './goldRush';
import type { GameContext, MiniGame } from './MiniGame';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

function play(players: number, tickets: boolean, puzzles = 3) {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, BlockbustersPlayerView>();
  const payout = new Payout('blockbusters', 'general', puzzles);
  let host = {} as BlockbustersHostView;
  let finished = false;
  let games = 0;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => (host = v as BlockbustersHostView),
    sendPlayer: (id, v) => views.set(id, v as BlockbustersPlayerView),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => (finished = true),
    showingQuestion: () => {},
    puzzleOver: (results, parts) => {
      games++;
      payout.add(results, parts);
    },
  };
  const game = blockbusters.create(ctx, 'general', { puzzles, tickets });
  running.push(game);
  game.start();
  const inside = game as unknown as { question: { correct: string[] } | null; gold: { rush: GoldRush | null } | null };
  const team = (t: Team) => room.filter((p) => views.get(p.id)!.myTeam === t).map((p) => p.id);
  const answerNow = () => inside.question!.correct[0].split('|')[0].trim();
  /** `who` answers for whatever hexagon's played next. */
  const take = (who: string, index: number) => {
    if (host.phase !== 'pick') mock.timers.tick(2_500);
    assert.equal(host.phase, 'pick');
    team(host.control).forEach((id) => game.onInput(id, { type: 'pick', index }));
    game.onInput(who, { type: 'buzz' });
    game.onInput(who, { type: 'answer', text: answerNow() });
    assert.equal(host.correct, true);
  };
  /** One team takes the row or column it needs. Its members take turns, unless told who answers. */
  const winGame = (t: Team, who = team(t)) => {
    const { cols, rows } = host;
    const line = t === 'red' ? Array.from({ length: rows }, (_, r) => r * cols) : Array.from({ length: cols }, (_, c) => c);
    line.forEach((i, n) => take(who[n % who.length], i));
    mock.timers.tick(2_500);
    assert.equal(host.phase, 'boardEnd');
    mock.timers.tick(5_000);
  };
  const rush = () => inside.gold!.rush!;
  const goldAnswer = (id: string, index: number, right: boolean) => {
    game.onInput(id, { type: 'pick', index });
    game.onInput(id, right ? { type: 'answer', text: rush().question?.correct[0].split('|')[0].trim() ?? 'x' } : { type: 'pass' });
  };
  return { game, room, team, winGame, goldAnswer, rush, host: () => host, view: (id: string) => views.get(id)!, done: () => finished, games: () => games, earned: () => new Map(payout.totals().map((e) => [e.id, e.tickets])) };
}

describe('Blockbusters: best of three', () => {
  for (const puzzles of [1, 5]) {
    it(`2–0 ends the match, whatever the puzzles setting (${puzzles})`, () => {
      const g = play(4, false, puzzles);
      g.winGame('red');
      assert.deepEqual(g.host().wins, { red: 1, white: 0 });
      assert.equal(g.host().phase, 'pick');
      g.winGame('red');
      assert.equal(g.host().phase, 'gameEnd', 'no Gold Rush without tickets');
      mock.timers.tick(20_000);
      assert.ok(g.done());
      assert.equal(g.games(), 2);
      for (const id of g.team('red')) assert.equal(g.earned().get(id), 100);
      for (const id of g.team('white')) assert.equal(g.earned().get(id), 10);
    });
  }

  it('2–1 pays both teams for what they won, and right answers earn none', () => {
    const g = play(3, false);
    g.winGame('red');
    g.winGame('white');
    assert.equal(g.host().phase, 'pick');
    g.winGame('white');
    assert.equal(g.host().phase, 'gameEnd');
    for (const id of g.team('red')) assert.equal(g.earned().get(id), 50);
    for (const id of g.team('white')) assert.equal(g.earned().get(id), 100);
  });
});

describe('Gold Rush', () => {
  /** Red wins 2–0, with p's `star` answering the most. */
  const offered = (players = 4) => {
    const g = play(players, true);
    const [first, second] = g.team('red');
    g.winGame('red', [first, second ?? first]);
    g.winGame('red', [first, second ?? first]);
    assert.equal(g.host().phase, 'goldOffer');
    return { ...g, first, second };
  };

  it('goes to whoever got the most right, the first to that many, and only they decide', () => {
    const g = offered();
    // Four hexagons a game, taken in turns: two each, and `first` got there first.
    assert.equal(g.host().gold!.player.id, g.first);
    assert.deepEqual([g.host().gold!.keep, g.host().gold!.play], [100, 200]);
    for (const id of ['p0', 'p1', 'p2', 'p3']) assert.equal(g.view(id).myGold, id === g.first);
    g.game.onInput(g.second, { type: 'gold', play: true });
    assert.equal(g.host().phase, 'goldOffer');
  });

  it('passes to the next one if they’ve left', () => {
    const g = offered();
    g.room.find((p) => p.id === g.first)!.connected = false;
    mock.timers.tick(1_000);
    assert.equal(g.host().gold!.player.id, g.second);
    g.game.onInput(g.second, { type: 'gold', play: true });
    assert.equal(g.host().phase, 'goldRush');
  });

  it('keeping, or never deciding, keeps what they won', () => {
    for (const decide of [true, false]) {
      const g = offered();
      if (decide) g.game.onInput(g.first, { type: 'gold', play: false });
      else mock.timers.tick(60_000);
      assert.equal(g.host().phase, 'gameEnd');
      for (const id of g.team('red')) assert.equal(g.earned().get(id), 100);
    }
  });

  it('a gold path doubles it for the whole team', () => {
    const g = offered();
    g.game.onInput(g.first, { type: 'gold', play: true });
    assert.equal(new Set(g.host().gold!.hexes.map((h) => h.letter)).size, GOLD_COLS * GOLD_ROWS);
    g.goldAnswer(g.second, 0, true);
    assert.equal(g.host().gold!.hexes[0].state, 'free', 'only the one player');
    g.goldAnswer(g.first, 2, false);
    assert.equal(g.host().gold!.hexes[2].state, 'black');
    for (const i of [0, 1, 7, 3]) g.goldAnswer(g.first, i, true);
    assert.equal(g.host().phase, 'goldRush');
    g.goldAnswer(g.first, 4, true);
    assert.equal(g.host().gold!.result, 'won');
    assert.deepEqual(g.host().gold!.path, [0, 1, 7, 3, 4]);
    for (const id of g.team('red')) assert.equal(g.earned().get(id), 200);
    for (const id of g.team('white')) assert.equal(g.earned().get(id), 10);
  });

  it('black all the way down ends it: nothing at all from the match', () => {
    const g = offered();
    g.game.onInput(g.first, { type: 'gold', play: true });
    for (const i of [2, 7, 12]) g.goldAnswer(g.first, i, false);
    assert.equal(g.host().phase, 'goldRush');
    g.goldAnswer(g.first, 17, false);
    assert.equal(g.host().gold!.result, 'blocked');
    for (const id of g.team('red')) assert.equal(g.earned().get(id), 0);
    for (const id of g.team('white')) assert.equal(g.earned().get(id), 10);
  });

  it('so does running out of time, and the clock never stops', () => {
    const g = offered();
    g.game.onInput(g.first, { type: 'gold', play: true });
    mock.timers.tick(30_000);
    g.goldAnswer(g.first, 0, true);
    mock.timers.tick(29_000);
    assert.equal(g.host().phase, 'goldRush');
    g.game.onInput(g.first, { type: 'pick', index: 1 });
    mock.timers.tick(1_000);
    assert.equal(g.host().gold!.result, 'time');
    for (const id of g.team('red')) assert.equal(g.earned().get(id), 0);
    mock.timers.tick(7_000);
    mock.timers.tick(20_000);
    assert.ok(g.done());
  });

  it('gives a letter for every word, up to five, and enough of them for new boards', () => {
    assert.equal(goldInitials('The Statue of Liberty | Statue of Liberty'), 'TSOL');
    assert.equal(goldInitials('Rudolph the Red-Nosed Reindeer'), 'RTRNR');
    const clues = Array.from({ length: 10 }, () => new GoldRush().questions).flat();
    assert.equal(new Set(clues).size, 200, 'ten boards without a repeat');
    assert.ok(clues.every((q) => goldInitials(q.correct[0]).length <= 5));
  });

  it('is never a topic', () => {
    assert.ok(!blockbusters.info.modes.some((m) => /gold/i.test(m.id)));
  });
});
