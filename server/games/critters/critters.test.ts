import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { critterLevel, type CritterHostView, type CritterPlayerView } from '../../../shared/critters';
import type { DoorsState, LensState, LineUpState, LookalikeState, PickyState, RoomState, SeatingState, StonesState, SwitchState } from '../../../shared/games/critterGames';
import { LINE_UP_LEVELS, PARTY, PICKY_LEVELS, ROOM_LEVELS, SWITCH_LEVELS } from '../../../shared/games/critterGames';
import type { PlayerInfo } from '../../../shared/protocol';
import type { GameContext, MiniGame, MiniGameDefinition } from '../MiniGame';
import { sharedTraits } from './engine';
import { lensLab, lineUp, lookalikes, pickyEater, roomSort, seatingChart, steppingStones, switchback, twoDoors } from './index';
import { showing, throughLenses, type LensPuzzle } from './lensLab';
import { belongs, makeLineUp, type LineUpPuzzle } from './lineUp';
import { ALIKE, makeLookalikes, type LookalikePuzzle } from './lookalikes';
import { makePicky, verdict, type PickyPuzzle } from './pickyEater';
import { makeRooms, placeOf, welcome, type RoomPuzzle } from './roomSort';
import { clashes, layout, makeSeating, type SeatingPuzzle } from './seatingChart';
import { makeStones, trip, TURTLES, type StonesPuzzle } from './steppingStones';
import { makeSwitch, squeeze, walk, type SwitchPuzzle } from './switchback';
import { everyRule, has, makeDoors, type DoorsPuzzle } from './twoDoors';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

function play<S>(def: MiniGameDefinition, modeId = '1', players = 1, puzzles = 1) {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, CritterPlayerView<S>>();
  let host = {} as CritterHostView;
  let finished = false;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => (host = v as CritterHostView),
    sendPlayer: (id, v) => views.set(id, v as CritterPlayerView<S>),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => (finished = true),
    showingQuestion: () => {},
  };
  const game = def.create(ctx, modeId, { puzzles });
  running.push(game);
  game.start();
  const puzzle = <Z,>() => (game as unknown as { puzzle: Z }).puzzle;
  return { game, view: (id = 'p0') => views.get(id)!, host: () => host, room, puzzle, finished: () => finished };
}

const LEVELS = [1, 2, 3, 4];
const repeat = (n: number, fn: () => void) => {
  for (let i = 0; i < n; i++) fn();
};

