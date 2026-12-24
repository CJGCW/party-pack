import type { GameInfo, GiveUpView } from '../protocol';
import type { WordDefinition } from './wordleRace';

export const CONUNDRUM: GameInfo = {
  id: 'conundrum',
  name: 'Conundrum',
  description: 'Nine scrambled letters, one nine-letter word, 30 seconds. Buzz in when you see it and spell it out. Get it wrong and you’re out!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: '30 seconds per conundrum.' }],
};

export const CONUNDRUM_LETTERS = 9;

/**
 * 'ready': the letters are face down.
 * 'solve': they're showing and the clock's running: first to buzz stops it.
 * 'buzzed': the clock's stopped while that player spells the word.
 * 'reveal': the word, what it means and who got it.
 * 'gameEnd': round scores.
 */
export type ConundrumPhase = 'ready' | 'solve' | 'buzzed' | 'reveal' | 'gameEnd';

export interface ConundrumGuess {
  playerId: string;
  name: string;
  /** What they spelt ('' if they ran out of time). */
  text: string;
  correct: boolean;
}

export interface ConundrumAnswer {
  word: string;
  definition: WordDefinition | null;
}

export interface ConundrumHostPlayer {
  id: string;
  name: string;
  color: string;
  score: number;
  gamePoints: number;
  /** Got it wrong or gave up: no more buzzing this time. */
  out: boolean;
}

export interface ConundrumHostView {
  phase: ConundrumPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  /** The scramble ('' until it's shown). */
  letters: string;
  msLeft: number;
  /** What's left on the 30 second clock, which stops while someone answers, and its full length. */
  clockLeft: number;
  clockMs: number;
  buzzerId: string | null;
  lastGuess: ConundrumGuess | null;
  players: ConundrumHostPlayer[];
  /** At the reveal. */
  answer: ConundrumAnswer | null;
  solvedBy: string | null;
  /** What solving it earned. */
  points: number;
}

export interface ConundrumPlayerView extends GiveUpView {
  phase: ConundrumPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  letters: string;
  msLeft: number;
  canBuzz: boolean;
  /** This player buzzed, and is spelling the word. */
  answering: boolean;
  out: boolean;
  buzzerName: string | null;
  lastGuess: ConundrumGuess | null;
  answer: ConundrumAnswer | null;
  solvedByName: string | null;
  /** What this player earned for this one. */
  points: number;
  gamePoints: number;
  score: number;
}

export type ConundrumInput = { type: 'buzz' } | { type: 'answer'; word: string };
