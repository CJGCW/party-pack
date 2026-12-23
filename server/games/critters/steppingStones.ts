import { TILE_OPTIONS, wumble, type Piece, type Traits } from '../../../shared/critters';
import { PARTY, STEPPING_STONES, STONES_LEVELS, STONES_SIZE as N, TURTLE_TRIPS, type Shell, type StonesState } from '../../../shared/games/critterGames';
import { critterGame, randInt, randomParty, shuffled, type Board } from './engine';

export interface StonesPuzzle {
  party: Traits[];
  /** The stones as they start, and with every gap mended. */
  tiles: Traits[];
  solved: Traits[];
  /** One for each shape, colour and mark. */
  turtles: Shell[];
  /** By turtle: whether there's a way across for them on `solved`. */
  crosses: boolean[];
  /** Swaps that mend the gaps. */
  fixes: [number, number][];
  /** By crab: the shape it walks on, and where it starts. */
  crabs: { shape: number; at: number }[];
  swaps: number;
}
interface StonesBoard extends Board {
  tiles: Traits[];
  trips: number[];
  crabs: number[];
  swapsLeft: number;
  last: StonesState['last'];
}

export const TURTLES: Shell[] = TILE_OPTIONS.flatMap((n, trait) => Array.from({ length: n }, (_, value) => ({ trait, value })));

/** The shortest way from a turtle's first stones to the far side, or as far as it gets if there isn't one. Crabs go down instead of across. */
export function trip(tiles: Traits[], shell: Shell, blocked: number[] = [], from: number[] = Array.from({ length: N }, (_, r) => r * N), down = false): { path: number[]; across: boolean } {
  const holds = (c: number) => tiles[c][shell.trait] === shell.value && !blocked.includes(c);
  const far = (c: number) => (down ? Math.floor(c / N) : c % N);
  const came = new Map<number, number>();
  const queue = from.filter(holds);
  queue.forEach((c) => came.set(c, -1));
  let furthest = queue[0];
  let across = false;
  for (let i = 0; i < queue.length && !across; i++) {
    const cell = queue[i];
    if (far(furthest) < far(cell)) furthest = cell;
    if (far(cell) === N - 1) {
      across = true;
      furthest = cell;
      break;
    }
    for (const n of [cell % N < N - 1 ? cell + 1 : -1, cell % N ? cell - 1 : -1, cell - N, cell + N]) {
      if (n < 0 || n >= N * N || came.has(n) || !holds(n)) continue;
      came.set(n, cell);
      queue.push(n);
    }
  }
  const path: number[] = [];
  for (let c = furthest; c !== undefined && c !== -1; c = came.get(c)!) path.unshift(c);
  return { path, across };
}

/** `n` ways across that never share a stone, wiggling inside a band of rows each. */
function waysAcross(n: number): number[][] {
  const edges = Array.from({ length: n + 1 }, (_, i) => Math.round((i * N) / n));
  return Array.from({ length: n }, (_, i) => {
    const [top, bottom] = [edges[i], edges[i + 1]];
    const route: number[] = [];
    let row = top + randInt(bottom - top);
    for (let col = 0; col < N; col++) {
      route.push(row * N + col);
      if (col === N - 1 || Math.random() < 0.45) continue;
      const to = top + randInt(bottom - top);
      while (row !== to) {
        row += Math.sign(to - row);
        route.push(row * N + col);
      }
    }
    return route;
  });
}
const turned = (cell: number) => (cell % N) * N + Math.floor(cell / N);
const swapped = (tiles: Traits[], a: number, b: number) => tiles.map((t, i) => (i === a ? tiles[b] : i === b ? tiles[a] : t));

export function makeStones(level: number): StonesPuzzle {
  const { cut, swaps, crabs: crabCount } = STONES_LEVELS[level - 1];
  for (;;) {
    const solved: Traits[] = Array.from({ length: N * N }, () => TILE_OPTIONS.map((n) => randInt(n)));
    // Every shape, colour and mark gets a way across. With crabs about, the shapes go down instead.
    const ways = new Map<string, number[]>();
    TILE_OPTIONS.forEach((n, trait) => {
      const values = shuffled(Array.from({ length: n }, (_, v) => v));
      waysAcross(n).forEach((route, i) => {
        const cells = crabCount && trait === 0 ? route.map(turned) : route;
        for (const c of cells) solved[c][trait] = values[i];
        ways.set(`${trait}:${values[i]}`, cells);
      });
    });
    const able = (tiles: Traits[]) => TURTLES.filter((s) => trip(tiles, s).across);
    const meant = TURTLES.filter((s) => !crabCount || s.trait !== 0);
    const base = able(solved);
    if (base.length !== meant.length) continue;
    let tiles = solved;
    const fixes: [number, number][] = [];
    if (!swaps) {
      // Four turtles' ways are broken for good, by changing a stone or two on each.
      const broken = shuffled(meant).slice(0, cut);
      for (const s of broken) {
        const route = ways.get(`${s.trait}:${s.value}`)!;
        for (const c of shuffled(route.slice(1)).slice(0, 2)) solved[c][s.trait] = (s.value + 1 + randInt(TILE_OPTIONS[s.trait] - 1)) % TILE_OPTIONS[s.trait];
      }
      const now = able(solved);
      if (now.length !== meant.length - cut || broken.some((s) => now.includes(s))) continue;
    } else {
      // Knock a stone out of most ways across, each by a swap, so swapping back is all it takes.
      // Crabs keep the stone they start on.
      const touched = new Set<number>(crabCount ? TURTLES.filter((s) => s.trait === 0).map((s) => ways.get(`0:${s.value}`)![0]) : []);
      for (const s of shuffled(meant).slice(0, cut)) {
        const route = trip(solved, s).path.filter((c) => !touched.has(c));
        const spare = shuffled(Array.from({ length: N * N }, (_, i) => i)).filter((c) => !touched.has(c) && solved[c][s.trait] !== s.value);
        const gap = shuffled(route)
          .flatMap((a) => spare.slice(0, 6).map((b): [number, number] => [a, b]))
          .find(([a, b]) => !trip(swapped(tiles, a, b), s).across);
        if (!gap) continue;
        fixes.push(gap);
        gap.forEach((c) => touched.add(c));
        tiles = swapped(tiles, ...gap);
      }
      if (able(tiles).length > 2 || fixes.length < meant.length - 1) continue;
    }
    const crossing = able(solved);
    const crabs = shuffled(TURTLES.filter((s) => s.trait === 0))
      .slice(0, crabCount)
      .map((s) => ({ shape: s.value, at: ways.get(`0:${s.value}`)![0] }));
    // The stick lasts for six goes at a time, and always for enough of them.
    return { party: randomParty(), tiles, solved, turtles: TURTLES, crosses: TURTLES.map((s) => crossing.includes(s)), fixes, crabs, swaps: swaps ? 6 * Math.ceil((fixes.length * 2 + 5) / 6) : 0 };
  }
}

