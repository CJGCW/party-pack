import { wumble, type Traits } from '../../../shared/critters';
import { LENS_LAB, LENS_LEVELS, LENS_SLOTS, PARTY, type Lens, type LensState } from '../../../shared/games/critterGames';
import { critterGame, pickOne, randInt, randomParty, randomTraits, sameTraits, shuffled, type Board } from './engine';

/** Pictures to choose from, when you choose. */
export const PICTURES = 8;

/** One go. Which Wumbles are left depends on how you've done, so what needs them is worked out as you get there. */
export interface LensRound {
  /** Easy and Medium: who the sure match is for (counting round those left), where it hangs, and the rest. */
  who: number;
  at: number;
  crowd: Traits[];
  /** Medium: the lenses in place. */
  fixed: [Lens[], Lens[]];
  /** Hard up: who's up, their pictures, and the lenses to choose from. */
  up: number[];
  pictures: Traits[];
  tray: Lens[];
  answer: { left: number[]; right: number[] };
}
export interface LensPuzzle {
  kind: LensState['kind'];
  party: Traits[];
  rounds: LensRound[];
}
interface LensBoard extends Board {
  round: number;
  fate: ('waiting' | 'through' | 'lost')[];
  last: LensState['last'];
}

/** What a Wumble looks like through these lenses, nearest first. */
export function throughLenses(lenses: Lens[], t: Traits): Traits {
  const out = [...t];
  for (const lens of lenses) for (const { trait, value } of lens) out[trait] = value === 'next' ? (out[trait] + 1) % 5 : value;
  return out;
}

const plain = (): Lens => shuffled([0, 1, 2, 3]).slice(0, 1 + randInt(2)).map((trait) => ({ trait, value: randInt(5) }));
const lensKey = (lens: Lens) => [...lens].sort((a, b) => a.trait - b.trait).map((c) => `${c.trait}${c.value}`).join();

/** A picture that comes out through these lenses looking like `goal`, or null if none could. */
function pictureFor(lenses: Lens[], goal: Traits): Traits | null {
  const t = [...goal];
  for (const lens of [...lenses].reverse())
    for (const { trait, value } of lens) {
      if (value === 'next') t[trait] = (t[trait] + 4) % 5;
      else if (t[trait] !== value) return null;
      else t[trait] = randInt(5);
    }
  return t;
}

/** Two lenses each side that do the job, and two that are only there to fool you. */
function lensRound(party: Traits[], up: number[]): LensRound {
  for (;;) {
    const lens = (): Lens => {
      const l = plain();
      if (Math.random() < 0.3) l[0].value = 'next';
      return l;
    };
    const left = [lens(), lens()];
    const goals = up.map((i) => throughLenses(left, party[i]));
    // The other side has to come out looking the same, so a lens there can only give what they'll all have.
    const right = [0, 1].map((): Lens =>
      shuffled([0, 1, 2, 3])
        .slice(0, 1 + randInt(2))
        .map((trait, i) => ({ trait, value: goals.some((g) => g[trait] !== goals[0][trait]) || (i === 0 && Math.random() < 0.3) ? 'next' : goals[0][trait] })),
    );
    const pictures = goals.map((g) => pictureFor(right, g));
    if (pictures.some((p) => !p)) continue;
    // Every one of the four has to matter, and the pictures can't match before you start.
    if (pictures.every((p, i) => sameTraits(p!, party[up[i]]))) continue;
    const tray = [...left, ...right];
    if (new Set(tray.map(lensKey)).size < 4) continue;
    while (tray.length < 6) {
      const near = pickOne(tray.slice(0, 4)).map((c) => ({ trait: c.trait, value: c.value === 'next' ? randInt(5) : (c.value + 1 + randInt(4)) % 5 }));
      if (!tray.some((l) => lensKey(l) === lensKey(near))) tray.push(near);
    }
    const order = shuffled([0, 1, 2, 3, 4, 5]);
    const spot = (i: number) => order.indexOf(i);
    return { who: 0, at: 0, crowd: [], fixed: [[], []], up, pictures: pictures as Traits[], tray: order.map((i) => tray[i]), answer: { left: [spot(0), spot(1)], right: [spot(2), spot(3)] } };
  }
}

