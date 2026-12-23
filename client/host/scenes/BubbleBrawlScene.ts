import Phaser from 'phaser';
import type { BoardView } from '../../../shared/boards';
import {
  BOARD_H,
  BOARD_W,
  BUBBLE_R,
  CEILING_WARN_MS,
  CLEAR_GARBAGE,
  COLORS,
  DEAD_ROW,
  ROW_H,
  SHOOTER_X,
  SHOOTER_Y,
  TOP,
  cellCenter,
  flightOf,
  unpackGrid,
  type BubbleBoardState,
  type Grid,
} from '../../../shared/games/bubbleBrawl';
import { standaloneSvg } from '../../../shared/critterArt';
import { DANGER, GOLD, INK, STONE, WOOD, ball, block, brick, shade } from '../art';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { burst, popText, shockwave } from '../fx';
import { COLORS as THEME, text } from '../theme';

type G = Phaser.GameObjects.Graphics;
interface Snap extends BubbleBoardState {
  cells: Grid;
}
type Slot = BoardSlot<BubbleBoardState, Snap>;

const FILLS = COLORS.map((c) => parseInt(c.slice(1), 16));
/** The gold frame round the wall, which the rules know nothing of: everything's drawn this far in. */
const FRAME = 14;
/** Pops burst, drops fall, over this long. */
const BURST_MS = 600;
/** The wall's tiles. */
const TILE = BOARD_W / 6;
const TILES = [0x3d3277, 0x2b3a63];
const FLOOR_Y = BOARD_H - 12;
/** The crew: a Wumble hands up the next bubble, and another looks after what's coming from rivals. */
const CREW = [
  { x: 34, traits: [0, 3, 1, 0] },
  { x: BOARD_W - 34, traits: [1, 1, 2, 0] },
];
const CREW_PX = 72;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A mark for each colour, so they can be told apart without it. */
function mark(g: G, x: number, y: number, r: number, color: number, alpha: number) {
  g.fillStyle(shade(FILLS[color], -0.45), 0.75 * alpha);
  if (color === 0) g.fillTriangle(x, y - r, x + r * 0.95, y + r * 0.7, x - r * 0.95, y + r * 0.7);
  else if (color === 1) g.fillPoints([{ x, y: y - r * 1.1 }, { x: x + r * 0.9, y }, { x, y: y + r * 1.1 }, { x: x - r * 0.9, y }], true);
  else if (color === 2) g.fillRect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
  else if (color === 3) g.fillCircle(x, y, r * 0.85);
  else g.fillRect(x - r, y - r * 0.32, r * 2, r * 0.64).fillRect(x - r * 0.32, y - r, r * 0.64, r * 2);
}

function bubble(g: G, x: number, y: number, color: number, r = BUBBLE_R, alpha = 1) {
  ball(g, x, y, r * 0.88, FILLS[color], alpha);
  mark(g, x, y + r * 0.06, r * 0.36, color, alpha);
}

/** The TV during Bubble Brawl: everyone's wall of bubbles and their launcher, with a line showing where the shot will go. */
export class BubbleBrawlScene extends BoardsScene<BubbleBoardState, null, Snap> {
  static readonly KEY = 'bubble-brawl';
  protected readonly title = 'BUBBLE BRAWL';
  protected readonly scoring = 'survival';
  protected readonly boardW = BOARD_W + FRAME * 2;
  protected readonly boardH = BOARD_H + FRAME;
  private bursts = new Map<string, { cells: number[]; drops: number; at: number }[]>();
  private crews = new Map<string, Phaser.GameObjects.Image[]>();
  private incoming = new Map<string, Phaser.GameObjects.Text>();
  /** Each board's aiming line, kept until the aim or the bubbles change. */
  private guides = new Map<string, { key: string; path: { x: number; y: number }[]; cell: [number, number] | null }>();

  constructor() {
    super(BubbleBrawlScene.KEY);
  }

  protected setup() {
    this.bursts.clear();
    this.guides.clear();
    CREW.forEach((c, i) => {
      if (!this.textures.exists(`bubble-crew-${i}`)) this.textures.addBase64(`bubble-crew-${i}`, `data:image/svg+xml;base64,${btoa(standaloneSvg('w', c.traits, 160, { shadow: false }))}`);
    });
  }

  protected snapshot(board: BoardView<BubbleBoardState>): Snap {
    return { ...board.state, cells: unpackGrid(board.state.grid, board.state.rows) };
  }

  protected statusText(board: BoardView<BubbleBoardState>) {
    return `Level ${board.state.level}`;
  }