describe('Wumble puzzles: every game', () => {
  const games = { twoDoors, pickyEater, seatingChart, lookalikes, roomSort, lineUp, lensLab, switchback, steppingStones };

  it('has four levels plus Rising, and starts at each of them', () => {
    for (const [name, def] of Object.entries(games)) {
      assert.deepEqual(def.info.modes.map((m) => m.id), ['rising', '1', '2', '3', '4'], name);
      for (const mode of def.info.modes) {
        const g = play(def, mode.id);
        assert.equal(g.host().phase, 'play', name);
        assert.ok(g.view().goal > 0, name);
      }
    }
  });

  it('Rising climbs a level each puzzle', () => {
    assert.deepEqual([0, 1, 2, 3, 4].map((i) => critterLevel('rising', i, 4)), [1, 2, 3, 4, 4]);
    assert.equal(critterLevel('3', 2, 4), 3);
  });

  it('solving scores more than a part-done puzzle, and quicker scores more', () => {
    const g = play<DoorsState>(twoDoors, '1', 3);
    const z = g.puzzle<{ answer: number[] }>();
    mock.timers.tick(5_000);
    z.answer.forEach((door, critter) => g.game.onInput('p0', { type: 'send', critter, door }));
    mock.timers.tick(30_000);
    z.answer.forEach((door, critter) => g.game.onInput('p1', { type: 'send', critter, door }));
    assert.equal(g.host().phase, 'play');
    z.answer.slice(0, 8).forEach((door, critter) => g.game.onInput('p2', { type: 'send', critter, door }));
    g.game.giveUp!('p2');
    assert.equal(g.host().phase, 'reveal');
    const [a, b, c] = g.host().players.map((p) => p.points);
    assert.ok(a > b && b >= 850 && c < 850 && c > 0, `${a} ${b} ${c}`);
  });

  it('says what each level is about, on the phone and the TV', () => {
    const g = play(twoDoors, '3');
    assert.ok(g.view().brief.length > 10);
    assert.equal(g.view().brief, g.host().brief);
  });

  it('running out of tries ends your go', () => {
    const g = play<DoorsState>(twoDoors, '1', 2);
    const z = g.puzzle<{ answer: number[] }>();
    for (let critter = 0; critter < 6; critter++) g.game.onInput('p0', { type: 'send', critter, door: 1 - z.answer[critter] });
    assert.equal(g.view().done, true);
    assert.equal(g.view().triesLeft, 0);
    assert.equal(g.view().canGiveUp, false);
    g.game.onInput('p0', { type: 'send', critter: 7, door: z.answer[7] });
    assert.equal(g.view().got, 0);
  });

  it('keeps the answer from phones until the reveal', () => {
    const g = play<DoorsState>(twoDoors);
    assert.equal(g.view().state.answer, null);
    g.game.giveUp!('p0');
    assert.ok(g.view().state.answer);
  });

  it('moves on and finishes after the last puzzle', () => {
    const g = play<DoorsState>(twoDoors, '1', 1, 2);
    g.game.giveUp!('p0');
    mock.timers.tick(60_000);
    assert.equal(g.view().puzzleNumber, 2);
    g.game.giveUp!('p0');
    mock.timers.tick(60_000);
    assert.equal(g.host().phase, 'gameEnd');
    mock.timers.tick(60_000);
    assert.ok(g.finished());
  });
});

describe('Two Doors', () => {
  it('has as many rules to pick from as there could be', () => {
    assert.deepEqual(LEVELS.map((l) => everyRule(l).length), [20, 40, 150, 500]);
  });

  it('takes sixteen, and splits them as near to half as any rule could', () => {
    for (const level of LEVELS)
      repeat(20, () => {
        const z = makeDoors(level);
        assert.equal(z.critters.length, PARTY);
        const off = (f: DoorsPuzzle['features']) => Math.abs(z.critters.filter((t) => has(t, f)).length - 8);
        assert.equal(off(z.features), Math.min(...everyRule(level).map(off)));
        z.critters.forEach((t, i) => assert.equal(z.answer[i], has(t, z.features) ? z.picky : 1 - z.picky));
      });
  });

  it('shuts both doors at the sixth mistake', () => {
    const g = play<DoorsState>(twoDoors);
    const z = g.puzzle<DoorsPuzzle>();
    for (let c = 0; c < 5; c++) g.game.onInput('p0', { type: 'send', critter: c, door: 1 - z.answer[c] });
    assert.equal(g.view().done, false);
    g.game.onInput('p0', { type: 'send', critter: 5, door: z.answer[5] });
    assert.equal(g.view().got, 1);
    g.game.onInput('p0', { type: 'send', critter: 6, door: 1 - z.answer[6] });
    assert.equal(g.host().phase, 'reveal');
  });
});

