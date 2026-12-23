import { critterInfo, type LevelSpec, type Traits } from '../critters';

// The Wumble logic puzzles: each is its own game, with four difficulties and a Rising mode. They follow
// the rules of the 1996 puzzles they're based on, down to the counts and limits, with our own theme.
// The one thing added is a clock, because a party round has to end.

/** Everyone sets off together, and what counts is how many get through. */
export const PARTY = 16;

const min = (m: number, s = 0) => m * 60_000 + s * 1000;

/** One option of one trait, e.g. "wearing a crown". */
export interface Feature {
  trait: number;
  value: number;
}

// ---------- Two Doors: which door takes which Wumble? ----------
export const TWO_DOORS_LEVELS: LevelSpec[] = [
  { name: 'Easy', description: "One thing decides it, like a crown. One door only takes Wumbles who have it, the other only takes Wumbles who don't.", ms: min(3), tries: 6 },
  { name: 'Medium', description: 'Two of the same kind of thing decide it, like crowns and top hats.', ms: min(4), tries: 6 },
  { name: 'Hard', description: 'Two different things decide it, like crowns or wheels. Having either one counts.', ms: min(5), tries: 6 },
  { name: 'Very hard', description: 'Three different things decide it. Having any one of them counts.', ms: min(6), tries: 6 },
];
export const TWO_DOORS = critterInfo('two-doors', 'Two Doors', 'Both doors are fussy, and they are exact opposites: whoever one turns away, the other lets in. Work out what they want.', TWO_DOORS_LEVELS);
export interface DoorsState {
  /** Everyone, and for those still waiting, the doors that have turned them away. */
  critters: { t: Traits; door: number | null; refused: number[] }[];
  /** At the reveal: the door each one belonged to, and what one door was after (the other wants none of it). */
  answer: number[] | null;
  rule: { door: number; features: Feature[] } | null;
}

// ---------- Picky Eater: what does each customer want? ----------
export const SAVOURY = ['🍄', '🧀', '🥕', '🍅', '🥦'];
export const SWEET = ['🍓', '🍌', '🍒'];
/** `chance`: how likely each topping is to be someone's favourite, until there are at least `least`. */
export const PICKY_LEVELS: (LevelSpec & { savoury: number; sweet: number; customers: number; chance: number; least: number; pit: number })[] = [
  { name: 'Easy', description: 'One customer, five toppings.', ms: min(3), tries: 6, savoury: 5, sweet: 0, customers: 1, chance: 0.5, least: 2, pit: 0 },
  { name: 'Medium', description: 'Two customers, and some sweet toppings. What one likes, the other never does.', ms: min(4), tries: 7, savoury: 4, sweet: 2, customers: 2, chance: 0.8, least: 3, pit: 0 },
  { name: 'Hard', description: 'Three customers. Every topping is the favourite of exactly one of them.', ms: min(5), tries: 7, savoury: 5, sweet: 2, customers: 3, chance: 1, least: 3, pit: 0 },
  { name: 'Very hard', description: 'Three customers, more toppings, and four plates already thrown in the bin.', ms: min(6), tries: 7, savoury: 5, sweet: 3, customers: 3, chance: 1, least: 4, pit: 4 },
];
export const PICKY_EATER = critterInfo('picky-eater', 'Picky Eater', "Feed every customer to get past. Each wants all of their favourite toppings and nothing else. After a few bad plates, every bad one costs you a Wumble.", PICKY_LEVELS);
export interface PickyState {
  toppings: string[];
  customers: { t: Traits; happy: boolean }[];
  /** Every plate served, newest first. `who`: the customer who likes everything on it, or null if nobody does. */
  plates: { picks: number[]; who: number | null; full: boolean }[];
  /** Wumbles still in the party, with the one carrying plates at the front. */
  party: Traits[];
  /** At the reveal: what each customer wanted. */
  wants: number[][] | null;
}

