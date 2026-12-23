import Phaser from 'phaser';
import type { ArenaHostView } from '../../../shared/arena';
import { BALL_R, GRAVITY, OPENING, RIM, SLING_Y, TIP, TUB_H, WORLD_H, WORLD_W, slingX, throwOf, type TossWorld } from '../../../shared/games/tubToss';
import { GOLD, GRASS, GRASS_DARK, INK, WOOD, ball, duskSky, glow, shade } from '../art';
import { ArenaScene } from '../arenaScene';
import { burst, popText, shockwave } from '../fx';
import { hex } from '../theme';

type G = Phaser.GameObjects.Graphics;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** How long a tub takes to tip out and come back. */
const TIP_MS = 700;

/** The TV during Tub Toss: one yard, everyone's slingshot along the bottom, and the tubs overhead. */
export class TubTossScene extends ArenaScene<TossWorld> {
  static readonly KEY = 'tub-toss';
  protected readonly title = 'TUB TOSS';
  protected readonly scoring = 'best';
  protected readonly worldW = WORLD_W;
  protected readonly worldH = WORLD_H;
  private lastEvent = 0;
  /** When each tub last tipped. */
  private tipped = new Map<number, number>();

  constructor() {
    super(TubTossScene.KEY);
  }

  protected setup() {
    this.lastEvent = 0;
    this.tipped.clear();
  }

  protected drawStatic(g: G, _view: ArenaHostView<TossWorld>) {
    this.lastEvent = 0;
    this.tipped.clear();
    duskSky(g, 0, 0, WORLD_W, WORLD_H);
    g.fillStyle(0xffffff, 0.5);
    for (let i = 0; i < 40; i++) g.fillRect((i * 397) % WORLD_W, (i * 151) % 420, 3, 3);
    g.fillStyle(0x4a3f95, 1).fillEllipse(300, 960, 1100, 460).fillEllipse(1300, 980, 1200, 560);
    g.fillStyle(GRASS_DARK, 1).fillRect(0, WORLD_H - 62, WORLD_W, 62);
    g.fillStyle(GRASS, 1).fillRect(0, WORLD_H - 62, WORLD_W, 16);
  }

  protected onUpdate(prev: TossWorld, next: TossWorld) {
    next.tubs.forEach((t, i) => t.tips > (prev.tubs[i]?.tips ?? 0) && this.tipped.set(i, performance.now()));
    for (const e of next.events) {
      if (e.id <= this.lastEvent) continue;
      this.lastEvent = e.id;
      const at = this.screenOf(e.x, e.y);
      const color = next.slings[e.who]?.color ?? '#ffffff';
      if (e.kind === 'clack') burst(this, at.x, at.y, 0xffffff, 7);
      else {
        popText(this, at.x, at.y - 24, `+${e.points}`, color, e.kind === 'tip' ? 64 : 40);
        burst(this, at.x, at.y, e.kind === 'tip' ? GOLD : hex(color), e.kind === 'tip' ? 40 : 14);
        if (e.kind === 'tip') shockwave(this, at.x, at.y, GOLD, 130);
      }
    }
  }

