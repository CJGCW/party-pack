import Phaser from 'phaser';
import { FLOOR_A, FLOOR_B, FLOOR_DARK, GOLD, INK } from '../art';
import type { VolleyBoardView } from '../../../shared/volleys';
import { BOARD_H, BOARD_W, WALK_MS, walked, type WindBoardState } from '../../../shared/games/windUp';
import { Cast, crewFor, spot } from '../crew';
import { VolleyScene, type VolleySlot } from '../volleyScene';
import { hex } from '../theme';

type Slot = VolleySlot<WindBoardState>;

/** The lane: everyone starts here and the far end is the longest walk (with room to spare). */
const START_X = 90;
const END_X = BOARD_W - 60;
const TALL = 112;
const GROUND = BOARD_H - 26;

/** The TV during Wind-Up Race: a lane each, wound up while everyone winds, then all walking at once. */
export class WindUpScene extends VolleyScene<WindBoardState> {
  static readonly KEY = 'wind-up';
  protected readonly title = 'WIND-UP RACE';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;
  private casts = new Map<string, Cast>();
  protected shotWord = 'Walk';

  constructor() {
    super(WindUpScene.KEY);
  }

  protected statusText(board: VolleyBoardView<WindBoardState>) {
    return this.view?.phase === 'aim' ? `${board.state.energy} wound` : `${board.boardScore} m`;
  }

  protected resultTitle(board: VolleyBoardView<WindBoardState>) {
    return `${board.boardScore} m`;
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    this.casts.set(slot.playerId, new Cast(this, slot.container, TALL * slot.scale));
    g.fillGradientStyle(FLOOR_DARK, FLOOR_DARK, FLOOR_A, FLOOR_A, 1).fillRect(0, 0, BOARD_W, BOARD_H);
    g.fillStyle(FLOOR_B, 1).fillRect(0, GROUND, BOARD_W, BOARD_H - GROUND);
    g.fillStyle(INK, 1).fillRect(0, GROUND, BOARD_W, 4);
    for (let x = START_X; x < BOARD_W; x += 100) g.fillStyle(0x8b7cf6, 0.25).fillRect(x, GROUND, 3, 10);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, seconds: number, time: number) {
    const v = this.view!;
    const s = slot.board.state;
    // The longest walk this time sets the scale (so they all fit).
    const longest = Math.max(1, ...v.boards.map((b) => b.state.distance));
    const t = v.phase === 'fly' ? (seconds * 1000) / WALK_MS : v.phase === 'aim' ? 0 : 1;
    const metres = walked(s.distance, t);
    const x = START_X + (metres / longest) * (END_X - START_X) * 0.95;
    const moving = v.phase === 'fly' && t < 1 && s.distance > 0;
    const step = moving ? Math.sin(time / 70) : 0;
    const color = hex(slot.board.color);
    // The key in their back (spinning while they walk, or as it's wound), then them, waddling.
    spot(g, x, GROUND + 4, 76, color);
    const spin = v.phase === 'aim' ? s.energy / 20 : moving ? time / 60 : 0;
    const kx = x - 50;
    const ky = GROUND - 48;
    const wide = 24 * Math.abs(Math.cos(spin)) + 5;
    g.lineStyle(13, INK, 1).lineBetween(x - 20, ky, kx, ky).lineStyle(7, GOLD, 1).lineBetween(x - 20, ky, kx, ky);
    for (const side of [-1, 1]) {
      g.fillStyle(INK, 1).fillEllipse(kx - 6, ky + side * wide * 0.5, 22, wide + 8);
      g.fillStyle(GOLD, 1).fillEllipse(kx - 6, ky + side * wide * 0.5, 14, wide);
    }
    const cast = this.casts.get(slot.playerId)!;
    cast.begin();
    cast.put('me', crewFor(this.slots.indexOf(slot), color), x, GROUND + 6 - Math.abs(step) * 5, TALL, { lean: step * 0.13 + (v.phase === 'aim' && s.energy ? Math.sin(time / 28) * 0.02 : 0) });
    cast.end();
    if (v.phase !== 'aim' && s.distance > 0) g.fillStyle(0xffffff, 0.15).fillRect(START_X, GROUND - 4, x - START_X, 4);
  }
}
