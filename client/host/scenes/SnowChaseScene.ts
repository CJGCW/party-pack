import Phaser from 'phaser';
import { DANGER, GOLD, INK, SKY, WOOD, ball, softShadow } from '../art';
import type { BoardView, BoardsHostView } from '../../../shared/boards';
import {
  GATE_WIDTH,
  ROW_GAP,
  SKIER_R,
  SKIER_SCREEN_Y,
  TREE_R,
  VIEW_H,
  VIEW_W,
  gateInRow,
  treesInRow,
  type SnowBoardState,
} from '../../../shared/games/snowChase';
import { Cast, crewFor, type CrewMember } from '../crew';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { hex } from '../theme';

type Slot = BoardSlot<SnowBoardState, SnowBoardState>;

const TALL = 92;
/** The beast: a Wumble as big as a barn, white with snow. */
const BEAST_TALL = 270;
const BEAST: CrewMember = { kind: 'w', traits: [0, 4, 0, 0] };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The TV during Snow Chase: everyone's run side by side (see ../boardsScene). The slope comes from
 * the round's seed; each skier, and the beast behind them, from the server.
 */
export class SnowChaseScene extends BoardsScene<SnowBoardState> {
  static readonly KEY = 'snow-chase';
  protected readonly title = 'SNOW CHASE';
  protected readonly scoring = 'survival';
  protected readonly boardW = VIEW_W;
  protected readonly boardH = VIEW_H;
  protected endedBanner = 'CAUGHT!';
  private casts = new Map<string, Cast>();
  private seed = 0;

  constructor() {
    super(SnowChaseScene.KEY);
  }

  protected roundLabel(view: BoardsHostView<SnowBoardState>) {
    this.seed = view.seed;
    return `Round ${view.puzzleNumber} of ${view.totalPuzzles}`;
  }

  protected statusText(board: BoardView<SnowBoardState>) {
    return `${board.state.gates} gates`;
  }

  protected resultTitle(board: BoardView<SnowBoardState>) {
    return board.endedAtMs === null ? { title: 'GOT AWAY!', good: true } : { title: `CAUGHT AT ${Math.floor(board.endedAtMs / 1000)}s`, good: false };
  }


