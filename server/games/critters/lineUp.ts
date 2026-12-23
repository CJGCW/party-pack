import { wumble, type Piece, type Traits } from '../../../shared/critters';
import { LINE_UP, LINE_UP_LEVELS, type Ladder, type LineUpState } from '../../../shared/games/critterGames';
import { chip, critterGame, pickOne, randomParty, shuffled, type Board } from './engine';

export interface LineUpPuzzle {
  critters: Traits[];
  /** The traits that decide the order, and by trait, its options first to last. */
  keys: number[];
  orders: number[][];
  /** A right order: who's on each stone. */
  answer: number[];
  /** By critter: where they come in the order. Those with the same rank can go either way round. */
  rank: number[];
  ladders: Ladder[];
}
interface LineUpBoard extends Board {
  line: (number | null)[];
  last: LineUpState['last'];
}

export function makeLineUp(level: number): LineUpPuzzle {
  const spec = LINE_UP_LEVELS[level - 1];
  const critters = randomParty();
  const keys = shuffled([0, 1, 2, 3]).slice(0, spec.keys);
  const orders = keys.map(() => shuffled([0, 1, 2, 3, 4]));
  const rank = critters.map((t) => keys.reduce((r, trait, k) => r * 5 + orders[k].indexOf(t[trait]), 0));
  const answer = critters.map((_, i) => i).sort((x, y) => rank[x] - rank[y]);
  const ladders = spec.shown
    ? keys.map((trait, k): Ladder => {
        const seen = shuffled([0, 1, 2, 3, 4]).slice(0, spec.shown);
        return { trait, values: orders[k].map((v, i) => (seen.includes(i) ? v : null)) };
      })
    : [];
  return { critters, keys, orders, answer, rank, ladders };
}

/** Whether this one could stand on this stone in the right order. */
export const belongs = (z: LineUpPuzzle, critter: number, place: number) => z.rank[critter] === z.rank[z.answer[place]];

/** A clue's option, or a question mark where it's worn away. */
export function clue(trait: number, value: number | null): Piece {
  return value === null ? { k: 'e', e: '❓' } : wumble(chip(trait, value));
}

export const lineUp = critterGame<LineUpPuzzle, LineUpBoard>({
  info: LINE_UP,
  levels: LINE_UP_LEVELS,
  make: makeLineUp,
  board: (z) => ({ got: 0, goal: z.critters.length, line: z.critters.map(() => null), last: null }),
  input(z, b, raw) {
    const input = raw as { type?: string; critter?: number; place?: number };
    const { critter, place } = input;
    if (input.type !== 'place' || !Number.isInteger(critter) || critter! < 0 || critter! >= z.critters.length || b.line.includes(critter!)) return false;
    if (!Number.isInteger(place) || place! < 0 || place! >= b.line.length || b.line[place!] !== null) return false;
    let to = place!;
    if (belongs(z, critter!, to)) b.note = { text: "That's right!", kind: 'good' };
    else {
      // They hop to a free stone where they do belong.
      to = pickOne(b.line.flatMap((who, i) => (who === null && belongs(z, critter!, i) ? [i] : [])));
      b.triesLeft--;
      b.note = b.triesLeft ? { text: `Not there! They belong at number ${to + 1}.`, kind: 'bad' } : { text: 'One slip too many. The gate shuts!', kind: 'bad' };
    }
    b.line[to] = critter!;
    b.got++;
    b.last = { critter: critter!, from: place!, to };
    return true;
  },
  phone(z, b, reveal): LineUpState {
    return { critters: z.critters, line: b.line, ladders: reveal ? z.keys.map((trait, k) => ({ trait, values: z.orders[k] })) : z.ladders, last: b.last, answer: reveal ? z.answer : null, keys: reveal ? z.keys : null };
  },
  stage(z, reveal) {
    if (reveal) return [{ label: 'The right order', pieces: z.answer.map((i) => wumble(z.critters[i])), cols: 8 }];
    return [{ pieces: z.critters.map((t) => wumble(t)), cols: 8 }, ...z.ladders.map((l) => ({ pieces: l.values.map((v) => clue(l.trait, v)), cols: l.values.length }))];
  },
});
