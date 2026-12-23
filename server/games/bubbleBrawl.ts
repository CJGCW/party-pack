import {
  BUBBLE_BRAWL,
  CLEAR_GARBAGE,
  COLOR_COUNT,
  DEAD_ROW,
  MATCH,
  MAX_AIM,
  ROUND_MS,
  TICK_HZ,
  ceilingEvery,
  filled,
  fly,
  launch,
  neighbours,
  packGrid,
  rowLength,
  type BubbleBoardState,
  type BubbleInput,
  type BubblePlayerState,
  type Flight,
  type Grid,
} from '../../shared/games/bubbleBrawl';
import { BoardsGame } from './boards';
import { levelGrid, levelSize, loose } from './bubbleLevels';
import type { GameContext, MiniGameDefinition } from './MiniGame';
import { seededRandom } from './random';

/** The grid has room for a couple of rows past the line (where a board's lost). */
const GRID_ROWS = DEAD_ROW + 2;
/**
 * A shot goes where the pointer was this many ticks ago (a tenth of a second): what the player was
 * looking at when they tapped, before the tap itself nudged the phone.
 */
const STEADY_TICKS = 3;
/** At most this much garbage lands after one shot (the rest waits for the next). */
const MAX_GARBAGE_AT_ONCE = 8;

export interface Bubbles {
  seed: number;
  random: () => number;
  level: number;
  /** Colour index per cell, -1 empty. */
  grid: Grid;
  /** Rows the ceiling's come down, and ms until the next. */
  drops: number;
  ceilingIn: number;
  aim: number;
  /** Where the pointer's been the last few ticks, oldest first. */
  aimed: number[];
  current: number;
  next: number;
  shot: (Flight & { color: number }) | null;
  incoming: number;
  popped: number;
  sent: number;
  burstId: number;
  burst: number[];
}

/** Everyone's levels are the same (and their bubbles come in the same order, while the colours on the board match). */
export function newBubbles(seed: number): Bubbles {
  const b: Bubbles = {
    seed,
    random: seededRandom(seed + 1),
    level: 1,
    grid: levelGrid(seed, 1, GRID_ROWS),
    drops: 0,
    ceilingIn: ceilingEvery(0),
    aim: 0,
    aimed: [],
    current: 0,
    next: 0,
    shot: null,
    incoming: 0,
    popped: 0,
    sent: 0,
    burstId: 0,
    burst: [],
  };
  b.current = pickColor(b);
  b.next = pickColor(b);
  return b;
}

const colorsOn = (b: Bubbles) => [...new Set(b.grid.flat().filter((c) => c >= 0))].sort();

/** A colour for the next bubble: one that's still on the board. */
function pickColor(b: Bubbles) {
  const pool = colorsOn(b);
  return pool.length ? pool[Math.floor(b.random() * pool.length)] : Math.floor(b.random() * COLOR_COUNT);
}

/** Bubbles waiting to be fired that no longer match anything on the board change to one that does. */
function freshen(b: Bubbles) {
  const pool = colorsOn(b);
  if (!pool.includes(b.current)) b.current = pickColor(b);
  if (!pool.includes(b.next)) b.next = pickColor(b);
}

export function aimAt(b: Bubbles, angle: number) {
  b.aim = Math.max(-MAX_AIM, Math.min(MAX_AIM, angle));
}

export function fireShot(b: Bubbles) {
  if (b.shot) return false;
  b.shot = { ...launch(b.aimed[0] ?? b.aim), color: b.current };
  b.current = b.next;
  b.next = pickColor(b);
  return true;
}

export function swap(b: Bubbles) {
  [b.current, b.next] = [b.next, b.current];
}

/** Is any bubble over the line? */
export function overLine(b: Bubbles) {
  return b.grid.some((row, r) => r + b.drops >= DEAD_ROW && row.some((c) => c >= 0));
}

/** Pops the match at (row, col), if it's big enough, and drops whatever's left hanging. Returns how many dropped. */
function settle(b: Bubbles, row: number, col: number): number {
  const color = b.grid[row][col];
  const match: [number, number][] = [[row, col]];
  const seen = new Set([`${row},${col}`]);
  for (let i = 0; i < match.length; i++) {
    for (const [r, c] of neighbours(...match[i])) {
      if (b.grid[r]?.[c] !== color || seen.has(`${r},${c}`)) continue;
      seen.add(`${r},${c}`);
      match.push([r, c]);
    }
  }
  if (match.length < MATCH) return 0;
  b.burst = [];
  b.burstId++;
  for (const [r, c] of match) {
    b.burst.push(r, c, b.grid[r][c], 0);
    b.grid[r][c] = -1;
  }
  b.popped += match.length;
  // Anything no longer hanging from the ceiling falls.
  const falling = loose(b.grid);
  for (const [r, c] of falling) {
    b.burst.push(r, c, b.grid[r][c], 1);
    b.grid[r][c] = -1;
  }
  return falling.length;
}

