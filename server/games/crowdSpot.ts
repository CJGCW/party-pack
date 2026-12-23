import { CROWD_SPOT, FOUND_MS, MOST_MS, PAUSE_MS, ROUND_MS, START_MS, WRONG_MS, clockAt, crowdFor, type SpotInput, type SpotState } from '../../shared/games/crowdSpot';
import { BoardsGame } from './boards';
import type { GameContext, MiniGameDefinition } from './MiniGame';

interface Spotter extends SpotState {
  answer: number;
  people: number;
  /** The ones they've wrongly tapped in this crowd. */
  wrong: Set<number>;
}

class CrowdSpot extends BoardsGame<Spotter, SpotState, SpotState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'best', tickHz: 10, hostEveryTicks: 3 });
  }

  protected newBoard(seed: number): Spotter {
    const s: Spotter = { found: 0, left: START_MS, from: 0, answer: 0, people: 0, wrong: new Set() };
    this.nextCrowd(s, seed);
    return s;
  }

  private nextCrowd(s: Spotter, seed: number) {
    const crowd = crowdFor(seed, s.found);
    s.answer = crowd.answer;
    s.people = crowd.people.length;
    s.wrong.clear();
  }

  protected boardInput(s: Spotter, raw: unknown): 'ended' | boolean {
    const input = raw as SpotInput;
    const now = this.roundMs();
    // Not until the crowd's there, and only for the crowd they're on.
    if (this.phase !== 'play' || input.type !== 'tap' || input.crowd !== s.found || now < s.from) return false;
    if (!Number.isInteger(input.who) || input.who < 0 || input.who >= s.people || s.wrong.has(input.who)) return false;
    const left = clockAt(s, now);
    if (left <= 0) return 'ended';
    if (input.who === s.answer) {
      s.found++;
      s.left = Math.min(MOST_MS, left + FOUND_MS);
      s.from = now + PAUSE_MS;
      this.nextCrowd(s, this.seed);
      return true;
    }
    s.wrong.add(input.who);
    s.left = left - WRONG_MS;
    s.from = now;
    if (s.left > 0) return true;
    s.left = 0;
    return 'ended';
  }

  protected stepBoard(s: Spotter, _dt: number, roundMs: number) {
    if (clockAt(s, roundMs) > 0) return false;
    s.left = 0;
    return true;
  }

  protected boardScore(s: Spotter) {
    return s.found;
  }

  protected hostState({ found, left, from }: Spotter): SpotState {
    return { found, left, from };
  }

  protected playerState(s: Spotter): SpotState {
    return this.hostState(s);
  }
}

export const crowdSpot: MiniGameDefinition = {
  info: CROWD_SPOT,
  create: (ctx, _modeId, options) => new CrowdSpot(ctx, options.puzzles),
};
