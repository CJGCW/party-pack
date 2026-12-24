import type { ArenaHostView, ArenaPlayerView } from '../arena';
import type { MonsterId } from '../monsterArt';
import { MONSTERS } from '../monsterArt';
import type { GameInfo } from '../protocol';

export const WRONG_TURN: GameInfo = {
  id: 'wrong-turn',
  name: 'Wrong Turn',
  description:
    'Run through a maze in first person, on your own phone. At every junction, pick a way: only one’s right. Round the corner of each of the others there’s a monster, and it sends you back to the start. It’s the same maze for everyone and it doesn’t change, so remember where you went wrong. First one out wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [
    { id: 'standard', name: 'Standard', description: 'Three mazes, each longer than the last.' },
    { id: 'quick', name: 'Quick', description: 'One maze.' },
  ],
};

export const ROUND_MS = 90_000;
export const TICK_HZ = 30;
/** Once someone's out, everyone else has this long. */
export const LAST_CALL_MS = 15_000;
/** How fast they run, in cells a second. */
export const SPEED = 3.2;
/** How close a monster lets them get (in cells), and how long it has them before they're back at the start. */
export const POUNCE = 0.95;
export const CAUGHT_MS = 1_500;

/** The junctions in each round's maze, and how many of them have three ways to go. */
export const SIZES = [
  { junctions: 4, triples: 1 },
  { junctions: 5, triples: 2 },
  { junctions: 6, triples: 2 },
];
export const QUICK_SIZE = SIZES[1];

export type Way = 'left' | 'ahead' | 'right';
export const WAYS: Way[] = ['left', 'ahead', 'right'];

export interface Point {
  x: number;
  y: number;
}

export interface Junction extends Point {
  ways: Way[];
  right: Way;
  /** Down each wrong way: the path to its monster (a corner, then the monster), and which one it is. */
  wrong: Partial<Record<Way, { path: Point[]; monster: MonsterId }>>;
}

export interface Maze {
  size: number;
  /** Cells, a row at a time: 0 open, 1 wall, 2 the way out. */
  cells: Uint8Array;
  junctions: Junction[];
  /** The way to each junction from the one before (the first from the start), and last the way out. */
  legs: Point[][];
}

/** The middles of the corridors are on a grid of this many each way, two cells apart. */
const N = 17;
const SIZE = N * 2 + 1;
/** Up, right, down, left. */
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const TURN: Record<Way, number> = { left: 3, ahead: 0, right: 1 };

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * A maze from a seed, the same on the server and every phone. Every way out of a junction looks the
 * same from there: a stretch of corridor to a corner. Round it there's either the way on or a monster.
 */
export function makeMaze(seed: number, { junctions, triples }: { junctions: number; triples: number }): Maze {
  for (let go = 0; ; go++) {
    const maze = tryMaze(seeded(seed + go * 7919), junctions, triples);
    if (maze) return maze;
  }
}

