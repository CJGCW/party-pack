import Phaser from 'phaser';
import { SUIT_SYMBOLS, isJoker, isRed, parseCard } from '../../../shared/cards';
import { DRUM, GAMBLES, RACERS, likely, times, type Board, type DareNote, type GambleView } from '../../../shared/tickets/gambles';
import { CASES, CURTAINS, DERBY_LENGTHS, DERBY_PAYS, SCRATCH_ROBOTS, TWENTY_ONE_PAYS, WHEEL_PAYS } from '../../../shared/tickets/odds';
import queenArt from '../../img/queen.svg?raw';
import robberArt from '../../img/robber.svg?raw';
import { listen, net } from '../net';
import { face, fit } from '../nextUp';
import { sound } from '../sound/effects';
import { HEIGHT, WIDTH, burstConfetti, hex, text } from '../theme';

const INK = '#140f2e';
const GOLD = '#ffd166';
const SOFT = '#d5cff5';
const WHITE = '#ffffff';
const QUEEN = 'queen';
const ROBBER = 'robber';
/** The middle of the space for the game itself. */
const MID = { x: WIDTH / 2, y: 500 };
/** The Queen's bar along the bottom. */
const BAR = { x: 56, y: 864, w: WIDTH - 112, h: 176 };
const BOLD = { fontStyle: '700' };
type Of<K extends Board['kind']> = Extract<Board, { kind: K }>;

/** The racers: four Wumbles of their own, not anyone who's playing. */
const FIELD = { players: [...Array(4).fill({ id: '', color: WHITE }), ...RACERS.map((id, i) => ({ id, color: ['#ff5d73', '#5ec8f2', '#ffd166', '#6ee7b7'][i] }))] };

function art(scene: Phaser.Scene, then: () => void) {
  const need = ([[QUEEN, queenArt], [ROBBER, robberArt]] as const).filter(([key]) => !scene.textures.exists(key));
  let left = need.length;
  if (!left) return then();
  for (const [key, svg] of need) {
    scene.textures.once(Phaser.Textures.Events.ADD_KEY + key, () => --left === 0 && queueMicrotask(() => scene.scene.isActive() && then()));
    scene.textures.addBase64(key, `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`);
  }
}

/** The TV while the Queen has stopped someone: her offer, then whichever gamble it is. */
export class GambleScene extends Phaser.Scene {
  static readonly KEY = 'gamble';

  private view: GambleView | null = null;
  private layer!: Phaser.GameObjects.Container;
  private clock: Phaser.GameObjects.Graphics | null = null;
  private phaseEndsAt = 0;
  private asked = 1;
  private count = { shown: 0 };
  private countText: Phaser.GameObjects.Text | null = null;
  /** The wheel: where it is, in spaces, and what draws it. */
  private wheel = { at: 0, last: 0, free: false };
  private drum: { g: Phaser.GameObjects.Graphics; labels: Phaser.GameObjects.Text[]; x: number; y: number } | null = null;

  constructor() {
    super(GambleScene.KEY);
  }

  create() {
    this.view = null;
    this.drum = this.clock = this.countText = null;
    this.wheel = { at: 0, last: 0, free: false };
    this.cameras.main.fadeIn(260, 15, 11, 36);
    this.layer = this.add.container(0, 0);
    art(this, () => {
      listen(this, 'gameView', (v: GambleView) => this.applyView(v));
      if (net.gameView) this.applyView(net.gameView as GambleView);
    });
  }

  // ---- Bits and pieces ----

