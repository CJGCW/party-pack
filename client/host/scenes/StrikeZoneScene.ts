import Phaser from 'phaser';
import type { VolleyBoardView } from '../../../shared/volleys';
import { trackAt } from '../../../shared/volleys';
import {
  BALL_R,
  BOARD_W,
  FRAMES,
  GUTTER_HALF,
  HEAD_PIN_Y,
  LANE_HALF,
  LANE_LEN,
  PIN_R,
  PIN_SPOTS,
  PX,
  RELEASE_Y,
  TOP,
  toBoard,
  type BowlBoardState,
} from '../../../shared/games/strikeZone';
import { DANGER, FLOOR_DARK, GOLD, INK, WOOD, ball, block, shade, softShadow } from '../art';
import { burst, impact, popText, shockwave } from '../fx';
import { VolleyScene, type VolleySlot } from '../volleyScene';
import { COLORS, hex, text } from '../theme';

type Slot = VolleySlot<BowlBoardState>;
type G = Phaser.GameObjects.Graphics;

const BALL_ID = 100;
/** Each player's board: their name, their frames, the whole lane small, and the pins close up along the bottom. */
const W = 640;
/** The close-up starts this far along the lane (the server's board pixels) and runs to the end of the pit. */
const CLOSE_X = 612;
const CLOSE = W / (BOARD_W - CLOSE_X);
const LANE_TOP = TOP;
const LANE_H = GUTTER_HALF * 2 * PX;
const FRAMES_Y = 50;
const FRAMES_H = 44;
const MINI = { x: 18, y: FRAMES_Y + FRAMES_H + 14, scale: (W - 36) / BOARD_W };
const MAIN_Y = MINI.y + LANE_H * MINI.scale + 16;
const H = MAIN_Y + LANE_H * CLOSE;
/** A pin's length lying down (board pixels). */
const PIN_LEN = 34;
/** Where a spot on the lane is on the board, close up. */
const closeUp = (p: { x: number; y: number }) => ({ x: (p.x - CLOSE_X) * CLOSE, y: MAIN_Y + (p.y - LANE_TOP) * CLOSE });

/** What's drawn each frame: the close-up, the small lane, and the frames. */
interface Layers {
  close: G;
  mini: G;
  sheet: G;
  texts: Phaser.GameObjects.Text[];
}

/** The TV during Strike Zone: for everyone, their pins close up, and their whole lane small above them (see ../volleyScene). */
export class StrikeZoneScene extends VolleyScene<BowlBoardState> {
  static readonly KEY = 'strike-zone';
  protected readonly title = 'STRIKE ZONE';
  protected readonly boardW = W;
  protected readonly boardH = H;
  protected shotWord = 'Ball';
  private layers = new Map<string, Layers>();
  /** Balls on each board's score sheet so far, to spot a new one. */
  private rolled = new Map<string, number>();

  constructor() {
    super(StrikeZoneScene.KEY);
  }

  protected statusText(board: VolleyBoardView<BowlBoardState>) {
    return String(board.boardScore);
  }

  protected resultTitle(board: VolleyBoardView<BowlBoardState>) {
    return `${board.boardScore} PINS`;
  }

  protected drawStatic(slot: Slot, g: G) {
    g.fillStyle(FLOOR_DARK, 1).fillRect(0, 0, W, H);
    const add = (x: number, y: number, scale: number) => {
      const layer = this.add.graphics({ x, y }).setScale(scale);
      slot.container.add(layer);
      return layer;
    };
    const closeAt = [-CLOSE_X * CLOSE, MAIN_Y - LANE_TOP * CLOSE, CLOSE] as const;
    this.drawLane(add(...closeAt));
    const close = add(...closeAt);
    // Everything above the close-up goes over it, to cut it off there.
    const over = add(0, 0, 1);
    over.fillStyle(FLOOR_DARK, 1).fillRect(0, 0, W, MAIN_Y);
    over.fillStyle(INK, 1).fillRect(0, MAIN_Y - 5, W, 5);
    const [mw, mh] = [BOARD_W * MINI.scale, LANE_H * MINI.scale];
    over.fillStyle(0x3b3185, 1).fillRoundedRect(MINI.x - 5, MINI.y - 5, mw + 10, mh + 10, 7);
    const miniAt = [MINI.x, MINI.y - LANE_TOP * MINI.scale, MINI.scale] as const;
    const lane = add(...miniAt);
    this.drawLane(lane);
    // Which bit of it's shown close up.
    lane.lineStyle(5, INK, 0.8).strokeRect(CLOSE_X, LANE_TOP + 3, BOARD_W - CLOSE_X - 3, LANE_H - 6);
    const mini = add(...miniAt);
    // Three frames, filled in as they're bowled.
    const w = (W - 36 - (FRAMES - 1) * 10) / FRAMES;
    const texts = Array.from({ length: FRAMES }, (_, f) => {
      const x = 18 + f * (w + 10);
      block(over, x, FRAMES_Y, w, FRAMES_H, 0x3b3185);
      return text(this, x + w / 2, FRAMES_Y + FRAMES_H / 2, '', 30, COLORS.text, { fontStyle: '700' });
    });
    slot.container.add(texts);
    this.layers.set(slot.playerId, { close, mini, sheet: add(0, 0, 1), texts });
    slot.badge.setY(MAIN_Y + 60);
  }

