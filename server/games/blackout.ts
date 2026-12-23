import { BLACKOUT, ROUND_MS, SIZE, buildingFor, buildingPoints, tap, type BlackoutInput, type BlackoutState } from '../../shared/games/blackout';
import { BoardsGame } from './boards';
import type { GameContext, MiniGameDefinition } from './MiniGame';

interface Block extends BlackoutState {
  points: number;
}

class Blackout extends BoardsGame<Block, BlackoutState, BlackoutState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'best', tickHz: 0 });
  }

  protected newBoard(seed: number): Block {
    const { lights, fewest } = buildingFor(seed, 0);
    return { building: 0, lights, taps: 0, fewest, last: 0, points: 0 };
  }

  protected boardInput(b: Block, raw: unknown): boolean {
    const input = raw as BlackoutInput;
    if (this.phase !== 'play' || input.building !== b.building) return false;
    if (input.type === 'restart') {
      b.lights = buildingFor(this.seed, b.building).lights;
      b.taps = 0;
      return true;
    }
    if (input.type !== 'tap' || !Number.isInteger(input.window) || input.window < 0 || input.window >= SIZE * SIZE) return false;
    b.lights = tap(b.lights, input.window);
    b.taps++;
    if (b.lights === 0) {
      b.last = buildingPoints(b.taps, b.fewest);
      b.points += b.last;
      b.building++;
      b.taps = 0;
      ({ lights: b.lights, fewest: b.fewest } = buildingFor(this.seed, b.building));
    }
    return true;
  }

  protected boardScore(b: Block) {
    return b.points;
  }

  protected hostState({ building, lights, taps, fewest, last }: Block): BlackoutState {
    return { building, lights, taps, fewest, last };
  }

  protected playerState(b: Block) {
    return this.hostState(b);
  }
}

export const blackout: MiniGameDefinition = {
  info: BLACKOUT,
  create: (ctx, _modeId, options) => new Blackout(ctx, options.puzzles),
};
