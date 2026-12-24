import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { LEFT_WAY, RIGHT_WAY, ROBOTS_AND_OUT, SPINS, SQUARES, WHITE_SQUARES, nextDoor, says, type RobotsHostView, type RobotsPlayerView } from '../../shared/games/noRobots';
import type { PlayerInfo } from '../../shared/protocol';
import { MODIFIER_IDS, type ModifierId } from '../../shared/tickets/modifiers';
import type { PuzzleResult } from '../../shared/tickets/tickets';
import type { GameContext, MiniGame } from './MiniGame';
import { CHOICE_MS, MOST_SPINS, RUN_MS, RobotsPuzzle, noRobots } from './noRobots';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const here = () => true;
const at = (is: string, more: (f: any) => boolean = () => true) => {
  for (let i = 0; i < SQUARES.length; i++) for (let f = 0; f < 2; f++) if (SQUARES[i].faces[f].is === is && more(SQUARES[i].faces[f])) return [i, f];
  throw new Error(is);
};
/** Lands on one kind of square. */
function land(p: RobotsPuzzle, is: string, more?: (f: any) => boolean) {
  const [square, face] = at(is, more);
  p.stop();
  p.target = square;
  p.faces[square] = face;
  return p.land();
}

describe('No Robots! board', () => {
  it('is 18 squares round the edge, each next door to the last', () => {
    assert.equal(SQUARES.length, 18);
    SQUARES.forEach((s, i) => {
      const n = SQUARES[nextDoor(i, 1)];
      assert.equal(Math.abs(s.col - n.col) + Math.abs(s.row - n.row), 1);
      assert.ok(s.col === 1 || s.col === 6 || s.row === 1 || s.row === 5);
      assert.equal(s.faces.length, 2);
    });
  });

  it('never has a robot beside the arrows, whichever way up', () => {
    const sides = SQUARES.flatMap((s, i) => (s.faces.some((f) => f.is === 'sides') ? [i] : []));
    assert.equal(sides.length, 1);
    for (const i of sides) for (const way of [-1, 1] as const) assert.ok(SQUARES[nextDoor(i, way)].faces.every((f) => f.is !== 'robot' && f.is !== 'sides'));
  });

  it('goes the way the arrows point on the TV', () => {
    const i = SQUARES.findIndex((s) => s.faces.some((f) => f.is === 'sides'));
    assert.ok(SQUARES[nextDoor(i, LEFT_WAY)].col < SQUARES[i].col);
    assert.notEqual(nextDoor(i, LEFT_WAY), nextDoor(i, RIGHT_WAY));
  });

  it('has three white squares, with points on the back', () => {
    assert.equal(WHITE_SQUARES.length, 3);
    for (const i of WHITE_SQUARES) assert.equal(SQUARES[i].faces.filter((f) => f.is === 'points').length, 1);
  });
});

