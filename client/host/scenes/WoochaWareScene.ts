import Phaser from 'phaser';
import { GRIP_WARNING, LIVES, PLAY_GRACE_MS, POSES, findMicrogame, type MicrogameId, type WoochaHostPlayer, type WoochaHostView } from '../../../shared/games/woochaware';
import { H, LH, LW, MicroMirror, W } from '../../play/woochaware/engine';
import { MICROGAME_IMPLS } from '../../play/woochaware/index';
import { drawPose } from '../../poseArt';
import { shockwave } from '../fx';
import { HUD_H, addHudBar } from '../hud';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { COLORS, HEIGHT, WIDTH, addBackdrop, burstConfetti, hex, panel, text } from '../theme';

const FUSE = { x: 60, y: HUD_H + 14, w: WIDTH - 120, h: 18 };
/** Where the players' windows go, and the room under each for a name and lives. */
const AREA = { x: 40, y: HUD_H + 52, w: WIDTH - 80, h: HEIGHT - HUD_H - 72 };
const NAME_H = 52;
const GAP = 22;
const PAPER = 0xefe7d3;

/** One player's window: their microgame, drawn live from what their phone sends. */
interface Pane {
  playerId: string;
  container: Phaser.GameObjects.Container;
  texture: Phaser.Textures.CanvasTexture;
  frame: Phaser.GameObjects.Graphics;
  hearts: Phaser.GameObjects.Text;
  verdict: Phaser.GameObjects.Text;
  mirror: MicroMirror | null;
  scale: number;
  w: number;
  h: number;
  shown: string;
}

/**
 * The TV during WoochaWare. Everyone watches this, not their phones: how to hold the phone, the
 * command, and then a window for each player with their microgame in it.
 */
export class WoochaWareScene extends Phaser.Scene {
  static readonly KEY = 'woochaware';

  private view: WoochaHostView | null = null;
  private phaseKey = '';
  private playEndsAt = 0;
  private headerText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private fuse!: Phaser.GameObjects.Graphics;
  private spark!: Phaser.GameObjects.Text;
  private overlay!: Phaser.GameObjects.Container;
  private panes: Pane[] = [];
  private panesKey = '';
  private textures_ = 0;
  /** The pose picture on the card that's up, redrawn as its arrow moves. */
  private poseTexture: Phaser.Textures.CanvasTexture | null = null;

  constructor() {
    super(WoochaWareScene.KEY);
  }

