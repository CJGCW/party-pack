import Phaser from 'phaser';
import { DANGER, INK, SEA, SKY, WOOD, glow, shade, softShadow } from '../art';
import { FLAGS, callsFor, refereeFlags, type Call, type Flag, type FlagHostView, type FlagState } from '../../../shared/games/flagSignal';
import { addCrew, crewFor, placeCrew, type CrewMember } from '../crew';
import { burst, popText, shockwave } from '../fx';
import { GameHud } from '../hud';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { COLORS, HEIGHT, WIDTH, addBackdrop, burstConfetti, hex, text } from '../theme';

type G = Phaser.GameObjects.Graphics;

const CLOTH: Record<Flag, number> = { white: 0xf7f4ff, red: 0xff4d63 };
/** The referee's feet, the pier everyone stands on, and the water under it. */
const REF = { x: WIDTH / 2, y: 610 };
const PIER_Y = 850;
const WATER_Y = 985;
const STEEL = 0xc9cde0;
const FALL_MS = 1_000;
/** The referee: a robot with a siren on its head. */
const REFEREE: CrewMember = { kind: 'b', traits: [3, 1, 2, 0] };
const REF_TALL = 330;
const PLAYER_TALL = 178;

/**
 * The TV during Flag Signal: the robot referee up on a box raising flags (worked out from the round's
 * seed and clock, the same as the server does), and everyone on the pier below, each on their own
 * trapdoor with a flag in each hand.
 */
export class FlagSignalScene extends Phaser.Scene {
  static readonly KEY = 'flag-signal';
  private view: FlagHostView | null = null;
  private viewAt = 0;
  private calls: Call[] = [];
  private roundKey = '';
  private phaseKey = '';
  private g!: G;
  private hud!: GameHud;
  private refImage!: Phaser.GameObjects.Image;
  /** Everyone's characters. */
  private crew = new Map<string, Phaser.GameObjects.Image>();
  private stageText!: Phaser.GameObjects.Text;
  private labels!: Phaser.GameObjects.Container;
  private overlay!: Phaser.GameObjects.Container;
  /** When each player dropped, and how far up each one's flags are drawn (easing to where they should be). */
  private fellAt = new Map<string, number>();
  private arms = new Map<string, Record<Flag, number>>();

  constructor() {
    super(FlagSignalScene.KEY);
  }

  create() {
    this.view = null;
    this.phaseKey = this.roundKey = '';
    addBackdrop(this);
    this.g = this.add.graphics();
    this.crew.clear();
    this.refImage = addCrew(this, REFEREE);
    this.hud = new GameHud(this, 'FLAG SIGNAL');
    this.stageText = text(this, WIDTH / 2, 160, '', 44, COLORS.accent, { fontStyle: '700' });
    this.labels = this.add.container(0, 0);
    this.overlay = this.add.container(0, 0).setDepth(50);
    listen(this, 'gameView', (v: FlagHostView) => this.applyView(v));
    if (net.gameView) this.applyView(net.gameView as FlagHostView);
  }

  /** Where player `i` of `n` stands, and how big they are. */
  private spot(i: number, n: number) {
    const gap = Math.min(300, (WIDTH - 120) / n);
    return { x: WIDTH / 2 + (i - (n - 1) / 2) * gap, gap, size: Math.min(1, gap / 220) };
  }

