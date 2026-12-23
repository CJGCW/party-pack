import Phaser from 'phaser';
import { INK, WOOD, shade } from '../art';
import { burst } from '../fx';
import type { BoardView, BoardsHostView } from '../../../shared/boards';
import { BOARD_SIZE, DEAD_ZONE, FRAME, GRID, MAX_TIP, SHELL_R, TILE, type Picture, type TiltBoardState, type TiltRound } from '../../../shared/games/tileTilt';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { hex } from '../theme';

type Slot = BoardSlot<TiltBoardState, TiltBoardState>;
type G = Phaser.GameObjects.Graphics;
type Point = [number, number];

/** A panel flipping over takes this long. */
const FLIP_MS = 420;
const MID = BOARD_SIZE / 2;
/** Room above the frame for the player's name. */
const HEAD = 60;
/** The frame's drawn a bit smaller than its board, so its corners have room to come nearer. */
const SHRINK = 0.88;
/** How far away the pretend camera is: nearer makes the tipping look stronger. */
const DISTANCE = 1_700;
/** It's drawn tipping further than it really does, so it can be read from the sofa. */
const TIP = (MAX_TIP * 1.7 * Math.PI) / 180;
const BORDER = 58;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where a point on (or `z` above) the tipped frame lands on the board, and how big things are there. */
type Tipped = (x: number, y: number, z?: number) => { x: number; y: number; s: number };

function tipped(tipX: number, tipY: number): Tipped {
  const [sx, cx, sy, cy] = [Math.sin(tipX * TIP), Math.cos(tipX * TIP), Math.sin(tipY * TIP), Math.cos(tipY * TIP)];
  return (x, y, z = 0) => {
    const [u, v] = [(x - MID) * SHRINK, (y - MID) * SHRINK];
    // Tipping right drops the right side away; tipping toward the player drops the near side.
    const h1 = z * cx - u * sx;
    const px = u * cx + z * sx;
    const py = v * cy + h1 * sy;
    const pz = h1 * cy - v * sy;
    const s = DISTANCE / (DISTANCE - pz);
    return { x: MID + px * s, y: MID + HEAD * 0.75 + py * s, s: s * SHRINK };
  };
}

/**
 * The TV during Tile Tilt: everyone's frame side by side (see ../boardsScene), each tipping the
 * way its player tips their phone. The round's picture is under each frame's panels, and shows
 * through as they flip.
 */
export class TileTiltScene extends BoardsScene<TiltBoardState, TiltRound> {
  static readonly KEY = 'tile-tilt';
  protected readonly title = 'TILE TILT';
  protected readonly scoring = 'race';
  protected readonly boardW = BOARD_SIZE;
  protected readonly boardH = BOARD_SIZE + HEAD;
  private picture: Picture = 'sun';
  /** When each board's panels flipped (by index), to animate them. */
  private flips = new Map<string, Map<number, number>>();
  /** How far each shell has spun. */
  private spins = new Map<string, number>();

  constructor() {
    super(TileTiltScene.KEY);
  }

  protected roundLabel(view: BoardsHostView<TiltBoardState, TiltRound>) {
    this.picture = view.round.picture;
    return `Round ${view.puzzleNumber} of ${view.totalPuzzles}`;
  }

  protected layoutKey(view: BoardsHostView<TiltBoardState, TiltRound>) {
    return view.round.picture;
  }

  protected statusText(board: BoardView<TiltBoardState>) {
    return `${board.boardScore}/${GRID * GRID}`;
  }

  protected onSnapshot(slot: Slot, prev: TiltBoardState, next: TiltBoardState) {
    const flips = this.flips.get(slot.playerId) ?? new Map<number, number>();
    const now = performance.now();
    const at = tipped(next.tipX, next.tipY);
    next.flipped.forEach((bits, row) => {
      const fresh = bits & ~(prev.flipped[row] ?? 0);
      for (let col = 0; col < GRID; col++) {
        if (!(fresh & (1 << col))) continue;
        flips.set(row * GRID + col, now);
        const p = at(FRAME.x + (col + 0.5) * TILE, FRAME.y + (row + 0.5) * TILE);
        const on = this.screenOf(slot, p.x, p.y);
        burst(this, on.x, on.y, hex(slot.board.color), 8);
      }
    });
    this.flips.set(slot.playerId, flips);
  }

