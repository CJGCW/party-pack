import Phaser from 'phaser';
import { DANGER, FLOOR_DARK, GOLD, block, glow } from '../art';
import { burst } from '../fx';
import type { BoardView } from '../../../shared/boards';
import { COLS, LIVES, MAZE, ROWS, TILE, findIn, type MuncherState } from '../../../shared/games/mazeMuncher';
import { Cast, spot, type CrewMember } from '../crew';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { hex } from '../theme';

type Slot = BoardSlot<MuncherState, MuncherState>;

const TOP = 30;
const BOARD_W = COLS * TILE;
const BOARD_H = TOP + ROWS * TILE;
const TALL = 42;
/** The robots after you, by kind (each its own paint; ones from a rival are the last). You're always a Wumble. */
const ROBOTS: CrewMember[] = [0, 1, 3, 4, 2].map((paint, i) => ({ kind: 'b', traits: [paint, i, [2, 1, 3, 0, 4][i], [0, 1, 2, 4, 3][i]] }));
const SIDE: Record<MuncherState['dir'], number> = { right: 1, down: 0, left: -1, up: 0 };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const near = (a: number, b: number) => Math.abs(a - b) < 1.5;
const START = findIn('P');

/** The TV during Maze Muncher: everyone's maze side by side (see ../boardsScene): dots, the robots after them (scared or not), and their hungry Wumble. */
export class MazeMuncherScene extends BoardsScene<MuncherState> {
  static readonly KEY = 'maze-muncher';
  protected readonly title = 'MAZE MUNCHER';
  protected readonly scoring = 'best';
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;

  private casts = new Map<string, Cast>();

  constructor() {
    super(MazeMuncherScene.KEY);
  }

  protected statusText(board: BoardView<MuncherState>) {
    return `${board.boardScore} · ${'♥'.repeat(board.state.lives)}${'♡'.repeat(Math.max(0, LIVES - board.state.lives))}`;
  }

  protected onSnapshot(slot: Slot, prev: MuncherState, next: MuncherState) {
    if (next.lives < prev.lives) {
      const at = this.screenOf(slot, prev.x * TILE + TILE / 2, TOP + prev.y * TILE + TILE / 2);
      burst(this, at.x, at.y, hex(slot.board.color), 30);
    }
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    const cast = new Cast(this, slot.container, TALL * slot.scale);
    for (const r of ROBOTS) for (const look of ['scared', 'snow'] as const) cast.ready(r, look);
    this.casts.set(slot.playerId, cast);
    g.fillStyle(FLOOR_DARK, 1).fillRect(0, 0, BOARD_W, BOARD_H);
    MAZE.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== '#') return;
        block(g, x * TILE + 1, TOP + y * TILE + 1, TILE - 2, TILE - 2, 0x4a3f9a);
      }),
    );
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, t: number, time: number) {
    const prev = slot.prev!.snap;
    const s = slot.curr!.snap;
    const px = (x: number) => x * TILE + TILE / 2;
    const py = (y: number) => TOP + y * TILE + TILE / 2;
    for (let i = 0; i < s.dots.length; i++) {
      const ch = s.dots[i];
      if (ch === ' ') continue;
      const x = i % COLS;
      const y = Math.floor(i / COLS);
      if (ch === '.') g.fillStyle(GOLD, 1).fillCircle(px(x), py(y), 3);
      else {
        glow(g, px(x), py(y), 22, GOLD, 0.6 + 0.4 * Math.sin(time / 150));
        g.fillStyle(GOLD, 1).fillCircle(px(x), py(y), 8);
      }
    }
    if (s.fruit) g.fillStyle(DANGER, 1).fillCircle(px(START.x) - 4, py(START.y) + 2, 7).fillCircle(px(START.x) + 5, py(START.y) + 3, 7);
    const cast = this.casts.get(slot.playerId)!;
    cast.begin();
    s.ghosts.forEach((gh, i) => {
      const was = prev.ghosts[i];
      const x = was && near(was.x, gh.x) && near(was.y, gh.y) ? lerp(was.x, gh.x, t) : gh.x;
      const y = was && near(was.x, gh.x) && near(was.y, gh.y) ? lerp(was.y, gh.y, t) : gh.y;
      const blink = gh.scared && s.scaredMs < 2000 && Math.sin(time / 90) > 0;
      cast.put(`r${i}`, ROBOTS[Math.min(4, gh.kind)], px(x), py(y) + 15, TALL, gh.scared ? { look: blink ? 'snow' : 'scared', lean: Math.sin(time / 45 + i) * 0.13 } : { lean: Math.sin(time / 150 + i) * 0.05 });
    });
    // The muncher: a hungry Wumble, bouncing along.
    const jump = !near(prev.x, s.x) || !near(prev.y, s.y);
    const x = px(jump ? s.x : lerp(prev.x, s.x, t));
    const y = py(jump ? s.y : lerp(prev.y, s.y, t));
    const n = Math.max(0, this.slots.indexOf(slot));
    const chomp = Math.abs(Math.sin(time / 90));
    spot(g, x, y + 14, 26, hex(slot.board.color));
    cast.put('me', { kind: 'w', traits: [n % 5, (n * 2 + 1) % 5, 0, (n + 3) % 5] }, x, y + 16 - chomp * 3, TALL, { stretch: 0.92 + chomp * 0.16, lean: SIDE[s.dir] * 0.18 });
    cast.end();
  }
}
