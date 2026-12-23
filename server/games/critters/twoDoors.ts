import { wumble, type Traits } from '../../../shared/critters';
import { TWO_DOORS, TWO_DOORS_LEVELS, type DoorsState, type Feature } from '../../../shared/games/critterGames';
import { chip, critterGame, pickOne, randInt, randomParty, type Board } from './engine';

export interface DoorsPuzzle {
  critters: Traits[];
  /** This door takes anyone with any of these, and the other takes anyone with none of them. */
  picky: number;
  features: Feature[];
  answer: number[];
}
interface DoorsBoard extends Board {
  door: (number | null)[];
  refused: number[][];
}

export const has = (t: Traits, features: Feature[]) => features.some((f) => t[f.trait] === f.value);

/** Every rule there could be: one option; two of the same trait; one each of two traits; one each of three. */
export function everyRule(level: number): Feature[][] {
  const all = [0, 1, 2, 3].flatMap((trait) => [0, 1, 2, 3, 4].map((value): Feature => ({ trait, value })));
  const grow = (rule: Feature[], size: number): Feature[][] =>
    rule.length === size
      ? [rule]
      : all.flatMap((f) => {
          const last = rule.at(-1);
          if (!last) return grow([f], size);
          const fits = level === 2 ? f.trait === last.trait && f.value > last.value : f.trait > last.trait;
          return fits ? grow([...rule, f], size) : [];
        });
  return grow([], [1, 2, 2, 3][level - 1]);
}

export function makeDoors(level: number): DoorsPuzzle {
  const critters = randomParty();
  // The party comes first, and then whichever rule splits it closest to half and half.
  const rules = everyRule(level).map((features) => ({ features, off: Math.abs(critters.filter((t) => has(t, features)).length - critters.length / 2) }));
  const best = Math.min(...rules.map((r) => r.off));
  const { features } = pickOne(rules.filter((r) => r.off === best));
  const picky = randInt(2);
  return { critters, picky, features, answer: critters.map((t) => (has(t, features) ? picky : 1 - picky)) };
}

export const twoDoors = critterGame<DoorsPuzzle, DoorsBoard>({
  info: TWO_DOORS,
  levels: TWO_DOORS_LEVELS,
  make: makeDoors,
  board: (z) => ({ got: 0, goal: z.critters.length, door: z.critters.map(() => null), refused: z.critters.map(() => []) }),
  input(z, b, raw) {
    const input = raw as { type?: string; critter?: number; door?: number };
    const { critter, door } = input;
    if (input.type !== 'send' || !Number.isInteger(critter) || !Number.isInteger(door)) return false;
    if (critter! < 0 || critter! >= z.critters.length || door! < 0 || door! > 1 || b.door[critter!] !== null) return false;
    if (b.refused[critter!].includes(door!)) return false;
    if (z.answer[critter!] === door) {
      b.door[critter!] = door!;
      b.got++;
      b.note = { text: 'In they go!', kind: 'good' };
    } else {
      b.refused[critter!].push(door!);
      b.triesLeft--;
      b.note = { text: `Door ${'AB'[door!]} won't have them. So door ${'AB'[1 - door!]} will.`, kind: 'bad' };
    }
    return true;
  },
  phone(z, b, reveal): DoorsState {
    return {
      critters: z.critters.map((t, i) => ({ t, door: b.door[i], refused: b.refused[i] })),
      answer: reveal ? z.answer : null,
      rule: reveal ? { door: z.picky, features: z.features } : null,
    };
  },
  stage(z, reveal) {
    if (!reveal) return [{ pieces: z.critters.map((t) => wumble(t)), cols: 8 }];
    return [
      { label: `Door ${'AB'[z.picky]} wanted`, pieces: z.features.map((f) => wumble(chip(f.trait, f.value))), cols: 1 },
      ...[0, 1].map((door) => ({ label: `Door ${'AB'[door]}`, pieces: z.critters.filter((_, i) => z.answer[i] === door).map((t) => wumble(t)), cols: 4 })),
    ];
  },
});