  /** Snow. */
  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    this.casts.set(slot.playerId, new Cast(this, slot.container, BEAST_TALL * slot.scale));
    g.fillGradientStyle(0x7f78cc, 0x7f78cc, 0x5a52a8, 0x5a52a8, 1).fillRect(0, 0, VIEW_W, VIEW_H);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, t: number, time: number) {
    const prev = slot.prev!.snap;
    const curr = slot.curr!.snap;
    const y = lerp(prev.y, curr.y, t);
    const x = lerp(prev.x, curr.x, t);
    const top = y - SKIER_SCREEN_Y;
    const screenY = (wy: number) => wy - top;

    // Gates and trees in view (further down drawn last, so they overlap properly).
    const first = Math.floor(top / ROW_GAP) - 1;
    const last = Math.ceil((top + VIEW_H) / ROW_GAP) + 1;
    for (let n = first; n <= last; n++) {
      const gate = gateInRow(this.seed, n);
      if (gate) {
        const gy = screenY(gate.y);
        for (const [fx, color] of [[gate.left, DANGER], [gate.left + GATE_WIDTH, SKY]] as const) {
          g.lineStyle(7, INK, 1).lineBetween(fx, gy, fx, gy - 72);
          g.fillStyle(color, 1).fillTriangle(fx, gy - 70, fx + (fx === gate.left ? 40 : -40), gy - 58, fx, gy - 46);
        }
        g.lineStyle(3, 0x4a4570, 0.25).lineBetween(gate.left, gy, gate.left + GATE_WIDTH, gy);
      }
      for (const tree of treesInRow(this.seed, n)) {
        const ty = screenY(tree.y);
        if (ty < -100 || ty > VIEW_H + 60) continue;
        softShadow(g, tree.x + 10, ty + 8, TREE_R * 2.2, TREE_R * 0.7, 0.16);
        g.fillStyle(INK, 1).fillRect(tree.x - 10, ty - 14, 20, 26);
        g.fillStyle(WOOD, 1).fillRect(tree.x - 7, ty - 14, 14, 22);
        g.fillStyle(INK, 1).fillTriangle(tree.x - TREE_R * 1.5, ty - 7, tree.x + TREE_R * 1.5, ty - 7, tree.x, ty - TREE_R * 4);
        g.fillStyle(0x2f7d4f, 1).fillTriangle(tree.x - TREE_R * 1.3, ty - 10, tree.x + TREE_R * 1.3, ty - 10, tree.x, ty - TREE_R * 3);
        g.fillStyle(0x4cd37a, 1).fillTriangle(tree.x - TREE_R, ty - TREE_R * 1.4, tree.x + TREE_R, ty - TREE_R * 1.4, tree.x, ty - TREE_R * 3.6);
        g.fillStyle(0xffffff, 0.8).fillTriangle(tree.x - TREE_R * 0.4, ty - TREE_R * 3.1, tree.x + TREE_R * 0.4, ty - TREE_R * 3.1, tree.x, ty - TREE_R * 3.6);
      }
    }

    // The skier, on skis pointing the way they're going (flat on their back after a crash).
    const cast = this.casts.get(slot.playerId)!;
    cast.begin();
    const who = crewFor(this.slots.indexOf(slot), hex(slot.board.color));
    const sy = SKIER_SCREEN_Y;
    const chased = curr.beastBehind !== null && slot.board.endedAtMs === null;
    const by = chased ? sy - lerp(prev.beastBehind ?? curr.beastBehind!, curr.beastBehind!, t) : -1e9;
    if (by > -100) this.beast(cast, x, by, time);
    if (curr.crashed) {
      cast.put('me', who, x, sy, TALL, { middle: true, lean: 1.45 });
      for (let k = 0; k < 3; k++) {
        const a = time / 200 + (k * Math.PI * 2) / 3;
        ball(cast.front, x + 40 + Math.cos(a) * 34, sy + Math.sin(a) * 12, 7, GOLD);
      }
    } else {
      const h = lerp(prev.heading, curr.heading, t);
      const dx = Math.sin(h) * 40;
      const dy = Math.cos(h) * 40;
      softShadow(g, x + 4, sy + SKIER_R + 8, SKIER_R * 3, SKIER_R, 0.2);
      for (const [width, color] of [[14, INK], [8, hex(slot.board.color)]]) {
        g.lineStyle(width, color, 1);
        for (const side of [-12, 12]) g.lineBetween(x + side - dx, sy - dy + 14, x + side + dx, sy + dy + 14);
      }
      cast.put('me', who, x, sy + 24, TALL, { lean: -h * 0.3 });
    }
    cast.end();

    // The beast, closing in from behind (a warning at the top while it's still out of sight).
    if (chased && by <= -100) {

        const warn = Math.min(1, 1 - (curr.beastBehind! - SKIER_SCREEN_Y) / 600);
        g.fillStyle(DANGER, 0.25 + 0.5 * Math.max(0, warn) * (0.5 + 0.5 * Math.sin(time / 90))).fillRect(0, 0, VIEW_W, 18);
    }
  }

  /** The snow beast: an enormous snowy Wumble, cross, waddling after you and kicking up snow. */
  private beast(cast: Cast, x: number, y: number, time: number) {
    const step = Math.sin(time / 110);
    const feet = y + 90 - Math.abs(step) * 12;
    const lean = step * 0.09;
    cast.put('beast', BEAST, x, feet, BEAST_TALL, { lean, look: 'snow' });
    const g = cast.front;
    for (let k = 0; k < 7; k++) g.fillStyle(0xffffff, 0.85).fillCircle(x - 96 + k * 32, y + 96 + Math.sin(time / 90 + k * 2) * 8, 20 + (k % 3) * 5);
    // Eyebrows, leaning with it.
    const at = (px: number, py: number) => ({ x: x + (px * Math.cos(lean) - py * Math.sin(lean)), y: feet + (px * Math.sin(lean) + py * Math.cos(lean)) });
    for (const side of [-1, 1]) {
      const [a, b] = [at(side * 52, -BEAST_TALL * 0.65), at(side * 10, -BEAST_TALL * 0.585)];
      g.lineStyle(13, INK, 1).lineBetween(a.x, a.y, b.x, b.y);
    }
  }
}
