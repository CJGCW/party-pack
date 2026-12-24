import Phaser from 'phaser';
import { CONUNDRUM_LETTERS, type ConundrumHostView } from '../../../shared/games/conundrum';
import type { Reply } from '../../../shared/everyoneAnswers';
import { CountdownClock } from '../countdownClock';
import { addHudBar } from '../hud';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { COLORS, WIDTH, addBackdrop, burstConfetti, panel, text } from '../theme';

const TILE = 160;
const TILE_GAP = 18;
const BOARD_W = CONUNDRUM_LETTERS * (TILE + TILE_GAP) - TILE_GAP;
const BOARD_X = (WIDTH - BOARD_W) / 2;
const BOARD_Y = 250;
const LEFT_X = BOARD_X;
const LEFT_W = 1000;
const RIGHT_X = LEFT_X + LEFT_W + 40;
const RIGHT_W = BOARD_X + BOARD_W - RIGHT_X;
const PANEL_TOP = 400;
const PANEL_H = 600;
const RIGHT_CX = RIGHT_X + RIGHT_W / 2;
const FACE_DOWN = 0x4a7fd6;
const INK = '#140f2e';
/** What everyone's doing about a buzz. */
const REPLIES: Record<Reply, string> = { thinking: 'thinking…', answered: '✓ answered', waiting: 'waiting' };

const tileX = (i: number) => BOARD_X + i * (TILE + TILE_GAP) + TILE / 2;

/**
 * The TV during a Conundrum: nine tiles face down, turned over all at once as the clock starts.
 * The clock gives way to whoever buzzes. At the end the tiles move round into the word.
 */
export class ConundrumScene extends Phaser.Scene {
  static readonly KEY = 'conundrum';

  private view: ConundrumHostView | null = null;
  private renderKey = '';
  private phaseEndsAt = 0;
  private headerText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private tileLayer!: Phaser.GameObjects.Container;
  private panelLayer!: Phaser.GameObjects.Container;
  private answerSecs: Phaser.GameObjects.Text | null = null;
  private clock!: CountdownClock;
  private overlay!: Phaser.GameObjects.Container;

  constructor() {
    super(ConundrumScene.KEY);
  }

