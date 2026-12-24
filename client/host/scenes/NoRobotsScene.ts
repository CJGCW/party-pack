import Phaser from 'phaser';
import { MODIFIERS } from '../../../shared/tickets/modifiers';
import { ROBOTS_AND_OUT, SQUARES, modifierNames, nextDoor, points, says, spinsOf, type RobotsHostView, type RobotsPlayer } from '../../../shared/games/noRobots';
import robberArt from '../../img/robber.svg?raw';
import { listen, net } from '../net';
import { face, fit } from '../nextUp';
import { showRoundScores } from '../roundScores';
import { sound } from '../sound/effects';
import { COLORS, burstConfetti, hex, text } from '../theme';

const INK = '#140f2e';
const GOLD = '#ffd166';
const ROBBER = 'robber';
/** The board, square by square, with a gap between. */
const LEFT = 26;
const GAP = 12;
const TILE_W = (1868 - 5 * GAP) / 6;
const TILE_H = (878 - 4 * GAP) / 5;
/** The panel in the middle. */
const MID = { x: LEFT + TILE_W + GAP, y: LEFT + TILE_H + GAP, w: 4 * TILE_W + 3 * GAP, h: 3 * TILE_H + 2 * GAP };
const HERO = { x: MID.x + 170, y: MID.y + 146, size: 230 };
/** Everyone, along the bottom. */
const STRIP = { y: 924, h: 132 };
/** Between jumps of the light. */
const JUMP_MS = 125;

const BLUE = 0x5ec8f2;
const MINT = 0x6ee7b7;
const PINK = 0xff9ecb;
const LILAC = 0xc4a8ff;
const GOLDEN = 0xffd166;
/** What colour each square is, one way up and the other. */
const TINTS: [number, number][] = [
  [BLUE, BLUE], [0xff9b54, MINT], [PINK, 0], [0, GOLDEN], [MINT, MINT], [GOLDEN, BLUE], [0xffffff, PINK], [0, LILAC], [BLUE, MINT],
  [LILAC, GOLDEN], [PINK, BLUE], [LILAC, 0], [0xfff3c4, PINK], [0, GOLDEN], [0xffffff, MINT], [GOLDEN, BLUE], [BLUE, 0xffffff], [LILAC, LILAC],
];

interface Tile {
  box: Phaser.GameObjects.Container;
  x: number;
  y: number;
  shown: string;
}

/** The TV during No Robots!: the flashing board, with whoever's turn it is and their pile in the middle. */
export class NoRobotsScene extends Phaser.Scene {
  static readonly KEY = 'no-robots';

  private view: RobotsHostView | null = null;
  private phaseEndsAt = 0;
  private tiles: Tile[] = [];
  private glow!: Phaser.GameObjects.Graphics;
  private lit = 0;
  /** When the light next jumps, and (while it slows down) the jumps it has left. */
  private jumpAt = 0;
  private jumps: { at: number; to: number }[] = [];
  private middle!: Phaser.GameObjects.Graphics;
  private hero: Phaser.GameObjects.Image | null = null;
  private heroId = '';
  private sayText!: Phaser.GameObjects.Text;
  private pileText!: Phaser.GameObjects.Text;
  private underText!: Phaser.GameObjects.Text;
  private spinsText!: Phaser.GameObjects.Text;
  private roundText!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Graphics;
  private robber!: Phaser.GameObjects.Image;
  private loot!: Phaser.GameObjects.Text;
  private strip!: Phaser.GameObjects.Container;
  private overlay!: Phaser.GameObjects.Container;
  private pile = { shown: 0 };

  constructor() {
    super(NoRobotsScene.KEY);
  }

