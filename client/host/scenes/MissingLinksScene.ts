import Phaser from 'phaser';
import { CHAIN_POINTS, TEAM_NAME, openEnds, type LinkTeam, type LinkWord, type LinksHostView } from '../../../shared/games/missingLinks';
import { addHudBar } from '../hud';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { COLORS, WIDTH, addBackdrop, burstConfetti, hex, panel, text } from '../theme';

const TEAM_COLOR: Record<LinkTeam, string> = { pink: '#f472d0', blue: '#5ec8f2' };
const INK = '#140f2e';
const CELL = 92;
const GAP = 8;
const ROW_H = 126;
const TOP = 196;
/** Letters' worth of bar for every hidden word, so as not to say how long it is. */
const BAR = 6;
/** The chain hangs down the middle of the left side. */
const CHAIN_X = 570;
const SIDE_X = 1130;
const SIDE_W = 720;
const CARD_H = 380;
const TEAM_H = 200;

const rowY = (i: number) => TOP + i * ROW_H;

/**
 * The TV during Missing Links: the chain down the left, each word linked to the next and colored
 * by the team that got it, with what's happening and the two teams on the right.
 */
export class MissingLinksScene extends Phaser.Scene {
  static readonly KEY = 'missing-links';

  private view: LinksHostView | null = null;
  private phaseEndsAt = 0;
  private headerText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private chain!: Phaser.GameObjects.Container;
  private side!: Phaser.GameObjects.Container;
  private overlay!: Phaser.GameObjects.Container;

  constructor() {
    super(MissingLinksScene.KEY);
  }