describe('No Robots! modifiers', () => {
  const white = (p: RobotsPuzzle) => SQUARES.filter((_, i) => p.face(i).is === 'modifier').length;

  it('shows at most one, about a quarter of the time, and the shield 4% of those', () => {
    const p = new RobotsPuzzle(['a'], () => [...MODIFIER_IDS]);
    p.begin(p.seats[0]);
    let up = 0;
    const kinds: Partial<Record<ModifierId, number>> = {};
    const N = 60_000;
    for (let i = 0; i < N; i++) {
      p.turnOver();
      assert.ok(white(p) <= 1);
      assert.equal(white(p) === 1, !!p.white);
      if (p.white) up++, (kinds[p.white.id] = (kinds[p.white.id] ?? 0) + 1);
    }
    assert.ok(Math.abs(up / N - 0.25) < 0.01, `${up / N}`);
    assert.ok(Math.abs(kinds.shield! / up - 0.04) < 0.012, `${kinds.shield! / up}`);
    for (const id of MODIFIER_IDS) if (id !== 'shield') assert.ok(Math.abs(kinds[id]! / up - 0.16) < 0.025, id);
  });

  it('never shows one they hold, have banked or have in the pile, nor any at all without tickets', () => {
    const none = new RobotsPuzzle(['a']);
    none.begin(none.seats[0]);
    const p = new RobotsPuzzle(['a'], () => ['veto', 'double', 'all', 'shield']);
    p.begin(p.seats[0]);
    p.seats[0].modifiers.push('veto');
    p.pileModifiers.push('double');
    for (let i = 0; i < 3_000; i++) {
      none.turnOver();
      assert.equal(white(none), 0);
      p.turnOver();
      assert.ok(!p.white || p.white.id === 'all' || p.white.id === 'shield');
    }
    p.pileModifiers.push('all', 'shield');
    for (let i = 0; i < 200; i++) p.turnOver(), assert.equal(p.white, null);
  });

  it('takes it off the board once it is in the pile, and it goes with the pile', () => {
    const p = new RobotsPuzzle(['a', 'b'], () => ['veto']);
    p.begin(p.seats[0]);
    while (!p.white) p.turnOver();
    p.stop();
    p.target = p.white.square;
    assert.deepEqual(p.land(), { is: 'modifier', id: 'veto' });
    p.spinAgain();
    assert.equal(p.white, null);
    assert.ok(p.canKeep, 'a modifier alone can be kept');
    const robot = land(p, 'robot');
    assert.deepEqual(robot, { is: 'robot', lost: 0, lostModifiers: ['veto'], out: false });
    assert.deepEqual(p.seats[0].modifiers, []);
  });
});

describe('No Robots! turns', () => {
  const two = () => {
    const p = new RobotsPuzzle(['a', 'b', 'c']);
    p.begin(p.next(here)!);
    return p;
  };

  it('adds up what is landed on', () => {
    const p = two();
    land(p, 'points', (f) => f.points === 500 && !f.spin);
    assert.equal(p.pile, 500);
    land(p, 'points', (f) => f.points === 700 && f.spin);
    assert.equal(p.pile, 1_200);
    assert.equal(p.seat!.spins, SPINS - 1);
    land(p, 'double');
    assert.equal(p.pile, 2_400);
    for (let i = 0; i < 200; i++) {
      const before: number = p.pile;
      const l = land(p, 'mystery');
      assert.ok(l.is === 'mystery' && l.points >= 100 && l.points <= 2_000 && l.points % 100 === 0);
      assert.equal(p.pile, before + l.points);
    }
  });

  it('passes spins to whoever has banked the most, then the next in order', () => {
    const p = two();
    land(p, 'points');
    p.seats[2].bank = 900;
    assert.equal(p.heir(here)!.id, 'c');
    p.seats[1].bank = 900;
    assert.equal(p.heir(here)!.id, 'b', 'a tie goes to the next in turn order');
    p.seats[1].out = true;
    assert.equal(p.heir(here)!.id, 'c');
    assert.equal(p.heir((id) => id === 'a'), null, 'nobody here to give them to');
  });

  it('puts the bank at risk while passed spins are used', () => {
    const p = two();
    const [a, b] = p.seats;
    land(p, 'points', (f) => f.points === 1_000);
    p.keep(here);
    assert.equal(a.bank, 1_000);
    // B hadn't had a turn, so theirs has the four spins added.
    assert.equal(p.next(here), b);
    p.begin(b);
    assert.equal(b.passed, 4);
    assert.equal(b.spins, SPINS);
    assert.equal(p.canKeep, false);
    for (let i = 0; i < 4; i++) land(p, 'points', (f) => f.points === 200), assert.equal(p.canKeep, i === 3);
    // A has the most banked, and has had their turn: they're on again straight away, with it all at stake.
    p.keep(here);
    assert.equal(p.next(here), a);
    p.begin(a);
    assert.equal(p.pile, 1_000);
    assert.equal(a.bank, 0);
    assert.equal(a.passed, SPINS);
    assert.equal(p.canKeep, false);
    // A robot takes the lot, and turns the rest into ordinary ones.
    const l = land(p, 'robot');
    assert.ok(l.is === 'robot' && l.lost === 1_000);
    assert.equal(a.passed, 0);
    assert.equal(a.spins, SPINS - 1);
    land(p, 'points', (f) => f.points === 200);
    assert.ok(p.canKeep);
  });

  it('is out on the third robot, but keeps what is banked', () => {
    const p = two();
    const a = p.seats[0];
    a.bank = 700;
    for (let i = 1; i <= ROBOTS_AND_OUT; i++) {
      const l = land(p, 'robot');
      assert.ok(l.is === 'robot' && l.out === (i === ROBOTS_AND_OUT));
    }
    assert.equal(p.canSpin, false);
    assert.equal(a.bank, 700);
    p.keep(here);
    assert.equal(p.kept!.to, null, "spins aren't passed on by going out");
  });

  it('gives up the spins of someone who has gone', () => {
    const p = two();
    land(p, 'points');
    p.keep(here);
    assert.equal(p.next((id) => id !== 'b')!.id, 'c');
    assert.equal(p.seats[1].passed, 0);
  });
});

