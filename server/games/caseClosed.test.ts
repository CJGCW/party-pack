import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { AMOUNTS, CASES, OPENINGS, money, type CaseChoice, type CaseHostView, type CasePlayerView } from '../../shared/games/caseClosed';
import type { PlayerInfo } from '../../shared/protocol';
import { bankersOffer, caseClosed, moneyPoints } from './caseClosed';
import type { GameContext, MiniGame } from './MiniGame';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

function play(players: number, puzzles = 3) {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, CasePlayerView>();
  const sent: CaseHostView[] = [];
  let finished = false;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => sent.push(structuredClone(v) as CaseHostView),
    sendPlayer: (id, v) => views.set(id, v as CasePlayerView),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => (finished = true),
    showingQuestion: () => {},
  };
  const game = caseClosed.create(ctx, 'standard', { puzzles });
  running.push(game);
  game.start();
  const inside = (game as unknown as { inside: number[] }).inside;
  const host = () => sent[sent.length - 1];
  const closed = () => Array.from({ length: CASES }, (_, i) => i + 1).filter((n) => n !== host().ours && !host().opened.some((o) => o.number === n));
  const openOne = () => {
    game.onInput(host().turn!.id, { type: 'case', number: closed()[0] });
    mock.timers.tick(1_200);
    mock.timers.tick(1_800);
  };
  /** Opens cases up to the next offer (choosing ours first if need be). */
  const toOffer = () => {
    if (host().phase === 'choose') game.onInput(host().turn!.id, { type: 'case', number: 7 });
    while (host().phase === 'pick') openOne();
    assert.equal(host().phase, 'call');
    mock.timers.tick(2_600);
  };
  const say = (choices: Record<string, CaseChoice>) => {
    for (const [id, choice] of Object.entries(choices)) game.onInput(id, { type: 'choice', choice });
  };
  return { game, room, inside, sent, host, view: (id: string) => views.get(id)!, openOne, toOffer, say, finished: () => finished };
}

