import type { GameInfo } from '../protocol';

export const CASE_CLOSED: GameInfo = {
  id: 'case-closed',
  name: 'Case Closed',
  description: 'One case is kept for everyone. Take turns opening the rest to find out what it can’t be, and every so often the Banker makes an offer. Deal, or no deal? Most money wins!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: '26 cases, from a cent to a million. One long game, however many puzzles a round has.' }],
};

/** What's in the cases, in cents, lowest first. */
export const AMOUNTS = [0.01, 1, 5, 10, 25, 50, 75, 100, 200, 300, 400, 500, 750, 1_000, 5_000, 10_000, 25_000, 50_000, 75_000, 100_000, 200_000, 300_000, 400_000, 500_000, 750_000, 1_000_000].map((d) => Math.round(d * 100));
export const CASES = AMOUNTS.length;
/** Cases opened before each of the Banker's offers. The last leaves just the kept case and one more. */
export const OPENINGS = [6, 5, 4, 3, 2, 1, 1, 1, 1];

export function money(cents: number) {
  const whole = cents % 100 === 0;
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/**
 * 'choose': someone picks the case that's kept for everyone.
 * 'pick': whoever's turn it is picks a case to open.
 * 'opening' and 'opened': it opens (what's in it isn't sent until 'opened').
 * 'call': the Banker's phone rings.
 * 'offer': everyone still in decides for themselves.
 * 'swap': with one other case left, everyone still in keeps ours or takes that.
 * 'decided': what everyone did, for either.
 * 'final' and 'reveal': the last cases open, and everyone's money.
 */
export type CasePhase = 'choose' | 'pick' | 'opening' | 'opened' | 'call' | 'offer' | 'swap' | 'decided' | 'final' | 'reveal';

/** 'deal'/'no': an offer. 'keep'/'swap': the last choice. */
export type CaseChoice = 'deal' | 'no' | 'keep' | 'swap';

export interface CasePlayer {
  id: string;
  name: string;
  color: string;
  /** False for someone who joined after the start (they watch). */
  playing: boolean;
  /** What they took, or at 'reveal' what they ended up with; null while they're still in. */
  cents: number | null;
  /** The offer they took came after this many rounds. */
  dealtRound: number | null;
  /** At 'offer' and 'swap': they've decided (what, isn't said until everyone has). */
  answered: boolean;
  /** At 'decided': what they did. */
  choice: CaseChoice | null;
  swapped: boolean;
  /** At 'reveal'. */
  points: number;
  winner: boolean;
}

interface ViewBase {
  phase: CasePhase;
  /** Which round of openings, from 1. */
  round: number;
  /** Cases to open before the next offer, counting this one. */
  toOpen: number;
  /** The case kept for everyone, by number. */
  ours: number | null;
  /** Cases opened, by number, with what was in them. */
  opened: { number: number; cents: number }[];
  /** The case being opened. */
  current: number | null;
  /** Whose turn it is to pick a case. */
  turn: { id: string; name: string } | null;
  offer: number | null;
  /** Offers before this one. */
  pastOffers: number[];
  players: CasePlayer[];
  /** At 'reveal': what was in ours, and in the last one if it got that far. */
  oursCents: number | null;
  other: { number: number; cents: number | null } | null;
  msLeft: number;
}

export type CaseHostView = ViewBase;
export interface CasePlayerView extends ViewBase {
  myId: string;
  myTurn: boolean;
  /** You're still in and have this to answer. */
  canChoose: boolean;
  myChoice: CaseChoice | null;
  score: number;
}

export type CaseInput = { type: 'case'; number: number } | { type: 'choice'; choice: CaseChoice };
