import { wumble, type Traits } from '../../../shared/critters';
import { PARTY, SWITCHBACK, SWITCH_LEVELS, SWITCH_SIZE, type Dir, type SwitchState, type Tile } from '../../../shared/games/critterGames';
import { critterGame, pickOne, randInt, randomParty, shuffled, type Board } from './engine';

export interface SwitchMap {
  rows: number;
  cols: number;
  tiles: (Tile | null)[];
  starts: number[];
  home: number[];
}
export interface SwitchPuzzle extends SwitchMap {
  critters: Traits[];
  route: { who: number; start: number }[];
}
interface SwitchBoard extends Board {
  flipped: boolean[];
  fate: SwitchState['critters'][number]['fate'][];
  last: SwitchState['last'];
}

const STEP: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** Round and round this long, and they're not getting out. */
const TOO_LONG = 90;

/** Walks a Wumble in from `start` (a place in `starts`), swapping arrows on the way. */
export function walk(z: SwitchMap, flipped: boolean[], t: Traits, start: number) {
  const cells: number[] = [];
  let row = z.starts[start];
  let col = 0;
  let dir: Dir = 0;
  while (cells.length < TOO_LONG) {
    const cell = row * z.cols + col;
    cells.push(cell);
    const tile = z.tiles[cell];
    if (tile?.kind === 'hole') return { cells, home: false };
    if (tile?.kind === 'button') z.tiles.forEach((other, i) => other?.kind === 'arrow' && other.color === tile.color && (flipped[i] = !flipped[i]));
    if (tile?.kind === 'arrow' && (!tile.only || t[tile.only.trait] === tile.only.value)) {
      dir = flipped[cell] ? tile.flip! : tile.dir;
      if (tile.flip !== undefined && tile.color === undefined) flipped[cell] = !flipped[cell];
    }
    row += STEP[dir][0];
    col += STEP[dir][1];
    if (row < 0 || col < 0 || row >= z.rows || col >= z.cols) return { cells, home: dir === 0 && z.home.includes(row) };
  }
  return { cells, home: false };
}

type Party = { who: number; start: number }[];

/** An order that gets as many home as it can, by always sending someone who'll make it. */
export function guide(z: SwitchMap & { critters: Traits[] }, tries: number): { order: Party; met: Set<number> } {
  let best: { order: Party; met: Set<number> } = { order: [], met: new Set() };
  for (let n = 0; n < tries && best.order.length < z.critters.length; n++) {
    const flipped = z.tiles.map(() => false);
    const order: Party = [];
    const met = new Set<number>();
    let left = shuffled(z.critters.map((_, i) => i));
    for (;;) {
      const next = left.flatMap((who) => shuffled(z.starts.map((_, start) => start)).map((start) => ({ who, start }))).find((o) => walk(z, [...flipped], z.critters[o.who], o.start).home);
      if (!next) break;
      walk(z, flipped, z.critters[next.who], next.start).cells.forEach((c) => met.add(c));
      order.push(next);
      left = left.filter((w) => w !== next.who);
    }
    if (order.length > best.order.length) best = { order, met };
  }
  return best;
}

/** How many get home if you just send them as they come. */
function byLuck(z: SwitchMap & { critters: Traits[] }) {
  const flipped = z.tiles.map(() => false);
  return shuffled(z.critters).filter((t) => walk(z, flipped, t, randInt(z.starts.length)).home).length;
}

/** Rows on the far side they can get home from. */
const LEDGE = 3;
/** Long enough to find a good board almost every time; after that, the best so far has to do. */
const SEARCH_MS = 900;