  protected drawStatic(slot: Slot) {
    this.flips.delete(slot.playerId);
    this.spins.delete(slot.playerId);
  }

  protected drawBoard(slot: Slot, g: G, t: number) {
    const prev = slot.prev!.snap;
    const curr = slot.curr!.snap;
    const [tipX, tipY] = [lerp(prev.tipX, curr.tipX, t), lerp(prev.tipY, curr.tipY, t)];
    const at = tipped(tipX, tipY);
    const now = performance.now();
    const quad = (points: Point[], z = 0) => points.map(([x, y]) => at(x, y, z)).map((p) => new Phaser.Math.Vector2(p.x, p.y));
    const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

    // Its shadow stays flat on the wall behind; the frame tips above it.
    g.fillStyle(0x05030f, 0.35).fillRoundedRect(MID - 440 - tipX * 26, MID + HEAD - 425 - tipY * 26, 900, 900, 40);
    // The frame: its back edge, then the wood, then the way in to the picture.
    const [lo, size] = [FRAME.x - BORDER, FRAME.size + BORDER * 2];
    const outer = box(lo, lo, size, size);
    const [front, back] = [quad(outer, 30), quad(outer, -34)];
    g.lineStyle(10, INK, 1).strokePoints(back, true).strokePoints(front, true);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      g.fillStyle(shade(WOOD, -0.5 + 0.1 * (i % 2)), 1).fillPoints([front[i], front[j], back[j], back[i]], true);
    }
    g.fillStyle(WOOD, 1).fillPoints(front, true);
    const lip = 12;
    g.fillStyle(shade(WOOD, 0.28), 1).fillPoints(quad(box(lo + lip, lo + lip, size - lip * 2, size - lip * 2), 30), true);
    g.fillStyle(shade(WOOD, -0.08), 1).fillPoints(quad(box(lo + lip * 2.2, lo + lip * 2.2, size - lip * 4.4, size - lip * 4.4), 30), true);
    g.fillStyle(shade(WOOD, -0.6), 1).fillPoints(quad(box(FRAME.x - 6, FRAME.y - 6, FRAME.size + 12, FRAME.size + 12), 30), true);

    drawPicture(new Tilted(g, at) as unknown as G, this.picture);

    // Panels still face down, and those turning over: each spins about its middle, out of the frame.
    const flips = this.flips.get(slot.playerId);
    for (let i = 0; i < GRID * GRID; i++) {
      const [row, col] = [Math.floor(i / GRID), i % GRID];
      const up = (curr.flipped[row] >> col) & 1;
      const since = up ? now - (flips?.get(i) ?? 0) : 0;
      if (up && since >= FLIP_MS) continue;
      const [x, y] = [FRAME.x + col * TILE, FRAME.y + row * TILE];
      const color = (row + col) % 2 ? 0x5547ad : 0x453a96;
      if (!up) {
        g.fillStyle(INK, 1).fillPoints(quad(box(x, y, TILE, TILE)), true);
        g.fillStyle(shade(color, -0.35), 1).fillPoints(quad(box(x + 3, y + 3, TILE - 6, TILE - 6), 2), true);
        g.fillStyle(color, 1).fillPoints(quad(box(x + 5, y + 4, TILE - 10, TILE - 18), 6), true);
        g.fillStyle(0xffffff, 0.16).fillPoints(quad(box(x + 14, y + 12, TILE - 28, 12), 6), true);
        const c = at(x + TILE / 2, y + TILE / 2 - 4, 6);
        g.fillStyle(0xffffff, 0.1).fillCircle(c.x, c.y, 30 * c.s);
        continue;
      }
      // A quarter turn with its back showing; past that the picture's side would be, so it's gone.
      const turn = (since / FLIP_MS) * (Math.PI / 2);
      const half = (TILE / 2 - 4) * Math.cos(turn);
      const rise = (TILE / 2 - 4) * Math.sin(turn);
      const my = y + TILE / 2;
      const pts = ([[x + 4, my - half, -rise], [x + TILE - 4, my - half, -rise], [x + TILE - 4, my + half, rise], [x + 4, my + half, rise]] as const).map(([a, b, z]) => at(a, b, z + 10));
      const v = pts.map((p) => new Phaser.Math.Vector2(p.x, p.y));
      g.fillStyle(shade(color, 0.35 * Math.sin(turn)), 1).fillPoints(v, true);
      g.lineStyle(5, INK, 1).strokePoints(v, true);
    }

