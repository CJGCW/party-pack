import {
  LIVES,
  MAX_LEVEL,
  PLAYABLE,
  PLAY_GRACE_MS,
  STAGE_LEVELS,
  WOOCHAWARE,
  findMicrogame,
  playTime,
  pointsFor,
  type MicrogameInfo,
  type Pic,
  type PicValue,
  type PoseId,
  type WoochaHostView,
  type WoochaInput,
  type WoochaPhase,
  type WoochaPlayerView,
} from '../../shared/games/woochaware';
import { PUZZLE_RESULT_MS, ROUND_SCORES_MS } from '../../shared/timing';
import type { GameContext, MiniGame, MiniGameDefinition } from './MiniGame';

/** How to hold the phone: long enough to read out the first time, then just a reminder. */
const POSE_NEW_MS = 7_500;
const POSE_FIRST_MS = 11_500;
const POSE_MS = 2_000;
/** The command on its own, before the microgame starts. Quicker at faster levels. */
const INTRO_MS = [1_400, 1_200, 1_000] as const;
/** Extra intro time when the speed goes up, to announce it. */
const SPEED_UP_MS = 900;
/** Who made it, between microgames. */
const RESULT_MS = 1_600;
/** How often the TV gets everyone's pictures. */
const PIC_MS = 40;
/** The most a picture can hold, so a broken phone can't flood the TV. */
const PIC_VALUES = 24;
const PIC_TEXT = 300;

