import { COLOR_COUNT, filled, neighbours, rowLength, type Grid } from '../../shared/games/bubbleBrawl';
import { seededRandom } from './random';

/**
 * Bubble Brawl's levels. Each pattern says what's at row `r` and `x`, how far across in half
 * bubbles (0 to 14; odd rows only have odd ones): a number that picks the colour, or null for a
 * gap. Colours come in twos, so there's nearly always something one shot will pop, and they hang
 * in strands, so popping high up drops the rest.
 */
type Pattern = (r: number, x: number, rows: number) => number | null;

const PATTERNS: Pattern[] = [
  // Slanting ropes, two bubbles then a gap.
  (r, x) => {
    const rope = (x - r + 60) / 2;
    return rope % 3 === 2 ? null : Math.floor(rope / 3) * 2 + Math.floor(r / 2);
  },
  // The same the other way, single ropes with thick knots.
  (r, x) => {
    const rope = (x + r) / 2;
    return rope % 2 === 1 && r % 3 !== 0 ? null : Math.floor(rope / 2) + Math.floor(r / 2) * 2;
  },
  // Chevrons, pointing down.
  (r, x) => Math.floor((r + Math.floor(Math.abs(x - 7) / 2)) / 2) + (x < 7 ? 0 : 2),
  // An arch: long at the sides, short in the middle.
  (r, x, rows) => (r > (Math.abs(x - 7) / 7) * (rows - 2) + 1 ? null : Math.floor(x / 4) + Math.floor(r / 2)),
  // A point in the middle.
  (r, x, rows) => (Math.abs(x - 7) > 8 - (r * 7) / rows ? null : Math.floor((x + 1) / 4) + r),
  // Three thick columns.
  (r, x) => (x % 5 === 4 && r > 0 ? null : Math.floor(x / 5) + Math.floor(r / 2) * 2),
  // Blocks of four.
  (r, x) => Math.floor(x / 4) + Math.floor(r / 2) * 3,
  // Rings round a middle, each in quarters.
  (r, x, rows) => Math.floor(Math.max(Math.abs(x - 7) / 2, Math.abs(r - (rows - 1) / 2) * 1.2) / 1.2) + (x < 7 ? 0 : 1) + (r < rows / 2 ? 0 : 2),
];

/** How many rows, and how many colours, a level has. */
export const levelSize = (level: number) => ({ rows: Math.min(7, 4 + Math.floor(level / 2)), colors: Math.min(COLOR_COUNT, 3 + Math.floor(level / 2)) });

/** The board for a level (from 1), the same for everyone in the round. `gridRows` is how many rows the grid has room for. */
export function levelGrid(seed: number, level: number, gridRows: number): Grid {
  const shuffle = (list: number[], random: () => number) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  // The ropes first, then every other pattern comes up once before any comes back.
  const others = PATTERNS.length - 1;
  const lap = Math.floor((level - 2) / others);
  const pattern = level === 1 ? PATTERNS[0] : PATTERNS[1 + shuffle([...Array(others).keys()], seededRandom(seed + lap * 7919))[(level - 2) % others]];
  const random = seededRandom(seed + level * 104_729);
  const { rows, colors } = levelSize(level);
  const palette = shuffle([...Array(COLOR_COUNT).keys()], random).slice(0, colors);
  const flip = random() < 0.5;
  const grid: Grid = Array.from({ length: gridRows }, (_, r) =>
    Array.from({ length: rowLength(r) }, (_, c) => {
      if (r >= rows) return -1;
      const x = c * 2 + (r % 2);
      const k = pattern(r, flip ? 14 - x : x, rows);
      return k === null ? -1 : palette[k % colors];
    }),
  );
  for (const [r, c] of loose(grid)) grid[r][c] = -1;
  return grid;
}

/** The bubbles with nothing holding them up. */
export function loose(grid: Grid): [number, number][] {
  const held = new Set<string>();
  const todo: [number, number][] = [];
  const hold = (r: number, c: number) => {
    if (!filled(grid, r, c) || held.has(`${r},${c}`)) return;
    held.add(`${r},${c}`);
    todo.push([r, c]);
  };
  grid[0].forEach((_, c) => hold(0, c));
  for (let i = 0; i < todo.length; i++) for (const [r, c] of neighbours(...todo[i])) hold(r, c);
  return grid.flatMap((row, r) => row.flatMap((_, c): [number, number][] => (filled(grid, r, c) && !held.has(`${r},${c}`) ? [[r, c]] : [])));
}