// ---------- Seating Chart: neighbours must have something in common ----------
export interface Seat {
  x: number;
  y: number;
}
export type SeatPlan = 'chain' | 'rows' | 'block' | 'packed';
export const SEATING_LEVELS: (LevelSpec & { plan: SeatPlan })[] = [
  { name: 'Easy', description: 'One long line of seats, bent round two corners.', ms: min(3), tries: 0, plan: 'chain' },
  { name: 'Medium', description: 'Two rows of eight. The ones in front and behind need to match too.', ms: min(4), tries: 0, plan: 'rows' },
  { name: 'Hard', description: 'A block of seats, with up to four neighbours each.', ms: min(5), tries: 0, plan: 'block' },
  { name: 'Very hard', description: 'A block packed in tight, with up to six neighbours each.', ms: min(6), tries: 0, plan: 'packed' },
];
export const SEATING_CHART = critterInfo('seating-chart', 'Seating Chart', 'Fill every seat. Two Wumbles joined by a line must have at least one thing the same: shape, hat, eyes or feet.', SEATING_LEVELS);
export interface SeatingState {
  seats: Seat[];
  /** Pairs of seats that are neighbours. */
  edges: [number, number][];
  critters: Traits[];
  /** Who's in each seat. */
  seated: (number | null)[];
  /** Who last wouldn't sit where, and the neighbours they'd nothing in common with. */
  clash: { critter: number; seat: number; with: number[] } | null;
  /** At the reveal: a seating that works. */
  answer: number[] | null;
}

// ---------- Lookalikes: which robot is each Wumble's cousin? ----------
/** `mixed`: a hat might go with a robot's colour. `kept`: the same pairings every time you play. */
export const LOOKALIKE_LEVELS: (LevelSpec & { mixed: boolean; kept: boolean })[] = [
  { name: 'Easy', description: "Hat goes with what's on top, feet with what's underneath, eyes with the chest mark, and shape with colour. The pairings are the same every time.", ms: min(3), tries: 6, mixed: false, kept: true },
  { name: 'Medium', description: 'Hat still goes with top, feet with underneath, eyes with chest mark and shape with colour, but the pairings are new each time.', ms: min(4), tries: 6, mixed: false, kept: false },
  { name: 'Hard', description: "It's mixed up: a hat might go with a robot's colour. The pairings stay the same from one puzzle to the next.", ms: min(5), tries: 6, mixed: true, kept: true },
  { name: 'Very hard', description: "It's mixed up, and new every time.", ms: min(6), tries: 6, mixed: true, kept: false },
];
export const LOOKALIKES = critterInfo('lookalikes', 'Lookalikes', 'Every Wumble has one robot cousin. Find the cousins of the three robots at the top. Six wrong ones can wait on the branch, and after that each wrong one bumps somebody off for good.', LOOKALIKE_LEVELS);
export interface LookalikeState {
  critters: Traits[];
  bots: Traits[];
  /** The three robots to find cousins for. */
  wanted: number[];
  /** Pairs seen so far, newest first: [critter, bot]. */
  pairs: [number, number][];
  /** Wrong ones waiting on the branch, oldest first, and those bumped off it. */
  branch: number[];
  lost: number[];
  /** At the reveal: by critter, their robot. */
  answer: number[] | null;
}

// ---------- Room Sort: Wumbles who match share a room ----------
export const ROOM_LEVELS: (LevelSpec & { rows: number; cols: number; doors: number; boarded: number })[] = [
  { name: 'Easy', description: 'Five rooms. Everyone in a room has the same hat, or eyes, or feet, or shape: work out which.', ms: min(3), tries: 7, rows: 1, cols: 5, doors: 1, boarded: 0 },
  { name: 'Medium', description: 'One thing decides the floor, and another decides the tower.', ms: min(4), tries: 10, rows: 5, cols: 5, doors: 1, boarded: 0 },
  { name: 'Hard', description: 'One thing decides the floor, another the tower, and some rooms are boarded up.', ms: min(5), tries: 8, rows: 5, cols: 5, doors: 1, boarded: 8 },
  { name: 'Very hard', description: 'Three things at once: the floor, the tower, and which of the five doors.', ms: min(7), tries: 10, rows: 5, cols: 5, doors: 5, boarded: 0 },
];
export const ROOM_SORT = critterInfo('room-sort', 'Room Sort', 'The first guest can go anywhere. After that, guests who match belong together. Each wrong room moves the clock on, and at midnight the doors are locked.', ROOM_LEVELS);
export interface RoomState {
  rows: number;
  cols: number;
  /** Doors side by side on each floor of each tower. */
  doors: number;
  /** By room (row by row, then column, then door): who's in it. */
  rooms: Traits[][];
  boarded: boolean[];
  guests: { t: Traits; room: number | null; refused: number[] }[];
  /** At the reveal: the traits that decided the tower, the floor and the door. */
  rule: number[] | null;
}

