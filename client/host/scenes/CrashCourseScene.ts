import Phaser from 'phaser';
import type { ArenaEntry, ArenaHostView } from '../../../shared/arena';
import { CRASH_COURSE, DOTS, GAP, LANES, LIVES, WORLD_H, WORLD_W, WRECK_MS, halfOf, quarterOf, trackAt, type CarView, type CrashWorld } from '../../../shared/games/crashCourse';
import { FIRE, GOLD, INK, shade } from '../art';
import { ArenaScene } from '../arenaScene';
import { Cast, crewFor } from '../crew';
import { burst, impact, popText, shockwave } from '../fx';
import { hex, text } from '../theme';

type G = Phaser.GameObjects.Graphics;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** The walls are all one color, so the dots' colors stand out: they're what matters. */
const TUBE = 0x7f8cff;
const ROAD = 0x1d1836;
const MID = { x: WORLD_W / 2, y: WORLD_H / 2 };

/** The TV during Crash Course: the track from above, at night. */
export class CrashCourseScene extends ArenaScene<CrashWorld> {
  static readonly KEY = CRASH_COURSE.id;
  protected readonly title = 'CRASH COURSE';
  protected readonly scoring = 'best';
  protected readonly worldW = WORLD_W;
  protected readonly worldH = WORLD_H;
  private cast: Cast | null = null;
  private names: Phaser.GameObjects.Text[] = [];
  private scores: Phaser.GameObjects.Text[] = [];
  private crashedAt = -1e9;
  private bang = MID;
  /** Dots just collected, and when, for a little flash where each was. */
  private taken: { i: number; at: number }[] = [];

  constructor() {
    super(CrashCourseScene.KEY);
  }

  protected setup() {
    this.cast = null;
    this.names = [];
    this.scores = [];
  }

  protected statusText(p: ArenaEntry) {
    return String(p.score);
  }

  /** A wall alongside a lane: all the way round, or open at the gaps. */
  private wall(g: G, lane: number, closed: boolean, width: number, color: number, alpha: number) {
    g.lineStyle(width, color, alpha);
    const q = quarterOf(lane);
    const from = closed ? 0 : GAP;
    for (let k = 0; k < 4; k++) {
      const pts = Array.from({ length: 161 }, (_, i) => {
        const p = trackAt(lane, k, from + ((q - from * 2) * i) / 160);
        return new Phaser.Math.Vector2(p.x, p.y);
      });
      g.strokePoints(pts, false, false);
      if (closed) continue;
      // Rounded ends.
      for (const p of [pts[0], pts[160]]) g.fillStyle(color, alpha).fillCircle(p.x, p.y, width / 2);
    }
  }

  protected drawStatic(g: G, view: ArenaHostView<CrashWorld>) {
    this.crashedAt = -1e9;
    this.taken = [];
    if (!this.cast) {
      for (const side of [-1, 1]) {
        this.names.push(text(this, MID.x + side * 200, MID.y - 62, '', 34, '#ffffff', { fontStyle: '700' }).setOrigin(0.5));
        this.scores.push(text(this, MID.x + side * 200, MID.y + 4, '', 92, '#ffffff', { fontStyle: '700' }).setOrigin(0.5));
      }
      this.worldLayer.add([...this.names, ...this.scores]);
      this.cast = new Cast(this, this.worldLayer, 92);
    }
    g.fillStyle(0x0c0920, 1).fillRect(0, 0, WORLD_W, WORLD_H);
    const outer = halfOf(-0.5);
    const inner = halfOf(LANES - 0.5);
    g.fillStyle(ROAD, 1).fillRoundedRect(MID.x - outer.x, MID.y - outer.y, outer.x * 2, outer.y * 2, 38);
    // The gaps, a little lighter, with arrows' worth of stripes across the lanes.
    g.fillStyle(0x2b2450, 1);
    g.fillRect(MID.x - GAP, MID.y - outer.y, GAP * 2, outer.y - inner.y).fillRect(MID.x - GAP, MID.y + inner.y, GAP * 2, outer.y - inner.y);
    g.fillRect(MID.x - outer.x, MID.y - GAP, outer.x - inner.x, GAP * 2).fillRect(MID.x + inner.x, MID.y - GAP, outer.x - inner.x, GAP * 2);
    for (let i = 0; i < LANES - 1; i++) {
      const h = halfOf(i + 0.5);
      g.fillStyle(0xffffff, 0.16);
      for (let d = -GAP + 34; d < GAP - 20; d += 44) {
        for (const s of [-1, 1]) g.fillRect(MID.x + d - 9, MID.y + s * h.y - 3, 26, 6).fillRect(MID.x + s * h.x - 3, MID.y + d - 9, 6, 26);
      }
    }
    // The infield, with the count on it.
    g.fillStyle(0x140f2e, 1).fillRoundedRect(MID.x - inner.x, MID.y - inner.y, inner.x * 2, inner.y * 2, 38);
    for (let i = 0; i <= LANES; i++) {
      const lane = i - 0.5;
      const closed = i === 0 || i === LANES;
      const c = TUBE;
      this.wall(g, lane, closed, 30, c, 0.1);
      this.wall(g, lane, closed, 19, c, 0.2);
      this.wall(g, lane, closed, 9, c, 1);
      this.wall(g, lane, closed, 3, shade(c, 0.75), 1);
    }
    g.fillStyle(0xffffff, 0.14).fillRect(MID.x - 2, MID.y - 70, 4, 140);
    view.world.cars.forEach((c, i) => this.names[i]?.setText(c.name).setColor(c.color));
  }

