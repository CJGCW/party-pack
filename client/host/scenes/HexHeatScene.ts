import Phaser from 'phaser';
import type { ArenaHostView } from '../../../shared/arena';
import { LAYOUT, PLAYER_R, SINK_DEPTH, TILE_COLORS, WORLD, tileAt, type HeatWorld } from '../../../shared/games/hexHeat';
import { INK, shade } from '../art';
import { ArenaScene } from '../arenaScene';
import { addCrew, crewFor, placeCrew } from '../crew';
import { burst, shockwave } from '../fx';
import { Camera, floorShadow, noTurn, rollTurn, rollingBall, solid, type Point, type Turn } from '../stage';
import { hex, text } from '../theme';

const W = 1500;
const H = 935;
const NAMES = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'ORANGE', 'WHITE'];
const FILLS = TILE_COLORS.map(hex);
/** The lava's surface: just above a hex that's all the way down. */
const LAVA_Z = -(SINK_DEPTH - 14);
const FALL_MS = 900;
const GRAVITY = 1_700;
/** How tall a character is (world units). */
const TALL = 88;
const POLE = { x: WORLD / 2, y: -40 };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A colour part way to another. */
function mix(a: number, b: number, t: number) {
  const c = (shift: number) => Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t)) << shift;
  return c(16) | c(8) | c(0);
}

/** The tiles from the back to the front. */
const ORDER = LAYOUT.tiles.map((_, i) => i).sort((a, b) => LAYOUT.tiles[a].y - LAYOUT.tiles[b].y);

/** The TV during Hot Hexes: seven columns standing in lava, seen from above and in front (see ../stage), and the flag that says which one to be on. */
export class HexHeatScene extends ArenaScene<HeatWorld> {
  static readonly KEY = 'hex-heat';
  protected readonly title = 'HOT HEXES';
  protected readonly scoring = 'survival';
  protected readonly worldW = W;
  protected readonly worldH = H;
  private readonly cam = new Camera({ lookX: WORLD / 2, lookY: WORLD / 2, screenX: W / 2, screenY: 500, pitch: 48, distance: 1_900, zoom: 1.08 });
  private flagText: Phaser.GameObjects.Text | null = null;
  /** Each player's ball and the character on it, together so they can be put in order from back to front. */
  private actors = new Map<string, { layer: Phaser.GameObjects.Container; g: Phaser.GameObjects.Graphics; image: Phaser.GameObjects.Image }>();
  /** A layer for each column, so whoever's on it can go in front of it and behind the next. */
  private columns: Phaser.GameObjects.Graphics[] = [];
  private names = new Map<string, Phaser.GameObjects.Text>();
  private outAt = new Map<string, number>();
  private turns = new Map<string, { turn: Turn; x: number; y: number; step: number }>();

  constructor() {
    super(HexHeatScene.KEY);
  }

  protected setup() {
    this.flagText = null;
    this.names.clear();
    this.actors.clear();
    this.columns = [];
  }

  protected onUpdate(prev: HeatWorld, next: HeatWorld) {
    for (const p of next.players) if (!p.in && prev.players.find((o) => o.playerId === p.playerId)?.in) this.outAt.set(p.playerId, performance.now());
    if (next.stage === 'call' && prev.stage !== 'call') {
      const p = this.cam.at(POLE.x, POLE.y, 90);
      const at = this.screenOf(p.x + 50, p.y);
      shockwave(this, at.x, at.y, FILLS[next.called], 170);
    }
  }