  protected onSnapshot(slot: Slot, prev: Snap, next: Snap) {
    if (next.level > prev.level) {
      const at = this.screenOf(slot, this.boardW / 2, this.boardH * 0.42);
      popText(this, at.x, at.y, 'CLEAR!', THEME.accent, Math.max(36, 90 * slot.scale));
      if (this.slots.length > 1) popText(this, at.x, at.y + 80 * slot.scale, `+${CLEAR_GARBAGE} to a rival`, THEME.text, Math.max(20, 38 * slot.scale));
      shockwave(this, at.x, at.y, GOLD, (BOARD_W * slot.scale) / 2);
    }
    if (next.burstId === prev.burstId) return;
    // A cleared board's ceiling is already back up: its last bubbles went where it was.
    const drops = next.level > prev.level ? prev.drops : next.drops;
    const list = (this.bursts.get(slot.playerId) ?? []).filter((b) => performance.now() - b.at < BURST_MS);
    list.push({ cells: next.burst, drops, at: performance.now() });
    this.bursts.set(slot.playerId, list);
    for (let j = 0; j < next.burst.length; j += 4) {
      const p = cellCenter(next.burst[j], next.burst[j + 1], drops);
      const at = this.screenOf(slot, p.x + FRAME, p.y);
      burst(this, at.x, at.y, FILLS[next.burst[j + 2]], next.burst.length > 40 ? 3 : 6);
    }
  }

