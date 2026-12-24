import Phaser from 'phaser';
import { AMOUNTS, CASES, OPENINGS, money, type CaseChoice, type CaseHostView } from '../../../shared/games/caseClosed';
import { addCrew, crewFor, placeCrew, type CrewMember } from '../crew';
import { addHudBar } from '../hud';
import { listen, net } from '../net';
import { COLORS, WIDTH, addBackdrop, burstConfetti, hex, panel, text } from '../theme';

const INK = '#140f2e';
const MID = WIDTH / 2;
/** The amounts, down each side. */
const BOARD_W = 300;
const BOARD_TOP = 142;
const AMOUNT_H = 70;
const LOW = 0x4f7df3;
const HIGH = 0xf5b83d;
/** The cases, held up by Wumbles, in rows between them. */
const ROWS = [7, 6, 7, 6];
const ROW_TOP = 245;
const ROW_H = 152;
const COL_W = 166;
const CASE_W = 124;
const CASE_H = 80;
const PLAYERS_Y = 882;
const PLAYERS_H = 178;
const BANKER: CrewMember = { kind: 'b', traits: [3, 2, 1, 4] };

const SAID: Record<CaseChoice, [string, string]> = { deal: ['DEAL', '#6ee7b7'], no: ['NO DEAL', '#ff5d73'], keep: ['KEEP', '#ffd166'], swap: ['SWAP', '#5ec8f2'] };

function spot(n: number) {
  let i = n - 1;
  let row = 0;
  while (i >= ROWS[row]) i -= ROWS[row++];
  return { x: MID + (i - (ROWS[row] - 1) / 2) * COL_W, y: ROW_TOP + row * ROW_H };
}

/** The TV during Case Closed: the amounts still in play down each side, the cases between, and everyone along the bottom. */
export class CaseClosedScene extends Phaser.Scene {
  static readonly KEY = 'case-closed';

  private view: CaseHostView | null = null;
  private phaseEndsAt = 0;
  private headerText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private promptText!: Phaser.GameObjects.Text;
  private amounts: Phaser.GameObjects.Container[] = [];
  private cases: { box: Phaser.GameObjects.Container; holder: Phaser.GameObjects.Image }[] = [];
  /** Ours, by the prompt while the rest are out. */
  private oursBox!: Phaser.GameObjects.Container;
  private stage!: Phaser.GameObjects.Container;
  private people!: Phaser.GameObjects.Container;

  constructor() {
    super(CaseClosedScene.KEY);
  }

