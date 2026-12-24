// The Queen's gambles: after a game that paid tickets, she sometimes stops someone and offers one
// of these. The odds are in odds.ts, and the rules in server/tickets/gambles.ts. Nothing here that's
// sent to a phone or the TV gives away anything that hasn't been shown yet.

export const GAMBLE = 'gamble';
/** Each player's chance of being stopped, after each game. */
export const GAMBLE_CHANCE = 0.05;
export const LEAST_BET = 10;

export const GAMBLE_IDS = ['money-cards', 'robot-scratch', 'derby', 'big-wheel', 'curtains', 'cases', 'cards-21', 'dare'] as const;
export type GambleId = (typeof GAMBLE_IDS)[number];
export const isGamble = (id: unknown): id is GambleId => GAMBLE_IDS.includes(id as GambleId);

export const GAMBLES: Record<GambleId, { name: string; how: string }> = {
  'money-cards': { name: 'Money Cards', how: 'Seven times, is the next card higher or lower? Bet as much of your bank as you like on each.' },
  'robot-scratch': { name: 'Robot Scratch', how: 'Nine spots, two robots. Each good one multiplies your bet.' },
  derby: { name: 'Wumble Derby', how: 'Pick a racer. First to the line pays 2×, 3×, 6× or 9×.' },
  'big-wheel': { name: 'The Big Wheel', how: 'One spin or two, as close to 100 as you can without going over. Beat the Queen for 1.9×.' },
  curtains: { name: 'Three Curtains', how: 'A prize is behind one of three. Pick, see an empty one, then stay or switch.' },
  cases: { name: 'Case Closed', how: 'Ten cases, up to 5×. Keep one, open the rest, and see what the Queen offers.' },
  'cards-21': { name: 'Twenty-One', how: 'Get closer to 21 than the Queen without going over. She wins ties.' },
  dare: { name: 'The Queen’s Dare', how: 'Three scores to choose from, in one of our own games. Reach yours, all alone.' },
};

export interface Dare {
  target: number;
  pays: number;
}

export type Board =
  | {
      kind: 'money-cards';
      /** The row, by card id; null while face down. */
      row: (string | null)[];
      /** Which one they're on. */
      at: number;
      bank: number;
      /** The least they can bet on this call. */
      least: number;
      /** What a right call adds, as a share of the bet (null: it can't be right). */
      higher: { pays: number; chance: number } | null;
      lower: { pays: number; chance: number } | null;
      canSwap: boolean;
      canLeave: boolean;
      /** How the last call went. */
      last: { higher: boolean; bet: number; by: number } | null;
    }
  | {
      kind: 'robot-scratch';
      /** What's been scratched, and once it's over, everything. */
      spots: (null | 'robot' | number)[];
      scratched: number[];
      times: number;
      left: number;
      /** What the next good one is worth on average. */
      next: number | null;
    }
  | { kind: 'derby'; at: number[]; picked: number | null; offer: number | null; sold: number | null; winner: number | null }
  | {
      kind: 'big-wheel';
      player: number[];
      queen: number[];
      turn: 'player' | 'queen';
      /** It's going round, and nobody knows where it'll stop. */
      spinning: boolean;
      /** It's slowing down, onto this. */
      stopping: number | null;
      canSpin: boolean;
    }
  | { kind: 'curtains'; picked: number | null; opened: number | null; chosen: number | null; prize: number | null; took: boolean }
  | {
      kind: 'cases';
      mine: number | null;
      /** What's in each that's open (all of them, at the end). */
      open: (number | null)[];
      toOpen: number;
      offer: number | null;
      /** Two left: their own, or the other. */
      last: boolean;
      other: number | null;
      swapped: boolean;
      sold: boolean;
    }
  | { kind: 'cards-21'; mine: string[]; queen: (string | null)[]; total: number; soft: boolean; queenTotal: number }
  | { kind: 'dare'; game: string; unit: string; picked: number | null; reached: number | null };

export interface GambleView {
  phase: 'offer' | 'play' | 'over';
  game: GambleId;
  /** Who's gambling. */
  who: string;
  /** Everyone, in the room's order, for their characters. */
  players: { id: string; name: string; color: string }[];
  /** What they have, not counting the bet. */
  tickets: number;
  bet: number | null;
  /** The Queen's Dare: the three of them, which are there from the start. */
  dares: Dare[] | null;
  dareGame: string | null;
  dareUnit: string | null;
  board: Board | null;
  /** They've something to choose. */
  asking: boolean;
  /** What they'd have now, or could. */
  worth: { label: string; tickets: number } | null;
  /** What the Queen says, and what's going on. */
  queen: string;
  info: string;
  /** Once it's over (or they've said no: then `paid` is null). */
  paid: number | null;
  msLeft: number;
}
export interface GamblePlayerView extends GambleView {
  myId: string;
}

/** What goes with the views of the game being played for a dare, for the TV to show. */
export interface DareNote {
  name: string;
  target: number;
  unit: string;
  pays: number;
  now: number;
}

export type GambleInput =
  | { type: 'bet'; amount: number }
  | { type: 'no' }
  /** Still choosing how much. */
  | { type: 'still' }
  | { type: 'call'; higher: boolean; bet: number }
  | { type: 'pick'; n: number }
  | { type: 'take' }
  | { type: 'more' }
  | { type: 'swap' };

/** Cards: aces high here. */
const FACES: Record<string, number> = { J: 11, Q: 12, K: 13, A: 14 };
export const rankOf = (id: string) => FACES[id.slice(0, -1)] ?? Number(id.slice(0, -1));

/** A hand of Twenty-One: aces are 11 unless that's too many. */
export function total21(cards: string[]) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    const r = rankOf(c);
    if (r === 14) aces++;
    total += r === 14 ? 11 : Math.min(10, r);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

/** How likely, in words. */
export const likely = (chance: number) => (chance >= 0.75 ? 'very likely' : chance >= 0.55 ? 'likely' : chance >= 0.45 ? 'about even' : chance >= 0.3 ? 'risky' : 'a long shot');
export const RACERS = ['Fizz', 'Dot', 'Bolt', 'Pip'];
/** A multiplier, without needless noughts. */
export const times = (n: number) => `${Math.round(n * 100) / 100}×`;

/** The wheel's spaces, in the order they go round: big ones next to small. */
export const DRUM = Array.from({ length: 20 }, (_, i) => 5 * (1 + ((i * 7) % 20)));