describe('Picky Eater', () => {
  it('has the right toppings and customers, and nobody shares a favourite', () => {
    assert.deepEqual(PICKY_LEVELS.map((l) => [l.savoury, l.sweet, l.customers, l.tries, l.pit]), [[5, 0, 1, 6, 0], [4, 2, 2, 7, 0], [5, 2, 3, 7, 0], [5, 3, 3, 7, 4]]);
    for (const level of LEVELS)
      repeat(100, () => {
        const z = makePicky(level);
        const all = z.wants.flat();
        assert.equal(new Set(all).size, all.length);
        assert.ok(z.wants.every((w) => w.length) && all.length >= PICKY_LEVELS[level - 1].least);
        if (level > 2) assert.equal(all.length, z.toppings.length);
        assert.equal(new Set(z.pit.map((p) => [...p].sort().join())).size, PICKY_LEVELS[level - 1].pit);
        for (const p of z.pit) assert.equal(verdict(z.wants, p).who, null);
      });
  });

  it('shows each plate to everyone, and leaves it by whoever likes all of it', () => {
    assert.deepEqual(verdict([[0, 1], [2, 3]], [2]), { who: 1, full: false });
    assert.deepEqual(verdict([[0, 1], [2, 3]], [2, 3]), { who: 1, full: true });
    assert.deepEqual(verdict([[0, 1], [2, 3]], [1, 2]), { who: null, full: false });
  });

  it('forgives six bad plates, then each one costs a Wumble', () => {
    const g = play<PickyState>(pickyEater);
    const z = g.puzzle<PickyPuzzle>();
    const plates = Array.from({ length: 31 }, (_, n) => [0, 1, 2, 3, 4].filter((i) => (n + 1) & (1 << i))).filter((p) => !verdict(z.wants, p).full);
    plates.slice(0, 6).forEach((picks) => g.game.onInput('p0', { type: 'serve', picks }));
    assert.deepEqual([g.view().lost, g.view().triesLeft, g.view().done], [0, 0, false]);
    plates.slice(6, 8).forEach((picks) => g.game.onInput('p0', { type: 'serve', picks }));
    assert.equal(g.view().lost, 2);
    assert.equal(g.view().state.party.length, 14);
    g.game.onInput('p0', { type: 'serve', picks: z.wants[0] });
    assert.equal(g.view().got, 14);
    assert.equal(g.host().phase, 'reveal');
    assert.ok(g.view().points > 0 && g.view().points < 850);
  });

  it('gets everyone through when they are all fed', () => {
    const g = play<PickyState>(pickyEater, '4');
    g.puzzle<PickyPuzzle>().wants.forEach((picks) => g.game.onInput('p0', { type: 'serve', picks }));
    assert.equal(g.view().got, PARTY);
    assert.ok(g.view().finishMs !== null);
  });
});

describe('Seating Chart', () => {
  it('has the four seat plans: a chain, two rows, a block, and a tight block', () => {
    assert.deepEqual(LEVELS.map((l) => layout(l).seats.length), [16, 16, 16, 16]);
    assert.deepEqual(LEVELS.map((l) => layout(l).edges.length), [15, 22, 24, 33]);
    const most = (l: number) => Math.max(...layout(l).seats.map((_, i) => layout(l).edges.filter((e) => e.includes(i)).length));
    assert.deepEqual(LEVELS.map(most), [2, 3, 4, 6]);
  });

  it('can always be filled', () => {
    for (const level of LEVELS)
      repeat(20, () => {
        const z = makeSeating(level);
        const seated: (number | null)[] = z.seats.map(() => null);
        z.answer.forEach((who, seat) => {
          assert.deepEqual(clashes(z, seated, who, seat), []);
          seated[seat] = who;
        });
      });
  });

  it('turns away anyone who clashes with a neighbour, at no cost', () => {
    const g = play<SeatingState>(seatingChart, '2');
    const z = g.puzzle<SeatingPuzzle>();
    g.game.onInput('p0', { type: 'sit', critter: 0, seat: 0 });
    const odd = z.critters.findIndex((t) => !sharedTraits(t, z.critters[0]).length);
    if (odd >= 0) {
      g.game.onInput('p0', { type: 'sit', critter: odd, seat: 1 });
      assert.deepEqual(g.view().state.clash, { critter: odd, seat: 1, with: [0] });
    }
    assert.equal(g.view().got, 1);
    assert.equal(g.view().triesMax, 0);
    g.game.onInput('p0', { type: 'stand', seat: 0 });
    z.answer.forEach((critter, seat) => g.game.onInput('p0', { type: 'sit', critter, seat }));
    assert.ok(g.view().finishMs !== null);
  });
});

