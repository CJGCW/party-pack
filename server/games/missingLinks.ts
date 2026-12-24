import {
  CHAIN_LENGTH,
  CHAIN_POINTS,
  LAST_WORD_POINTS,
  MISSING_LINKS,
  WORD_POINTS,
  openEnds,
  type LinkTeam,
  type LinkWord,
  type LinksHostView,
  type LinksInput,
  type LinksPhase,
  type LinksPlayerView,
} from '../../shared/games/missingLinks';
import { ROUND_SCORES_MS } from '../../shared/timing';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';
import { dealChain } from './missingLinks/chains';
import { matchAnswer } from './pickEm';
import { shuffle } from './questions';
import { isWord } from './rackAttack/lexicon';

/** Time to pick an end (then one is picked for them). */
const PICK_MS = 12_000;
/** Time to talk it over and type a word. */
const GUESS_MS = 20_000;
const RESULT_MS = 2_000;
const CHAIN_END_MS = 7_000;
/** Goes a word gets with all but its last letter showing before it's given away. */
const LAST_LETTER_GOES = 2;

const other = (team: LinkTeam): LinkTeam => (team === 'pink' ? 'blue' : 'pink');

/** Whether that's the word, allowing a typo as long as what they typed isn't some other word. */
export function isRightWord(text: string, word: string): boolean {
  const typed = text.toUpperCase().replace(/[^A-Z]/g, '');
  if (typed === word) return true;
  return !isWord(typed) && matchAnswer(typed, [[word]]) === 0;
}

/** The words a team needs from a chain for all of its tickets. */
const TICKET_WORDS = 3;

