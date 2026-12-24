import {
  AMOUNTS,
  CASES,
  CASE_CLOSED,
  OPENINGS,
  type CaseChoice,
  type CaseHostView,
  type CaseInput,
  type CasePhase,
  type CasePlayerView,
} from '../../shared/games/caseClosed';
import { puzzlePoints } from '../../shared/scoring';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';
import { shuffle } from './questions';

const CHOOSE_MS = 15_000;
const PICK_MS = 10_000;
const OPENING_MS = 1_200;
const OPENED_MS = 1_800;
const CALL_MS = 2_600;
const OFFER_MS = 20_000;
const DECIDED_MS = 3_500;
const FINAL_MS = 2_600;
const REVEAL_MS = 9_000;

/** The share of the average left that the Banker offers, round by round: mean early on, fair by the end. */
const SHARES = [0.15, 0.25, 0.36, 0.48, 0.6, 0.72, 0.83, 0.92, 1];

/** The Banker's offer for what's left, in cents, to two figures. `nudge` (-1 to 1) keeps it from being a sum anyone can do. */
export function bankersOffer(left: number[], round: number, nudge = Math.random() * 2 - 1) {
  const mean = left.reduce((sum, c) => sum + c, 0) / left.length;
  const raw = mean * SHARES[Math.min(round, SHARES.length) - 1] * (1 + nudge * 0.06);
  const step = Math.max(1, 10 ** (Math.floor(Math.log10(Math.max(1, raw))) - 1));
  return Math.max(1, Math.round(raw / step) * step);
}

/**
 * Points for everyone's money: the most earns everything the round is worth, and the rest their
 * share of that. Anyone short of the most is at least 10 points short, so nobody ties by rounding.
 */
export function moneyPoints(cents: number[], puzzles: number) {
  const best = Math.max(...cents);
  return cents.map((c) => (c === best ? puzzlePoints(1) : Math.min(puzzlePoints(c / best), puzzlePoints(1) - 10)) * puzzles);
}

interface Seat {
  cents: number | null;
  dealtRound: number | null;
  choice: CaseChoice | null;
  swapped: boolean;
  points: number;
  winner: boolean;
}

/** Tickets by how much they won: the least for each share, in dollars. */
const TICKET_STEPS = [
  [250_000, 1],
  [100_000, 0.8],
  [50_000, 0.6],
  [10_000, 0.4],
  [1_000, 0.2],
];
export const moneyShare = (cents: number) => TICKET_STEPS.find(([dollars]) => cents >= dollars * 100)?.[1] ?? 0.1;