    this.drawShell(slot, g, at, lerp(prev.x, curr.x, t), lerp(prev.y, curr.y, t), tipX, tipY);
  }

  /** The shell: a dome in the player's colour with a ring of plates, spinning as it slides. */
  private drawShell(slot: Slot, g: G, at: Tipped, x: number, y: number, tipX: number, tipY: number) {
    const color = hex(slot.board.color);
    const speed = Math.hypot(tipX, tipY);
    const spin = (this.spins.get(slot.playerId) ?? 0) + (speed > DEAD_ZONE ? (0.05 + speed * 0.2) * (this.game.loop.delta / 16.7) : 0);
    this.spins.set(slot.playerId, spin);
    const ring = (r: number, z: number, n = 28) =>
      Array.from({ length: n }, (_, k) => {
        const a = spin + (k / n) * Math.PI * 2;
        const p = at(x + Math.cos(a) * r, y + Math.sin(a) * r, z);
        return new Phaser.Math.Vector2(p.x, p.y);
      });
    const shadow = at(x + 10 + tipX * 14, y + 14 + tipY * 14);
    g.fillStyle(0x05030f, 0.4).fillEllipse(shadow.x, shadow.y, SHELL_R * 2.2 * shadow.s, SHELL_R * 2.1 * shadow.s);
    g.fillStyle(INK, 1).fillPoints(ring(SHELL_R + 6, 0), true);
    g.fillStyle(0xf4f1ff, 1).fillPoints(ring(SHELL_R, 6), true);
    // The dome, in layers that climb and get lighter.
    for (const [r, z, by] of [[0.9, 14, -0.3], [0.84, 24, -0.12], [0.74, 34, 0], [0.58, 43, 0.08]]) g.fillStyle(shade(color, by), 1).fillPoints(ring(SHELL_R * r, z), true);
    const hexagon = ring(SHELL_R * 0.4, 46, 6);
    const rim = ring(SHELL_R * 0.84, 22, 6);
    g.lineStyle(5, INK, 0.5).strokePoints(hexagon, true);
    hexagon.forEach((p, k) => g.lineBetween(p.x, p.y, rim[k].x, rim[k].y));
    const shine = at(x - SHELL_R * 0.3, y - SHELL_R * 0.38, 44);
    g.fillStyle(0xffffff, 0.55).fillEllipse(shine.x, shine.y, SHELL_R * 0.5 * shine.s, SHELL_R * 0.3 * shine.s);
  }
}

/** Just enough of Graphics to draw a picture on the tipped frame: every shape becomes points, moved to where they land. */
class Tilted {
  private width = 1;
  private path: Point[] = [];

  constructor(
    private readonly g: G,
    private readonly at: Tipped,
  ) {}