  private put<T extends Phaser.GameObjects.GameObject>(o: T) {
    this.layer.add(o);
    return o;
  }
  private say(x: number, y: number, words: string, size: number, color = WHITE, width = Infinity, style: Phaser.Types.GameObjects.Text.TextStyle = BOLD) {
    return this.put(fit(text(this, x, y, words, size, color, style), width, 18));
  }
  private box(x: number, y: number, w: number, h: number, color: number, r = 28, line?: [number, number]) {
    const g = this.put(this.add.graphics());
    g.fillStyle(color, 1).fillRoundedRect(x, y, w, h, r);
    if (line) g.lineStyle(line[0], line[1], 1).strokeRoundedRect(x + line[0] / 2, y + line[0] / 2, w - line[0], h - line[0], Math.max(4, r - line[0] / 2));
    return g;
  }
  private picture(key: string, x: number, y: number, w: number, h: number) {
    return this.put(this.add.image(x, y, key).setDisplaySize(w, h));
  }
  /** A ticket, with a bite out of each end, and a number on it. */
  private ticket(cx: number, cy: number, w: number, h: number, n: number | string, size: number, behind: number) {
    const g = this.put(this.add.graphics());
    g.fillStyle(hex(GOLD), 1).fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 6);
    g.fillStyle(behind, 1).fillCircle(cx - w / 2, cy, 13).fillCircle(cx + w / 2, cy, 13);
    return this.say(cx, cy, String(n), size, INK, w - 44);
  }
  /** Pops something in. */
  private pop(o: { setScale(n: number): unknown; scaleX: number }, delay = 0) {
    const to = o.scaleX;
    o.setScale(to * 0.6);
    this.tweens.add({ targets: o, scaleX: to, scaleY: to, duration: 320, delay, ease: 'Back.easeOut' });
  }
  private card(x: number, y: number, w: number, id: string | null, alpha = 1) {
    const h = w * 1.42;
    const box = this.put(this.add.container(x, y));
    const g = this.add.graphics();
    box.add(g);
    if (id === null) {
      g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 18);
      g.fillStyle(0x8f1d3c, 1).fillRoundedRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 10);
      g.lineStyle(6, hex(GOLD), 1).strokeEllipse(0, 0, w * 0.54, h * 0.64);
      return box;
    }
    const c = parseCard(id);
    if (!c || isJoker(c)) return box;
    g.fillStyle(0xffffff, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 18);
    const color = isRed(c) ? '#c4183c' : INK;
    box.add(text(this, 0, -h * 0.15, c.rank, w * 0.5, color, BOLD));
    box.add(text(this, 0, h * 0.21, SUIT_SYMBOLS[c.suit], w * 0.42, color));
    return box.setAlpha(alpha);
  }
  /** A choice, as it is on their phone: what it is, what it's worth, and how likely. */
  private choice(cx: number, top: number, color: number, a: string, b: string, c: string, picked = false) {
    const w = 470;
    this.box(cx - w / 2, top, w, 168, color, 28, picked ? [9, 0xffffff] : undefined);
    this.say(cx, top + 38, a, 40, INK, w - 40);
    this.say(cx, top + 90, b, 68, INK, w - 40);
    this.say(cx, top + 142, c, 30, INK, w - 40, {});
  }

  // ---- What's on ----

  private applyView(v: GambleView) {
    if (!v.game) return;
    const was = this.view?.game === v.game ? this.view : null;
    this.view = v;
    this.phaseEndsAt = performance.now() + v.msLeft;
    this.asked = v.asking ? v.msLeft : 0;
    this.layer.removeAll(true);
    this.drum = this.clock = this.countText = null;
    if (!v.bet) this.offer(v, was);
    else this.play(v, was);
  }

  private offer(v: GambleView, was: GambleView | null) {
    const { players } = v;
    const name = players.find((p) => p.id === v.who)?.name ?? '';
    this.cameras.main.setBackgroundColor('#5a1440');
    const queen = this.picture(QUEEN, 1410, 548, 940, 1016);
    if (!was) {
      queen.setPosition(2100, 548);
      this.tweens.add({ targets: queen, x: 1410, duration: 650, ease: 'Back.easeOut' });
    }
    const width = 850;
    const left = (y: number, words: string, size: number, color: string, height: number, style: Phaser.Types.GameObjects.Text.TextStyle = {}) => {
      const t = this.put(text(this, 90, y, words, size, color, { wordWrap: { width }, lineSpacing: -size * 0.14, ...style }).setOrigin(0, 0));
      return fit(t, width, 24, height);
    };
    const dare = v.dares && v.phase === 'offer';
    let y = dare ? 90 : 170;
    this.put(face(this, { players }, v.who, 90, y, 170));
    this.put(fit(text(this, 284, y + 85, v.phase === 'offer' ? `Not so fast, ${name}!` : name, 48).setOrigin(0, 0.5), 650));
    y += 190;
    y += left(y, v.queen, 124, GOLD, 330, BOLD).height + 16;
    if (v.phase === 'over') {
      left(y, v.info, 44, WHITE, 120, { fontStyle: '500' });
      return;
    }
    const about = dare ? `Tonight it’s The Queen’s Dare: ${v.dareGame}, all alone. Reach one of these.` : `Tonight it’s ${GAMBLES[v.game].name}. ${GAMBLES[v.game].how}`;
    y += left(y, about, 44, WHITE, 220, { fontStyle: '500' }).height + 22;
    if (dare) {
      v.dares!.forEach((d, i) => {
        const x = 90 + i * 290;
        this.box(x, y, 270, 210, [0x6ee7b7, 0xffd166, 0xff9b54][i], 28);
        this.say(x + 135, y + 72, String(d.target), 88, INK, 240);
        this.say(x + 135, y + 130, v.dareUnit!, 30, INK, 240);
        this.say(x + 135, y + 174, `pays ${times(d.pays)}`, 36, INK, 240);
      });
      y += 236;
    }
    left(y, `${name} has ${v.tickets} tickets`, 34, '#ffd9ec', 60, { fontStyle: '500' });
    this.clock = this.put(this.add.graphics());
  }

  private play(v: GambleView, was: GambleView | null) {
    const name = v.players.find((p) => p.id === v.who)?.name ?? '';
    const back = v.game === 'cards-21' ? '#14523c' : v.game === 'dare' ? '#5a1440' : '#251a5c';
    this.cameras.main.setBackgroundColor(back);
    this.put(text(this, 56, 90, GAMBLES[v.game].name, 80, GOLD, BOLD).setOrigin(0, 0.5));
    this.ticket(1789, 90, 150, 68, v.bet!, 42, hex(back));
    const bet = this.put(fit(text(this, 1692, 90, `${name} bet`, 40).setOrigin(1, 0.5), 620));
    this.put(face(this, v, v.who, 1692 - bet.width - 108, 44, 92));

    const b = v.board!;
    const a = was?.board?.kind === b.kind ? was.board : null;
    const over = v.phase === 'over';
    switch (b.kind) {
      case 'money-cards':
        this.moneyCards(b, a as typeof b | null, over);
        break;
      case 'robot-scratch':
        this.scratch(b, a as typeof b | null, over);
        break;
      case 'derby':
        this.derby(b, a as typeof b | null, name);
        break;
      case 'big-wheel':
        this.bigWheel(b, v, name);
        break;
      case 'curtains':
        this.curtains(b, a as typeof b | null, v, name);
        break;
      case 'cases':
        this.cases(b, a as typeof b | null, name, over);
        break;
      case 'cards-21':
        this.cards21(b, a as typeof b | null, name, over);
        break;
      case 'dare':
        this.dare(b, v);
    }
    this.bar(v, was, name);
    if (over && was?.phase !== 'over' && v.paid! > v.bet!) burstConfetti(this, MID.x, 420, v.paid! >= v.bet! * 3 ? 140 : 70);
  }

  /** The Queen, what she's saying, what's going on, and what they'd have. */
  private bar(v: GambleView, was: GambleView | null, name: string) {
    const over = v.phase === 'over';
    this.box(BAR.x, BAR.y, BAR.w, BAR.h, over && v.paid === 0 ? 0x8f1d3c : hex(INK), 30);
    const queen = this.picture(QUEEN, 179, 914, 222, 240);
    const back = over && v.paid === 0 ? 0x8f1d3c : hex(INK);
    const { label, tickets } = over ? { label: v.paid === v.bet ? `${name} gets back` : `${name} gets`, tickets: v.paid! } : (v.worth ?? { label: `${name} has`, tickets: v.tickets });
    this.countText = this.ticket(1710, 952, 236, 108, tickets, 68, back);
    const l = this.put(text(this, 1568, 952, label, 34, SOFT, { fontStyle: '500', align: 'right', wordWrap: { width: 260 }, lineSpacing: -6 }).setOrigin(1, 0.5));
    fit(l, 260, 22, 130);
    const room = 1568 - Math.max(180, l.width) - 40 - 296;
    if (v.queen !== was?.queen) this.pop(queen);
    const words = this.put(text(this, 296, 0, v.info, 42, WHITE, { wordWrap: { width: room }, lineSpacing: -6 }).setOrigin(0, 0.5));
    fit(words, room, 24, 100);
    this.put(fit(text(this, 296, 898, `“${v.queen}”`, 32, '#ffb3dc', { fontStyle: '500' }).setOrigin(0, 0.5), room));
    words.setY(972);
    if (over) this.pop(this.countText);
    if (was?.bet && this.count.shown !== tickets) {
      this.tweens.killTweensOf(this.count);
      const show = () => {
        if (!this.countText?.active) return;
        this.countText.setText(String(Math.round(this.count.shown)));
      };
      show();
      this.tweens.add({ targets: this.count, shown: tickets, duration: over ? 900 : 500, ease: 'Cubic.easeOut', onUpdate: show, onComplete: show });
    } else this.count.shown = tickets;
    this.clock = this.put(this.add.graphics());
  }

  private moneyCards(b: Of<'money-cards'>, a: Of<'money-cards'> | null, over: boolean) {
    const w = 176;
    const gap = 22;
    const total = 7 * w + 216 + 7 * gap;
    let x = MID.x - total / 2;
    const y = over ? MID.y : 390;
    b.row.forEach((id, i) => {
      const on = i === b.at;
      const cw = on ? 196 : w;
      const cell = on ? 216 : w;
      if (on) this.box(x, y - 149, 216, 298, hex(GOLD), 28);
      const card = this.card(x + cell / 2, y, cw, id, i < b.at ? 0.55 : 1);
      if (on && a && (a.at !== b.at || a.row[i] !== id)) this.pop(card);
      x += cell + gap;
    });
    if (over) return;
    const side = (s: { pays: number; chance: number } | null) => [s ? `+${Math.round(s.pays * 100)}%` : '–', s ? likely(s.chance) : 'there’s no such card'] as const;
    this.choice(MID.x - 253, 616, 0x5ec8f2, 'Lower', ...side(b.lower), a !== null && a.at !== b.at && !b.last?.higher);
    this.choice(MID.x + 253, 616, 0xff9b54, 'Higher', ...side(b.higher), a !== null && a.at !== b.at && !!b.last?.higher);
  }

  private scratch(b: Of<'robot-scratch'>, a: Of<'robot-scratch'> | null, over: boolean) {
    const [w, h, gap] = [228, 188, 18];
    b.spots.forEach((spot, i) => {
      const x = 210 + (i % 3) * (w + gap);
      const y = 200 + Math.floor(i / 3) * (h + gap);
      const mine = b.scratched.includes(i);
      const box = this.put(this.add.container(x + w / 2, y + h / 2));
      const g = this.add.graphics();
      g.fillStyle(spot === null ? 0xb9bdd1 : spot === 'robot' ? 0x8f1d3c : 0xfff6da, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 24);
      box.add(g);
      if (spot === null) box.add(this.add.rectangle(0, 0, w * 0.62, 14, 0xa2a7c0).setAngle(-24));
      else if (spot === 'robot') box.add(this.add.image(0, 0, ROBBER).setDisplaySize(150, 150));
      else box.add(text(this, 0, 0, times(spot), 76, INK, BOLD));
      // (What they never scratched is only there to see what might have been.)
      if (over && !mine) box.setAlpha(0.5);
      if (spot !== null && a && a.spots[i] === null) this.pop(box, mine ? 0 : i * 60);
    });
    const x = 1050;
    const good = b.scratched.map((i) => b.spots[i]).filter((s): s is number => typeof s === 'number');
    for (let i = 0; i < SCRATCH_ROBOTS; i++) this.picture(ROBBER, x + 85 + i * 140, 330, 170, 170);
    const lines = (y: number, words: string, size: number, color: string, height: number, wide = 660) =>
      fit(this.put(text(this, wide === 660 ? x : x + 340, y, words, size, color, { ...BOLD, wordWrap: { width: wide }, lineSpacing: -6 }).setOrigin(0, 0.5)), wide, 24, height);
    lines(330, over ? 'That’s where they were' : b.times ? `${SCRATCH_ROBOTS} of the ${b.left} left are robots` : 'Got you!', 44, WHITE, 180, 440);
    if (good.length) lines(500, good.length > 1 ? `${good.map((n) => String(n)).join(' × ')} = ${times(good.reduce((p, n) => p * n, 1))}` : times(good[0]), 54, GOLD, 140);
    if (!over && b.times && b.next) lines(640, `The next good spot averages ${times(b.next)}. Hit a robot and it’s all gone.`, 38, WHITE, 130);
  }

  private derby(b: Of<'derby'>, a: Of<'derby'> | null, name: string) {
    const step = 1240 / DERBY_LENGTHS;
    RACERS.forEach((racer, i) => {
      const y = 222 + i * 142;
      this.box(56, y, 1808, 128, i % 2 ? 0x2f7d57 : 0x38906a, 22, b.picked === i ? [7, hex(GOLD)] : undefined);
      this.put(text(this, 80, y + 44, racer, 36, WHITE, BOLD).setOrigin(0, 0.5));
      this.put(text(this, 80, y + 88, `pays ${times(DERBY_PAYS[i])}`, 30, '#e2ffe9').setOrigin(0, 0.5));
      if (b.picked === i) this.put(fit(text(this, 1836, y + 64, `${name}’s`, 32, GOLD, BOLD).setOrigin(1, 0.5), 190));
    });
    const line = this.put(this.add.graphics());
    for (let i = 0; i < 22; i++) for (let k = 0; k < 2; k++) line.fillStyle((i + k) % 2 ? 0xffffff : hex(INK), 1).fillRect(1574 + k * 15, 214 + i * 26, 15, 26);
    RACERS.forEach((racer, i) => {
      const x = (n: number) => 330 + n * step;
      const from = a ? a.at[i] : b.at[i];
      const it = this.put(face(this, FIELD, racer, x(from), 224 + i * 142, 124));
      if (from !== b.at[i]) this.tweens.add({ targets: it, x: x(b.at[i]), duration: 420, ease: 'Sine.easeOut' });
      if (b.winner === i) this.tweens.add({ targets: it, y: it.y - 20, duration: 200, yoyo: true, repeat: 8, ease: 'Sine.easeOut' });
    });
  }

  private bigWheel(b: Of<'big-wheel'>, v: GambleView, name: string) {
    const [x, y, w, h] = [210, 215, 552, 570];
    const g = this.put(this.add.graphics());
    const labels = Array.from({ length: 9 }, () => this.put(text(this, x + w / 2, y, '', 118, INK, BOLD)));
    this.drum = { g, labels, x, y };
    // Whatever's past the ends of the window is covered up.
    const cover = this.put(this.add.graphics());
    cover.fillStyle(0x251a5c, 1).fillRect(x, y - 70, w, 70).fillRect(x, y + h, w, 78);
    cover.lineStyle(16, 0xffffff, 1).strokeRoundedRect(x + 8, y - 8, w - 16, h + 16, 40);
    cover.fillStyle(0xff5d73, 1).fillTriangle(x + w - 18, MID.y, x + w + 62, MID.y - 44, x + w + 62, MID.y + 44);
    if (b.stopping !== null) {
      // On round to where it's stopping, slower and slower.
      const n = DRUM.length;
      const from = this.wheel.at;
      let to = Math.floor(from) + 6;
      while (DRUM[((to % n) + n) % n] !== b.stopping) to++;
      this.wheel.free = false;
      this.tweens.killTweensOf(this.wheel);
      this.tweens.add({ targets: this.wheel, at: to, duration: Math.max(300, v.msLeft - 120), ease: 'Quart.easeOut' });
    } else {
      this.wheel.free = b.spinning;
      const last = [...b.player, ...b.queen].at(-1);
      if (!b.spinning) {
        this.tweens.killTweensOf(this.wheel);
        this.wheel.at = last ? DRUM.indexOf(last) : 3;
      }
    }
    this.drawDrum();

    const sum = (l: number[]) => l.reduce((p, n) => p + n, 0);
    const [mine, hers] = [sum(b.player), sum(b.queen)];
    const row = (top: number, who: string, spins: number[], total: number, on: boolean, note: string) => {
      this.box(930, top, 800, 188, 0x3b2f8f, 30, on ? [7, hex(GOLD)] : undefined);
      if (who === QUEEN) this.picture(QUEEN, 1030, top + 94, 122, 132);
      else this.put(face(this, v, v.who, 964, top + 29, 130));
      const wide = 390;
      this.put(fit(text(this, 1122, top + 66, who === QUEEN ? 'The Queen' : who, 46, WHITE, BOLD).setOrigin(0, 0.5), wide));
      this.put(fit(text(this, 1122, top + 126, spins.length > 1 ? spins.join(', then ') : note, 34, '#e4dfff', { fontStyle: '500' }).setOrigin(0, 0.5), wide));
      this.put(text(this, 1700, top + 94, spins.length ? String(total) : '–', 116, total > 100 ? '#ff9db0' : GOLD, BOLD).setOrigin(1, 0.5));
    };
    row(230, name, b.player, mine, b.turn === 'player', b.player.length ? 'One spin so far' : 'Two spins at most');
    row(448, QUEEN, b.queen, hers, b.turn === 'queen', b.turn === 'queen' && hers < mine ? `Needs ${mine - hers} or more` : 'Spins after that');
    this.put(text(this, 930, 720, `Closest to 100 without going over. The Queen wins a tie, and exactly 100 pays ${times(WHEEL_PAYS.hundred)}.`, 36, WHITE, { fontStyle: '500', wordWrap: { width: 800 } }).setOrigin(0, 0.5));
  }

  private drawDrum() {
    if (!this.drum) return;
    const { g, labels, x, y } = this.drum;
    const w = 552;
    const TINT = [0x3b2f8f, 0xff9b54, 0xffd166, 0x5ec8f2, 0x6ee7b7];
    const centre = Math.round(this.wheel.at);
    // How far down each is, and how big, by how far round it's gone.
    const at = (d: number, list: number[]) => {
      const n = Math.min(list.length - 1.001, Math.abs(d));
      return Phaser.Math.Linear(list[Math.floor(n)], list[Math.floor(n) + 1], n % 1);
    };
    g.clear();
    labels.forEach((label, i) => {
      const k = centre + i - 4;
      const d = k - this.wheel.at;
      const cy = y + 285 + Math.sign(d) * at(d, [0, 140, 243, 325, 400, 470]);
      const h = at(d, [158, 112, 84, 70, 60, 50]);
      const index = ((k % 20) + 20) % 20;
      const top = Math.max(y, cy - h / 2);
      const bottom = Math.min(y + 570, cy + h / 2);
      g.fillStyle(TINT[index % 5], 1);
      if (bottom > top) g.fillRect(x + 10, top, w - 20, bottom - top);
      label.setText(String(DRUM[index])).setColor(index % 5 ? INK : WHITE).setPosition(x + w / 2, cy).setScale(at(d, [118, 72, 52, 40, 34, 30]) / 118).setVisible(bottom - top > 20);
    });
    const now = Math.round(this.wheel.at);
    if (now !== this.wheel.last) sound('tick', { v: 0.6 });
    this.wheel.last = now;
  }

  private curtains(b: Of<'curtains'>, a: Of<'curtains'> | null, v: GambleView, name: string) {
    const over = v.phase === 'over';
    const [w, h] = [390, 350];
    const mid = b.opened !== null && !over && b.chosen === null ? 378 : 460;
    for (let i = 0; i < 3; i++) {
      const cx = MID.x + (i - 1) * 450;
      const top = mid - h / 2 - 24;
      const mine = (b.chosen ?? b.picked) === i;
      const open = b.opened === i || b.prize !== null;
      this.box(cx - w / 2, top, w, h, 0x1a1342, 20);
      if (open) {
        if (b.prize === i) {
          this.ticket(cx, top + 168, 270, 130, Math.round(v.bet! * (b.chosen === null || b.chosen === b.picked ? CURTAINS.stay : CURTAINS.switch)), 80, 0x1a1342);
        } else this.picture(ROBBER, cx, top + 170, 250, 250);
      }
      const shut = this.put(this.add.container(cx, top));
      const g = this.add.graphics();
      for (let k = 0; k < 10; k++) g.fillStyle(k % 2 ? 0x8f1430 : 0xb4213f, 1).fillRect(-w / 2 + 12 + k * 36.6, 12, 37, h - 36);
      shut.add([g, text(this, 0, 160, String(i + 1), 170, GOLD, BOLD)]);
      const wasOpen = !a || a.opened === i || a.prize !== null;
      if (open && wasOpen) shut.setVisible(false);
      else if (open) this.tweens.add({ targets: shut, scaleY: 0, duration: 520, ease: 'Cubic.easeIn', onComplete: () => shut.setVisible(false) });
      this.put(this.add.graphics()).lineStyle(14, mine ? hex(GOLD) : 0xd9a866, 1).strokeRoundedRect(cx - w / 2 + 7, top + 7, w - 14, h - 14, 18).fillStyle(mine ? hex(GOLD) : 0xd9a866, 1).fillRect(cx - w / 2, top + h - 26, w, 26);
      const under = mine ? `${name}’s pick` : b.opened === i ? 'The Queen opened this' : b.opened !== null && !over && i !== b.picked ? 'The other one' : '';
      if (under) this.say(cx, top + h + 36, under, 36, mine ? GOLD : WHITE, 430);
    }
    if (b.opened === null || over || b.chosen !== null) return;
    this.choice(MID.x - 251, 650, 0xff9b54, 'Stay', String(Math.round(v.bet! * CURTAINS.stay)), '1 chance in 3');
    this.choice(MID.x + 251, 650, 0x5ec8f2, 'Switch', String(Math.round(v.bet! * CURTAINS.switch)), '2 chances in 3');
  }

  private cases(b: Of<'cases'>, a: Of<'cases'> | null, name: string, over: boolean) {
    // What's still out there. (Two of the same cross off one at a time.) Once it's over, every case is open.
    const gone = over ? [] : b.open.filter((x): x is number => x !== null);
    CASES.forEach((x, i) => {
      const at = gone.indexOf(x);
      const out = at >= 0;
      if (out) gone.splice(at, 1);
      const cx = i < 5 ? 254 : 1666;
      const y = 210 + (i % 5) * 84;
      this.box(cx - 110, y, 220, 70, out ? 0x1a1342 : x >= 1 ? hex(GOLD) : 0x5ec8f2, 14);
      const t = this.say(cx, y + 35, times(x), 42, out ? '#8d84bd' : INK);
      if (out) this.put(this.add.rectangle(cx, y + 36, t.width + 14, 4, 0x8d84bd));
    });
    const draw = (cx: number, top: number, w: number, h: number, i: number) => {
      const x = b.open[i];
      const box = this.put(this.add.container(cx, top + h / 2));
      const g = this.add.graphics();
      const mine = i === b.mine;
      box.add(g);
      if (x !== null) {
        g.fillStyle(0x1a1342, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 22);
        if (mine) g.lineStyle(6, hex(GOLD), 1).strokeRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 19);
        box.add(text(this, 0, 0, times(x), 56, x >= 1 ? GOLD : '#b9b1e6', BOLD));
        if (a && a.open[i] === null) this.pop(box);
      } else {
        g.fillStyle(0x8a5a2b, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 22);
        g.fillStyle(mine ? hex(GOLD) : 0xd9a866, 1).fillRoundedRect(-w / 2, -h / 2 + 20, w, h - 20, { tl: 0, tr: 0, bl: 22, br: 22 });
        box.add(text(this, 0, 10, String(i + 1), 84, INK, BOLD));
      }
    };
    b.open.forEach((_, i) => i !== b.mine && draw(MID.x + ((i % 5) - 2) * 219, 200 + Math.floor(i / 5) * 194, 201, 176, i));
    if (b.mine === null) return;
    draw(MID.x - 100, 640, 190, 170, b.mine);
    this.put(fit(text(this, MID.x + 25, 725, `${name}’s case`, 40).setOrigin(0, 0.5), 460));
  }

  private cards21(b: Of<'cards-21'>, a: Of<'cards-21'> | null, name: string, over: boolean) {
    this.put(this.add.graphics()).fillStyle(0x6fc79c, 1).fillRoundedRect(MID.x - 3, MID.y - 200, 6, 400, 3);
    const side = (x: number, title: string, cards: (string | null)[], was: (string | null)[] | undefined) => {
      this.put(fit(text(this, x, 300, title, 44, WHITE, BOLD).setOrigin(0, 0.5), 780));
      const step = Math.min(228, cards.length > 1 ? (780 - 208) / (cards.length - 1) : 228);
      cards.forEach((id, i) => {
        const card = this.card(x + 104 + i * step, 500, 208, id);
        if (was && was[i] !== id) this.pop(card);
      });
    };
    side(76, `${name} has ${b.total}${b.soft && b.total < 21 && !over ? ` or ${b.total - 10}` : ''}`, b.mine, a?.mine);
    side(1064, `The Queen ${b.queen.includes(null) ? 'shows' : 'has'} ${b.queenTotal}`, b.queen, a?.queen);
    this.say(MID.x, 760, `21 on the first two cards pays ${times(TWENTY_ONE_PAYS.natural)}`, 32, '#bfe8d3', 1600, { fontStyle: '500' });
  }

  private dare(b: Of<'dare'>, v: GambleView) {
    this.say(MID.x, 240, `I dare you to play ${b.game}, all alone`, 56);
    v.dares!.forEach((d, i) => {
      const cx = MID.x + (i - 1) * 480;
      const mine = b.picked === i;
      const box = this.put(this.add.container(cx, 555));
      const g = this.add.graphics();
      g.fillStyle([0x6ee7b7, 0xffd166, 0xff9b54][i], 1).fillRoundedRect(-220, -205, 440, 410, 32);
      if (mine) g.lineStyle(12, 0xffffff, 1).strokeRoundedRect(-214, -199, 428, 398, 26);
      box.add([g, text(this, 0, -152, 'Reach', 38, INK), fit(text(this, 0, -52, String(d.target), 150, INK, BOLD), 400), text(this, 0, 52, b.unit, 38, INK), text(this, 0, 136, `pays ${times(d.pays)}`, 56, INK, BOLD)]);
      if (b.picked !== null && !mine) box.setAlpha(0.3);
    });
  }

  update(_time: number, delta: number) {
    if (!this.view) return;
    if (this.drum) {
      if (this.wheel.free) this.wheel.at += delta * 0.016;
      this.drawDrum();
    }
    if (!this.clock?.active) return;
    this.clock.clear();
    const left = (this.phaseEndsAt - performance.now()) / Math.max(1, this.asked);
    if (!this.asked || left <= 0) return;
    this.clock.fillStyle(left < 0.3 ? 0xff5d73 : hex(GOLD), 1).fillRect(0, HEIGHT - 14, WIDTH * Math.min(1, left), 14);
  }
}