export function makeLens(level: number): LensPuzzle {
  const { kind, pairs } = LENS_LEVELS[level - 1];
  const party = randomParty();
  const rounds = Array.from({ length: PARTY / pairs }, (_, r): LensRound => {
    if (kind === 'lens') return lensRound(party, Array.from({ length: pairs }, (_, i) => r * pairs + i));
    const fixed: [Lens[], Lens[]] = kind === 'fixed' ? [[plain(), plain()], [plain(), plain()]] : [[], []];
    return { who: randInt(1000), at: randInt(PICTURES), crowd: Array.from({ length: PICTURES }, randomTraits), fixed, up: [], pictures: [], tray: [], answer: { left: [], right: [] } };
  });
  return { kind, party, rounds };
}

/** The pictures on show for a go, with one that's sure to match somebody left. */
export function showing(z: LensPuzzle, r: LensRound, fate: LensBoard['fate']) {
  if (z.kind === 'lens') return { pictures: r.pictures, fixed: null as LensState['fixed'], who: -1 };
  const left = z.party.map((_, i) => i).filter((i) => fate[i] === 'waiting');
  const who = left[r.who % left.length] ?? 0;
  let fixed = r.fixed;
  const goal = throughLenses(fixed[0], z.party[who]);
  // The lenses on the picture's side give whatever this one ends up with.
  fixed = [fixed[0], fixed[1].map((lens) => lens.map((c) => ({ ...c, value: goal[c.trait] })))];
  const covered = fixed[1].flat().map((c) => c.trait);
  const match = goal.map((v, trait) => (covered.includes(trait) ? r.crowd[r.at][trait] : v));
  return { pictures: r.crowd.map((t, i) => (i === r.at ? match : t)), fixed: z.kind === 'fixed' ? fixed : null, who };
}

export const lensLab = critterGame<LensPuzzle, LensBoard>({
  info: LENS_LAB,
  levels: LENS_LEVELS,
  make: makeLens,
  board: (z) => ({ got: 0, goal: PARTY, lost: 0, round: 0, fate: z.party.map(() => 'waiting' as const), last: null }),
  input(z, b, raw) {
    const input = raw as { type?: string; critter?: number; picture?: number; left?: number[]; right?: number[] };
    const r = z.rounds[b.round];
    if (!r || input.type !== 'look') return false;
    const { pictures, fixed } = showing(z, r, b.fate);
    let up = r.up;
    let lenses: [Lens[], Lens[]] = fixed ?? [[], []];
    let seen = pictures;
    if (z.kind === 'lens') {
      const sides = [input.left, input.right];
      if (!sides.every((s) => Array.isArray(s) && s.length <= LENS_SLOTS && s.every((n) => Number.isInteger(n) && n >= 0 && n < r.tray.length))) return false;
      const used = [...input.left!, ...input.right!];
      if (new Set(used).size !== used.length) return false;
      lenses = [input.left!.map((i) => r.tray[i]), input.right!.map((i) => r.tray[i])];
    } else {
      const { critter, picture } = input;
      if (!Number.isInteger(critter) || b.fate[critter!] !== 'waiting' || !Number.isInteger(picture) || picture! < 0 || picture! >= pictures.length) return false;
      up = [critter!];
      seen = [pictures[picture!]];
    }
    const left = up.map((i) => throughLenses(lenses[0], z.party[i]));
    const right = seen.map((t) => throughLenses(lenses[1], t));
    const hits = left.map((t, i) => sameTraits(t, right[i]));
    up.forEach((i, n) => (b.fate[i] = hits[n] ? 'through' : 'lost'));
    const through = hits.filter(Boolean).length;
    b.got += through;
    b.lost! += hits.length - through;
    b.round++;
    b.last = { left, right, hits };
    b.over = b.round >= z.rounds.length;
    b.note = through === hits.length ? { text: 'A perfect match!', kind: 'good' } : { text: through ? 'One matched, and one is lost.' : 'Not the same, so they are lost. Next!', kind: 'bad' };
    return true;
  },
  phone(z, b, reveal): LensState {
    const r = z.rounds[Math.min(b.round, z.rounds.length - 1)];
    const { pictures, fixed, who } = showing(z, r, b.fate);
    return {
      kind: z.kind,
      round: b.round,
      party: z.party.map((t, i) => ({ t, fate: b.fate[i] })),
      up: r.up,
      pictures,
      fixed,
      tray: r.tray,
      last: b.last,
      answer: !reveal || b.over ? null : z.kind === 'lens' ? r.answer : { left: [who], right: [r.at] },
    };
  },
  stage(z) {
    return [{ pieces: z.party.map((t) => wumble(t)), cols: 8 }];
  },
});
