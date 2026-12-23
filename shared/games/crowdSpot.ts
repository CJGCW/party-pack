import type { BoardsHostView, BoardsPlayerView } from '../boards';
import { TRAIT_OPTIONS, type Traits } from '../critters';
import type { GameInfo } from '../protocol';

export const CROWD_SPOT: GameInfo = {
  id: 'crowd-spot',
  name: 'Crowd Spot',
  description: 'One of the Wumbles’ robot cousins is wanted, and it’s hiding in a crowd of lookalikes. Match the poster and tap it, quick! You start with 10 seconds. Each find wins you 5 more, and a wrong tap costs you 10. The crowds get bigger, deeper and livelier. Most finds wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Find as many as you can before your clock runs out.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored by finds: everyone gets the same
// crowds in the same order, each at their own pace, against their own clock. A crowd comes from
// the round's seed and how many you've found, so the phone draws it and works out who was tapped,
// and the server knows who the answer is and keeps the clock.
//
// Only four robot cousins take part in each crowd: the one on the poster, and three others who make
// up everybody else. Each of the three has something in common with it, so no one thing gives it away.

/** The round's over by now, however well anyone's doing. */
export const ROUND_MS = 90_000;
export const START_MS = 10_000;
export const FOUND_MS = 5_000;
export const WRONG_MS = 10_000;
/** A clock never holds more than this. */
export const MOST_MS = 50_000;
/** After a find the clock stops, for a cheer and the next poster. */
export const PAUSE_MS = 1_700;
/** How much of the pause is the cheer. */
export const CHEER_MS = 700;

/** The crowd's field, on the phone. A robot is about 100 tall. */
export const FIELD_W = 600;
export const FIELD_H = 870;

/** How a crowd moves: not at all; in rows or columns, every other one the opposite way; falling, each at its own speed; each kind its own way; swaying; or bouncing off the walls. */
export type Moves = 'still' | 'lines' | 'fall' | 'kinds' | 'sway' | 'bounce';

/**
 * The crowds, easiest first. `grid` is columns and rows, side by side; otherwise they're piled up,
 * overlapping. `front` puts the wanted one on top of the pile, where it's usually at the bottom, and
 * `behind` has someone standing right in front of it.
 */
export const CROWDS: { many: number; grid?: [number, number]; front?: boolean; behind?: boolean; moves: Moves }[] = [
  { many: 4, grid: [2, 2], moves: 'still' },
  { many: 16, grid: [4, 4], moves: 'still' },
  { many: 48, grid: [6, 8], moves: 'still' },
  { many: 80, front: true, moves: 'still' },
  { many: 100, front: true, moves: 'still' },
  { many: 48, grid: [6, 8], moves: 'lines' },
  { many: 80, moves: 'still' },
  { many: 100, moves: 'still' },
  { many: 100, moves: 'still' },
  { many: 8, grid: [4, 2], moves: 'fall' },
  { many: 80, moves: 'kinds' },
  { many: 80, moves: 'sway' },
  { many: 100, moves: 'still' },
  { many: 80, moves: 'bounce' },
  { many: 100, behind: true, moves: 'still' },
  { many: 90, moves: 'kinds' },
  { many: 100, behind: true, moves: 'still' },
  { many: 110, behind: true, moves: 'still' },
  { many: 90, moves: 'sway' },
  { many: 110, behind: true, moves: 'still' },
];
/** Past the end of the list, any of the ones from here on, never the same twice running. */
const LATER = 10;

export interface Crowd {
  /** The four in it: colour, chest mark, top, base. The first is the one that's wanted. */
  cast: Traits[];
  /** Everyone, from the back of the pile to the front: which of the four they are, and where they start. */
  people: { who: number; x: number; y: number }[];
  /** Which of `people` is wanted. */
  answer: number;
  moves: Moves;
  /** For `lines`: whether they go across, not up and down. For `kinds`: which way each goes (radians). */
  across: boolean;
  ways: number[];
}

const rand = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
};

/** Which of CROWDS find number `n` uses. */
export function crowdKind(seed: number, n: number): number {
  if (n < CROWDS.length) return n;
  const kinds = CROWDS.length - LATER;
  // Steps of 1 to one less than the lot, so it's never the one before.
  let at = 0;
  for (let i = CROWDS.length; i <= n; i++) at = (at + 1 + Math.floor(rand(seed + i * 104_729)() * (kinds - 1))) % kinds;
  return LATER + at;
}

/** Piles: how far apart the places in one are, and how many. */
const GAP = 62;
const PILE = [9, 13];

