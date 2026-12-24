import type { GameInfo, GiveUpView } from '../protocol';

export const MISSING_LINKS: GameInfo = {
  id: 'missing-links',
  name: 'Missing Links',
  description: 'Two teams fill in a chain where each word goes with the one above and the one below. Pick an end, get a letter, take a guess. Get it right and go again!',
  minPlayers: 2,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Seven words a chain, with the first and last to start you off.' }],
};

/** Words in a chain; all but the first and last start hidden. */
export const CHAIN_LENGTH = 7;

/** Called Pink and Blue on screen, as in Blockbusters. */
export type LinkTeam = 'pink' | 'blue';
export const TEAM_NAME: Record<LinkTeam, string> = { pink: 'PINK', blue: 'BLUE' };

/** Points for everyone on the team: for a word, for the last word of a chain, and for winning the chain (halved for a tie). */
export const WORD_POINTS = 100;
export const LAST_WORD_POINTS = 200;
export const CHAIN_POINTS = 400;

/**
 * 'pick': the team in control picks which end of the gap to work on, and gets a letter.
 * 'guess': anyone on that team types the word; their first answer counts.
 * 'result': right or wrong.
 * 'chainEnd': the whole chain, and who won it.
 */
export type LinksPhase = 'pick' | 'guess' | 'result' | 'chainEnd' | 'gameEnd';

export interface LinkWord {
  /** The letters showing so far, from the front (all of them once it's solved). How many more there are is never sent. */
  letters: string;
  /** 'given' for the first and last; 'nobody' if both teams missed it with all but one letter showing. */
  by: LinkTeam | 'given' | 'nobody' | null;
}

export interface LinksPlayerInfo {
  id: string;
  name: string;
  color: string;
  /** Null for someone who joined after the teams were made (they watch). */
  team: LinkTeam | null;
  score: number;
  gamePoints: number;
}

interface ViewBase {
  phase: LinksPhase;
  chainNumber: number;
  totalChains: number;
  words: LinkWord[];
  control: LinkTeam;
  /** Whose turn it is to pick for the team. */
  picker: { id: string; name: string } | null;
  /** The word being worked on. */
  current: number | null;
  /** At 'guess': this go came with no new letter, as only the word's last one is left. */
  lastLetter: boolean;
  /** At 'result': who answered (null if time ran out), what they said, and whether it was right. */
  guess: { name: string; text: string } | null;
  correct: boolean | null;
  /** What each team has earned from this chain so far. */
  chainPoints: Record<LinkTeam, number>;
  /** At 'chainEnd'. */
  winner: LinkTeam | 'tie' | null;
  msLeft: number;
}

export interface LinksHostView extends ViewBase {
  players: LinksPlayerInfo[];
}

export interface LinksPlayerView extends ViewBase, GiveUpView {
  myTeam: LinkTeam | null;
  isPicker: boolean;
  gamePoints: number;
  score: number;
}

export type LinksInput = { type: 'pick'; index: number } | { type: 'answer'; text: string };

/** The words that can be worked on: the top and bottom of the gap (one and the same for the last word). */
export function openEnds(words: Pick<LinkWord, 'by'>[]): number[] {
  const hidden = words.flatMap((w, i) => (w.by === null ? [i] : []));
  return hidden.length < 2 ? hidden : [hidden[0], hidden[hidden.length - 1]];
}
