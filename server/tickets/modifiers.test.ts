import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { settle, type ModifierId, type PlayedModifier } from '../../shared/tickets/modifiers';
import { STANDINGS_MS } from '../../shared/timing';
import type { GameInfo } from '../../shared/protocol';
import type { Earned } from '../../shared/tickets/tickets';
import { GAMES } from '../games';
import type { GameContext, GameOptions, MiniGameDefinition } from '../games/MiniGame';
import { SAVES_DIR } from '../saves';
import type { ClientSocket, IO, Room as RoomType } from '../rooms';
import { ledger } from './ledger';
import { giveBackUnfinished } from './modifiers';

// ---- The sums ----

const paid = (...tickets: number[]): Earned[] => tickets.map((t, i) => ({ id: 'abcd'[i], tickets: t, note: '' }));
const p = (id: ModifierId, playerId = 'a', more: Partial<PlayedModifier> = {}): PlayedModifier => ({ playerId, id, ...more });
const work = (tickets: number[], played: PlayedModifier[], winners: string, losers = '', teams?: string[][]) => {
  const s = settle(paid(...tickets), played, { winners: [...winners], losers: [...losers], teams }, (id) => id.toUpperCase());
  return { ...s, tickets: s.earned.map((e) => e.tickets) };
};

describe('what modifiers do to the tickets', () => {
  it('Double stakes: everyone × 2', () => assert.deepEqual(work([45, 9, 0], [p('double')], 'a').tickets, [90, 18, 0]));

  it('Call it: won, lost and tied', () => {
    assert.deepEqual(work([45, 9], [p('call')], 'a').tickets, [135, 9]);
    const lost = work([9, 45, 30], [p('call')], 'b', 'a');
    assert.deepEqual(lost.tickets, [0, 50, 34], "it's split evenly, and the one over goes to whoever did best");
    assert.deepEqual(lost.earned.map((e) => e.why), [['Called it, and lost'], ['A called it and lost: +5'], ['A called it and lost: +4']]);
    assert.deepEqual(work([45, 45, 3], [p('call')], 'ab').tickets, [45, 45, 3]);
    assert.deepEqual(work([20, 45, 30, 5], [p('call')], 'b', 'd').tickets, [0, 52, 37, 11], "third of four hasn't won");
  });

  it('two callers: worked out together, whichever was first', () => {
    const both = [p('call', 'a'), p('call', 'b')];
    assert.deepEqual(work([40, 10], both, 'a', 'b').tickets, [130, 0]);
    assert.deepEqual(work([40, 10], [...both].reverse(), 'a', 'b').tickets, [130, 0]);
    const lost = work([30, 21, 50], both, 'c', 'b');
    assert.deepEqual(lost.tickets, [10, 15, 76]);
    assert.deepEqual(work([30, 21, 50], [...both].reverse(), 'c', 'b').tickets, lost.tickets);
  });

  it('Winner takes all: one winner, a tie and a team', () => {
    assert.deepEqual(work([45, 9, 5], [p('all', 'c')], 'a').tickets, [59, 0, 0]);
    assert.deepEqual(work([45, 45, 5], [p('all')], 'ab').tickets, [48, 47, 0]);
    assert.deepEqual(work([50, 5, 50, 5], [p('all')], 'ac', 'bd', [['a', 'c'], ['b', 'd']]).tickets, [55, 0, 55, 0]);
  });

  it('all three together, in order', () => {
    // Doubled to 90 and 18; A's tripled to 270; then all 288 to A.
    assert.deepEqual(work([45, 9], [p('double', 'b'), p('call', 'a'), p('all', 'b')], 'a').tickets, [288, 0]);
    assert.deepEqual(work([9, 45], [p('double', 'b'), p('call', 'a')], 'b', 'a').tickets, [0, 108]);
  });

  it('teams: a team wins outright together, and a loss goes to the other side', () => {
    const teams = [['a', 'c'], ['b', 'd']];
    assert.deepEqual(work([50, 5, 50, 5], [p('call')], 'ac', 'bd', teams).tickets, [150, 5, 50, 5]);
    assert.deepEqual(work([5, 50, 5, 50], [p('call')], 'bd', 'ac', teams).tickets, [0, 53, 5, 52]);
  });

  it('with no winner, Call it and Winner takes all go back, and Double stakes still counts', () => {
    const r = work([5, 5], [p('call'), p('all', 'b'), p('double', 'c')], '');
    assert.deepEqual(r.tickets, [10, 10]);
    assert.deepEqual(r.back.map((b) => b.id), ['call', 'all']);
  });

  it('never goes negative, and nothing appears or vanishes without Double stakes or a won call', () => {
    for (let n = 0; n < 4000; n++) {
      const count = 2 + (n % 3);
      const ids = 'abcd'.slice(0, count);
      const tickets = Array.from({ length: count }, () => Math.floor(Math.random() * 60));
      const winners = [...ids].filter(() => Math.random() < 0.4).join('');
      const played = [...ids].flatMap((id) => (Math.random() < 0.5 ? [p(Math.random() < 0.6 ? 'call' : 'all', id)] : []));
      const r = work(tickets, played, winners);
      assert.ok(r.tickets.every((t) => Number.isInteger(t) && t >= 0));
      const wonCall = winners.length === 1 && played.some((x) => x.id === 'call' && x.playerId === winners);
      if (!wonCall) assert.equal(r.tickets.reduce((a, b) => a + b), tickets.reduce((a, b) => a + b));
    }
  });

  it('Bounty Hunting: right, wrong and ties', () => {
    const owes = (played: PlayedModifier, losers: string) => work([1, 2, 3], [played], 'a', losers).owed.map((o) => `${o.who}:${o.bounties}`);
    const two = p('bounty', 'a', { bounties: ['Sing'] });
    assert.deepEqual([owes(two, 'b'), owes(two, 'a'), owes(two, '')], [['b:Sing'], ['a:Sing'], []]);
    assert.deepEqual(owes(two, 'ab'), [], 'a tie for last with two is nobody');
    const named = p('bounty', 'a', { bounties: ['Sing', 'Hop'], pick: 'b' });
    assert.deepEqual([owes(named, 'b'), owes(named, 'c'), owes(named, 'bc')], [['b:Sing,Hop'], [], ['b:Sing,Hop']]);
  });
});