/** Plays a puzzle to the end, deciding with `more`. */
function playOut(p: RobotsPuzzle, more: (p: RobotsPuzzle) => boolean) {
  const spread = p.seats.length;
  for (let seat = p.next(here); seat && p.totalSpins < MOST_SPINS; seat = p.next(here)) {
    p.begin(seat);
    do {
      p.spinAgain();
      for (let i = Math.floor(Math.random() * 3); i >= 0; i--) p.turnOver();
      p.stop();
      if (p.land().is === 'sides') p.side(Math.random() < 0.5 ? -1 : 1);
      assert.ok(SQUARES.filter((_, i) => p.face(i).is === 'modifier').length <= 1);
      for (const s of [p.pile, ...p.seats.flatMap((o) => [o.bank, o.spins, o.passed])]) assert.ok(Number.isInteger(s) && s >= 0);
    } while (p.canSpin && (!p.canKeep || more(p)));
    p.keep(here);
  }
  p.bankPile();
  assert.equal(p.seats.length, spread);
  assert.ok(p.totalSpins <= MOST_SPINS);
}

describe('No Robots! rounds', () => {
  it('always finishes, 5,000 rounds of anyhow with 1, 2, 4 and 8 players', () => {
    for (const n of [1, 2, 4, 8])
      for (let i = 0; i < 1_250; i++) {
        const p = new RobotsPuzzle(ids(n), () => [...MODIFIER_IDS]);
        playOut(p, () => Math.random() < 0.6);
        assert.ok(p.totalSpins >= MOST_SPINS || p.seats.every((s) => s.played));
        for (const s of p.seats) assert.equal(new Set(s.modifiers).size, s.modifiers.length);
      }
  });

  it('pays about what it was designed to', () => {
    const banks: number[] = [];
    let spins = 0;
    const N = 6_000;
    for (let i = 0; i < N; i++) {
      const p = new RobotsPuzzle(ids(2));
      // Keeps a decent pile, more so with a robot or two already.
      playOut(p, (q) => q.pile < 2_500);
      banks.push(...p.seats.map((s) => s.bank));
      spins += p.totalSpins;
    }
    banks.sort((a, b) => a - b);
    const mean = banks.reduce((a, b) => a + b, 0) / banks.length;
    const nothing = banks.filter((b) => !b).length / banks.length;
    const top = banks[Math.floor(banks.length * 0.9)];
    const seen = `average ${Math.round(mean)}, top tenth ${top}, nothing ${nothing.toFixed(2)}, spins ${(spins / N).toFixed(1)}`;
    assert.ok(mean > 1_900 && mean < 2_900, seen);
    assert.ok(top > 4_000 && top < 6_500, seen);
    assert.ok(nothing > 0.1 && nothing < 0.26, seen);
    assert.ok(spins / N > 9 && spins / N < 14, seen);
    if (process.env.SEE) console.log(seen);
  });
});

