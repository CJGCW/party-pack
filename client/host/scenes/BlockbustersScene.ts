import Phaser from 'phaser';
import { GOLD_COLS, GOLD_ROWS, WINS_NEEDED, frameCells, hexCentre, initialsScale, type BlockbustersHostView, type GoldView, type Team } from '../../../shared/games/blockbusters';
import { listen, net } from '../net';
import { showRoundScores } from '../roundScores';
import { sound } from '../sound/effects';
import { COLORS, WIDTH, addBackdrop, burstConfetti, hex, text } from '../theme';

// The teams' ids are still 'red' and 'white'; this is how they look and what they're called.
const RED = 0xf472d0;
const WHITE = 0x5ec8f2;
/** Gold Rush. */
const GOLD = 0xffc93c;
const GOLD_TEXT = '#ffc93c';
const SPENT = '#5d5493';
/** The last of Gold Rush's clock ticks. */
const GOLD_LOW_SECS = 10;
const TEAM_TEXT: Record<Team, string> = { red: '#f472d0', white: '#5ec8f2' };
const INK = '#140f2e';
/** The board's frame and the lines between hexagons. */
const FRAME = 0x0b0820;
const TEAM_NAME: Record<Team, string> = { red: 'PINK', white: 'BLUE' };
/** The board fills this box on the left of the screen. */
const BOARD_BOX = { x: 70, y: 150, w: 980, h: 840 };
const SIDE_X = 1130;
const SIDE_W = 720;

/** A board to draw: the teams', or Gold Rush's. */
interface Board {
  cols: number;
  rows: number;
  cells: { letter: string; /** Null while it's still to be won. */ fill: number | null; ink: string }[];
  /** The bands above and below, and down the sides. */
  ends: number;
  sides: number;
  current: number | null;
  path: number[];
  picking: boolean;
  /** The current one pulses. */
  asking: boolean;
}

/**
 * The TV during Blockbusters: the hexagon board with each team's edges, the letter and question
 * in play, who's buzzed in, and the two teams.
 */
export class BlockbustersScene extends Phaser.Scene {
  static readonly KEY = 'blockbusters';

  private view: BlockbustersHostView | null = null;
  private phaseEndsAt = 0;
  private headerText!: Phaser.GameObjects.Text;
  private pinkScore!: Phaser.GameObjects.Text;
  private blueScore!: Phaser.GameObjects.Text;
  private goldSecs = 0;
  private timerText!: Phaser.GameObjects.Text;
  private board!: Phaser.GameObjects.Container;
  private side!: Phaser.GameObjects.Container;
  private overlay!: Phaser.GameObjects.Container;
  /** Clips the frame's ring of hexagons to the frame (remade with the board). */
  private frameMask: Phaser.GameObjects.Graphics | null = null;
  /** The question in the side card, typed out while it's being read. */
  private questionText: Phaser.GameObjects.Text | null = null;
  private viewAt = 0;

  constructor() {
    super(BlockbustersScene.KEY);
  }

  create() {
    this.view = null;
    addBackdrop(this, { blobs: false });
    text(this, 80, 64, 'BLOCKBUSTERS', 30, COLORS.accent, { fontStyle: '700' }).setOrigin(0, 0.5).setLetterSpacing(6);
    this.headerText = text(this, WIDTH - 190, 64, '', 24, COLORS.muted).setOrigin(1, 0.5);
    // The match, in the middle.
    this.pinkScore = text(this, WIDTH / 2 - 40, 64, '', 60, TEAM_TEXT.red, { fontStyle: '700' }).setOrigin(1, 0.5);
    text(this, WIDTH / 2, 64, '–', 60, COLORS.text, { fontStyle: '700' });
    this.blueScore = text(this, WIDTH / 2 + 40, 64, '', 60, TEAM_TEXT.white, { fontStyle: '700' }).setOrigin(0, 0.5);
    this.timerText = text(this, WIDTH - 80, 64, '', 56, COLORS.text, { fontStyle: '700' }).setOrigin(1, 0.5);
    this.board = this.add.container(0, 0);
    this.side = this.add.container(0, 0);
    this.overlay = this.add.container(0, 0).setDepth(50);

    listen(this, 'gameView', (v: BlockbustersHostView) => this.applyView(v));
    if (net.gameView) {
      try {
        this.applyView(net.gameView as BlockbustersHostView);
      } catch (err) {
        console.error(`[${this.scene.key}] couldn't show the current view:`, err);
      }
    }
  }