  /** The tiled wall in its gold frame, the line, and the crew. */
  protected drawStatic(slot: Slot, g: G) {
    slot.dynamic.x = FRAME;
    const { boardW: w, boardH: h } = this;
    for (let row = 0; row * TILE < h; row++) {
      for (let col = 0; col < 6; col++) {
        const [x, y] = [FRAME + col * TILE, TOP + row * TILE];
        const color = TILES[(row + col) % 2];
        g.fillStyle(shade(color, -0.3), 1).fillRect(x, y, TILE, TILE);
        g.fillStyle(shade(color, 0.09), 1).fillRect(x, y, TILE - 2, TILE - 2);
        g.fillStyle(color, 1).fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      }
    }
    // The launcher's floor.
    g.fillStyle(INK, 1).fillRect(FRAME, FLOOR_Y - 4, BOARD_W, h);
    g.fillStyle(WOOD, 1).fillRect(FRAME, FLOOR_Y, BOARD_W, h);
    for (const x of [0, w - FRAME]) {
      g.fillStyle(INK, 1).fillRect(x, 0, FRAME, h);
      g.fillStyle(shade(GOLD, -0.28), 1).fillRect(x + 1.5, 0, FRAME - 3, h);
      g.fillStyle(GOLD, 1).fillRect(x + 3.5, 0, FRAME - 8, h);
    }
    const line = TOP + DEAD_ROW * ROW_H;
    g.fillStyle(DANGER, 0.1).fillRect(FRAME, line, BOARD_W, FLOOR_Y - line - 4);

    this.crews.set(
      slot.playerId,
      CREW.map((c, i) => {
        // The picture may still be loading: drawBoard shows it once it's in.
        const image = this.add.image(FRAME + c.x, FLOOR_Y - CREW_PX * 0.44, '__DEFAULT').setVisible(false);
        slot.container.add(image);
        return image;
      }),
    );
    slot.container.add(text(this, FRAME + 92, SHOOTER_Y - 24, 'NEXT', 17, THEME.accent, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 5 }));
    const incoming = text(this, FRAME + BOARD_W - 34, SHOOTER_Y - 56, '', 24, THEME.danger, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 6 });
    slot.container.add(incoming);
    this.incoming.set(slot.playerId, incoming);
  }

  protected drawBoard(slot: Slot, g: G, t: number, time: number) {
    const prev = slot.prev!.snap;
    const curr = slot.curr!.snap;
    const out = slot.board.endedAtMs !== null;
    const playing = this.view?.phase === 'play' && !out;
    const now = performance.now();

    // The ceiling, come down so far. It shakes before it comes down again.
    const ceiling = TOP + curr.drops * ROW_H;
    const shake = playing && curr.ceilingIn < CEILING_WARN_MS ? Math.sin(time / 28) * 2 : 0;
    for (let y = TOP; y < ceiling - 1; y += ROW_H) for (let x = 0; x < 4; x++) brick(g, x * (BOARD_W / 4), y, BOARD_W / 4, ROW_H, STONE);
    g.fillStyle(INK, 1).fillRect(0, ceiling - 9, BOARD_W, 9);
    g.fillStyle(shake ? DANGER : GOLD, 1).fillRect(0, ceiling - 7, BOARD_W, 4);

    // The line. It flashes when a bubble's nearly there.
    let lowest = 0;
    curr.cells.forEach((row, r) => row.forEach((c, i) => {
      if (c < 0) return;
      lowest = r + curr.drops;
      const p = cellCenter(r, i, curr.drops);
      bubble(g, p.x + shake, p.y, c);
    }));
    const line = TOP + DEAD_ROW * ROW_H;
    const close = !out && lowest >= DEAD_ROW - 2;
    g.fillStyle(INK, 1).fillRoundedRect(0, line - 5, BOARD_W, 10, 4);
    g.fillStyle(close && Math.sin(time / 90) > 0 ? 0xffffff : DANGER, 1).fillRect(0, line - 2.5, BOARD_W, 5);

    // Pops burst outwards; drops fall away.
    let lately = Infinity;
    for (const b of this.bursts.get(slot.playerId) ?? []) {
      lately = Math.min(lately, now - b.at);
      const k = (now - b.at) / BURST_MS;
      if (k >= 1) continue;
      for (let j = 0; j < b.cells.length; j += 4) {
        const p = cellCenter(b.cells[j], b.cells[j + 1], b.drops);
        if (b.cells[j + 3]) bubble(g, p.x, p.y + k * k * 620, b.cells[j + 2], BUBBLE_R, 1 - k * k);
        else g.lineStyle(4, FILLS[b.cells[j + 2]], 1 - k).strokeCircle(p.x, p.y, BUBBLE_R * (1 + k));
      }
    }

    const aim = lerp(prev.aim, curr.aim, t);
    if (!out) this.guide(slot, g, curr, time);
    this.launcher(g, aim, curr, time);
    if (curr.shot) {
      const was = prev.shot;
      const near = was && Math.hypot(was[0] - curr.shot[0], was[1] - curr.shot[1]) < 80;
      bubble(g, near ? lerp(was[0], curr.shot[0], t) : curr.shot[0], near ? lerp(was[1], curr.shot[1], t) : curr.shot[1], curr.shot[2]);
    }

    // What rivals have sent, waiting for the next shot to land.
    for (let k = 0; k < Math.min(5, curr.incoming); k++) ball(g, BOARD_W - 74 - (k % 3) * 19, FLOOR_Y - 14 - Math.floor(k / 3) * 17 + Math.sin(time / 120 + k) * 1.5, 9, 0x9a93b8);
    this.incoming.get(slot.playerId)?.setText(curr.incoming ? `+${curr.incoming}` : '');

    // The crew bob along, and jump at a pop.
    this.crews.get(slot.playerId)?.forEach((image, i) => {
      if (!image.visible) {
        if (!this.textures.exists(`bubble-crew-${i}`)) return;
        image.setTexture(`bubble-crew-${i}`).setDisplaySize(CREW_PX, CREW_PX).setVisible(true);
      }
      const jump = lately < 420 ? Math.sin((lately / 420) * Math.PI) * 16 : 0;
      image.y = FLOOR_Y - CREW_PX * 0.44 - jump - (out ? 0 : Math.abs(Math.sin(time / 420 + i * 1.4)) * 2);
      image.setAlpha(out ? 0.5 : 1);
    });
  }

  /** Dots all the way to where the shot will stick, off the walls too, and a ring there in its colour. */
  private guide(slot: Slot, g: G, s: Snap, time: number) {
    const key = `${s.aim}|${s.drops}|${s.grid}`;
    let line = this.guides.get(slot.playerId);
    if (line?.key !== key) this.guides.set(slot.playerId, (line = { key, ...flightOf(s.cells, s.drops, s.aim) }));
    g.fillStyle(0xffffff, 0.75);
    const step = 2;
    for (let i = 5 + (Math.floor(time / 90) % step); i < line.path.length - 1; i += step) g.fillCircle(line.path[i].x, line.path[i].y, 3.2);
    if (!line.cell) return;
    const p = cellCenter(...line.cell, s.drops);
    g.fillStyle(FILLS[s.current], 0.5).fillCircle(p.x, p.y, BUBBLE_R * 0.9);
    g.lineStyle(3, 0xffffff, 0.8).strokeCircle(p.x, p.y, BUBBLE_R * 0.9);
  }

  /** A cogwheel on a stand, a big pointer, and the bubble that's up. */
  private launcher(g: G, aim: number, s: Snap, time: number) {
    block(g, SHOOTER_X - 46, SHOOTER_Y + 8, 92, FLOOR_Y - SHOOTER_Y - 4, WOOD);
    for (let k = 0; k < 10; k++) {
      const a = aim + (k / 10) * Math.PI * 2;
      g.fillStyle(INK, 1).fillCircle(SHOOTER_X + Math.cos(a) * 33, SHOOTER_Y + Math.sin(a) * 33, 8);
      g.fillStyle(shade(WOOD, 0.15), 1).fillCircle(SHOOTER_X + Math.cos(a) * 33, SHOOTER_Y + Math.sin(a) * 33, 5.5);
    }
    g.fillStyle(INK, 1).fillCircle(SHOOTER_X, SHOOTER_Y, 34);
    g.fillStyle(WOOD, 1).fillCircle(SHOOTER_X, SHOOTER_Y, 31);
    const at = (along: number, across: number) => ({ x: SHOOTER_X + Math.sin(aim) * along + Math.cos(aim) * across, y: SHOOTER_Y - Math.cos(aim) * along + Math.sin(aim) * across });
    g.fillStyle(INK, 1).fillPoints([at(20, -9), at(62, -7), at(60, -19), at(100, 0), at(60, 19), at(62, 7), at(20, 9)], true);
    g.fillStyle(GOLD, 1).fillPoints([at(20, -5), at(66, -3.5), at(65, -12), at(92, 0), at(65, 12), at(66, 3.5), at(20, 5)], true);
    bubble(g, SHOOTER_X, SHOOTER_Y, s.current);
    bubble(g, 92, FLOOR_Y - 20 + Math.sin(time / 420) * 1.5, s.next, BUBBLE_R * 0.72);
  }
}