// ---- In a room ----

/** What the made-up after-round game was given, and the game being played. */
let given: GameOptions | null = null;
let playing: { id: string; ctx: GameContext } | null = null;
let bounties = ['Sing', 'Hop'];
const made = (info: Partial<GameInfo> & { id: string }, more: Partial<MiniGameDefinition> = {}): MiniGameDefinition => ({
  info: { name: info.id, description: '', minPlayers: 1, maxPlayers: 8, modes: [{ id: 'standard', name: 'Standard', description: '' }], ...info },
  create: (ctx) => ({ start: () => (playing = { id: info.id, ctx }), onInput: () => {}, syncHost: () => {}, syncPlayer: () => {}, dispose: () => {} }),
  ...more,
});
const onOff = (id: string) => ({ id, options: [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }], noAny: true });
GAMES.push(
  made({ id: 'test-one' }),
  made({ id: 'test-two' }),
  made({ id: 'test-together', oneTeam: true }),
  made(
    { id: 'test-shop', afterRounds: true, choices: [onOff('style'), onOff('modifiers')] },
    {
      paysTickets: (choices) => choices?.style === 'on',
      drawBounty: (avoid) => bounties.find((b) => !avoid.includes(b)) ?? bounties[0] ?? null,
      create: (ctx, _mode, options) => ({ start: () => ((given = options), ctx.finish()), onInput: () => {}, syncHost: () => {}, syncPlayer: () => {}, dispose: () => {} }),
    },
  ),
);
process.env.PARTY_PACK_DEBUG = '0';
const { Room } = await import('../rooms');

const channel = { to: () => channel, emit: () => {} };
const as = (id: string) => ({ id, data: { playerId: id } }) as unknown as ClientSocket;
let room: RoomType;

function begin(players: string, holding: Record<string, ModifierId[]>, { games = ['test-one', 'test-two'], choices = {} as Record<string, string>, external = [] as string[] } = {}) {
  room = new Room('TEST', channel as unknown as IO, '', () => {});
  for (const [i, id] of [...players].entries()) room.players.set(id, { id, name: id.toUpperCase(), color: '#ffffff', score: 0, connected: true, isVip: i === 0, sessionId: id, socketId: id });
  ledger.change(() => {
    for (const [id, all] of Object.entries(holding)) for (const m of all) ledger.player(id).holding[m] = true;
  });
  const pool = room.state().wheelEntries.filter((e) => games.includes(e.gameId)).map((e) => e.id);
  room.settings = { ...room.settings, externalGames: external, rounds: 3, puzzlesPerRound: 1, enabled: [...pool, 'test-shop'], choices: { ...room.settings.choices, 'test-shop': { style: 'on', modifiers: 'on', gambles: 'off', ...choices } } };
  assert.equal(room.startSession(), null);
}
const stop = () => mock.timers.tick(room.state().spin!.stopsInMs);
const offers = (id: string) => room.state().spin!.window?.offers[id] ?? [];
const play = (id: string, m: ModifierId | null) => assert.equal(room.modifier(as(id), m), null);
const holds = (id: string) => Object.keys(ledger.player(id).holding).sort();
/** The game's over: these scored this many points and earned them as tickets (out of a 15-ticket pot). */
function over(points: Record<string, number>) {
  const { ctx } = playing!;
  ctx.puzzleOver!(Object.entries(points).map(([id, n]) => ({ id, points: 0, tickets: n })));
  for (const [id, n] of Object.entries(points)) ctx.addScore(id, n);
  ctx.finish();
}
const earned = () => Object.fromEntries(given!.finished!.earned.map((e) => [e.id, e.tickets]));