  update() {
    const v = this.view;
    const timed = v && ['pick', 'question', 'answer', 'goldOffer', 'goldRush'].includes(v.phase);
    const secs = Math.max(0, Math.ceil((this.phaseEndsAt - performance.now()) / 1000));
    this.timerText.setText(timed ? String(secs) : '').setColor(secs <= (v?.phase === 'goldRush' ? GOLD_LOW_SECS : 3) ? COLORS.danger : COLORS.text);
    if (v?.phase === 'goldRush' && secs !== this.goldSecs) {
      this.goldSecs = secs;
      if (secs > 0 && secs <= GOLD_LOW_SECS) sound('goldTick', { k: secs <= 3 ? 1.25 : 1 });
    }
    if (v?.question && this.questionText?.active) this.questionText.setText(v.question.slice(0, this.readSoFar(v)));
  }

  /** Characters of the question read out, carrying on locally while it's being read. */
  private readSoFar(v: BlockbustersHostView) {
    if (!v.question) return 0;
    return v.reading ? Math.min(v.question.length, v.revealed + Math.floor((performance.now() - this.viewAt) / v.charMs)) : v.revealed;
  }

  private applyView(view: BlockbustersHostView) {
    const was = this.view;
    this.view = view;
    this.viewAt = performance.now();
    this.phaseEndsAt = performance.now() + view.msLeft;
    this.headerText.setText(view.gold ? 'Gold Rush' : `Game ${view.board}, first to ${WINS_NEEDED}  ·  ${view.topic}`);
    this.pinkScore.setText(`PINK  ${view.wins.red}`);
    this.blueScore.setText(`${view.wins.white}  BLUE`);
    this.renderBoard(boardOf(view));
    this.renderSide(view);
    if (view.gold?.result === 'won' && was?.gold && !was.gold.result) {
      burstConfetti(this, BOARD_BOX.x + BOARD_BOX.w / 2, BOARD_BOX.y + BOARD_BOX.h / 2, 120);
    }
    this.overlay.removeAll(true);
    if (view.phase === 'gameEnd') {
      showRoundScores(this, this.overlay, view.players.filter((p) => p.team).map((p) => ({ name: p.name, color: p.color, points: p.gamePoints })));
    }
  }

  /** Flat-topped hexagons in columns, odd columns half a hexagon lower, as on the show. */
  private renderBoard(board: Board) {
    // The current hexagon pulses; stop it before redrawing (round scores add theirs afterwards).
    this.tweens.killAll();
    this.board.removeAll(true);
    // The hexagons sit in a frame, as on the show: a ring of red hexagons above and below and
    // white ones down the sides, clipped to the frame, so the bands follow the hexagons' edges.
    // Between the board's own hexagons the lines are dark.
    const padRatio = 0.42;
    const frame = 14;
    const r = Math.min(
      (BOARD_BOX.w - frame * 2) / (1.5 * board.cols + 0.5 + padRatio * 2),
      (BOARD_BOX.h - frame * 2) / (Math.sqrt(3) * (board.rows + 0.5) + padRatio * 2),
    );
    const pad = r * padRatio;
    const hexH = Math.sqrt(3) * r;
    const w = r * (1.5 * board.cols + 0.5);
    const hgt = hexH * (board.rows + 0.5);
    const left = BOARD_BOX.x + (BOARD_BOX.w - w) / 2;
    const top = BOARD_BOX.y + (BOARD_BOX.h - hgt) / 2;
    const x0 = left - pad;
    const y0 = top - pad;
    const x1 = left + w + pad;
    const y1 = top + hgt + pad;
    const V = Phaser.Math.Vector2;

    const g = this.add.graphics();
    g.fillStyle(FRAME, 1);
    g.fillRoundedRect(x0 - frame, y0 - frame, x1 - x0 + frame * 2, y1 - y0 + frame * 2, 18);
    this.board.add(g);
    const hexPoints = (cx: number, cy: number, scale: number) =>
      Array.from({ length: 6 }, (_, k) => new V(cx + r * scale * Math.cos((Math.PI / 3) * k), cy + r * scale * Math.sin((Math.PI / 3) * k)));
    const at = (col: number, row: number) => {
      const { x, y } = hexCentre(col, row, r);
      return { cx: left + x, cy: top + y };
    };
    const centre = (i: number) => at(i % board.cols, Math.floor(i / board.cols));

    this.frameMask?.destroy();
    this.frameMask = this.make.graphics({}, false);
    this.frameMask.fillRect(x0, y0, x1 - x0, y1 - y0);
    const ring = this.add.graphics();
    for (const cell of frameCells(board.cols, board.rows)) {
      const { cx, cy } = at(cell.col, cell.row);
      ring.fillStyle(cell.team === 'red' ? board.ends : board.sides, 1);
      ring.fillPoints(hexPoints(cx, cy, 1.02), true);
    }
    ring.setMask(this.frameMask.createGeometryMask());
    this.board.add(ring);
    // A dark full-size hexagon behind each cell: the lines between hexagons.
    const back = this.add.graphics();
    back.fillStyle(FRAME, 1);
    board.cells.forEach((_, i) => {
      const { cx, cy } = centre(i);
      back.fillPoints(hexPoints(cx, cy, 1.02), true);
    });
    this.board.add(back);

    board.cells.forEach((hx, i) => {
      const { cx, cy } = centre(i);
      const current = i === board.current && hx.fill === null;
      const onPath = board.path.includes(i);
      const fill = hx.fill ?? (current ? hex(COLORS.accent) : COLORS.panelLight);
      const shape = this.add.graphics();
      const points = hexPoints(cx, cy, 0.9);
      shape.fillStyle(fill, 1);
      shape.fillPoints(points, true);
      if (onPath || (board.picking && hx.fill === null)) {
        shape.lineStyle(onPath ? 8 : 3, onPath ? 0xffffff : 0x7d70d8, 1);
        shape.strokePoints(points, true);
      }
      this.board.add(shape);
      const letterColor = hx.fill !== null ? hx.ink : current ? INK : COLORS.accent;
      this.board.add(text(this, cx, cy, hx.letter, r * initialsScale(hx.letter), letterColor, { fontStyle: '700' }));
      if (current && board.asking) {
        this.tweens.add({ targets: shape, alpha: 0.6, duration: 450, yoyo: true, repeat: -1 });
      }
    });
  }