// ---------- Line Up: the right order ----------
/** A clue: a trait's five options, first to last, with gaps at null. */
export interface Ladder {
  trait: number;
  values: (number | null)[];
}
/** `keys`: how many traits decide the order. `shown`: how many options of each the wall still shows. */
export const LINE_UP_LEVELS: (LevelSpec & { keys: number; shown: number })[] = [
  { name: 'Easy', description: 'The clue shows the whole order. Wumbles who match on it stand together, in any order.', ms: min(3), tries: 4, keys: 1, shown: 5 },
  { name: 'Medium', description: 'Most of the clue has worn away.', ms: min(4), tries: 5, keys: 1, shown: 2 },
  { name: 'Hard', description: 'Two worn clues: the top one sorts everyone into groups, and the bottom one sorts each group.', ms: min(5), tries: 6, keys: 2, shown: 2 },
  { name: 'Very hard', description: 'Two things decide the order, and there are no clues at all.', ms: min(6), tries: 7, keys: 2, shown: 0 },
];
export const LINE_UP = critterInfo('line-up', 'Line Up', 'Put each Wumble on the stone where they belong. Put one down wrong and they hop to the right place, which tells you something, but too many slips and the gate shuts.', LINE_UP_LEVELS);
export interface LineUpState {
  critters: Traits[];
  /** By stone: who's on it. */
  line: (number | null)[];
  ladders: Ladder[];
  /** The last one put down: where you put them, and where they ended up. */
  last: { critter: number; from: number; to: number } | null;
  /** At the reveal: everyone in order, and the traits that decided it. */
  answer: number[] | null;
  keys: number[] | null;
}

// ---------- Lens Lab: make both pictures the same ----------
/** What a lens does to a picture: each trait it changes, to this option, or (`next`) round to the next one. */
export type Lens = { trait: number; value: number | 'next' }[];
export const LENS_LEVELS: (LevelSpec & { kind: 'match' | 'fixed' | 'lens'; pairs: number })[] = [
  { name: 'Easy', description: 'Find a Wumble and a picture that are exactly the same.', ms: min(4), tries: 0, kind: 'match', pairs: 1 },
  { name: 'Medium', description: 'Two lenses change the Wumble, and two change the picture. Choose a pair that come out the same.', ms: min(5), tries: 0, kind: 'fixed', pairs: 1 },
  { name: 'Hard', description: 'Now you place the lenses: up to three beside the Wumble and three beside the picture.', ms: min(7), tries: 0, kind: 'lens', pairs: 1 },
  { name: 'Very hard', description: 'Two Wumbles and two pictures at a time, and every lens changes both in its row.', ms: min(7), tries: 0, kind: 'lens', pairs: 2 },
];
/** Lenses that fit on each side. */
export const LENS_SLOTS = 3;
export const LENS_LAB = critterInfo('lens-lab', 'Lens Lab', 'Each lens shows what it changes: a crown lens puts a crown on whoever looks through it. Make the Wumble and the picture come out the same. Every Wumble gets one go.', LENS_LEVELS);
export interface LensState {
  kind: 'match' | 'fixed' | 'lens';
  /** Goes had so far. */
  round: number;
  /** Who's still to go, and what became of the rest. */
  party: { t: Traits; fate: 'waiting' | 'through' | 'lost' }[];
  /** Whose turn it is (when you don't choose). */
  up: number[];
  /** The pictures: eight to choose from, or the ones to match. */
  pictures: Traits[];
  /** The lenses already in place, or the six to choose from. */
  fixed: [Lens[], Lens[]] | null;
  tray: Lens[];
  /** What the last go looked like in the middle. */
  last: { left: Traits[]; right: Traits[]; hits: boolean[] } | null;
  /** At the reveal: the lenses for this go, or the Wumble and the picture. */
  answer: { left: number[]; right: number[] } | null;
}

// ---------- Switchback: order matters ----------
/** 0 right, 1 down, 2 left, 3 up. */
export type Dir = 0 | 1 | 2 | 3;
export type Tile =
  /** Sends Wumbles this way; with `only`, just those with it (everyone else carries straight on). With `flip`, it swaps to that way after each Wumble it turns, or if it has a colour, whenever a Wumble steps on a button of that colour. */
  | { kind: 'arrow'; dir: Dir; only?: Feature; flip?: Dir; color?: number }
  | { kind: 'button'; color: number }
  | { kind: 'hole' };
