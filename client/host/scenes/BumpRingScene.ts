import Phaser from 'phaser';
import type { ArenaHostView } from '../../../shared/arena';
import { BALL_R, CENTER, ICE_R, RADIUS, ROCKS, ROCK_H, ROCK_R, rockAt, rockStands, type BallView, type RingWorld, type Surface } from '../../../shared/games/bumpRing';
import { DANGER, INK, shade } from '../art';
import { ArenaScene } from '../arenaScene';
import { addCrew, crewFor, placeCrew } from '../crew';
import { burst, shockwave } from '../fx';
import { Camera, circle, floorShadow, noTurn, rollTurn, rollingBall, solid, type Turn } from '../stage';
import { hex, text } from '../theme';

const W = 1500;
const H = 935;
/** Someone who's off falls for this long, picking up speed (units/s²), and always clears the edge. */
const FALL_MS = 1_300;
const GRAVITY = 1_500;
const MIN_LEAVE = 230;
const THICK = 70;
/** How tall a character is (world units). */
const TALL = 104;
const LOOK: Record<Surface, { top: number; light: number; rim: number; name: string }> = {
  plain: { top: 0x4a3f9a, light: 0x5a4db4, rim: 0xffd166, name: '' },
  ice: { top: 0x4f7fc4, light: 0x5f92d6, rim: 0xd8f3ff, name: 'SLIPPERY MIDDLE!' },
  rocks: { top: 0x7a5a48, light: 0x8a6853, rim: 0xffb347, name: 'ROCKY BUMPS!' },
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The TV during Bump Ring: a round platform up in the clouds, seen from above and in front (see ../stage), and everyone on their ball. */
export class BumpRingScene extends ArenaScene<RingWorld> {
  static readonly KEY = 'bump-ring';
  protected readonly title = 'BUMP RING';
  protected readonly scoring = 'survival';
  protected readonly worldW = W;
  protected readonly worldH = H;
  private readonly cam = new Camera({ lookX: CENTER, lookY: CENTER, screenX: W / 2, screenY: 425, pitch: 47, distance: 1_900, zoom: 1.17 });
  /** Behind the platform: the sky, and anyone who's fallen off the far side. */
  private sky: Phaser.GameObjects.Graphics | null = null;
  private behind: Phaser.GameObjects.Graphics | null = null;
  private platform: Phaser.GameObjects.Graphics | null = null;
  private notice: Phaser.GameObjects.Text | null = null;
  /** Each player's ball and the character on it, together so they can be put in order from back to front. */
  private actors = new Map<string, { layer: Phaser.GameObjects.Container; g: Phaser.GameObjects.Graphics; image: Phaser.GameObjects.Image }>();
  private names = new Map<string, Phaser.GameObjects.Text>();
  private fellAt = new Map<string, number>();
  private turns = new Map<string, { turn: Turn; x: number; y: number; step: number }>();

  constructor() {
    super(BumpRingScene.KEY);
  }

  protected setup() {
    this.sky = this.behind = this.platform = this.notice = null;
    this.names.clear();
    this.actors.clear();
  }

  protected onUpdate(prev: RingWorld, next: RingWorld) {
    if (next.bump && next.bumps !== prev.bumps) {
      const p = this.cam.at(next.bump.x, next.bump.y, BALL_R);
      const at = this.screenOf(p.x, p.y);
      shockwave(this, at.x, at.y, 0xffffff, 50 + 110 * next.bump.force);
      burst(this, at.x, at.y, 0xffe9a8, 4 + Math.round(14 * next.bump.force));
    }
    for (const b of next.balls) if (!b.on && prev.balls.find((o) => o.playerId === b.playerId)?.on) this.fellAt.set(b.playerId, performance.now());
  }

  /** The sky and the names, once a round. */
  protected drawStatic(g: Phaser.GameObjects.Graphics, view: ArenaHostView<RingWorld>) {
    this.fellAt.clear();
    this.turns.clear();
    if (!this.sky || !this.behind) {
      this.sky = this.add.graphics();
      this.behind = this.add.graphics();
      this.worldLayer.addAt(this.sky, 0).addAt(this.behind, 1);
      this.notice = text(this, W / 2, H - 46, '', 40, '#ffffff', { fontStyle: '700' });
      this.worldLayer.add(this.notice);
    }
    this.platform = g;
    this.notice!.setText(LOOK[view.world.surface].name);
    drawSky(this.sky.clear(), view.seed);
    this.drawPlatform(view.world, 0);

    for (const a of this.actors.values()) a.layer.destroy();
    this.actors.clear();
    view.players.forEach((p, i) => {
      const g = this.add.graphics();
      const image = addCrew(this, crewFor(i, hex(p.color)));
      const layer = this.add.container(0, 0, [g, image]);
      this.worldLayer.add(layer);
      this.actors.set(p.playerId, { layer, g, image });
    });
    for (const t of this.names.values()) t.destroy();
    this.names.clear();
    for (const p of view.players) {
      const t = text(this, 0, 0, p.name, 28, '#ffffff', { fontStyle: '700', stroke: '#140f2e', strokeThickness: 7 });
      this.worldLayer.add(t);
      this.names.set(p.playerId, t);
    }
  }

  protected drawWorld(g: Phaser.GameObjects.Graphics, prev: RingWorld, curr: RingWorld, t: number, time: number) {
    const now = performance.now();
    const behind = this.behind!.clear();
    const radius = lerp(prev.radius, curr.radius, t);
    if (curr.radius < RADIUS) {
      this.drawPlatform({ ...curr, radius }, time);
      if (prev.radius !== curr.radius) this.drawRubble(behind, g, curr, time);
    }
    const balls = curr.balls
      .map((b) => {
        const was = prev.balls.find((o) => o.playerId === b.playerId) ?? b;
        return { b, x: lerp(was.x, b.x, t), y: lerp(was.y, b.y, t) };
      })
      .sort((a, b) => a.y - b.y);
    for (const { b, x, y } of balls) {
      const name = this.names.get(b.playerId);
      const actor = this.actors.get(b.playerId);
      if (!actor) continue;
      actor.g.clear();
      if (!b.on) {
        const secs = (now - (this.fellAt.get(b.playerId) ?? 0)) / 1000;
        if (secs * 1000 >= FALL_MS) {
          actor.image.setVisible(false);
          name?.setVisible(false);
          continue;
        }
        // Out over the edge and down.
        const d = Math.hypot(b.x - CENTER, b.y - CENTER) || 1;
        const out = [(b.x - CENTER) / d, (b.y - CENTER) / d];
        const leaving = Math.max(0, MIN_LEAVE - (b.vx * out[0] + b.vy * out[1]));
        const fx = b.x + (b.vx + out[0] * leaving) * secs;
        const fy = b.y + (b.vy + out[1] * leaving) * secs;
        const z = -GRAVITY * 0.5 * secs * secs;
        // Off the far side, they go down behind the platform.
        if (b.y < CENTER) this.worldLayer.moveTo(actor.layer, 2);
        else this.worldLayer.bringToTop(actor.layer);
        this.drawBall(actor, b, fx, fy, z, Math.min(1, (FALL_MS / 1000 - secs) * 4), now / 40);
        name?.setVisible(false);
        continue;
      }
      const z = curr.surface === 'rocks' ? (rockAt(x, y, radius)?.height ?? 0) : 0;
      this.worldLayer.bringToTop(actor.layer);
      floorShadow(actor.g, this.cam, x, y, z, BALL_R);
      const top = this.drawBall(actor, b, x, y, z, 1, 0);
      name?.setVisible(true).setPosition(top.x, Math.max(20, top.y - TALL * 1.08 * top.s));
    }
    for (const t of this.names.values()) this.worldLayer.bringToTop(t);
    this.worldLayer.bringToTop(this.notice!);
  }

  /** The platform as it is now: drawn once, then again as it crumbles. */
  private drawPlatform(w: RingWorld, time: number) {
    const cam = this.cam;
    const { surface, radius } = w;
    const look = LOOK[surface];
    const crumbling = radius < RADIUS;
    const g = this.platform!.clear();
    // The rock it floats on, tapering away underneath.
    for (const [r, z, tone] of [[0.42, -330, -0.5], [0.66, -230, -0.42], [0.86, -140, -0.34]]) solid(g, cam, circle(CENTER, CENTER, radius * r, 40), z + 90, z, shade(look.top, tone), shade(look.top, tone - 0.12), 0);
    // The rim warns when it's crumbling.
    const rim = crumbling && Math.sin(time / 90) > 0 ? DANGER : look.rim;
    solid(g, cam, circle(CENTER, CENTER, radius, 72), 0, -THICK, rim, shade(look.top, -0.3), 6);
    // Rings on top, so it reads as round and flat.
    for (let i = 0; i < 5; i++) g.fillStyle(i % 2 ? look.light : look.top, 1).fillPoints(cam.flat(circle(CENTER, CENTER, (radius - 14) * (1 - i * 0.2), 64)), true);
    if (surface === 'ice') {
      const ice = Math.min(ICE_R, radius - 16);
      g.fillStyle(0xffffff, 0.35).fillPoints(cam.flat(circle(CENTER, CENTER, ice + 7, 64)), true);
      g.fillStyle(0xbfeaff, 1).fillPoints(cam.flat(circle(CENTER, CENTER, ice, 64)), true);
      g.fillStyle(0xe4f7ff, 1).fillPoints(cam.flat(circle(CENTER - 20, CENTER - 24, ice * 0.8, 64)), true);
      g.lineStyle(7, 0xffffff, 0.95);
      for (const [x, y, l] of [[-120, -60, 90], [-70, -90, 50], [40, 40, 110], [90, 10, 60], [-60, 110, 70]]) {
        if (Math.hypot(x + l, y) > ice) continue;
        const [a, b] = [cam.at(CENTER + x, CENTER + y), cam.at(CENTER + x + l, CENTER + y - l * 0.7)];
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    if (surface === 'rocks') for (const rock of ROCKS.filter((r) => rockStands(r, radius)).sort((a, b) => a.y - b.y)) drawRock(g, cam, rock.x, rock.y);
  }

  /** Bits of the edge dropping away. */
  private drawRubble(back: Phaser.GameObjects.Graphics, front: Phaser.GameObjects.Graphics, w: RingWorld, time: number) {
    for (let i = 0; i < 16; i++) {
      const life = (time / 900 + i / 16) % 1;
      const a = (i * 2.4 + Math.floor(time / 900 + i / 16) * 1.7) % (Math.PI * 2);
      const r = w.radius + 16 + life * 50;
      const [x, y] = [CENTER + Math.cos(a) * r, CENTER + Math.sin(a) * r];
      const p = this.cam.at(x, y, -30 - 620 * life * life);
      const size = (14 + (i % 4) * 5) * p.s;
      const g = y < CENTER ? back : front;
      const pts = Array.from({ length: 5 }, (_, k) => new Phaser.Math.Vector2(p.x + Math.cos(k * 1.26 + life * 6 + i) * size, p.y + Math.sin(k * 1.26 + life * 6 + i) * size * 0.8));
      g.fillStyle(shade(LOOK[w.surface].top, -0.25), 1 - life).fillPoints(pts, true);
    }
  }

  private drawBall({ g, image }: { g: Phaser.GameObjects.Graphics; image: Phaser.GameObjects.Image }, b: BallView, x: number, y: number, z: number, alpha: number, flail: number) {
    const last = this.turns.get(b.playerId) ?? { turn: noTurn(), x, y, step: 0 };
    const [dx, dy] = [x - last.x, y - last.y];
    const turn = rollTurn(last.turn, dx, dy, BALL_R);
    const step = last.step + Math.hypot(dx, dy) / 26;
    this.turns.set(b.playerId, { turn, x, y, step });
    rollingBall(g, this.cam, x, y, z, BALL_R, hex(b.color), turn, alpha);
    const top = this.cam.at(x, y, z + BALL_R * 1.93);
    // Leaning into it, and jigging their feet to stay on.
    placeCrew(image, top.x, top.y + 6 * top.s, TALL * top.s, (b.vx / 420) * 0.28 + Math.sin(step + flail) * 0.07, alpha);
    return top;
  }
}

/** Dusk, with banks of cloud below. */
function drawSky(g: Phaser.GameObjects.Graphics, seed: number) {
  g.fillGradientStyle(0x2a2360, 0x2a2360, 0x8a6fd0, 0x8a6fd0, 1).fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    const r = (n: number) => (((seed >>> 3) + i * 7_919 + n * 104_729) % 1_000) / 1_000;
    const y = 60 + (i / 26) * H;
    const w = 220 + r(1) * 260 + i * 6;
    g.fillStyle(0xffffff, 0.05 + i * 0.0035);
    const x = r(2) * W;
    g.fillEllipse(x, y, w, w * 0.3).fillEllipse(x + w * 0.25, y - w * 0.07, w * 0.55, w * 0.28).fillEllipse(x - w * 0.22, y - w * 0.04, w * 0.45, w * 0.22);
  }
}

/** A smooth rocky bump: discs piled up, lighter toward the top. */
function drawRock(g: Phaser.GameObjects.Graphics, cam: Camera, x: number, y: number) {
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const d = ROCK_R * (1 - i / steps);
    const z = (ROCK_H * (1 + Math.cos((Math.PI * d) / ROCK_R))) / 2;
    const pts = cam.flat(circle(x, y, Math.max(6, d), 28), z);
    if (i === 0) g.fillStyle(INK, 0.35).fillPoints(cam.flat(circle(x, y, ROCK_R + 5, 28)), true);
    g.fillStyle(shade(0xa98468, -0.42 + (i / steps) * 0.72), 1).fillPoints(pts, true);
  }
}