class CaseClosed implements MiniGame {
  private phase: CasePhase = 'choose';
  /** What's in each case, number 1 first. */
  private inside = shuffle([...AMOUNTS]);
  private seats = new Map<string, Seat>();
  /** The order people take turns in. */
  private order: string[] = [];
  private turns = 0;
  private turnId: string | null = null;
  private round = 1;
  private toOpen = OPENINGS[0];
  private ours: number | null = null;
  private opened: number[] = [];
  private current: number | null = null;
  private offer: number | null = null;
  private pastOffers: number[] = [];
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly puzzles: number,
  ) {}

  start() {
    this.order = shuffle(this.ctx.players().filter((p) => p.connected).map((p) => p.id));
    for (const id of this.order) this.seats.set(id, { cents: null, dealtRound: null, choice: null, swapped: false, points: 0, winner: false });
    this.nextTurn();
    this.setPhase('choose', CHOOSE_MS, () => this.choose(this.anyCase()));
  }

  private setPhase(phase: CasePhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private here(id: string) {
    return !!this.ctx.players().find((p) => p.id === id)?.connected;
  }

  /** Round the players in turn, whether or not they've taken a deal, passing over anyone who's gone. */
  private nextTurn() {
    for (let i = 0; i < this.order.length; i++) {
      const id = this.order[this.turns++ % this.order.length];
      if (this.here(id)) return void (this.turnId = id);
    }
    this.turnId = null;
  }

  private closed() {
    return Array.from({ length: CASES }, (_, i) => i + 1).filter((n) => n !== this.ours && !this.opened.includes(n));
  }
  private anyCase() {
    const closed = this.closed();
    return closed[Math.floor(Math.random() * closed.length)];
  }
  private left() {
    return this.inside.filter((_, i) => !this.opened.includes(i + 1));
  }
  private stillIn() {
    return [...this.seats].filter(([, s]) => s.cents === null);
  }

  private choose(number: number) {
    this.ours = number;
    this.nextTurn();
    this.startPick();
  }

  private startPick() {
    this.current = null;
    this.setPhase('pick', PICK_MS, () => this.open(this.anyCase()));
  }

  private open(number: number) {
    this.current = number;
    this.setPhase('opening', OPENING_MS, () => {
      this.opened.push(number);
      this.setPhase('opened', OPENED_MS, () => {
        this.toOpen--;
        this.nextTurn();
        if (this.toOpen > 0) return this.startPick();
        this.current = null;
        this.offer = bankersOffer(this.left(), this.round);
        this.setPhase('call', CALL_MS, () => this.ask('offer'));
      });
    });
  }

  private ask(phase: 'offer' | 'swap') {
    for (const [, s] of this.seats) s.choice = null;
    this.setPhase(phase, OFFER_MS, () => this.decide());
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as CaseInput;
    if (!input) return;
    if (input.type === 'case') {
      if (playerId !== this.turnId || !this.closed().includes(input.number)) return;
      if (this.phase === 'choose') this.choose(input.number);
      else if (this.phase === 'pick') this.open(input.number);
    } else if (input.type === 'choice' && this.canChoose(playerId)) {
      if (!(this.phase === 'offer' ? ['deal', 'no'] : ['keep', 'swap']).includes(input.choice)) return;
      this.seats.get(playerId)!.choice = input.choice;
      if (this.stillIn().every(([id, s]) => s.choice || !this.here(id))) this.decide();
      else this.syncAll();
    }
  }

  private canChoose(playerId: string) {
    const seat = this.seats.get(playerId);
    return (this.phase === 'offer' || this.phase === 'swap') && !!seat && seat.cents === null && seat.choice === null;
  }

  /** Everyone's answers are in (or out of time: then it's no deal, or keep). */
  private decide() {
    const swapping = this.phase === 'swap';
    for (const [, s] of this.stillIn()) {
      s.choice ??= swapping ? 'keep' : 'no';
      if (s.choice === 'swap') s.swapped = true;
      if (s.choice === 'deal') {
        s.cents = this.offer;
        s.dealtRound = this.round;
      }
    }
    this.setPhase('decided', DECIDED_MS, () => {
      for (const [, s] of this.seats) s.choice = null;
      if (!swapping) this.pastOffers.push(this.offer!);
      this.offer = null;
      // Nobody left to play for it: see what it was.
      if (swapping || this.stillIn().length === 0) return this.setPhase('final', FINAL_MS, () => this.reveal());
      if (this.round === OPENINGS.length) return this.ask('swap');
      this.toOpen = OPENINGS[this.round++];
      this.startPick();
    });
  }

  /** The other case, once there's only one. */
  private other() {
    const closed = this.closed();
    return closed.length === 1 ? closed[0] : null;
  }

  private reveal() {
    const ids = [...this.seats.keys()];
    for (const [, s] of this.stillIn()) s.cents = this.inside[(s.swapped ? this.other()! : this.ours!) - 1];
    const all = ids.map((id) => this.seats.get(id)!);
    const most = Math.max(...all.map((s) => s.cents!));
    moneyPoints(all.map((s) => s.cents!), this.puzzles).forEach((points, i) => {
      all[i].points = points;
      all[i].winner = all[i].cents === most;
      this.ctx.addScore(ids[i], points);
    });
    this.ctx.puzzleOver?.(ids.map((id, i) => ({ id, share: moneyShare(all[i].cents!), did: { amount: Math.round(all[i].cents! / 100), of: 'dollars' } })), 1);
    this.setPhase('reveal', REVEAL_MS, () => this.ctx.finish());
  }

  private base(): CaseHostView {
    const turn = this.ctx.players().find((p) => p.id === this.turnId);
    const other = this.other();
    const shown = this.phase === 'reveal';
    return {
      phase: this.phase,
      round: this.round,
      toOpen: this.toOpen,
      ours: this.ours,
      opened: this.opened.map((n) => ({ number: n, cents: this.inside[n - 1] })),
      current: this.current,
      turn: turn && (this.phase === 'choose' || this.phase === 'pick') ? { id: turn.id, name: turn.name } : null,
      offer: ['offer', 'decided'].includes(this.phase) ? this.offer : null,
      pastOffers: [...this.pastOffers],
      players: this.ctx.players().map((p) => {
        const s = this.seats.get(p.id);
        return {
          id: p.id,
          name: p.name,
          color: p.color,
          playing: !!s,
          cents: s?.cents ?? null,
          dealtRound: s?.dealtRound ?? null,
          answered: !!s?.choice,
          choice: this.phase === 'decided' ? (s?.choice ?? null) : null,
          // Who swapped is only said once everyone's decided.
          swapped: !!s?.swapped,
          points: s?.points ?? 0,
          winner: !!s?.winner,
        };
      }),
      oursCents: shown ? this.inside[this.ours! - 1] : null,
      other: other ? { number: other, cents: shown ? this.inside[other - 1] : null } : null,
      msLeft: Math.max(0, this.phaseEndsAt - Date.now()),
    };
  }

  syncHost() {
    this.ctx.sendHost(this.base());
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const view: CasePlayerView = {
      ...this.base(),
      myId: playerId,
      myTurn: (this.phase === 'choose' || this.phase === 'pick') && playerId === this.turnId,
      canChoose: this.canChoose(playerId),
      myChoice: this.seats.get(playerId)?.choice ?? null,
      score: player.score,
    };
    this.ctx.sendPlayer(playerId, view);
  }

  private syncAll() {
    this.syncHost();
    for (const p of this.ctx.players()) this.syncPlayer(p.id);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

export const caseClosed: MiniGameDefinition = {
  info: CASE_CLOSED,
  create: (ctx, _modeId, options) => new CaseClosed(ctx, options.puzzles),
};