  create() {
    this.view = null;
    this.phaseKey = this.panesKey = '';
    this.panes = [];
    this.poseTexture = null;
    addBackdrop(this);
    addHudBar(this);
    text(this, 60, 62, 'WOOCHAWARE', 54, COLORS.accent, { fontStyle: '700' }).setOrigin(0, 0.5);
    this.headerText = text(this, WIDTH / 2, 62, '', 40);
    this.levelText = text(this, WIDTH - 60, 62, '', 44, COLORS.text, { fontStyle: '700' }).setOrigin(1, 0.5);
    this.fuse = this.add.graphics();
    this.spark = text(this, 0, 0, '🔥', 48).setVisible(false).setDepth(10);
    this.overlay = this.add.container(0, 0).setDepth(50);

    listen(this, 'gameView', (v: WoochaHostView) => this.applyView(v));
    this.events.once('shutdown', () => {
      window.speechSynthesis?.cancel();
      this.clearPanes();
    });
    if (net.gameView) {
      try {
        this.applyView(net.gameView as WoochaHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  update(time: number) {
    const { view } = this;
    if (!view) return;
    this.fuse.clear();
    const playing = view.phase === 'play';
    const left = playing ? Phaser.Math.Clamp((this.playEndsAt - performance.now()) / view.durationMs, 0, 1) : 0;
    this.spark.setVisible(left > 0);
    if (left > 0) {
      this.fuse.fillStyle(COLORS.empty, 1).fillRoundedRect(FUSE.x, FUSE.y, FUSE.w, FUSE.h, FUSE.h / 2);
      this.fuse.fillStyle(hex(left < 0.3 ? COLORS.danger : COLORS.accent), 1).fillRoundedRect(FUSE.x, FUSE.y, Math.max(FUSE.h, FUSE.w * left), FUSE.h, FUSE.h / 2);
      this.spark.setPosition(FUSE.x + FUSE.w * left, FUSE.y + 4);
    }
    if (this.poseTexture && view.phase === 'pose') {
      const g = this.poseTexture.getContext();
      const k = this.poseTexture.width / 400;
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, 400, 400);
      drawPose(g, findMicrogame(view.microgameId)!.pose!, time / 1000);
      this.poseTexture.refresh();
    }
    if (view.phase === 'play' || view.phase === 'result') for (const pane of this.panes) this.paint(pane);
  }

  private paint(pane: Pane) {
    if (!pane.mirror) return;
    const g = pane.texture.getContext();
    g.setTransform(pane.scale, 0, 0, pane.scale, 0, 0);
    pane.mirror.draw(g);
    pane.texture.refresh();
  }

  private applyView(view: WoochaHostView) {
    this.view = view;
    const info = findMicrogame(view.microgameId);
    const impl = MICROGAME_IMPLS[view.microgameId as MicrogameId];
    for (const p of view.players) if (p.pic) this.panes.find((o) => o.playerId === p.id)?.mirror?.add(p.pic);

    const key = `${view.stage}|${view.round}|${view.phase}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.headerText.setText(view.practice ? `PRACTICE  ·  ${info?.name ?? ''}` : `Stage ${view.stage} of ${view.totalStages}${view.phase === 'stageEnd' || view.phase === 'gameEnd' ? '' : `  ·  ${view.inStage + 1} of ${view.perStage}`}`);
      this.levelText.setText(`SPEED ${view.level}`);
      this.overlay.removeAll(true);
      this.dropPose();
      const inPlay = view.phase === 'intro' || view.phase === 'play' || view.phase === 'result';
      if (inPlay && impl) this.layOut(view, !!impl.landscape);
      for (const pane of this.panes) pane.container.setVisible(inPlay);
      if (view.phase === 'pose') this.showPose(view);
      else if (view.phase === 'intro') this.showCommand(view, info?.command ?? '', info?.name ?? '');
      else if (view.phase === 'play') this.playEndsAt = performance.now() + view.msLeft - PLAY_GRACE_MS;
      else if (view.phase === 'result') this.showVerdict(view);
      else if (view.phase === 'stageEnd') this.showStageEnd(view);
      else if (view.phase === 'gameEnd') showRoundScores(this, this.overlay, view.players.map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
    }
    for (const p of view.players) this.dress(p, view);
  }

  // ---- Windows

  private clearPanes() {
    for (const pane of this.panes) {
      pane.container.destroy();
      this.textures.remove(pane.texture);
    }
    this.panes = [];
  }

  /** A window for everyone still in, as big as they'll go, with a fresh microgame in each. */
  private layOut(view: WoochaHostView, landscape: boolean) {
    const key = `${view.stage}|${view.round}|${view.microgameId}|${view.level}|${view.seed}`;
    if (key === this.panesKey) return;
    this.panesKey = key;
    this.clearPanes();
    const players = view.players.filter((p) => !p.out);
    const [gw, gh] = landscape ? [LW, LH] : [W, H];
    let best = { cols: 1, scale: 0 };
    for (let cols = 1; cols <= players.length; cols++) {
      const rows = Math.ceil(players.length / cols);
      const scale = Math.min((AREA.w - GAP * (cols - 1)) / cols / gw, ((AREA.h - GAP * (rows - 1)) / rows - NAME_H) / gh);
      if (scale > best.scale) best = { cols, scale };
    }
    const { cols, scale } = best;
    const [w, h] = [Math.floor(gw * scale), Math.floor(gh * scale)];
    const rows = Math.ceil(players.length / cols);
    const top = AREA.y + (AREA.h - rows * (h + NAME_H) - (rows - 1) * GAP) / 2;
    players.forEach((p, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, players.length - row * cols);
      const x = WIDTH / 2 + ((i % cols) - (inRow - 1) / 2) * (w + GAP);
      const y = top + row * (h + NAME_H + GAP) + h / 2;
      const texture = this.textures.createCanvas(`woocha-${this.textures_++}`, w, h)!;
      const container = this.add.container(x, y);
      const frame = this.add.graphics();
      const image = this.add.image(0, 0, texture.key);
      const name = text(this, -w / 2 + 6, h / 2 + NAME_H / 2 + 4, p.name, 32, p.color, { fontStyle: '700' }).setOrigin(0, 0.5);
      const hearts = text(this, w / 2 - 6, h / 2 + NAME_H / 2 + 4, '', 26).setOrigin(1, 0.5);
      if (name.width > w - hearts.width - 130) name.setScale(Math.max(0.5, (w - 130) / name.width));
      const verdict = text(this, 0, 0, '', Math.min(260, w * 0.7), COLORS.text, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 20 });
      container.add([frame, image, name, hearts, verdict]);
      const mirror = new MicroMirror(MICROGAME_IMPLS[view.microgameId as MicrogameId], view.level, view.durationMs, view.seed);
      const pane: Pane = { playerId: p.id, container, texture, frame, hearts, verdict, mirror, scale: w / gw, w, h, shown: '' };
      if (p.pic) mirror.add(p.pic);
      this.panes.push(pane);
      this.paint(pane);
    });
  }

  /** The frame, lives, and tick or cross round a window. */
  private dress(p: WoochaHostPlayer, view: WoochaHostView) {
    const pane = this.panes.find((o) => o.playerId === p.id);
    if (!pane) return;
    const key = `${p.result}|${p.lives}`;
    if (key === pane.shown) return;
    pane.shown = key;
    const { w, h } = pane;
    const color = p.result === null ? hex(p.color) : p.result ? 0x4caf6a : hex(COLORS.danger);
    pane.frame.clear().fillStyle(0x0a0720, 1).fillRoundedRect(-w / 2 - 10, -h / 2 - 10, w + 20, h + 20, 14);
    pane.frame.fillStyle(color, 1).fillRoundedRect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14, 12);
    pane.hearts.setText(view.practice ? '' : '❤️'.repeat(p.lives) + '🖤'.repeat(LIVES - p.lives));
    if (p.result !== null && !pane.verdict.text) {
      pane.verdict.setText(p.result ? '✓' : '✗').setColor(p.result ? '#6ee7b7' : COLORS.danger).setY(h * 0.16).setScale(0.3).setAlpha(1);
      this.tweens.add({ targets: pane.verdict, scale: 0.75, duration: 260, ease: 'Back.easeOut' });
      this.tweens.add({ targets: pane.verdict, alpha: 0.85, y: h * 0.3, scale: 0.5, duration: 300, delay: 420 });
      if (!p.result) this.tweens.add({ targets: pane.container, x: pane.container.x + 8, duration: 45, yoyo: true, repeat: 3 });
    }
  }

  // ---- What fills the screen between microgames

  private dropPose() {
    if (this.poseTexture) this.textures.remove(this.poseTexture);
    this.poseTexture = null;
  }

  /** How to hold the phone: a safety card, read out properly the first time. */
  private showPose(view: WoochaHostView) {
    const id = findMicrogame(view.microgameId)?.pose;
    if (!id) return;
    const pose = POSES[id];
    const o = this.overlay;
    const size = 660;
    const card = this.add.graphics();
    card.fillStyle(0x0a0720, 0.5).fillRoundedRect(150, 186, WIDTH - 300, 830, 34);
    card.fillStyle(PAPER, 1).fillRoundedRect(140, 172, WIDTH - 280, 830, 34);
    card.fillStyle(0xe8412f, 1).fillRoundedRect(140, 172, WIDTH - 280, 26, { tl: 34, tr: 34, bl: 0, br: 0 });
    card.lineStyle(5, 0x2a2a3a, 1).strokeRoundedRect(180, 236, size + 20, size + 60, 20);
    this.poseTexture = this.textures.createCanvas(`woocha-${this.textures_++}`, size, size)!;
    const picture = this.add.image(180 + (size + 20) / 2, 236 + (size + 60) / 2, this.poseTexture.key);
    const x = 920;
    const plain = { stroke: '#efe7d3', strokeThickness: 0, shadow: undefined };
    const dark = (y: number, value: string, px: number, color = '#2a2a3a', weight = '700') =>
      text(this, x, y, value, px, color, { ...plain, fontStyle: weight, align: 'left', wordWrap: { width: WIDTH - 160 - x } }).setOrigin(0, 0);
    o.add([card, picture]);
    if (view.poseNew) {
      const name = dark(250, pose.name, 110, '#e8412f');
      const lesson = dark(name.y + name.height + 26, pose.lesson, 60, '#2a2a3a', '500');
      o.add([name, lesson]);
      if (view.first) o.add(dark(Math.max(820, lesson.y + lesson.height + 30), GRIP_WARNING, 40, '#e8412f', '600'));
      this.say(`${pose.name}. ${pose.lesson}${view.first ? ` ${GRIP_WARNING}` : ''}`);
    } else {
      const name = dark(400, pose.name, 130, '#e8412f');
      o.add([name, dark(name.y + name.height + 20, pose.how, 60, '#2a2a3a', '600')]);
    }
    o.setAlpha(0);
    this.tweens.add({ targets: o, alpha: 1, duration: 160 });
  }

  /** A calm voice, if this browser has one and lets us. The words are on the screen either way. */
  private say(words: string) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const speech = new SpeechSynthesisUtterance(words);
    const voices = synth.getVoices().filter((v) => v.lang.startsWith('en'));
    speech.voice = voices.find((v) => v.lang === 'en-GB') ?? voices[0] ?? null;
    speech.rate = 1;
    speech.pitch = 0.8;
    synth.speak(speech);
  }

  private showCommand(view: WoochaHostView, command: string, name: string) {
    window.speechSynthesis?.cancel();
    const o = this.overlay.setAlpha(1);
    o.add(this.add.rectangle(0, HUD_H, WIDTH, HEIGHT - HUD_H, 0x0a0720, 0.62).setOrigin(0));
    const big = text(this, WIDTH / 2, 520, command, 230, COLORS.accent, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 22 }).setAlpha(0);
    if (big.width > WIDTH - 160) big.setFontSize((230 * (WIDTH - 160)) / big.width);
    o.add([big, text(this, WIDTH / 2, 720, name, 56, COLORS.text, { fontStyle: '600' })]);
    big.setScale(0.4);
    this.tweens.add({ targets: big, alpha: 1, scale: 1, duration: 300, ease: 'Back.easeOut', delay: view.speedUp ? 750 : 0 });
    if (!view.speedUp) return;
    const speed = text(this, WIDTH / 2, 520, 'SPEED UP!', 200, COLORS.danger, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 20 }).setScale(0.5);
    o.add(speed);
    this.tweens.add({ targets: speed, scale: 1.1, duration: 250, ease: 'Back.easeOut' });
    this.tweens.add({ targets: speed, alpha: 0, delay: 620, duration: 140 });
  }

  private showVerdict(view: WoochaHostView) {
    this.overlay.setAlpha(1);
    const played = view.players.filter((p) => p.result !== null);
    const made = played.filter((p) => p.result).length;
    if (played.length > 1 && made === played.length) burstConfetti(this, WIDTH / 2, 500, 60);
    for (const p of played) {
      const pane = this.panes.find((o) => o.playerId === p.id);
      if (!pane) continue;
      if (p.result) shockwave(this, pane.container.x, pane.container.y, 0x6ee7b7, pane.w * 0.6);
      if (p.out) {
        const gone = text(this, pane.container.x, pane.container.y - pane.h * 0.2, 'OUT!', Math.min(150, pane.w * 0.42), COLORS.danger, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 16 }).setAngle(-12).setScale(2).setAlpha(0);
        this.overlay.add(gone);
        this.tweens.add({ targets: gone, scale: 1, alpha: 1, duration: 260, delay: 350, ease: 'Cubic.easeIn' });
      }
    }
  }

  /** After each stage: who lasted, and what it was worth. */
  private showStageEnd(view: WoochaHostView) {
    const o = this.overlay.setAlpha(1);
    o.add(this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0a0720, 0.88).setOrigin(0));
    o.add(text(this, WIDTH / 2, 160, `STAGE ${view.stage} COMPLETE`, 80, COLORS.accent, { fontStyle: '700' }));
    const sorted = [...view.players].sort((a, b) => b.stagePoints - a.stagePoints || b.lives - a.lives);
    const rowH = 82;
    const top = 290;
    o.add(panel(this, WIDTH / 2 - 620, top - 54, 1240, sorted.length * rowH + 30));
    sorted.forEach((p, i) => {
      const y = top + i * rowH;
      o.add(text(this, WIDTH / 2 - 560, y, p.name, 46, p.color, { fontStyle: '700' }).setOrigin(0, 0.5));
      o.add(text(this, WIDTH / 2 + 60, y, p.out ? 'OUT' : '❤️'.repeat(p.lives), 38, COLORS.danger, { fontStyle: '700' }));
      o.add(text(this, WIDTH / 2 + 560, y, `+${p.stagePoints.toLocaleString()}`, 46, p.out ? COLORS.muted : COLORS.text, { fontStyle: '700' }).setOrigin(1, 0.5));
    });
    if (sorted.some((p) => !p.out)) burstConfetti(this, WIDTH / 2, 420, 70);
  }
}
