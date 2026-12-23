import Phaser from 'phaser';
import { DANGER, GOLD, INK, SEA, SKY, STONE, WOOD, block, duskSky, shade } from '../art';
import { burst, popText } from '../fx';
import type { BoardView } from '../../../shared/boards';
import { BOARD_H, BOARD_PX, BOARD_W, LAUNCH, RINGS, WORLD_H, targetFor, type GlideState } from '../../../shared/games/glideDrop';
import { Cast, crewFor } from '../crew';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { hex } from '../theme';

type Slot = BoardSlot<GlideState, GlideState>;

const SEA_Y = 40 + WORLD_H * BOARD_PX;
const at = (x: number, y: number) => ({ x: x * BOARD_PX, y: SEA_Y - y * BOARD_PX });
const TALL = 30;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const RING_COLORS = [GOLD, DANGER, 0xffffff, SKY];

/** The TV during Glide Drop: everyone's flight from the side (see ../boardsScene), the ramp, the sea and the target. */
export class GlideDropScene extends BoardsScene<GlideState> {
  static readonly KEY = 'glide-drop';
  protected readonly title = 'GLIDE DROP';
  protected readonly scoring = 'best';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;

  private casts = new Map<string, Cast>();

  constructor() {
    super(GlideDropScene.KEY);
  }

  protected statusText(board: BoardView<GlideState>) {
    return `${board.boardScore} · flight ${Math.min(3, board.state.flight + 1)}/3`;
  }

  protected onSnapshot(slot: Slot, prev: GlideState, next: GlideState) {
    if (prev.status === 'landed' || next.status !== 'landed') return;
    const p = at(next.x, 0);
    const s = this.screenOf(slot, p.x, p.y);
    burst(this, s.x, s.y, next.last ? GOLD : SKY, next.last ? 40 : 20);
    if (next.last) popText(this, s.x, s.y - 40, `+${next.last}`, '#ffd166', 44);
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    this.casts.set(slot.playerId, new Cast(this, slot.container, TALL * slot.scale));
    duskSky(g, 0, 0, BOARD_W, SEA_Y);
    g.fillStyle(SEA, 1).fillRect(0, SEA_Y, BOARD_W, BOARD_H - SEA_Y);
    g.fillStyle(0xffffff, 0.12).fillRect(0, SEA_Y, BOARD_W, 4);
    // The cliff and ramp it launches from.
    const top = at(LAUNCH.x, LAUNCH.y);
    block(g, -20, top.y + 6, top.x + 26, SEA_Y - top.y + 10, STONE);
    g.lineStyle(7, INK, 1).lineBetween(0, top.y - 10, top.x + 6, top.y + 4);
    g.lineStyle(4, WOOD, 1).lineBetween(0, top.y - 10, top.x + 6, top.y + 4);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, t: number, time: number) {
    const v = this.view!;
    const cast = this.casts.get(slot.playerId)!;
    cast.begin();
    const who = crewFor(this.slots.indexOf(slot), hex(slot.board.color));
    const prev = slot.prev!.snap;
    const s = slot.curr!.snap;
    // This flight's target: rings on a float.
    const tx = targetFor(v.seed, s.flight);
    for (let i = RINGS.length - 1; i >= 0; i--) {
      const p = at(tx, 0);
      g.fillStyle(RING_COLORS[i], 1).fillEllipse(p.x, p.y + 2, RINGS[i][0] * 2 * BOARD_PX, 10);
    }
    if (s.status === 'done') return cast.end();
    const same = prev.flight === s.flight && prev.status === s.status;
    const x = same ? lerp(prev.x, s.x, t) : s.x;
    const y = same ? lerp(prev.y, s.y, t) : s.y;
    const a = same ? lerp(prev.angle, s.angle, t) : s.angle;
    const p = at(x, y);
    if (s.status === 'landed') {
      // A splash, or a bullseye.
      const k = (time % 600) / 600;
      g.lineStyle(3, s.last ? GOLD : 0xffffff, 1 - k).strokeEllipse(p.x, SEA_Y, 20 + 40 * k, 8 + 10 * k);
      // Standing on the float, or just a head above the water.
      cast.put('me', who, p.x, s.last ? SEA_Y + 1 : SEA_Y + 16 + Math.sin(time / 200) * 2, TALL);
      if (!s.last) cast.front.fillStyle(SEA, 1).fillRect(p.x - 22, SEA_Y + 1, 44, 26);
      return cast.end();
    }
    const c = Math.cos(-a);
    const sn = Math.sin(-a);
    const pt = (dx: number, dy: number) => new Phaser.Math.Vector2(p.x + dx * c - dy * sn, p.y + dx * sn + dy * c);
    const color = hex(slot.board.color);
    // Hanging under their wing, or dropping like a stone with it folded.
    if (s.open) {
      g.lineStyle(1.5, INK, 1);
      for (const px of [-14, 14]) g.lineBetween(pt(px, -16).x, pt(px, -16).y, p.x, p.y - 2);
      g.fillStyle(INK, 1).fillPoints([pt(-25, -13), pt(27, -14), pt(4, -27)], true);
      g.fillStyle(color, 1).fillPoints([pt(-21, -15), pt(22, -16), pt(4, -25)], true);
      g.fillStyle(shade(color, 0.5), 1).fillPoints([pt(-3, -15), pt(8, -15.5), pt(4, -25)], true);
    }
    cast.put('me', who, p.x, p.y + 4, TALL, { middle: true, lean: s.open ? -a * 0.6 : -a + 1.2 });
    cast.end();
  }
}
