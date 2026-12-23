import Phaser from 'phaser';
import type { BoardView } from '../../../shared/boards';
import { standaloneSvg } from '../../../shared/critterArt';
import type { Traits } from '../../../shared/critters';
import { MOST_MS, crowdFor, clockAt, type SpotState } from '../../../shared/games/crowdSpot';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { burst, popText } from '../fx';
import { COLORS, hex, text } from '../theme';

const W = 420;
const H = 560;
const POSTER = { x: W / 2, y: 272, w: 270, h: 350 };
const LOW_MS = 5_000;

type Slot = BoardSlot<SpotState, SpotState>;
interface Poster {
  paper: Phaser.GameObjects.Container;
  secs: Phaser.GameObjects.Text;
  shown: string;
}

/** The TV during Crowd Spot: a wanted poster for each player (whoever they're looking for), their clock, and how many they've found. */
export class CrowdSpotScene extends BoardsScene<SpotState> {
  static readonly KEY = 'crowd-spot';
  protected readonly title = 'CROWD SPOT';
  protected readonly scoring = 'best' as const;
  protected readonly boardW = W;
  protected readonly boardH = H;
  protected endedBanner = "TIME'S UP!";
  private posters = new Map<string, Poster>();
  private asked = new Set<string>();
  /** performance.now() at the start of the round, as of the last update. */
  private startedAt = 0;

  constructor() {
    super(CrowdSpotScene.KEY);
  }

  protected setup() {
    this.posters.clear();
  }

  protected snapshot(board: BoardView<SpotState>) {
    this.startedAt = performance.now() - this.view!.roundMs;
    return board.state;
  }

  protected statusText(board: BoardView<SpotState>) {
    return `${board.boardScore} found`;
  }

  protected resultTitle(board: BoardView<SpotState>) {
    return { title: `FOUND ${board.boardScore}`, good: board.place === 1 && board.boardScore > 0 };
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    // A brick wall.
    for (let row = 0; row * 40 < H; row++) {
      for (let x = row % 2 ? -45 : 0; x < W; x += 90) g.fillStyle((x + row * 7) % 4 ? 0x33296f : 0x3a2f7c, 1).fillRoundedRect(x + 3, row * 40 + 3, 84, 34, 5);
    }
    const paper = this.add.container(POSTER.x, POSTER.y).setAngle(-2);
    const secs = text(this, W / 2, 492, '', 58, COLORS.text, { fontStyle: '700', stroke: '#140f2e', strokeThickness: 8 });
    slot.container.add([paper, secs]);
    this.posters.set(slot.playerId, { paper, secs, shown: '' });
  }

  /** Calls `then` with a robot's picture once it's ready. */
  private withArt(t: Traits, then: (key: string) => void) {
    const key = `cs-b-${t.join('_')}`;
    if (this.textures.exists(key)) return then(key);
    this.textures.once(Phaser.Textures.Events.ADD_KEY + key, () => this.sys.isActive() && then(key));
    if (this.asked.has(key)) return;
    this.asked.add(key);
    this.textures.addBase64(key, `data:image/svg+xml;base64,${btoa(standaloneSvg('b', t, 384, { shadow: false }))}`);
  }

  private pinUp(p: Poster, found: number) {
    const id = `${this.view!.seed}|${found}`;
    if (p.shown === id) return;
    const first = !p.shown;
    p.shown = id;
    const { w, h } = POSTER;
    p.paper.removeAll(true);
    const sheet = this.add.graphics();
    sheet.fillStyle(0x140f2e, 0.4).fillRoundedRect(-w / 2 + 6, -h / 2 + 9, w, h, 8);
    sheet.fillStyle(0xf3dfb0, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 8).lineStyle(6, 0x8a5a34, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    p.paper.add([sheet, text(this, 0, -h / 2 + 42, 'WANTED', 52, '#5a3416', { fontStyle: '700' })]);
    this.withArt(crowdFor(this.view!.seed, found).cast[0], (key) => {
      if (p.shown === id && p.paper.active) p.paper.add(this.add.image(0, 28, key).setDisplaySize(270, 270));
    });
    if (first) return;
    this.tweens.killTweensOf(p.paper);
    p.paper.setScale(1.35).setAlpha(0);
    this.tweens.add({ targets: p.paper, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
  }

  protected onSnapshot(slot: Slot, prev: SpotState, next: SpotState) {
    const at = this.screenOf(slot, W / 2, 440);
    if (next.found > prev.found) {
      burst(this, at.x, at.y, hex('#4cd37a'), 24);
      popText(this, at.x, at.y, '+5', '#4cd37a', 44);
      // A wrong tap moves the clock's start on too, but with less on it than there'd have been.
    } else if (next.from > prev.from && clockAt(prev, next.from) - next.left > 1_000) popText(this, at.x, at.y, '−10', COLORS.danger, 44);
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, _t: number, time: number) {
    const p = this.posters.get(slot.playerId);
    if (!p || !slot.curr || !this.view) return;
    const s = slot.curr.snap;
    this.pinUp(p, s.found);
    const over = slot.board.endedAtMs !== null || this.view.phase === 'result';
    const left = over ? 0 : clockAt(s, this.view.phase === 'play' ? performance.now() - this.startedAt : 0);
    const low = left <= LOW_MS;
    p.secs.setText(String(Math.ceil(left / 1000))).setColor(low ? COLORS.danger : COLORS.text);
    p.secs.setScale(low && left > 0 ? 1 + 0.08 * Math.sin(time / 90) : 1);
    g.fillStyle(0x140f2e, 1).fillRoundedRect(30, 526, W - 60, 18, 9);
    const w = ((W - 60) * left) / MOST_MS;
    if (w > 1) g.fillStyle(low ? hex(COLORS.danger) : 0x4cd37a, 1).fillRoundedRect(30, 526, w, 18, Math.min(9, w / 2));
  }
}
