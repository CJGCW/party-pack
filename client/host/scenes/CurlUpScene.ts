import Phaser from 'phaser';
import { HOG_X, LINE_UP, RINGS, SHEET_H, SHEET_W, STONE_R, TEE, THROW_X, VIEW_X, scoreStones, stonesEach, type CurlHostView, type Stone } from '../../../shared/games/curlUp';
import { GOLD, INK, glow, playerCard, softShadow } from '../art';
import { burst, impact, popText, shockwave } from '../fx';
import { GameHud } from '../hud';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { COLORS, addBackdrop, burstConfetti, hex, text } from '../theme';

type G = Phaser.GameObjects.Graphics;
/** The end with the rings, close up. */
const MAIN = { x: 44, y: 304, w: 1400, h: 742 };
const SCALE = MAIN.h / SHEET_H;
/** The whole sheet, small, along the top. */
const MINI = { x: 44, y: 130, scale: 0.262 };
/** Everyone, down the right. */
const SIDE = { x: 1690, w: 396, top: 124, bottom: 1056 };
const FUR = 0xa274f7;
const FUR_LINE = 0x34176f;
const RING_COLORS = [0xff5d73, 0xffffff, 0x4fbdf3, 0xe6f3fb];

/** The TV during Curl Up: the rings close up, the whole sheet small above, and what everyone's stones are worth as they lie. */
export class CurlUpScene extends Phaser.Scene {
  static readonly KEY = 'curl-up';
  private view: CurlHostView | null = null;
  private prev: { at: number; ice: Stone[] } = { at: 0, ice: [] };
  private curr: { at: number; ice: Stone[] } = { at: 0, ice: [] };
  private hud!: GameHud;
  private stones!: G;
  private small!: G;
  private say!: Phaser.GameObjects.Text;
  private cards!: Phaser.GameObjects.Container;
  private marks!: Phaser.GameObjects.Container;
  private overlay!: Phaser.GameObjects.Container;
  private phaseEndsAt = 0;
  private phaseKey = '';
  private cardsKey = '';

  constructor() {
    super(CurlUpScene.KEY);
  }