export function makeSwitch(level: number): SwitchPuzzle {
  const spec = SWITCH_LEVELS[level - 1];
  const { rows, cols } = SWITCH_SIZE;
  const critters = randomParty();
  const everyRow = Array.from({ length: rows }, (_, i) => i);
  /** Options at least three of the party have, for the arrows that only turn some. */
  const popular = [0, 1, 2, 3].flatMap((trait) => [0, 1, 2, 3, 4].filter((v) => critters.filter((t) => t[trait] === v).length >= 3).map((value) => ({ trait, value })));

  interface Try extends SwitchMap {
    critters: Traits[];
    score: number;
    order: Party;
    met: Set<number>;
    luck: number;
  }
  const judge = (map: SwitchMap): Try => {
    const z = { ...map, critters };
    const { order, met } = guide(z, 2);
    // Things nobody meets are wasted, most of all the ones that make it a puzzle.
    const wasted = map.tiles.reduce((n, t, i) => (!t || met.has(i) ? n : n + (t.kind === 'button' || (t.kind === 'arrow' && (t.only || t.flip !== undefined)) ? 1.5 : 0.4)), 0);
    const luck = [0, 1, 2, 3].reduce((n) => n + byLuck(z), 0) / 4;
    return { ...z, order, met, luck, score: order.length * 2 - wasted - Math.max(0, luck - 8) * 2 };
  };
  const good = (t: Try) => t.order.length === PARTY && t.luck <= 11 && t.tiles.every((x, i) => !x || t.met.has(i) || (x.kind === 'arrow' && !x.only && x.flip === undefined));

  const deal = (): SwitchMap => {
    const starts = shuffled(everyRow).slice(0, spec.starts).sort((a, b) => a - b);
    const top = randInt(rows - LEDGE + 1);
    const map: SwitchMap = { rows, cols, tiles: Array(rows * cols).fill(null), starts, home: everyRow.slice(top, top + LEDGE) };
    const kinds: Tile[] = [
      ...Array.from({ length: spec.plain }, (): Tile => ({ kind: 'arrow', dir: 0 })),
      ...Array.from({ length: spec.picky }, (): Tile => ({ kind: 'arrow', dir: 0, only: pickOne(popular) })),
      ...Array.from({ length: spec.flips }, (): Tile => ({ kind: 'arrow', dir: 0, flip: 1 })),
      ...Array.from({ length: spec.colors }, (_, color): Tile => ({ kind: 'arrow', dir: 0, flip: 1, color })),
      ...Array.from({ length: spec.colors }, (_, color): Tile => ({ kind: 'button', color })),
    ];
    for (const t of shuffled(kinds)) place(map, t);
    return map;
  };
  const turn = (t: Tile, cell: number): Tile => {
    if (t.kind !== 'arrow') return t;
    const [row, col] = [Math.floor(cell / cols), cell % cols];
    const ways = shuffled(([0, 1, 2, 3] as Dir[]).filter((d) => row + STEP[d][0] >= 0 && row + STEP[d][0] < rows && col + STEP[d][1] < cols && col + STEP[d][1] >= 0));
    return { ...t, dir: ways[0], ...(t.flip === undefined ? {} : { flip: ways[1] }), ...(t.only ? { only: pickOne(popular) } : {}) };
  };
  /** Puts something where somebody will meet it. */
  function place(map: SwitchMap, t: Tile) {
    const flipped = map.tiles.map(() => false);
    const trodden = [...new Set(critters.flatMap((c) => map.starts.flatMap((_, s) => walk(map, flipped, c, s).cells)))].filter((c) => !map.tiles[c] && !(c % cols === 0 && map.starts.includes(Math.floor(c / cols))));
    const cell = trodden.length ? pickOne(trodden) : pickOne(map.tiles.flatMap((x, i) => (x || i % cols === 0 ? [] : [i])));
    map.tiles[cell] = turn(t, cell);
  }

  // Start from anything, and keep changing one thing at a time for the better.
  const stopAt = performance.now() + SEARCH_MS;
  let best = judge(deal());
  for (;;) {
    let now = judge(deal());
    for (let stale = 0; stale < 140 && !good(now); stale++) {
      const next: SwitchMap = { rows, cols, starts: now.starts, home: now.home, tiles: [...now.tiles] };
      const cell = pickOne(next.tiles.flatMap((t, i) => (t ? [i] : [])));
      const t = next.tiles[cell]!;
      if (t.kind === 'button' || Math.random() < 0.5) {
        next.tiles[cell] = null;
        place(next, t);
      } else next.tiles[cell] = turn(t, cell);
      const tried = judge(next);
      if (tried.score > now.score) stale = 0;
      if (tried.score >= now.score) now = tried;
      if (performance.now() > stopAt) break;
    }
    if (now.order.length > best.order.length || (now.order.length === best.order.length && now.score > best.score)) best = now;
    if (good(now) || (performance.now() > stopAt && (best.order.length === PARTY || (performance.now() > stopAt + 600 && best.order.length >= PARTY - 2)))) break;
  }
  const { starts, home, order, met } = best;
  const tiles = best.tiles.map((t, i) => (t && !met.has(i) && t.kind === 'arrow' && !t.only && t.flip === undefined ? null : t));
  // Holes go where nobody walks on the way home, and first of all where they'd go wrong.
  const strays = new Set(critters.flatMap((c) => starts.flatMap((_, s) => walk(best, best.tiles.map((t) => t?.kind === 'arrow' && t.flip !== undefined && Math.random() < 0.5), c, s).cells)));
  const spare = shuffled(tiles.map((_, i) => i).filter((i) => !met.has(i) && !tiles[i] && !(i % cols === 0 && starts.includes(Math.floor(i / cols))))).sort((a, b) => Number(strays.has(b)) - Number(strays.has(a)));
  for (const i of spare.slice(0, spec.holes)) tiles[i] = { kind: 'hole' };
  return { ...squeeze({ rows, cols, starts, home, tiles }), critters, route: order };
}