  protected onUpdate(prev: CrashWorld, next: CrashWorld) {
    for (let i = 0; i < DOTS.length; i++) if (prev.dots[i] === '1' && next.dots[i] === '0') this.taken.push({ i, at: performance.now() });
    if (next.refills > prev.refills) {
      // The stars are back.
      const p = this.screenOf(MID.x, MID.y);
      popText(this, p.x, p.y - 20, 'STARS!', '#ffffff', 64);
    }
    if (next.crashes > prev.crashes && next.crashAt) {
      this.crashedAt = performance.now();
      this.bang = next.crashAt;
      const p = this.screenOf(next.crashAt.x, next.crashAt.y);
      burst(this, p.x, p.y, FIRE, 50);
      burst(this, p.x, p.y, GOLD, 34);
      for (const c of next.cars) burst(this, p.x, p.y, hex(c.color), 24);
      shockwave(this, p.x, p.y, FIRE, 260);
      popText(this, p.x, p.y - 40, 'BOOM!', '#ffd166', 84);
      impact(this, 0.012, FIRE);
    }
  }

  private kindColor(kind: string, w: CrashWorld) {
    return kind === 's' ? 0xffffff : hex(w.cars[Number(kind)]?.color ?? '#ffffff');
  }

  /** A car from above, nose to the right. */
  private car(g: G, color: number, gas: boolean, time: number) {
    if (gas) {
      const f = 26 + Math.sin(time / 28) * 9;
      g.fillStyle(FIRE, 1).fillTriangle(-38, -15, -38, -3, -38 - f, -9).fillTriangle(-38, 15, -38, 3, -38 - f, 9);
      g.fillStyle(GOLD, 1).fillTriangle(-38, -12, -38, -6, -38 - f * 0.55, -9).fillTriangle(-38, 12, -38, 6, -38 - f * 0.55, 9);
    }
    g.fillStyle(0x0a0718, 1);
    for (const x of [-30, 14]) g.fillRoundedRect(x, -31, 20, 62, 5);
    g.fillStyle(INK, 1).fillRoundedRect(-43, -25, 86, 50, 15);
    g.fillStyle(color, 1).fillRoundedRect(-39, -21, 78, 42, 12);
    g.fillStyle(shade(color, 0.45), 1).fillRoundedRect(-36, -18, 72, 9, 4);
    g.fillStyle(shade(color, -0.35), 1).fillRoundedRect(-36, 12, 72, 7, 3);
    // The open seat, for whoever's driving.
    g.fillStyle(INK, 1).fillEllipse(-5, 0, 46, 34);
    g.fillStyle(0xfff3c4, 1).fillRoundedRect(33, -18, 8, 10, 3).fillRoundedRect(33, 8, 8, 10, 3);
  }

