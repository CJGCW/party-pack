import { wumble, type Piece, type Traits } from '../../../shared/critters';
import { SEATING_CHART, SEATING_LEVELS, type Seat, type SeatingState } from '../../../shared/games/critterGames';
import { critterGame, randomTraits, sameTraits, sharedTraits, shuffled, type Board } from './engine';

export interface SeatingPuzzle {
  seats: Seat[];
  edges: [number, number][];
  critters: Traits[];
  /** A seating that works: who's in each seat. */
  answer: number[];
}
interface SeatingBoard extends Board {
  seated: (number | null)[];
  clash: SeatingState['clash'];
}

/** Sixteen seats, and which are neighbours. */
export function layout(level: number): { seats: Seat[]; edges: [number, number][] } {
  const { plan } = SEATING_LEVELS[level - 1];
  const row = (n: number, y: number, x = 0) => Array.from({ length: n }, (_, i): Seat => ({ x: x + i, y }));
  if (plan === 'chain') {
    // Along the top, down the side, and back along the bottom.
    const seats = [...row(7, 0, 0).reverse(), { x: 0, y: 1 }, { x: 0, y: 2 }, ...row(7, 3, 0)];
    return { seats, edges: seats.slice(1).map((_, i) => [i, i + 1]) };
  }
  const seats = plan === 'rows' ? [...row(8, 0), ...row(8, 1)] : [0, 1, 2, 3].flatMap((y) => row(4, y, plan === 'packed' && y % 2 === 0 ? 0.5 : 0));
  const edges: [number, number][] = [];
  seats.forEach((a, i) =>
    seats.forEach((b, j) => {
      if (j <= i) return;
      const beside = a.y === b.y && Math.abs(a.x - b.x) === 1;
      const behind = Math.abs(a.y - b.y) === 1 && Math.abs(a.x - b.x) <= (plan === 'packed' ? 0.5 : 0);
      if (beside || behind) edges.push([i, j]);
    }),
  );
  return { seats, edges };
}

/** Everyone in their seats, each sharing something with the neighbours already placed. */
function seatEveryone(count: number, edges: [number, number][]): Traits[] {
  for (;;) {
    const seated: Traits[] = [];
    for (let seat = 0; seat < count; seat++) {
      const before = edges.filter(([, b]) => b === seat).map(([a]) => seated[a]);
      for (let attempt = 0; attempt < 800 && seated.length === seat; attempt++) {
        const t = randomTraits();
        if (seated.filter((s) => sameTraits(s, t)).length < 2 && before.every((n) => sharedTraits(n, t).length > 0)) seated.push(t);
      }
      if (seated.length === seat) break;
    }
    if (seated.length === count) return seated;
  }
}

export function makeSeating(level: number): SeatingPuzzle {
  const { seats, edges } = layout(level);
  const seated = seatEveryone(seats.length, edges);
  const order = shuffled(seated.map((_, i) => i));
  const answer: number[] = [];
  order.forEach((seat, i) => (answer[seat] = i));
  return { seats, edges, critters: order.map((seat) => seated[seat]), answer };
}

/** The seats beside `seat` whose Wumbles have nothing in common with `who`. */
export function clashes(z: SeatingPuzzle, seated: (number | null)[], who: number, seat: number) {
  return z.edges
    .filter((e) => e.includes(seat))
    .map(([a, b]) => (a === seat ? b : a))
    .filter((n) => seated[n] !== null && !sharedTraits(z.critters[who], z.critters[seated[n]!]).length);
}

export const seatingChart = critterGame<SeatingPuzzle, SeatingBoard>({
  info: SEATING_CHART,
  levels: SEATING_LEVELS,
  make: makeSeating,
  board: (z) => ({ got: 0, goal: z.critters.length, seated: z.critters.map(() => null), clash: null }),
  input(z, b, raw) {
    const input = raw as { type?: string; critter?: number; seat?: number };
    const { critter, seat } = input;
    if (!Number.isInteger(seat) || seat! < 0 || seat! >= b.seated.length) return false;
    b.clash = null;
    b.note = null;
    if (input.type === 'stand') {
      if (b.seated[seat!] === null) return false;
      b.seated[seat!] = null;
      b.got--;
      return true;
    }
    if (input.type !== 'sit' || !Number.isInteger(critter) || critter! < 0 || critter! >= z.critters.length || b.seated[seat!] !== null) return false;
    // Someone already sitting can be moved straight to another seat.
    const from = b.seated.indexOf(critter!);
    const without = b.seated.map((w) => (w === critter ? null : w));
    const bad = clashes(z, without, critter!, seat!);
    if (bad.length) {
      b.clash = { critter: critter!, seat: seat!, with: bad };
      b.note = { text: 'Nothing in common with the ones in red.', kind: 'bad' };
      return true;
    }
    b.seated = without;
    b.seated[seat!] = critter!;
    if (from < 0) b.got++;
    b.note = { text: 'Comfy!', kind: 'good' };
    return true;
  },
  phone(z, b, reveal): SeatingState {
    return { seats: z.seats, edges: z.edges, critters: z.critters, seated: b.seated, clash: b.clash, answer: reveal ? z.answer : null };
  },
  stage(z, reveal) {
    if (!reveal) return [{ pieces: z.critters.map((t) => wumble(t)), cols: 8 }];
    // Row by row, with a space where a shorter row starts later.
    const cols = Math.max(...z.seats.map((s) => Math.floor(s.x))) + 1;
    const rows = Math.max(...z.seats.map((s) => s.y)) + 1;
    const pieces: Piece[] = Array.from({ length: rows * cols }, () => ({ k: 'e', e: '' }));
    z.seats.forEach((s, i) => (pieces[s.y * cols + Math.floor(s.x)] = wumble(z.critters[z.answer[i]])));
    return [{ label: 'A seating that works', pieces, cols }];
  },
});