/** Takes out rows and columns with nothing in. Nobody turns there, so every walk goes the same way, and phones can draw the rest bigger. */
export function squeeze({ rows, cols, starts, home, tiles }: SwitchMap): SwitchMap {
  const down = Array.from({ length: rows }, (_, r) => r).filter((r) => starts.includes(r) || home.includes(r) || tiles.slice(r * cols, (r + 1) * cols).some(Boolean));
  const across = Array.from({ length: cols }, (_, c) => c).filter((c) => c === 0 || c === cols - 1 || down.some((r) => tiles[r * cols + c]));
  return { rows: down.length, cols: across.length, starts: starts.map((r) => down.indexOf(r)), home: home.map((r) => down.indexOf(r)), tiles: down.flatMap((r) => across.map((c) => tiles[r * cols + c])) };
}

export const switchback = critterGame<SwitchPuzzle, SwitchBoard>({
  info: SWITCHBACK,
  levels: SWITCH_LEVELS,
  make: makeSwitch,
  board: (z) => ({ got: 0, goal: z.critters.length, lost: 0, flipped: z.tiles.map(() => false), fate: z.critters.map(() => 'waiting' as const), last: null }),
  input(z, b, raw) {
    const input = raw as { type?: string; critter?: number; start?: number };
    const { critter } = input;
    const start = input.start ?? 0;
    if (input.type !== 'send' || !Number.isInteger(critter) || b.fate[critter!] !== 'waiting') return false;
    if (!Number.isInteger(start) || start < 0 || start >= z.starts.length) return false;
    const { cells, home } = walk(z, b.flipped, z.critters[critter!], start);
    b.last = { critter: critter!, start, cells, home };
    b.fate[critter!] = home ? 'home' : 'lost';
    if (home) b.got++;
    else b.lost!++;
    b.note = home ? { text: 'Home!', kind: 'good' } : { text: "They're lost. Watch which way the arrows point now.", kind: 'bad' };
    b.over = b.got + b.lost! >= z.critters.length;
    return true;
  },
  phone(z, b, reveal): SwitchState {
    return {
      rows: z.rows,
      cols: z.cols,
      tiles: z.tiles,
      starts: z.starts,
      home: z.home,
      flipped: b.flipped,
      critters: z.critters.map((t, i) => ({ t, fate: b.fate[i] })),
      last: b.last,
      answer: reveal ? z.route : null,
    };
  },
  stage(z, reveal) {
    return [{ label: reveal ? 'An order that works' : undefined, pieces: (reveal ? z.route.map((r) => z.critters[r.who]) : z.critters).map((t) => wumble(t)), cols: 8 }];
  },
});
