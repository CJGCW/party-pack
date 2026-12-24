import type { Reply, ShownAnswer } from '../everyoneAnswers';
import type { GameInfo, GiveUpView } from '../protocol';

export const TOSS_UP: GameInfo = {
  id: 'toss-up',
  name: 'Letter Drop',
  description: 'Letters appear one by one. Buzz in and solve the puzzle first! Once someone buzzes, everyone else can answer too, or wait for more letters.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Play', description: 'Every puzzle is worth 750 points.' }],
};

/** The puzzle board is 4 rows of 14 tiles. */
export const BOARD_ROWS = 4;
export const BOARD_COLS = 14;

/** Shown on the board in place of a letter that hasn't been revealed yet. */
export const HIDDEN = '_';

export type TossUpPhase = 'intro' | 'revealing' | 'buzzed' | 'solved' | 'unsolved' | 'gameEnd';

export interface TossUpPlayer {
  id: string;
  name: string;
  color: string;
  score: number;
  lockedOut: boolean;
  /** Points earned in this game so far. */
  gamePoints: number;
  /** While someone's buzzed in: what this player's doing (null if they're out). */
  reply: Reply | null;
}

export interface TossUpHostView {
  phase: TossUpPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  value: number;
  category: string;
  /**
   * Puzzle lines (not padded to the board). Letters not yet revealed are HIDDEN;
   * spaces and punctuation are shown as-is.
   */
  lines: string[];
  /** The player currently answering, during 'buzzed'. */
  buzzerId: string | null;
  /** Milliseconds left in the current phase (e.g. time to answer). */
  msLeft: number;
  /** The latest answers, once they're all in: the buzzer's first. Empty while there's a buzz to answer. */
  answers: ShownAnswer[];
  players: TossUpPlayer[];
}

export interface TossUpPlayerView extends GiveUpView {
  phase: TossUpPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  value: number;
  category: string;
  lines: string[];
  msLeft: number;
  score: number;
  gamePoints: number;
  canBuzz: boolean;
  /** This player is the one answering. */
  answering: boolean;
  lockedOut: boolean;
  buzzerName: string | null;
  answers: ShownAnswer[];
  /** Someone else has buzzed: this player can answer as well, or wait, and this is what they're doing. */
  reply: Reply | null;
  /** What they've answered so far. */
  myAnswer: string;
  /** What this player's answer just scored (0 until the answers are shown). */
  gotPoints: number;
  /** Tickets are on, so that's what they're answering for. */
  tickets: boolean;
}

export type TossUpInput = { type: 'buzz' } | { type: 'answer'; text: string } | { type: 'wait' } | { type: 'think' };

/** Compares answers on letters only, so spacing, punctuation and "&" vs "AND" don't matter. */
export function normalizeAnswer(text: string): string {
  return text
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^A-Z]/g, '');
}

/**
 * Wraps a puzzle into board lines of at most BOARD_COLS characters, breaking
 * between words. Returns null if it doesn't fit on the board.
 */
export function layoutPuzzle(text: string): string[] | null {
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    if (word.length > BOARD_COLS) return null;
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= BOARD_COLS) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines.length <= BOARD_ROWS ? lines : null;
}
