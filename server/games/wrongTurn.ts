import {
  CAUGHT_MS,
  LAST_CALL_MS,
  POUNCE,
  QUICK_SIZE,
  ROUND_MS,
  SIZES,
  SPEED,
  TICK_HZ,
  WAYS,
  WRONG_TURN,
  lengthOf,
  makeMaze,
  type Doing,
  type Maze,
  type RunnerView,
  type TurnInput,
  type TurnPlayerState,
  type TurnWorld,
  type Way,
} from '../../shared/games/wrongTurn';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

/** The most to move on by in one tick, in seconds: a longer stall is skipped, not caught up. */
const MOST_DT = 0.5;
/** A score's this much for getting along the way, and the rest for how soon they're out. */
const WAY_WORTH = 40;

export interface Runner {
  playerId: string;
  /** The junction they're on the way to; past the last, the way out. */
  junction: number;
  /** The wrong way they've gone down, or null while they're on the right path. */
  wrong: Way | null;
  /** How far along that they are, in cells. */
  s: number;
  pick: Way | null;
  caughtUntil: number | null;
  falls: number;
  /** The most junctions they've got past. */
  best: number;
  outMs: number | null;
}

export interface Race {
  seed: number;
  size: { junctions: number; triples: number };
  maze: Maze;
  runners: Runner[];
  movedTo: number;
}

export function newRace(seed: number, size: { junctions: number; triples: number }, playerIds: string[]): Race {
  return {
    seed,
    size,
    maze: makeMaze(seed, size),
    runners: playerIds.map((playerId) => ({ playerId, junction: 0, wrong: null, s: 0, pick: null, caughtUntil: null, falls: 0, best: 0, outMs: null })),
    movedTo: 0,
  };
}

const pathOf = (race: Race, r: Runner) => (r.wrong ? race.maze.junctions[r.junction].wrong[r.wrong]!.path : race.maze.legs[r.junction]);

/** Moves someone on by `dt` seconds, to `ms` into the round. */
function run(race: Race, r: Runner, dt: number, ms: number) {
  let left = dt;
  if (r.outMs !== null) return;
  if (r.caughtUntil !== null) {
    if (ms < r.caughtUntil) return;
    left = Math.min(left, (ms - r.caughtUntil) / 1000);
    Object.assign(r, { junction: 0, wrong: null, s: 0, pick: null, caughtUntil: null });
  }
  while (left > 0) {
    const end = lengthOf(pathOf(race, r)) - (r.wrong ? POUNCE : 0);
    const need = (end - r.s) / SPEED;
    if (need > left) {
      r.s += left * SPEED;
      return;
    }
    left -= Math.max(0, need);
    r.s = end;
    const at = ms - left * 1000;
    if (r.wrong) {
      r.falls++;
      r.caughtUntil = at + CAUGHT_MS;
      return;
    }
    if (r.junction === race.maze.junctions.length) {
      r.outMs = Math.round(at);
      return;
    }
    // At a junction: off the way they've picked, or they stand there till they do.
    if (!r.pick) return;
    if (r.pick === race.maze.junctions[r.junction].right) {
      r.junction++;
      r.best = Math.max(r.best, r.junction);
    } else r.wrong = r.pick;
    r.pick = null;
    r.s = 0;
  }
}

/** Moves everyone on by `dt` seconds, to `ms` into the round. */
export function step(race: Race, dt: number, ms: number) {
  for (const r of race.runners) run(race, r, dt, ms);
}

/** A pick on the phone. */
export function pick(race: Race, r: Runner | undefined, input: TurnInput): boolean {
  if (!r || input.type !== 'go' || !WAYS.includes(input.way) || r.outMs !== null || r.caughtUntil !== null) return false;
  // (Down a wrong way there's nothing left to choose, but it mustn't give that away.)
  if (r.wrong) return false;
  if (!race.maze.junctions[r.junction]?.ways.includes(input.way)) return false;
  r.pick = input.way;
  return true;
}

/** When the last call's up, or null while nobody's out. */
export function lastCall(race: Race) {
  const first = Math.min(...race.runners.map((r) => r.outMs ?? Infinity));
  return first === Infinity ? null : first + LAST_CALL_MS;
}