describe('No Robots! game', () => {
  const running: MiniGame[] = [];
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
  afterEach(() => {
    running.splice(0).forEach((g) => g.dispose());
    mock.timers.reset();
  });

  function play(n: number, puzzles = 1, finds?: { for(id: string): ModifierId[]; give(id: string, m: ModifierId[]): void }) {
    const room: PlayerInfo[] = ids(n).map((id, i) => ({ id, name: id.toUpperCase(), color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
    let host!: RobotsHostView;
    const phones = new Map<string, RobotsPlayerView>();
    const results: PuzzleResult[][] = [];
    let finished = false;
    const ctx: GameContext = {
      players: () => room,
      sendHost: (v) => (host = structuredClone(v) as RobotsHostView),
      sendPlayer: (id, v) => phones.set(id, structuredClone(v) as RobotsPlayerView),
      addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
      puzzleOver: (r) => results.push(r),
      finish: () => (finished = true),
      showingQuestion: () => {},
    };
    const game = noRobots.create(ctx, 'standard', { puzzles, finds });
    running.push(game);
    game.start();
    const until = (phase: string, most = 100) => {
      for (let i = 0; i < most * 10 && host.phase !== phase && !finished; i++) mock.timers.tick(100);
      assert.equal(host.phase, phase);
    };
    return { game, room, host: () => host, phones, results, until, finished: () => finished };
  }

  it('plays itself if nobody touches it, and pays for what is banked', () => {
    const given: string[] = [];
    const g = play(3, 2, { for: () => [...MODIFIER_IDS], give: (id, m) => given.push(...m.map((x) => `${id} ${x}`)) });
    const starts = [g.host().turn];
    for (let i = 0; i < 40_000 && !g.finished(); i++) {
      mock.timers.tick(100);
      const said = says(g.host());
      assert.equal(typeof said.say, 'string');
      if (g.host().phase === 'intro' && g.host().puzzleNumber === 2 && starts.length < 2) starts.push(g.host().turn);
    }
    assert.ok(g.finished());
    assert.notEqual(starts[0], starts[1], 'someone else starts');
    assert.equal(g.results.length, 2);
    for (const p of g.room) assert.equal(p.score, g.results.reduce((sum, r) => sum + r.find((x) => x.id === p.id)!.score!, 0));
  });

  it('presses Stop by itself, then keeps the pile', () => {
    const g = play(2);
    g.until('run');
    const who = g.host().turn!;
    mock.timers.tick(RUN_MS - 100);
    assert.equal(g.host().phase, 'run');
    mock.timers.tick(100);
    assert.equal(g.host().phase, 'slow');
    g.game.onInput(who, { type: 'stop' });
    assert.equal(g.host().spins, SPINS - 1, 'pressing it again does nothing');
    assert.ok(CHOICE_MS > 0);
  });

  it('only listens to whoever is on', () => {
    const g = play(2);
    g.until('run');
    const other = g.room.find((p) => p.id !== g.host().turn)!.id;
    g.game.onInput(other, { type: 'stop' });
    for (const bad of [null, 5, {}, { type: 'side', way: 7 }, { type: 'keep' }]) g.game.onInput(g.host().turn!, bad);
    assert.equal(g.host().phase, 'run');
  });

  it('banks the pile of someone who leaves, and moves on', () => {
    const g = play(2);
    g.until('run');
    const who = g.host().turn!;
    g.room.find((p) => p.id === who)!.connected = false;
    mock.timers.tick(RUN_MS);
    assert.equal(g.host().phase, 'ready');
    assert.notEqual(g.host().turn, who);
  });

  it('goes on alone, with the spins left over lost', () => {
    const g = play(1);
    g.until('run');
    for (let i = 0; i < 400 && g.host().phase !== 'result'; i++) {
      const v = g.host();
      if (v.phase === 'run') g.game.onInput('p0', { type: 'stop' });
      if (v.phase === 'sides') g.game.onInput('p0', { type: 'side', way: 1 });
      if (v.phase === 'show') assert.equal(v.heir, null), g.game.onInput('p0', { type: v.canKeep ? 'keep' : 'spin' });
      mock.timers.tick(500);
    }
    assert.equal(g.host().phase, 'result');
  });
});