  private land(points: Point[]) {
    return points.map(([x, y]) => this.at(x, y)).map((p) => new Phaser.Math.Vector2(p.x, p.y));
  }
  private fill(points: Point[]) {
    this.g.fillPoints(this.land(points), true);
    return this;
  }
  fillStyle(color: number, alpha = 1) {
    this.g.fillStyle(color, alpha);
    return this;
  }
  lineStyle(width: number, color: number, alpha = 1) {
    this.width = width * SHRINK;
    this.g.lineStyle(this.width, color, alpha);
    return this;
  }
  fillRect(x: number, y: number, w: number, h: number) {
    return this.fill([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  }
  fillRoundedRect(x: number, y: number, w: number, h: number, r: number) {
    const corner = (cx: number, cy: number, from: number) => Array.from({ length: 5 }, (_, i): Point => [cx + Math.cos(from + (i / 4) * (Math.PI / 2)) * r, cy + Math.sin(from + (i / 4) * (Math.PI / 2)) * r]);
    return this.fill([...corner(x + r, y + r, Math.PI), ...corner(x + w - r, y + r, -Math.PI / 2), ...corner(x + w - r, y + h - r, 0), ...corner(x + r, y + h - r, Math.PI / 2)]);
  }
  fillTriangle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
    return this.fill([[ax, ay], [bx, by], [cx, cy]]);
  }
  fillEllipse(x: number, y: number, w: number, h: number) {
    const n = Math.max(10, Math.min(36, Math.round(Math.max(w, h) / 9)));
    return this.fill(Array.from({ length: n }, (_, i): Point => [x + (Math.cos((i / n) * Math.PI * 2) * w) / 2, y + (Math.sin((i / n) * Math.PI * 2) * h) / 2]));
  }
  fillCircle(x: number, y: number, r: number) {
    return this.fillEllipse(x, y, r * 2, r * 2);
  }
  lineBetween(ax: number, ay: number, bx: number, by: number) {
    const [a, b] = this.land([[ax, ay], [bx, by]]);
    this.g.lineBetween(a.x, a.y, b.x, b.y);
    return this;
  }
  beginPath() {
    this.path = [];
    return this;
  }
  arc(x: number, y: number, r: number, from: number, to: number) {
    for (let i = 0; i <= 20; i++) this.path.push([x + Math.cos(from + ((to - from) * i) / 20) * r, y + Math.sin(from + ((to - from) * i) / 20) * r]);
    return this;
  }
  strokePath() {
    this.g.strokePoints(this.land(this.path));
    return this;
  }
}

/** The hidden picture, filling the frame's inside: simple original drawings. */
function drawPicture(g: Phaser.GameObjects.Graphics, picture: Picture) {
  const { x: x0, y: y0, size } = FRAME;
  const cx = x0 + size / 2;
  const cy = y0 + size / 2;
  const s = size / 840;
  const bg = { sun: 0x3b3185, fish: 0x1f4f8f, rocket: 0x0f0b28, flower: 0x2f7d4f, cat: 0x4a3f9a }[picture];
  g.fillStyle(bg, 1).fillRect(x0, y0, size, size);
  switch (picture) {
    case 'sun': {
      g.fillStyle(0xffffff, 0.85).fillEllipse(x0 + 160 * s, y0 + 690 * s, 260 * s, 110 * s).fillEllipse(x0 + 690 * s, y0 + 160 * s, 220 * s, 90 * s);
      g.fillStyle(0xffb703, 1);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const p = (r: number, da: number) => ({ x: cx + Math.cos(a + da) * r * s, y: cy + Math.sin(a + da) * r * s });
        const [tip, l, r] = [p(330, 0), p(200, -0.14), p(200, 0.14)];
        g.fillTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
      }
      g.fillStyle(0xffd166, 1).fillCircle(cx, cy, 200 * s);
      g.fillStyle(0x3a2a10, 1).fillCircle(cx - 70 * s, cy - 40 * s, 22 * s).fillCircle(cx + 70 * s, cy - 40 * s, 22 * s);
      g.lineStyle(16 * s, 0x3a2a10, 1).beginPath().arc(cx, cy + 10 * s, 95 * s, 0.25, Math.PI - 0.25).strokePath();
      break;
    }
    case 'fish': {
      g.fillStyle(0x184f86, 1).fillRect(x0, y0 + 700 * s, size, 140 * s);
      g.fillStyle(0xff8c42, 1).fillTriangle(cx + 150 * s, cy, cx + 360 * s, cy - 170 * s, cx + 360 * s, cy + 170 * s);
      g.fillStyle(0xff9f5a, 1).fillEllipse(cx - 40 * s, cy, 500 * s, 320 * s);
      g.fillStyle(0xffd166, 1).fillTriangle(cx - 60 * s, cy - 150 * s, cx + 60 * s, cy - 250 * s, cx + 80 * s, cy - 130 * s);
      g.lineStyle(10 * s, 0xe0712c, 1).beginPath().arc(cx - 20 * s, cy, 110 * s, -1, 1).strokePath();
      g.fillStyle(0xffffff, 1).fillCircle(cx - 180 * s, cy - 40 * s, 42 * s);
      g.fillStyle(0x140f2e, 1).fillCircle(cx - 190 * s, cy - 40 * s, 20 * s);
      g.fillStyle(0xffffff, 0.6).fillCircle(cx - 330 * s, cy - 160 * s, 24 * s).fillCircle(cx - 300 * s, cy - 260 * s, 16 * s).fillCircle(cx - 350 * s, cy - 330 * s, 12 * s);
      break;
    }
    case 'rocket': {
      g.fillStyle(0xffffff, 0.8);
      for (const [px, py] of [[90, 120], [700, 90], [620, 300], [140, 520], [740, 640], [260, 760], [420, 70], [80, 330]]) g.fillCircle(x0 + px * s, y0 + py * s, 7 * s);
      g.fillStyle(0xffd166, 1).fillTriangle(cx - 80 * s, cy + 230 * s, cx + 80 * s, cy + 230 * s, cx, cy + 400 * s);
      g.fillStyle(0xff5d73, 1).fillTriangle(cx - 50 * s, cy + 230 * s, cx + 50 * s, cy + 230 * s, cx, cy + 330 * s);
      g.fillStyle(0xff5d73, 1).fillTriangle(cx - 110 * s, cy + 80 * s, cx - 230 * s, cy + 260 * s, cx - 110 * s, cy + 230 * s);
      g.fillTriangle(cx + 110 * s, cy + 80 * s, cx + 230 * s, cy + 260 * s, cx + 110 * s, cy + 230 * s);
      g.fillStyle(0xe8e8f0, 1).fillRoundedRect(cx - 110 * s, cy - 200 * s, 220 * s, 440 * s, 40 * s);
      g.fillStyle(0xff5d73, 1).fillTriangle(cx - 110 * s, cy - 190 * s, cx + 110 * s, cy - 190 * s, cx, cy - 390 * s);
      g.fillStyle(0x140f2e, 1).fillCircle(cx, cy - 40 * s, 70 * s);
      g.fillStyle(0x5ec8f2, 1).fillCircle(cx, cy - 40 * s, 52 * s);
      break;
    }
    case 'flower': {
      g.fillStyle(0x4caf6a, 1).fillRect(cx - 18 * s, cy, 36 * s, 420 * s);
      g.fillEllipse(cx - 110 * s, cy + 260 * s, 200 * s, 80 * s).fillEllipse(cx + 110 * s, cy + 180 * s, 200 * s, 80 * s);
      g.fillStyle(0xff7eb6, 1);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.fillCircle(cx + Math.cos(a) * 170 * s, cy - 80 * s + Math.sin(a) * 170 * s, 105 * s);
      }
      g.fillStyle(0xffd166, 1).fillCircle(cx, cy - 80 * s, 120 * s);
      g.fillStyle(0xe0a020, 1).fillCircle(cx - 40 * s, cy - 110 * s, 14 * s).fillCircle(cx + 35 * s, cy - 60 * s, 14 * s).fillCircle(cx + 10 * s, cy - 130 * s, 12 * s);
      break;
    }
    case 'cat': {
      g.fillStyle(0xf4a259, 1).fillTriangle(cx - 300 * s, cy - 120 * s, cx - 250 * s, cy - 380 * s, cx - 80 * s, cy - 250 * s);
      g.fillTriangle(cx + 300 * s, cy - 120 * s, cx + 250 * s, cy - 380 * s, cx + 80 * s, cy - 250 * s);
      g.fillStyle(0xf4a259, 1).fillCircle(cx, cy + 20 * s, 300 * s);
      g.fillStyle(0xffffff, 1).fillEllipse(cx, cy + 130 * s, 260 * s, 180 * s);
      g.fillStyle(0x4caf6a, 1).fillEllipse(cx - 110 * s, cy - 50 * s, 80 * s, 100 * s).fillEllipse(cx + 110 * s, cy - 50 * s, 80 * s, 100 * s);
      g.fillStyle(0x140f2e, 1).fillEllipse(cx - 110 * s, cy - 50 * s, 26 * s, 80 * s).fillEllipse(cx + 110 * s, cy - 50 * s, 26 * s, 80 * s);
      g.fillStyle(0xff7eb6, 1).fillTriangle(cx - 30 * s, cy + 60 * s, cx + 30 * s, cy + 60 * s, cx, cy + 95 * s);
      g.lineStyle(6 * s, 0x5a3a20, 1);
      for (const side of [-1, 1]) for (const dy of [-20, 20]) g.lineBetween(cx + side * 70 * s, cy + (100 + dy * 0.3) * s, cx + side * 260 * s, cy + (100 + dy) * s);
      break;
    }
  }
}
