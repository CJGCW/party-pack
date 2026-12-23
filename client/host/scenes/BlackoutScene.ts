import Phaser from 'phaser';
import type { BoardView } from '../../../shared/boards';
import { SIZE, isLit, type BlackoutState } from '../../../shared/games/blackout';
import { GOLD, INK, shade } from '../art';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { burst, popText } from '../fx';
import { COLORS, text } from '../theme';

type Slot = BoardSlot<BlackoutState, BlackoutState>;

const W = 500;
const TOP = 96;
const PAD = 26;
const CELL = (W - PAD * 2) / SIZE;
const H = TOP + W;
const WALL = 0x3a3174;

/** The TV during Blackout: everyone's building, with its lights going on and off. */
export class BlackoutScene extends BoardsScene<BlackoutState> {
  static readonly KEY = 'blackout';
  protected readonly title = 'BLACKOUT';
  protected readonly scoring = 'best' as const;
  protected readonly boardW = W;
  protected readonly boardH = H;
  private labels = new Map<string, Phaser.GameObjects.Text>();

  constructor() {
    super(BlackoutScene.KEY);
  }

  protected statusText(board: BoardView<BlackoutState>) {
    return `${board.boardScore} pts`;
  }

  protected resultTitle(board: BoardView<BlackoutState>) {
    return { title: `${board.state.building} ASLEEP`, good: board.place === 1 && board.boardScore > 0 };
  }

  protected onSnapshot(slot: Slot, prev: BlackoutState, next: BlackoutState) {
    if (next.building <= prev.building) return;
    const at = this.screenOf(slot, W / 2, TOP + W / 2);
    burst(this, at.x, at.y, GOLD, 24);
    popText(this, at.x, at.y, `+${next.last}`, COLORS.accent, 48);
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    g.fillStyle(0xfff0c9, 1).fillCircle(W - 44, 66, 15);
    for (let i = 0; i < 8; i++) g.fillRect(30 + i * 50, 48 + ((i * 17) % 30), 3, 3);
    g.fillStyle(shade(WALL, 0.15), 1).fillRect(6, TOP - 10, W - 12, 14);
    g.fillStyle(WALL, 1).fillRect(12, TOP, W - 24, W);
    const label = text(this, W / 2, TOP - 28, '', 24, COLORS.text, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 5 });
    slot.container.add(label);
    this.labels.set(slot.playerId, label);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics) {
    const s = slot.curr!.snap;
    this.labels.get(slot.playerId)?.setText(`Building ${s.building + 1} · ${s.taps} ${s.taps === 1 ? 'tap' : 'taps'}`);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const x = PAD + (i % SIZE) * CELL + 7;
      const y = TOP + PAD + Math.floor(i / SIZE) * CELL + 7;
      const w = CELL - 14;
      const on = isLit(s.lights, i);
      g.fillStyle(INK, 1).fillRoundedRect(x - 4, y - 4, w + 8, w + 8, 10);
      g.fillStyle(on ? GOLD : 0x251d55, 1).fillRoundedRect(x, y, w, w, 7);
      if (on) g.fillStyle(0xfff0c9, 1).fillRect(x + 6, y + 6, w - 12, w * 0.3);
      g.fillStyle(on ? 0xb9803f : INK, 1).fillRect(x + w / 2 - 2, y, 4, w).fillRect(x, y + w / 2 - 2, w, 4);
    }
  }
}
