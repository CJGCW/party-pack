import { EXTERNAL, TICKET_STEP, WIN_POINTS_PER_PUZZLE, handOutResult, type ExternalInput, type ExternalPlayerView, type ExternalView } from '../../shared/games/external';
import { awayPot } from '../../shared/tickets/tickets';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';

/**
 * A game played away from the app: it shows what to play, until the VIP marks it finished and says
 * how it ended: who won (the rest lost), everyone won, everyone lost, or a draw. With tickets on,
 * they hand those out instead, and that says how it ended.
 */
class External implements MiniGame {
  private readonly startedAt = Date.now();
  private finished = false;

  constructor(
    private readonly ctx: GameContext,
    private readonly name: string,
    /** What each winner scores: a full round's worth. */
    private readonly winPoints: number,
    /** Tickets to hand out, if they're on. */
    private readonly tickets?: number,
  ) {}

  start() {
    this.syncHost();
    for (const p of this.ctx.players()) this.syncPlayer(p.id);
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as ExternalInput;
    if (!input || this.finished) return;
    const players = this.ctx.players();
    if (!players.find((p) => p.id === playerId)?.isVip) return;
    const here = players.filter((p) => p.connected).map((p) => p.id);
    if (input.type === 'handOut') return this.handOut(here, input);
    if (input.type !== 'finish' || this.tickets) return;
    const picked = new Set(Array.isArray(input.winners) ? input.winners.map(String) : []);
    const outcome = input.outcome ?? (picked.size ? 'winners' : 'draw');
    let winners: string[];
    let losers: string[];
    if (outcome === 'all-won') [winners, losers] = [here, []];
    else if (outcome === 'all-lost') [winners, losers] = [[], here];
    else if (outcome === 'draw') [winners, losers] = [[], []];
    else if (outcome === 'winners') {
      winners = here.filter((id) => picked.has(id));
      if (!winners.length) return;
      losers = here.filter((id) => !picked.has(id));
    } else return;
    this.finished = true;
    // Winners score a full round's worth; losing or drawing scores nothing.
    for (const id of winners) this.ctx.addScore(id, this.winPoints);
    this.ctx.setRoundResult?.({ winners, losers });
    this.ctx.finish();
  }

  private handOut(here: string[], input: Extract<ExternalInput, { type: 'handOut' }>) {
    const most = this.tickets;
    if (!most || !input.tickets) return;
    const tickets = Object.fromEntries(here.map((id) => [id, Number(input.tickets[id] ?? 0)]));
    const amounts = Object.values(tickets);
    if (amounts.some((n) => !Number.isInteger(n / TICKET_STEP) || n < 0 || n > most)) return;
    // Split, it all goes; co-op, everyone has their own.
    const coop = input.coop === true;
    if (!coop && amounts.reduce((a, b) => a + b, 0) !== most) return;
    this.finished = true;
    const { points, winners, losers } = handOutResult(tickets, coop, this.winPoints);
    for (const id of here) if (points[id]) this.ctx.addScore(id, points[id]);
    this.ctx.puzzleOver?.(here.map((id) => ({ id, tickets: tickets[id], did: { amount: tickets[id], of: 'tickets' } })));
    this.ctx.setRoundResult?.({ winners, losers });
    this.ctx.finish();
  }

  private view(): ExternalView {
    return {
      name: this.name,
      elapsedMs: Date.now() - this.startedAt,
      vipName: this.ctx.players().find((p) => p.isVip)?.name ?? '',
    };
  }

  syncHost() {
    this.ctx.sendHost(this.view());
  }

  syncPlayer(playerId: string) {
    const isVip = !!this.ctx.players().find((p) => p.id === playerId)?.isVip;
    const players = this.ctx
      .players()
      .map((p, seat) => ({ ...p, seat }))
      .filter((p) => p.connected)
      .map(({ id, name, color, seat, isVip: vip }) => ({ id, name, color, seat, vip }))
      // Handing out tickets starts with the VIP.
      .sort((a, b) => (this.tickets ? Number(b.vip) - Number(a.vip) : 0))
      .map(({ vip: _, ...p }) => p);
    const view: ExternalPlayerView = { ...this.view(), isVip, players, winPoints: this.winPoints, tickets: this.tickets };
    this.ctx.sendPlayer(playerId, view);
  }

  dispose() {}
}

/** Not in GAMES (it's not a slice of its own): each external game the VIP lists is one. */
export const external: MiniGameDefinition = {
  info: EXTERNAL,
  create: (ctx, _modeId, options) => new External(ctx, options.externalGame ?? EXTERNAL.name, WIN_POINTS_PER_PUZZLE * options.puzzles, options.tickets ? awayPot() : undefined),
};