  create() {
    this.view = null;
    addBackdrop(this);
    addHudBar(this);
    text(this, 265, 70, 'MISSING LINKS', 54, COLORS.accent, { fontStyle: '700' });
    this.headerText = text(this, WIDTH / 2 + 160, 70, '', 40);
    this.timerText = text(this, WIDTH - 140, 70, '', 64, COLORS.text, { fontStyle: '700' });
    this.chain = this.add.container(0, 0);
    this.side = this.add.container(0, 0);
    this.overlay = this.add.container(0, 0).setDepth(50);

    listen(this, 'gameView', (v: LinksHostView) => this.applyView(v));
    if (net.gameView) {
      try {
        this.applyView(net.gameView as LinksHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  update() {
    const v = this.view;
    const timed = v?.phase === 'pick' || v?.phase === 'guess';
    const secs = Math.max(0, Math.ceil((this.phaseEndsAt - performance.now()) / 1000));
    this.timerText.setText(timed ? String(secs) : '').setColor(secs <= 5 ? COLORS.danger : COLORS.text);
  }

  private applyView(view: LinksHostView) {
    const was = this.view?.chainNumber === view.chainNumber ? this.view : null;
    this.view = view;
    this.phaseEndsAt = performance.now() + view.msLeft;
    this.headerText.setText(`Chain ${view.chainNumber} of ${view.totalChains}`);
    this.renderChain(view, was);
    this.renderSide(view);
    if (view.phase === was?.phase) return;
    this.overlay.removeAll(true);
    if (view.phase === 'chainEnd' && view.winner !== 'tie') burstConfetti(this, CHAIN_X, 520, 80);
    if (view.phase === 'gameEnd') {
      showRoundScores(this, this.overlay, view.players.filter((p) => p.team).map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
    }
  }

  private renderChain(view: LinksHostView, was: LinksHostView | null) {
    this.tweens.killTweensOf(this.chain.list);
    this.chain.removeAll(true);
    const ends = view.phase === 'pick' ? openEnds(view.words) : [];

    // The links between the words, bright once both ends of one are known.
    const links = this.add.graphics();
    this.chain.add(links);
    for (let i = 0; i + 1 < view.words.length; i++) {
      const joined = view.words[i].by !== null && view.words[i + 1].by !== null;
      links.lineStyle(9, joined ? hex(COLORS.accent) : COLORS.panelLight, 1);
      links.strokeRoundedRect(CHAIN_X - 11, rowY(i) + CELL / 2 - 12, 22, ROW_H - CELL + 24, 11);
    }

    view.words.forEach((w, i) => {
      const row = this.add.container(CHAIN_X, rowY(i));
      this.chain.add(row);
      const hidden = w.by === null;
      const width = (hidden ? Math.max(BAR, w.letters.length + 1) : w.letters.length) * (CELL + GAP) - GAP;
      const current = i === view.current && (view.phase === 'guess' || view.phase === 'result');
      const open = ends.includes(i);
      if (current || open) {
        const glow = this.add.graphics();
        glow.fillStyle(hex(TEAM_COLOR[view.control]), 0.9).fillRoundedRect(-width / 2 - 10, -CELL / 2 - 10, width + 20, CELL + 20, 18);
        if (current && view.phase === 'result' && !view.correct) glow.clear().fillStyle(hex(COLORS.danger), 0.9).fillRoundedRect(-width / 2 - 10, -CELL / 2 - 10, width + 20, CELL + 20, 18);
        row.add(glow);
        if (open) this.tweens.add({ targets: glow, alpha: 0.35, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
      if (hidden) {
        const bar = this.add.graphics();
        bar.fillStyle(COLORS.panel, 1).fillRoundedRect(-width / 2, -CELL / 2, width, CELL, 12);
        bar.lineStyle(3, 0xffffff, 0.18).strokeRoundedRect(-width / 2, -CELL / 2, width, CELL, 12);
        row.add(bar);
      }
      const before = was?.words[i];
      const solved = before?.by === null && w.by !== null;
      for (let k = 0; k < w.letters.length; k++) row.add(this.cell(w, k, -width / 2 + k * (CELL + GAP) + CELL / 2, !!before && k >= before.letters.length));
      if (solved) {
        row.setScale(1.16);
        this.tweens.add({ targets: row, scale: 1, duration: 420, ease: 'Back.easeOut' });
      }
      if (current && view.phase === 'result' && view.correct === false) this.tweens.add({ targets: row, x: CHAIN_X + 14, duration: 60, yoyo: true, repeat: 3 });
    });
  }

  private cell(w: LinkWord, k: number, x: number, fresh: boolean) {
    const letter = w.letters[k];
    const face = this.add.graphics();
    const fill = w.by === 'pink' || w.by === 'blue' ? hex(TEAM_COLOR[w.by]) : w.by === 'nobody' ? 0x8f86b8 : 0xffffff;
    face.fillStyle(fill, 1).fillRoundedRect(-CELL / 2, -CELL / 2, CELL, CELL, 12);
    const c = this.add.container(x, 0, [face]);
    const t = text(this, 0, 2, letter, 60, INK, { fontStyle: '700' });
    c.add(t);
    if (fresh) {
      c.setScale(1, 0);
      this.tweens.add({ targets: c, scaleY: 1, duration: 240, delay: w.by ? k * 45 : 0, ease: 'Back.easeOut' });
    }
    return c;
  }

  private renderSide(view: LinksHostView) {
    this.side.removeAll(true);
    const o = this.side;
    const mid = SIDE_X + SIDE_W / 2;
    o.add(panel(this, SIDE_X, 150, SIDE_W, CARD_H));
    const team = view.control;
    const line = (s: string, y: number, size: number, color: string = COLORS.text) => {
      const t = text(this, mid, 150 + y, s, size, color, { fontStyle: '700', align: 'center' });
      o.add(t.setScale(Math.min(1, (SIDE_W - 60) / t.width)));
    };
    if (view.phase === 'pick') {
      line(TEAM_NAME[team], 90, 76, TEAM_COLOR[team]);
      line(`${view.picker?.name ?? ''} picks a word`, 190, 46);
      line('Top or bottom of the gap?', 270, 34, COLORS.muted);
    } else if (view.phase === 'guess') {
      line(TEAM_NAME[team], 90, 76, TEAM_COLOR[team]);
      line('What goes between?', 190, 46);
      line(view.lastLetter ? 'Only its last letter is left!' : 'Talk it over. First answer counts!', 270, 34, COLORS.muted);
    } else if (view.phase === 'result') {
      if (view.guess) {
        line(`${view.guess.name} says`, 90, 40, COLORS.muted);
        line(view.guess.text, 185, 84, view.correct ? '#6ee7b7' : COLORS.danger);
        line(view.correct ? 'Right! Go again.' : 'No! Over to the other team.', 290, 40);
      } else {
        line('No answer', 150, 72, COLORS.danger);
        line('Over to the other team.', 260, 40);
      }
    } else if (view.winner) {
      if (view.winner === 'tie') line('A TIE', 150, 90, COLORS.accent);
      else {
        line(TEAM_NAME[view.winner], 110, 90, TEAM_COLOR[view.winner]);
        line('wins the chain!', 205, 50);
        line(`+${CHAIN_POINTS}`, 290, 50, COLORS.accent);
      }
    }

    (['pink', 'blue'] as const).forEach((t, n) => {
      const y = 150 + CARD_H + 30 + n * (TEAM_H + 25);
      const going = view.control === t && (view.phase === 'pick' || view.phase === 'guess');
      const box = this.add.graphics();
      box.fillStyle(hex(TEAM_COLOR[t]), 1).fillRoundedRect(SIDE_X, y, SIDE_W, TEAM_H, 24);
      if (going) box.lineStyle(8, 0xffffff, 1).strokeRoundedRect(SIDE_X, y, SIDE_W, TEAM_H, 24);
      o.add(box);
      o.add(text(this, SIDE_X + 34, y + 52, TEAM_NAME[t], 46, INK, { fontStyle: '700' }).setOrigin(0, 0.5));
      o.add(text(this, SIDE_X + SIDE_W - 34, y + 52, String(view.chainPoints[t]), 64, INK, { fontStyle: '700' }).setOrigin(1, 0.5));
      const names = view.players.filter((p) => p.team === t).map((p) => p.name).join('   ') || '—';
      const members = text(this, SIDE_X + 34, y + 136, names, 38, INK, { fontStyle: '700' }).setOrigin(0, 0.5);
      o.add(members.setScale(Math.min(1, (SIDE_W - 68) / members.width)));
    });
  }
}
