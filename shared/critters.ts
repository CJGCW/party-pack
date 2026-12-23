import type { GameInfo, GiveUpView } from './protocol';
import { shapePoints } from './games/starSplat';

// Wumbles, and the logic puzzles they get into. A Wumble has four traits of five options each.
// The Wumbles and robots themselves are drawn in critterArt.ts; the simple shapes here are for the rest.

export type Traits = number[];
/** Body shape, hat, eyes, feet. */
export const TRAIT_NAMES = ['shape', 'hat', 'eyes', 'feet'];
/** A badge for each trait, on the links in Seating Chart. */
export const TRAIT_BADGES = ['🔷', '🎩', '👀', '👟'];
export const TRAIT_OPTIONS = 5;

export const PAINTS = ['#ff5d73', '#ffd166', '#4cd37a', '#5ec8f2', '#b48cff'];
const INK = '#140f2e';

/** Something to draw, in a box from -50 to 50 each way. */
export type Prim =
  | { t: 'circle'; x: number; y: number; r: number; fill?: string; line?: string; w?: number; alpha?: number }
  | { t: 'poly'; pts: [number, number][]; fill?: string; line?: string; w?: number; open?: boolean; alpha?: number };

const ring = (n: number, r: number, cx = 0, cy = 0, turn = -Math.PI / 2, squash = 1): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + r * squash * Math.sin(a)];
  });

const poly = (pts: [number, number][], fill: string, w = 2.5): Prim => ({ t: 'poly', pts, fill, line: INK, w });

/** The house lighting on a solid shape: a darker underside, and a highlight up and to the left. */
function lit(shape: [number, number][], shineX: number, shineY: number, shineR: number): Prim[] {
  const ys = shape.map(([, y]) => y);
  const bottom = Math.max(...ys);
  const cut = bottom - (bottom - Math.min(...ys)) * 0.3;
  const under = shape.filter(([, y]) => y >= cut);
  return [{ t: 'poly', pts: under, fill: INK, alpha: 0.18 }, { t: 'circle', x: shineX, y: shineY, r: shineR, fill: '#ffffff', alpha: 0.5 }];
}

/** Stepping Stones' tiles: shape, colour, mark, and how many options each has. */
export const TILE_OPTIONS = [4, 5, 3];
export function tilePrims(t: Traits): Prim[] {
  const outline: [number, number][][] = [ring(24, 44), [[-40, -40], [40, -40], [40, 40], [-40, 40]], ring(6, 46), ring(4, 48)];
  const mark = shapePoints([0, 1, 4][t[2]]).map(([x, y]): [number, number] => [x * 34, y * 34]);
  return [poly(outline[t[0]], PAINTS[t[1]], 3.5), ...lit(outline[t[0]], -18, -24, 5), poly(mark, INK, 1)];
}

/** Anything a puzzle shows. */
export interface Piece {
  /** Wumble, bot, tile, emoji, or a blocked square. */
  k: 'w' | 'b' | 't' | 'e' | 'x';
  t?: Traits;
  e?: string;
  /** Picked out with a gold ring. */
  on?: boolean;
  dim?: boolean;
}
export const wumble = (t: Traits, extra: Partial<Piece> = {}): Piece => ({ k: 'w', t, ...extra });

/** The drawn shapes for a tile or a blocked square. Wumbles and robots come from critterArt.ts. */
export function piecePrims(p: Piece): Prim[] {
  if (p.k === 't') return tilePrims(p.t!);
  if (p.k === 'x') return [poly(ring(9, 40, 0, 4), '#4a4470'), poly(ring(7, 18, -8, -8), '#6a6496', 0)];
  return [];
}

/** One way to play each difficulty, and how long and how many slips it allows. */
export interface LevelSpec {
  name: string;
  description: string;
  ms: number;
  /** Slips allowed, or 0 for as many as you like. */
  tries: number;
}

/** The game's entry: the VIP picks the difficulty in the lobby, and that's the mode. */
export function critterInfo(id: string, name: string, description: string, levels: LevelSpec[], maxPlayers = 8): GameInfo {
  return {
    id,
    name,
    description,
    minPlayers: 1,
    maxPlayers,
    modes: [{ id: 'rising', name: 'Rising', description: 'Gets harder each puzzle, from Easy up.' }, ...levels.map((l, i) => ({ id: String(i + 1), name: l.name, description: l.description }))],
    choices: [
      {
        id: 'level',
        label: 'Difficulty (Rising: starts Easy and gets harder each puzzle)',
        options: [{ id: 'rising', label: 'Rising' }, ...levels.map((l, i) => ({ id: String(i + 1), label: l.name }))],
        noAny: true,
      },
    ],
  };
}

/** The difficulty (from 1) of puzzle number `index` (from 0) for a mode. */
export function critterLevel(modeId: string, index: number, levels: number): number {
  if (modeId === 'rising') return Math.min(levels, index + 1);
  const n = Number(modeId);
  return n >= 1 && n <= levels ? n : 1;
}

export type CritterPhase = 'play' | 'reveal' | 'gameEnd';
export interface Note {
  text: string;
  kind: '' | 'good' | 'bad';
}

/** A bunch of things to show on the TV, laid out `cols` across. */
export interface StageGroup {
  label?: string;
  pieces: Piece[];
  cols?: number;
}

export interface CritterPlayerView<S = unknown> extends GiveUpView {
  phase: CritterPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  level: number;
  levelName: string;
  /** What this level's about, in a line. */
  brief: string;
  msLeft: number;
  got: number;
  goal: number;
  /** Wumbles who won't be getting through. */
  lost: number;
  triesLeft: number;
  triesMax: number;
  done: boolean;
  finishMs: number | null;
  points: number;
  gamePoints: number;
  score: number;
  note: Note | null;
  /** True once the answer's out. */
  revealing: boolean;
  state: S;
}

export interface CritterProgress {
  id: string;
  name: string;
  color: string;
  got: number;
  goal: number;
  /** Wumbles who won't be getting through. */
  lost: number;
  triesLeft: number;
  triesMax: number;
  done: boolean;
  finishMs: number | null;
  points: number;
  gamePoints: number;
}

export interface CritterHostView {
  title: string;
  phase: CritterPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  levelName: string;
  brief: string;
  msLeft: number;
  stage: StageGroup[];
  players: CritterProgress[];
}