class MissingLinks implements MiniGame {
  private phase: LinksPhase = 'pick';
  private chainNumber = 0;
  private chain: string[] = [];
  /** For each word: letters showing, who has it, and goes had with all but one letter showing. */
  private shown: number[] = [];
  private by: LinkWord['by'][] = [];
  private lateGoes: number[] = [];
  private sides = new Map<string, LinkTeam>();
  private control: LinkTeam = 'pink';
  private starter: LinkTeam = 'pink';
  /** Turns each team has had at picking, to pass it round. */
  private picks: Record<LinkTeam, number> = { pink: 0, blue: 0 };
  private pickerId: string | null = null;
  private current: number | null = null;
  private lastLetter = false;
  private guess: { name: string; text: string } | null = null;
  private correct: boolean | null = null;
  private passed = new Set<string>();
  private chainPoints: Record<LinkTeam, number> = { pink: 0, blue: 0 };
  private totals: Record<LinkTeam, number> = { pink: 0, blue: 0 };
  private winner: LinkTeam | 'tie' | null = null;
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalChains: number,
  ) {}

  start() {
    shuffle(this.ctx.players().filter((p) => p.connected)).forEach((p, i) => this.sides.set(p.id, i % 2 === 0 ? 'blue' : 'pink'));
    this.starter = Math.random() < 0.5 ? 'pink' : 'blue';
    this.startChain(1);
  }

  private setPhase(phase: LinksPhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private startChain(number: number) {
    this.chainNumber = number;
    this.chain = dealChain(CHAIN_LENGTH);
    const ends = (i: number) => i === 0 || i === CHAIN_LENGTH - 1;
    this.shown = this.chain.map((w, i) => (ends(i) ? w.length : 0));
    this.by = this.chain.map((_, i) => (ends(i) ? 'given' : null));
    this.lateGoes = this.chain.map(() => 0);
    this.chainPoints = { pink: 0, blue: 0 };
    this.winner = null;
    // The team behind starts, or if they're level, the one that didn't last time.
    if (number > 1) this.starter = this.totals.pink === this.totals.blue ? other(this.starter) : this.totals.pink < this.totals.blue ? 'pink' : 'blue';
    this.control = this.starter;
    this.startPick();
  }

  private members(team: LinkTeam) {
    return this.ctx.players().filter((p) => p.connected && this.sides.get(p.id) === team);
  }

  private startPick() {
    if (this.members(this.control).length === 0 && this.members(other(this.control)).length > 0) this.control = other(this.control);
    this.current = null;
    this.guess = null;
    this.correct = null;
    const team = this.members(this.control);
    this.pickerId = team.length ? team[this.picks[this.control]++ % team.length].id : null;
    const ends = openEnds(this.by.map((by) => ({ by })));
    // Only one word left: nothing to choose.
    if (ends.length === 1) return this.choose(ends[0]);
    this.setPhase('pick', PICK_MS, () => this.choose(ends[Math.floor(Math.random() * ends.length)]));
  }

  /** Gives the word its next letter, always holding back the last one, and opens it for guesses. */
  private choose(index: number) {
    this.current = index;
    this.lastLetter = this.shown[index] === this.chain[index].length - 1;
    if (!this.lastLetter) this.shown[index]++;
    this.passed.clear();
    this.setPhase('guess', GUESS_MS, () => this.answer(null, ''));
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as LinksInput;
    if (!input || this.sides.get(playerId) !== this.control) return;
    if (this.phase === 'pick' && input.type === 'pick') {
      if (playerId === this.pickerId && openEnds(this.by.map((by) => ({ by }))).includes(input.index)) this.choose(input.index);
      return;
    }
    if (this.phase === 'guess' && input.type === 'answer' && typeof input.text === 'string' && !this.passed.has(playerId)) {
      const text = input.text.trim().slice(0, 30);
      if (text) this.answer(playerId, text);
    }
  }

  /** Passing: once everyone on the team has, it's the other team's go. */
  giveUp(playerId: string) {
    if (!this.canGiveUp(playerId)) return;
    this.passed.add(playerId);
    if (this.members(this.control).every((p) => this.passed.has(p.id))) this.answer(null, '');
    else this.syncAll();
  }

  private canGiveUp(playerId: string) {
    return this.phase === 'guess' && this.sides.get(playerId) === this.control && !this.passed.has(playerId);
  }

  private answer(playerId: string | null, text: string) {
    const index = this.current!;
    const word = this.chain[index];
    const team = this.control;
    this.guess = playerId ? { name: this.ctx.players().find((p) => p.id === playerId)?.name ?? '?', text: text.toUpperCase() } : null;
    this.correct = !!playerId && isRightWord(text, word);
    if (this.correct) {
      const last = this.by.filter((by) => by === null).length === 1;
      this.open(index, team);
      this.guess!.text = word;
      this.award(team, last ? LAST_WORD_POINTS : WORD_POINTS);
    } else {
      // With only the last letter to go, the word doesn't stay up for ever.
      if (this.shown[index] === word.length - 1 && ++this.lateGoes[index] >= LAST_LETTER_GOES) this.open(index, 'nobody');
      this.control = other(team);
    }
    this.setPhase('result', RESULT_MS, () => (this.by.every((by) => by !== null) ? this.endChain() : this.startPick()));
  }

  private open(index: number, by: LinkWord['by']) {
    this.by[index] = by;
    this.shown[index] = this.chain[index].length;
  }

  teams() {
    return (['pink', 'blue'] as const).map((team) => ({ members: [...this.sides].filter(([, t]) => t === team).map(([id]) => id), score: this.totals[team] }));
  }

  private award(team: LinkTeam, points: number) {
    this.chainPoints[team] += points;
    this.totals[team] += points;
    for (const [id, t] of this.sides) {
      if (t !== team) continue;
      this.gamePoints.set(id, (this.gamePoints.get(id) ?? 0) + points);
      this.ctx.addScore(id, points);
    }
  }

  private endChain() {
    const { pink, blue } = this.chainPoints;
    this.winner = pink === blue ? 'tie' : pink > blue ? 'pink' : 'blue';
    this.current = null;
    if (this.winner !== 'tie') this.award(this.winner, CHAIN_POINTS);
    else if (pink > 0) for (const team of ['pink', 'blue'] as const) this.award(team, CHAIN_POINTS / 2);
    // Tickets are for the team's words (not for winning the chain): three pay in full.
    this.ctx.puzzleOver?.(
      [...this.sides].map(([id, team]) => {
        const words = this.by.filter((by) => by === team).length;
        return { id, share: Math.min(1, words / TICKET_WORDS), did: { amount: words, of: 'words' } };
      }),
    );
    this.setPhase('chainEnd', CHAIN_END_MS, () => {
      if (this.chainNumber < this.totalChains) this.startChain(this.chainNumber + 1);
      else if (this.totalChains === 1) this.ctx.finish();
      else this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
    });
  }

  private base() {
    const picker = this.ctx.players().find((p) => p.id === this.pickerId);
    return {
      phase: this.phase,
      chainNumber: this.chainNumber,
      totalChains: this.totalChains,
      words: this.chain.map((w, i) => ({ letters: w.slice(0, this.shown[i]), by: this.by[i] })),
      control: this.control,
      picker: this.phase === 'pick' && picker ? { id: picker.id, name: picker.name } : null,
      current: this.current,
      lastLetter: this.phase === 'guess' && this.lastLetter,
      guess: this.phase === 'result' ? this.guess : null,
      correct: this.phase === 'result' ? this.correct : null,
      chainPoints: { ...this.chainPoints },
      winner: this.winner,
      msLeft: Math.max(0, this.phaseEndsAt - Date.now()),
    };
  }

  syncHost() {
    const view: LinksHostView = {
      ...this.base(),
      players: this.ctx.players().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        team: this.sides.get(p.id) ?? null,
        score: p.score,
        gamePoints: this.gamePoints.get(p.id) ?? 0,
      })),
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const view: LinksPlayerView = {
      ...this.base(),
      myTeam: this.sides.get(playerId) ?? null,
      isPicker: this.phase === 'pick' && playerId === this.pickerId,
      gamePoints: this.gamePoints.get(playerId) ?? 0,
      score: player.score,
      canGiveUp: this.canGiveUp(playerId),
      gaveUp: this.phase === 'guess' && this.passed.has(playerId),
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

export const missingLinks: MiniGameDefinition = {
  info: MISSING_LINKS,
  create: (ctx, _modeId, options) => new MissingLinks(ctx, options.puzzles),
};
