import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { GambleId } from '../../shared/tickets/gambles';
import type { GameInfo } from '../../shared/protocol';
import { config } from '../config';
import { GAMES } from '../games';
import type { GameContext, MiniGameDefinition } from '../games/MiniGame';
import type { ClientSocket, IO, Room as RoomType } from '../rooms';
import { RESULTS_FILE, SAVES_DIR } from '../saves';
import { ledger } from './ledger';

// When the Queen stops people, in a real room with made-up games.

let playing: { id: string; ctx: GameContext } | null = null;
const made = (info: Partial<GameInfo> & { id: string }, more: Partial<MiniGameDefinition> = {}): MiniGameDefinition => ({
  info: { name: info.id, description: '', minPlayers: 1, maxPlayers: 8, modes: [{ id: 'standard', name: 'Standard', description: '' }], ...info },
  create: (ctx) => ({ start: () => (playing = { id: info.id, ctx }), onInput: () => {}, syncHost: () => {}, syncPlayer: () => {}, dispose: () => {} }),
  ...more,
});
const onOff = (id: string) => ({ id, options: [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }], noAny: true });
GAMES.push(
  made({ id: 'test-game' }),
  made({ id: 'test-shop', afterRounds: true, choices: [onOff('style'), onOff('gambles')] }, { paysTickets: (choices) => choices?.style === 'on' }),
);
process.env.PARTY_PACK_DEBUG = '0';
const { Room } = await import('../rooms');

const channel = { to: () => channel, emit: () => {} };
let room: RoomType;

/** Starts an evening, and plays the first round up to its last moment: the shop. */
function begin(tickets: Record<string, number>, choices: Record<string, string> = {}, rounds = 2) {
  room = new Room('TEST', channel as unknown as IO, '', () => {});
  Object.entries(tickets).forEach(([id, n], i) => {
    room.players.set(id, { id, name: id.toUpperCase(), color: '#ffffff', score: 0, connected: true, isVip: i === 0, sessionId: id, socketId: id });
    ledger.add(id, n, 'test');
  });
  const pool = room.state().wheelEntries.filter((e) => e.gameId === 'test-game').map((e) => e.id);
  room.settings = { ...room.settings, externalGames: [], rounds, puzzlesPerRound: 1, enabled: [...pool, 'test-shop'], choices: { ...room.settings.choices, 'test-shop': { style: 'on', gambles: 'on', ...choices } } };
  assert.equal(room.startSession(), null);
  round();
}
function round() {
  playing = null;
  for (let i = 0; i < 400 && playing === null; i++) mock.timers.tick(100);
  const ids = [...room.players.keys()];
  playing!.ctx.puzzleOver!(ids.map((id) => ({ id, points: 0, tickets: 0 })));
  ids.forEach((id, i) => playing!.ctx.addScore(id, i + 1));
  playing!.ctx.finish();
  assert.equal(playing!.id, 'test-shop');
}
const wait = (ms: number) => {
  for (let t = 0; t < ms; t += 100) mock.timers.tick(100);
};
const leaveShop = () => playing!.ctx.finish();
const gambling = () => room.state().gameId === 'gamble';
/** Everybody's stopped by whatever `chance` says. */
const rolling = (n: number, then: () => void) => {
  const m = mock.method(Math, 'random', () => n);
  then();
  m.mock.restore();
};
const lastGamble = () => ledger.extra<GambleId>('lastGamble');

describe('being stopped by the Queen', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
  afterEach(() => {
    config.gamble = '';
    room.returnToLobby();
    mock.timers.reset();
    ledger.resetTickets(null);
    rmSync(SAVES_DIR, { recursive: true, force: true });
  });

  it('is one time in twenty, after the counter, and then come the standings', () => {
    begin({ a: 50, b: 50 });
    rolling(0.051, leaveShop);
    assert.equal(room.state().phase, 'standings');
    room.returnToLobby();
    begin({ a: 50, b: 50 });
    assert.ok(!gambling());
    rolling(0.049, leaveShop);
    assert.ok(gambling());
    // Both of them, one after the other: they say nothing, so that's no.
    wait(30_000);
    assert.ok(gambling());
    wait(3_000);
    assert.ok(gambling(), 'the second');
    wait(33_000);
    assert.equal(room.state().phase, 'standings');
  });

  it("isn't for anyone with fewer than ten tickets, or who isn't there", () => {
    begin({ a: 9, b: 50 });
    room.players.get('b')!.connected = false;
    rolling(0, leaveShop);
    assert.equal(room.state().phase, 'standings');
  });

  it('is nowhere to be seen without tickets, or switched off, even when it is forced', () => {
    for (const choices of [{ style: 'off' }, { gambles: 'off' }] as Record<string, string>[]) {
      config.gamble = 'a: derby';
      begin({ a: 50, b: 50 }, choices);
      rolling(0, leaveShop);
      assert.equal(room.state().phase, 'standings');
      room.returnToLobby();
    }
  });

  it('is never the same gamble twice running, and never a dare without the results for one', () => {
    let last: GambleId | undefined;
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      config.gamble = 'a';
      begin({ a: 50, b: 50 });
      leaveShop();
      assert.ok(gambling());
      assert.notEqual(lastGamble(), last);
      last = lastGamble();
      seen.add(last!);
      room.returnToLobby();
    }
    assert.ok(seen.size >= 6 && !seen.has('dare'), [...seen].join());
  });

  it('happens after the last round too, before the results', () => {
    config.gamble = 'A: derby';
    begin({ a: 50, b: 50 }, {}, 1);
    leaveShop();
    assert.ok(gambling());
    wait(33_000);
    assert.notEqual(room.state().phase, 'game');
  });

  it('gives the bet back if the evening is ended, and leaves scores and results alone', () => {
    config.gamble = 'A: derby';
    begin({ a: 50, b: 50 });
    const scores = JSON.stringify(room.state().players.map((p) => p.score));
    leaveShop();
    room.handleInput({ id: 'a', data: { playerId: 'a' } } as unknown as ClientSocket, { type: 'bet', amount: 40 });
    assert.equal(ledger.tickets('a'), 10);
    assert.equal(JSON.stringify(room.state().players.map((p) => p.score)), scores);
    room.returnToLobby();
    assert.equal(ledger.tickets('a'), 50);
    assert.equal(readFileSync(RESULTS_FILE, 'utf8').trim().split('\n').length, 2, 'only the game itself is in there');
  });
});