/** Over the top of a real game being played for a dare: who, what they've got to reach, and how it's going. */
export class DareScene extends Phaser.Scene {
  static readonly KEY = 'dare-note';
  private said!: Phaser.GameObjects.Text;
  private pays!: Phaser.GameObjects.Text;
  private back!: Phaser.GameObjects.Graphics;

  constructor() {
    super(DareScene.KEY);
  }
  create() {
    this.back = this.add.graphics();
    this.said = text(this, WIDTH / 2, 48, '', 40, WHITE, BOLD);
    this.pays = text(this, WIDTH / 2, 92, '', 28, GOLD);
    listen(this, 'gameView', () => this.show());
    this.show();
  }
  private show() {
    const d = (net.gameView as { dare?: DareNote } | null)?.dare;
    if (!d) return;
    fit(this.said.setFontSize(40).setText(`${d.name}’s dare: ${d.target} ${d.unit}`), 780);
    this.pays.setText(`${d.now} so far, pays ${times(d.pays)}`);
    const w = Math.max(this.said.width, this.pays.width) + 90;
    this.back.clear().fillStyle(0x5a1440, 1).fillRoundedRect(WIDTH / 2 - w / 2, 10, w, 108, 28).lineStyle(5, hex(GOLD), 1).strokeRoundedRect(WIDTH / 2 - w / 2, 10, w, 108, 28);
  }
}