describe('playing modifiers', () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
    given = playing = null;
    bounties = ['Sing', 'Hop'];
  });
  afterEach(() => {
    room.returnToLobby();
    mock.timers.reset();
    for (const p of ledger.everyone()) ledger.resetTickets(p.name);
    ledger.change(() => {
      for (const id of 'abcd') ledger.player(id).holding = {};
    });
    rmSync(SAVES_DIR, { recursive: true, force: true });
  });

  it("doesn't wait when nobody has any", () => {
    begin('ab', { a: ['shield'], b: ['next'] });
    assert.equal(room.state().spin!.window, null);
  });

  it('is nowhere to be seen without tickets, or switched off', () => {
    for (const choices of [{ style: 'off' }, { modifiers: 'off' }] as Record<string, string>[]) {
      begin('ab', { a: ['double', 'next'] }, { choices });
      assert.equal(room.state().spin!.window, null);
      stop();
      mock.timers.tick(3000);
      over({ a: 20, b: 10 });
      mock.timers.tick(STANDINGS_MS);
      assert.equal(room.state().phase, 'spinning');
      assert.deepEqual(holds('a'), ['double', 'next']);
      room.returnToLobby();
    }
  });

  it('one each a game, and one Double stakes and one Winner takes all between everyone', () => {
    begin('abc', { a: ['double', 'all'], b: ['double', 'all', 'call'], c: ['double', 'call'] });
    assert.match(room.modifier(as('a'), 'double')!, /Wait/);
    stop();
    play('a', 'double');
    assert.deepEqual([offers('a'), offers('b'), offers('c')], [[], ['all', 'call'], ['call']]);
    play('b', 'call');
    assert.equal(room.state().phase, 'spinning');
    play('c', null);
    mock.timers.tick(1500);
    assert.equal(room.state().phase, 'game');
    assert.deepEqual([holds('a'), holds('b'), holds('c')], [['all'], ['all', 'double'], ['call', 'double']]);
    over({ a: 10, b: 30, c: 20 });
    assert.deepEqual(earned(), { a: 20, b: 180, c: 40 });
    assert.deepEqual(holds('b'), ['all', 'double'], 'used up');
  });

  it('a veto gives the rest back, spins to another game, and only works once a round', () => {
    for (let i = 0; i < 12; i++) {
      begin('abc', { a: ['veto', 'double'], b: ['double', 'veto'], c: ['bounty'] });
      stop();
      const was = room.state().spin!;
      play('b', 'double');
      play('c', 'bounty');
      play('a', 'veto');
      const now = room.state().spin!;
      assert.notEqual(now.entries[now.targetIndex].gameId, was.entries[was.targetIndex].gameId);
      assert.ok(!now.entries.some((e) => e.gameId === was.entries[was.targetIndex].gameId));
      assert.deepEqual([holds('a'), holds('b'), holds('c')], [['double'], ['double', 'veto'], ['bounty']]);
      stop();
      assert.deepEqual([offers('a'), offers('b'), offers('c')], [[], ['double'], ['bounty']]);
      room.returnToLobby();
    }
  });

  it("isn't offered a veto with nothing else to spin, or what doesn't fit a game played as one team or alone", () => {
    begin('ab', { a: ['veto', 'all', 'call', 'double', 'bounty'] }, { games: ['test-one'] });
    assert.deepEqual(offers('a'), ['all', 'call', 'double', 'bounty']);
    room.returnToLobby();
    begin('ab', { a: ['veto', 'all', 'call', 'double', 'bounty'] }, { games: ['test-together'], external: [] });
    assert.deepEqual(offers('a'), ['double']);
    room.returnToLobby();
    begin('a', { a: ['veto', 'all', 'call', 'double', 'bounty'] });
    assert.deepEqual(offers('a'), ['veto', 'double']);
  });

  it('Bounty Hunting with two: whoever loses, and two of them with Double stakes', () => {
    begin('ab', { a: ['bounty'], b: ['double'] });
    stop();
    play('a', 'bounty');
    assert.deepEqual(room.state().spin!.window!.played[0].bounties, ['Sing']);
    play('b', 'double');
    assert.deepEqual(room.state().spin!.window!.played[0].bounties, ['Sing', 'Hop']);
    mock.timers.tick(4000);
    over({ a: 5, b: 30 });
    assert.deepEqual(given!.owed, [{ who: 'a', from: 'a', bounties: ['Sing', 'Hop'] }]);
  });

  it('Bounty Hunting with three: they name someone, or it goes back', () => {
    begin('abc', { a: ['bounty'], b: ['bounty'] });
    stop();
    play('a', 'bounty');
    play('b', 'bounty');
    assert.match(room.modifier(as('a'), null, 'a')!, /can't/);
    assert.equal(room.modifier(as('a'), null, 'c'), null);
    assert.equal(room.state().phase, 'spinning', "B hasn't said");
    mock.timers.tick(10_000);
    assert.equal(room.state().phase, 'game');
    assert.deepEqual([holds('a'), holds('b')], [[], ['bounty']]);
    over({ a: 5, b: 30, c: 1 });
    assert.deepEqual(given!.owed, [{ who: 'c', from: 'a', bounties: ['Sing'] }]);
  });

  it("isn't offered without any bounties", () => {
    bounties = [];
    begin('ab', { a: ['bounty'] });
    assert.equal(room.state().spin!.window, null);
  });

  it('Pick the next game: between rounds, the first to press it, and not before the first', () => {
    begin('ab', { a: ['next'], b: ['next', 'veto'] });
    const round = () => {
      if (room.state().phase === 'spinning') mock.timers.tick(room.state().spin!.msLeft);
      over({ a: 20, b: 10 });
      mock.timers.tick(STANDINGS_MS);
    };
    round();
    assert.equal(room.state().phase, 'picking');
    assert.equal(room.pickNext(as('b'), { use: true }), null);
    assert.ok(room.pickNext(as('a'), { use: true }));
    assert.deepEqual([holds('a'), holds('b')], [['next'], ['veto']]);
    const game = room.state().picking!.games.find((g) => g.id.startsWith('test-two'))!;
    assert.equal(room.pickNext(as('b'), { game: game.id }), null);
    const { spin } = room.state();
    assert.deepEqual([spin!.pickedBy, spin!.entries[spin!.targetIndex].gameId], ['b', 'test-two']);
    assert.equal(spin!.window, null, "that was B's one for this game");
    mock.timers.tick(3000);
    assert.equal(playing!.id, 'test-two');
    round();
    assert.equal(room.pickNext(as('a'), { use: false }), null);
    assert.equal(room.state().phase, 'spinning');
    assert.deepEqual(holds('a'), ['next']);
    round();
    assert.equal(room.state().phase, 'results', "it isn't offered after the last");
  });

  it('a vetoed pick goes back to whoever picked', () => {
    begin('ab', { a: ['next'] });
    mock.timers.tick(room.state().spin!.msLeft);
    ledger.change(() => (ledger.player('b').holding.veto = true));
    over({ a: 20, b: 10 });
    mock.timers.tick(STANDINGS_MS);
    room.pickNext(as('a'), { use: true });
    room.pickNext(as('a'), { game: room.state().picking!.games[0].id });
    play('b', 'veto');
    assert.deepEqual([holds('a'), holds('b')], [['next'], []]);
    assert.equal(room.state().spin!.pickedBy, null);
  });

  it('goes back if the round is abandoned, or the server stops', () => {
    begin('ab', { a: ['double'] });
    stop();
    play('a', 'double');
    mock.timers.tick(1500);
    assert.deepEqual([room.state().phase, holds('a')], ['game', []]);
    giveBackUnfinished();
    assert.deepEqual(holds('a'), ['double']);
    room.returnToLobby();
    assert.deepEqual(holds('a'), ['double']);
    begin('ab', {});
    stop();
    play('a', 'double');
    room.returnToLobby();
    assert.deepEqual(holds('a'), ['double']);
  });

  it("the old doubler is Double stakes now, and doesn't go off by itself", () => {
    begin('ab', { a: ['double'] });
    mock.timers.tick(room.state().spin!.msLeft);
    over({ a: 20, b: 10 });
    assert.deepEqual([earned(), holds('a')], [{ a: 20, b: 10 }, ['double']]);
  });
});