  /** The side card in Gold Rush: the offer, the clue, or how it went. */
  private renderGold(view: BlockbustersHostView, g: GoldView, mid: number, y: number, cardH: number) {
    const add = (s: string, dy: number, size: number, color: string) => {
      const t = text(this, mid, y + dy, s, size, color, { fontStyle: '700', align: 'center', wordWrap: { width: SIDE_W - 60 } });
      this.side.add(t);
      return t;
    };
    if (view.phase === 'goldOffer') {
      add('GOLD RUSH', 62, 64, GOLD_TEXT).setLetterSpacing(6);
      add('Double or nothing!', 128, 36, COLORS.text);
      add(`Play for ${g.play}, or keep ${g.keep}`, 205, 46, GOLD_TEXT);
      add(`Get across in 60 seconds and everyone on ${TEAM_NAME[g.team]} gets ${g.play} tickets. If not, they all get nothing from this match.`, 292, 28, COLORS.muted);
      add(`${g.player.name} is deciding…`, cardH - 45, 32, TEAM_TEXT[g.team]);
    } else if (g.result) {
      const won = g.result === 'won';
      add(won ? 'ACROSS!' : g.result === 'time' ? 'OUT OF TIME' : 'NO WAY ACROSS', 130, 72, won ? GOLD_TEXT : COLORS.danger);
      add(won ? `${g.play} tickets each for ${TEAM_NAME[g.team]}!` : `${TEAM_NAME[g.team]} get nothing from this match.`, 240, 38, COLORS.text);
      if (g.last) add(`${g.last.right ? '✓' : '✗'} ${g.last.answer}`, cardH - 70, 30, g.last.right ? GOLD_TEXT : COLORS.muted);
    } else if (view.phase === 'goldRush') {
      if (g.current !== null) {
        add(g.hexes[g.current].letter, 70, 72, GOLD_TEXT);
        add(g.clue ?? '', 200, 42, COLORS.text);
      } else {
        add(g.player.name, 110, 64, TEAM_TEXT[g.team]);
        add('Pick a hexagon!', 200, 40, COLORS.text);
      }
      if (g.last) add(`${g.last.right ? '✓' : '✗'} ${g.hexes[g.last.index].letter}: ${g.last.answer}`, cardH - 50, 30, g.last.right ? GOLD_TEXT : COLORS.danger);
    } else {
      // The scores are over the top.
      add('GOLD RUSH', 200, 64, GOLD_TEXT);
    }
  }

