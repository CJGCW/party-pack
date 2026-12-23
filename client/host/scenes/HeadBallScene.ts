import Phaser from 'phaser';
import { FLOOR_A, FLOOR_B, GOLD, INK, WOOD, ball, shade } from '../art';
import { burst, impact } from '../fx';
import type { BoardView } from '../../../shared/boards';
import { BALL_R, BOARD_H, BOARD_W, HEAD_R, HEAD_Y, throwAt, throwsFor, type HeadState, type Throw } from '../../../shared/games/headBall';
import { Cast, crewFor, spot } from '../crew';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { hex } from '../theme';

type Slot = BoardSlot<HeadState, HeadState>;

const TALL = 158;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The TV during Head Ball: everyone's pitch side by side (see ../boardsScene), the same balls and boots flying at each. */
export class HeadBallScene extends BoardsScene<HeadState> {
  static readonly KEY = 'head-ball';
  protected readonly title = 'HEAD BALL';
  protected readonly scoring = 'best';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;
  private casts = new Map<string, Cast>();
  private throws: Throw[] = [];
  private seed = -1;
  private bonkAt = new Map<string, number>();

  constructor() {
    super(HeadBallScene.KEY);
  }

  protected statusText(board: BoardView<HeadState>) {
    return `${board.boardScore} headed`;
  }

  protected onSnapshot(slot: Slot, prev: HeadState, next: HeadState) {
    if (next.bonks > prev.bonks) {
      this.bonkAt.set(slot.playerId, performance.now());
      impact(this, 0.004);
    }
    if (next.met.length > prev.met.length) {
      const at = this.screenOf(slot, next.x, HEAD_Y - HEAD_R);
      burst(this, at.x, at.y, GOLD, 12);
    }
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    this.casts.set(slot.playerId, new Cast(this, slot.container, TALL * slot.scale));
    g.fillGradientStyle(FLOOR_A, FLOOR_A, shade(FLOOR_B, 0.2), shade(FLOOR_B, 0.2), 1).fillRect(0, 0, BOARD_W, BOARD_H);
    g.fillStyle(0x2f7d4f, 1).fillRect(0, HEAD_Y + 80, BOARD_W, BOARD_H - HEAD_Y - 80);
    g.fillStyle(0x2c7549, 1);
    for (let x = 0; x < BOARD_W; x += 80) g.fillRect(x, HEAD_Y + 80, 40, BOARD_H - HEAD_Y - 80);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, t: number, time: number) {
    const v = this.view!;
    if (v.seed !== this.seed) {
      this.seed = v.seed;
      this.throws = throwsFor(v.seed);
    }
    const prev = slot.prev!.snap;
    const s = slot.curr!.snap;
    const ms = v.phase === 'play' ? v.roundMs + (performance.now() - slot.curr!.at) : 0;
    const met = new Set(s.met);
    for (const th of this.throws) {
      if (th.at > ms) break;
      if (met.has(th.id) || th.at < ms - 4_000) continue;
      const p = throwAt(th, ms)!;
      if (p.y > BOARD_H + 40) continue;
      if (th.boot) {
        // A boot: a chunky L, spinning.
        const a = (ms - th.at) / 120;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const pts = [
          [-14, -18],
          [6, -18],
          [6, 4],
          [22, 4],
          [22, 18],
          [-14, 18],
        ].map(([x, y]) => new Phaser.Math.Vector2(p.x + x * c - y * sn, p.y + x * sn + y * c));
        g.fillStyle(INK, 1).fillPoints(pts, true);
        g.fillStyle(WOOD, 1).fillPoints(pts.map((q) => new Phaser.Math.Vector2(p.x + (q.x - p.x) * 0.8, p.y + (q.y - p.y) * 0.8)), true);
      } else {
        ball(g, p.x, p.y, BALL_R, 0xffffff);
        g.fillStyle(INK, 1).fillCircle(p.x + 2, p.y + 2, BALL_R * 0.3);
      }
    }
    // The player, jumping into a header, seeing stars when stunned.
    const x = lerp(prev.x, s.x, t);
    const bonk = Math.max(0, 1 - (performance.now() - (this.bonkAt.get(slot.playerId) ?? -1e9)) / 250);
    const feet = HEAD_Y + 98;
    const cast = this.casts.get(slot.playerId)!;
    const front = cast.begin();
    spot(g, x, feet, 86, hex(slot.board.color));
    const run = Phaser.Math.Clamp((s.x - prev.x) / 60, -0.2, 0.2);
    cast.put('me', crewFor(this.slots.indexOf(slot), hex(slot.board.color)), x, feet - bonk * 22, TALL, { lean: s.stunMs > 0 ? Math.sin(time / 130) * 0.16 : run, stretch: 1 + bonk * 0.12 });
    cast.end();
    if (s.stunMs > 0) {
      for (let k = 0; k < 3; k++) {
        const a = time / 200 + (k * Math.PI * 2) / 3;
        ball(front, x + Math.cos(a) * 58, HEAD_Y - 50 + Math.sin(a) * 14, 8, GOLD);
      }
    }
  }
}