  private applyView(v: FlagHostView) {
    this.view = v;
    this.viewAt = performance.now();
    const roundKey = `${v.puzzleNumber}|${v.seed}`;
    if ([...this.crew.keys()].join() !== v.boards.map((b) => b.playerId).join()) {
      for (const image of this.crew.values()) image.destroy();
      this.crew = new Map(v.boards.map((b, i) => [b.playerId, addCrew(this, crewFor(i, hex(b.color)))]));
      this.children.bringToTop(this.labels);
    }
    if (roundKey !== this.roundKey) {
      this.roundKey = roundKey;
      this.calls = callsFor(v.seed);
      this.fellAt.clear();
      this.arms.clear();
    }
    this.hud.setHeader(`Round ${v.puzzleNumber} of ${v.totalPuzzles}`);
    v.boards.forEach((b, i) => {
      if (!b.state.out || this.fellAt.has(b.playerId)) return;
      this.fellAt.set(b.playerId, performance.now());
      const at = this.spot(i, v.boards.length);
      popText(this, at.x, PIER_Y - 230, b.state.out === 'wrong' ? 'WRONG!' : 'TOO SLOW!', b.color, Math.min(44, at.gap / 5.4));
      this.time.delayedCall(FALL_MS * 0.45, () => {
        burst(this, at.x, WATER_Y, SKY, 34);
        shockwave(this, at.x, WATER_Y, SKY, 110);
      });
    });
    const key = `${v.puzzleNumber}|${v.phase}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.overlay.removeAll(true);
      if (v.phase === 'result' && v.boards.some((b) => b.endedAtMs === null)) burstConfetti(this, WIDTH / 2, 360, 60);
      if (v.phase === 'gameEnd') showRoundScores(this, this.overlay, v.boards.map((b) => ({ name: b.name, color: b.color, points: v.gamePoints[b.playerId] ?? 0 })));
    }
    this.labels.removeAll(true);
    v.boards.forEach((b, i) => {
      const { x, gap } = this.spot(i, v.boards.length);
      const out = b.endedAtMs !== null;
      const size = Math.min(34, gap / 5.2);
      this.labels.add(text(this, x, PIER_Y + 52, b.name, size, out ? COLORS.muted : b.color, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 8 }));
      const line = v.phase === 'result' || v.phase === 'gameEnd' ? `+${b.points}` : out ? 'OUT' : '';
      if (line) this.labels.add(text(this, x, PIER_Y + 92, line, size, out && v.phase === 'play' ? COLORS.danger : COLORS.accent, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 8 }));
    });
  }

  update(time: number) {
    const v = this.view;
    const g = this.g.clear();
    if (!v) return;
    const now = performance.now();
    const secs = Math.max(0, Math.ceil((v.msLeft - (now - this.viewAt)) / 1000));
    this.hud.clock(v.phase === 'play' ? secs : null);
    this.hud.countdown(v.phase === 'ready' ? Math.max(1, secs) : null);
    const ms = v.phase === 'play' ? v.roundMs + (now - this.viewAt) : 0;
    const flags = v.phase === 'play' ? refereeFlags(this.calls, ms) : { white: 0, red: 0 };
    const n = this.calls.filter((c) => ms >= c.start).length;
    this.stageText.setText(v.phase === 'play' && n ? `Flag ${n}` : '');

    this.drawPier(g, v, now, time);
    this.drawReferee(g, flags, time);
    v.boards.forEach((b, i) => {
      const { x, size } = this.spot(i, v.boards.length);
      const fell = this.fellAt.get(b.playerId);
      const secsDown = fell === undefined ? 0 : (now - fell) / 1000;
      const image = this.crew.get(b.playerId)!;
      if (fell !== undefined && secsDown * 1000 > FALL_MS * 0.5) {
        image.setVisible(false);
        return;
      }
      const arms = this.arms.get(b.playerId) ?? { white: 0, red: 0 };
      for (const f of FLAGS) arms[f] += ((v.phase === 'play' && b.state.raised === f ? 1 : 0) - arms[f]) * Math.min(1, this.game.loop.delta / 60);
      this.arms.set(b.playerId, arms);
      this.drawPlayer(g, image, x, PIER_Y + 900 * secsDown * secsDown, size, hex(b.color), arms, b.state, time + i * 370);
    });
  }

  /** The water, the pier's planks and posts, and a trapdoor for each player. */
  private drawPier(g: G, v: FlagHostView, now: number, time: number) {
    g.fillStyle(SEA, 1).fillRect(0, WATER_Y - 40, WIDTH, HEIGHT - WATER_Y + 40);
    for (let row = 0; row < 3; row++) {
      g.fillStyle(shade(SEA, 0.12 + row * 0.08), 0.6);
      for (let x = -80; x < WIDTH + 80; x += 170) g.fillEllipse(x + row * 60 + Math.sin(time / 900 + row) * 26, WATER_Y - 32 + row * 36, 120, 9);
    }
    const n = v.boards.length;
    const { gap } = this.spot(0, n);
    const [left, right] = [WIDTH / 2 - (gap * n) / 2 - 30, WIDTH / 2 + (gap * n) / 2 + 30];
    for (let i = 0; i <= n; i++) {
      const x = WIDTH / 2 + (i - n / 2) * gap;
      g.fillStyle(INK, 1).fillRect(x - 15, PIER_Y + 10, 30, WATER_Y - PIER_Y + 20);
      g.fillStyle(shade(WOOD, -0.4), 1).fillRect(x - 10, PIER_Y + 10, 20, WATER_Y - PIER_Y + 14);
    }
    g.fillStyle(INK, 1).fillRoundedRect(left - 5, PIER_Y - 5, right - left + 10, 32, 8);
    g.fillStyle(WOOD, 1).fillRoundedRect(left, PIER_Y, right - left, 22, 5);
    g.fillStyle(shade(WOOD, 0.3), 1).fillRect(left + 6, PIER_Y + 2, right - left - 12, 5);
    v.boards.forEach((b, i) => {
      const { x } = this.spot(i, n);
      const w = gap * 0.62;
      const fell = this.fellAt.get(b.playerId);
      const open = fell === undefined ? 0 : Math.min(1, (now - fell) / 110);
      if (!open) {
        // Painted in their colour.
        g.fillStyle(INK, 1).fillRect(x - w / 2 - 4, PIER_Y - 3, w + 8, 28);
        g.fillStyle(shade(hex(b.color), -0.3), 1).fillRect(x - w / 2, PIER_Y, w, 22);
        g.fillStyle(hex(b.color), 1).fillRect(x - w / 2, PIER_Y, w, 14);
        g.fillStyle(INK, 1).fillRect(x - 2, PIER_Y, 4, 22);
        return;
      }
      // The hole, and its two doors swung down.
      g.fillStyle(0x0b1d38, 1).fillRect(x - w / 2, PIER_Y - 5, w, 32);
      for (const side of [-1, 1]) {
        const hinge = x + (side * w) / 2;
        const a = (open * Math.PI) / 2;
        const [ex, ey] = [hinge - side * Math.cos(a) * (w / 2), PIER_Y + 8 + Math.sin(a) * (w / 2)];
        g.lineStyle(20, INK, 1).lineBetween(hinge, PIER_Y + 8, ex, ey);
        g.lineStyle(12, shade(hex(b.color), -0.15), 1).lineBetween(hinge, PIER_Y + 8, ex, ey);
      }
    });
  }

  /** An arm with a flag in its hand. `up`: 0 is held low, 1 is straight up. `side`: -1 left, 1 right. */
  private drawArm(g: G, x: number, y: number, side: number, up: number, flag: Flag, s: number, sleeve: number, time: number) {
    const a = (-42 + up * 122) * (Math.PI / 180);
    const [hx, hy] = [x + side * Math.cos(a) * 92 * s, y - Math.sin(a) * 92 * s];
    g.lineStyle(30 * s, INK, 1).lineBetween(x, y, hx, hy);
    g.lineStyle(20 * s, sleeve, 1).lineBetween(x, y, hx, hy);
    // The stick carries on from the hand; the cloth hangs from its far end, away from the body.
    const p = (-24 + up * 112) * (Math.PI / 180);
    const [dx, dy] = [side * Math.cos(p), -Math.sin(p)];
    const at = (d: number) => ({ x: hx + dx * d * s, y: hy + dy * d * s });
    const [from, to] = [at(-24), at(150)];
    const [nx, ny] = [side * Math.sin(p), Math.cos(p)];
    const wave = (u: number) => Math.sin(time / 130 - u * 4) * 7 * u * s;
    const [top, low] = [at(146), at(66)];
    const cloth: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 6; i++) cloth.push(new Phaser.Math.Vector2(top.x + nx * 112 * s * (i / 6), top.y + ny * 112 * s * (i / 6) + wave(i / 6)));
    for (let i = 6; i >= 0; i--) cloth.push(new Phaser.Math.Vector2(low.x + nx * 112 * s * (i / 6), low.y + ny * 112 * s * (i / 6) + wave(i / 6)));
    g.fillStyle(CLOTH[flag], 1).fillPoints(cloth, true);
    g.lineStyle(7 * s, INK, 1).strokePoints(cloth, true);
    g.lineStyle(15 * s, INK, 1).lineBetween(from.x, from.y, to.x, to.y);
    g.lineStyle(8 * s, 0xe8c48a, 1).lineBetween(from.x, from.y, to.x, to.y);
    g.fillStyle(INK, 1).fillCircle(hx, hy, 19 * s);
    g.fillStyle(shade(sleeve, 0.35), 1).fillCircle(hx, hy, 14 * s);
  }

  /** The referee, up on a box, leaning toward whichever flag is higher. */
  private drawReferee(g: G, flags: Record<Flag, number>, time: number) {
    const { x, y } = REF;
    g.fillStyle(INK, 1).fillRoundedRect(x - 176, y - 6, 352, 132, 14);
    g.fillStyle(shade(DANGER, -0.35), 1).fillRoundedRect(x - 168, y + 2, 336, 116, 10);
    g.fillStyle(DANGER, 1).fillRoundedRect(x - 168, y + 2, 336, 92, 10);
    g.fillStyle(0xffffff, 0.9).fillRect(x - 168, y + 38, 336, 16);
    softShadow(g, x, y + 2, 230, 26);
    const lean = (flags.red - flags.white) * 0.07;
    const cy = y - REF_TALL * 0.46;
    // The siren on its head flashes while a flag's on the move.
    const moving = Math.max(flags.white, flags.red);
    if (moving > 0.05) glow(g, x + lean * 300, y - REF_TALL * 0.86, 120, 0xff4d5e, 1.6 + 0.9 * Math.sin(time / 60));
    this.drawArm(g, x - 88, cy, -1, flags.white, 'white', 1.15, STEEL, time);
    this.drawArm(g, x + 88, cy, 1, flags.red, 'red', 1.15, STEEL, time + 200);
    placeCrew(this.refImage, x, y + 4 + Math.sin(time / 320) * 2, REF_TALL, lean);
  }

  /** A player's character on their trapdoor, with arms and gloves in their colour and a flag in each hand. */
  private drawPlayer(g: G, image: Phaser.GameObjects.Image, x: number, feet: number, s: number, color: number, arms: Record<Flag, number>, state: FlagState, time: number) {
    const falling = !!state.out;
    const tall = PLAYER_TALL * s;
    const cy = feet - tall * 0.42;
    if (!falling) softShadow(g, x, feet, 110 * s, 16 * s);
    const flail = falling ? 0.5 + 0.4 * Math.sin(time / 35) : 0;
    this.drawArm(g, x - 38 * s, cy, -1, falling ? flail : arms.white, 'white', s * 0.6, color, time);
    this.drawArm(g, x + 38 * s, cy, 1, falling ? 1 - flail : arms.red, 'red', s * 0.6, color, time + 90);
    placeCrew(image, x, feet + 3, tall, falling ? Math.sin(time / 60) * 0.25 : (arms.red - arms.white) * 0.06 + Math.sin(time / 380) * 0.02);
  }
}
