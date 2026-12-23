import type { BoardsHostView, BoardsPlayerView } from '../boards';
import type { GameInfo } from '../protocol';

export const TILE_TILT: GameInfo = {
  id: 'tile-tilt',
  name: 'Tile Tilt',
  description: 'Tilt your phone to tip a big picture frame and slide your shell over all 25 panels. Each one flips to show part of a hidden picture. The farther you tip it, the faster it slides. First to flip them all wins.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: '30 seconds a round.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored as a race. Everyone gets the same
// picture and the same start; the server rolls every shell.

export const ROUND_MS = 30_000;
export const TICK_HZ = 30;

// ---- The board, in its own units (a 1000 × 1000 square) -----------------------------------

export const BOARD_SIZE = 1000;
/** The frame's inside, and its panels: GRID across and down. */
export const FRAME = { x: 80, y: 80, size: 840 };
export const GRID = 5;
export const TILE = FRAME.size / GRID;
export const SHELL_R = 54;
/** The frame tips toward how the phone's held, all the way over in about half a second; the shell slides as fast as it's tipped. */
export const TIP_SPEED = 2.2;
export const MAX_SPEED = 430;
/** As far as the frame tips, in degrees (for drawing). */
export const MAX_TIP = 15;
/** Tilt this small (0 to 1) counts as level, so a hand's tremble doesn't creep the shell about. */
export const DEAD_ZONE = 0.06;

export const PICTURES = ['sun', 'fish', 'rocket', 'flower', 'cat'] as const;
export type Picture = (typeof PICTURES)[number];

/** The round's picture, from its seed. */
export function pictureFor(seed: number): Picture {
  return PICTURES[seed % PICTURES.length];
}

export interface Shell {
  x: number;
  y: number;
  /** How far the frame's tipped now, each way -1 to 1. */
  tipX: number;
  tipY: number;
}

/** Tips the frame toward `tilt` (each way -1 to 1) for `dt` seconds, and slides the shell downhill. */
export function rollShell(s: Shell, tilt: { x: number; y: number }, dt: number) {
  const dead = (v: number) => (Math.abs(v) < DEAD_ZONE ? 0 : v);
  const over = Math.max(1, Math.hypot(tilt.x, tilt.y));
  const toward = (now: number, want: number) => now + Math.max(-TIP_SPEED * dt, Math.min(TIP_SPEED * dt, want - now));
  s.tipX = toward(s.tipX, dead(tilt.x) / over);
  s.tipY = toward(s.tipY, dead(tilt.y) / over);
  // The frame's sides hold it in.
  const lo = FRAME.x + SHELL_R;
  const hi = FRAME.x + FRAME.size - SHELL_R;
  s.x = Math.max(lo, Math.min(hi, s.x + s.tipX * MAX_SPEED * dt));
  s.y = Math.max(lo, Math.min(hi, s.y + s.tipY * MAX_SPEED * dt));
}

/** The tile under a point (row * GRID + col). */
export function tileAt(x: number, y: number) {
  const col = Math.max(0, Math.min(GRID - 1, Math.floor((x - FRAME.x) / TILE)));
  const row = Math.max(0, Math.min(GRID - 1, Math.floor((y - FRAME.y) / TILE)));
  return row * GRID + col;
}

// ---- Views ---------------------------------------------------------------------------------

/** One frame, as the TV draws it. */
export interface TiltBoardState {
  x: number;
  y: number;
  /** How far the frame's tipped, each way -1 to 1. */
  tipX: number;
  tipY: number;
  /** Which tiles are face up: a number per row, a bit per column. */
  flipped: number[];
}

/** What a player's phone gets. */
export interface TiltPlayerState {
  /** Tiles flipped, out of GRID × GRID. */
  flipped: number;
}

export interface TiltRound {
  picture: Picture;
}

export type TiltHostView = BoardsHostView<TiltBoardState, TiltRound>;
export type TiltPlayerView = BoardsPlayerView<TiltPlayerState>;

/** How the phone's tipped: each way -1 to 1 (x right, y toward the player). */
export type TiltInput = { type: 'tilt'; x: number; y: number };