  protected drawWorld(g: G, prev: CrashWorld, curr: CrashWorld, t: number, time: number) {
    const now = performance.now();
    const cast = this.cast;
    if (!cast) return;
    const front = cast.begin();
    // Their scores, and the cars they have left.
    curr.cars.forEach((c, n) => {
      const score = String(c.score);
      if (this.scores[n] && this.scores[n].text !== score) this.scores[n].setText(score);
      for (let i = 0; i < LIVES; i++) {
        const x = MID.x + (n ? 200 : -200) + (i - (LIVES - 1) / 2) * 66;
        const there = i < LIVES - curr.crashes;
        g.fillStyle(INK, 1).fillRoundedRect(x - 25, MID.y + 60, 50, 27, 9);
        g.fillStyle(there ? hex(c.color) : 0x3b3170, there ? 1 : 0.6).fillRoundedRect(x - 21, MID.y + 64, 42, 19, 6);
        if (there) g.fillStyle(INK, 0.85).fillEllipse(x - 3, MID.y + 73, 18, 12);
      }
    });

    DOTS.forEach((d, i) => {
      if (curr.dots[i] !== '1') return;
      const kind = curr.kinds[i];
      const shared = kind === 's';
      const color = this.kindColor(kind, curr);
      // The shared ones are white stars, being worth double; a player's own are dots in their color.
      const r = (shared ? 11 : 9.5) + Math.sin(time / 260 + (d.x + d.y) / 90) * 1.4;
      g.fillStyle(color, shared ? 0.13 : 0.2).fillCircle(d.x, d.y, r * 2);
      g.fillStyle(color, 1);
      if (shared) g.fillPoints(star(d.x, d.y, r * 1.55), true);
      else g.fillCircle(d.x, d.y, r);
    });
    this.taken = this.taken.filter((o) => now - o.at < 260);
    for (const o of this.taken) {
      const k = (now - o.at) / 260;
      g.lineStyle(5 * (1 - k), this.kindColor(curr.kinds[o.i], curr), 1 - k).strokeCircle(DOTS[o.i].x, DOTS[o.i].y, 10 + k * 30);
    }

    // Where they crashed: a scorch, and smoke going up from it.
    const since = now - this.crashedAt;
    if (since < WRECK_MS + 900) {
      const fade = Math.min(1, (WRECK_MS + 900 - since) / 900);
      g.fillStyle(0x000000, 0.5 * fade).fillCircle(this.bang.x, this.bang.y, 62);
      for (let i = 0; i < 9; i++) {
        const k = Math.min(1, since / (700 + i * 90));
        const a = i * 2.4;
        const reach = 24 + k * (58 + (i % 3) * 20);
        front.fillStyle(i % 3 ? 0x6d6496 : FIRE, 0.75 * (1 - k)).fillCircle(this.bang.x + Math.cos(a) * reach, this.bang.y + Math.sin(a) * reach - k * 34, 15 + k * 26);
      }
    }

    const show = (key: string, c: CarView, before: CarView | undefined, color: number, driver: Parameters<Cast['put']>[1]) => {
      if (c.wrecked) return;
      const was = before && !before.wrecked ? before : c;
      const [x, y] = [lerp(was.x, c.x, t), lerp(was.y, c.y, t)];
      const turn = was.angle + Phaser.Math.Angle.Wrap(c.angle - was.angle) * t;
      if (c.safe && Math.floor(time / 80) % 2) return;
      g.save();
      g.translateCanvas(x, y);
      g.rotateCanvas(turn);
      // What the headlights light up.
      const beam = 0xfff3c4;
      g.fillStyle(beam, 0.08).fillTriangle(38, 0, 215, -56, 215, 56);
      g.fillStyle(beam, 0.1).fillTriangle(38, 0, 145, -34, 145, 34);
      this.car(g, color, c.gas, time);
      g.restore();
      cast.put(key, driver, x - Math.cos(turn) * 5, y - Math.sin(turn) * 5 - 6, 58, { middle: true });
    };
    curr.cars.forEach((c, i) => show(`d${i}`, c, prev.cars[i], hex(c.color), crewFor(i, hex(c.color))));
    cast.end();
  }
}

/** A five-pointed star. */
function star(x: number, y: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const d = i % 2 ? r * 0.5 : r;
    return new Phaser.Math.Vector2(x + Math.cos(a) * d, y + Math.sin(a) * d);
  });
}
