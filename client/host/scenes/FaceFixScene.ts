import Phaser from 'phaser';
import type { VolleyBoardView } from '../../../shared/volleys';
import { MORPH_MS, PASS, PLAIN_MS, plainFace, targetFor, type Face, type FixBoardState } from '../../../shared/games/faceFix';
import { drawFace } from '../../faceArt';
import ballPicture from '../../img/ball.webp';
import { FLOOR_A, FLOOR_DARK, playerCard } from '../art';
import { shockwave } from '../fx';
import { VolleyScene, type VolleySlot } from '../volleyScene';
import { COLORS, HEIGHT, WIDTH, burstConfetti, hex, text } from '../theme';

type Slot = VolleySlot<FixBoardState>;

const BOARD_W = 420;
const BOARD_H = 440;
/** Half the room a face needs, in face units: ears, whiskers and well pulled cheeks. */
const ROOM = 1.42;
/** How sharp the pictures are, in pixels across. */
const BIG_PX = 900;
const BOARD_PX = 640;
const SMALL_PX = 260;
/** The face to copy, while they work. */
const POSTER = { x: WIDTH / 2, y: 500, size: 720 };
/** At the reveal, everyone's face starts plain, then twangs to how they left it. */
const HOLD = 0.35;
const TWANG = 1.1;
/** The photo of Ball, for perfect matches. */
const BALL = 'ff-ball';
const BALL_H = 840;

/** The TV during Fix Yo' Ball: one big face to copy while they work, then everyone's attempt beside it. */
export class FaceFixScene extends VolleyScene<FixBoardState> {
  static readonly KEY = 'face-fix';
  protected readonly title = "FIX YO' BALL";
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H;
  protected shotWord = 'Face';
  private labels = new Map<string, Phaser.GameObjects.Text>();
  /** What's drawn on each picture at the moment, so it's only redrawn when it changes. */
  private drawn = new Map<string, string>();
  private poster!: Phaser.GameObjects.Container;
  private chips!: Phaser.GameObjects.Container;
  private chipsKey = '';
  /** When this face came up, so it can be pulled into shape. */
  private aimKey = '';
  private aimAt = 0;

  /** The face that's had its perfect matches celebrated. */
  private cheered = '';

  constructor() {
    super(FaceFixScene.KEY);
  }

  preload() {
    if (!this.textures.exists(BALL)) this.load.image(BALL, ballPicture);
  }

