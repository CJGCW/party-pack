import type { Made, Op, Step } from '../../../shared/games/numbersGame';

/**
 * The closest the tiles can get to the target, with the fewest sums. Tries every way of putting
 * them together: one sum at most, then two, and so on, so it stops at the shortest exact answer
 * and only looks at everything when there isn't one.
 */
export function solve(tiles: number[], target: number): Made {
  let best: Made = { value: tiles[0], steps: [] };
  let bestOff = Infinity;
  const path: Step[] = [];
  const offer = (value: number) => {
    const off = Math.abs(value - target);
    if (off >= bestOff) return;
    bestOff = off;
    best = { value, steps: path.map((s) => ({ ...s })) };
  };
  tiles.forEach(offer);

  /** Sets of numbers already tried with this many sums to go. */
  let seen = new Set<string>();
  // `values` are the numbers left, `ids` which number each is (see Step).
  const search = (values: number[], ids: number[], left: number, nextId: number) => {
    const n = values.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const [hi, lo] = values[i] >= values[j] ? [i, j] : [j, i];
        const [x, y] = [values[hi], values[lo]];
        const sums: [Op, number][] = [['+', x + y]];
        // Leave out sums that only give back a number that was already there.
        if (x > y && x - y !== y) sums.push(['-', x - y]);
        if (y > 1) {
          sums.push(['*', x * y]);
          if (x % y === 0 && x / y !== y) sums.push(['/', x / y]);
        }
        for (const [op, made] of sums) {
          path.push({ a: ids[hi], op, b: ids[lo] });
          offer(made);
          if (bestOff > 0 && left > 1) {
            const rest: number[] = [];
            const restIds: number[] = [];
            for (let k = 0; k < n; k++) if (k !== i && k !== j) (rest.push(values[k]), restIds.push(ids[k]));
            rest.push(made);
            restIds.push(nextId);
            const key = left + ':' + [...rest].sort((p, q) => p - q).join();
            if (!seen.has(key)) {
              seen.add(key);
              search(rest, restIds, left - 1, nextId + 1);
            }
          }
          path.pop();
          if (bestOff === 0) return;
        }
      }
    }
  };
  for (let sums = 1; sums < tiles.length && bestOff > 0; sums++) {
    seen = new Set();
    search(tiles, tiles.map((_, i) => i), sums, tiles.length);
  }
  return best;
}