  /** The lane on its side (foul line left, pins right): gutters, wood, the arrows, and the pit. */
  private drawLane(g: G) {
    const foul = toBoard(0, 0).x;
    const end = toBoard(0, LANE_LEN).x;
    const top = toBoard(-GUTTER_HALF, 0).y;
    // Gutters: dark and rounded, deepest in the middle.
    const gutterH = (GUTTER_HALF - LANE_HALF) * PX;
    for (const y of [top, top + LANE_H - gutterH]) {
      g.fillStyle(0x2a2360, 1).fillRect(0, y, BOARD_W, gutterH);
      g.fillStyle(0x1a1442, 1).fillRect(0, y + gutterH * 0.25, BOARD_W, gutterH * 0.5);
    }
    const laneTop = toBoard(-LANE_HALF, 0).y;
    const laneH = LANE_HALF * 2 * PX;
    // Boards of wood, with a shine down the middle and a dark edge.
    const planks = 13;
    for (let i = 0; i < planks; i++) {
      g.fillStyle(shade(WOOD, i % 2 ? 0.14 : 0.06), 1).fillRect(0, laneTop + (i * laneH) / planks, end, laneH / planks + 0.5);
    }
    g.lineStyle(0.6, shade(WOOD, -0.25), 0.4);
    for (let i = 1; i < planks; i++) g.lineBetween(0, laneTop + (i * laneH) / planks, end, laneTop + (i * laneH) / planks);
    g.fillStyle(0xffffff, 0.08).fillRect(0, laneTop + laneH * 0.32, end, laneH * 0.36);
    g.fillStyle(INK, 1).fillRect(0, laneTop - 2, end, 2).fillRect(0, laneTop + laneH, end, 2);
    g.fillStyle(DANGER, 1).fillRect(foul - 3, laneTop, 6, laneH);
    // Arrows a third of the way up.
    g.fillStyle(shade(WOOD, -0.55), 1);
    for (let i = -3; i <= 3; i++) {
      const p = toBoard(i * 0.12, 2.6 + Math.abs(i) * 0.1);
      g.fillTriangle(p.x - 10, p.y - 5, p.x - 10, p.y + 5, p.x + 6, p.y);
    }
    // The pin deck, a mark for each pin, and the pit past it.
    g.fillStyle(0x000000, 0.12).fillRect(toBoard(0, HEAD_PIN_Y - 0.3).x, laneTop, (LANE_LEN - HEAD_PIN_Y + 0.3) * PX, laneH);
    for (const spot of PIN_SPOTS) {
      const p = toBoard(spot.x, spot.y);
      g.fillStyle(shade(WOOD, -0.4), 0.5).fillCircle(p.x, p.y, 3);
    }
    g.fillStyle(INK, 1).fillRect(end, top, BOARD_W - end, LANE_H);
  }

  /** A pin from above, `over` of the way (0 to 1) to lying flat, pointing along `a`. */
  private drawPin(g: G, x: number, y: number, over: number, a: number) {
    const r = PIN_R * PX;
    softShadow(g, x + 1.5, y + 2.5, r * 2.6 + PIN_LEN * over * 0.5, r * 2.2, 0.28);
    if (over < 0.15) {
      ball(g, x, y, r, 0xffffff);
      g.lineStyle(1.8, DANGER, 1).strokeCircle(x, y, r * 0.55);
      return;
    }
    // Its fat end stays about where it was; the neck and head lie out from it.
    const len = PIN_LEN * over;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (k: number) => ({ x: x + c * len * k, y: y + s * len * k });
    const [foot, belly, neck, head] = [at(-0.5), at(-0.18), at(0.24), at(0.55)];
    for (const [grow, color] of [[1.4, INK], [0, 0xf4f1ff]]) {
      g.fillStyle(color, 1).fillCircle(foot.x, foot.y, r * 0.62 + grow).fillCircle(belly.x, belly.y, r * 1.08 + grow).fillCircle(head.x, head.y, r * 0.66 + grow);
      g.lineStyle(r * 1.3 + grow * 2, color, 1).lineBetween(foot.x, foot.y, belly.x, belly.y);
      g.lineStyle(r * 0.85 + grow * 2, color, 1).lineBetween(belly.x, belly.y, head.x, head.y);
    }
    g.lineStyle(r * 0.9, DANGER, 1).lineBetween(neck.x - c * 1.6, neck.y - s * 1.6, neck.x + c * 1.6, neck.y + s * 1.6);
  }

