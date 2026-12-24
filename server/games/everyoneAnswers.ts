import { answerShares, type Reply, type ShownAnswer } from '../../shared/everyoneAnswers';
import type { GameContext } from './MiniGame';

/** How often to look for players who've left while the rest wait on them. */
const PRESENCE_CHECK_MS = 1_000;

/**
 * One buzz: the buzzer's answer, and everyone else's (or that they're waiting), kept until
 * they're all in or the game's time runs out. See shared/everyoneAnswers.ts.
 */
export class EveryoneAnswers {
  buzzerId: string | null = null;
  private replies = new Map<string, { reply: Reply; text: string }>();
  private checker: NodeJS.Timeout | null = null;

  /**
   * `stillIn`: whether a player's still in this puzzle. `changed`: tell the screens.
   * `done`: everyone's decided (the game also calls `close` itself when time's up).
   */
  constructor(
    private readonly ctx: GameContext,
    private readonly stillIn: (id: string) => boolean,
    private readonly changed: () => void,
    private readonly done: () => void,
  ) {}

  open(buzzerId: string) {
    this.stop();
    this.buzzerId = buzzerId;
    this.replies.clear();
    this.check();
  }

  /** The buzzer's answer is final; anyone else can change theirs, or go back to waiting. */
  answer(id: string, text: string) {
    if (!this.canReply(id)) return;
    this.replies.set(id, { reply: 'answered', text });
    this.next();
  }

  /** Not the buzzer: they'll wait and see. */
  wait(id: string) {
    if (!this.canReply(id) || id === this.buzzerId) return;
    this.replies.set(id, { reply: 'waiting', text: '' });
    this.next();
  }

  /** Not the buzzer: thinking again (whatever they'd said is off). */
  think(id: string) {
    if (!this.canReply(id) || id === this.buzzerId || !this.replies.delete(id)) return;
    this.changed();
  }

  private canReply(id: string) {
    return this.buzzerId !== null && this.stillIn(id) && !(id === this.buzzerId && this.replies.has(id));
  }

  /** The buzzer has answered, and everyone else here has decided. */
  private get settled() {
    return (
      this.replies.has(this.buzzerId!) &&
      this.ctx.players().every((p) => p.id === this.buzzerId || !p.connected || !this.stillIn(p.id) || this.replies.has(p.id))
    );
  }

  private next() {
    if (this.settled) this.done();
    else this.changed();
  }

  private check() {
    this.checker = setTimeout(() => {
      if (this.settled) this.done();
      else this.check();
    }, PRESENCE_CHECK_MS);
  }

  /** That's it: every answer given, marked, with the points they score out of `worth`. The buzzer always has one. */
  close(worth: number, isRight: (text: string) => boolean): { answers: ShownAnswer[]; shares: Map<string, number> } {
    this.stop();
    const buzzerId = this.buzzerId!;
    this.buzzerId = null;
    const nameOf = (id: string) => this.ctx.players().find((p) => p.id === id)?.name ?? '?';
    const given = [...this.replies].filter(([id, r]) => r.reply === 'answered' && id !== buzzerId).map(([playerId, r]) => ({ playerId, text: r.text }));
    const marked = [{ playerId: buzzerId, text: this.replies.get(buzzerId)?.text ?? '' }, ...given].map((a) => ({ ...a, name: nameOf(a.playerId), correct: isRight(a.text) }));
    this.replies.clear();
    const shares = answerShares(marked, buzzerId);
    return { answers: marked.map((a) => ({ ...a, points: Math.round(worth * (shares.get(a.playerId) ?? 0)) })), shares };
  }

  /** What each player still in is up to, or null for anyone who isn't being asked. */
  replyOf(id: string): Reply | null {
    if (this.buzzerId === null || !this.stillIn(id)) return null;
    return this.replies.get(id)?.reply ?? 'thinking';
  }

  /** What they've said so far (for their own phone only). */
  textOf(id: string) {
    return this.replies.get(id)?.text ?? '';
  }

  stop() {
    if (this.checker) clearTimeout(this.checker);
    this.checker = null;
  }
}
