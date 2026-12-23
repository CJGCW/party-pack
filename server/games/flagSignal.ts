import { FLAGS, FLAG_SIGNAL, ROUND_MS, TICK_HZ, callsFor, type Call, type Flag, type FlagInput, type FlagState } from '../../shared/games/flagSignal';
import { BoardsGame } from './boards';
import type { GameContext, MiniGameDefinition } from './MiniGame';

export interface Signaller {
  calls: Call[];
  /** The call they're on, and how many have been judged. */
  call: number;
  open: boolean;
  raised: Flag | null;
  /** Calls got right. */
  cleared: number;
  out: FlagState['out'];
}

export function newSignaller(seed: number): Signaller {
  return { calls: callsFor(seed), call: -1, open: false, raised: null, cleared: 0, out: null };
}

/** Moves on to `ms` into the round, judging any call that's over. Returns true if they're out. */
export function stepSignaller(s: Signaller, ms: number): boolean {
  if (s.out) return true;
  for (;;) {
    const now = s.calls[s.call];
    // The call they're on has been judged once `cleared` has passed it.
    if (now && s.cleared === s.call) {
      if (ms < now.judge) break;
      if (s.raised !== now.flag) {
        s.out = s.raised ? 'wrong' : 'late';
        s.open = false;
        return true;
      }
      s.cleared++;
    }
    const next = s.calls[s.call + 1];
    if (!next || ms < next.start) break;
    s.call++;
    s.raised = null;
  }
  const call = s.calls[s.call];
  s.open = !!call && s.cleared === s.call && ms <= call.deadline;
  return false;
}

/** Raises a flag, tapped `tappedMs` into the round. Only once a call, and only while it's on. Returns whether it went up. */
export function raise(s: Signaller, flag: Flag, tappedMs: number): boolean {
  const call = s.calls[s.call];
  if (!call || s.out || s.raised || s.cleared !== s.call || tappedMs < call.start || tappedMs > call.deadline) return false;
  s.raised = flag;
  return true;
}

class FlagSignal extends BoardsGame<Signaller, FlagState, FlagState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'survival', tickHz: TICK_HZ, hostEveryTicks: 2, lastOneStanding: true });
  }

  protected newBoard(seed: number) {
    return newSignaller(seed);
  }

  protected stepBoard(s: Signaller, _dt: number, roundMs: number) {
    return stepSignaller(s, roundMs);
  }

  protected boardInput(s: Signaller, raw: unknown) {
    const input = raw as FlagInput;
    if (input.type !== 'raise' || !FLAGS.includes(input.flag) || this.phase !== 'play') return false;
    const now = Date.now();
    // How long ago it was tapped, by the phone's stamp; one that makes no sense counts as now.
    const ago = Number.isFinite(input.at) && input.at <= now + 50 && input.at >= now - 1_500 ? Math.max(0, now - input.at) : 0;
    // Everyone's judged on the tick, together, so this never puts anyone out by itself.
    return raise(s, input.flag, this.roundMs() - ago);
  }

  protected boardScore(s: Signaller) {
    return s.cleared;
  }

  protected hostState(s: Signaller): FlagState {
    return { call: s.call, open: s.open, raised: s.raised, out: s.out };
  }

  protected playerState(s: Signaller) {
    return this.hostState(s);
  }
}

export const flagSignal: MiniGameDefinition = {
  info: FLAG_SIGNAL,
  create: (ctx, _modeId, options) => new FlagSignal(ctx, options.puzzles),
};