  protected drawBoard(slot: Slot, _g: G, seconds: number, time: number) {
    const s = slot.board.state;
    const layers = this.layers.get(slot.playerId)!;
    const [g, m, sheet] = [layers.close.clear(), layers.mini.clear(), layers.sheet.clear()];
    const aiming = this.view!.phase === 'aim';
    const rec = this.view!.phase === 'fly' ? s.shot : null;
    const frame = rec ? Math.min(rec.frames - 1, seconds * rec.fps) : 0;
    const tracks = new Map((rec?.tracks ?? []).map((t) => [t.id, t]));
    const color = hex(slot.board.color);
    for (const pin of s.pins) {
      const track = tracks.get(pin.id);
      const at = track ? trackAt(track, frame) : 'before';
      if (at === 'gone') continue;
      const { x, y } = typeof at === 'object' ? at : pin;
      // One that's been hit goes over as it slides away (once the ball's done, they're shown as they settled).
      const slid = Math.hypot(x - pin.x, y - pin.y);
      const over = rec && !pin.down ? Math.min(1, slid / 16) : pin.down ? 1 : 0;
      this.drawPin(g, x, y, over, rec && !pin.down ? Math.atan2(y - pin.y, x - pin.x) : Math.PI / 2 - pin.a);
      m.fillStyle(INK, 1).fillCircle(x, y, 9).fillStyle(over > 0.5 ? 0x9a93b8 : 0xffffff, 1).fillCircle(x, y, 6);
    }
    // The ball: rolling, or waiting on the line where it's aimed, with a line up to the pins.
    const track = tracks.get(BALL_ID);
    let rolling: { x: number; y: number } | null = null;
    if (track) {
      const at = trackAt(track, frame);
      if (typeof at === 'object') rolling = at;
    } else if (aiming && !s.sitting) {
      rolling = toBoard(s.aim.x, RELEASE_Y);
      const march = (time / 22) % 22;
      const pins = toBoard(0, HEAD_PIN_Y - 0.25).x;
      for (let x = CLOSE_X - 22; x + march + 11 < pins; x += 22) g.fillStyle(color, 0.75).fillRect(x + march, rolling.y - 1.5, 11, 3);
      for (let x = rolling.x + 20; x + march * 2 + 22 < pins; x += 44) m.fillStyle(color, 0.85).fillRect(x + march * 2, rolling.y - 3.5, 22, 7);
    }
    if (rolling) {
      const r = BALL_R * PX;
      softShadow(g, rolling.x + 2, rolling.y + 4, r * 2.2, r * 1.7);
      ball(g, rolling.x, rolling.y, r, color);
      // Its finger holes, coming round as it rolls.
      const turn = (rolling.x / r) % (Math.PI * 2);
      if (Math.cos(turn) > -0.2) {
        const fx = rolling.x + Math.sin(turn) * r * 0.6;
        g.fillStyle(INK, 0.8).fillCircle(fx, rolling.y - 3, 1.5).fillCircle(fx, rolling.y + 1, 1.5).fillCircle(fx + 3 * Math.cos(turn), rolling.y - 1, 1.5);
      }
      m.fillStyle(INK, 1).fillCircle(rolling.x, rolling.y, 19).fillStyle(color, 1).fillCircle(rolling.x, rolling.y, 14);
    }
    // Frames so far.
    let latest = '';
    let balls = 0;
    s.frames.forEach((f, i) => {
      // Each ball's mark; a ball making ten with the one before is a spare.
      let run = 0;
      const marks = f.map((p) => {
        if (p === null) return '';
        const spare = run > 0 && run + p === 10;
        run = spare || p === 10 ? 0 : run + p;
        balls++;
        latest = spare ? '/' : p === 10 ? 'X' : p === 0 ? '-' : String(p);
        return latest;
      });
      layers.texts[i]?.setText(marks.join('  ').trim());
    });
    // The frame being bowled, picked out in gold.
    if (aiming) {
      const w = (W - 36 - (FRAMES - 1) * 10) / FRAMES;
      sheet.lineStyle(4, GOLD, 0.9).strokeRoundedRect(18 + s.frame * (w + 10), FRAMES_Y, w, FRAMES_H, 8);
    }
    this.markBall(slot, balls, latest);
    if (s.sitting && aiming) sheet.fillStyle(0x0a0720, 0.45).fillRect(0, MAIN_Y, W, H - MAIN_Y);
  }

  /** A new ball on the sheet: strikes and spares get their moment, at the pins. */
  private markBall(slot: Slot, balls: number, mark: string) {
    const seen = this.rolled.get(slot.playerId) ?? 0;
    this.rolled.set(slot.playerId, balls);
    if (balls <= seen || (mark !== 'X' && mark !== '/')) return;
    const pins = closeUp(toBoard(0, HEAD_PIN_Y + 0.4));
    const [x, y] = [slot.x + pins.x * slot.scale, slot.y + pins.y * slot.scale];
    burst(this, x, y, GOLD, mark === 'X' ? 70 : 40);
    shockwave(this, x, y, GOLD, mark === 'X' ? 220 : 140);
    popText(this, x - 120, y, mark === 'X' ? 'STRIKE!' : 'SPARE!', COLORS.accent, mark === 'X' ? 84 : 64);
    if (mark === 'X') impact(this, 0.006);
  }
}
