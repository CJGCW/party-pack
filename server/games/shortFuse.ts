import { FUSE_MS, GRACE_MS, ROUND_MS, SHORT_FUSE, arrivalsFor, type Arrival, type FuseInput, type FuseState } from '../../shared/games/shortFuse';
import { BoardsGame } from './boards';
import type { GameContext, MiniGameDefinition } from './MiniGame';

interface Yard extends FuseState {
  arrivals: Arrival[];
  /** How many have arrived so far. */
  arrived: number;
}

class ShortFuse extends BoardsGame<Yard, FuseState, FuseState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'best', tickHz: 10, hostEveryTicks: 2 });
  }

  protected newBoard(seed: number): Yard {
    return { w: 0, b: 0, waiting: [], bang: null, arrivals: arrivalsFor(seed), arrived: 0 };
  }

  private arrive(y: Yard, ms: number) {
    while (y.arrived < y.arrivals.length && y.arrivals[y.arrived].at <= ms) y.waiting.push(y.arrivals[y.arrived++].id);
  }

  protected boardInput(y: Yard, raw: unknown): 'ended' | boolean {
    const input = raw as FuseInput;
    if (this.phase !== 'play' || input.type !== 'sort' || (input.room !== 'w' && input.room !== 'b')) return false;
    // A phone can be a touch ahead of the last tick.
    this.arrive(y, this.roundMs() + GRACE_MS);
    if (!y.waiting.includes(input.id)) return false;
    if (y.arrivals[input.id].kind !== input.room) {
      y.bang = input.id;
      return 'ended';
    }
    y.waiting = y.waiting.filter((id) => id !== input.id);
    y[input.room]++;
    return true;
  }

  protected stepBoard(y: Yard, _dt: number, roundMs: number) {
    this.arrive(y, roundMs);
    const late = y.waiting.find((id) => roundMs > y.arrivals[id].at + FUSE_MS + GRACE_MS);
    if (late === undefined) return false;
    y.bang = late;
    return true;
  }

  protected boardScore(y: Yard) {
    return y.w + y.b;
  }

  protected hostState({ w, b, waiting, bang }: Yard): FuseState {
    return { w, b, waiting: [...waiting], bang };
  }

  protected playerState(y: Yard) {
    return this.hostState(y);
  }
}

export const shortFuse: MiniGameDefinition = {
  info: SHORT_FUSE,
  create: (ctx, _modeId, options) => new ShortFuse(ctx, options.puzzles),
};