  protected drawStatic(g: Phaser.GameObjects.Graphics, view: ArenaHostView<HeatWorld>) {
    this.outAt.clear();
    this.turns.clear();
    g.fillGradientStyle(0x3a1230, 0x3a1230, 0x8f2413, 0x8f2413, 1).fillRect(0, 0, W, H);
    if (!this.columns.length) {
      this.columns = LAYOUT.tiles.map(() => this.add.graphics());
      this.worldLayer.add(this.columns);
    }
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
      const t = text(this, 0, 0, p.name, 26, '#ffffff', { fontStyle: '700', stroke: '#140f2e', strokeThickness: 7 });
      this.worldLayer.add(t);
      this.names.set(p.playerId, t);
    }
    if (!this.flagText) {
      this.flagText = text(this, 0, 0, '', 44, '#140f2e', { fontStyle: '700' });
      this.worldLayer.add(this.flagText);
    }
  }

  protected drawWorld(g: Phaser.GameObjects.Graphics, prev: HeatWorld, curr: HeatWorld, t: number, time: number) {
    const cam = this.cam;
    const now = performance.now();
    const sameCall = prev.called === curr.called;
    const depth = sameCall ? lerp(prev.depth, curr.depth, t) : curr.depth;
    this.drawLava(g, time);
    this.drawFlag(g, curr, time);

    const players = curr.players.map((p) => {
      const was = prev.players.find((o) => o.playerId === p.playerId) ?? p;
      const [x, y] = [lerp(was.x, p.x, t), lerp(was.y, p.y, t)];
      return { p, x, y, z: lerp(was.z, p.z, t), tile: tileAt(LAYOUT, x, y) };
    });
    // Anyone falling off the back goes behind the columns.
    const falling = players.filter(({ p }) => !p.in);
    const drawFalling = (back: boolean) => {
      for (const { p, x, y, z } of falling) {
        if (y < WORLD / 2 !== back) continue;
        const secs = (now - (this.outAt.get(p.playerId) ?? 0)) / 1000;
        this.names.get(p.playerId)?.setVisible(false);
        const actor = this.actors.get(p.playerId);
        if (!actor) continue;
        actor.g.clear();
        actor.image.setVisible(false);
        if (secs * 1000 >= FALL_MS) continue;
        const fz = z - GRAVITY * 0.5 * secs * secs;
        const [fx, fy] = [x + p.vx * secs, y + p.vy * secs];
        if (fz > LAVA_Z - PLAYER_R * 2) this.drawPlayer(p, fx, fy, fz, 1, now / 40);
        else if (!this.turns.has(`${p.playerId}|splash`)) {
          this.turns.set(`${p.playerId}|splash`, { turn: noTurn(), x: 0, y: 0, step: 0 });
          const at = cam.at(fx, fy, LAVA_Z);
          const s = this.screenOf(at.x, at.y);
          burst(this, s.x, s.y, 0xffb347, 34);
          shockwave(this, s.x, s.y, 0xff8a3d, 130);
        }
      }
    };
    drawFalling(true);

    // From the back to the front: each column, then whoever's on it.
    for (const i of ORDER) {
      const column = this.columns[i].clear();
      this.worldLayer.bringToTop(column);
      const tile = LAYOUT.tiles[i];
      const right = curr.colors[i] === curr.called;
      const z = right ? 0 : -depth;
      // It glows hotter the lower it sinks.
      const color = right ? FILLS[curr.colors[i]] : mix(FILLS[curr.colors[i]], 0xff5a1f, 0.55 * (depth / SINK_DEPTH));
      if (z > LAVA_Z) {
        const pts = tile.points as Point[];
        solid(column, cam, pts, z, LAVA_Z, color, shade(color, -0.42));
        // The face, set in a little, lit from the back left.
        const inset = (k: number): Point[] => pts.map(([x, y]) => [tile.x + (x - tile.x) * k, tile.y + (y - tile.y) * k]);
        column.fillStyle(shade(color, 0.22), 1).fillPoints(cam.flat(inset(0.9), z), true);
        column.fillStyle(color, 1).fillPoints(cam.flat(inset(0.8), z), true);
        const called = right && curr.stage !== 'wait' && curr.stage !== 'rise';
        if (called) column.lineStyle(10, 0xffffff, 0.55 + 0.4 * Math.sin(time / 110)).strokePoints(cam.flat(inset(0.93), z), true);
      } else {
        column.fillStyle(0xffe08a, 0.25 + 0.1 * Math.sin(time / 160 + i)).fillPoints(cam.flat(tile.points as Point[], LAVA_Z), true);
      }
      for (const { p, x, y, z: pz } of players.filter((o) => o.p.in && o.tile === i).sort((a, b) => a.y - b.y)) {
        const actor = this.actors.get(p.playerId);
        if (!actor) continue;
        floorShadow(actor.g.clear(), cam, x, y, z, PLAYER_R);
        const top = this.drawPlayer(p, x, y, pz, 1, 0);
        this.names.get(p.playerId)?.setVisible(true).setPosition(top.x, top.y - TALL * 1.08 * top.s);
      }
    }
    drawFalling(false);
    for (const t of this.names.values()) this.worldLayer.bringToTop(t);
  }

  private drawPlayer(p: HeatWorld['players'][number], x: number, y: number, z: number, alpha: number, flail: number) {
    const { layer, g, image } = this.actors.get(p.playerId)!;
    this.worldLayer.bringToTop(layer);
    const last = this.turns.get(p.playerId) ?? { turn: noTurn(), x, y, step: 0 };
    const [dx, dy] = [x - last.x, y - last.y];
    const turn = rollTurn(last.turn, dx, dy, PLAYER_R);
    const step = last.step + Math.hypot(dx, dy) / 26;
    this.turns.set(p.playerId, { turn, x, y, step });
    rollingBall(g, this.cam, x, y, z, PLAYER_R, hex(p.color), turn, alpha);
    const top = this.cam.at(x, y, z + PLAYER_R * 1.93);
    placeCrew(image, top.x, top.y + 5 * top.s, TALL * top.s, (p.vx / 480) * 0.26 + Math.sin(step + flail) * 0.07, alpha);
    return top;
  }

  /** Slow bright blobs drifting on the lava. */
  private drawLava(g: Phaser.GameObjects.Graphics, time: number) {
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4;
      const r = 200 + ((i * 97) % 620);
      const p = this.cam.at(WORLD / 2 + Math.cos(a + time / 40_000) * r * 1.35, WORLD / 2 + Math.sin(a + time / 40_000) * r, LAVA_Z);
      const w = (90 + ((i * 53) % 110)) * p.s * (1 + 0.12 * Math.sin(time / 900 + i));
      g.fillStyle(i % 3 ? 0xff7a2a : 0xffc04d, 0.28).fillEllipse(p.x, p.y, w, w * 0.42);
    }
  }

  /** The flag at the back: rolled up and dark until the call, then flying its colour, with its name on it. */
  private drawFlag(g: Phaser.GameObjects.Graphics, w: HeatWorld, time: number) {
    const [foot, top] = [this.cam.at(POLE.x, POLE.y, LAVA_Z), this.cam.at(POLE.x, POLE.y, 120)];
    const up = w.stage === 'call' || w.stage === 'sink' || w.stage === 'down';
    const label = this.flagText!;
    const x = foot.x - 130;
    g.lineStyle(22, INK, 1).lineBetween(x, foot.y, x, top.y - 6);
    g.lineStyle(12, 0xd9d2f5, 1).lineBetween(x, foot.y, x, top.y - 6);
    g.fillStyle(INK, 1).fillCircle(x, top.y - 10, 15);
    g.fillStyle(0xffd166, 1).fillCircle(x, top.y - 10, 10);
    label.setVisible(up);
    if (!up) return;
    // How far up it's gone.
    const k = w.stage === 'call' ? Math.min(1, (w.stageLength - w.stageMs) / 180) : 1;
    const [fw, fh] = [280, 112];
    const y = lerp(foot.y - fh, top.y + 4, k);
    const wave = (u: number) => Math.sin(time / 170 - u * 5) * 8 * u;
    const edge = (grow: number) => {
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i <= 10; i++) pts.push(new Phaser.Math.Vector2(x + 6 + (fw + grow) * (i / 10), y - grow + wave(i / 10)));
      for (let i = 10; i >= 0; i--) pts.push(new Phaser.Math.Vector2(x + 6 + (fw + grow) * (i / 10), y + fh + grow + wave(i / 10)));
      return pts;
    };
    g.fillStyle(INK, 1).fillPoints(edge(6), true);
    g.fillStyle(FILLS[w.called], 1).fillPoints(edge(0), true);
    label.setText(NAMES[w.called]).setPosition(x + 6 + fw / 2, y + fh / 2 + wave(0.5));
  }
}
