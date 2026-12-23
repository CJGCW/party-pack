import { wumble, type Traits } from '../../../shared/critters';
import { PARTY, PICKY_EATER, PICKY_LEVELS, SAVOURY, SWEET, type PickyState } from '../../../shared/games/critterGames';
import { critterGame, pickOne, randInt, randomParty, randomTraits, shuffled, type Board } from './engine';

export interface PickyPuzzle {
  toppings: string[];
  customers: Traits[];
  party: Traits[];
  /** By customer: the toppings they want. Nobody wants what someone else does. */
  wants: number[][];
  /** Plates already in the bin when you get here: nobody likes everything on one. */
  pit: number[][];
}
interface PickyBoard extends Board {
  happy: boolean[];
  plates: PickyState['plates'];
}

/** Who likes everything on a plate, and whether it's all they wanted. */
export function verdict(wants: number[][], picks: number[]) {
  const who = wants.findIndex((w) => picks.every((p) => w.includes(p)));
  return { who: who < 0 ? null : who, full: who >= 0 && picks.length === wants[who].length };
}

const key = (picks: number[]) => [...picks].sort((a, b) => a - b).join();

export function makePicky(level: number): PickyPuzzle {
  const spec = PICKY_LEVELS[level - 1];
  const toppings = [...SAVOURY.slice(0, spec.savoury), ...SWEET.slice(0, spec.sweet)];
  const all = toppings.map((_, i) => i);
  const customers = Array.from({ length: spec.customers }, randomTraits);
  // Each topping has its chance of being wanted, round and round until enough are.
  const wanted = new Set<number>();
  while (wanted.size < spec.least) for (const i of all) if (Math.random() < spec.chance) wanted.add(i);
  // Each one is some customer's favourite, picked at random, and nobody goes without.
  let wants: number[][];
  do {
    wants = customers.map(() => []);
    for (const i of [...wanted].sort((a, b) => a - b)) wants[randInt(customers.length)].push(i);
  } while (wants.some((w) => !w.length) || (spec.pit && Math.max(...wants.map((w) => w.length)) < 2));
  const pit: number[][] = [];
  if (spec.pit) {
    // Four plates of two, each mixing two customers' favourites, so nobody could like one.
    const [most, ...rest] = [...wants].sort((a, b) => b.length - a.length);
    const [a, b] = shuffled(most);
    const [c, d] = rest.map((w) => pickOne(w));
    pit.push([a, c], [c, b], [b, d], [a, d]);
  }
  return { toppings, customers, party: randomParty(), wants, pit };
}

export const pickyEater = critterGame<PickyPuzzle, PickyBoard>({
  info: PICKY_EATER,
  levels: PICKY_LEVELS,
  playsOn: true,
  make: makePicky,
  board: (z) => ({ got: 0, goal: PARTY, lost: 0, happy: z.customers.map(() => false), plates: z.pit.map((picks) => ({ picks, who: null, full: false })) }),
  input(z, b, raw) {
    const input = raw as { type?: string; picks?: number[] };
    if (input.type !== 'serve' || !Array.isArray(input.picks)) return false;
    const picks = [...new Set(input.picks)].filter((p) => Number.isInteger(p) && p >= 0 && p < z.toppings.length).sort((x, y) => x - y);
    // The same plate again would only waste a go.
    if (!picks.length || b.plates.some((p) => key(p.picks) === key(picks))) return false;
    const { who, full } = verdict(z.wants, picks);
    b.plates.unshift({ picks, who, full });
    if (full) {
      b.happy[who!] = true;
      const left = b.happy.filter((h) => !h).length;
      b.note = { text: left ? "Just right! They're out of the way." : 'Everyone is fed. Through you go!', kind: 'good' };
      if (!left) {
        b.got = PARTY - b.lost!;
        b.over = true;
      }
      return true;
    }
    if (who !== null) b.note = { text: '"I like it all, but I want more!"', kind: 'good' };
    else b.note = { text: 'Nobody likes everything on that. In the bin!', kind: 'bad' };
    // A few bad plates are forgiven. After that, whoever's carrying it gets the blame.
    if (b.triesLeft > 0) b.triesLeft--;
    else {
      b.lost!++;
      b.note = { text: `${b.note.text} And that cost you a Wumble.`, kind: 'bad' };
      if (b.lost! >= PARTY) b.over = true;
    }
    return true;
  },
  phone(z, b, reveal): PickyState {
    return { toppings: z.toppings, customers: z.customers.map((t, i) => ({ t, happy: b.happy[i] })), plates: b.plates, party: z.party.slice(b.lost), wants: reveal ? z.wants : null };
  },
  stage(z, reveal) {
    return z.customers.map((t, i) => ({
      pieces: [wumble(t), ...(reveal ? z.wants[i].map((w) => ({ k: 'e' as const, e: z.toppings[w] })) : [])],
      cols: reveal ? Math.min(4, 1 + z.wants[i].length) : 1,
    }));
  },
});
