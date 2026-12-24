import type { GameInfo, WheelEntry } from '../protocol';

// Games played away from the app (board games, cards, anything): set ahead of time in
// party-pack.config.json (see server/config.ts), and the VIP can change them in the lobby,
// they get a wheel of their own (the loser of each round picks which wheel to spin), and when one comes up the app waits until the VIP marks
// it finished, tapping who won. Each winner scores a full round's points (see WIN_POINTS_PER_PUZZLE).

export const EXTERNAL: GameInfo = {
  id: 'external',
  name: 'Other game',
  description: 'A game played away from the app. The app waits until the VIP marks it finished.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Play it, then the VIP taps Finished.' }],
};

/** A winner scores this for each puzzle a round has: as much as an app game's best player can get in a round. */
export const WIN_POINTS_PER_PUZZLE = 1_000;

export const MAX_EXTERNAL_GAMES = 40;
export const MAX_EXTERNAL_NAME = 40;

/** The VIP's list, as typed: names separated by commas or new lines (blanks and repeats dropped). */
export function parseExternalGames(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of String(text ?? '').split(/[,\n]/)) {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_EXTERNAL_NAME).trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    names.push(name);
    if (names.length >= MAX_EXTERNAL_GAMES) break;
  }
  return names;
}

/** An external game's slice on the wheel. */
export function externalEntry(name: string): WheelEntry {
  return { id: `${EXTERNAL.id}:${name.toLowerCase()}`, gameId: EXTERNAL.id, modeId: 'standard', label: name };
}

export interface ExternalView {
  name: string;
  /** How long it's been going. */
  elapsedMs: number;
  /** Who can mark it finished. */
  vipName: string;
}

export interface ExternalPlayerView extends ExternalView {
  isVip: boolean;
  /** Everyone who can win (players still here), for the VIP's winner buttons. */
  players: { id: string; name: string; color: string; seat: number }[];
  /** What a win is worth. */
  winPoints: number;
  /** Tickets are on: how many the VIP hands out, instead of saying who won. */
  tickets?: number;
}

/**
 * How it ended: `winners` (those picked win, everyone else loses), everyone won, everyone lost,
 * or a draw (nobody wins or loses).
 */
export type ExternalOutcome = 'winners' | 'all-won' | 'all-lost' | 'draw';

/** The VIP marks it finished, with how it ended (and, for `winners`, who won). */
export type ExternalInput = { type: 'finish'; outcome?: ExternalOutcome; winners: string[] } | { type: 'handOut'; coop: boolean; tickets: Record<string, number> };

/** Tickets are handed out in these. */
export const TICKET_STEP = 5;

/** What the hand-out starts at: co-op, all of it each; split, as even as fives allow, with any over to the first (the VIP). */
export function startingSplit(total: number, players: number, coop: boolean): number[] {
  if (coop) return Array.from({ length: players }, () => total);
  const steps = Math.round(total / TICKET_STEP);
  return Array.from({ length: players }, (_, i) => (Math.floor(steps / players) + (i < steps % players ? 1 : 0)) * TICKET_STEP);
}

/** What tickets handed out come to: points (the most scores a full round's worth, the rest in proportion), and who won and lost. */
export function handOutResult(tickets: Record<string, number>, coop: boolean, winPoints: number) {
  const ids = Object.keys(tickets);
  const most = Math.max(0, ...Object.values(tickets));
  const fewest = Math.min(...Object.values(tickets));
  const points = Object.fromEntries(ids.map((id) => [id, most ? Math.round((winPoints * tickets[id]) / most / 10) * 10 : 0]));
  if (most > fewest) return { points, winners: ids.filter((id) => tickets[id] === most), losers: ids.filter((id) => tickets[id] === fewest) };
  // All the same: a draw, or in co-op everyone won (or, with nothing, lost).
  return { points, winners: coop && most ? ids : [], losers: coop && !most ? ids : [] };
}