  create() {
    this.view = null;
    this.phaseKey = this.cardsKey = '';
    this.prev = this.curr = { at: 0, ice: [] };
    addBackdrop(this);
    const frame = this.add.graphics();
    for (const [x, y, w, h, r] of [[MAIN.x, MAIN.y, MAIN.w, MAIN.h, 14], [MINI.x, MINI.y, SHEET_W * MINI.scale, SHEET_H * MINI.scale, 6]]) {
      frame.fillStyle(INK, 1).fillRoundedRect(x - r - 4, y - r - 4, w + r * 2 + 8, h + r * 2 + 8, r + 6);
      frame.fillStyle(0x3b3185, 1).fillRoundedRect(x - r, y - r, w + r * 2, h + r * 2, r + 2);
    }
    const mask = this.make.graphics({}, false).fillStyle(0xffffff).fillRect(MAIN.x, MAIN.y, MAIN.w, MAIN.h).createGeometryMask();
    const main = { x: MAIN.x - VIEW_X * SCALE, y: MAIN.y };
    this.drawSheet(this.add.graphics(main).setScale(SCALE).setMask(mask));
    this.stones = this.add.graphics(main).setScale(SCALE).setMask(mask);
    this.drawSheet(this.add.graphics(MINI).setScale(MINI.scale));
    // Which bit of it's shown close up.
    this.add.graphics(MINI).setScale(MINI.scale).lineStyle(9, 0x4a2a9b, 0.9).strokeRect(VIEW_X, 5, SHEET_W - VIEW_X - 5, SHEET_H - 10);
    this.small = this.add.graphics(MINI).setScale(MINI.scale);
    this.say = text(this, (MINI.x + SHEET_W * MINI.scale + MAIN.x + MAIN.w) / 2 + 10, MINI.y + 74, '', 62, COLORS.text, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 8 });
    this.cards = this.add.container(0, 0);
    this.marks = this.add.container(0, 0);
    this.hud = new GameHud(this, 'CURL UP');
    this.overlay = this.add.container(0, 0).setDepth(50);
    listen(this, 'gameView', (v: CurlHostView) => this.applyView(v));
    if (net.gameView) {
      try {
        this.applyView(net.gameView as CurlHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  private drawSheet(g: G) {
    g.fillStyle(0xdff1fb, 1).fillRect(0, 0, SHEET_W, SHEET_H);
    g.fillStyle(0xffffff, 0.5);
    for (let i = 0; i < 70; i++) g.fillRect((i * 389) % (SHEET_W - 90), (i * 127) % SHEET_H, 40 + (i % 5) * 12, 2);
    g.fillStyle(0x5ec8f2, 0.8).fillRect(0, SHEET_H / 2 - 1.5, SHEET_W, 3);
    for (let i = RINGS.length - 1; i >= 0; i--) {
      g.fillStyle(0x9cc7e6, 1).fillCircle(TEE.x, TEE.y, RINGS[i].r + 2);
      g.fillStyle(RING_COLORS[i], 1).fillCircle(TEE.x, TEE.y, RINGS[i].r - 1);
    }
    g.fillStyle(0x9cc7e6, 0.8).fillRect(TEE.x - 1.5, 0, 3, SHEET_H);
    g.fillStyle(0xff5d73, 1).fillRect(HOG_X - 5, 0, 10, SHEET_H).fillRect(THROW_X + 60, 0, 5, SHEET_H);
  }

  /** Where a spot on the ice is on screen, close up. */
  private at(x: number, y: number) {
    return { x: MAIN.x + (x - VIEW_X) * SCALE, y: MAIN.y + y * SCALE };
  }

  private applyView(v: CurlHostView) {
    const now = performance.now();
    this.view = v;
    this.phaseEndsAt = now + v.msLeft;
    this.prev = v.phase === 'slide' && v.moving !== null && this.curr.at ? this.curr : { at: now, ice: v.ice };
    this.curr = { at: now, ice: v.ice };
    this.hud.setHeader(`Round ${v.puzzleNumber} of ${v.totalPuzzles} · Stone ${v.stone} of ${v.stones}`);
    const who = v.players[v.turn];
    const last = v.stone === v.stones && v.stones > 1;
    this.say.setText(v.phase === 'aim' ? `${who?.name} to throw${last ? ': the last stone!' : ''}` : v.phase === 'slide' && v.moving !== null ? `${who?.name}’s stone` : '');
    this.say.setColor(who?.color ?? COLORS.text);
    for (const k of v.knocks) {
      if (k.x < VIEW_X) continue;
      const p = this.at(k.x, k.y);
      burst(this, p.x, p.y, 0xffffff, 6 + Math.round(k.hard * 26));
      if (k.hard > 0.35) {
        shockwave(this, p.x, p.y, 0x5ec8f2, 60 + k.hard * 90);
        impact(this, 0.002 + k.hard * 0.004);
      }
    }
    const key = `${v.puzzleNumber}|${v.phase}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.overlay.removeAll(true);
      this.marks.removeAll(true);
      if (v.phase === 'score') this.score(v);
      if (v.phase === 'gameEnd') showRoundScores(this, this.overlay, v.players.map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
    }
    this.drawCards(v);
  }

  /** The end's over: each stone's points, one after another, worst first. */
  private score(v: CurlHostView) {
    const worth = scoreStones(v.ice)
      .filter((s) => s.points > 0)
      .sort((a, b) => a.points - b.points);
    worth.forEach((s, i) => {
      const stone = v.ice.find((o) => o.id === s.id)!;
      const p = this.at(stone.x, stone.y);
      this.time.delayedCall(300 + i * 260, () => {
        if (this.view?.phase !== 'score') return;
        const label = text(this, p.x, p.y, `+${s.points}`, s.nearest ? 56 : 38, s.nearest ? COLORS.accent : '#ffffff', { fontStyle: '700', stroke: '#140f2e', strokeThickness: 9 }).setScale(0.3);
        this.marks.add(label);
        this.tweens.add({ targets: label, scale: 1, duration: 260, ease: 'Back.easeOut' });
        burst(this, p.x, p.y, hex(v.players[s.who]?.color ?? '#ffffff'), s.nearest ? 40 : 14);
        if (s.nearest) burstConfetti(this, p.x, p.y, 50);
      });
    });
    if (!worth.length) popText(this, MAIN.x + MAIN.w / 2, MAIN.y + MAIN.h / 2, 'Nobody made it!', COLORS.text, 80);
  }

  /** Everyone down the side, in the order they throw: stones left, and what theirs are worth. */
  private drawCards(v: CurlHostView) {
    const key = JSON.stringify([v.phase, v.turn, v.players]);
    if (key === this.cardsKey) return;
    this.cardsKey = key;
    this.cards.removeAll(true);
    const n = v.players.length;
    const each = Math.min(190, (SIDE.bottom - SIDE.top) / Math.max(1, n));
    const small = each < 150;
    const over = v.phase === 'score' || v.phase === 'gameEnd';
    v.players.forEach((p, i) => {
      const y = SIDE.top + (i + 0.5) * each;
      const on = !over && i === v.turn;
      const x = SIDE.x - (on ? 12 : 0);
      this.cards.add(playerCard(this, x, y, SIDE.w, each - 14, on ? 0x4a3f95 : 0x2c2366, hex(p.color)));
      const left = x - SIDE.w / 2 + 26;
      const right = x + SIDE.w / 2 - 26;
      this.cards.add(text(this, left, y - (small ? 12 : 20), p.name, small ? 34 : 44, p.color, { fontStyle: '700' }).setOrigin(0, 0.5));
      this.cards.add(text(this, right, y + 6, over ? `+${p.points.toLocaleString()}` : String(p.worth), over ? (small ? 42 : 52) : small ? 48 : 64, over && p.place === 1 && p.points > 0 ? COLORS.accent : COLORS.text, { fontStyle: '700' }).setOrigin(1, 0.5));
      const under = y + (small ? 26 : 34);
      if (over) this.cards.add(text(this, left, under, `${p.worth} on the ice`, small ? 20 : 24, COLORS.muted).setOrigin(0, 0.5));
      else {
        const dots = this.add.graphics();
        for (let k = 0; k < stonesEach(n); k++) dots.fillStyle(k < p.left ? hex(p.color) : 0x140f2e, 1).fillCircle(left + 11 + k * 32, under, 11);
        this.cards.add(dots);
      }
    });
  }

  /** A Wumble curled up asleep, with its player's colour round it. */
  private stone(g: G, x: number, y: number, color: number, turn: number) {
    softShadow(g, x + 3, y + 6, STONE_R * 2.3, STONE_R * 2.2, 0.2);
    g.fillStyle(INK, 1).fillCircle(x, y, STONE_R + 1.5).fillStyle(color, 1).fillCircle(x, y, STONE_R - 1);
    const pts = Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * Math.PI * 2;
      const r = STONE_R * (0.79 + 0.06 * Math.cos(a * 10));
      return new Phaser.Math.Vector2(x + Math.cos(a + turn) * r, y + Math.sin(a + turn) * r);
    });
    g.fillStyle(FUR_LINE, 1).fillPoints(pts, true, true);
    g.fillStyle(FUR, 1).fillCircle(x, y, STONE_R * 0.7);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (px: number, py: number) => ({ x: x + (px * c - py * s) * STONE_R, y: y + (px * s + py * c) * STONE_R });
    const tum = at(0.1, 0.16);
    g.fillStyle(0xdfcbff, 1).fillCircle(tum.x, tum.y, STONE_R * 0.42);
    g.lineStyle(2.6, 0x20142f, 1);
    for (const side of [-1, 1]) {
      const e = at(side * 0.27, -0.12);
      g.beginPath().arc(e.x, e.y, STONE_R * 0.15, 0.15 * Math.PI + turn, 0.85 * Math.PI + turn).strokePath();
    }
  }

  update(time: number) {
    const v = this.view;
    if (!v) return;
    const now = performance.now();
    this.hud.clock(v.phase === 'aim' ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : null, 3);
    const g = this.stones.clear();
    const m = this.small.clear();
    /** On the small sheet: just its colour, big enough to see. */
    const dot = (x: number, y: number, color: number) => m.fillStyle(INK, 1).fillCircle(x, y, 42).fillStyle(color, 1).fillCircle(x, y, 32);
    const t = Math.min(1, (now - this.curr.at) / Math.max(1, this.curr.at - this.prev.at));
    const who = v.players[v.turn];
    if (v.phase === 'aim' && who) {
      const y = TEE.y + v.lineUp * LINE_UP;
      const march = (time / 18) % 44;
      for (let x = HOG_X + 30; x < HOG_X + 250; x += 44) g.fillStyle(hex(who.color), 0.6).fillRect(x + march - 22, y - 3, 22, 6);
      for (let x = THROW_X + 90; x < TEE.x; x += 88) m.fillStyle(hex(who.color), 0.8).fillRect(x + march * 2 - 44, y - 7, 44, 14);
      dot(THROW_X, y, hex(who.color));
    }
    const nearest = v.phase === 'slide' && v.moving !== null ? null : scoreStones(v.ice).find((s) => s.nearest)?.id;
    const before = new Map(this.prev.ice.map((s) => [s.id, s]));
    for (const s of this.curr.ice) {
      const was = before.get(s.id) ?? s;
      const [x, y] = [was.x + (s.x - was.x) * t, was.y + (s.y - was.y) * t];
      if (s.id === nearest) glow(g, x, y, STONE_R * (2.6 + 0.3 * Math.sin(time / 200)), GOLD, 1.6);
      const color = hex(v.players[s.who]?.color ?? '#ffffff');
      this.stone(g, x, y, color, (x + y * 1.7) / 160);
      dot(x, y, color);
    }
  }
}