/** Garbage lands: each bubble on the bottom of a random column, in one of the level's colours. */
function landGarbage(b: Bubbles) {
  const n = Math.min(MAX_GARBAGE_AT_ONCE, b.incoming);
  b.incoming -= n;
  const pool = colorsOn(b).length >= 2 ? colorsOn(b) : [...Array(levelSize(b.level).colors).keys()];
  for (let k = 0; k < n; k++) {
    const col = Math.floor(b.random() * rowLength(0));
    for (let r = 0; r < GRID_ROWS; r++) {
      const c = Math.min(col, rowLength(r) - 1);
      if (filled(b.grid, r, c)) continue;
      if (r === 0 || neighbours(r, c).some(([nr, nc]) => nr === r - 1 && filled(b.grid, nr, nc))) b.grid[r][c] = pool[Math.floor(b.random() * pool.length)];
      break;
    }
  }
}

/**
 * Moves the board on by a tick, `ms` into the round. Returns how many bubbles dropped or were
 * earned by clearing the level (to send as garbage) and whether the board's lost.
 */
export function stepBubbles(b: Bubbles, ms: number): { garbage: number; lost: boolean } {
  let garbage = 0;
  b.aimed = [...b.aimed, b.aim].slice(-STEADY_TICKS);
  // When the pace picks up, the next one comes sooner too.
  b.ceilingIn = Math.min(b.ceilingIn - 1000 / TICK_HZ, ceilingEvery(ms));
  if (b.ceilingIn <= 0) {
    b.drops++;
    b.ceilingIn = ceilingEvery(ms);
  }
  const cell = b.shot && fly(b.grid, b.drops, b.shot);
  if (b.shot && cell) {
    b.grid[cell[0]][cell[1]] = b.shot.color;
    b.shot = null;
    garbage = settle(b, ...cell);
    if (b.grid.every((row) => row.every((c) => c < 0))) {
      garbage += CLEAR_GARBAGE;
      nextLevel(b, ms);
    } else landGarbage(b);
    freshen(b);
  }
  return { garbage, lost: overLine(b) };
}

/** The board's clear: the next level's pattern, with the ceiling back at the top. Garbage waits for the first shot at it. */
function nextLevel(b: Bubbles, ms: number) {
  b.level++;
  b.drops = 0;
  b.ceilingIn = ceilingEvery(ms);
  b.grid = levelGrid(b.seed, b.level, GRID_ROWS);
}

class BubbleBrawl extends BoardsGame<Bubbles, BubbleBoardState, BubblePlayerState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'survival', tickHz: TICK_HZ, hostEveryTicks: 1, lastOneStanding: true });
  }

  protected newBoard(seed: number) {
    return newBubbles(seed);
  }

  protected stepBoard(b: Bubbles, _dt: number, roundMs: number) {
    const { garbage, lost } = stepBubbles(b, roundMs);
    if (garbage && this.sendGarbage(b, garbage)) b.sent += garbage;
    return lost;
  }

  protected receiveGarbage(b: Bubbles, amount: number) {
    b.incoming += amount;
  }

  protected boardInput(b: Bubbles, raw: unknown) {
    const input = raw as BubbleInput;
    if (input.type === 'steer' && Number.isFinite(input.angle)) aimAt(b, input.angle);
    else if (input.type === 'fire' && this.phase === 'play') return fireShot(b);
    else if (input.type === 'swap') {
      swap(b);
      return true;
    }
    return false;
  }

  /** Bubbles popped (shown on the TV). */
  protected boardScore(b: Bubbles) {
    return b.popped;
  }

  protected hostState(b: Bubbles): BubbleBoardState {
    return {
      level: b.level,
      grid: packGrid(b.grid),
      rows: GRID_ROWS,
      drops: b.drops,
      ceilingIn: Math.round(b.ceilingIn),
      aim: Math.round(b.aim * 1000) / 1000,
      current: b.current,
      next: b.next,
      shot: b.shot ? [Math.round(b.shot.x), Math.round(b.shot.y), b.shot.color] : null,
      incoming: b.incoming,
      burstId: b.burstId,
      burst: b.burst,
    };
  }

  protected playerState(b: Bubbles): BubblePlayerState {
    return { level: b.level, current: b.current, next: b.next, popped: b.popped, sent: b.sent, incoming: b.incoming };
  }
}

export const bubbleBrawl: MiniGameDefinition = {
  info: BUBBLE_BRAWL,
  create: (ctx, _modeId, options) => new BubbleBrawl(ctx, options.puzzles),
};
