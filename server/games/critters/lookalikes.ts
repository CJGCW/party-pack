import { wumble, type Piece, type Traits } from '../../../shared/critters';
import { LOOKALIKES, LOOKALIKE_LEVELS, PARTY, type LookalikeState } from '../../../shared/games/critterGames';
import { critterGame, randInt, randomParty, shuffled, type Board } from './engine';

const WANTED = 3;
/** Wrong ones who can wait on the branch. */
export const BRANCH = 6;

/** What each Wumble trait goes with when nothing's mixed: shape with colour, hat with top, eyes with chest mark, feet with base. */
export const ALIKE = [0, 2, 1, 3];
/** Easy's pairs, the same every time and picked to look alike: an antenna and a siren both light up, horns and rabbit ears both stick up in pairs. */
const EASY = [
  [0, 1, 2, 3, 4],
  [0, 3, 2, 4, 1],
  [0, 1, 2, 4, 3],
  [3, 0, 1, 2, 4],
];

/** By Wumble trait: the robot trait it goes with, and by option, the robot's option. */
export type Pairing = { trait: number; values: number[] }[];
export interface LookalikePuzzle {
  critters: Traits[];
  bots: Traits[];
  /** By critter: their bot. */
  answer: number[];
  wanted: number[];
  goesWith: Pairing;
}
interface LookalikeBoard extends Board {
  pairs: [number, number][];
  found: number;
  branch: number[];
  gone: number[];
}

/** Options pair up in order, starting somewhere new for each trait. When it's mixed, shape never goes with colour, and the rest fall anywhere. */
function pairUp(mixed: boolean): Pairing {
  let traits = ALIKE;
  if (mixed) do traits = shuffled(ALIKE); while (traits[0] === ALIKE[0]);
  return traits.map((trait) => {
    const shift = randInt(5);
    return { trait, values: [0, 1, 2, 3, 4].map((v) => (v + shift) % 5) };
  });
}
/** Hard's pairing, which stays the same until the server restarts, so what you learn carries over. */
let kept: Pairing | null = null;

export function makeLookalikes(level: number): LookalikePuzzle {
  const spec = LOOKALIKE_LEVELS[level - 1];
  let goesWith: Pairing;
  if (spec.kept && !spec.mixed) goesWith = EASY.map((values, i) => ({ trait: ALIKE[i], values }));
  else if (spec.kept) goesWith = kept ??= pairUp(true);
  else goesWith = pairUp(spec.mixed);
  const critters = randomParty();
  const cousins = critters.map((t) => {
    const b = [0, 0, 0, 0];
    t.forEach((v, i) => (b[goesWith[i].trait] = goesWith[i].values[v]));
    return b;
  });
  const order = shuffled(critters.map((_, i) => i));
  return { critters, bots: order.map((i) => cousins[i]), answer: critters.map((_, i) => order.indexOf(i)), wanted: shuffled(critters.map((_, i) => i)).slice(0, WANTED), goesWith };
}

export const lookalikes = critterGame<LookalikePuzzle, LookalikeBoard>({
  info: LOOKALIKES,
  levels: LOOKALIKE_LEVELS,
  playsOn: true,
  make: makeLookalikes,
  board: () => ({ got: 0, goal: PARTY, lost: 0, pairs: [], found: 0, branch: [], gone: [] }),
  input(z, b, raw) {
    const input = raw as { type?: string; critter?: number };
    const { critter } = input;
    if (input.type !== 'send' || !Number.isInteger(critter) || critter! < 0 || critter! >= z.critters.length) return false;
    if (b.pairs.some(([w]) => w === critter)) return false;
    const bot = z.answer[critter!];
    b.pairs.unshift([critter!, bot]);
    if (z.wanted.includes(bot)) {
      b.found++;
      b.note = { text: 'Found one!', kind: 'good' };
      if (b.found === WANTED) {
        // That's all three, so everyone still about gets through.
        b.got = PARTY - b.lost!;
        b.over = true;
      }
      return true;
    }
    b.branch.push(critter!);
    b.note = { text: 'Not one of the three. But now you know who their cousin is.', kind: 'bad' };
    if (b.triesLeft > 0) b.triesLeft--;
    if (b.branch.length > BRANCH) {
      b.gone.push(b.branch.shift()!);
      b.lost!++;
      b.note = { text: "The branch is full, so somebody's been bumped off.", kind: 'bad' };
    }
    return true;
  },
  phone(z, b, reveal): LookalikeState {
    return { critters: z.critters, bots: z.bots, wanted: z.wanted, pairs: b.pairs, branch: b.branch, lost: b.gone, answer: reveal ? z.answer : null };
  },
  stage(z, reveal) {
    const bot = (i: number): Piece => ({ k: 'b', t: z.bots[i] });
    if (!reveal) return [{ label: 'Find their cousins', pieces: z.wanted.map(bot), cols: 3 }, { pieces: z.critters.map((t) => wumble(t)), cols: 6 }, { pieces: z.bots.map((_, i) => i).filter((i) => !z.wanted.includes(i)).map(bot), cols: 5 }];
    return [{ label: 'The cousins', pieces: z.wanted.flatMap((b) => [wumble(z.critters[z.answer.indexOf(b)]), bot(b)]), cols: 6 }];
  },
});
