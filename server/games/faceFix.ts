import { FACE_FIX, FACES, FIX_MS, PASS, REVEAL_MS, matchScore, plainFace, readFace, targetFor, type Face, type FixAim, type FixBoardState, type FixInput, type FixPlayerState } from '../../shared/games/faceFix';
import { potOf } from '../../shared/tickets/tickets';
import type { GameContext, MiniGameDefinition } from './MiniGame';
import { VolleyGame } from './volleys';

export interface Fixer {
  points: number;
  face: Face | null;
  match: number | null;
  /** A face this round came out exactly right. */
  perfect: boolean;
}

class FaceFix extends VolleyGame<Fixer, FixBoardState, FixPlayerState, FixAim, { face: number }> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { volleys: FACES, aimMs: FIX_MS, freshAims: true });
  }

  protected newBoard(): Fixer {
    return { points: 0, face: null, match: null, perfect: false };
  }

  protected beforeVolley(f: Fixer) {
    f.face = f.match = null;
  }

  protected defaultAim(): FixAim {
    return { face: null };
  }

  protected readAim(raw: unknown): FixAim | null {
    const input = raw as FixInput;
    if ((input.type !== 'aim' && input.type !== 'fire') || !input.face) return null;
    const face = readFace(input.face);
    return face && { face };
  }

  protected shoot(shots: { board: Fixer; aim: FixAim }[]) {
    const target = targetFor(this.seed, this.volleyIndex);
    for (const { board, aim } of shots) {
      board.face = aim.face ?? plainFace();
      board.match = matchScore(board.face, target);
      // Not close enough doesn't count.
      if (board.match >= PASS) board.points += board.match;
      if (board.match >= 100) board.perfect = true;
    }
    return REVEAL_MS;
  }

  protected boardScore(f: Fixer) {
    return f.points;
  }

  /** A perfect face is a little extra, once a round. */
  protected ticketResult(f: Fixer) {
    return f.perfect ? { tickets: potOf(FACE_FIX.id).perfectBonus } : {};
  }

  protected hostState(f: Fixer, aim: FixAim): FixBoardState {
    const reveal = this.phase !== 'aim';
    return { done: aim.face !== null, face: reveal ? f.face : null, match: reveal ? f.match : null };
  }

  protected playerState(f: Fixer): FixPlayerState {
    return { face: this.volleyIndex, match: this.phase === 'aim' ? null : f.match };
  }

  protected roundState() {
    return { face: this.volleyIndex };
  }
}

export const faceFix: MiniGameDefinition = {
  info: FACE_FIX,
  create: (ctx, _modeId, options) => new FaceFix(ctx, options.puzzles),
};
