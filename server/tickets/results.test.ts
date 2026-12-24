import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { Room, type IO } from '../rooms';
import { ledger } from './ledger';
import { RESULTS_FILE, SAVES_DIR, type ResultRecord } from '../saves';

const channel = { to: () => channel, emit: () => {} };

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  mock.timers.reset();
  rmSync(SAVES_DIR, { recursive: true, force: true });
});

describe('the results file', () => {
  it('gets a line for each player here, each puzzle, whatever the style', () => {
    assert.ok(!SAVES_DIR.includes('party-pack\\saves') && !SAVES_DIR.includes('party-pack/saves'), 'tests write somewhere of their own');
    const room = new Room('TEST', channel as unknown as IO, '', () => {});
    for (const [i, id] of ['a', 'b', 'gone'].entries()) {
      room.players.set(id, { id, name: id.toUpperCase(), color: '#ffffff', score: 0, connected: id !== 'gone', isVip: i === 0, sessionId: id, socketId: id });
    }
    room.settings = { ...room.settings, externalGames: [], enabled: ['longest-word:standard'], rounds: 1, puzzlesPerRound: 2 };
    assert.equal(room.startSession(), null);
    for (let i = 0; i < 10_000 && room.state().phase !== 'results'; i++) mock.timers.tick(100);
    room.returnToLobby();
    const lines = readFileSync(RESULTS_FILE, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as ResultRecord);
    assert.deepEqual(lines.map((l) => l.player), ['A', 'B', 'A', 'B']);
    assert.ok(lines.every((l) => l.game === 'Longest Word' && l.mode === 'standard' && l.share === 0 && l.seconds > 5 && l.seconds < 200), JSON.stringify(lines));
  });
});

describe("resetting what's saved", () => {
  it('is only for the lobby, and tells it what is left', () => {
    const room = new Room('TEST', channel as unknown as IO, '', () => {});
    ledger.add('Alex', 20, 'x');
    ledger.add('Sam', 30, 'x');
    assert.equal(room.resetSaved('tickets', 'alex'), null);
    assert.equal(ledger.tickets('Alex'), 0);
    assert.equal(ledger.tickets('Sam'), 30);
    room.players.set('a', { id: 'a', name: 'A', color: '#ffffff', score: 0, connected: true, isVip: true, sessionId: 'a', socketId: 'a' });
    assert.equal(room.startSession(), null);
    assert.notEqual(room.resetSaved('tickets', null), null);
    assert.equal(ledger.tickets('Sam'), 30);
    room.returnToLobby();
    ledger.resetTickets(null);
  });
});