  private tub(g: G, t: TossWorld['tubs'][number], x: number, y: number, slings: TossWorld['slings'], tipping: number) {
    const color = t.owner === null ? GOLD : hex(slings[t.owner]?.color ?? '#ffffff');
    if (t.owner === null) glow(g, x, y + TUB_H / 2, 120, GOLD);
    const turn = tipping < 1 ? Math.sin(tipping * Math.PI) * 2.6 : 0;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    // Turned about its middle.
    const at = (px: number, py: number) => new Phaser.Math.Vector2(x + px * c - (py - TUB_H / 2) * s, y + TUB_H / 2 + px * s + (py - TUB_H / 2) * c);
    const poly = (pts: [number, number][], fill: number, alpha = 1) => g.fillStyle(fill, alpha).fillPoints(pts.map(([px, py]) => at(px, py)), true, true);
    // What's in it, peeping over the top.
    if (turn === 0) t.inside.forEach((who, k) => ball(g, x + (k - (t.inside.length - 1) / 2) * 25, y + 4, 14, hex(slings[who]?.color ?? '#ffffff')));
    poly([[-RIM - 5, -5], [RIM + 5, -5], [OPENING, TUB_H + 5], [-OPENING, TUB_H + 5]], INK);
    poly([[-RIM + 2, 2], [RIM - 2, 2], [OPENING - 5, TUB_H - 1], [-OPENING + 5, TUB_H - 1]], color);
    poly([[-RIM + 10, 24], [RIM - 10, 24], [RIM - 14, 34], [-RIM + 14, 34]], shade(color, -0.3));
    poly([[-RIM - 8, -9], [RIM + 8, -9], [RIM + 8, 12], [-RIM - 8, 12]], INK);
    poly([[-RIM - 3, -4], [RIM + 3, -4], [RIM + 3, 7], [-RIM - 3, 7]], shade(color, 0.35));
    // How many are in, of the four that tip it.
    if (turn === 0) for (let k = 0; k < TIP; k++) g.fillStyle(k < t.inside.length ? 0xffffff : INK, k < t.inside.length ? 1 : 0.35).fillCircle(x + (k - (TIP - 1) / 2) * 17, y + 46, 5.5);
  }

  protected drawWorld(g: G, prev: TossWorld, curr: TossWorld, t: number) {
    const now = performance.now();
    curr.tubs.forEach((b, i) => {
      const was = prev.tubs[i] ?? b;
      this.tub(g, b, lerp(was.x, b.x, t), lerp(was.y, b.y, t), curr.slings, (now - (this.tipped.get(i) ?? -1e9)) / TIP_MS);
    });
    curr.slings.forEach((s, i) => {
      const x = slingX(i, curr.slings.length);
      const color = hex(s.color);
      const was = prev.slings[i] ?? s;
      const power = lerp(was.power, s.power, t);
      const angle = lerp(was.angle, s.angle, t);
      const [bx, by] = [x - Math.sin(angle) * power * 70, SLING_Y + Math.cos(angle) * power * 70];
      for (const [w, c] of [[18, INK], [11, WOOD]] as const) {
        g.lineStyle(w, c, 1).lineBetween(x, WORLD_H - 20, x, SLING_Y + 40).lineBetween(x, SLING_Y + 42, x - 24, SLING_Y - 4).lineBetween(x, SLING_Y + 42, x + 24, SLING_Y - 4);
      }
      g.lineStyle(6, 0xff9f43, 1).lineBetween(x - 24, SLING_Y - 2, bx, by).lineBetween(x + 24, SLING_Y - 2, bx, by);
      g.fillStyle(INK, 1).fillRoundedRect(x - 46, WORLD_H - 30, 92, 26, 9).fillStyle(color, 1).fillRoundedRect(x - 42, WORLD_H - 26, 84, 18, 6);
      if (s.ready) ball(g, bx, by, BALL_R, color);
      if (power > 0.05) {
        // The start of the throw, and no more: where it lands is for them to judge.
        const { vx, vy } = throwOf(angle, power);
        for (let k = 1; k <= 7; k++) {
          const at = k * 0.045;
          g.fillStyle(color, 1 - k * 0.11).fillCircle(x + vx * at, SLING_Y + vy * at + (GRAVITY * at * at) / 2, 6 - k * 0.4);
        }
      }
    });
    const before = new Map(prev.balls.map((b) => [b.id, b]));
    for (const b of curr.balls) {
      const was = before.get(b.id) ?? b;
      ball(g, lerp(was.x, b.x, t), lerp(was.y, b.y, t), BALL_R, hex(curr.slings[b.who]?.color ?? '#ffffff'));
    }
  }
}
