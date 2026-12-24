import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { Ledger } from './ledger';

let dir = '';
let file = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'party-pack-ledger-'));
  file = join(dir, 'saves', 'tickets.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('the saved tickets', () => {
  it('are kept by name, however it is typed, across a restart', () => {
    const a = new Ledger(file);
    a.add('Sam', 90, 'Word Rush');
    assert.equal(a.take(' SAM ', 40, 'a hat'), true);
    const b = new Ledger(file);
    assert.equal(b.tickets('sam'), 50);
    assert.deepEqual(b.player('sam').changes.map(({ by, why }) => [by, why]), [[90, 'Word Rush'], [-40, 'a hat']]);
    assert.deepEqual(readdirSync(join(dir, 'saves')), ['tickets.json']);
  });

  it("can't go below nothing", () => {
    const a = new Ledger(file);
    a.add('Sam', 30, 'x');
    assert.equal(a.take('Sam', 31, 'y'), false);
    assert.equal(a.tickets('Sam'), 30);
    assert.throws(() => a.add('Sam', -5, 'z'));
    assert.throws(() => a.take('Sam', 1.5, 'z'));
  });

  it('makes changes together: all of them, or none', () => {
    const a = new Ledger(file);
    a.add('Sam', 100, 'x');
    a.change(() => {
      a.take('Sam', 60, 'a hat');
      a.player('Sam').items.Hat = 1;
    });
    assert.throws(() =>
      a.change(() => {
        a.take('Sam', 40, 'a coat');
        throw new Error('out of coats');
      }),
    );
    for (const l of [a, new Ledger(file)]) {
      assert.equal(l.tickets('Sam'), 40);
      assert.deepEqual({ ...l.player('Sam').items }, { Hat: 1 });
    }
  });

  it("sets a file it can't read aside, and never writes over it", () => {
    mkdirSync(join(dir, 'saves'));
    for (const bad of ['{ "players": { "sam": { "tick', '[]', '{"players":{"sam":{"tickets":"lots","items":{}}}}']) {
      writeFileSync(file, bad);
      const a = new Ledger(file);
      assert.equal(a.tickets('Sam'), 0);
      a.add('Sam', 5, 'x');
      const aside = readdirSync(join(dir, 'saves')).filter((f) => f.includes('unreadable'));
      assert.ok(aside.some((f) => readFileSync(join(dir, 'saves', f), 'utf8') === bad));
      assert.equal(new Ledger(file).tickets('Sam'), 5);
    }
  });

  it('is fine with awkward names', () => {
    const a = new Ledger(file);
    for (const name of ['constructor', '__proto__', 'toString']) {
      assert.equal(a.tickets(name), 0);
      a.add(name, 5, 'x');
      a.seat([{ name, isVip: false }]);
      assert.equal(new Ledger(file).tickets(name), 5, name);
      assert.equal(typeof new Ledger(file).seatOf(name), 'number', name);
    }
  });

  it('resets tickets and items apart, for one or everyone', () => {
    const a = new Ledger(file);
    for (const name of ['Alex', 'Sam']) {
      a.add(name, 50, 'x');
      a.change(() => (a.player(name).items.Hat = 2));
    }
    assert.deepEqual(a.everyonesItems(), { Hat: 4 });
    a.resetTickets('alex');
    assert.deepEqual(a.everyone(), [{ name: 'Alex', tickets: 0, items: 2 }, { name: 'Sam', tickets: 50, items: 2 }]);
    a.resetItems('SAM');
    assert.deepEqual(a.everyonesItems(), { Hat: 2 });
    a.resetItems(null);
    a.resetTickets(null);
    assert.deepEqual(new Ledger(file).everyone(), []);
  });
});