describe('Lookalikes', () => {
  it('gives everyone a cousin by the pairing', () => {
    for (const level of LEVELS)
      repeat(30, () => {
        const z = makeLookalikes(level);
        assert.deepEqual([z.critters.length, z.bots.length, new Set(z.wanted).size], [PARTY, PARTY, 3]);
        z.critters.forEach((t, i) => t.forEach((v, k) => assert.equal(z.bots[z.answer[i]][z.goesWith[k].trait], z.goesWith[k].values[v])));
        const alike = z.goesWith.every((g, i) => g.trait === ALIKE[i]);
        assert.equal(alike, level < 3);
        if (level > 2) assert.notEqual(z.goesWith[0].trait, ALIKE[0]);
      });
  });

  it('keeps the same pairing from game to game on Easy and Hard only', () => {
    const seen = (level: number) => new Set(Array.from({ length: 12 }, () => JSON.stringify(makeLookalikes(level).goesWith))).size;
    assert.equal(seen(1), 1);
    assert.equal(seen(3), 1);
    assert.ok(seen(2) > 1 && seen(4) > 1);
  });

  it('holds six on the branch, and the seventh bumps the first one off for good', () => {
    const g = play<LookalikeState>(lookalikes);
    const z = g.puzzle<LookalikePuzzle>();
    const wrong = z.critters.map((_, i) => i).filter((i) => !z.wanted.includes(z.answer[i]));
    wrong.slice(0, 6).forEach((critter) => g.game.onInput('p0', { type: 'send', critter }));
    assert.deepEqual([g.view().lost, g.view().done], [0, false]);
    g.game.onInput('p0', { type: 'send', critter: wrong[6] });
    assert.deepEqual(g.view().state.lost, [wrong[0]]);
    assert.deepEqual(g.view().state.branch, wrong.slice(1, 7));
    z.wanted.forEach((b) => g.game.onInput('p0', { type: 'send', critter: z.answer.indexOf(b) }));
    assert.equal(g.view().got, 15);
    assert.equal(g.host().phase, 'reveal');
  });
});

describe('Room Sort', () => {
  it('has the right hotels, and time for the right number of slips', () => {
    assert.deepEqual(ROOM_LEVELS.map((l) => [l.rows * l.cols * l.doors, l.tries]), [[5, 7], [25, 10], [25, 8], [125, 10]]);
  });

  it('can always house everyone, and only boards up rooms nobody needs', () => {
    for (const level of LEVELS)
      repeat(40, () => {
        const z = makeRooms(level);
        const shut = z.boarded.filter(Boolean).length;
        assert.ok(level === 3 ? shut >= 1 && shut <= 8 : shut === 0);
        assert.equal(z.rule.length, [1, 2, 2, 3][level - 1]);
        const room: (number | null)[] = z.guests.map(() => null);
        z.dealt.forEach((r, g) => {
          assert.ok(!z.boarded[r] && welcome(z, room, g, r));
          room[g] = r;
        });
      });
  });

  it('lets a tower, a floor or a door belong to whoever takes it first', () => {
    const z: RoomPuzzle = { rows: 5, cols: 5, doors: 1, guests: [[0, 0, 0, 0], [0, 1, 0, 0], [1, 0, 0, 0]], rule: [0, 1], boarded: Array(25).fill(false), dealt: [] };
    // The first has shape 0 in tower 2 and hat 0 on floor 1.
    const room = [7, null, null];
    assert.deepEqual(placeOf(z, 7), [2, 1, 0]);
    assert.ok(welcome(z, room, 1, 12)); // Same shape, same tower; new hat, new floor.
    assert.ok(!welcome(z, room, 1, 13)); // Same shape, another tower.
    assert.ok(!welcome(z, room, 1, 7)); // A new hat on a floor that's taken.
    assert.ok(welcome(z, room, 2, 8));
    assert.ok(!welcome(z, room, 2, 13));
  });

  it('locks up at the seventh wrong room on Easy', () => {
    const g = play<RoomState>(roomSort);
    const z = g.puzzle<RoomPuzzle>();
    g.game.onInput('p0', { type: 'room', guest: 0, room: 0 });
    let slips = 0;
    for (let guest = 1; guest < PARTY && slips < 7; guest++) {
      const same = z.guests[guest][z.rule[0]] === z.guests[0][z.rule[0]];
      for (const room of same ? [1, 2, 3, 4] : [0]) {
        if (slips === 7) break;
        assert.equal(g.view().done, false);
        g.game.onInput('p0', { type: 'room', guest, room });
        slips++;
      }
    }
    assert.equal(g.view().triesLeft, 0);
    assert.equal(g.host().phase, 'reveal');
  });
});