/** Find number `n` (from 0) of a round. */
export function crowdFor(seed: number, n: number): Crowd {
  const random = rand(seed + n * 7_919);
  random();
  const pick = (k: number) => Math.floor(random() * k);
  const shuffled = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = pick(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const { many, grid, front, behind, moves } = CROWDS[crowdKind(seed, n)];
  // Three lookalikes: one's the same colour, one has the same top and chest mark, and one the same
  // base. So its colour never settles it, but its colour and any other bit of it always does.
  const cast = [0, 1, 2, 3].map((): Traits => []);
  for (const alike of [1, 2, 2, 3]) {
    const options = shuffled(Array.from({ length: TRAIT_OPTIONS }, (_, i) => i));
    cast.forEach((t, k) => t.push(options[k === alike ? 0 : k]));
  }

  let places: [number, number][];
  if (grid) {
    const [cols, rows] = grid;
    const [dx, dy] = moves === 'fall' ? [FIELD_W / cols, FIELD_H / rows] : [100, 102];
    places = Array.from({ length: many }, (_, i) => [FIELD_W / 2 + ((i % cols) - (cols - 1) / 2) * dx, FIELD_H / 2 + (Math.floor(i / cols) - (rows - 1) / 2) * dy]);
  } else {
    const jitter = () => (random() - 0.5) * 16;
    const all = Array.from({ length: PILE[0] * PILE[1] }, (_, i) => i);
    places = shuffled(all)
      .slice(0, many)
      .map((c) => [FIELD_W / 2 + ((c % PILE[0]) - (PILE[0] - 1) / 2) * GAP + jitter(), FIELD_H / 2 + (Math.floor(c / PILE[0]) - (PILE[1] - 1) / 2) * GAP + jitter()]);
  }
  let answer = grid ? pick(many) : front ? many - 1 : 0;
  // The first crowd is one of each.
  const others = many === 4 ? shuffled([1, 2, 3]) : null;
  const people = places.map(([x, y], i) => ({ who: i === answer ? 0 : others ? others.pop()! : 1 + pick(3), x, y }));
  if (behind) {
    // Somebody's right in front, covering all but the bottom of it.
    const wanted = people[answer];
    wanted.x = Math.max(70, Math.min(FIELD_W - 70, wanted.x));
    wanted.y = Math.max(130, wanted.y);
    const cover = people[many - 1];
    Object.assign(cover, { x: wanted.x, y: wanted.y - 50 });
    // Nobody stands over what's left showing: whoever would goes behind it.
    const over = people.filter((p) => p !== wanted && p !== cover && Math.abs(p.x - wanted.x) < 58 && p.y > wanted.y - 40 && p.y < wanted.y + 105);
    people.splice(0, many, ...over, ...people.filter((p) => !over.includes(p)));
    answer = over.length;
  }
  const turn = random() * Math.PI * 2;
  return { cast, people, answer, moves, across: random() < 0.5, ways: [0, 1, 2, 3].map((k) => turn + (k * Math.PI) / 2 + random() * 0.6) };
}

/** Goes off one edge and comes back on at the other. */
const wrap = (v: number, size: number) => ((((v + 60) % (size + 120)) + size + 120) % (size + 120)) - 60;
/** Goes to and fro between the walls. */
function bounce(v: number, size: number) {
  const span = size - 90;
  const m = (((v - 45) % (span * 2)) + span * 2) % (span * 2);
  return 45 + (m > span ? span * 2 - m : m);
}

/** Where someone is `ms` after the crowd turned up (the middle of them). */
export function personAt(crowd: Crowd, i: number, ms: number): { x: number; y: number } {
  const { who, x, y } = crowd.people[i];
  const t = ms / 1000;
  switch (crowd.moves) {
    case 'still':
      return { x, y };
    case 'lines': {
      const dir = (crowd.across ? Math.round(y / 102) : Math.round(x / 100)) % 2 ? 1 : -1;
      return crowd.across ? { x: wrap(x + dir * 95 * t, FIELD_W), y } : { x, y: wrap(y + dir * 95 * t, FIELD_H) };
    }
    case 'fall':
      return { x, y: wrap(y + (360 + ((i * 7) % 5) * 95) * t, FIELD_H) };
    case 'kinds':
      return { x: wrap(x + Math.cos(crowd.ways[who]) * 80 * t, FIELD_W), y: wrap(y + Math.sin(crowd.ways[who]) * 80 * t, FIELD_H) };
    case 'sway':
      return { x: wrap(x + Math.sin(t * 1.7 + who * 1.6) * 75, FIELD_W), y: wrap(y + (who % 2 ? 45 : -45) * t, FIELD_H) };
    case 'bounce': {
      const way = i * 2.4;
      return { x: bounce(x + Math.cos(way) * 90 * t, FIELD_W), y: bounce(y + Math.sin(way) * 90 * t, FIELD_H) };
    }
  }
}

/** Who's been tapped at (x, y): the wanted one if it's under there at all, or else whoever's on top (-1 for nobody). `gone` are those already ruled out. */
export function personUnder(crowd: Crowd, x: number, y: number, ms: number, gone: ReadonlySet<number> = new Set()) {
  const near = (i: number) => {
    const at = personAt(crowd, i, ms);
    return Math.abs(at.x - x) < 46 && Math.abs(at.y - y) < 54;
  };
  if (near(crowd.answer)) return crowd.answer;
  for (let i = crowd.people.length - 1; i >= 0; i--) if (!gone.has(i) && near(i)) return i;
  return -1;
}

/** A player's clock, on the TV and their phone. */
export interface SpotState {
  /** How many they've found: also which crowd they're on. */
  found: number;
  /** What was on the clock when it last started, and when that was or will be (ms into the round). */
  left: number;
  from: number;
}

/** What's on a clock `ms` into the round. */
export const clockAt = (s: SpotState, ms: number) => Math.max(0, s.left - Math.max(0, ms - s.from));

export type SpotHostView = BoardsHostView<SpotState>;
export type SpotPlayerView = BoardsPlayerView<SpotState>;

/** Who was tapped (a place in the crowd's `people`), in which crowd. */
export type SpotInput = { type: 'tap'; crowd: number; who: number };
