import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { GAMBLE_IDS, rankOf, total21, type Board, type GambleId, type GambleInput, type GamblePlayerView, type GambleView } from '../../shared/tickets/gambles';
import { CASES, SCRATCH_ROBOTS } from '../../shared/tickets/odds';
import type { ResultRecord } from '../saves';
import { SAVES_DIR } from '../saves';
import { DARE_GAMES, daresFor, playDare, readResults, type DareOffer } from './dares';
import { CHOOSE_MS, GONE_MS, Gamble, OVER_MS, giveBackBets, newGame, type Table } from './gambles';
import { ledger } from './ledger';
import { queenSays } from './queenSays';

const running: Gamble[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

/** Results for one player in one game: 7 to 16, over and over. */
const results = (player: string, game: string, n = 20, mode = 'standard'): ResultRecord[] =>
  Array.from({ length: n }, (_, i) => ({ date: '', game, mode, player, raw: 7 + ((i * 7) % 10), share: 0, tickets: 0, seconds: 60 }));
const stackerDare = () => daresFor('Alex', results('Alex', 'Stacker'))[0];

let nth = 0;
function sit(id: GambleId, { tickets = 100, dare = id === 'dare' ? stackerDare() : null, random = Math.random }: { tickets?: number; dare?: DareOffer | null; random?: () => number } = {}) {
  const name = `Alex ${++nth}`;
  ledger.add(name, tickets, 'test');
  const room: PlayerInfo[] = [name, 'Sam'].map((n, i) => ({ id: `p${i}`, name: n, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const host: GambleView[] = [];
  const phones = new Map<string, GamblePlayerView>();
  let finished = 0;
  const g = new Gamble(
    { room: 'TEST', players: () => room, sendHost: (v) => host.push(structuredClone(v) as GambleView), sendPlayer: (p, v) => phones.set(p, structuredClone(v) as GamblePlayerView), finish: () => finished++ },
    'p0',
    id,
    dare,
    random,
  );
  running.push(g);
  g.start();
  const now = () => host[host.length - 1];
  const send = (input: GambleInput) => g.onInput('p0', input);
  /** Lets things happen until there's something to choose, or it's over. */
  const go = () => {
    for (let i = 0; i < 3_000 && !finished && !(now().asking && now().phase === 'play') && now().phase !== 'over'; i++) mock.timers.tick(100);
  };
  const bet = (amount: number) => (send({ type: 'bet', amount }), go());
  return { g, name, room, host, phones, now, send, go, bet, has: () => ledger.tickets(name), finished: () => finished };
}

/** Anything the player could do now. */
function anything(v: GambleView): GambleInput {
  const r = (n: number) => Math.floor(Math.random() * n);
  const either = (...of: GambleInput[]) => of[r(of.length)];
  const b = v.board as Board;
  switch (b.kind) {
    case 'money-cards': {
      const sides = [b.higher && true, b.lower && false].filter((x) => x !== null) as boolean[];
      const call: GambleInput = { type: 'call', higher: sides[r(sides.length)], bet: b.least + r(Math.max(1, b.bank - b.least + 1)) };
      return either(call, call, ...(b.canSwap ? [{ type: 'swap' } as const] : []), ...(b.canLeave ? [{ type: 'take' } as const] : []));
    }
    case 'robot-scratch':
      return r(4) ? { type: 'pick', n: r(9) } : { type: 'take' };
    case 'derby':
      return b.picked === null ? { type: 'pick', n: r(4) } : either({ type: 'take' }, { type: 'more' });
    case 'big-wheel':
      return b.player.length ? either({ type: 'take' }, { type: 'more' }) : { type: 'more' };
    case 'curtains':
      return b.picked === null ? { type: 'pick', n: r(3) } : either({ type: 'take' }, { type: 'more' }, { type: 'swap' });
    case 'cases':
      if (b.offer !== null) return either({ type: 'take' }, { type: 'more' }, { type: 'more' });
      return b.last ? either({ type: 'more' }, { type: 'swap' }) : { type: 'pick', n: r(10) };
    case 'cards-21':
      return b.total < 15 ? { type: 'more' } : { type: 'take' };
    case 'dare':
      return { type: 'pick', n: r(3) };
  }
}

/** Nothing sent gives away what hasn't been shown. */
function nothingHidden(v: GambleView) {
  const b = v.board;
  if (!b || v.phase === 'over') return;
  if (b.kind === 'money-cards') assert.ok(b.row.every((c, i) => (c !== null) === i <= b.at));
  if (b.kind === 'robot-scratch') assert.ok(b.spots.every((x, i) => (x !== null) === b.scratched.includes(i)));
  if (b.kind === 'curtains') assert.equal(b.prize, null);
  if (b.kind === 'cards-21' && b.queen.length === 2 && v.asking) assert.equal(b.queen[1], null);
  if (b.kind === 'big-wheel' && b.spinning) assert.ok(!v.info.match(/\d/) || b.turn === 'queen');
}

describe('The Queen’s gambles', () => {
  for (const id of GAMBLE_IDS.filter((g) => g !== 'dare'))
    it(`${id}: played anyhow, the ledger says what the screen does`, () => {
      const kinds = new Set<string>();
      for (let i = 0; i < 120; i++) {
        const t = sit(id, { tickets: 100 });
        t.bet(40);
        assert.ok(t.has() >= 60);
        for (let k = 0; k < 200 && t.now().phase !== 'over'; k++) {
          assert.ok(t.now().asking);
          t.send(anything(t.now()));
          t.go();
        }
        const { paid } = t.now();
        assert.ok(paid !== null && Number.isInteger(paid) && paid >= 0);
        assert.equal(t.has(), 60 + paid);
        t.host.forEach(nothingHidden);
        kinds.add(paid === 0 ? 'lost' : paid > 40 ? 'won' : 'part');
        assert.equal(t.finished(), 0);
        mock.timers.tick(OVER_MS);
        assert.equal(t.finished(), 1);
        t.g.dispose();
        assert.equal(t.has(), 60 + paid, 'paid once');
      }
      assert.ok(kinds.size >= 2);
    });

  it('pays back about nine tenths, played sensibly', () => {
    // The games straight, without the clock.
    for (const id of GAMBLE_IDS.filter((g) => g !== 'dare')) {
      let back = 0;
      const N = 12_000;
      for (let i = 0; i < N; i++) {
        let paid = -1;
        const next: (() => void)[] = [];
        let asking = false;
        const table: Table = {
          bet: 1_000,
          random: Math.random,
          wait: (_ms, then) => ((asking = false), next.push(then)),
          ask: () => void (asking = true),
          say: () => {},
          pay: (n) => (paid = n),
          callOff: () => assert.fail(),
          over: () => (next.length = 0),
          dare: () => {},
        };
        const game = newGame(id, table, null);
        game.begin();
        for (let k = 0; k < 400 && (next.length || asking); k++) {
          if (next.length) next.shift()!();
          else {
            const b = game.board();
            // (Only a fool stays on 20 or spins again on 90.)
            game.input(b.kind === 'big-wheel' && b.player.length ? { type: b.player[0] <= 60 ? 'more' : 'take' } : anything({ board: b } as GambleView));
          }
          if (paid >= 0 && id !== 'derby') break;
          if (paid >= 0 && (game.board() as { winner: number | null }).winner !== null) break;
        }
        assert.ok(paid >= 0, id);
        back += paid / 1_000;
      }
      // (Betting all of it on long shots swings a lot, so this is only a rough check: odds.test.ts has the sums.)
      assert.ok(back / N > 0.72 && back / N < 1.1, `${id} paid back ${(back / N).toFixed(3)}`);
    }
  });

  it('takes a bet from 10 to everything they have, and nothing else', () => {
    const t = sit('derby', { tickets: 85 });
    for (const amount of [9, 86, 10.5, -10, NaN, '20' as unknown as number]) {
      t.send({ type: 'bet', amount });
      assert.equal(t.now().phase, 'offer');
      assert.equal(t.has(), 85);
    }
    t.g.onInput('p1', { type: 'bet', amount: 20 });
    assert.equal(t.now().phase, 'offer', "only they can bet, and only what's theirs");
    t.send({ type: 'bet', amount: 85 });
    assert.equal(t.has(), 0);
    assert.equal(t.now().bet, 85);
  });

  it('is a no after 30 seconds, but not while they are choosing', () => {
    const t = sit('derby');
    mock.timers.tick(CHOOSE_MS - 1_000);
    t.send({ type: 'still' });
    mock.timers.tick(CHOOSE_MS - 1_000);
    assert.equal(t.now().phase, 'offer');
    mock.timers.tick(1_000);
    assert.equal(t.now().phase, 'over');
    assert.equal(t.now().paid, null);
    mock.timers.tick(5_000);
    assert.equal(t.finished(), 1);
    assert.equal(t.has(), 100);
  });

  it('gives a bet back if the server stops, or the evening ends, part way', () => {
    const t = sit('cards-21');
    t.send({ type: 'bet', amount: 70 });
    assert.equal(t.has(), 30);
    // As if it had just started up again.
    giveBackBets();
    assert.equal(t.has(), 100);
    giveBackBets();
    assert.equal(t.has(), 100);
    const u = sit('derby');
    u.send({ type: 'bet', amount: 70 });
    u.g.dispose();
    assert.equal(u.has(), 100);
    giveBackBets();
    assert.equal(u.has(), 100);
  });

  /** Plays up to a point, then leaves it alone (or leaves). */
  const leave = (id: GambleId, first: (v: GambleView) => GambleInput | null, gone = false) => {
    const t = sit(id);
    t.bet(50);
    for (let i = 0; i < 40 && t.now().phase !== 'over'; i++) {
      const input = first(t.now());
      if (!input) break;
      t.send(input);
      t.go();
    }
    const worth = t.now().worth?.tickets;
    const before = t.now();
    if (gone) t.room[0].connected = false;
    for (let i = 0; i < 6_000 && t.now().phase !== 'over'; i++) mock.timers.tick(100);
    return { ...t, worth, before };
  };

  it('makes the safe choice for someone who does nothing, or leaves', () => {
    for (const gone of [false, true]) {
      for (let i = 0; i < 12; i++) {
        // Scratch: takes it. (Unless the first was a robot.)
        const scratch = leave('robot-scratch', (v) => ((v.board as { scratched: number[] }).scratched.length ? null : { type: 'pick', n: 4 }), gone);
        if (scratch.before.phase !== 'over') assert.equal(scratch.now().paid, scratch.worth);
        // Derby: sells.
        const derby = leave('derby', (v) => ((v.board as { picked: number | null }).picked === null ? { type: 'pick', n: 1 } : null), gone);
        if (derby.before.asking) assert.equal(derby.now().paid, derby.worth);
        // Curtains: takes what's sure.
        assert.equal(leave('curtains', (v) => ((v.board as { picked: number | null }).picked === null ? { type: 'pick', n: 1 } : null), gone).now().paid, 45);
        // Cases: opens the rest of that round, then deals.
        const cases = leave('cases', (v) => ((v.board as { mine: number | null }).mine === null ? { type: 'pick', n: 1 } : null), gone);
        assert.ok((cases.now().board as { sold: boolean }).sold);
        // Money Cards: bets as little as it can, and leaves at the end.
        assert.ok(leave('money-cards', () => null, gone).now().paid! > 20);
        // Twenty-One: holds.
        const cards = leave('cards-21', () => null, gone);
        const b = cards.now().board as Extract<Board, { kind: 'cards-21' }>;
        assert.equal(b.mine.length, 2);
        // The Big Wheel: stays.
        const wheel = leave('big-wheel', (v) => ((v.board as { player: number[] }).player.length ? null : { type: 'more' }), gone);
        assert.equal((wheel.now().board as { player: number[] }).player.length, 1);
      }
      // Nothing begun: it's called off.
      for (const id of ['robot-scratch', 'derby', 'curtains', 'cases', 'big-wheel', 'dare'] as const) {
        const t = leave(id, () => null, gone);
        assert.equal(t.now().paid, 50, id);
        assert.equal(t.has(), 100, id);
      }
    }
  });

  it('does not wait half a minute for someone who has gone', () => {
    const t = sit('derby');
    t.room[0].connected = false;
    mock.timers.tick(GONE_MS + 1_000);
    assert.equal(t.now().phase, 'over');
  });

  it('shows what was behind everything afterwards', () => {
    for (let i = 0; i < 30; i++) {
      const t = sit('robot-scratch');
      t.bet(10);
      while (t.now().phase !== 'over') t.send(anything(t.now())), t.go();
      const b = t.now().board as Extract<Board, { kind: 'robot-scratch' }>;
      assert.equal(b.spots.filter((x) => x === 'robot').length, SCRATCH_ROBOTS);
      assert.ok(b.spots.every((x) => x !== null));
    }
    const c = sit('cases');
    c.bet(10);
    while (c.now().phase !== 'over') c.send(anything(c.now())), c.go();
    assert.deepEqual([...(c.now().board as { open: number[] }).open].sort((a, b) => a - b), CASES);
  });

  it('counts cards the way people do', () => {
    assert.equal(rankOf('10H'), 10);
    assert.equal(rankOf('AS'), 14);
    assert.deepEqual(total21(['AS', 'KD']), { total: 21, soft: true });
    assert.deepEqual(total21(['AS', 'AD', '9C']), { total: 21, soft: true });
    assert.deepEqual(total21(['AS', '6D', 'QC']), { total: 17, soft: false });
  });

  it('never has the Queen say the same thing twice running', () => {
    let last = '';
    for (let i = 0; i < 500; i++) {
      const said = queenSays((['offer', 'lost', 'even', 'no'] as const)[i % 4 === 0 ? 0 : i % 3 === 0 ? 2 : 1]);
      assert.notEqual(said, last);
      last = said;
    }
  });
});

describe('The Queen’s Dare', () => {
  it('comes from their own results, in the right mode, and needs fifteen', () => {
    assert.deepEqual(daresFor('Alex', results('Alex', 'Stacker', 14)), []);
    assert.deepEqual(daresFor('Alex', results('Alex', 'Brick Bash', 20, 'garbage')), []);
    assert.deepEqual(daresFor('Sam', results('Alex', 'Stacker')), []);
    const [d] = daresFor(' aLEX ', results('Alex', 'Stacker'));
    assert.equal(d.name, 'Stacker');
    assert.equal(d.unit, 'rows');
    assert.equal(d.dares.length, 3);
    assert.ok(d.dares[0].target < d.dares[1].target && d.dares[1].target < d.dares[2].target);
    assert.ok(d.dares.every((x, i) => x.pays >= [2, 3, 5][i] && x.pays <= 10));
  });

  it('has games that are there, and never asks for longer than a round', () => {
    for (const g of DARE_GAMES) {
      const name = g.id === 'cave-flyer' ? 'Cave Flyer' : null;
      if (name) assert.deepEqual(daresFor('Alex', results('Alex', name).map((r) => ({ ...r, raw: 75 }))), []);
    }
    const all = ['Stacker', 'Sky Hop', 'Road Hop', 'Head Ball', 'Brick Bash', 'Pop Chain', 'Cave Flyer', 'Tempest Run', 'Short Fuse', 'Poppit', 'Blackout'].flatMap((g) => results('Alex', g));
    assert.equal(daresFor('Alex', [...all, ...results('Alex', 'Gem Rush', 20, 'score')]).length, DARE_GAMES.length);
  });

  it('reads the results file, passing over lines that make no sense', () => {
    const file = join(SAVES_DIR, 'dares-test.jsonl');
    ledger.add('dir', 1, 'so the folder is there');
    writeFileSync(file, `${results('Alex', 'Stacker', 2).map((r) => JSON.stringify(r)).join('\n')}\nnot json\n{"player":5}\n\n`);
    assert.equal(readResults(file).length, 2);
    assert.deepEqual(readResults(join(SAVES_DIR, 'nothing.jsonl')), []);
  });

  /** Into the real game. */
  const dared = (n: number) => {
    const t = sit('dare');
    t.bet(50);
    t.send({ type: 'pick', n });
    mock.timers.tick(2_300);
    return t;
  };

  it('plays the real game with only them in it, and stops as soon as they are there', async () => {
    const t = dared(0);
    const view = t.now() as unknown as { asGame: string; boards: { playerId: string }[]; dare: { target: number; now: number } };
    assert.equal(view.asGame, 'stacker');
    assert.deepEqual(view.boards.map((b) => b.playerId), ['p0']);
    assert.equal(t.phones.get('p1')!.board!.kind, 'dare', 'everyone else watches');
    // A tower that high, just like that.
    const real = (t.g as unknown as { real: { entries: Map<string, { board: unknown }>; boardScore(b: unknown): number } }).real;
    real.boardScore = () => view.dare.target;
    mock.timers.tick(5_000);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(t.now().phase, 'over');
    assert.equal(t.now().paid, Math.round(50 * stackerDare().dares[0].pays));
    assert.equal(t.has(), 50 + t.now().paid!);
    assert.equal(t.room[0].score, 0);
  });

  it('pays nothing for not getting there', async () => {
    const t = dared(2);
    for (let i = 0; i < 800 && t.now().phase !== 'over'; i++) {
      mock.timers.tick(100);
      await Promise.resolve();
      await Promise.resolve();
    }
    assert.equal(t.now().phase, 'over');
    assert.equal(t.now().paid, 0);
    assert.equal(t.has(), 50);
  });

  it('counts every one of the games the way its results are kept', async () => {
    const names = { 'stacker': 'Stacker', 'sky-hop': 'Sky Hop', 'road-hop': 'Road Hop', 'head-ball': 'Head Ball', 'brick-bash': 'Brick Bash', 'pop-chain': 'Pop Chain', 'cave-flyer': 'Cave Flyer', 'tempest-run': 'Tempest Run', 'short-fuse': 'Short Fuse', poppit: 'Poppit', 'gem-rush': 'Gem Rush', blackout: 'Blackout' } as Record<string, string>;
    const room = [{ id: 'p0', name: 'Alex', color: '#ffffff', score: 0, connected: true, isVip: true }];
    for (const { id, mode, seconds } of DARE_GAMES) {
      const [offer] = daresFor('Alex', results('Alex', names[id], 20, mode));
      let end: { reached: number; made: boolean } | null = null;
      const shown: number[] = [];
      const run = playDare({ playerId: 'p0', offer, target: 1e9, players: () => room, sendHost: (_v, now) => shown.push(now), sendPlayer: () => {}, over: (reached, made) => (end = { reached, made }) });
      run.start();
      for (let i = 0; i < 4_000 && !end; i++) {
        mock.timers.tick(50);
        // Something to do, in the games where nothing happens otherwise.
        if (i % 9 === 0) for (const input of [{ type: 'drop' }, { type: 'tap', x: 5, y: 5 }, { type: 'launch' }]) run.onInput('p0', input);
        await Promise.resolve();
      }
      run.dispose();
      assert.ok(end, id);
      const { reached, made } = end as { reached: number; made: boolean };
      assert.ok(!made && Number.isInteger(reached) && reached >= 0, `${id}: ${reached}`);
      assert.ok(shown.every((n, i) => n <= reached && n >= (shown[i - 1] ?? 0)), id);
      if (seconds) assert.ok(reached > 0, id);
    }
  });

  it('gives the bet back to someone who drops out of it', () => {
    const t = dared(1);
    t.room[0].connected = false;
    mock.timers.tick(GONE_MS + 1_000);
    assert.equal(t.now().paid, 50);
    assert.equal(t.has(), 100);
  });
});