export const SWITCH_LEVELS: (LevelSpec & { plain: number; picky: number; flips: number; colors: number; starts: number; holes: number })[] = [
  { name: 'Easy', description: 'White arrows turn everyone. An arrow with a picture only turns Wumbles who match it. Yellow arrows swap after each Wumble they turn.', ms: min(4), tries: 0, plain: 5, picky: 4, flips: 1, colors: 0, starts: 1, holes: 2 },
  { name: 'Medium', description: 'Coloured arrows swap when a Wumble steps on a button of the same colour.', ms: min(5), tries: 0, plain: 6, picky: 4, flips: 1, colors: 1, starts: 1, holes: 2 },
  { name: 'Hard', description: 'More arrows, and two colours of button.', ms: min(6), tries: 0, plain: 7, picky: 6, flips: 1, colors: 2, starts: 1, holes: 2 },
  { name: 'Very hard', description: 'Two ways in, and three colours of button.', ms: min(7), tries: 0, plain: 7, picky: 6, flips: 1, colors: 3, starts: 2, holes: 4 },
];
/** The board as it's built. Rows and columns that end up empty are taken out. */
export const SWITCH_SIZE = { rows: 12, cols: 12 };
export const SWITCHBACK = critterInfo('switchback', 'Switchback', 'Wumbles walk in a straight line until an arrow turns them. Trace the way with your finger, then choose who goes and when. Everyone gets one walk, and arrows that swap stay swapped.', SWITCH_LEVELS);
export interface SwitchState {
  rows: number;
  cols: number;
  tiles: (Tile | null)[];
  /** The rows Wumbles can set off from, on the left. */
  starts: number[];
  /** The ledge on the right: the rows they get home from. */
  home: number[];
  /** By square: whether its arrow is swapped over now. */
  flipped: boolean[];
  critters: { t: Traits; fate: 'waiting' | 'home' | 'lost' }[];
  /** The last walk: the squares crossed, and whether it got them home. */
  last: { critter: number; start: number; cells: number[]; home: boolean } | null;
  /** At the reveal: an order that works from the start, and who goes in where. */
  answer: { who: number; start: number }[] | null;
}

// ---------- Stepping Stones: who can get across? ----------
/** What a turtle steps on: every stone with this shape, colour or mark. */
export type Shell = Feature;
/** Stones, 12 each way. There's a turtle for every shape, colour and mark: 4 + 5 + 3. */
export const STONES_SIZE = 12;
/** Times each turtle can make the trip, carrying one Wumble each time. */
export const TURTLE_TRIPS = 2;
/** `cut`: turtles whose way across is broken. `crabs`: how many, and they need a way down the board. */
export const STONES_LEVELS: (LevelSpec & { cut: number; swaps: boolean; crabs: number })[] = [
  { name: 'Easy', description: 'Four of the twelve turtles have no way across. The other eight can carry everyone.', ms: min(4), tries: 0, cut: 4, swaps: false, crabs: 0 },
  { name: 'Medium', description: 'Most ways across have a gap. Swap any two stones to mend them, until your swaps run out.', ms: min(5), tries: 0, cut: 12, swaps: true, crabs: 0 },
  { name: 'Hard', description: 'Two crabs walk down the board, each on stones of one shape. No turtle can cross on shapes.', ms: min(6), tries: 0, cut: 12, swaps: true, crabs: 2 },
  { name: 'Very hard', description: 'Three crabs, and no turtle can cross on shapes.', ms: min(7), tries: 0, cut: 12, swaps: true, crabs: 3 },
];
export const STEPPING_STONES = critterInfo('stepping-stones', 'Stepping Stones', 'Each turtle only steps on stones that match its shell, and never diagonally. Find an unbroken way from left to right. A turtle can carry one Wumble at a time, twice.', STONES_LEVELS);
export interface StonesState {
  /** Stones across and down. */
  size: number;
  tiles: Traits[];
  turtles: { shell: Shell; trips: number }[];
  /** Squares with a crab on. */
  crabs: number[];
  swapsLeft: number;
  swaps: number;
  /** Who's waiting to cross. */
  waiting: Traits[];
  /** The last trip: the stones stepped on. */
  last: { turtle: number; path: number[]; across: boolean } | null;
  /** At the reveal: which turtles could get across, once the gaps are mended. */
  answer: boolean[] | null;
}
