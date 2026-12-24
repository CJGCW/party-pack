import { RANKS, SUITS, cardId } from '../../shared/cards';
import type { PlayerInfo } from '../../shared/protocol';
import { GAMBLES, LEAST_BET, RACERS, rankOf, times, total21, type Board, type GambleId, type GambleInput, type GamblePlayerView, type GambleView } from '../../shared/tickets/gambles';
import {
  CASES,
  CASE_ROUNDS,
  CURTAINS,
  DERBY_LENGTHS,
  DERBY_OFFERS_AT,
  DERBY_PAYS,
  MONEY_CALLS,
  QUEEN_STANDS,
  SCRATCH_ROBOTS,
  SCRATCH_SPOTS,
  SCRATCH_STEPS,
  TWENTY_ONE_PAYS,
  WHEEL_PAYS,
  WHEEL_SPACES,
  callPays,
  caseOffer,
  derbyOffer,
  derbySurge,
  scratchSpot,
  type Random,
} from '../../shared/tickets/odds';
import type { MiniGame } from '../games/MiniGame';
import { playDare, type DareOffer } from './dares';
import { ledger } from './ledger';
import { queenSays, type Occasion } from './queenSays';

// The Queen's gambles: one player, on their phone, with everyone watching. The bet's taken as it's
// placed and noted down, so if the server stops or the evening's abandoned part way, it goes back.

const BETS_KEY = 'gambleBets';
interface Out {
  room: string;
  name: string;
  bet: number;
}
const bets = () => ledger.extra<Out[]>(BETS_KEY) ?? [];
const setBets = (list: Out[]) => ledger.setExtra(BETS_KEY, list.length ? list : undefined);

/** Gives back what was bet when the server last stopped. */
export function giveBackBets() {
  if (!bets().length) return;
  ledger.change(() => {
    for (const { name, bet } of bets()) ledger.add(name, bet, 'bet given back');
    setBets([]);
  });
}

/** How long there is to choose. Doing nothing is no at the offer, and the safe choice after that. */
export const CHOOSE_MS = 30_000;
/** Someone who's gone is waited for this long. */
export const GONE_MS = 6_000;
const NO_MS = 2_800;
const START_MS = 1_800;
export const OVER_MS = 7_000;

/** What the games are given to work with. */
export interface Table {
  bet: number;
  random: Random;
  /** Something's changed: wait, then go on. */
  wait(ms: number, then: () => void): void;
  /** It's the player's choice (`idle` is what they get if they don't make one). */
  ask(idle: () => void): void;
  say(when: Occasion): void;
  /** What they win, bet and all: it's theirs now. */
  pay(tickets: number): void;
  /** Nothing had happened yet, so the bet goes back. */
  callOff(): void;
  /** That's it: everything's shown for a while. */
  over(): void;
  dare(reached: (count: number, made: boolean) => void, target: number): void;
}

export interface Game {
  begin(): void;
  /** Only what can be shown. */
  board(): Board;
  worth(name: string): GambleView['worth'];
  info(name: string): string;
  input(input: GambleInput): void;
}

