import Phaser from 'phaser';
import type { ArenaHostView } from '../../../shared/arena';
import { FRUIT_R, PLAYER_R, WORLD, type FruitWorld } from '../../../shared/games/fruitRush';
import { GOLD, INK, WOOD, ball, glow, shade, softShadow } from '../art';
import { Cast, crewFor, spot } from '../crew';
import { ArenaScene } from '../arenaScene';
import { burst } from '../fx';
import { hex } from '../theme';

const TALL = 108;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const FRUIT_COLORS = [0xff5d73, 0xff9f43, 0x4cd37a, 0xb48cff];

/** The TV during Fruit Rush: the yard, fruit falling in (a shadow growing where it'll land), and everyone running about. */
export class FruitRushScene extends ArenaScene<FruitWorld> {
  static readonly KEY = 'fruit-rush';
  protected readonly title = 'FRUIT RUSH';
  protected readonly scoring = 'best';
  protected readonly worldW = WORLD;
  protected readonly worldH = WORLD;

  private cast: Cast | null = null;

  constructor() {
    super(FruitRushScene.KEY);
  }

  protected setup() {
    this.cast = null;
  }

  /** Fruit that's gone has been picked up: a little sparkle where it was. */
  protected onUpdate(prev: FruitWorld, next: FruitWorld) {
    const still = new Set(next.fruit.map((f) => f.id));
    for (const f of prev.fruit) {
      if (still.has(f.id) || f.falling < 1) continue;
      const at = this.screenOf(f.x, f.y);
      burst(this, at.x, at.y, f.gold ? GOLD : FRUIT_COLORS[f.id % FRUIT_COLORS.length], f.gold ? 28 : 12);
    }
  }

  /** Grass with mown stripes and a fence. */
  protected drawStatic(g: Phaser.GameObjects.Graphics, _view: ArenaHostView<FruitWorld>) {
    for (let i = 0; i < 10; i++) g.fillStyle(i % 2 ? 0x2f7d4f : 0x2c7549, 1).fillRect(0, i * 100, WORLD, 100);
    g.lineStyle(22, INK, 1).strokeRect(11, 11, WORLD - 22, WORLD - 22);
    g.lineStyle(14, WOOD, 1).strokeRect(11, 11, WORLD - 22, WORLD - 22);
    g.lineStyle(4, shade(WOOD, 0.3), 1).strokeRect(9, 9, WORLD - 18, WORLD - 18);
  }

  protected drawWorld(g: Phaser.GameObjects.Graphics, prev: FruitWorld, curr: FruitWorld, t: number, time: number) {
    for (const f of curr.fruit) {
      const color = f.gold ? 0xffd166 : FRUIT_COLORS[f.id % FRUIT_COLORS.length];
      if (f.falling < 1) {
        // A shadow where it'll land, growing, and the fruit dropping onto it.
        g.fillStyle(0x000000, 0.15 + 0.2 * f.falling).fillEllipse(f.x, f.y + 6, FRUIT_R * 2 * f.falling + 6, FRUIT_R * f.falling + 3);
        const drop = (1 - f.falling) * 300;
        ball(g, f.x, f.y - drop, FRUIT_R, color, f.falling);
        continue;
      }
      if (f.gold) glow(g, f.x, f.y, FRUIT_R * 3, GOLD);
      softShadow(g, f.x + 3, f.y + FRUIT_R * 0.9, FRUIT_R * 2, FRUIT_R * 0.8);
      ball(g, f.x, f.y, FRUIT_R, color);
      g.fillStyle(INK, 1).fillEllipse(f.x + 6, f.y - FRUIT_R * 1.02, 18, 11);
      g.fillStyle(0x4cd37a, 1).fillEllipse(f.x + 6, f.y - FRUIT_R * 1.02, 14, 7);
    }
    // Whoever's furthest down the yard in front.
    const cast = (this.cast ??= new Cast(this, this.worldLayer, TALL * this.worldScale));
    cast.begin();
    for (const p of [...curr.players].sort((a, b) => a.y - b.y)) {
      const was = prev.players.find((o) => o.playerId === p.playerId);
      const x = was ? lerp(was.x, p.x, t) : p.x;
      const y = was ? lerp(was.y, p.y, t) : p.y;
      const [dx, dy] = was ? [p.x - was.x, p.y - was.y] : [0, 0];
      spot(g, x, y + PLAYER_R * 0.8, PLAYER_R * 2, hex(p.color));
      const step = Math.sin(time / 70 + p.x / 40) * Math.min(1, Math.hypot(dx, dy) / 12);
      cast.put(p.playerId, crewFor(this.view!.players.findIndex((o) => o.playerId === p.playerId), hex(p.color)), x, y + PLAYER_R * 0.85 - Math.abs(step) * 5, TALL, { lean: Phaser.Math.Clamp(dx / 70, -0.28, 0.28) + step * 0.07 });
    }
    cast.end();
  }
}