describe('Case Closed', () => {
  it('one player picks the case, then everyone takes turns opening the rest', () => {
    const g = play(3);
    const chooser = g.host().turn!.id;
    const other = g.room.find((p) => p.id !== chooser)!.id;
    g.game.onInput(other, { type: 'case', number: 4 });
    assert.equal(g.host().ours, null, 'only the one picked can choose');
    g.game.onInput(chooser, { type: 'case', number: 7 });
    assert.equal(g.host().ours, 7);
    const turns: string[] = [];
    for (let i = 0; i < 6; i++) {
      turns.push(g.host().turn!.id);
      g.openOne();
    }
    assert.equal(new Set(turns.slice(0, 3)).size, 3);
    assert.deepEqual(turns.slice(0, 3), turns.slice(3));
    assert.equal(g.host().phase, 'call');
  });

  it("ours can't be opened, nor one twice", () => {
    const g = play(1);
    g.game.onInput('p0', { type: 'case', number: 7 });
    g.game.onInput('p0', { type: 'case', number: 7 });
    assert.equal(g.host().phase, 'pick');
    g.openOne();
    g.game.onInput('p0', { type: 'case', number: 1 });
    assert.equal(g.host().phase, 'pick');
  });

  it('never sends what is in a case before it opens', () => {
    const g = play(2);
    for (let r = 0; r < OPENINGS.length; r++) {
      g.toOffer();
      g.say({ p0: 'no', p1: 'no' });
      mock.timers.tick(3_500);
    }
    g.say({ p0: 'keep', p1: 'swap' });
    mock.timers.tick(3_500);
    for (const v of g.sent) {
      assert.equal(v.oursCents, null);
      assert.ok(v.other === null || v.other.cents === null);
      if (v.phase === 'opening') assert.ok(!v.opened.some((o) => o.number === v.current));
    }
  });

  it('everyone gets the same offer, decides alone, and is kept secret until all have', () => {
    const g = play(3);
    g.toOffer();
    const offer = g.host().offer!;
    for (const p of g.room) assert.equal(g.view(p.id).offer, offer);
    g.say({ p0: 'deal' });
    assert.equal(g.host().phase, 'offer');
    assert.deepEqual(g.host().players.map((p) => [p.answered, p.choice, p.cents]), [[true, null, null], [false, null, null], [false, null, null]]);
    g.say({ p0: 'no' });
    assert.equal(g.view('p0').myChoice, 'deal', "can't change your mind");
    g.say({ p1: 'no', p2: 'no' });
    assert.equal(g.host().phase, 'decided');
    assert.deepEqual(g.host().players.map((p) => p.cents), [offer, null, null]);
    mock.timers.tick(3_500);
    assert.deepEqual([g.host().phase, g.host().round, g.host().toOpen], ['pick', 2, 5]);
    // Someone who's dealt still takes turns, but gets no more offers.
    const turns = new Set<string>();
    for (let i = 0; i < 5; i++) {
      turns.add(g.host().turn!.id);
      g.openOne();
    }
    assert.ok(turns.has('p0'));
    mock.timers.tick(2_600);
    assert.equal(g.view('p0').canChoose, false);
    g.say({ p0: 'deal', p1: 'no', p2: 'no' });
    assert.equal(g.host().players[0].cents, offer);
  });

  it('no answer is no deal', () => {
    const g = play(2);
    g.toOffer();
    mock.timers.tick(20_000);
    assert.deepEqual(g.host().players.map((p) => p.choice), ['no', 'no']);
  });

  it('opens it as soon as everyone has dealt', () => {
    const g = play(2);
    g.toOffer();
    const offer = g.host().offer!;
    g.say({ p0: 'deal', p1: 'deal' });
    mock.timers.tick(3_500);
    assert.equal(g.host().phase, 'final');
    mock.timers.tick(2_600);
    assert.equal(g.host().oursCents, g.inside[6]);
    assert.deepEqual(g.host().players.map((p) => [p.cents, p.winner]), [[offer, true], [offer, true]]);
    assert.deepEqual(g.room.map((p) => p.score), [3000, 3000]);
    mock.timers.tick(9_000);
    assert.ok(g.finished(), 'one game, however many puzzles');
  });

  it('goes to the last two cases, then keep or swap', () => {
    const g = play(2);
    for (let r = 0; r < OPENINGS.length; r++) {
      g.toOffer();
      assert.equal(g.host().round, r + 1);
      g.say({ p0: 'no', p1: 'no' });
      mock.timers.tick(3_500);
    }
    assert.equal(g.host().phase, 'swap');
    assert.equal(g.host().opened.length, CASES - 2);
    const other = g.host().other!.number;
    g.say({ p0: 'keep', p1: 'swap' });
    mock.timers.tick(3_500);
    mock.timers.tick(2_600);
    assert.deepEqual(g.host().players.map((p) => p.cents), [g.inside[6], g.inside[other - 1]]);
    const winner = g.inside[6] > g.inside[other - 1] ? 0 : 1;
    assert.equal(g.room[winner].score, 3000);
    assert.ok(g.room[1 - winner].score < 3000);
  });

  it('plays on by itself if people stop, or leave', () => {
    const g = play(3);
    g.room[1].connected = false;
    for (let t = 0; t < 900 && !g.finished(); t++) mock.timers.tick(1_000);
    assert.ok(g.finished());
    assert.ok(g.sent.every((v) => v.phase === 'choose' || v.turn?.id !== 'p1'));
  });

  it('the Banker is mean early and fair late, and never offers more than is there', () => {
    assert.ok(bankersOffer(AMOUNTS, 1, 0) < bankersOffer(AMOUNTS, 5, 0));
    assert.equal(bankersOffer([10_000, 30_000], 9, 0), 20_000);
    assert.equal(bankersOffer([1, 100], 9, 0), 51);
    for (let n = 0; n < 500; n++) {
      const left = [...AMOUNTS].sort(() => Math.random() - 0.5).slice(0, 2 + (n % 19));
      const offer = bankersOffer(left, 1 + (n % 9));
      assert.ok(Number.isInteger(offer) && offer >= 1 && offer <= Math.max(...left));
    }
    assert.deepEqual([money(1), money(100_000_000), money(750_00), money(51)], ['$0.01', '$1,000,000', '$750', '$0.51']);
  });

  it('points go by money, and only the most gets them all', () => {
    assert.deepEqual(moneyPoints([100_000_00, 50_000_00, 99_999_00, 1], 2), [2000, 1000, 1980, 0]);
  });
});
