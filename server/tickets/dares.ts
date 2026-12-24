import { existsSync, readFileSync } from 'node:fs';
import { ROUND_MS as CAVE_MS } from '../../shared/games/caveFlyer';
import { ROUND_MS as TEMPEST_MS } from '../../shared/games/tempestRun';
import type { Dare } from '../../shared/tickets/gambles';
import { dares } from '../../shared/tickets/odds';
import { potOf } from '../../shared/tickets/tickets';
import type { MiniGame, MiniGameDefinition } from '../games/MiniGame';
import { findGame } from '../games/index';
import { RESULTS_FILE, type ResultRecord } from '../saves';
import { nameKey } from './ledger';

// The Queen's Dare: one of our own games, alone, against a score worked out from that player's own
// results. Only the games that play the same alone as against others, in modes where that's so.

interface DareGame {
  id: string;
  mode: string;
  /** Goes by seconds lasted, up to this many (then the round's over). */
  seconds?: number;
}
export const DARE_GAMES: DareGame[] = [
  { id: 'stacker', mode: 'standard' },
  { id: 'sky-hop', mode: 'standard' },
  { id: 'road-hop', mode: 'standard' },
  { id: 'head-ball', mode: 'standard' },
  { id: 'brick-bash', mode: 'standard' },
  { id: 'pop-chain', mode: 'standard' },
  { id: 'cave-flyer', mode: 'standard', seconds: CAVE_MS / 1000 },
  { id: 'tempest-run', mode: 'standard', seconds: TEMPEST_MS / 1000 },
  { id: 'short-fuse', mode: 'standard' },
  { id: 'poppit', mode: 'standard' },
  { id: 'gem-rush', mode: 'score' },
  { id: 'blackout', mode: 'standard' },
];

export interface DareOffer {
  game: DareGame;
  def: MiniGameDefinition;
  name: string;
  unit: string;
  dares: Dare[];
}

/** Everyone's results, oldest first (a line that can't be read is passed over). */
export function readResults(file = RESULTS_FILE): ResultRecord[] {
  if (!existsSync(file)) return [];
  try {
    return readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line) => {
        try {
          const r = line.trim() ? (JSON.parse(line) as ResultRecord) : null;
          return r && typeof r.player === 'string' && Number.isFinite(r.raw) ? [r] : [];
        } catch {
          return [];
        }
      });
  } catch (err) {
    console.warn(`[tickets] Couldn't read ${file}, so there are no dares:`, err);
    return [];
  }
}

/** Every game the Queen could dare this player on. */
export function daresFor(player: string, results = readResults()): DareOffer[] {
  const theirs = results.filter((r) => nameKey(r.player) === nameKey(player));
  return DARE_GAMES.flatMap((game) => {
    const def = findGame(game.id);
    if (!def) return [];
    const { name } = def.info;
    const three = dares(theirs.filter((r) => r.game === name && r.mode === game.mode).map((r) => r.raw));
    // (Nobody can last longer than the round.)
    if (!three || (game.seconds && three.some((d) => d.target > game.seconds!))) return [];
    const unit = game.seconds ? 'seconds' : (potOf(game.id).unit ?? 'points').split(' ')[0];
    return [{ game, def, name, unit, dares: three }];
  });
}

/** How they're doing, in the same count as `raw`, from what the TV's being sent. */
function countFrom(game: DareGame, view: unknown): number | null {
  const v = view as { phase: string; roundMs?: number; boards?: { boardScore?: number; endedAtMs?: number | null; state?: { total?: number } }[] };
  const board = v.boards?.[0];
  if (!board) return null;
  if (game.seconds) return v.phase === 'play' ? Math.round((board.endedAtMs ?? v.roundMs ?? 0) / 1000) : null;
  // (Pop Chain's total goes up as its chain starts: it isn't said until it's been seen.)
  if (game.id === 'pop-chain') return v.phase === 'fly' ? null : (board.state?.total ?? 0);
  return board.boardScore ?? 0;
}

interface DareRun {
  playerId: string;
  offer: DareOffer;
  target: number;
  players: () => { id: string; name: string; color: string; score: number; connected: boolean; isVip: boolean }[];
  sendHost(view: object, now: number): void;
  sendPlayer(view: object): void;
  /** They've got there, or the puzzle's over and they haven't. */
  over(reached: number, made: boolean): void;
}

/** One puzzle of the real game, with only them in it. Nothing that happens in it counts for anything else. */
export function playDare({ playerId, offer, target, players, sendHost, sendPlayer, over }: DareRun): MiniGame {
  let now = 0;
  let done = false;
  const end = (reached: number) => {
    if (done) return;
    done = true;
    // (Not from inside the game's own step.)
    queueMicrotask(() => over(reached, reached >= target));
  };
  const count = (n: number | null) => {
    if (n === null || done) return;
    now = Math.max(now, n);
    if (now >= target) end(now);
  };
  return offer.def.create(
    {
      players: () => players().filter((p) => p.id === playerId),
      sendHost: (view) => {
        count(countFrom(offer.game, view));
        sendHost({ ...(view as object), asGame: offer.game.id }, now);
      },
      sendPlayer: (_id, view) => sendPlayer({ ...(view as object), asGame: offer.game.id }),
      addScore: () => {},
      puzzleOver: (results) => {
        const r = results.find((o) => o.id === playerId);
        end(Math.max(now, r?.did?.amount ?? (game(offer).seconds ? Math.round((r?.lastedMs ?? 0) / 1000) : (r?.score ?? 0))));
      },
      finish: () => end(now),
      showingQuestion: () => {},
    },
    offer.game.mode,
    { puzzles: 1 },
  );
}
const game = (offer: DareOffer) => offer.game;
