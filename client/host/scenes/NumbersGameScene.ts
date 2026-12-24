import Phaser from 'phaser';
import { DEAL_MS, LARGE, OP_SIGN, SMALL, TILE_COUNT, TILE_MS, sumLines, type NumbersHostView } from '../../../shared/games/numbersGame';
import { CountdownClock } from '../countdownClock';
import { addHudBar } from '../hud';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { COLORS, WIDTH, addBackdrop, burstConfetti, panel, text } from '../theme';

const TILE = 160;
const TILE_GAP = 18;
const BOARD_W = 1584;
const BOARD_X = (WIDTH - BOARD_W) / 2;
const BOARD_Y = 250;
const TARGET_X = BOARD_X + TILE_COUNT * (TILE + TILE_GAP) + 30;
const TARGET_W = BOARD_X + BOARD_W - TARGET_X;
const LEFT_X = BOARD_X;
const LEFT_W = 1000;
const RIGHT_X = LEFT_X + LEFT_W + 40;
const RIGHT_W = BOARD_X + BOARD_W - RIGHT_X;
const PANEL_TOP = 400;
const PANEL_H = 600;
const RIGHT_CX = RIGHT_X + RIGHT_W / 2;

/** The face-down board in the left panel: four large along the top, twenty small in three rows. */
const SMALL_TILE = 100;
const SMALL_GAP = 16;
const ROWS = [LARGE.standard.length, 7, 7, SMALL.length - 14];
const FACE_DOWN = 0x4a7fd6;
const INK = '#140f2e';

function slotAt(slot: number) {
  let row = 0;
  let col = slot;
  while (col >= ROWS[row]) col -= ROWS[row++];
  const step = SMALL_TILE + SMALL_GAP;
  return {
    x: LEFT_X + LEFT_W / 2 + (col - (ROWS[row] - 1) / 2) * step,
    // A little more space under the large ones.
    y: PANEL_TOP + 110 + row * step + (row > 0 ? 20 : 0),
  };
}
const tileX = (i: number) => BOARD_X + i * (TILE + TILE_GAP) + TILE / 2;

/**
 * The TV during the Numbers Game: the board face down while someone picks, the six tiles turning
 * over and going up, the target spinning, then the clock, and at the end what everyone got and
 * how to get there.
 */
export class NumbersGameScene extends Phaser.Scene {
  static readonly KEY = 'numbers-game';

  private view: NumbersHostView | null = null;
  private renderKey = '';
  private phaseEndsAt = 0;
  private headerText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private targetText!: Phaser.GameObjects.Text;
  private tileLayer!: Phaser.GameObjects.Container;
  private panelLayer!: Phaser.GameObjects.Container;
  private clock!: CountdownClock;
  private overlay!: Phaser.GameObjects.Container;
  /** The tiles on their way up during the deal. */
  private flying: Phaser.GameObjects.Container[] = [];
  private spun = '';

  constructor() {
    super(NumbersGameScene.KEY);
  }