/** Dealt from a shuffled deck, so microgames don't repeat until all have come up. */
let deck: MicrogameInfo[] = [];
function dealMicrogame(avoid?: string): MicrogameInfo {
  if (deck.length === 0) deck = shuffle([...PLAYABLE]);
  // Don't play the same one twice in a row across a reshuffle.
  if (deck.length > 1 && deck[deck.length - 1].id === avoid) [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
  return deck.pop()!;
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** A picture from a phone, checked over, or null if it's nonsense. */
export function readPic(input: { t?: unknown; over?: unknown; s?: unknown }): Pic | null {
  const { t, over, s } = input;
  if (typeof t !== 'number' || !Number.isFinite(t) || !Array.isArray(s) || s.length > PIC_VALUES) return null;
  const ok = s.every((v) => v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= PIC_TEXT));
  return ok ? { t, over: typeof over === 'boolean' ? over : null, s: s as PicValue[] } : null;
}

/** One player's stage so far. */
interface Standing {
  lives: number;
  /** The microgame of the stage they went out on, from 0, or null while they're in. */
  outAt: number | null;
  points: number;
}

class WoochaWare implements MiniGame {
  private phase: WoochaPhase = 'pose';
  private round = 0;
  private stage = 1;
  /** Which microgame of the stage, from 0. */
  private inStage = 0;
  private microgame!: MicrogameInfo;
  private level = 1;
  private seed = 0;
  private speedUp = false;
  /** Poses explained so far. */
  private poses = new Set<PoseId>();
  private poseNew = false;
  /** This microgame's results so far. */
  private results = new Map<string, boolean>();
  private pics = new Map<string, Pic>();
  private picsDirty = false;
  private standings = new Map<string, Standing>();
  private gamePoints = new Map<string, number>();
  private phaseEndsAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private picTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly totalStages: number,
    /** Debug practice: only this microgame, once at each level. */
    private readonly practiceId: string | null,
  ) {}

  private get perStage() {
    return this.practiceId ? MAX_LEVEL : STAGE_LEVELS.length;
  }

  private standing(id: string): Standing {
    let s = this.standings.get(id);
    if (!s) this.standings.set(id, (s = { lives: LIVES, outAt: null, points: 0 }));
    return s;
  }

  /** Everyone still in the stage. */
  private playing() {
    return this.ctx.players().filter((p) => this.standing(p.id).outAt === null);
  }

  start() {
    this.picTimer = setInterval(() => {
      if (!this.picsDirty) return;
      this.picsDirty = false;
      this.syncHost();
    }, PIC_MS);
    this.startMicrogame();
  }

  private setPhase(phase: WoochaPhase, ms: number, next: () => void) {
    this.phase = phase;
    this.phaseEndsAt = Date.now() + ms;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(next, ms);
    this.syncAll();
  }

  private startMicrogame() {
    const was = this.level;
    this.microgame = this.practiceId ? findMicrogame(this.practiceId)! : dealMicrogame(this.microgame?.id);
    this.level = this.practiceId ? this.inStage + 1 : STAGE_LEVELS[this.inStage];
    this.speedUp = this.inStage > 0 && this.level > was;
    this.seed = Math.floor(Math.random() * 2 ** 31);
    this.results.clear();
    this.pics.clear();
    const { pose } = this.microgame;
    const first = this.poses.size === 0;
    this.poseNew = !!pose && !this.poses.has(pose);
    if (pose) this.poses.add(pose);
    const intro = () => this.setPhase('intro', INTRO_MS[this.level - 1] + (this.speedUp ? SPEED_UP_MS : 0), () => this.setPhase('play', playTime(this.microgame, this.level) + PLAY_GRACE_MS, () => this.showResult()));
    if (pose) this.setPhase('pose', this.poseNew ? (first ? POSE_FIRST_MS : POSE_NEW_MS) : POSE_MS, intro);
    else intro();
  }

  onInput(playerId: string, raw: unknown) {
    const input = raw as WoochaInput;
    if (!input || input.round !== this.round || this.standing(playerId).outAt !== null) return;
    if (input.type === 'pic') {
      // The last of it (a pancake landing) can still be playing out while the results show.
      if (this.phase !== 'play' && this.phase !== 'result') return;
      const pic = readPic(input);
      if (!pic) return;
      this.pics.set(playerId, pic);
      this.picsDirty = true;
      return;
    }
    if (input.type !== 'result' || this.phase !== 'play') return;
    if (this.results.has(playerId)) return; // first result counts
    this.results.set(playerId, input.won === true);
    // Move on as soon as everyone still here is done.
    if (this.playing().every((p) => !p.connected || this.results.has(p.id))) this.showResult();
    else this.syncAll();
  }

  private showResult() {
    for (const p of this.playing()) {
      // Anyone who never reported (dropped out, phone asleep) missed it.
      const won = this.results.get(p.id) ?? false;
      this.results.set(p.id, won);
      if (won || this.practiceId) continue;
      const s = this.standing(p.id);
      if (--s.lives <= 0) s.outAt = this.inStage;
    }
    this.setPhase('result', RESULT_MS, () => this.afterResult());
  }

  private afterResult() {
    const left = this.playing().length;
    // Nobody left, or one left standing out of several: they've won it.
    const decided = !this.practiceId && (left === 0 || (left === 1 && this.ctx.players().length > 1));
    this.round++;
    if (++this.inStage < this.perStage && !decided) return this.startMicrogame();
    if (this.practiceId) return this.ctx.finish();
    for (const p of this.ctx.players()) {
      const s = this.standing(p.id);
      s.points = pointsFor(s.outAt);
      this.gamePoints.set(p.id, (this.gamePoints.get(p.id) ?? 0) + s.points);
      this.ctx.addScore(p.id, s.points);
    }
    this.ctx.puzzleOver?.(this.ctx.players().map((p) => ({ id: p.id, points: this.standing(p.id).points })));
    this.setPhase('stageEnd', PUZZLE_RESULT_MS, () => {
      if (this.stage < this.totalStages) {
        this.stage++;
        this.inStage = 0;
        this.standings.clear();
        this.startMicrogame();
      }
      // With a single stage, round scores would just repeat the stage results.
      else if (this.totalStages === 1) this.ctx.finish();
      else this.setPhase('gameEnd', ROUND_SCORES_MS, () => this.ctx.finish());
    });
  }

  private base() {
    return {
      phase: this.phase,
      round: this.round,
      inStage: this.inStage,
      perStage: this.perStage,
      stage: this.stage,
      totalStages: this.totalStages,
      microgameId: this.microgame.id,
      poseNew: this.poseNew,
      first: this.poseNew && this.poses.size === 1,
      level: this.level,
      seed: this.seed,
      durationMs: playTime(this.microgame, this.level),
      msLeft: Math.max(0, this.phaseEndsAt - Date.now()),
      practice: this.practiceId !== null,
      speedUp: (this.phase === 'intro' || this.phase === 'pose') && this.speedUp,
    };
  }

  syncHost() {
    const view: WoochaHostView = {
      ...this.base(),
      players: this.ctx.players().map((p) => {
        const s = this.standing(p.id);
        return {
          id: p.id,
          name: p.name,
          color: p.color,
          score: p.score,
          gamePoints: this.gamePoints.get(p.id) ?? 0,
          result: this.results.get(p.id) ?? null,
          lives: s.lives,
          out: s.outAt !== null,
          stagePoints: s.points,
          pic: this.pics.get(p.id) ?? null,
        };
      }),
    };
    this.ctx.sendHost(view);
  }

  syncPlayer(playerId: string) {
    const player = this.ctx.players().find((p) => p.id === playerId);
    if (!player) return;
    const s = this.standing(playerId);
    const view: WoochaPlayerView = {
      ...this.base(),
      myResult: this.results.get(playerId) ?? null,
      lives: s.lives,
      out: s.outAt !== null,
      stagePoints: s.points,
      gamePoints: this.gamePoints.get(playerId) ?? 0,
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
    if (this.picTimer) clearInterval(this.picTimer);
    this.timer = this.picTimer = null;
  }
}

export const woochaware: MiniGameDefinition = {
  info: WOOCHAWARE,
  create: (ctx, _modeId, options) => new WoochaWare(ctx, options.puzzles, options.microgame ?? null),
};