describe('Line Up', () => {
  it('shows as much of the clue as it should', () => {
    for (const level of LEVELS)
      repeat(30, () => {
        const z = makeLineUp(level);
        const { keys, shown } = LINE_UP_LEVELS[level - 1];
        assert.equal(z.keys.length, keys);
        assert.deepEqual(z.ladders.map((l) => l.values.filter((v) => v !== null).length), shown ? Array(keys).fill(shown) : []);
        z.answer.slice(1).forEach((c, i) => assert.ok(z.rank[z.answer[i]] <= z.rank[c]));
      });
    assert.deepEqual(LINE_UP_LEVELS.map((l) => l.tries), [4, 5, 6, 7]);
  });

  it('moves a misplaced one to where they belong, and shuts the gate at the last slip', () => {
    const g = play<LineUpState>(lineUp);
    const z = g.puzzle<LineUpPuzzle>();
    let slips = 0;
    for (let critter = 0; critter < PARTY && slips < 4; critter++) {
      const place = g.view().state.line.findIndex((who, i) => who === null && !belongs(z, critter, i));
      g.game.onInput('p0', { type: 'place', critter, place });
      slips++;
      const at = g.view().state.line.indexOf(critter);
      assert.ok(belongs(z, critter, at) && at !== place);
      assert.equal(g.view().got, slips);
    }
    assert.equal(g.host().phase, 'reveal');
  });

  it('can always be finished in any order', () => {
    for (const level of LEVELS) {
      const g = play<LineUpState>(lineUp, String(level));
      const z = g.puzzle<LineUpPuzzle>();
      z.critters.forEach((_, critter) => g.game.onInput('p0', { type: 'place', critter, place: g.view().state.line.findIndex((who, i) => who === null && belongs(z, critter, i)) }));
      assert.ok(g.view().finishMs !== null);
    }
  });
});

