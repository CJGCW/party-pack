import Phaser from 'phaser';
import { DANGER, FLOOR_A, FLOOR_DARK, GOLD, GOOD, INK, SKY, STONE, WOOD, block, shade } from '../art';
import { burst } from '../fx';
import type { BoardView } from '../../../shared/boards';
import { CELL, COLS, ROWS, WALKERS, WALKER_LEVELS, WALKER_TALL, walkerArt, type RescueState } from '../../../shared/games/walkerRescue';
import { Cast } from '../crew';
import { BoardsScene, type BoardSlot } from '../boardsScene';

type Slot = BoardSlot<RescueState, RescueState>;

const TOP = 30;
const BOARD_W = COLS * CELL;
const BOARD_H = TOP + ROWS * CELL;

/** The TV during Walker Rescue: everyone's level side by side (see ../boardsScene), the earth as it's dug and built, and their walkers. */
export class WalkerRescueScene extends BoardsScene<RescueState> {
  static readonly KEY = 'walker-rescue';
  protected readonly title = 'WALKER RESCUE';
  protected readonly scoring = 'best';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;
  private casts = new Map<string, Cast>();
  private drawn = new Map<string, Phaser.GameObjects.Graphics>();

  constructor() {
    super(WalkerRescueScene.KEY);
  }

  protected statusText(board: BoardView<RescueState>) {
    return `${board.state.saved}/${WALKERS} saved`;
  }

  protected onSnapshot(slot: Slot, prev: RescueState, next: RescueState) {
    if (next.saved > prev.saved) {
      const exit = WALKER_LEVELS[next.level].exit;
      const at = this.screenOf(slot, exit.x * CELL, TOP + (exit.y - 1) * CELL);
      burst(this, at.x, at.y, GOOD, 16);
    }
  }

  /** The earth's drawn when it changes (digging and building). */
  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    this.casts.set(slot.playerId, new Cast(this, slot.container, WALKER_TALL * slot.scale));
    this.drawn.set(slot.playerId, g);
    g.setData('grid', '');
  }

  private drawEarth(g: Phaser.GameObjects.Graphics, s: RescueState) {
    g.clear().fillGradientStyle(FLOOR_DARK, FLOOR_DARK, FLOOR_A, FLOOR_A, 1).fillRect(0, 0, BOARD_W, BOARD_H);
    for (let y = 0; y < ROWS; y++) {
      // Runs of the same cell along each row, as one rectangle.
      let x = 0;
      while (x < COLS) {
        const ch = s.grid[y * COLS + x];
        let end = x + 1;
        while (end < COLS && s.grid[y * COLS + end] === ch) end++;
        if (ch !== '.') {
          const color = ch === 'S' ? STONE : shade(WOOD, -0.2);
          g.fillStyle(color, 1).fillRect(x * CELL, TOP + y * CELL, (end - x) * CELL, CELL);
          // Light on anything open to the air above.
          for (let c = x; c < end; c++) if (s.grid[(y - 1) * COLS + c] === '.') g.fillStyle(shade(color, 0.3), 1).fillRect(c * CELL, TOP + y * CELL, CELL, 2.5);
        }
        x = end;
      }
    }
    const level = WALKER_LEVELS[s.level];
    // The door, and the exit (a green arch).
    block(g, level.door.x * CELL - 12, TOP + (level.door.y - 3) * CELL, 24, 3 * CELL, shade(WOOD, -0.35));
    block(g, level.exit.x * CELL - 14, TOP + (level.exit.y - 3) * CELL, 28, 3 * CELL + 2, GOOD);
    g.fillStyle(INK, 1).fillRect(level.exit.x * CELL - 6, TOP + (level.exit.y - 2) * CELL, 12, 2 * CELL + 2);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, _t: number, time: number) {
    const s = slot.curr!.snap;
    const back = this.drawn.get(slot.playerId);
    if (back && back.getData('grid') !== s.grid) {
      back.setData('grid', s.grid);
      this.drawEarth(back, s);
    }
    // The skills put on the level, waiting for a walker (blocks stay).
    for (const m of s.marks ?? []) {
      const x = m.x * CELL + CELL / 2;
      const foot = TOP + (m.y + 1) * CELL;
      if (m.skill === 'block') g.fillStyle(DANGER, 1).fillRect(x - 4, foot - 18, 8, 18).fillStyle(0xffffff, 1).fillRect(x - 4, foot - 13, 8, 3).fillRect(x - 4, foot - 6, 8, 3);
      else if (m.skill === 'dig') g.fillStyle(GOLD, 1).fillTriangle(x - 6, foot - 12, x + 6, foot - 12, x, foot - 2).fillRect(x - 2, foot - 20, 4, 9);
      else if (m.skill === 'build') for (let i = 0; i < 3; i++) g.fillStyle(SKY, 1).fillRect(x - 6 + i * 4, foot - 4 - i * 4, 12 - i * 4, 4);
      else g.fillStyle(0xffffff, 0.9).slice(x, foot - 10, 7, Math.PI, 0, false).fillPath().fillRect(x - 1, foot - 10, 2, 8);
    }
    const cast = this.casts.get(slot.playerId)!;
    const front = cast.begin();
    for (const w of s.walkers) {
      const x = w.x * CELL + CELL / 2;
      const y = TOP + w.y * CELL + CELL;
      // Waddling along, shaking as they dig, heads down as they build.
      const lean = w.doing === 'walk' ? Math.sin(time / 90 + w.id) * 0.14 : w.doing === 'dig' ? Math.sin(time / 30) * 0.12 : w.doing === 'build' ? w.dir * 0.22 : 0;
      cast.put(`${w.id}`, walkerArt(w.id), x, y + 1, WALKER_TALL, { lean });
      if (w.floater) {
        front.lineStyle(1.5, INK, 1).lineBetween(x, y - 20, x, y - 34);
        front.fillStyle(INK, 1).slice(x, y - 33, 13, Math.PI, 0, false).fillPath();
        front.fillStyle(0xffffff, 1).slice(x, y - 34, 11, Math.PI, 0, false).fillPath();
      }
    }
    cast.end();
  }
}