/** Each crab takes a step along its own shape, down the board, and starts again at the top once it's down. If its way is broken, it stops there. */
function scuttle(z: StonesPuzzle, tiles: Traits[], crabs: number[]) {
  return crabs.map((at, i) => {
    const shell = { trait: 0, value: z.crabs[i].shape };
    if (Math.floor(at / N) === N - 1) {
      const top = Array.from({ length: N }, (_, c) => c).filter((c) => tiles[c][0] === shell.value);
      return top.find((c) => trip(tiles, shell, [], [c], true).across) ?? at;
    }
    const { path } = trip(tiles, shell, [], [at], true);
    return path[1] ?? at;
  });
}

export const steppingStones = critterGame<StonesPuzzle, StonesBoard>({
  info: STEPPING_STONES,
  levels: STONES_LEVELS,
  make: makeStones,
  board: (z) => ({ got: 0, goal: PARTY, tiles: z.tiles, trips: z.turtles.map(() => 0), crabs: z.crabs.map((c) => c.at), swapsLeft: z.swaps, last: null }),
  input(z, b, raw) {
    const input = raw as { type?: string; turtle?: number; start?: number; a?: number; b?: number };
    const onBoard = (c: unknown) => Number.isInteger(c) && (c as number) >= 0 && (c as number) < N * N;
    if (input.type === 'wait') {
      if (!b.crabs.length) return false;
      b.crabs = scuttle(z, b.tiles, b.crabs);
      b.last = null;
      b.note = null;
      return true;
    }
    if (input.type === 'swap') {
      const [p, q] = [input.a!, input.b!];
      if (!b.swapsLeft || !onBoard(p) || !onBoard(q) || p === q) return false;
      b.tiles = swapped(b.tiles, p, q);
      b.swapsLeft--;
      b.crabs = scuttle(z, b.tiles, b.crabs);
      b.last = null;
      b.note = b.swapsLeft ? null : { text: 'That was your last swap.', kind: '' };
      return true;
    }
    const { turtle, start } = input;
    if (input.type !== 'send' || !Number.isInteger(turtle) || turtle! < 0 || turtle! >= z.turtles.length || b.trips[turtle!] >= TURTLE_TRIPS) return false;
    // They set off from any stone of theirs on the left.
    if (!Number.isInteger(start) || start! < 0 || start! >= N) return false;
    const shell = z.turtles[turtle!];
    if (b.tiles[start! * N][shell.trait] !== shell.value) return false;
    const { path, across } = trip(b.tiles, shell, b.crabs, [start! * N]);
    // With a crab in the way, they'd get there if it moved.
    const crab = !across && trip(b.tiles, shell, [], [start! * N]).across;
    b.last = { turtle: turtle!, path, across };
    b.crabs = scuttle(z, b.tiles, b.crabs);
    if (across) {
      b.trips[turtle!]++;
      b.got++;
      b.note = { text: b.trips[turtle!] < TURTLE_TRIPS ? 'Across! That turtle can go once more.' : 'Across!', kind: 'good' };
    } else b.note = { text: crab ? 'A crab was in the way. Try again now it has moved.' : 'No way through, so they came back.', kind: 'bad' };
    return true;
  },
  phone(z, b, reveal): StonesState {
    return {
      size: N,
      tiles: reveal ? z.solved : b.tiles,
      turtles: z.turtles.map((shell, i) => ({ shell, trips: b.trips[i] })),
      crabs: reveal ? [] : b.crabs,
      swapsLeft: b.swapsLeft,
      swaps: z.swaps,
      waiting: z.party.slice(b.got),
      last: reveal ? null : b.last,
      answer: reveal ? z.crosses : null,
    };
  },
  stage(z, reveal) {
    return [
      { label: reveal ? 'With the gaps mended' : undefined, pieces: (reveal ? z.solved : z.tiles).map((t): Piece => ({ k: 't', t })), cols: N },
      { pieces: z.party.map((t) => wumble(t)), cols: 4 },
    ];
  },
});
