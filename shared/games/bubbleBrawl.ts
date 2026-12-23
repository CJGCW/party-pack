import type { BoardsHostView, BoardsPlayerView } from '../boards';
import type { GameInfo } from '../protocol';

export const BUBBLE_BRAWL: GameInfo = {
  id: 'bubble-brawl',
  name: 'Bubble Brawl',
  description: 'Turn your phone to aim, tap FIRE to shoot. Three or more of a colour pop, and anything left hanging drops onto a rival. Clear the board for the next level. The ceiling keeps coming down, and bubbles past the line put you out. Last one standing wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Last one standing wins; dropped bubbles land on your rivals.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored by survival. Bubbles sit on a hex grid
// hanging from the ceiling, in a pattern that's this level's (see server/games/bubbleLevels.ts): even rows hold COLS bubbles, odd rows (shifted half a bubble right)
// one fewer. Board units: the board's BOARD_W × BOARD_H, bubbles BUBBLE_D across.

export const ROUND_MS = 120_000;
export const TICK_HZ = 30;
export const COLS = 8;
export const BUBBLE_D = 48;
export const BUBBLE_R = BUBBLE_D / 2;
export const ROW_H = BUBBLE_D * (Math.sqrt(3) / 2);
export const BOARD_W = COLS * BUBBLE_D;
/** A strip across the top for the player's name; the ceiling starts below it. */
export const TOP = 44;
/** Rows a board has room for: a bubble in this row (counting the ceiling's drops) is over the line. */
export const DEAD_ROW = 14;
export const BOARD_H = 730 + TOP;
/** Where shots leave from. */
export const SHOOTER_X = BOARD_W / 2;
export const SHOOTER_Y = BOARD_H - 44;
export const SHOT_SPEED = 1500;
/** Aim's limited to this far either side of straight up (radians). */
export const MAX_AIM = 1.35;
export const COLOR_COUNT = 5;
export const COLORS = ['#ff5d73', '#ffd166', '#4cd37a', '#5ec8f2', '#b48cff'];
/** How often the ceiling comes down a row, from this far into the round: gently at first, then in a hurry so somebody wins. A new level puts it back up. */
export const CEILING_PACE = [
  { from: 0, every: 15_000 },
  { from: 45_000, every: 8_000 },
  { from: 75_000, every: 4_500 },
  { from: 100_000, every: 2_500 },
] as const;
export const ceilingEvery = (ms: number): number => CEILING_PACE.filter((p) => Math.max(0, ms) >= p.from).at(-1)!.every;
/** It shakes for this long first. */
export const CEILING_WARN_MS = 2_000;
/** Clearing a level sends this many bubbles to a rival. */
export const CLEAR_GARBAGE = 6;
/** Matches this big pop. */
export const MATCH = 3;

export const rowLength = (row: number) => (row % 2 ? COLS - 1 : COLS);

/** The middle of the bubble at (row, col), `drops` rows down from the top. */
export function cellCenter(row: number, col: number, drops = 0) {
  return { x: BUBBLE_R + col * BUBBLE_D + (row % 2 ? BUBBLE_R : 0), y: TOP + BUBBLE_R + (row + drops) * ROW_H };
}

/** The cells touching (row, col). */
export function neighbours(row: number, col: number): [number, number][] {
  const odd = row % 2 === 1;
  const out: [number, number][] = [
    [row, col - 1],
    [row, col + 1],
    [row - 1, odd ? col : col - 1],
    [row - 1, odd ? col + 1 : col],
    [row + 1, odd ? col : col - 1],
    [row + 1, odd ? col + 1 : col],
  ];
  return out.filter(([r, c]) => r >= 0 && c >= 0 && c < rowLength(r));
}

/** Colour index per cell, row by row from the ceiling, -1 empty. */
export type Grid = number[][];
export const filled = (grid: Grid, r: number, c: number) => (grid[r]?.[c] ?? -1) >= 0;

export interface Flight {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
/** Shots move in this many small steps a tick, so they can't pass through a bubble. */
const SUBSTEPS = 4;
const STEP = 1 / (TICK_HZ * SUBSTEPS);
export const launch = (aim: number): Flight => ({ x: SHOOTER_X, y: SHOOTER_Y, vx: Math.sin(aim) * SHOT_SPEED, vy: -Math.cos(aim) * SHOT_SPEED });

/** Moves a shot on by a tick, off the walls. Returns the cell it sticks in once it touches something. `trail` gets each step. */
export function fly(grid: Grid, drops: number, shot: Flight, trail?: { x: number; y: number }[]): [number, number] | null {
  const ceiling = TOP + drops * ROW_H + BUBBLE_R;
  for (let s = 0; s < SUBSTEPS; s++) {
    shot.x += shot.vx * STEP;
    shot.y += shot.vy * STEP;
    if (shot.x < BUBBLE_R) [shot.x, shot.vx] = [2 * BUBBLE_R - shot.x, Math.abs(shot.vx)];
    if (shot.x > BOARD_W - BUBBLE_R) [shot.x, shot.vx] = [2 * (BOARD_W - BUBBLE_R) - shot.x, -Math.abs(shot.vx)];
    trail?.push({ x: shot.x, y: shot.y });
    if (shot.y <= ceiling || touches(grid, drops, shot)) return stick(grid, drops, shot.x, Math.max(shot.y, ceiling));
  }
  return null;
}

/** The rows a bubble at `y` could be touching. */
function rowsNear(grid: Grid, drops: number, y: number) {
  const row = Math.round((y - TOP - BUBBLE_R) / ROW_H) - drops;
  return [row - 1, row, row + 1].filter((r) => r >= 0 && r < grid.length);
}

function touches(grid: Grid, drops: number, { x, y }: Flight) {
  return rowsNear(grid, drops, y).some((r) => grid[r].some((c, i) => {
    if (c < 0) return false;
    const p = cellCenter(r, i, drops);
    return Math.hypot(p.x - x, p.y - y) < BUBBLE_D * 0.85;
  }));
}

/** Where a shot at (x, y) sticks: the nearest empty cell it can hang from. */
function stick(grid: Grid, drops: number, x: number, y: number): [number, number] {
  let best: [number, number] = [0, 0];
  let bestD = Infinity;
  for (const r of rowsNear(grid, drops, y)) {
    for (let c = 0; c < rowLength(r); c++) {
      if (filled(grid, r, c) || (r > 0 && !neighbours(r, c).some(([nr, nc]) => filled(grid, nr, nc)))) continue;
      const p = cellCenter(r, c, drops);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) [best, bestD] = [[r, c], d];
    }
  }
  return best;
}

/** The whole way a shot fired at `aim` would go, and the cell it'd stick in: what the aiming line shows. */
export function flightOf(grid: Grid, drops: number, aim: number) {
  const shot = launch(aim);
  const path: { x: number; y: number }[] = [];
  for (let k = 0; k < TICK_HZ * 4; k++) {
    const cell = fly(grid, drops, shot, path);
    if (cell) return { path, cell };
  }
  return { path, cell: null };
}

/** The grid as text, for the TV: a colour index per cell, '.' for empty. */
export const packGrid = (grid: Grid) => grid.map((row) => row.map((c) => (c < 0 ? '.' : String(c))).join('')).join('');
export function unpackGrid(packed: string, rows: number): Grid {
  let i = 0;
  return Array.from({ length: rows }, (_, r) => Array.from({ length: rowLength(r) }, () => (packed[i] === '.' ? (i++, -1) : Number(packed[i++]))));
}

// ---- Views ---------------------------------------------------------------------------------

export interface BubbleBoardState {
  /** Counts up from 1: a cleared board gets the next. */
  level: number;
  /** See packGrid. */
  grid: string;
  rows: number;
  drops: number;
  /** ms until the ceiling next comes down. */
  ceilingIn: number;
  aim: number;
  current: number;
  next: number;
  /** The shot in flight: x, y, colour (or null). */
  shot: [number, number, number] | null;
  /** Garbage on its way to this board. */
  incoming: number;
  /** Counts up each time something pops or drops, with where: row, col, colour, dropped (1/0); four numbers each. */
  burstId: number;
  burst: number[];
}

export interface BubblePlayerState {
  level: number;
  current: number;
  next: number;
  popped: number;
  sent: number;
  incoming: number;
}

export type BubbleHostView = BoardsHostView<BubbleBoardState>;
export type BubblePlayerView = BoardsPlayerView<BubblePlayerState>;

export type BubbleInput = { type: 'steer'; angle: number } | { type: 'fire' } | { type: 'swap' };