class WrongTurnGame extends ArenaGame<Race, TurnWorld, TurnPlayerState> {
  constructor(ctx: GameContext, private readonly modeId: string) {
    super(ctx, modeId === 'quick' ? 1 : SIZES.length, { roundMs: ROUND_MS, scoring: 'best', tickHz: TICK_HZ, hostEveryTicks: 2 });
  }

  protected newWorld(seed: number, playerIds: string[]) {
    return newRace(seed, this.modeId === 'quick' ? QUICK_SIZE : SIZES[this.puzzleIndex], playerIds);
  }

  protected stepWorld(race: Race, _dt: number, roundMs: number) {
    // By the clock: timers run late (on Windows, 30 a second is more like 25).
    step(race, Math.min(MOST_DT, (roundMs - race.movedTo) / 1000), roundMs);
    race.movedTo = roundMs;
    return race.runners.filter((r) => r.outMs !== null).map((r) => r.playerId);
  }

  protected finished(race: Race) {
    const end = lastCall(race);
    return end !== null && this.roundMs() >= end;
  }

  protected worldInput(race: Race, playerId: string, input: unknown) {
    return pick(race, race.runners.find((r) => r.playerId === playerId), input as TurnInput);
  }

  /** Out of 100: some for the junctions they got past, and the rest for getting out, and how soon. */
  protected score(race: Race, playerId: string) {
    const r = race.runners.find((o) => o.playerId === playerId);
    if (!r) return 0;
    if (r.outMs === null) return Math.round((r.best / (race.size.junctions + 1)) * WAY_WORTH);
    return Math.round(WAY_WORTH + (100 - WAY_WORTH) * Math.max(0, 1 - r.outMs / ROUND_MS));
  }

  protected get ticketParts() {
    return this.totalPuzzles;
  }

  private doing(race: Race, r: Runner): Doing {
    if (r.outMs !== null) return 'out';
    if (r.caughtUntil !== null) return 'caught';
    return !r.wrong && !r.pick && r.junction < race.size.junctions && r.s >= lengthOf(pathOf(race, r)) - 0.001 ? 'wait' : 'run';
  }

  private lastCallMs(race: Race) {
    const end = lastCall(race);
    // (Once the round's over there's nothing to count down.)
    return end === null || this.phase !== 'play' ? null : Math.max(0, Math.round(end - this.roundMs()));
  }

  protected hostState(race: Race): TurnWorld {
    return {
      junctions: race.size.junctions,
      runners: race.runners.map((r): TurnWorld['runners'][number] => {
        const p = this.ctx.players().find((o) => o.id === r.playerId);
        const doing = this.doing(race, r);
        // Down a wrong way they look just like they're on the way to the next junction, till they aren't.
        const [junction, length] = r.wrong ? [r.junction + 1, lengthOf(race.maze.legs[r.junction + 1])] : [r.junction, lengthOf(pathOf(race, r))];
        return {
          playerId: r.playerId,
          junction,
          along: Math.min(1, r.s / length),
          doing,
          monster: doing === 'caught' ? race.maze.junctions[r.junction].wrong[r.wrong!]!.monster : null,
          best: r.best,
          falls: r.falls,
          outMs: r.outMs,
          color: p?.color ?? '#ffffff',
          name: p?.name ?? '',
        } satisfies RunnerView & { color: string; name: string };
      }),
      lastCallMs: this.lastCallMs(race),
    };
  }

  protected playerState(race: Race, playerId: string): TurnPlayerState {
    const r = race.runners.find((o) => o.playerId === playerId) ?? race.runners[0];
    return {
      seed: race.seed,
      size: race.size,
      junction: r.junction,
      wrong: r.wrong,
      s: Math.round(r.s * 1000) / 1000,
      doing: this.doing(race, r),
      pick: r.pick,
      falls: r.falls,
      best: r.best,
      outMs: r.outMs,
      place: 1 + race.runners.filter((o) => (o.outMs ?? Infinity) < (r.outMs ?? Infinity)).length,
      lastCallMs: this.lastCallMs(race),
    };
  }
}

export const wrongTurn: MiniGameDefinition = {
  info: WRONG_TURN,
  create: (ctx, modeId) => new WrongTurnGame(ctx, modeId),
};