  create() {
    this.view = null;
    this.tiles = [];
    this.jumps = [];
    this.hero = null;
    this.heroId = '';
    this.pile = { shown: 0 };
    this.cameras.main.setBackgroundColor(INK);
    this.cameras.main.fadeIn(260, 15, 11, 36);

    for (const s of SQUARES) {
      const x = LEFT + (s.col - 1) * (TILE_W + GAP) + TILE_W / 2;
      const y = LEFT + (s.row - 1) * (TILE_H + GAP) + TILE_H / 2;
      this.tiles.push({ box: this.add.container(x, y), x, y, shown: '' });
    }
    this.glow = this.add.graphics().setDepth(3);
    this.glow.lineStyle(24, GOLDEN, 0.18).strokeRoundedRect(-TILE_W / 2 - 14, -TILE_H / 2 - 14, TILE_W + 28, TILE_H + 28, 34);
    this.glow.lineStyle(12, GOLDEN, 1).strokeRoundedRect(-TILE_W / 2 - 4, -TILE_H / 2 - 4, TILE_W + 8, TILE_H + 8, 26);
    this.glow.lineStyle(8, 0xffffff, 1).strokeRoundedRect(-TILE_W / 2 + 4, -TILE_H / 2 + 4, TILE_W - 8, TILE_H - 8, 18);

    this.middle = this.add.graphics();
    text(this, MID.x + 44, MID.y + 52, 'No Robots!', 46, GOLD, { fontStyle: '700' }).setOrigin(0, 0.5);
    this.roundText = text(this, MID.x + MID.w / 2, MID.y + 52, '', 32, '#d5cff5');
    text(this, MID.x + MID.w - 152, MID.y + 52, 'Spins left', 32).setOrigin(1, 0.5);
    this.add.graphics().fillStyle(hex(INK), 1).fillRoundedRect(MID.x + MID.w - 132, MID.y + 22, 88, 60, 16);
    this.spinsText = text(this, MID.x + MID.w - 88, MID.y + 52, '', 44, '#ffffff', { fontStyle: '700' });
    const x = HERO.x + HERO.size + 44;
    this.sayText = text(this, x, MID.y + 170, '', 42).setOrigin(0, 0.5);
    this.pileText = text(this, x, MID.y + 264, '0', 132, GOLD, { fontStyle: '700' }).setOrigin(0, 0.5);
    this.underText = text(this, x, MID.y + 364, '', 32, '#ffffff', { fontStyle: '500' }).setOrigin(0, 0.5);
    this.bar = this.add.graphics();

    this.robber = this.add.image(0, HERO.y + HERO.size / 2, '__WHITE').setVisible(false).setDepth(6);
    this.loot = text(this, 0, 0, '', 64, GOLD, { fontStyle: '700', stroke: INK, strokeThickness: 10 }).setDepth(7).setVisible(false);
    this.strip = this.add.container(0, 0);
    this.overlay = this.add.container(0, 0).setDepth(20);

    const show = () => {
      listen(this, 'gameView', (v: RobotsHostView) => this.applyView(v));
      if (!net.gameView) return;
      try {
        this.applyView(net.gameView as RobotsHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    };
    // (Nearly every screen has the robot on it, so it waits for that.)
    if (this.textures.exists(ROBBER)) return show();
    this.textures.once(Phaser.Textures.Events.ADD_KEY + ROBBER, () => queueMicrotask(() => this.scene.isActive() && show()));
    this.textures.addBase64(ROBBER, `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(robberArt)))}`);
  }

  // ---- The board ----

  private drawTiles(v: RobotsHostView, still: boolean) {
    this.tiles.forEach((tile, i) => {
      const f = SQUARES[i].faces[v.faces[i]];
      const modifier = f.is === 'modifier' ? v.white?.id : undefined;
      const key = `${v.faces[i]} ${modifier ?? ''}`;
      if (tile.shown === key) return;
      const first = tile.shown === '';
      tile.shown = key;
      const draw = () => {
        tile.box.removeAll(true);
        const g = this.add.graphics();
        const robot = f.is === 'robot';
        g.fillStyle(robot ? 0x8f1d3c : TINTS[i][v.faces[i]], 1).fillRoundedRect(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 22);
        tile.box.add(g);
        if (robot) return void tile.box.add(this.add.image(0, 0, ROBBER).setDisplaySize(148, 148));
        const [big, small, size] = this.label(v, i);
        const t = text(this, 0, small ? -14 : 0, big, size, INK, { fontStyle: '700', align: 'center', lineSpacing: -size * 0.16, wordWrap: { width: TILE_W - 40, useAdvancedWrap: true } });
        tile.box.add(fit(t, TILE_W - 30, 24, small ? 100 : 140));
        if (small) tile.box.add(fit(text(this, 0, t.height / 2 + 4, small, 27, INK), TILE_W - 24, 18));
      };
      this.tweens.killTweensOf(tile.box);
      if (first || still) {
        draw();
        tile.box.setScale(tile.box.scaleY, tile.box.scaleY);
        return;
      }
      this.tweens.add({
        targets: tile.box,
        scaleX: 0,
        duration: 80,
        onComplete: () => {
          draw();
          this.tweens.add({ targets: tile.box, scaleX: tile.box.scaleY, duration: 100 });
        },
      });
    });
  }

  private label(v: RobotsHostView, i: number): [string, string, number] {
    const f = SQUARES[i].faces[v.faces[i]];
    switch (f.is) {
      case 'points':
        return [points(f.points), f.jackpot ? 'Jackpot' : f.spin ? '+ a spin' : '', f.jackpot ? 78 : 66];
      case 'double':
        return ['×2', 'Double your pile', 66];
      case 'mystery':
        return ['?', 'Mystery', 80];
      case 'sides':
        return ['← or →', 'Pick a side', 58];
      case 'modifier': {
        const m = v.white && MODIFIERS[v.white.id];
        return [m?.name ?? '', v.white?.id === 'shield' ? 'Blocks a punishment' : '', v.white?.id === 'shield' ? 50 : 42];
      }
      default:
        return ['', '', 60];
    }
  }

  private light(i: number) {
    this.lit = i;
    this.glow.setPosition(this.tiles[i].x, this.tiles[i].y);
    this.tiles.forEach(({ box }, k) => {
      const on = k === i;
      box.setDepth(on ? 2 : 1);
      const scale = on ? 1.05 : 1;
      if (this.tweens.isTweening(box)) box.scaleY = scale;
      else box.setScale(scale);
      this.shade(box, on);
    });
    this.glow.setScale(1.05);
  }

  /** All but the lit one are a bit darker. */
  private shade(box: Phaser.GameObjects.Container, on: boolean) {
    box.setAlpha(on ? 1 : 0.68);
  }

  /** Anywhere but where it is. */
  private elsewhere(not: number, nor = -1) {
    for (;;) {
      const i = Math.floor(Math.random() * SQUARES.length);
      if (i !== not && i !== nor) return i;
    }
  }

  update() {
    const v = this.view;
    if (!v) return;
    const now = performance.now();
    if (v.phase === 'run' && now >= this.jumpAt) {
      this.jumpAt = Math.max(this.jumpAt + JUMP_MS, now + JUMP_MS / 2);
      this.light(this.elsewhere(this.lit));
      sound('tick', { v: 0.45, k: 1.1 });
    }
    while (this.jumps.length && now >= this.jumps[0].at) {
      const { to } = this.jumps.shift()!;
      this.light(to);
      sound('tick', { v: this.jumps.length ? 0.6 : 1, k: 1 - (0.4 - this.jumps.length * 0.08) });
    }
    // How long there is to choose.
    this.bar.clear();
    const most = { run: 8000, show: v.canSpin ? 10_000 : 0, sides: 10_000 }[v.phase as string] ?? 0;
    const left = Math.min(1, (this.phaseEndsAt - now) / most);
    if (most && left > 0) {
      const w = MID.w - 88;
      this.bar.fillStyle(hex(INK), 0.55).fillRoundedRect(MID.x + 44, MID.y + MID.h - 50, w, 18, 9);
      this.bar.fillStyle(left < 0.3 ? 0xff5d73 : GOLDEN, 1).fillRoundedRect(MID.x + 44, MID.y + MID.h - 50, Math.max(18, w * left), 18, 9);
    }
  }

  // ---- Everything else ----

  private applyView(v: RobotsHostView) {
    const was = this.view;
    this.view = v;
    const now = performance.now();
    this.phaseEndsAt = now + v.msLeft;
    const fresh = was?.phase !== v.phase || was.landings !== v.landings || was.turn !== v.turn || was.puzzleNumber !== v.puzzleNumber;
    this.drawTiles(v, !was);

    if (v.phase === 'slow' && fresh) {
      // A few more jumps, each a bit longer, onto the square it's stopping on.
      const waits = [100, 140, 190, 260, 340];
      const room = Math.max(0, Math.min(1, (v.msLeft - 350) / waits.reduce((a, b) => a + b, 0)));
      let at = now;
      let from = this.lit;
      this.jumps = waits.map((ms, i) => {
        at += ms * room;
        const to = i === waits.length - 1 ? v.target! : this.elsewhere(from, i === waits.length - 2 ? v.target! : -1);
        from = to;
        return { at, to };
      });
    } else if (v.phase !== 'slow') {
      this.jumps = [];
      if (v.target !== null) {
        this.light(v.target);
        if (v.phase === 'sides') for (const way of [-1, 1] as const) this.shade(this.tiles[nextDoor(v.target, way)].box, true);
      } else if (!was) this.light(0);
    }
    if (!fresh) return;

    this.robber.setVisible(false);
    this.loot.setVisible(false);
    const bad = v.phase === 'robot';
    this.middle.clear().fillStyle(bad ? 0x8f1d3c : 0x3b2f8f, 1).fillRoundedRect(MID.x, MID.y, MID.w, MID.h, 30);
    this.roundText.setText(v.totalPuzzles > 1 ? `Round ${v.puzzleNumber} of ${v.totalPuzzles}` : '');
    this.spinsText.setText(String(v.spins));

    const { say, under } = says(v);
    const width = MID.x + MID.w - 44 - this.sayText.x;
    fit(this.sayText.setFontSize(v.phase === 'show' || bad ? 54 : 42).setText(say), width, 26);
    fit(this.underText.setFontSize(32).setText(under), width, 22);

    // Their pile counts up, or goes.
    const over = v.phase === 'result' || v.phase === 'gameEnd';
    const total = v.phase === 'kept' ? (v.players.find((p) => p.id === v.turn)?.bank ?? 0) : over ? Math.max(0, ...v.players.map((p) => p.bank)) : v.pile;
    this.tweens.killTweensOf(this.pile);
    const put = () => this.pileText.setText(points(Math.round(this.pile.shown)));
    this.pileText.setScale(1);
    if ((v.phase === 'show' || v.phase === 'result') && was) {
      this.tweens.add({ targets: this.pile, shown: total, duration: 450, onUpdate: put, onComplete: put });
      this.pileText.setScale(1.12);
      this.tweens.add({ targets: this.pileText, scale: 1, duration: 380, ease: 'Back.easeOut' });
    } else {
      this.pile.shown = total;
      put();
    }

    this.setHero(v, over);
    if (bad && v.landed?.is === 'robot') this.rob(v.landed.lost, v.landed.lostModifiers.length > 0);
    if (v.phase === 'show' && v.landed?.is === 'points' && v.landed.jackpot) burstConfetti(this, MID.x + MID.w / 2, MID.y + 200, 90);
    if (v.phase === 'result' && total > 0) burstConfetti(this, MID.x + MID.w / 2, MID.y + 160, 60);
    this.drawPlayers(v);

    this.overlay.removeAll(true);
    if (v.phase === 'gameEnd') showRoundScores(this, this.overlay, v.players.map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
  }

  private setHero(v: RobotsHostView, over: boolean) {
    const best = [...v.players].sort((a, b) => b.bank - a.bank)[0];
    const id = over ? (best?.bank ? best.id : '') : (v.turn ?? '');
    if (id === this.heroId && this.hero) return;
    this.hero?.destroy();
    this.heroId = id;
    this.hero = id ? face(this, v, id, HERO.x, HERO.y, HERO.size) : this.add.image(HERO.x, HERO.y, ROBBER).setOrigin(0).setDisplaySize(HERO.size, HERO.size);
  }

  /** The robot rolls across and takes the pile with it. */
  private rob(lost: number, more: boolean) {
    const y = HERO.y + HERO.size / 2;
    const size = 250;
    const from = MID.x + size / 2;
    const to = MID.x + MID.w - size / 2;
    const pick = this.pileText.x + 40;
    this.robber.setTexture(ROBBER).setDisplaySize(size, size).setPosition(from, y).setVisible(true).setAlpha(0);
    this.tweens.add({ targets: this.robber, alpha: 1, duration: 150 });
    this.tweens.add({ targets: this.robber, angle: { from: -7, to: 7 }, duration: 130, yoyo: true, repeat: 9, onComplete: () => this.robber.setAngle(0) });
    if (lost || more) {
      this.pileText.setText(lost ? points(lost) : '0');
      this.loot.setText(lost ? points(lost) : 'Yoink!');
    }
    let taken = !(lost || more);
    this.tweens.add({
      targets: this.robber,
      x: to,
      duration: 1500,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        if (!taken && this.robber.x > pick) {
          taken = true;
          this.pileText.setText('0');
          this.loot.setVisible(true);
        }
        this.loot.setPosition(Math.min(this.robber.x, MID.x + MID.w - this.loot.width / 2 - 20), y - size / 2 - 4);
      },
    });
  }

  private drawPlayers(v: RobotsHostView) {
    this.strip.removeAll(true);
    const all = v.players.filter((p) => p.playing);
    const gap = all.length > 2 ? 12 : 20;
    const w = (1868 - gap * (all.length - 1)) / Math.max(1, all.length);
    all.forEach((p, i) => this.drawPlayer(v, p, LEFT + i * (w + gap), w, all.length));
  }

  private note(v: RobotsHostView, p: RobotsPlayer) {
    if (!p.connected) return 'Gone';
    if (p.out) return 'Out';
    if (p.id === v.turn && !['kept', 'result', 'gameEnd'].includes(v.phase)) return 'Spinning';
    if (p.modifiers.length) return modifierNames(p.modifiers);
    if (p.played && !p.spins) return 'Done';
    return `${spinsOf(p.spins)} to come`;
  }

  private drawPlayer(v: RobotsHostView, p: RobotsPlayer, x: number, w: number, n: number) {
    const on = p.id === v.turn && v.phase !== 'result' && v.phase !== 'gameEnd';
    const most = v.phase === 'result' && p.bank > 0 && p.bank === Math.max(...v.players.map((o) => o.bank));
    const { y, h } = STRIP;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.strip.add(o), o);
    const g = add(this.add.graphics());
    g.fillStyle(COLORS.panel, 1).fillRoundedRect(x, y, w, h, 24);
    if (on || most) g.lineStyle(6, GOLDEN, 1).strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 21);
    const robots = (cx: number, cy: number, size: number, step: number) => {
      for (let i = 0; i < ROBOTS_AND_OUT; i++) {
        const r = add(this.add.image(cx + i * step, cy, ROBBER).setDisplaySize(size, size));
        if (i >= p.robots) r.setTintFill(0x000000).setAlpha(0.45);
      }
    };
    const tone = p.out || !p.connected ? '#ff9db0' : '#d5cff5';
    if (n <= 2) {
      add(face(this, v, p.id, x + 18, y + 14, 104));
      robots(x + w - 470, y + h / 2, 66, 74);
      const room = w - 470 - 60 - 140;
      add(fit(text(this, x + 140, y + 46, p.name, 38, '#ffffff', { fontStyle: '700' }).setOrigin(0, 0.5), room, 22));
      add(fit(text(this, x + 140, y + 88, this.note(v, p), 26, tone, { fontStyle: '500' }).setOrigin(0, 0.5), room, 18));
      add(text(this, x + w - 28, y + h / 2, points(p.bank), 58, GOLD, { fontStyle: '700' }).setOrigin(1, 0.5));
      return;
    }
    const size = n <= 4 ? 100 : 62;
    const left = x + (n <= 4 ? 128 : 78);
    const right = x + w - 14;
    add(face(this, v, p.id, x + 12, n <= 4 ? y + 16 : y + 10, size));
    const small = n <= 4 ? 36 : 28;
    add(fit(text(this, left, y + 32, p.name, n <= 4 ? 32 : 25, '#ffffff', { fontStyle: '700' }).setOrigin(0, 0.5), right - left - (n <= 4 ? small * 3 + 14 : 0), 16));
    if (n <= 4) robots(right - small * 2.5 - 2, y + 32, small, small);
    else robots(x + 22, y + h - 24, 24, 21);
    add(fit(text(this, left, y + (n <= 4 ? 70 : 66), points(p.bank), n <= 4 ? 40 : 34, GOLD, { fontStyle: '700' }).setOrigin(0, 0.5), right - left, 20));
    add(fit(text(this, n <= 4 ? left : x + 84, y + (n <= 4 ? 106 : 106), this.note(v, p), n <= 4 ? 22 : 19, tone, { fontStyle: '500' }).setOrigin(0, 0.5), right - (n <= 4 ? left : x + 84), 14));
  }
}
