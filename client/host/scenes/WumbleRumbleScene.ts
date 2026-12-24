import Phaser from 'phaser';
import type { ArenaEntry, ArenaHostView } from '../../../shared/arena';
import { BALL_R, TABLE_L, TABLE_W, WUMBLE_RUMBLE, fighterArt, type RumbleWorld } from '../../../shared/games/wumbleRumble';
import { FLOOR_A, FLOOR_B, FLOOR_DARK, GOLD, INK, WOOD, shade } from '../art';
import { ArenaScene } from '../arenaScene';
import { Cast } from '../crew';
import { burst, impact, popText } from '../fx';
import { Camera, circle, floorShadow, noTurn, rollTurn, rollingBall, solid, type Point, type Turn } from '../stage';
import { hex, text } from '../theme';

type G = Phaser.GameObjects.Graphics;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const [W, H] = [1500, 935];
const TALL = 215;
/** How far back from the table's end they stand, and how far below its top the floor is. */
const BACK = 128;
const DROP = 60;
const RAIL = 34;
const BALL_COLOR = 0xff9f43;

// The table lies across the TV, so neither player's looking at it from the wrong end: the Wumble's on
// the left and the robot's on the right, from overhead. The camera's x runs along the table and its y
// across it.
const cam = new Camera({ lookX: TABLE_L / 2, lookY: TABLE_W / 2, screenX: W / 2, screenY: H / 2 - 4, pitch: 80, distance: 5200, zoom: 0.83 });

/** The TV during Wumble Rumble. */
export class WumbleRumbleScene extends ArenaScene<RumbleWorld> {
  static readonly KEY = WUMBLE_RUMBLE.id;
  protected readonly title = 'WUMBLE RUMBLE';
  protected readonly scoring = 'best';
  protected readonly worldW = W;
  protected readonly worldH = H;
  private cast!: Cast;
  private counts: Phaser.GameObjects.Text[] = [];
  private turns = new Map<number, { x: number; y: number; turn: Turn }>();
  private thrownAt = [-1e9, -1e9];

  constructor() {
    super(WumbleRumbleScene.KEY);
  }

  protected setup() {
    this.turns.clear();
    this.thrownAt = [-1e9, -1e9];
    this.counts = [];
  }

  /** What goes over the table, once. */
  private addPieces() {
    // How many balls are at each end, painted on the table.
    this.counts = [0, 1].map((side) => {
      const p = cam.at(TABLE_L * (side ? 0.72 : 0.28), TABLE_W / 2);
      return text(this, p.x, p.y, '', 230, '#ffffff', { fontStyle: '700' }).setOrigin(0.5).setAlpha(0.32);
    });
    this.worldLayer.addAt(this.counts[0], 1);
    this.worldLayer.addAt(this.counts[1], 1);
    this.cast = new Cast(this, this.worldLayer, TALL);
  }

  protected statusText(p: ArenaEntry) {
    // The score's the balls they've got rid of.
    const left = 10 - p.score;
    return `${left} ball${left === 1 ? '' : 's'}`;
  }

  protected drawStatic(g: G, view: ArenaHostView<RumbleWorld>) {
    this.turns.clear();
    if (!this.counts.length) this.addPieces();
    g.fillStyle(FLOOR_DARK, 1).fillRect(0, 0, W, H);
    for (let i = -6; i < 16; i++) {
      for (let k = -4; k < 12; k++) {
        const [x, y] = [i * 160 - 60, k * 160 - 120];
        g.fillStyle((i + k) % 2 ? FLOOR_A : FLOOR_B, 1).fillPoints(cam.flat([[x, y], [x + 160, y], [x + 160, y + 160], [x, y + 160]], -DROP), true);
      }
    }
    const slab = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    g.fillStyle(INK, 0.35).fillPoints(cam.flat(slab(-20, 40, TABLE_L + 40, TABLE_W + 110), -DROP), true);
    // The far rail, the top, then the near rail over it. The ends are open.
    const pad = BALL_R + 14;
    solid(g, cam, slab(-pad, -RAIL, TABLE_L + pad, 0), 30, -DROP, WOOD);
    solid(g, cam, slab(-pad, 0, TABLE_L + pad, TABLE_W), 0, -DROP, 0x3a3180, shade(WOOD, -0.2));
    view.world.fighters.forEach((f, i) => {
      const color = hex(f.color);
      const [a, b] = i === 0 ? [-pad, TABLE_L / 2] : [TABLE_L / 2, TABLE_L + pad];
      g.fillStyle(color, 0.24).fillPoints(cam.flat(slab(a, 0, b, TABLE_W)), true);
      const end = i === 0 ? [-pad, BALL_R + 14] : [TABLE_L - BALL_R - 14, TABLE_L + pad];
      g.fillStyle(color, 0.4).fillPoints(cam.flat(slab(end[0], 0, end[1], TABLE_W)), true);
    });
    g.lineStyle(5, 0xffffff, 0.35).strokePoints(cam.flat(circle(TABLE_L / 2, TABLE_W / 2, 130)), true);
    g.lineStyle(6, 0xffffff, 0.5).strokePoints(cam.flat([[TABLE_L / 2, 0], [TABLE_L / 2, TABLE_W]]));
    solid(g, cam, slab(-pad, TABLE_W, TABLE_L + pad, TABLE_W + RAIL), 30, -DROP, WOOD);
  }