  create() {
    this.view = null;
    this.renderKey = '';
    this.answerSecs = null;
    addBackdrop(this);
    addHudBar(this);
    text(this, 222, 70, 'CONUNDRUM', 54, COLORS.accent, { fontStyle: '700' });
    this.headerText = text(this, WIDTH / 2 + 250, 70, '', 40);
    this.timerText = text(this, WIDTH - 140, 70, '', 64, COLORS.text, { fontStyle: '700' });
    const bg = this.add.graphics();
    bg.fillStyle(COLORS.empty, 1).fillRoundedRect(BOARD_X - 16, BOARD_Y - TILE / 2 - 16, BOARD_W + 32, TILE + 32, 24);
    this.panelLayer = this.add.container(0, 0);
    this.tileLayer = this.add.container(0, 0);
    this.clock = new CountdownClock(this, RIGHT_CX, PANEL_TOP + 290, 190);
    this.overlay = this.add.container(0, 0).setDepth(50);

    listen(this, 'gameView', (v: ConundrumHostView) => this.applyView(v));
    if (net.gameView) {
      try {
        this.applyView(net.gameView as ConundrumHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  update() {
    const v = this.view;
    if (!v) return;
    const left = Math.max(0, this.phaseEndsAt - performance.now());
    if (v.phase === 'solve') this.clock.draw(left, v.clockMs);
    else this.clock.clear();
    // The clock's stopped while someone answers.
    const secs = Math.ceil((v.phase === 'buzzed' ? v.clockLeft : left) / 1000);
    const showing = v.phase === 'solve' || v.phase === 'buzzed';
    this.timerText.setText(showing ? String(secs) : '').setColor(v.phase === 'buzzed' ? COLORS.muted : secs <= 5 ? COLORS.danger : COLORS.text);
    this.answerSecs?.setText(String(Math.ceil(left / 1000)));
  }

  private applyView(view: ConundrumHostView) {
    const was = this.view;
    this.view = view;
    this.phaseEndsAt = performance.now() + view.msLeft;
    this.headerText.setText(`Conundrum ${view.puzzleNumber} of ${view.totalPuzzles}`);

    const key = `${view.puzzleNumber}|${view.phase}`;
    if (key !== this.renderKey) {
      this.renderKey = key;
      this.overlay.removeAll(true);
      const turning = view.phase === 'solve' && was?.phase === 'ready';
      const solving = view.phase === 'reveal' && was !== null && was.phase !== 'reveal';
      this.renderTiles(view, turning, solving);
      if (view.phase === 'gameEnd') {
        showRoundScores(this, this.overlay, view.players.map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
      }
      if (view.phase === 'reveal' && view.answers.some((a) => a.correct)) burstConfetti(this, WIDTH / 2, BOARD_Y, 70);
    }
    this.renderPanels(view);
  }

  private renderTiles(view: ConundrumHostView, turning: boolean, solving: boolean) {
    this.tileLayer.removeAll(true);
    const word = view.answer?.word ?? '';
    /** Where each letter of the scramble goes in the word. */
    const places = [...word].map((_, i) => i);
    const placeOf = (letter: string) => places.splice(places.findIndex((i) => word[i] === letter), 1)[0];
    for (let i = 0; i < CONUNDRUM_LETTERS; i++) {
      const letter = view.letters[i];
      const face = this.add.graphics();
      const c = this.add.container(tileX(i), BOARD_Y, [face]);
      this.tileLayer.add(c);
      const paint = (color: number) => face.clear().fillStyle(color, 1).fillRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 16);
      if (!letter) {
        paint(FACE_DOWN);
        face.lineStyle(4, 0xffffff, 0.25).strokeRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 16);
        continue;
      }
      const t = text(this, 0, 4, letter, TILE * 0.62, INK, { fontStyle: '700' });
      c.add(t);
      paint(word ? COLORS.correct : 0xffffff);
      if (turning) {
        paint(FACE_DOWN);
        t.setVisible(false);
        this.tweens.add({
          targets: c,
          scaleX: 0,
          duration: 160,
          yoyo: true,
          onYoyo: () => {
            paint(0xffffff);
            t.setVisible(true);
          },
        });
      } else if (word) {
        const x = tileX(placeOf(letter));
        if (!solving) c.setX(x);
        else this.tweens.add({ targets: c, x, duration: 900, ease: 'Cubic.easeInOut' });
      }
    }
  }

  private renderPanels(view: ConundrumHostView) {
    this.panelLayer.removeAll(true);
    this.answerSecs = null;
    const o = this.panelLayer;
    o.add(panel(this, LEFT_X, PANEL_TOP, LEFT_W, PANEL_H));
    o.add(panel(this, RIGHT_X, PANEL_TOP, RIGHT_W, PANEL_H));
    this.renderPlayers(view);
    const buzzer = view.players.find((p) => p.id === view.buzzerId);
    const right = view.answers.filter((a) => a.correct);
    const heading = (s: string) => o.add(text(this, RIGHT_CX, PANEL_TOP + 90, s, 30, COLORS.muted, { fontStyle: '700' }).setLetterSpacing(3));
    const big = (s: string, y: number, color: string) => {
      const t = text(this, RIGHT_CX, y, s, 72, color, { fontStyle: '700' });
      o.add(t.setScale(Math.min(1, (RIGHT_W - 50) / t.width)));
    };

    if (view.phase === 'ready') {
      heading('NINE LETTERS, ONE WORD');
      big('Fingers on', PANEL_TOP + 230, COLORS.text);
      big('buzzers!', PANEL_TOP + 320, COLORS.accent);
    } else if (view.phase === 'buzzed' && buzzer) {
      heading('BUZZED IN');
      big(buzzer.name, PANEL_TOP + 190, buzzer.color);
      this.answerSecs = text(this, RIGHT_CX, PANEL_TOP + 380, '', 190, COLORS.text, { fontStyle: '700' });
      o.add(this.answerSecs);
      o.add(text(this, RIGHT_CX, PANEL_TOP + 520, 'to spell it out', 34, COLORS.muted));
    } else if (view.phase === 'reveal' && view.answer) {
      heading(right.length ? 'SOLVED BY' : 'NOBODY GOT IT');
      if (right.length === 1) {
        big(right[0].name, PANEL_TOP + 180, view.players.find((p) => p.id === right[0].playerId)?.color ?? COLORS.text);
        o.add(text(this, RIGHT_CX, PANEL_TOP + 265, `+${right[0].points}`, 52, COLORS.accent, { fontStyle: '700' }));
      } else if (right.length) {
        big(`${right.length} players`, PANEL_TOP + 200, COLORS.accent);
      } else big(view.answer.word, PANEL_TOP + 200, COLORS.accent);
      const d = view.answer.definition;
      if (d) {
        const y = PANEL_TOP + (right.length === 1 ? 330 : 290);
        o.add(
          text(this, RIGHT_X + 36, y, `${view.answer.word.toLowerCase()} (${d.partOfSpeech}): ${d.text}`, 28, COLORS.muted, { wordWrap: { width: RIGHT_W - 72 }, fontStyle: 'italic' })
            .setOrigin(0, 0)
            .setCrop(0, 0, RIGHT_W - 72, PANEL_TOP + PANEL_H - 30 - y),
        );
      }
    }
  }

  private renderPlayers(view: ConundrumHostView) {
    const o = this.panelLayer;
    const rowH = Math.min(80, (PANEL_H - 40) / Math.max(1, view.players.length));
    view.players.forEach((p, i) => {
      const y = PANEL_TOP + 20 + i * rowH + rowH / 2;
      o.add(text(this, LEFT_X + 36, y, p.name, 36, p.color, { fontStyle: '700' }).setOrigin(0, 0.5));
      let status = view.phase === 'solve' ? 'looking…' : '';
      let color: string = COLORS.muted;
      const answer = view.answers.find((a) => a.playerId === p.id);
      if (answer?.correct) {
        status = `✓ ${answer.text}  (+${answer.points})`;
        color = COLORS.accent;
      } else if (p.reply) {
        status = view.buzzerId === p.id && p.reply === 'thinking' ? 'answering…' : REPLIES[p.reply];
        color = p.reply === 'answered' || view.buzzerId === p.id ? COLORS.accent : COLORS.muted;
      } else if (p.out || answer) {
        status = answer?.text ? `✗ ${answer.text}` : '✗ out';
        color = COLORS.danger;
      }
      o.add(text(this, LEFT_X + LEFT_W - 36, y, status, 34, color, { fontStyle: '700' }).setOrigin(1, 0.5));
    });
  }
}