const pick = (random: Random, n: number) => Math.floor(random() * n);
function shuffled<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(random, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const newDeck = (random: Random) => shuffled(SUITS.flatMap((suit) => RANKS.map((rank) => cardId({ rank, suit }))), random);
const isSpot = (n: unknown, of: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < of;
const s = (n: number) => (n === 1 ? '' : 's');
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

// ---- Money Cards ----

class MoneyCards implements Game {
  private deck: string[];
  private row: string[];
  private seen: string[];
  private at = 0;
  private bank: number;
  private swapped = false;
  private asking = false;
  private last: Extract<Board, { kind: 'money-cards' }>['last'] = null;
  private ended = false;

  constructor(private readonly t: Table) {
    this.deck = newDeck(t.random);
    this.row = this.deck.splice(0, MONEY_CALLS + 1);
    this.seen = [this.row[0]];
    this.bank = t.bet;
  }

  begin() {
    this.next();
  }

  private get calls() {
    return MONEY_CALLS - this.at;
  }
  private side(higher: boolean) {
    const card = rankOf(this.row[this.at]);
    const unseen = [...this.row, ...this.deck].filter((c) => !this.seen.includes(c)).map(rankOf);
    const chance = unseen.filter((r) => (higher ? r > card : r < card)).length / unseen.length;
    return chance > 0 ? { pays: callPays(card, unseen, higher), chance } : null;
  }
  private get least() {
    return Math.min(Math.floor(this.bank), Math.ceil(this.bank / (this.calls === 1 ? 2 : 10)));
  }

  private next() {
    if (this.bank < 0.5 || this.calls === 0) return this.end();
    this.asking = true;
    this.t.ask(() => {
      // Leave if they can; if not, the smallest bet there is on the likelier.
      if (this.calls === 1) return this.end();
      const [up, down] = [this.side(true), this.side(false)];
      this.call((up?.chance ?? 0) >= (down?.chance ?? 0), this.least);
    });
  }

  private call(higher: boolean, amount: number) {
    const side = this.side(higher);
    if (!side || !Number.isFinite(amount)) return;
    const least = this.least;
    const bet = amount >= Math.floor(this.bank) ? this.bank : Math.max(least, Math.floor(amount));
    this.asking = false;
    const from = rankOf(this.row[this.at]);
    this.at++;
    const to = rankOf(this.row[this.at]);
    this.seen.push(this.row[this.at]);
    const by = to === from ? 0 : to > from === higher ? bet * side.pays : -bet;
    this.bank += by;
    this.last = { higher, bet, by };
    this.t.say(by < 0 ? 'bad' : this.bank >= this.t.bet * 3 ? 'big' : by > 0 ? 'good' : 'decide');
    this.t.wait(1_900, () => this.next());
  }

  private end() {
    this.asking = false;
    this.ended = true;
    this.t.pay(this.bank);
    this.t.over();
  }

  input(i: GambleInput) {
    if (!this.asking) return;
    if (i.type === 'call') this.call(!!i.higher, Number(i.bet));
    else if (i.type === 'take' && this.calls === 1) this.end();
    else if (i.type === 'swap' && !this.swapped) {
      this.swapped = true;
      this.row[this.at] = this.deck.shift()!;
      this.seen.push(this.row[this.at]);
      this.last = null;
      this.next();
    }
  }
  board(): Board {
    const live = !this.ended && this.calls > 0;
    return {
      kind: 'money-cards',
      row: this.row.map((c, i) => (i <= this.at || this.ended ? c : null)),
      at: this.at,
      bank: this.bank,
      least: this.least,
      higher: live ? this.side(true) : null,
      lower: live ? this.side(false) : null,
      canSwap: this.asking && !this.swapped,
      canLeave: this.asking && this.calls === 1,
      last: this.last,
    };
  }
  worth(name: string) {
    return { label: `${name}’s bank`, tickets: Math.round(this.bank) };
  }
  info() {
    const n = Math.round(this.bank);
    if (this.ended) return '';
    if (!this.asking && this.last) return this.last.by === 0 ? 'The same again: nothing lost.' : this.last.by > 0 ? `Right! +${Math.round(this.last.by)}` : `Wrong. −${Math.round(-this.last.by)}`;
    if (this.calls === 1) return `The last card. Leave with ${n}, or bet at least half.`;
    return `${COUNT[this.calls]} calls to go. Bet as much of your ${n} as you like.`;
  }
}

// ---- Robot Scratch ----

class RobotScratch implements Game {
  private robots: Set<number>;
  private spots: (null | 'robot' | number)[] = Array(SCRATCH_SPOTS).fill(null);
  private scratched: number[] = [];
  private got: number[] = [];
  private asking = false;
  private lost = false;

  constructor(private readonly t: Table) {
    this.robots = new Set(shuffled(Array.from({ length: SCRATCH_SPOTS }, (_, i) => i), t.random).slice(0, SCRATCH_ROBOTS));
  }
  begin() {
    this.next();
  }
  private get times() {
    return this.got.reduce((a, b) => a * b, 1);
  }
  private next() {
    this.asking = true;
    this.t.ask(() => (this.got.length ? this.take() : (this.show(), this.t.callOff())));
  }
  private take() {
    this.asking = false;
    this.t.pay(this.t.bet * this.times);
    this.show();
    this.t.over();
  }
  /** What was behind the rest. */
  private show() {
    this.asking = false;
    let n = this.got.length;
    this.spots = this.spots.map((spot, i) => spot ?? (this.robots.has(i) ? 'robot' : scratchSpot(Math.min(n++, SCRATCH_STEPS.length - 1), this.t.random)));
  }
  input(i: GambleInput) {
    if (!this.asking) return;
    if (i.type === 'take' && this.got.length) return this.take();
    if (i.type !== 'pick' || !isSpot(i.n, SCRATCH_SPOTS) || this.spots[i.n] !== null) return;
    this.asking = false;
    this.scratched.push(i.n);
    if (this.robots.has(i.n)) {
      this.spots[i.n] = 'robot';
      this.lost = true;
      this.t.say('bad');
      this.t.wait(1_800, () => {
        this.t.pay(0);
        this.show();
        this.t.over();
      });
      return;
    }
    const x = scratchSpot(this.got.length, this.t.random);
    this.got.push(x);
    this.spots[i.n] = x;
    if (this.got.length === SCRATCH_SPOTS - SCRATCH_ROBOTS) return this.t.wait(1_200, () => this.take());
    this.t.say(this.times >= 3 ? 'big' : 'good');
    this.t.wait(900, () => this.next());
  }
  board(): Board {
    const steps = SCRATCH_STEPS[this.got.length];
    return {
      kind: 'robot-scratch',
      spots: this.spots,
      scratched: this.scratched,
      times: this.lost ? 0 : this.got.length ? this.times : 1,
      left: SCRATCH_SPOTS - this.scratched.length,
      next: steps ? steps.reduce((a, b) => a + b, 0) / steps.length : null,
    };
  }
  worth(name: string) {
    if (this.lost) return { label: `${name} has`, tickets: 0 };
    return this.got.length ? { label: `If ${name} stops now`, tickets: Math.round(this.t.bet * this.times) } : null;
  }
  info() {
    if (this.lost) return 'A robot! It’s all gone.';
    return this.got.length ? 'Scratch another, or take it?' : 'Scratch any spot to start.';
  }
}

// ---- Wumble Derby ----

const FROZEN_FOR = 700;
const LENGTH_MS = 500;

class Derby implements Game {
  private at = [0, 0, 0, 0];
  private picked: number | null = null;
  private offer: number | null = null;
  private sold: number | null = null;
  private offers = 0;
  private winner: number | null = null;
  private asking = false;

  constructor(private readonly t: Table) {}
  begin() {
    this.asking = true;
    this.t.ask(() => ((this.asking = false), this.t.callOff()));
  }
  private run() {
    this.t.wait(LENGTH_MS, () => {
      this.at[derbySurge(this.t.random)]++;
      const leader = Math.max(...this.at);
      if (leader >= DERBY_LENGTHS) {
        this.winner = this.at.indexOf(leader);
        if (this.sold === null) this.t.pay(this.winner === this.picked ? this.t.bet * DERBY_PAYS[this.picked!] : 0);
        return this.t.over();
      }
      if (this.offers < DERBY_OFFERS_AT.length && leader >= DERBY_OFFERS_AT[this.offers]) {
        this.offers++;
        if (this.sold === null) return this.t.wait(FROZEN_FOR, () => this.ask());
      }
      this.run();
    });
  }
  private ask() {
    this.offer = this.t.bet * derbyOffer(this.at, this.picked!);
    this.asking = true;
    this.t.say('sell');
    this.t.ask(() => this.sell());
  }
  private sell() {
    this.sold = this.offer;
    this.t.pay(this.offer!);
    this.go();
  }
  private go() {
    this.asking = false;
    this.offer = null;
    this.run();
  }
  input(i: GambleInput) {
    if (!this.asking) return;
    if (this.picked === null) {
      if (i.type !== 'pick' || !isSpot(i.n, 4)) return;
      this.picked = i.n;
      this.asking = false;
      this.t.say('start');
      this.t.wait(1_400, () => this.run());
    } else if (i.type === 'take') this.sell();
    else if (i.type === 'more') this.go();
  }
  board(): Board {
    return { kind: 'derby', at: [...this.at], picked: this.picked, offer: this.offer === null ? null : Math.round(this.offer), sold: this.sold === null ? null : Math.round(this.sold), winner: this.winner };
  }
  worth(name: string) {
    if (this.picked === null) return null;
    if (this.sold !== null) return { label: 'Sold for', tickets: Math.round(this.sold) };
    if (this.winner !== null) return null;
    // (What it's worth right now, whether or not she's offering.)
    return { label: this.offer !== null ? 'The Queen offers' : `${name}’s bet is worth`, tickets: Math.round(this.t.bet * derbyOffer(this.at, this.picked)) };
  }
  info() {
    if (this.picked === null) return 'Pick a racer.';
    const mine = RACERS[this.picked];
    if (this.winner !== null) return `${RACERS[this.winner]} wins it!`;
    if (this.offer !== null) {
      const most = Math.max(...this.at);
      const ahead = this.at.flatMap((n, i) => (n === most ? [RACERS[i]] : []));
      return `${ahead.length > 1 ? `${ahead.join(' and ')} are level` : `${ahead[0]}’s in front`}. Sell the bet, or hold on?`;
    }
    return this.sold !== null ? `Sold! Let’s see how ${mine} does.` : `Come on, ${mine}!`;
  }
}

// ---- The Big Wheel ----

const SPINNING_MS = 1_300;
export const STOPPING_MS = 1_500;
const LANDED_MS = 1_300;

class BigWheel implements Game {
  private spins: { player: number[]; queen: number[] } = { player: [], queen: [] };
  private turn: 'player' | 'queen' = 'player';
  private spinning = false;
  private stopping: number | null = null;
  private asking = false;
  private won: boolean | null = null;

  constructor(private readonly t: Table) {}
  begin() {
    this.asking = true;
    this.t.ask(() => ((this.asking = false), this.t.callOff()));
  }
  private total(who: 'player' | 'queen') {
    return this.spins[who].reduce((a, b) => a + b, 0);
  }
  private spin(then: () => void) {
    this.asking = false;
    this.spinning = true;
    this.t.wait(SPINNING_MS, () => {
      const landed = 5 * (1 + pick(this.t.random, WHEEL_SPACES));
      this.stopping = landed;
      this.t.wait(STOPPING_MS, () => {
        this.spinning = false;
        this.stopping = null;
        this.spins[this.turn].push(landed);
        this.t.wait(LANDED_MS, then);
      });
    });
  }
  private landed() {
    const total = this.total('player');
    if (total > 100) return this.end(false);
    if (total === 100) return this.end(true);
    if (this.spins.player.length === 2) return this.queens();
    this.asking = true;
    this.t.say('decide');
    this.t.ask(() => this.queens());
  }
  private queens() {
    this.asking = false;
    this.turn = 'queen';
    const spin = () =>
      this.spin(() => {
        const [q, p] = [this.total('queen'), this.total('player')];
        if (q > 100) return this.end(true);
        if (q >= p) return this.end(false);
        if (this.spins.queen.length === 2) return this.end(true);
        spin();
      });
    spin();
  }
  private end(won: boolean) {
    this.won = won;
    this.t.pay(!won ? 0 : this.t.bet * (this.total('player') === 100 ? WHEEL_PAYS.hundred : WHEEL_PAYS.win));
    this.t.over();
  }
  input(i: GambleInput) {
    if (!this.asking) return;
    if (i.type === 'more') this.spin(() => this.landed());
    else if (i.type === 'take' && this.spins.player.length) this.queens();
  }
  board(): Board {
    return { kind: 'big-wheel', player: [...this.spins.player], queen: [...this.spins.queen], turn: this.turn, spinning: this.spinning, stopping: this.stopping, canSpin: this.asking };
  }
  worth(name: string) {
    if (this.won !== null || this.total('player') > 100) return null;
    return { label: `If ${name} wins`, tickets: Math.round(this.t.bet * WHEEL_PAYS.win) };
  }
  info(name: string) {
    const [p, q] = [this.total('player'), this.total('queen')];
    if (p > 100) return `${p}! That’s over 100.`;
    if (p === 100) return 'Exactly 100!';
    if (this.turn === 'queen') {
      if (this.won !== null) return q > 100 ? `The Queen’s gone over, with ${q}!` : this.won ? `The Queen’s ${q} isn’t enough.` : q === p ? `${q} each, and the Queen wins ties.` : `The Queen has ${q}.`;
      return this.spins.queen.length ? 'The Queen spins again.' : `${name} stays on ${p}. The Queen spins.`;
    }
    if (this.spinning) return 'Round it goes…';
    if (this.spins.player.length === 2) return `${p}, in two spins.`;
    return p ? `${p}. Stay there, or add another spin?` : 'Give it a spin.';
  }
}

// ---- Three Curtains ----

class Curtains implements Game {
  private readonly prize: number;
  private picked: number | null = null;
  private opened: number | null = null;
  private chosen: number | null = null;
  private took = false;
  private shown = false;
  private asking = false;

  constructor(private readonly t: Table) {
    this.prize = pick(t.random, 3);
  }
  begin() {
    this.asking = true;
    this.t.ask(() => ((this.asking = false), this.t.callOff()));
  }
  private stayed(curtain: number) {
    this.asking = false;
    this.chosen = curtain;
    this.t.wait(2_200, () => {
      this.shown = true;
      this.t.pay(curtain !== this.prize ? 0 : this.t.bet * (curtain === this.picked ? CURTAINS.stay : CURTAINS.switch));
      this.t.over();
    });
  }
  private leave() {
    this.asking = false;
    this.took = this.shown = true;
    this.t.pay(this.t.bet * CURTAINS.leave);
    this.t.over();
  }
  input(i: GambleInput) {
    if (!this.asking) return;
    if (this.picked === null) {
      if (i.type !== 'pick' || !isSpot(i.n, 3)) return;
      this.picked = i.n;
      this.asking = false;
      this.t.wait(1_600, () => {
        const empty = [0, 1, 2].filter((n) => n !== this.picked && n !== this.prize);
        this.opened = empty[pick(this.t.random, empty.length)];
        this.asking = true;
        this.t.say('decide');
        // The safe choice is to take what's sure.
        this.t.ask(() => this.leave());
      });
    } else if (i.type === 'take') this.leave();
    else if (i.type === 'more') this.stayed(this.picked);
    else if (i.type === 'swap') this.stayed([0, 1, 2].find((n) => n !== this.picked && n !== this.opened)!);
  }
  board(): Board {
    return { kind: 'curtains', picked: this.picked, opened: this.opened, chosen: this.chosen, prize: this.shown ? this.prize : null, took: this.took };
  }
  worth() {
    return this.opened !== null && this.chosen === null && !this.took ? { label: 'To walk away', tickets: Math.round(this.t.bet * CURTAINS.leave) } : null;
  }
  info() {
    if (this.picked === null) return 'Pick a curtain.';
    if (this.shown) return `It was behind curtain ${this.prize + 1}.`;
    if (this.chosen !== null) return `Curtain ${this.chosen + 1} it is. Let’s see…`;
    return this.opened === null ? `Curtain ${this.picked + 1}. Now let me open one of the others…` : 'Stay, switch, or take this and go?';
  }
}

// ---- Case Closed ----

class Cases implements Game {
  private readonly inside: number[];
  private open: number[] = [];
  private mine: number | null = null;
  private round = 0;
  private toOpen = 0;
  private offer: number | null = null;
  private asking: 'mine' | 'open' | 'offer' | 'last' | null = null;
  private shown = false;
  private sold = false;
  private swapped = false;
  private finishing = false;

  constructor(private readonly t: Table) {
    this.inside = shuffled(CASES, t.random);
  }
  private closed() {
    return this.inside.map((_, i) => i).filter((i) => i !== this.mine && !this.open.includes(i));
  }
  private ask(what: NonNullable<Cases['asking']>, idle: () => void) {
    this.asking = what;
    this.t.ask(idle);
  }
  begin() {
    this.ask('mine', () => ((this.asking = null), this.t.callOff()));
  }
  private startRound() {
    this.toOpen = CASE_ROUNDS[this.round++];
    this.askOpen();
  }
  private askOpen() {
    this.ask('open', () => this.openOne(this.closed()[pick(this.t.random, this.closed().length)]));
  }
  private openOne(n: number) {
    this.asking = null;
    this.open.push(n);
    this.toOpen--;
    const x = this.inside[n];
    this.t.say(x >= 1.5 ? 'bad' : x <= 0.2 ? 'good' : 'decide');
    this.t.wait(1_300, () => {
      if (this.toOpen > 0) return this.askOpen();
      this.offer = this.t.bet * caseOffer(this.inside.filter((_, i) => !this.open.includes(i)));
      this.t.say('sell');
      this.ask('offer', () => this.deal());
    });
  }
  private deal() {
    this.sold = true;
    this.end(this.offer!);
  }
  private end(pay: number) {
    this.asking = null;
    this.t.pay(pay);
    this.shown = true;
    this.t.over();
  }
  private finish(swap: boolean) {
    this.asking = null;
    this.swapped = swap;
    this.finishing = true;
    const n = swap ? this.closed()[0] : this.mine!;
    this.t.wait(1_800, () => this.end(this.t.bet * this.inside[n]));
  }
  input(i: GambleInput) {
    switch (this.asking) {
      case 'mine':
        if (i.type !== 'pick' || !isSpot(i.n, this.inside.length)) return;
        this.mine = i.n;
        this.asking = null;
        return this.t.wait(900, () => this.startRound());
      case 'open':
        if (i.type === 'pick' && this.closed().includes(i.n)) this.openOne(i.n);
        return;
      case 'offer':
        if (i.type === 'take') return this.deal();
        if (i.type !== 'more') return;
        this.offer = null;
        if (this.round < CASE_ROUNDS.length) return this.startRound();
        this.t.say('decide');
        return this.ask('last', () => this.finish(false));
      case 'last':
        if (i.type === 'more') this.finish(false);
        else if (i.type === 'swap') this.finish(true);
    }
  }
  board(): Board {
    const last = this.offer === null && (this.asking === 'last' || this.finishing) && this.toOpen === 0 && this.round === CASE_ROUNDS.length;
    return {
      kind: 'cases',
      mine: this.mine,
      open: this.inside.map((x, i) => (this.shown || this.open.includes(i) ? x : null)),
      toOpen: this.toOpen,
      offer: this.offer === null || this.shown ? null : Math.round(this.offer),
      last: last && !this.shown,
      other: last ? (this.closed()[0] ?? null) : null,
      swapped: this.swapped,
      sold: this.sold,
    };
  }
  worth() {
    return this.offer !== null && !this.shown ? { label: 'The Queen offers', tickets: Math.round(this.offer) } : null;
  }
  info() {
    if (this.shown) return this.sold ? `Sold. Case ${this.mine! + 1} had ${times(this.inside[this.mine!])}.` : `Case ${(this.swapped ? this.closed()[0] : this.mine!) + 1} had ${times(this.inside[this.swapped ? this.closed()[0] : this.mine!])}!`;
    if (this.mine === null) return 'Pick a case to keep.';
    if (this.offer !== null) {
      const more = CASE_ROUNDS[this.round];
      return more ? `Deal, or open ${COUNT[more].toLowerCase()} more?` : 'Deal, or see what’s in the last two?';
    }
    if (this.finishing) return `Case ${(this.swapped ? this.closed()[0] : this.mine) + 1}. And in it is…`;
    const [latest] = this.open.slice(-1);
    if (!this.asking && latest !== undefined) return `Case ${latest + 1} had ${times(this.inside[latest])}.`;
    if (!this.asking) return `Case ${this.mine + 1} is yours.`;
    if (this.toOpen > 0) return `Open ${COUNT[this.toOpen].toLowerCase()}${this.open.length ? ' more' : ''}. What’s in ${this.toOpen === 1 ? 'it' : 'them'} isn’t in yours.`;
    return `Open case ${this.mine + 1}, or swap it for ${this.closed()[0] + 1}?`;
  }
}

// ---- Twenty-One ----

class Cards21 implements Game {
  private deck: string[];
  private mine: string[];
  private queen: string[];
  private down = true;
  private asking = false;
  private done: 'natural' | 'bust' | 'won' | 'lost' | null = null;

  constructor(private readonly t: Table) {
    this.deck = newDeck(t.random);
    this.mine = this.deck.splice(0, 2);
    this.queen = this.deck.splice(0, 2);
  }
  begin() {
    if (total21(this.mine).total !== 21) return this.ask();
    this.done = 'natural';
    this.t.wait(1_600, () => this.end(this.t.bet * TWENTY_ONE_PAYS.natural));
  }
  private ask() {
    this.asking = true;
    this.t.ask(() => this.hold());
  }
  private end(pay: number) {
    this.down = false;
    this.t.pay(pay);
    this.t.over();
  }
  private hold() {
    this.asking = false;
    this.t.wait(700, () => {
      this.down = false;
      this.t.wait(1_500, () => this.queens());
    });
  }
  private queens() {
    if (total21(this.queen).total < QUEEN_STANDS) {
      this.queen.push(this.deck.shift()!);
      return this.t.wait(1_400, () => this.queens());
    }
    const [q, p] = [total21(this.queen).total, total21(this.mine).total];
    this.done = q > 21 || p > q ? 'won' : 'lost';
    this.end(this.done === 'won' ? this.t.bet * TWENTY_ONE_PAYS.win : 0);
  }
  input(i: GambleInput) {
    if (!this.asking) return;
    if (i.type === 'take') return this.hold();
    if (i.type !== 'more') return;
    this.asking = false;
    this.mine.push(this.deck.shift()!);
    const { total } = total21(this.mine);
    if (total > 21) {
      this.done = 'bust';
      this.t.say('bad');
      return this.t.wait(1_800, () => this.end(0));
    }
    if (total === 21) return this.t.wait(1_200, () => this.hold());
    this.t.wait(900, () => this.ask());
  }
  board(): Board {
    const queen = this.queen.map((c, i) => (i > 0 && this.down ? null : c));
    const { total, soft } = total21(this.mine);
    return { kind: 'cards-21', mine: [...this.mine], queen, total, soft, queenTotal: total21(queen.filter((c) => c !== null)).total };
  }
  worth(name: string) {
    if (this.done) return null;
    return { label: `If ${name} wins`, tickets: Math.round(this.t.bet * TWENTY_ONE_PAYS.win) };
  }
  info(name: string) {
    const [p, q] = [total21(this.mine).total, total21(this.queen).total];
    if (this.done === 'natural') return `Twenty-one in two cards! That pays ${times(TWENTY_ONE_PAYS.natural)}.`;
    if (this.done === 'bust') return `${p}. That’s too many.`;
    if (this.done === 'won') return q > 21 ? `The Queen’s gone over, with ${q}!` : `${p} beats ${q}!`;
    if (this.done === 'lost') return p === q ? `${p} each, and the Queen wins ties.` : `The Queen’s ${q} beats ${p}.`;
    if (!this.down) return `${name} holds on ${p}. The Queen has ${q}.`;
    return this.mine.length === 2 ? `Draw or hold? The Queen wins ties, and draws to ${QUEEN_STANDS}.` : `${p}. Draw another, or hold?`;
  }
}

// ---- The Queen's Dare ----

class QueensDare implements Game {
  private picked: number | null = null;
  private reached: number | null = null;
  private asking = false;

  constructor(
    private readonly t: Table,
    private readonly offer: DareOffer,
  ) {}
  begin() {
    this.asking = true;
    this.t.ask(() => ((this.asking = false), this.t.callOff()));
  }
  input(i: GambleInput) {
    if (!this.asking || i.type !== 'pick' || !isSpot(i.n, this.offer.dares.length)) return;
    this.asking = false;
    this.picked = i.n;
    const dare = this.offer.dares[i.n];
    this.t.wait(2_200, () =>
      this.t.dare((count, made) => {
        this.reached = count;
        this.t.pay(made ? this.t.bet * dare.pays : 0);
        this.t.over();
      }, dare.target),
    );
  }
  board(): Board {
    return { kind: 'dare', game: this.offer.name, unit: this.offer.unit, picked: this.picked, reached: this.reached };
  }
  worth(name: string) {
    if (this.picked === null || this.reached !== null) return null;
    return { label: `If ${name} does it`, tickets: Math.round(this.t.bet * this.offer.dares[this.picked].pays) };
  }
  info() {
    if (this.picked === null) return 'These come from your own scores. How good are you tonight?';
    const { target } = this.offer.dares[this.picked];
    const { unit, name } = this.offer;
    if (this.reached === null) return `${target} ${unit} at ${name}. Good luck!`;
    return this.reached >= target ? `${this.reached} ${unit}. Done it!` : `${this.reached} ${unit}. It needed ${target}.`;
  }
}

export function newGame(id: GambleId, t: Table, dare: DareOffer | null): Game {
  switch (id) {
    case 'money-cards':
      return new MoneyCards(t);
    case 'robot-scratch':
      return new RobotScratch(t);
    case 'derby':
      return new Derby(t);
    case 'big-wheel':
      return new BigWheel(t);
    case 'curtains':
      return new Curtains(t);
    case 'cases':
      return new Cases(t);
    case 'cards-21':
      return new Cards21(t);
    case 'dare':
      return new QueensDare(t, dare!);
  }
}

// ---- Being stopped by the Queen ----

export interface GambleContext {
  room: string;
  players(): PlayerInfo[];
  sendHost(view: unknown): void;
  sendPlayer(playerId: string, view: unknown): void;
  finish(): void;
}

export class Gamble implements MiniGame {
  private phase: GambleView['phase'] = 'offer';
  private bet: number | null = null;
  private paid: number | null = null;
  /** The bet's been settled, one way or another. */
  private settled = false;
  private game: Game | null = null;
  private idle: (() => void) | null = null;
  private timer: NodeJS.Timeout | null = null;
  private watch: NodeJS.Timeout | null = null;
  private goneFor = 0;
  private endsAt = 0;
  private queen = queenSays('offer');
  private real: MiniGame | null = null;
  private done = false;

  constructor(
    private readonly ctx: GambleContext,
    private readonly who: string,
    private readonly id: GambleId,
    private readonly dare: DareOffer | null = null,
    private readonly random: Random = Math.random,
  ) {}

  private get player() {
    return this.ctx.players().find((p) => p.id === this.who);
  }
  private get name() {
    return this.player?.name ?? 'Someone';
  }
  private get here() {
    return !!this.player?.connected;
  }

  start() {
    this.watch = setInterval(() => this.look(), 1_000);
    this.ask(() => this.no());
  }

  /** Someone who's gone isn't waited for as long. */
  private look() {
    this.goneFor = this.here ? 0 : this.goneFor + 1_000;
    if (this.goneFor < GONE_MS) return;
    if (this.idle) this.giveIn();
    // In the middle of a dare there's no safe choice to make for them, so it's called off.
    else if (this.real) {
      this.stopReal();
      this.callOff();
    }
  }
  private giveIn() {
    const idle = this.idle!;
    this.idle = null;
    idle();
  }

  private wait(ms: number, then: () => void, idle: (() => void) | null = null) {
    if (this.timer) clearTimeout(this.timer);
    this.idle = idle;
    this.endsAt = Date.now() + ms;
    this.timer = setTimeout(then, ms);
    this.syncAll();
  }
  private ask(idle: () => void) {
    this.wait(CHOOSE_MS, () => this.giveIn(), idle);
  }

  private no() {
    this.phase = 'over';
    this.queen = queenSays('no');
    this.wait(NO_MS, () => this.end());
  }

  private place(amount: number) {
    const has = ledger.tickets(this.name);
    if (!Number.isInteger(amount) || amount < LEAST_BET || amount > has) return;
    const { name } = this;
    const taken = ledger.change(() => {
      if (!ledger.take(name, amount, `bet on ${GAMBLES[this.id].name}`)) return false;
      setBets([...bets(), { room: this.ctx.room, name, bet: amount }]);
      return true;
    });
    if (!taken) return;
    this.bet = amount;
    this.phase = 'play';
    this.queen = queenSays('start');
    this.game = newGame(this.id, this.table(amount), this.dare);
    this.wait(START_MS, () => this.game!.begin());
  }

  /** The bet's no longer out; `tickets` go to them. */
  private settle(tickets: number, why: string) {
    if (this.settled || this.bet === null) return;
    this.settled = true;
    this.paid = tickets;
    ledger.change(() => {
      ledger.add(this.name, tickets, why);
      const all = bets();
      const at = all.findIndex((b) => b.room === this.ctx.room && b.name === this.name && b.bet === this.bet);
      setBets(all.filter((_, i) => i !== at));
    });
  }
  private callOff() {
    this.settle(this.bet!, 'bet given back');
    this.over();
  }
  private over() {
    const [paid, bet] = [this.paid ?? 0, this.bet!];
    this.phase = 'over';
    this.queen = queenSays(paid === 0 ? 'lost' : paid === bet ? 'even' : paid < bet ? 'part' : paid >= bet * 5 ? 'huge' : 'won');
    this.wait(OVER_MS, () => this.end());
  }
  private end() {
    if (this.done) return;
    this.done = true;
    this.dispose();
    this.ctx.finish();
  }

  private table(bet: number): Table {
    return {
      bet,
      random: this.random,
      wait: (ms, then) => this.wait(ms, then),
      ask: (idle) => this.ask(idle),
      say: (when) => void (this.queen = queenSays(when)),
      pay: (tickets) => this.settle(Math.round(tickets), `won on ${GAMBLES[this.id].name}`),
      callOff: () => this.callOff(),
      over: () => this.over(),
      dare: (reached, target) => this.playReal(reached, target),
    };
  }

  private playReal(reached: (count: number, made: boolean) => void, target: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.idle = null;
    const offer = this.dare!;
    const pays = offer.dares.find((d) => d.target === target)!.pays;
    this.real = playDare({
      playerId: this.who,
      offer,
      target,
      players: () => this.ctx.players(),
      sendHost: (view, now) => this.real && this.ctx.sendHost({ ...view, dare: { name: this.name, target, unit: offer.unit, pays, now } }),
      sendPlayer: (view) => this.real && this.ctx.sendPlayer(this.who, view),
      over: (count, made) => {
        if (!this.real) return;
        this.stopReal();
        reached(count, made);
      },
    });
    // Everyone else is told to watch.
    for (const p of this.ctx.players()) if (p.id !== this.who) this.syncPlayer(p.id);
    this.real.start();
  }
  private stopReal() {
    this.real?.dispose();
    this.real = null;
  }

  onInput(playerId: string, raw: unknown) {
    if (playerId !== this.who || !raw || typeof raw !== 'object') return;
    if (this.real) return this.real.onInput(playerId, raw);
    const input = raw as GambleInput;
    if (!this.idle) return;
    if (this.phase === 'play') return this.game!.input(input);
    if (this.phase !== 'offer') return;
    if (input.type === 'no') this.no();
    else if (input.type === 'bet') this.place(input.amount);
    else if (input.type === 'still') this.ask(() => this.no());
  }
  giveUp(playerId: string) {
    if (playerId === this.who) this.real?.giveUp?.(playerId);
  }

  private view(): GambleView {
    const { name } = this;
    return {
      phase: this.phase,
      game: this.id,
      who: this.who,
      players: this.ctx.players().map(({ id, name: n, color }) => ({ id, name: n, color })),
      tickets: ledger.tickets(name),
      bet: this.bet,
      dares: this.dare?.dares ?? null,
      dareGame: this.dare?.name ?? null,
      dareUnit: this.dare?.unit ?? null,
      board: this.game?.board() ?? null,
      asking: !!this.idle,
      worth: this.phase === 'play' ? (this.game?.worth(name) ?? null) : null,
      queen: this.queen,
      info: this.phase === 'over' && this.bet === null ? `${name} keeps ${ledger.tickets(name)} ticket${s(ledger.tickets(name))}.` : (this.game?.info(name) ?? ''),
      paid: this.phase === 'over' ? this.paid : null,
      msLeft: Math.max(0, this.endsAt - Date.now()),
    };
  }

  syncHost() {
    if (this.real) this.real.syncHost();
    else this.ctx.sendHost(this.view());
  }
  syncPlayer(playerId: string) {
    if (this.real && playerId === this.who) this.real.syncPlayer(playerId);
    else this.ctx.sendPlayer(playerId, { ...this.view(), myId: playerId } satisfies GamblePlayerView);
  }
  private syncAll() {
    this.ctx.sendHost(this.view());
    for (const p of this.ctx.players()) this.syncPlayer(p.id);
  }

  /** Stopped part way (the evening's been ended): the bet goes back. */
  dispose() {
    if (this.timer) clearTimeout(this.timer);
    if (this.watch) clearInterval(this.watch);
    this.timer = this.watch = null;
    this.idle = null;
    this.stopReal();
    if (this.bet !== null) this.settle(this.bet, 'bet given back');
  }
}