  create() {
    this.view = null;
    this.renderKey = '';
    this.flying = [];
    this.spun = '';
    addBackdrop(this);
    addHudBar(this);
    text(this, 262, 70, 'NUMBERS GAME', 54, COLORS.accent, { fontStyle: '700' });
    this.headerText = text(this, WIDTH / 2 + 250, 70, '', 40);
    this.timerText = text(this, WIDTH - 140, 70, '', 64, COLORS.text, { fontStyle: '700' });

    const bg = this.add.graphics();
    bg.fillStyle(COLORS.empty, 1).fillRoundedRect(BOARD_X - 16, BOARD_Y - TILE / 2 - 16, TILE_COUNT * (TILE + TILE_GAP) - TILE_GAP + 32, TILE + 32, 24);
    bg.fillStyle(COLORS.panel, 1);
    for (let i = 0; i < TILE_COUNT; i++) bg.fillRoundedRect(tileX(i) - TILE / 2, BOARD_Y - TILE / 2, TILE, TILE, 16);
    // The target's display, like the show's.
    bg.fillStyle(0x05030f, 1).fillRoundedRect(TARGET_X, BOARD_Y - TILE / 2 - 16, TARGET_W, TILE + 32, 24);
    bg.lineStyle(6, COLORS.panelLight, 1).strokeRoundedRect(TARGET_X, BOARD_Y - TILE / 2 - 16, TARGET_W, TILE + 32, 24);
    text(this, TARGET_X + TARGET_W / 2, BOARD_Y - 68, 'TARGET', 26, COLORS.muted, { fontStyle: '700' }).setLetterSpacing(6);
    this.targetText = text(this, TARGET_X + TARGET_W / 2 + 7, BOARD_Y + 22, '', 130, COLORS.accent, { fontStyle: '700' }).setLetterSpacing(14);

    this.panelLayer = this.add.container(0, 0);
    this.tileLayer = this.add.container(0, 0);
    this.clock = new CountdownClock(this, RIGHT_CX, PANEL_TOP + 290, 190);
    this.overlay = this.add.container(0, 0).setDepth(50);

    listen(this, 'gameView', (v: NumbersHostView) => this.applyView(v));
    if (net.gameView) {
      try {
        this.applyView(net.gameView as NumbersHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  update() {
    const v = this.view;
    if (!v) return;
    const left = Math.max(0, this.phaseEndsAt - performance.now());
    const timed = v.phase === 'solve' || v.phase === 'pick';
    const secs = Math.ceil(left / 1000);
    this.timerText.setText(timed ? String(secs) : '').setColor(secs <= 5 ? COLORS.danger : COLORS.text);
    if (v.phase === 'solve') this.clock.draw(left, v.phaseMs);
    else this.clock.clear();
    if (v.phase === 'deal') this.animateDeal(v, DEAL_MS - left);
    this.targetText.setText(v.target !== null ? String(v.target) : v.phase === 'deal' ? this.spun : '');
  }

  /** Each tile turns over where it lies, then goes up to its place; after the last, the target spins. */
  private animateDeal(v: NumbersHostView, at: number) {
    this.flying.forEach((c, i) => {
      const t = Phaser.Math.Clamp((at - i * TILE_MS) / TILE_MS, 0, 1);
      const from = slotAt(v.tiles[i].slot);
      const turn = Math.min(1, t / 0.4);
      const go = Phaser.Math.Easing.Cubic.InOut(Phaser.Math.Clamp((t - 0.45) / 0.55, 0, 1));
      c.setPosition(Phaser.Math.Linear(from.x, tileX(i), go), Phaser.Math.Linear(from.y, BOARD_Y, go));
      const size = Phaser.Math.Linear(SMALL_TILE / TILE, 1, go);
      c.setScale(size * Math.abs(Math.cos(turn * Math.PI)), size);
      const faceUp = turn > 0.5;
      (c.getAt(0) as Phaser.GameObjects.Graphics).setVisible(!faceUp);
      (c.getAt(1) as Phaser.GameObjects.Graphics).setVisible(faceUp);
      (c.getAt(2) as Phaser.GameObjects.Text).setVisible(faceUp);
    });
    const spinning = at - TILE_COUNT * TILE_MS;
    // The digits change ten or so times a second.
    if (spinning >= 0 && Math.floor(spinning / 80) !== Math.floor((spinning - this.game.loop.delta) / 80)) this.spun = String(Phaser.Math.Between(100, 999));
  }

  private applyView(view: NumbersHostView) {
    this.view = view;
    this.phaseEndsAt = performance.now() + view.msLeft;
    this.headerText.setText(`Numbers ${view.puzzleNumber} of ${view.totalPuzzles}`);

    const key = `${view.puzzleNumber}|${view.phase}`;
    if (key !== this.renderKey) {
      this.renderKey = key;
      this.spun = '';
      this.overlay.removeAll(true);
      this.renderTiles(view);
      if (view.phase === 'solve') {
        this.targetText.setScale(1.35);
        this.tweens.add({ targets: this.targetText, scale: 1, duration: 420, ease: 'Back.easeOut' });
      }
      if (view.phase === 'gameEnd') {
        showRoundScores(this, this.overlay, view.players.map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
      }
      if (view.phase === 'reveal' && view.players.some((p) => p.made === view.target)) burstConfetti(this, WIDTH / 2, BOARD_Y, 70);
    }
    this.renderPanels(view);
  }

  private tile(value: number) {
    const face = (color: number) => this.add.graphics().fillStyle(color, 1).fillRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 16);
    return this.add.container(0, 0, [face(FACE_DOWN), face(0xffffff), text(this, 0, 4, String(value), TILE * (value > 99 ? 0.46 : 0.56), INK, { fontStyle: '700' })]);
  }

  private renderTiles(view: NumbersHostView) {
    this.tileLayer.removeAll(true);
    this.flying = view.tiles.map((t, i) => {
      const c = this.tile(t.value).setPosition(tileX(i), BOARD_Y);
      (c.getAt(0) as Phaser.GameObjects.Graphics).setVisible(false);
      this.tileLayer.add(c);
      return c;
    });
    if (view.phase === 'deal') this.animateDeal(view, DEAL_MS - view.msLeft);
  }

  private renderPanels(view: NumbersHostView) {
    this.panelLayer.removeAll(true);
    const o = this.panelLayer;
    o.add(panel(this, LEFT_X, PANEL_TOP, LEFT_W, PANEL_H));
    o.add(panel(this, RIGHT_X, PANEL_TOP, RIGHT_W, PANEL_H));
    if (view.phase === 'pick' || view.phase === 'deal') this.renderBoard(view);
    else this.renderPlayers(view);

    if (view.phase === 'pick' || view.phase === 'deal') {
      o.add(text(this, RIGHT_CX, PANEL_TOP + 90, 'PICKING THE NUMBERS', 30, COLORS.muted, { fontStyle: '700' }).setLetterSpacing(3));
      o.add(text(this, RIGHT_CX, PANEL_TOP + 190, view.pickerName, 64, COLORS.accent, { fontStyle: '700', wordWrap: { width: RIGHT_W - 40 }, align: 'center' }));
      if (view.phase === 'pick') {
        o.add(text(this, RIGHT_CX, PANEL_TOP + 300, 'How many large?', 44));
        o.add(text(this, RIGHT_CX, PANEL_TOP + 400, 'None, or up to 4 from the top row', 28, COLORS.muted));
      } else {
        const large = view.tiles.filter((t) => t.slot < ROWS[0]).length;
        o.add(text(this, RIGHT_CX, PANEL_TOP + 310, `${large} large`, 56));
        o.add(text(this, RIGHT_CX, PANEL_TOP + 390, `${TILE_COUNT - large} small`, 56));
      }
    } else if (view.phase === 'reveal' && view.best) {
      const { best } = view;
      const exact = best.value === view.target;
      o.add(text(this, RIGHT_CX, PANEL_TOP + 60, exact ? 'ONE WAY TO GET THERE' : 'CLOSEST POSSIBLE', 30, COLORS.muted, { fontStyle: '700' }).setLetterSpacing(3));
      o.add(text(this, RIGHT_CX, PANEL_TOP + 145, String(best.value), 92, COLORS.accent, { fontStyle: '700' }));
      const lines = sumLines(view.tiles.map((t) => t.value), best.steps);
      lines.forEach((line, i) => o.add(text(this, RIGHT_CX, PANEL_TOP + 255 + i * 64, line, 42, COLORS.text, { fontStyle: '700' })));
      if (lines.length === 0) o.add(text(this, RIGHT_CX, PANEL_TOP + 265, 'It’s one of the tiles!', 38));
    }
  }

  /** The board face down, with gaps where tiles have been taken. */
  private renderBoard(view: NumbersHostView) {
    const g = this.add.graphics();
    this.panelLayer.add(g);
    const taken = new Set(view.tiles.map((t) => t.slot));
    for (let slot = 0; slot < LARGE.standard.length + SMALL.length; slot++) {
      const { x, y } = slotAt(slot);
      const at = [x - SMALL_TILE / 2, y - SMALL_TILE / 2, SMALL_TILE, SMALL_TILE, 12] as const;
      g.fillStyle(taken.has(slot) ? COLORS.empty : FACE_DOWN, 1).fillRoundedRect(...at);
      if (!taken.has(slot)) g.lineStyle(3, 0xffffff, 0.25).strokeRoundedRect(...at);
    }
    // Which way round it is, for anyone who hasn't seen the show.
    const label = (row: string, y: number) => this.panelLayer.add(text(this, LEFT_X + 40, y, row, 26, COLORS.muted, { fontStyle: '700' }).setOrigin(0, 0.5).setLetterSpacing(2));
    label('LARGE', slotAt(0).y);
    label('SMALL', slotAt(LARGE.standard.length + SMALL.length - 1).y);
  }

  /** Each player's status, or at the reveal how close they got, best first. */
  private renderPlayers(view: NumbersHostView) {
    const o = this.panelLayer;
    const target = view.target ?? 0;
    const off = (made: number | null) => (made === null ? Infinity : Math.abs(made - target));
    const rows = view.phase === 'reveal' ? [...view.players].sort((a, b) => (off(a.made) === off(b.made) ? 0 : off(a.made) - off(b.made))) : view.players;
    const rowH = Math.min(80, (PANEL_H - 40) / Math.max(1, rows.length));
    rows.forEach((p, i) => {
      const y = PANEL_TOP + 20 + i * rowH + rowH / 2;
      o.add(text(this, LEFT_X + 36, y, p.name, 36, p.color, { fontStyle: '700' }).setOrigin(0, 0.5));
      let status = view.phase === 'solve' ? (p.locked ? '✓ done' : 'working it out…') : '';
      let color: string = p.locked ? COLORS.accent : COLORS.muted;
      if (view.phase === 'reveal') {
        const away = off(p.made);
        color = p.points > 0 ? COLORS.text : COLORS.muted;
        if (p.made === null) status = 'nothing';
        else status = `${p.made}  ·  ${away === 0 ? 'exactly!' : `${away} away`}${p.points ? `  (+${p.points})` : ''}`;
      }
      o.add(text(this, LEFT_X + LEFT_W - 36, y, status, 34, color, { fontStyle: '700' }).setOrigin(1, 0.5));
    });
    if (view.phase === 'solve' && rows.length <= 5) {
      o.add(text(this, LEFT_X + LEFT_W / 2, PANEL_TOP + PANEL_H - 50, `Use each number once at most.   ${Object.values(OP_SIGN).join('   ')}`, 30, COLORS.muted));
    }
  }
}
