import Phaser from 'phaser';
import { DANGER, FLOOR_A, FLOOR_B, GOLD, INK, SKY, STONE, WOOD, block, shade } from '../art';
import { burst } from '../fx';
import type { BoardView } from '../../../shared/boards';
import { BAR_END, BAR_START, BAR_Y, BOARD_H, BOARD_W, LIVES, type BarState } from '../../../shared/games/barDash';
import { BOT_COLORS, Cast, crewFor, spot } from '../crew';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { hex } from '../theme';

type Slot = BoardSlot<BarState, BarState>;

/** Customers, and you. */
const TALL = 62;
const YOU_TALL = 76;
/** A lost life flashes for this long. */
const OOPS_MS = 400;

/** The TV during Bar Dash: everyone's four bars side by side (see ../boardsScene): customers coming, drinks and glasses sliding. */
export class BarDashScene extends BoardsScene<BarState> {
  static readonly KEY = 'bar-dash';
  protected readonly title = 'BAR DASH';
  protected readonly scoring = 'best';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;
  private casts = new Map<string, Cast>();
  private oopsAt = new Map<string, number>();

  constructor() {
    super(BarDashScene.KEY);
  }

  protected statusText(board: BoardView<BarState>) {
    return `${board.boardScore} served · ${'♥'.repeat(board.state.lives)}${'♡'.repeat(Math.max(0, LIVES - board.state.lives))}`;
  }

  protected onSnapshot(slot: Slot, prev: BarState, next: BarState) {
    if (next.oops > prev.oops) {
      this.oopsAt.set(slot.playerId, performance.now());
      const at = this.screenOf(slot, BAR_END + 40, BAR_Y[next.bar]);
      burst(this, at.x, at.y, DANGER, 30);
    }
    // A drink landing with a customer: sparks at your end of the bar.
    if (next.served > prev.served) {
      const at = this.screenOf(slot, BAR_END - 40, BAR_Y[next.bar]);
      burst(this, at.x, at.y, GOLD, 10);
    }
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    for (let i = 0; i * 44 < BOARD_H; i++) g.fillStyle(i % 2 ? FLOOR_A : FLOOR_B, 1).fillRect(0, i * 44, BOARD_W, 44);
    for (const y of BAR_Y) {
      block(g, BAR_START - 6, y + 12, BAR_END - BAR_START + 12, 26, WOOD);
      // The door at the far end, and the taps at yours.
      block(g, BAR_START - 38, y - 32, 30, 66, shade(WOOD, -0.35));
      block(g, BAR_END + 10, y - 22, 18, 42, STONE);
    }
    this.casts.set(slot.playerId, new Cast(this, slot.container, YOU_TALL * slot.scale));
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, t: number, time: number) {
    const prev = slot.prev!.snap;
    const s = slot.curr!.snap;
    // Slide things on between updates (by their own speed would need more; following the last two is smooth enough).
    const ease = (list: number[], before: number[], i: number) => (before.length === list.length ? before[i + 1] + (list[i + 1] - before[i + 1]) * t : list[i + 1]);
    const cast = this.casts.get(slot.playerId)!;
    const front = cast.begin();
    for (let i = 0; i < s.customers.length; i += 2) {
      const y = BAR_Y[s.customers[i]];
      const x = ease(s.customers, prev.customers, i);
      // Any old Wumble or robot, but the same one all the way down the bar.
      const n = s.who[i / 2];
      const going = s.customers[i + 1] >= (prev.customers[i + 1] ?? 0);
      cast.put(`c${n}`, crewFor(n * 5 + 3, BOT_COLORS[n % BOT_COLORS.length]), x, y + 15, TALL, { lean: going ? Math.sin(time / 110 + n) * 0.07 : -0.3 });
    }
    for (let i = 0; i < s.drinks.length; i += 2) {
      const y = BAR_Y[s.drinks[i]];
      const x = ease(s.drinks, prev.drinks, i);
      block(front, x - 10, y - 6, 20, 24, GOLD);
      front.fillStyle(0xffffff, 1).fillRoundedRect(x - 11, y - 11, 22, 9, 4);
    }
    for (let i = 0; i < s.glasses.length; i += 2) {
      const y = BAR_Y[s.glasses[i]];
      const x = ease(s.glasses, prev.glasses, i);
      front.fillStyle(SKY, 0.25).fillRoundedRect(x - 9, y - 5, 18, 22, 4);
      front.lineStyle(3, INK, 1).strokeRoundedRect(x - 10, y - 6, 20, 24, 5);
      front.lineStyle(2, 0xbfe9ff, 1).strokeRoundedRect(x - 8, y - 4, 16, 20, 4);
    }
    // You, at your bar's taps.
    const y = BAR_Y[s.bar];
    const oops = performance.now() - (this.oopsAt.get(slot.playerId) ?? -1e9) < OOPS_MS;
    spot(g, BAR_END + 36, y + 24, 40, hex(slot.board.color));
    cast.put('me', crewFor(this.slots.indexOf(slot), hex(slot.board.color)), BAR_END + 36, y + 26, YOU_TALL, { tint: oops ? DANGER : 0xffffff, lean: oops ? Math.sin(time / 40) * 0.12 : 0 });
    cast.end();
    if (oops) front.fillStyle(DANGER, 0.15 + 0.1 * Math.sin(time / 40)).fillRect(0, 0, BOARD_W, BOARD_H);
  }
}
