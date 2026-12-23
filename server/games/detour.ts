import { DETOUR, FREEZE_MS, GRACE_MS, ROUND_MS, STAGE_PARCELS, WAIT_MS, canLink, parcelsFor, routeFor, stageFor, type DetourInput, type DetourState, type Parcel, type Stage } from '../../shared/games/detour';
import { BoardsGame } from './boards';
import type { GameContext, MiniGameDefinition } from './MiniGame';

interface Office extends DetourState {
  plan: Stage;
  parcels: Parcel[];
}

/** A link's taken as drawn when the phone says, as long as that's about now. */
const LATE_MS = 1_000;

class Detour extends BoardsGame<Office, DetourState, DetourState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'best', tickHz: 20, hostEveryTicks: 3 });
  }

  protected newBoard(seed: number): Office {
    const plan = stageFor(seed, 0);
    return { stage: 0, go: 0, from: WAIT_MS, home: 0, delivered: 0, lost: false, links: [...plan.links], plan, parcels: parcelsFor(seed, 0, 0) };
  }

  protected boardInput(o: Office, raw: unknown): boolean {
    const input = raw as DetourInput;
    const now = this.roundMs();
    if (this.phase !== 'play' || input.type !== 'link' || input.stage !== o.stage || !Number.isFinite(input.at)) return false;
    const link = { c: input.c, y1: input.y1, y2: input.y2, at: Math.max(now - LATE_MS, Math.min(now + LATE_MS, input.at)) };
    if (!canLink(o.links, link)) return true;
    o.links.push(link);
    return true;
  }

  protected stepBoard(o: Office, _dt: number, roundMs: number) {
    const routes = o.parcels.map((p) => routeFor(o.links, p.chute, o.plan.speed, o.from));
    const down = Math.max(...routes.map((r) => r.downAt));
    if (roundMs < down + GRACE_MS) return false;
    const right = routes.filter((r, i) => o.plan.vans[r.end] === o.parcels[i].stamp).length;
    o.home += right;
    o.delivered += right;
    o.lost = right < o.parcels.length;
    o.go++;
    if (o.home >= STAGE_PARCELS) {
      o.stage++;
      o.go = 0;
      o.home = 0;
      o.plan = stageFor(this.seed, o.stage);
      o.links = [...o.plan.links];
    }
    o.parcels = parcelsFor(this.seed, o.stage, o.go);
    o.from = roundMs + WAIT_MS + (o.lost ? FREEZE_MS : 0) + (o.go === 0 ? 700 : 0);
    return false;
  }

  protected boardScore(o: Office) {
    return o.delivered;
  }

  protected hostState({ stage, go, from, home, delivered, links, lost }: Office): DetourState {
    return { stage, go, from, home, delivered, links, lost };
  }

  protected playerState(o: Office) {
    return this.hostState(o);
  }
}

export const detour: MiniGameDefinition = {
  info: DETOUR,
  create: (ctx, _modeId, options) => new Detour(ctx, options.puzzles),
};