  create() {
    this.view = null;
    this.amounts = [];
    this.cases = [];
    addBackdrop(this);
    addHudBar(this);
    text(this, 240, 70, 'CASE CLOSED', 54, COLORS.accent, { fontStyle: '700' });
    this.headerText = text(this, MID + 60, 70, '', 40);
    this.timerText = text(this, WIDTH - 140, 70, '', 64, COLORS.text, { fontStyle: '700' });

    AMOUNTS.forEach((cents, i) => {
      const right = i >= AMOUNTS.length / 2;
      const x = right ? WIDTH - 30 - BOARD_W / 2 : 30 + BOARD_W / 2;
      const y = BOARD_TOP + (i % (AMOUNTS.length / 2)) * AMOUNT_H + AMOUNT_H / 2;
      const g = this.add.graphics();
      g.fillStyle(right ? HIGH : LOW, 1).fillRoundedRect(-BOARD_W / 2, -29, BOARD_W, 58, 14);
      g.fillStyle(0xffffff, 0.22).fillRoundedRect(-BOARD_W / 2 + 6, -25, BOARD_W - 12, 18, 9);
      const t = text(this, 0, 1, money(cents), 42, right ? INK : '#ffffff', { fontStyle: '700' });
      this.amounts.push(this.add.container(x, y, [g, t]));
    });

    for (let n = 1; n <= CASES; n++) {
      const { x, y } = spot(n);
      const holder = addCrew(this, { kind: 'w', traits: [n % 5, (n * 2 + Math.floor(n / 5)) % 5, (n * 3) % 5, (n + Math.floor(n / 7)) % 5] });
      // (No handle: it'd be over their eyes.)
      const box = this.add.container(x, y + 22, this.caseParts(n, false, false));
      this.cases.push({ box, holder });
    }
    this.oursBox = this.add.container(MID, 828).setScale(0.72);
    this.promptText = text(this, MID, 838, '', 42, COLORS.text, { fontStyle: '700' });
    this.people = this.add.container(0, 0);
    this.stage = this.add.container(0, 0).setDepth(20);

    listen(this, 'gameView', (v: CaseHostView) => this.applyView(v));
    if (net.gameView) {
      try {
        this.applyView(net.gameView as CaseHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  /** A shut case, about the middle of its body. */
  private caseParts(n: number, gold = false, handle = true) {
    const g = this.add.graphics();
    const [face, edge, light] = gold ? [0xf5b83d, 0x9a6a12, 0xffe19a] : [0xb9c3da, 0x5f6b8c, 0xe9eefb];
    if (handle) g.lineStyle(9, edge, 1).strokeRoundedRect(-24, -CASE_H / 2 - 15, 48, 28, 9);
    g.fillStyle(0x05030f, 0.3).fillRoundedRect(-CASE_W / 2 + 3, -CASE_H / 2 + 7, CASE_W, CASE_H, 13);
    g.fillStyle(edge, 1).fillRoundedRect(-CASE_W / 2, -CASE_H / 2, CASE_W, CASE_H, 13);
    g.fillStyle(face, 1).fillRoundedRect(-CASE_W / 2 + 4, -CASE_H / 2 + 4, CASE_W - 8, CASE_H - 8, 10);
    g.fillStyle(light, 1).fillRoundedRect(-CASE_W / 2 + 10, -CASE_H / 2 + 8, CASE_W - 20, 7, 3);
    g.fillStyle(edge, 1).fillRect(-CASE_W / 2 + 14, -CASE_H / 2, 8, 14).fillRect(CASE_W / 2 - 22, -CASE_H / 2, 8, 14);
    return [g, text(this, 0, 5, String(n), 50, INK, { fontStyle: '700' })];
  }

  update(time: number) {
    const v = this.view;
    if (!v) return;
    const timed = ['choose', 'pick', 'offer', 'swap'].includes(v.phase);
    const secs = Math.max(0, Math.ceil((this.phaseEndsAt - performance.now()) / 1000));
    this.timerText.setText(timed ? String(secs) : '').setColor(secs <= 5 ? COLORS.danger : COLORS.text);
    this.cases.forEach(({ box, holder }, i) => {
      if (!box.visible || !this.onFloor()) return void holder.setVisible(false);
      const { x, y } = spot(i + 1);
      placeCrew(holder, x, y + 35 + Math.sin(time / 420 + i * 1.7) * 3, 134);
    });
  }

  /** Whether the cases are out, rather than the Banker or the last ones. */
  private onFloor() {
    return !!this.view && ['choose', 'pick', 'opening', 'opened'].includes(this.view.phase);
  }

  private applyView(view: CaseHostView) {
    const was = this.view;
    this.view = view;
    this.phaseEndsAt = performance.now() + view.msLeft;
    const fresh = was?.phase !== view.phase || was.current !== view.current || was.opened.length !== view.opened.length;

    this.headerText.setText(view.phase === 'choose' ? 'One case for everyone' : view.phase === 'swap' || view.phase === 'final' || view.phase === 'reveal' ? 'The last case' : `Round ${view.round} of ${OPENINGS.length}`);
    const gone = new Set(view.opened.map((o) => o.cents));
    this.amounts.forEach((row, i) => {
      if (!gone.has(AMOUNTS[i]) || row.getData('gone')) return;
      row.setData('gone', true);
      if (was) this.tweens.add({ targets: row, alpha: 0.13, scaleX: 0.92, duration: 420, delay: 250 });
      else row.setAlpha(0.13).setScale(0.92, 1);
    });

    const floor = this.onFloor();
    this.cases.forEach(({ box }, i) => {
      const n = i + 1;
      box.setVisible(floor && n !== view.ours && !view.opened.some((o) => o.number === n) && n !== view.current);
    });
    this.promptText.setVisible(floor);
    if (view.phase === 'choose') this.promptText.setText(`${view.turn?.name ?? 'Someone'} picks a case to keep for everyone`);
    else this.promptText.setText(`is ours.   ${view.phase === 'pick' ? `${view.turn?.name ?? 'Someone'} opens one, ` : ''}${view.toOpen} to go`);
    this.promptText.setScale(1).setScale(Math.min(1, 1060 / this.promptText.width));
    const held = floor && view.ours !== null;
    if (held && !this.oursBox.length) this.oursBox.add(this.caseParts(view.ours!, true));
    this.promptText.setX(held ? MID + 56 : MID);
    this.oursBox.setVisible(held).setX(MID + 56 - this.promptText.displayWidth / 2 - 62);

    this.renderPeople(view, was);
    if (fresh) this.renderStage(view);
  }

  private renderStage(view: CaseHostView) {
    this.tweens.killTweensOf(this.stage.list);
    this.stage.removeAll(true);
    const o = this.stage;
    if (view.phase === 'opening' || view.phase === 'opened') {
      const box = this.add.container(MID, 480);
      o.add([this.add.rectangle(MID, 500, 1200, 740, 0x0a0720, 0.72), box]);
      const got = view.phase === 'opened' ? view.opened[view.opened.length - 1].cents : null;
      if (got === null) {
        const from = spot(view.current!);
        box.add(this.caseParts(view.current!)).setPosition(from.x, from.y);
        this.tweens.add({ targets: box, x: MID, y: 480, scale: 3.4, duration: 480, ease: 'Cubic.easeOut' });
        this.tweens.add({ targets: box, angle: { from: -2, to: 2 }, duration: 70, delay: 560, yoyo: true, repeat: 4 });
      } else this.openCase(box, view.current!, got, true);
    } else if (view.phase === 'call' || view.phase === 'offer' || (view.phase === 'decided' && view.offer !== null)) this.renderBanker(view);
    else if (view.phase === 'swap' || view.phase === 'final' || view.phase === 'reveal' || view.phase === 'decided') this.renderLast(view);
  }

  /** An open case with what was in it, in `box`. */
  private openCase(box: Phaser.GameObjects.Container, n: number, cents: number, pop: boolean, gold = false) {
    const high = cents >= AMOUNTS[AMOUNTS.length / 2];
    const w = CASE_W * 3.4;
    const [face, edge] = gold ? [0xf5b83d, 0x9a6a12] : [0xb9c3da, 0x5f6b8c];
    const g = this.add.graphics();
    // The lid, standing up behind, with its number, then the tray with a card in it.
    g.fillStyle(edge, 1).fillRoundedRect(-w / 2, -210, w, 190, 26).fillStyle(face, 1).fillRoundedRect(-w / 2 + 12, -198, w - 24, 172, 18);
    g.fillStyle(edge, 1).fillRoundedRect(-w / 2 - 14, -40, w + 28, 190, 26).fillStyle(0x2a1f5c, 1).fillRoundedRect(-w / 2, -26, w, 162, 18);
    const card = this.add.container(0, 55);
    const c = this.add.graphics();
    c.fillStyle(high ? HIGH : LOW, 1).fillRoundedRect(-w / 2 + 20, -66, w - 40, 132, 16);
    const t = text(this, 0, 2, money(cents), 96, high ? INK : '#ffffff', { fontStyle: '700' });
    card.add([c, t.setScale(Math.min(1, (w - 90) / t.width))]);
    box.add([g, text(this, 0, -112, String(n), 110, INK, { fontStyle: '700' }), card]);
    if (!pop) return;
    card.setScale(0.3);
    this.tweens.add({ targets: card, scale: 1, duration: 380, ease: 'Back.easeOut' });
  }

  private line(s: string, x: number, y: number, size: number, color: string = COLORS.text, most = 1100) {
    const t = text(this, x, y, s, size, color, { fontStyle: '700', align: 'center' });
    this.stage.add(t.setScale(Math.min(1, most / t.width)));
    return t;
  }

  private renderBanker(view: CaseHostView) {
    const o = this.stage;
    o.add(panel(this, 370, 150, 1180, 700));
    // His office window: a robot in the dark, and the phone on his desk.
    const win = this.add.graphics();
    win.fillStyle(0x0a0720, 1).fillRoundedRect(410, 195, 400, 610, 22);
    win.fillStyle(0xffd98a, 0.9).fillRoundedRect(430, 215, 360, 570, 14);
    for (let i = 0; i < 9; i++) win.fillStyle(0x7a4f1d, 0.3).fillRect(430, 232 + i * 62, 360, 9);
    o.add(win);
    const banker = addCrew(this, BANKER);
    o.add(banker);
    banker.setTintFill(0x140f2e);
    const place = () => placeCrew(banker, 610, 770, 430);
    place();
    this.time.delayedCall(60, () => banker.active && place());
    const desk = this.add.graphics();
    desk.fillStyle(0x4a2c12, 1).fillRoundedRect(430, 672, 360, 113, { tl: 0, tr: 0, bl: 14, br: 14 });
    desk.fillStyle(0x7a4f1d, 1).fillRect(430, 672, 360, 16);
    o.add(desk);
    const phone = this.add.container(710, 655);
    const p = this.add.graphics();
    p.fillStyle(0xff5d73, 1).fillRoundedRect(-44, -12, 88, 46, 12).fillRoundedRect(-58, -40, 116, 24, 12).fillRoundedRect(-58, -40, 30, 38, 10).fillRoundedRect(28, -40, 30, 38, 10);
    p.fillStyle(0xffffff, 0.9).fillCircle(0, 12, 14);
    phone.add(p);
    o.add(phone);

    const x = 1180;
    if (view.phase === 'call') {
      this.tweens.add({ targets: phone, angle: { from: -9, to: 9 }, duration: 55, yoyo: true, repeat: 5, loop: 4, loopDelay: 260 });
      this.line('Ring ring!', x, 410, 104, COLORS.accent, 660);
      this.line('The Banker has an offer', x, 540, 48, COLORS.text, 660);
      return;
    }
    this.line('THE BANKER OFFERS', x, 270, 46, COLORS.muted, 660);
    const sum = this.line(money(view.offer!), x, 400, 148, COLORS.accent, 660);
    if (view.phase === 'offer') {
      const full = sum.scale;
      sum.setScale(full * 0.4);
      this.tweens.add({ targets: sum, scale: full, duration: 420, ease: 'Back.easeOut' });
      this.line('Deal, or no deal?', x, 555, 64, COLORS.text, 660);
    } else {
      const deals = view.players.filter((q) => q.choice === 'deal').length;
      this.line(deals ? (deals === 1 ? `${view.players.find((q) => q.choice === 'deal')!.name} takes it!` : `${deals} take it!`) : 'No deal!', x, 555, 72, deals ? '#6ee7b7' : COLORS.danger, 660);
    }
    if (view.pastOffers.length) {
      this.line('Before', x, 670, 32, COLORS.muted);
      this.line(view.pastOffers.slice(-4).map(money).join('     '), x, 730, 40, COLORS.text, 660);
    }
  }

  /** Ours, and the other one if it got down to two. */
  private renderLast(view: CaseHostView) {
    const both = view.other !== null;
    const x = both ? [MID - 300, MID + 300] : [MID];
    const title = view.phase === 'swap' ? 'Keep ours, or swap?' : view.phase === 'reveal' ? `Our case had ${money(view.oursCents!)}` : view.phase === 'decided' ? 'Everyone has chosen' : 'What was in it?';
    this.line(title, MID, 215, 72, COLORS.accent);
    const show = (cx: number, n: number, cents: number | null, ours: boolean) => {
      const box = this.add.container(cx, 520);
      this.stage.add(box);
      if (cents !== null) this.openCase(box, n, cents, true, ours);
      else {
        box.add(this.caseParts(n, ours)).setScale(3.4);
        if (view.phase === 'final') this.tweens.add({ targets: box, angle: { from: -1.5, to: 1.5 }, duration: 80, yoyo: true, repeat: -1 });
      }
      this.line(ours ? 'OURS' : 'THE LAST ONE', cx, 740, 44, ours ? COLORS.accent : COLORS.muted, 420);
    };
    show(x[0], view.ours!, view.oursCents, true);
    if (view.other) show(x[1], view.other.number, view.other.cents, false);
    if (view.phase === 'reveal') burstConfetti(this, MID, 420, 90);
  }

  private renderPeople(view: CaseHostView, was: CaseHostView | null) {
    this.tweens.killTweensOf(this.people.list);
    this.people.removeAll(true);
    const all = view.players.map((p, i) => ({ p, i })).filter(({ p }) => p.playing);
    const w = Math.min(300, 1180 / all.length);
    all.forEach(({ p, i }, k) => {
      const x = MID + (k - (all.length - 1) / 2) * w;
      const c = this.add.container(x, PLAYERS_Y + PLAYERS_H / 2);
      this.people.add(c);
      const on = view.turn?.id === p.id;
      const g = this.add.graphics();
      g.fillStyle(p.winner ? 0x5a4312 : COLORS.panel, 0.95).fillRoundedRect(-w / 2 + 5, -PLAYERS_H / 2, w - 10, PLAYERS_H, 18);
      g.lineStyle(on || p.winner ? 7 : 3, on || p.winner ? hex(COLORS.accent) : hex(p.color), on || p.winner ? 1 : 0.7).strokeRoundedRect(-w / 2 + 5, -PLAYERS_H / 2, w - 10, PLAYERS_H, 18);
      c.add(g);
      const crew = addCrew(this, crewFor(i, hex(p.color)));
      c.add(crew);
      const place = () => crew.active && placeCrew(crew, 0, 4, 84);
      place();
      queueMicrotask(() => queueMicrotask(place));
      this.time.delayedCall(80, place);
      const line = (s: string, y: number, size: number, color: string) => {
        const t = text(this, 0, y, s, size, color, { fontStyle: '700' });
        c.add(t.setScale(Math.min(1, (w - 26) / t.width)));
      };
      line(p.name, 26, 30, p.color);
      const asking = view.phase === 'offer' || view.phase === 'swap';
      if (p.choice) line(...([SAID[p.choice][0], 64, 40, SAID[p.choice][1]] as const));
      else if (p.cents !== null) line(money(p.cents), 64, 38, p.winner ? '#ffd166' : '#6ee7b7');
      else if (asking) line(p.answered ? 'Locked in' : 'Deciding…', 64, 30, p.answered ? COLORS.text : COLORS.muted);
      else if (view.phase === 'final') line(`Has case ${p.swapped ? view.other?.number : view.ours}`, 64, 30, COLORS.text);
      else line(on ? 'Your turn!' : 'Still in', 64, 30, on ? COLORS.accent : COLORS.muted);
      if (p.choice && was?.phase !== 'decided') {
        c.setScale(0.9);
        this.tweens.add({ targets: c, scale: 1, duration: 320, delay: k * 90, ease: 'Back.easeOut' });
      }
    });
  }
}
