import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { STANDINGS_MS } from '../shared/timing';
import { Room, pickChooser, type ClientSocket, type IO } from './rooms';

const channel = { to: () => channel, emit: () => {} };
const silentIo = channel as unknown as IO;

function sessionRoom(externalGames: string[], enabled?: string[]) {
  const room = new Room('TEST', silentIo, '', () => {});
  for (const [i, id] of ['a', 'b', 'c'].entries()) {
    room.players.set(id, { id, name: id, color: '#fff', score: 0, connected: true, isVip: i === 0, sessionId: id, socketId: id });
  }
  room.settings = { ...room.settings, externalGames, rounds: 3, ...(enabled ? { enabled } : {}) };
  assert.equal(room.startSession(), null);
  return room;
}
const as = (id: string) => ({ data: { playerId: id } }) as unknown as ClientSocket;
/** The round's wheel has finished its countdown and whatever it landed on is starting. */
const internals = (room: Room) => room as unknown as { session: { losers: string[]; round: number }; nextRound(): void; wheelChoice: unknown; spin: unknown };

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => mock.timers.reset());

describe('picking the wheel', () => {
  it('goes to the loser, or one of them if they tied', () => {
    assert.deepEqual(pickChooser(['b'], ['a', 'b', 'c'], 'a'), { id: 'b', isLoser: true });
    for (let i = 0; i < 20; i++) assert.ok(['b', 'c'].includes(pickChooser(['b', 'c'], ['a', 'b', 'c'], 'a')!.id));
  });

  it('goes to the VIP with no loser, or if the loser has left', () => {
    assert.deepEqual(pickChooser([], ['a', 'b'], 'a'), { id: 'a', isLoser: false });
    assert.deepEqual(pickChooser(['c'], ['a', 'b'], 'a'), { id: 'a', isLoser: false });
    assert.deepEqual(pickChooser([], ['b'], null), { id: 'b', isLoser: false });
    assert.equal(pickChooser([], [], null), null);
  });
});

describe('two wheels', () => {
  it('with no other games, spins straight away as ever', () => {
    const room = sessionRoom([]);
    assert.equal(room.state().phase, 'spinning');
    assert.equal(room.state().spin!.wheel, null);
    room.returnToLobby();
  });

  it('with only other games, spins them straight away', () => {
    const room = sessionRoom(['Catan'], []);
    assert.equal(room.state().phase, 'spinning');
    assert.deepEqual(room.state().spin!.entries.map((e) => e.label), ['Catan']);
    room.returnToLobby();
  });

  it('with both, the VIP picks first, and each wheel holds only its own games', () => {
    const room = sessionRoom(['Catan', 'Charades']);
    const choice = room.state().wheelChoice!;
    assert.equal(room.state().phase, 'choosing');
    assert.deepEqual([choice.chooserId, choice.isLoser], ['a', false]);
    assert.equal(room.chooseWheel(as('a'), 'other'), null);
    const spin = room.state().spin!;
    assert.equal(spin.wheel, 'other');
    assert.deepEqual(spin.entries.map((e) => e.label).sort(), ['Catan', 'Charades']);
    room.returnToLobby();

    const again = sessionRoom(['Catan']);
    again.chooseWheel(as('a'), 'app');
    assert.ok(again.state().spin!.entries.every((e) => e.gameId !== 'external'));
    assert.ok(again.state().spin!.entries.length > 1);
    again.returnToLobby();
  });

  it('only the chooser can pick', () => {
    const room = sessionRoom(['Catan']);
    assert.ok(room.chooseWheel(as('b'), 'app'));
    assert.ok(room.chooseWheel(as('a'), 'nonsense' as 'app'));
    assert.equal(room.state().phase, 'choosing');
    room.returnToLobby();
  });

  it("the next round's choice goes to the last round's loser", () => {
    const room = sessionRoom(['Catan']);
    const r = internals(room);
    room.chooseWheel(as('a'), 'other');
    r.spin = null;
    r.session.losers = ['c'];
    r.nextRound();
    assert.deepEqual([room.state().wheelChoice!.chooserId, room.state().wheelChoice!.isLoser], ['c', true]);
    assert.equal(room.state().session!.round, 2);
    room.returnToLobby();
  });

  it('picks a wheel if nobody does, and the lobby clears a choice', () => {
    const room = sessionRoom(['Catan']);
    mock.timers.tick(15_001);
    assert.equal(room.state().phase, 'spinning');
    assert.ok(room.state().spin!.wheel);
    room.returnToLobby();

    const left = sessionRoom(['Catan']);
    left.returnToLobby();
    assert.equal(left.state().wheelChoice, null);
    assert.equal(left.state().phase, 'lobby');
  });
});

describe('pausing', () => {
  /** The round's over: on to the standings. */
  const standings = (room: Room) => {
    const r = room as unknown as { spin: unknown; showStandings(): void };
    r.spin = null;
    r.showStandings();
  };

  it("the VIP's pause holds the standings until they resume, then the next round starts", () => {
    const room = sessionRoom([]);
    standings(room);
    assert.equal(room.setPaused(true), null);
    mock.timers.tick(STANDINGS_MS + 60_000);
    assert.equal(room.state().phase, 'standings');
    assert.deepEqual(room.state().session && { paused: room.state().session!.paused, holding: room.state().session!.holding }, { paused: true, holding: true });
    const round = internals(room).session.round;
    assert.equal(room.setPaused(false), null);
    assert.equal(internals(room).session.round, round + 1);
    assert.equal(room.state().phase, 'spinning');
    assert.equal(room.state().session!.paused, false);
  });

  it('resumed before the standings end, it carries on as usual', () => {
    const room = sessionRoom([]);
    standings(room);
    room.setPaused(true);
    room.setPaused(false);
    mock.timers.tick(STANDINGS_MS);
    assert.equal(room.state().phase, 'spinning');
  });

  it("there's nothing to pause outside a session, and going back to the lobby clears it", () => {
    const room = sessionRoom([]);
    room.setPaused(true);
    room.returnToLobby();
    assert.equal(room.state().session, null);
    assert.notEqual(room.setPaused(true), null);
  });
});

describe('a round result the game says', () => {
  it('overrides the points: everyone lost means a loser picks the next wheel', () => {
    const room = sessionRoom(['Uno']);
    const r = room as unknown as { wheelChoice: unknown; spin: unknown; launchGame(id: string, m?: string, mg?: string, mix?: boolean, after?: object, externalGame?: string): string | null; game: { onInput(id: string, input: unknown): void } | null };
    r.wheelChoice = null;
    r.spin = null;
    assert.equal(r.launchGame('external', undefined, undefined, false, undefined, 'Uno'), null);
    r.game!.onInput('a', { type: 'finish', outcome: 'all-lost', winners: [] });
    assert.deepEqual(internals(room).session.losers, ['a', 'b', 'c']);
  });
});