  create() {
    this.drawn.clear();
    this.labels.clear();
    this.chipsKey = this.aimKey = this.cheered = '';
    super.create();
    const back = this.add.graphics();
    // A spotlight.
    for (let i = 0; i < 9; i++) back.fillStyle(hex('#8f7bff'), 0.035).fillCircle(0, 0, 470 - i * 38);
    const picture = this.add.image(0, 0, this.sheet('ff-target', BIG_PX)).setDisplaySize(POSTER.size, POSTER.size);
    const words = text(this, 0, POSTER.size / 2 + 14, 'Make Ball look like this!', 46, COLORS.accent, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 8 });
    this.poster = this.add.container(POSTER.x, POSTER.y, [back, picture, words]).setVisible(false);
    this.chips = this.add.container(0, 0);
    this.overlay.setDepth(60);
  }

  protected statusText(board: VolleyBoardView<FixBoardState>) {
    return String(board.boardScore);
  }

  protected resultTitle(board: VolleyBoardView<FixBoardState>) {
    return `${board.boardScore} POINTS`;
  }

  /** A blank picture to draw a face on, made once. */
  private sheet(key: string, px: number) {
    if (!this.textures.exists(key)) this.textures.createCanvas(key, px, px);
    return key;
  }

  /** Draws a face on a picture, if that's not what's there already. `state` says which face it is. */
  private paint(key: string, state: string, face: () => Face) {
    if (this.drawn.get(key) === state) return;
    this.drawn.set(key, state);
    const tex = this.textures.get(key) as Phaser.Textures.CanvasTexture;
    tex.clear();
    drawFace(tex.context, face(), tex.width / 2, tex.height * 0.53, tex.width / (ROOM * 2));
    tex.refresh();
  }

  private faceNumber() {
    return (this.view as unknown as { round: { face: number } }).round.face;
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    g.fillGradientStyle(FLOOR_A, FLOOR_A, FLOOR_DARK, FLOOR_DARK, 1).fillRect(0, 0, BOARD_W, BOARD_H);
    const mine = this.sheet(`ff-mine-${slot.playerId}`, BOARD_PX);
    // Left blank until the reveal.
    this.drawn.delete(mine);
    (this.textures.get(mine) as Phaser.Textures.CanvasTexture).clear().refresh();
    slot.container.add(this.add.image(BOARD_W / 2, BOARD_H / 2 + 6, mine).setDisplaySize(390, 390));
    // The one they were copying, small, in the corner.
    const frame = this.add.graphics();
    frame.fillStyle(FLOOR_DARK, 0.85).fillRoundedRect(8, BOARD_H - 124, 116, 116, 14).lineStyle(3, hex(COLORS.accent), 0.9).strokeRoundedRect(8, BOARD_H - 124, 116, 116, 14);
    slot.container.add([frame, this.add.image(66, BOARD_H - 66, this.sheet('ff-small', SMALL_PX)).setDisplaySize(108, 108)]);
    const label = text(this, BOARD_W - 18, BOARD_H - 38, '', 50, COLORS.text, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 9 }).setOrigin(1, 0.5);
    slot.container.add(label);
    this.labels.set(slot.playerId, label);
  }

  update(time: number) {
    super.update(time);
    const v = this.view;
    if (!v) return;
    const aiming = v.phase === 'aim';
    this.boardLayer.setVisible(!aiming);
    this.poster.setVisible(aiming);
    this.chips.setVisible(aiming);
    const face = `${v.seed}|${this.faceNumber()}`;
    const target = () => targetFor(v.seed, this.faceNumber());
    if (aiming) {
      if (face !== this.aimKey) {
        this.aimKey = face;
        this.aimAt = performance.now() - (v.phaseMs - v.msLeft);
      }
      // Plain to begin with, then pulled into shape.
      const t = Phaser.Math.Clamp((performance.now() - this.aimAt - PLAIN_MS) / MORPH_MS, 0, 1);
      const amount = Phaser.Math.Easing.Sine.InOut(t);
      this.paint('ff-target', `${face}|${amount.toFixed(3)}`, () => target().map(([x, y]) => [x * amount, y * amount]));
      this.poster.setScale(1 + Math.sin(time / 900) * 0.006);
      this.drawChips();
    } else {
      this.paint('ff-small', face, target);
      // Once everyone's face has twanged into place, anyone who got it perfect gets Ball himself.
      if (v.phase === 'fly' && this.cheered !== face && (performance.now() - this.flyStartedAt) / 1000 > HOLD + TWANG) {
        this.cheered = face;
        const perfect = v.boards.filter((b) => b.state.match === 100);
        if (perfect.length) this.celebrate(perfect.map((b) => b.name));
      }
    }
  }

  /** Ball bounces up in the middle, and little Balls rain down like confetti. */
  private celebrate(names: string[]) {
    if (!this.textures.exists(BALL)) return;
    const height = 900;
    const who = names.length > 3 ? `${names.length} perfect matches!` : `${names.join(names.length > 2 ? ', ' : ' and ')} got 100%!`;
    const dim = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0a0720, 0.55).setOrigin(0).setAlpha(0);
    const ball = this.add.image(WIDTH / 2, HEIGHT + 40, BALL).setOrigin(0.5, 1).setScale(height / BALL_H);
    const line = text(this, WIDTH / 2, HEIGHT - 80, who, 64, COLORS.text, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 14 }).setAlpha(0);
    const rain = this.add.particles(0, 0, BALL, {
      x: { min: 0, max: WIDTH },
      y: -80,
      speedY: { min: 260, max: 520 },
      speedX: { min: -70, max: 70 },
      gravityY: 160,
      rotate: { onEmit: () => Phaser.Math.Between(0, 360), onUpdate: (p, _k, t) => p.angle + (p.velocityX > 0 ? 1 : -1) * (2 + t) },
      scale: { min: 0.07, max: 0.15 },
      lifespan: 3600,
      frequency: 45,
      quantity: 1,
    });
    this.overlay.add([dim, rain, ball, line]);
    ball.y = HEIGHT + height;
    this.tweens.add({ targets: dim, alpha: 1, duration: 200 });
    this.tweens.add({ targets: ball, y: HEIGHT + 20, duration: 650, ease: 'Back.easeOut' });
    this.tweens.add({ targets: ball, angle: { from: -5, to: 5 }, duration: 260, delay: 650, yoyo: true, repeat: 5, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: line, alpha: 1, duration: 250, delay: 700 });
    this.time.delayedCall(350, () => {
      shockwave(this, WIDTH / 2, HEIGHT / 2, hex(COLORS.accent), 620);
      for (const x of [0.25, 0.5, 0.75]) burstConfetti(this, WIDTH * x, 420, 60);
    });
    // Then out of the way, so everyone can see the faces. (The next phase clears the overlay anyway.)
    this.time.delayedCall(3300, () => {
      rain.stop();
      this.tweens.add({ targets: ball, y: HEIGHT + height, duration: 380, ease: 'Back.easeIn' });
      this.tweens.add({ targets: [dim, line], alpha: 0, duration: 380 });
    });
  }

  /** Who's still working, along the bottom. */
  private drawChips() {
    const boards = this.view!.boards;
    const key = JSON.stringify(boards.map((b) => [b.playerId, b.name, b.locked, b.state.done, b.boardScore]));
    if (key === this.chipsKey) return;
    this.chipsKey = key;
    this.chips.removeAll(true);
    const w = Math.min(230, (WIDTH - 120) / Math.max(1, boards.length));
    boards.forEach((b, i) => {
      const x = WIDTH / 2 + (i - (boards.length - 1) / 2) * w;
      const y = HEIGHT - 60;
      this.chips.add(playerCard(this, x, y, w - 14, 84, b.locked ? 0x2f6e45 : 0x2c2366, hex(b.color)));
      this.chips.add(text(this, x, y - 16, b.name, 26, b.color, { fontStyle: '700' }));
      this.chips.add(text(this, x, y + 20, b.locked ? 'Locked in!' : b.state.done ? 'Pulling…' : 'Looking…', 24, COLORS.text, { fontStyle: '700' }));
    });
  }

  protected drawBoard(slot: Slot, _g: Phaser.GameObjects.Graphics, seconds: number) {
    const v = this.view!;
    const { face, match } = slot.board.state;
    const label = this.labels.get(slot.playerId);
    if (!face || v.phase === 'aim') {
      label?.setText('');
      return;
    }
    const t = v.phase === 'fly' ? Math.max(0, Math.min(1, (seconds - HOLD) / TWANG)) : 1;
    const amount = t >= 1 ? 1 : Phaser.Math.Easing.Elastic.Out(t, 0.1, 0.42);
    this.paint(`ff-mine-${slot.playerId}`, `${v.seed}|${this.faceNumber()}|${amount.toFixed(3)}`, () => (t === 0 ? plainFace() : face.map(([x, y]) => [x * amount, y * amount])));
    label?.setText(t < 1 ? '' : `${match}%`).setColor(match === null || match < PASS ? COLORS.muted : match >= 80 ? COLORS.accent : COLORS.text);
  }
}