describe('Lens Lab', () => {
  it('puts lenses on nearest first, each changing all it shows', () => {
    assert.deepEqual(throughLenses([[{ trait: 1, value: 2 }, { trait: 3, value: 'next' }], [{ trait: 1, value: 'next' }]], [0, 0, 0, 4]), [0, 3, 0, 0]);
  });

  it('always has a match to find, right to the last go', () => {
    for (const level of [1, 2])
      repeat(20, () => {
        const g = play<LensState>(lensLab, String(level));
        const z = g.puzzle<LensPuzzle>();
        for (let r = 0; r < PARTY; r++) {
          const fate = g.view().state.party.map((p) => p.fate);
          const { who } = showing(z, z.rounds[r], fate);
          assert.equal(g.view().state.pictures.length, 8);
          g.game.onInput('p0', { type: 'look', critter: who, picture: z.rounds[r].at });
          assert.equal(g.view().got, r + 1);
        }
        assert.ok(g.view().finishMs !== null);
      });
  });

  it('has lenses that work for one, or for two at once', () => {
    for (const level of [3, 4])
      repeat(20, () => {
        const g = play<LensState>(lensLab, String(level));
        const z = g.puzzle<LensPuzzle>();
        assert.equal(z.rounds.length, level === 3 ? 16 : 8);
        for (const r of z.rounds) {
          assert.equal(r.tray.length, 6);
          assert.ok(r.tray.every((l) => l.length >= 1 && l.length <= 2));
          g.game.onInput('p0', { type: 'look', ...r.answer });
        }
        assert.equal(g.view().got, PARTY);
      });
  });

  it('gives everyone one go, and loses whoever does not match', () => {
    const g = play<LensState>(lensLab, '3');
    g.game.onInput('p0', { type: 'look', left: [], right: [] });
    assert.deepEqual([g.view().got, g.view().lost, g.view().state.round], [0, 1, 1]);
    assert.equal(g.view().state.party[0].fate, 'lost');
    const z = g.puzzle<LensPuzzle>();
    for (const r of z.rounds.slice(1)) g.game.onInput('p0', { type: 'look', ...r.answer });
    assert.deepEqual([g.view().got, g.host().phase, g.view().finishMs], [15, 'reveal', null]);
  });
});

describe('Switchback', () => {
  it('turns, swaps and falls the way it says', () => {
    const map = {
      rows: 3,
      cols: 4,
      starts: [0],
      home: [1, 2],
      tiles: [null, { kind: 'arrow', dir: 1, only: { trait: 1, value: 3 } }, null, { kind: 'hole' }, null, { kind: 'arrow', dir: 0, flip: 1 }, null, null, null, { kind: 'arrow', dir: 0 }, null, null] as SwitchPuzzle['tiles'],
    };
    const flipped = Array(12).fill(false);
    assert.deepEqual(walk(map, flipped, [0, 3, 0, 0], 0), { cells: [0, 1, 5, 6, 7], home: true });
    assert.equal(flipped[5], true);
    assert.deepEqual(walk(map, flipped, [0, 3, 0, 0], 0), { cells: [0, 1, 5, 9, 10, 11], home: true });
    assert.deepEqual(walk(map, flipped, [0, 0, 0, 0], 0), { cells: [0, 1, 2, 3], home: false });
  });

  it('can lose its empty rows and columns without changing where anyone ends up', () => {
    const map = { rows: 5, cols: 5, starts: [1], home: [3], tiles: Array(25).fill(null) as SwitchPuzzle['tiles'] };
    map.tiles[8] = { kind: 'arrow', dir: 1 };
    map.tiles[18] = { kind: 'arrow', dir: 0 };
    const small = squeeze(map);
    assert.deepEqual([small.rows, small.cols, small.starts, small.home], [2, 3, [0], [1]]);
    for (const m of [map, small]) assert.equal(walk(m, m.tiles.map(() => false), [0, 0, 0, 0], 0).home, true);
  });

  it('gets nearly everyone home if you go in the right order, and few enough if you do not think', () => {
    mock.timers.reset();
    for (const level of LEVELS) {
      const z = makeSwitch(level);
      assert.equal(z.critters.length, PARTY);
      assert.ok(z.route.length >= PARTY - 2);
      const flipped = z.tiles.map(() => false);
      for (const { who, start } of z.route) assert.ok(walk(z, flipped, z.critters[who], start).home);
      assert.equal(z.tiles.filter((t) => t?.kind === 'hole').length, SWITCH_LEVELS[level - 1].holes);
      assert.equal(z.starts.length, level === 4 ? 2 : 1);
    }
  });

  it('gives everyone one walk, and leaves swapped arrows as they are', () => {
    mock.timers.reset();
    const g = play<SwitchState>(switchback, '2');
    const z = g.puzzle<SwitchPuzzle>();
    const flipped = z.tiles.map(() => false);
    let home = 0;
    z.critters.forEach((t, critter) => {
      if (walk(z, flipped, t, 0).home) home++;
      g.game.onInput('p0', { type: 'send', critter });
      g.game.onInput('p0', { type: 'send', critter });
      assert.deepEqual(g.view().state.flipped, flipped);
    });
    assert.equal(g.view().got, home);
    assert.equal(g.view().got + g.view().lost, PARTY);
    assert.equal(g.host().phase, 'reveal');
  });
});