  private renderSide(view: BlockbustersHostView) {
    this.side.removeAll(true);
    this.questionText = null;
    const letter = view.current !== null ? view.hexes[view.current].letter : null;
    const add = (o: Phaser.GameObjects.GameObject) => this.side.add(o);
    let y = 170;

    // What's happening now.
    const cardH = 430;
    const g = this.add.graphics();
    g.fillStyle(COLORS.panel, 1);
    g.fillRoundedRect(SIDE_X, y, SIDE_W, cardH, 24);
    add(g);
    const mid = SIDE_X + SIDE_W / 2;
    if (view.gold) {
      this.renderGold(view, view.gold, mid, y, cardH);
    } else if (view.phase === 'pick') {
      const color = TEAM_TEXT[view.control];
      add(text(this, mid, y + 150, `${TEAM_NAME[view.control]}`, 72, color, { fontStyle: '700' }).setLetterSpacing(6));
      add(text(this, mid, y + 240, 'is choosing a letter', 36, COLORS.text, { fontStyle: '700' }));
      add(text(this, mid, y + 300, view.control === 'red' ? 'Pink links top to bottom' : 'Blue links left to right', 28, COLORS.muted));
    } else if (view.phase === 'boardEnd') {
      const color = view.winner ? TEAM_TEXT[view.winner] : COLORS.muted;
      add(text(this, mid, y + 170, view.winner ? `${TEAM_NAME[view.winner]} WINS` : 'NO WINNER', 72, color, { fontStyle: '700' }).setLetterSpacing(4));
      add(text(this, mid, y + 260, view.winner ? (view.wins[view.winner] >= WINS_NEEDED ? 'the match!' : `game ${view.board}!`) : 'The board is full.', 36, COLORS.text, { fontStyle: '700' }));
    } else if (letter) {
      add(text(this, mid, y + 60, `"${letter}"`, 56, COLORS.accent, { fontStyle: '700' }));
      // Anchored at the top so the text grows downward as it's read.
      this.questionText = text(this, mid, y + 120, view.question?.slice(0, this.readSoFar(view)) ?? '', 36, COLORS.text, {
        fontStyle: '700',
        align: 'center',
        wordWrap: { width: SIDE_W - 60 },
      }).setOrigin(0.5, 0);
      add(this.questionText);
      let status = '';
      let statusColor: string = COLORS.muted;
      if (view.phase === 'question') {
        status = view.lockedOut.length ? `${TEAM_NAME[view.lockedOut[0] === 'red' ? 'white' : 'red']}, it's yours to buzz` : 'Buzz in on your phone!';
      } else if (view.phase === 'answer' && view.buzzer) {
        status = `${view.buzzer.name} (${TEAM_NAME[view.buzzer.team]}) is answering…`;
        statusColor = COLORS.accent;
      } else if (view.phase === 'result') {
        if (!view.buzzer) status = `Nobody got it: ${view.answer}`;
        else if (view.correct) {
          status = `${view.buzzer.name}: "${view.guess}"  ✓  ${view.answer}`;
          statusColor = COLORS.accent;
        } else {
          status = view.guess ? `${view.buzzer.name}: "${view.guess}"  ✗` : `${view.buzzer.name} ran out of time`;
          statusColor = COLORS.danger;
        }
      }
      add(text(this, mid, y + cardH - 50, status, 30, statusColor, { fontStyle: '700', align: 'center', wordWrap: { width: SIDE_W - 60 } }));
    }
    y += cardH + 30;

    // The teams.
    for (const team of ['red', 'white'] as Team[]) {
      const members = view.players.filter((p) => p.team === team);
      const h = 150;
      const box = this.add.graphics();
      box.fillStyle(team === 'red' ? RED : WHITE, team === view.control && view.phase === 'pick' ? 1 : 0.85);
      box.fillRoundedRect(SIDE_X, y, SIDE_W, h, 20);
      add(box);
      add(text(this, SIDE_X + 30, y + 36, `${TEAM_NAME[team]}  ·  ${view.wins[team]} game${view.wins[team] === 1 ? '' : 's'}`, 30, INK, { fontStyle: '700' }).setOrigin(0, 0.5));
      add(
        text(this, SIDE_X + 30, y + 100, members.map((m) => m.name).join('   ') || '—', 34, INK, { fontStyle: '700', wordWrap: { width: SIDE_W - 60 } }).setOrigin(0, 0.5),
      );
      y += h + 20;
    }
  }
}

function boardOf(view: BlockbustersHostView): Board {
  if (view.gold?.hexes.length) {
    const g = view.gold;
    return {
      cols: GOLD_COLS,
      rows: GOLD_ROWS,
      cells: g.hexes.map((h) => ({ letter: h.letter, fill: h.state === 'gold' ? GOLD : h.state === 'black' ? FRAME : null, ink: h.state === 'gold' ? INK : SPENT })),
      ends: COLORS.empty,
      sides: GOLD,
      current: g.current,
      path: g.path,
      picking: view.phase === 'goldRush' && g.current === null,
      asking: true,
    };
  }
  return {
    cols: view.cols,
    rows: view.rows,
    cells: view.hexes.map((h) => ({ letter: h.letter, fill: h.owner === 'red' ? RED : h.owner === 'white' ? WHITE : null, ink: INK })),
    ends: RED,
    sides: WHITE,
    current: view.current,
    path: view.winningPath,
    picking: view.phase === 'pick',
    asking: view.phase !== 'pick',
  };
}