  protected onUpdate(prev: RumbleWorld, next: RumbleWorld) {
    if (next.hits > prev.hits && next.hitAt) {
      const p = this.spot(next.hitAt.y, next.hitAt.x, 0);
      popText(this, p.x, p.y - 110, 'BONK!', '#ffd166', 60);
      burst(this, p.x, p.y, GOLD, 26);
      impact(this, 0.004);
    }
    if (next.clacks > prev.clacks && next.clackAt) {
      const p = this.spot(next.clackAt.y, next.clackAt.x, BALL_R);
      burst(this, p.x, p.y, 0xffffff, 10);
    }
    next.fighters.forEach((f, i) => {
      if (f.doing === 'throw' && prev.fighters[i]?.doing !== 'throw') this.thrownAt[i] = performance.now();
    });
  }

  /** A place on the table, on the screen. */
  private spot(along: number, across: number, up: number) {
    const p = cam.at(along, across, up);
    return this.screenOf(p.x, p.y);
  }

  protected drawWorld(g: G, prev: RumbleWorld, curr: RumbleWorld, t: number, time: number) {
    const front = this.cast.begin();
    const round = this.view?.puzzleNumber ?? 1;
    [0, 1].forEach((side) => {
      const n = String(curr.balls.filter((b) => b.end === side).length);
      if (this.counts[side].text !== n) this.counts[side].setText(n);
    });

    const at = curr.fighters.map((f, i) => {
      const x = lerp(prev.fighters[i]?.x ?? f.x, f.x, t);
      const since = performance.now() - this.thrownAt[i];
      // A lunge toward the table as they let go.
      const lunge = since < 260 ? Math.sin((since / 260) * Math.PI) * 34 : 0;
      return { x, along: i === 0 ? -BACK + lunge : TABLE_L + BACK - lunge, toward: i === 0 ? 1 : -1, lunge };
    });
    curr.fighters.forEach((f, i) => {
      const { x, along, toward, lunge } = at[i];
      const dizzy = f.doing === 'dizzy';
      const step = f.doing === 'run' ? Math.abs(Math.sin(time / 70)) * 14 : 0;
      const p = cam.at(along, x, -DROP);
      floorShadow(g, cam, along, x, -DROP, 92);
      g.lineStyle(6, hex(f.color), 0.9).strokePoints(cam.flat(circle(along, x, 92), -DROP), true);
      const lean = dizzy ? Math.sin(time / 170) * 0.24 : (lunge / 34) * 0.22 * toward + (f.doing === 'run' ? Math.sin(time / 70) * 0.07 : 0);
      this.cast.put(`f${i}`, fighterArt(i, round), p.x, p.y - step, TALL * p.s, { middle: true, lean, alpha: f.safe && Math.floor(time / 90) % 2 ? 0.55 : 1, stretch: dizzy ? 0.92 : 1 });
      if (dizzy) {
        const top = cam.at(along, x - 84, 0);
        for (let k = 0; k < 4; k++) {
          const a = time / 260 + (k * Math.PI) / 2;
          front.fillStyle(INK, 1).fillPoints(star(top.x + Math.cos(a) * 62, top.y + Math.sin(a) * 18, 19), true);
          front.fillStyle(GOLD, 1).fillPoints(star(top.x + Math.cos(a) * 62, top.y + Math.sin(a) * 18, 14), true);
        }
      }
    });

    const balls = curr.balls.map((b) => {
      const was = prev.balls[b.id] ?? b;
      return { ...b, x: lerp(was.x, b.x, t), y: lerp(was.y, b.y, t) };
    });
    balls.sort((a, b) => a.x - b.x);
    for (const b of balls) {
      if (b.at === 'held') {
        // Out in front of them, ready to go.
        const i = b.end;
        rollingBall(front, cam, at[i].along + at[i].toward * 104, at[i].x, 40, BALL_R, BALL_COLOR, noTurn());
        continue;
      }
      const seen = this.turns.get(b.id) ?? { x: b.x, y: b.y, turn: noTurn() };
      const turn = rollTurn(seen.turn, b.y - seen.y, b.x - seen.x, BALL_R);
      this.turns.set(b.id, { x: b.x, y: b.y, turn });
      floorShadow(g, cam, b.y, b.x, 0, BALL_R);
      rollingBall(g, cam, b.y, b.x, 0, BALL_R, BALL_COLOR, turn);
    }
    this.cast.end();
  }
}

/** A five-pointed star. */
function star(x: number, y: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const d = i % 2 ? r * 0.48 : r;
    return new Phaser.Math.Vector2(x + Math.cos(a) * d, y + Math.sin(a) * d);
  });
}