describe('Stepping Stones', () => {
  const able = (tiles: number[][]) => TURTLES.map((s) => trip(tiles, s).across);

  it('has twelve turtles on a twelve by twelve board, and the right ones can cross', () => {
    assert.equal(TURTLES.length, 12);
    for (const level of LEVELS)
      repeat(10, () => {
        const z = makeStones(level);
        assert.equal(z.tiles.length, 144);
        assert.deepEqual(able(z.solved), z.crosses);
        assert.equal(z.crosses.filter(Boolean).length, [8, 12, 8, 8][level - 1]);
        // Enough for all sixteen, at two trips each.
        assert.ok(z.crosses.filter(Boolean).length * 2 >= PARTY);
        if (level > 2) z.turtles.forEach((s, i) => assert.equal(z.crosses[i], s.trait !== 0));
        assert.equal(z.crabs.length, [0, 0, 2, 3][level - 1]);
      });
  });

  it('can be mended with the swaps there are', () => {
    for (const level of [2, 3, 4])
      repeat(10, () => {
        const z = makeStones(level);
        assert.ok(able(z.tiles).filter(Boolean).length <= 2);
        assert.ok(z.swaps >= z.fixes.length && z.swaps % 6 === 0);
        let tiles = z.tiles;
        for (const [a, b] of [...z.fixes].reverse()) tiles = tiles.map((t, i) => (i === a ? tiles[b] : i === b ? tiles[a] : t));
        assert.deepEqual(tiles, z.solved);
      });
  });

  it('carries one at a time, twice, and a wrong try costs nothing', () => {
    const g = play<StonesState>(steppingStones);
    const z = g.puzzle<StonesPuzzle>();
    const start = (i: number) => trip(z.tiles, z.turtles[i]).path[0] / 12;
    const stuck = z.crosses.findIndex((c, i) => !c && trip(z.tiles, z.turtles[i]).path.length > 0);
    if (stuck >= 0) g.game.onInput('p0', { type: 'send', turtle: stuck, start: start(stuck) });
    assert.deepEqual([g.view().got, g.view().lost, g.view().done], [0, 0, false]);
    z.crosses.forEach((ok, turtle) => ok && [1, 2, 3].forEach(() => g.game.onInput('p0', { type: 'send', turtle, start: start(turtle) })));
    assert.equal(g.view().got, PARTY);
    assert.ok(g.view().state.turtles.every((t) => t.trips <= 2));
    assert.ok(g.view().finishMs !== null);
  });

  it('walks each crab down its own shape, and it blocks the stone it is on', () => {
    repeat(30, () => makeStones(4).crabs.forEach((c) => assert.ok(c.at < 12)));
    repeat(30, () => {
      const made = makeStones(4);
      made.crabs.forEach((c) => assert.equal(made.tiles[c.at][0], c.shape));
    });
    const g = play<StonesState>(steppingStones, '4');
    const z = g.puzzle<StonesPuzzle>();
    repeat(40, () => {
      g.game.onInput('p0', { type: 'wait' });
      g.view().state.crabs.forEach((at, i) => assert.equal(z.tiles[at][0], z.crabs[i].shape));
    });
    const shell = TURTLES.findIndex((s, i) => z.crosses[i]);
    const { path } = trip(z.solved, TURTLES[shell]);
    assert.equal(trip(z.solved, TURTLES[shell], path.slice(0, 1), [path[0]]).across, false);
  });
});