function tryMaze(random: () => number, count: number, triples: number): Maze | null {
  const cells = new Uint8Array(SIZE * SIZE).fill(1);
  const used = new Set<number>();
  const key = (x: number, y: number) => y * N + x;
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && !used.has(key(x, y));
  const point = (x: number, y: number): Point => ({ x: x * 2 + 1.5, y: y * 2 + 1.5 });
  const open = (x: number, y: number) => (cells[y * SIZE + x] = 0);
  /** Digs from one place to the next, if that's not been dug. */
  const dig = (x: number, y: number, dir: number) => {
    const [dx, dy] = DIRS[dir];
    if (!free(x + dx, y + dy)) return null;
    used.add(key(x + dx, y + dy));
    open(x * 2 + 1 + dx, y * 2 + 1 + dy);
    open(x * 2 + 1 + dx * 2, y * 2 + 1 + dy * 2);
    return { x: x + dx, y: y + dy };
  };

  const three = shuffled(Array.from({ length: count }, (_, i) => i < triples), random);
  let pool: MonsterId[] = [];
  const monster = () => {
    if (!pool.length) pool = shuffled(MONSTERS.map((m) => m.id), random);
    return pool.pop()!;
  };

  const middle = Math.floor(N / 2);
  let at = { x: middle + Math.floor(random() * 5) - 2, y: middle + Math.floor(random() * 5) - 2 };
  let dir = Math.floor(random() * 4);
  used.add(key(at.x, at.y));
  open(at.x * 2 + 1, at.y * 2 + 1);
  let leg = [point(at.x, at.y)];
  for (let i = 0; i < 2; i++) {
    const next = dig(at.x, at.y, dir);
    if (!next) return null;
    at = next;
  }
  leg.push(point(at.x, at.y));

  const legs = [leg];
  const made: Junction[] = [];
  for (let j = 0; j < count; j++) {
    const closed = three[j] ? null : WAYS[Math.floor(random() * WAYS.length)];
    const ways = WAYS.filter((w) => w !== closed);
    const right = ways[Math.floor(random() * ways.length)];
    const here: Junction = { ...point(at.x, at.y), ways: [...ways], right, wrong: {} };
    // The corridors to the corners first, so no way runs into another's.
    const corners = ways.map((way) => ({ way, dir: (dir + TURN[way]) % 4, spot: dig(at.x, at.y, (dir + TURN[way]) % 4) }));
    if (corners.some((c) => !c.spot)) return null;
    const from = here;
    let on: { x: number; y: number; dir: number } | null = null;
    for (const c of shuffled(corners, random)) {
      const spot = c.spot!;
      let end: { x: number; y: number } | null = null;
      let turned = 0;
      for (const side of shuffled([1, 3], random)) {
        turned = (c.dir + side) % 4;
        end = dig(spot.x, spot.y, turned);
        if (end) break;
      }
      if (!end) return null;
      if (c.way !== right) {
        here.wrong[c.way] = { path: [{ x: from.x, y: from.y }, point(spot.x, spot.y), point(end.x, end.y)], monster: monster() };
        continue;
      }
      leg = [{ x: from.x, y: from.y }, point(spot.x, spot.y)];
      on = { ...end, dir: turned };
    }
    if (!on) return null;
    made.push(here);
    // On to the next junction, or the way out.
    const next = dig(on.x, on.y, on.dir);
    if (!next) return null;
    at = next;
    dir = on.dir;
    leg.push(point(at.x, at.y));
    legs.push(leg);
  }
  const [dx, dy] = DIRS[dir];
  cells[(at.y * 2 + 1 + dy) * SIZE + at.x * 2 + 1 + dx] = 2;
  return { size: SIZE, cells, junctions: made, legs };
}

/** How long a path is, in cells. */
export function lengthOf(path: Point[]) {
  let n = 0;
  for (let i = 1; i < path.length; i++) n += Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y);
  return n;
}

/** Where `s` cells along a path is, and which way it's going (radians, 0 is right and round clockwise). */
export function along(path: Point[], s: number) {
  let left = Math.max(0, s);
  for (let i = 1; ; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const n = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (left <= n || i === path.length - 1) {
      const k = Math.min(1, left / n);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, angle };
    }
    left -= n;
  }
}

// ---- Input (phone → server) -------------------------------------------------------------------

/** Which way to go at the next junction. It can be picked on the way there, and changed until they get there. */
export type TurnInput = { type: 'go'; way: Way };

// ---- Views (server → screens) -----------------------------------------------------------------

export type Doing = 'run' | 'wait' | 'caught' | 'out';

export interface RunnerView {
  playerId: string;
  /** The junction they're on the way to (or past the last, the way out), and how far along that leg, 0 to 1. */
  junction: number;
  along: number;
  /** Down a wrong way, or not (they don't know yet, and neither does the TV till they're caught). */
  doing: Doing;
  /** Who's got them, while they're caught. */
  monster: MonsterId | null;
  /** The furthest junction they've got past. */
  best: number;
  falls: number;
  outMs: number | null;
}

export interface TurnWorld {
  junctions: number;
  runners: (RunnerView & { color: string; name: string })[];
  /** How long's left once someone's out, or null. */
  lastCallMs: number | null;
}

export interface TurnPlayerState {
  /** What to make the maze from. */
  seed: number;
  size: { junctions: number; triples: number };
  junction: number;
  /** The way they've gone wrong (null on the right path), and how far along they are, in cells. */
  wrong: Way | null;
  s: number;
  doing: Doing;
  pick: Way | null;
  falls: number;
  best: number;
  outMs: number | null;
  place: number;
  lastCallMs: number | null;
}

export type TurnHostView = ArenaHostView<TurnWorld>;
export type TurnPlayerView = ArenaPlayerView<TurnPlayerState>;
