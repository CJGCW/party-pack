import type { Reply, ShownAnswer } from '../everyoneAnswers';
import type { GameInfo, GiveUpView } from '../protocol';
import type { WordDefinition } from './wordleRace';

export const CONUNDRUM: GameInfo = {
  id: 'conundrum',
  name: 'Conundrum',
  description: 'Nine scrambled letters, one nine-letter word, 30 seconds. Buzz in when you see it and spell it out. Everyone else can answer then too, or wait. Get it wrong and you could be out!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: '30 seconds per conundrum.' }],
};

export const CONUNDRUM_LETTERS = 9;

/**
 * 'ready': the letters are face down.
 * 'solve': they're showing and the clock's running: first to buzz stops it.
 * 'buzzed': the clock's stopped while that player spells the word, and anyone else who wants to.
 * 'reveal': the word, what it means and who got it.
 * 'gameEnd': round scores.
 */
export type ConundrumPhase = 'ready' | 'solve' | 'buzzed' | 'reveal' | 'gameEnd';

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
  /** While someone's buzzed in: what this player's doing (null if they're out). */
  reply: Reply | null;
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
  /** The latest answers, once they're all in: the buzzer's first. Empty while there's a buzz to answer. */
  answers: ShownAnswer[];
  players: ConundrumHostPlayer[];
  /** At the reveal. */
  answer: ConundrumAnswer | null;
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
  answers: ShownAnswer[];
  /** Someone else has buzzed: this player can answer as well, or wait, and this is what they're doing. */
  reply: Reply | null;
  /** What they've answered so far. */
  myAnswer: string;
  /** Tickets are on, so that's what they're answering for. */
  tickets: boolean;
  answer: ConundrumAnswer | null;
  /** What this player earned for this one. */
  points: number;
  gamePoints: number;
  score: number;
}

export type ConundrumInput = { type: 'buzz' } | { type: 'answer'; word: string } | { type: 'wait' } | { type: 'think' };
