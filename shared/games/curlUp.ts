import type { GameInfo } from '../protocol';

export const CURL_UP: GameInfo = {
  id: 'curl-up',
  name: 'Curl Up',
  description: 'Curling, with Wumbles curled up in a ball. Take turns to flick one up the ice, and curve your flick to curl it round. Get close to the middle, guard your best, and knock everyone else’s out. Nothing counts until the last one stops!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Every player for themselves. A round is one end.' }],
};

// Everyone takes turns on one sheet of ice, seen from above, going left to right on the TV. The start
// of it's on the thrower's phone, and the TV's zoomed in on the other end. The
// server slides the stones and sends where they are; the phone aims and throws.

export const TICK_HZ = 60;
/** The sheet, and where stones are thrown from. */
export const SHEET_W = 1800;
export const SHEET_H = 560;
export const THROW_X = 110;
/** A stone that stops short of this is taken off. */
export const HOG_X = 760;
/** The TV shows the ice from here on, close up. Before this, the stone's on its thrower's phone. */
export const VIEW_X = 745;
/** The middle of the house, and its rings: how far out each goes and what it scores. */
export const TEE = { x: 1440, y: SHEET_H / 2 };
export const RINGS = [
  { r: 45, points: 100 },
  { r: 100, points: 50 },
  { r: 160, points: 30 },
  { r: 220, points: 10 },
] as const;
/** For the one nearest the middle, on top of its ring. */
export const NEAREST = 50;
export const STONE_R = 30;
/** How far either side of the middle a stone can be thrown from. */
export const LINE_UP = SHEET_H / 2 - STONE_R - 14;

/** Throwing: how fast, from the softest flick to the hardest, and how far off straight. */
export const SPEED = { min: 330, max: 700 } as const;
export const MAX_ANGLE = 0.14;
/** Ice: how quickly stones slow (units a second, each second), and how hard a full curl pulls one sideways. */
export const DRAG = 95;
export const CURL = 17;

export const THROW_MS = 10_000;
/** How hard it's thrown for you if you don't: gently, as a guard. */
export const AUTO_POWER = 0.42;
/** After a stone stops, before the next turn. */
export const PAUSE_MS = 1_300;

/** Stones each, by how many are playing. */
export const stonesEach = (players: number) => (players <= 1 ? 5 : players === 2 ? 4 : players <= 4 ? 3 : 2);

export interface Stone {
  id: number;
  /** Whose it is: a place in the order. */
  who: number;
  x: number;
  y: number;
}

/** What each stone on the ice would score if this were the end. */
export function scoreStones(stones: Stone[]): { id: number; who: number; points: number; nearest: boolean }[] {
  const off = (s: Stone) => Math.hypot(s.x - TEE.x, s.y - TEE.y);
  const nearest = stones.reduce<Stone | null>((best, s) => (off(s) <= RINGS[RINGS.length - 1].r && (!best || off(s) < off(best)) ? s : best), null);
  return stones.map((s) => {
    const ring = RINGS.find((o) => off(s) <= o.r)?.points ?? 0;
    return { id: s.id, who: s.who, points: ring + (s === nearest ? NEAREST : 0), nearest: s === nearest };
  });
}

/** 'aim': whoever's turn it is lines up and throws. 'slide': it's on its way. 'score': the end's counted. */
export type CurlPhase = 'aim' | 'slide' | 'score' | 'gameEnd';

export interface CurlPlayer {
  id: string;
  name: string;
  color: string;
  /** Stones still to throw. */
  left: number;
  /** What their stones are worth as they lie. */
  worth: number;
  points: number;
  place: number | null;
  gamePoints: number;
}

interface CurlView {
  phase: CurlPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  msLeft: number;
  /** In the order they throw. */
  players: CurlPlayer[];
  /** Whose turn it is: a place in `players`. */
  turn: number;
  /** How the stone about to go is lined up, -1 to 1 across the sheet. */
  lineUp: number;
  /** Out of how many this one is, and which. */
  stone: number;
  stones: number;
}

export interface CurlHostView extends CurlView {
  ice: Stone[];
  /** The one that was thrown last, while it's moving. */
  moving: number | null;
  /** Bangs since the last view: where, and how hard. */
  knocks: { id: number; x: number; y: number; hard: number }[];
}

export interface CurlPlayerView extends CurlView {
  /** Their place in the order, or -1 if they joined after the end started. */
  me: number;
  score: number;
}

export type CurlInput =
  | { type: 'lineUp'; y: number }
  /** `angle` in radians (right is positive), `power` 0 to 1, `curl` -1 to 1 (right is positive), as thrown up the phone. */
  | { type: 'throw'; y: number; angle: number; power: number; curl: number };
