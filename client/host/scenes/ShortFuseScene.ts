import Phaser from 'phaser';
import type { BoardView } from '../../../shared/boards';
import { standaloneSvg } from '../../../shared/critterArt';
import { FLASH_MS, FUSE_MS, ROOM_W, YARD_H, YARD_W, arrivalsFor, looksFor, wander, type Arrival, type FuseState, type Kind } from '../../../shared/games/shortFuse';
import { DANGER, GOLD, INK, STONE } from '../art';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { burst, shockwave } from '../fx';
import { text } from '../theme';

type Slot = BoardSlot<FuseState, FuseState>;

const TOP = 70;
const FUR = 0x7d55d6;

interface Yard {
  seed: number;
  layer: Phaser.GameObjects.Container;
  /** Those in the yard, by who they are. */
  here: Map<number, Phaser.GameObjects.Image>;
  counts: Record<Kind, Phaser.GameObjects.Text>;
}

/** The TV during Short Fuse: everyone's yard, how many are home in each room, and the bang. */
export class ShortFuseScene extends BoardsScene<FuseState> {
  static readonly KEY = 'short-fuse';
  protected readonly title = 'SHORT FUSE';
  protected readonly scoring = 'best' as const;
  protected readonly boardW = YARD_W;
  protected readonly boardH = YARD_H + TOP;
  protected endedBanner = 'BANG!';
  private yards = new Map<string, Yard>();
  private arrivals: Arrival[] = [];
  private arrivalsSeed = -1;
  private startedAt = 0;
  private asked = new Set<string>();

  constructor() {
    super(ShortFuseScene.KEY);
  }

  protected setup() {
    this.yards.clear();
    this.arrivalsSeed = -1;
  }

  protected snapshot(board: BoardView<FuseState>) {
    this.startedAt = performance.now() - this.view!.roundMs;
    if (this.view!.seed !== this.arrivalsSeed) {
      this.arrivalsSeed = this.view!.seed;
      this.arrivals = arrivalsFor(this.arrivalsSeed);
      const looks = looksFor(this.arrivalsSeed);
      for (const kind of ['w', 'b'] as const) looks[kind].forEach((t, i) => this.addArt(this.artKey(kind, i), kind, t));
    }
    return board.state;
  }

  /** Each round has its own looks, so its own pictures. */
  private artKey(kind: Kind, look: number) {
    return `sf-${this.arrivalsSeed}-${kind}${look}`;
  }

  private addArt(key: string, kind: Kind, traits: number[]) {
    if (this.asked.has(key)) return;
    // The last round's aren't needed again.
    for (const old of this.asked) {
      if (old.startsWith(`sf-${this.arrivalsSeed}-`)) continue;
      if (this.textures.exists(old)) this.textures.remove(old);
      this.asked.delete(old);
    }
    this.asked.add(key);
    this.textures.addBase64(key, `data:image/svg+xml;base64,${btoa(standaloneSvg(kind, traits, 160))}`);
  }

  protected statusText(board: BoardView<FuseState>) {
    return `${board.boardScore} sorted`;
  }

  protected resultTitle(board: BoardView<FuseState>) {
    return { title: `${board.boardScore} SORTED`, good: board.place === 1 && board.boardScore > 0 };
  }

  protected onSnapshot(slot: Slot, prev: FuseState, next: FuseState) {
    if (next.bang === null || prev.bang !== null) return;
    const at = this.screenOf(slot, YARD_W / 2, TOP + YARD_H / 2);
    burst(this, at.x, at.y, 0xff9f43, 60);
    shockwave(this, at.x, at.y, DANGER, YARD_W * slot.scale * 0.7);
  }

  protected drawStatic(slot: Slot, g: Phaser.GameObjects.Graphics) {
    g.fillStyle(0xe9e1cf, 1).fillRect(0, TOP, YARD_W, YARD_H);
    g.fillStyle(0xded3bb, 1);
    for (let r = 0; r < 11; r++) for (let c = r % 2; c < 4; c += 2) g.fillRect(ROOM_W + c * 85, TOP + r * 96, 85, Math.min(96, YARD_H - r * 96));
    g.fillStyle(FUR, 1).fillRect(0, TOP, ROOM_W, YARD_H).fillStyle(STONE, 1).fillRect(YARD_W - ROOM_W, TOP, ROOM_W, YARD_H);
    g.fillStyle(INK, 1).fillRect(ROOM_W - 6, TOP, 6, YARD_H).fillRect(YARD_W - ROOM_W, TOP, 6, YARD_H).fillRect(0, TOP - 4, YARD_W, 6);
    const layer = this.add.container(0, TOP);
    const count = (x: number) => text(this, x, TOP + YARD_H / 2, '0', 72, '#ffffff', { fontStyle: '700', stroke: '#140f2e', strokeThickness: 12 });
    const counts = { w: count(ROOM_W / 2 - 3), b: count(YARD_W - ROOM_W / 2 + 3) };
    slot.container.add([counts.w, counts.b, layer]);
    this.yards.set(slot.playerId, { seed: this.view!.seed, layer, here: new Map(), counts });
  }

  protected drawBoard(slot: Slot, g: Phaser.GameObjects.Graphics, _t: number, time: number) {
    const yard = this.yards.get(slot.playerId);
    if (!yard || !this.view) return;
    const s = slot.curr!.snap;
    for (const kind of ['w', 'b'] as const) {
      if (yard.counts[kind].text === String(s[kind])) continue;
      yard.counts[kind].setText(String(s[kind])).setScale(1.35);
      this.tweens.killTweensOf(yard.counts[kind]);
      this.tweens.add({ targets: yard.counts[kind], scale: 1, duration: 200 });
    }
    const over = slot.board.endedAtMs !== null || this.view.phase !== 'play';
    const ms = slot.board.endedAtMs ?? (this.view.phase === 'play' ? performance.now() - this.startedAt : 0);
    const here = new Set(this.view.phase === 'play' ? s.waiting : []);
    for (const [id, img] of yard.here) {
      if (here.has(id)) continue;
      yard.here.delete(id);
      // Off into its room.
      const a = this.arrivals[id];
      if (!a || over) img.destroy();
      else this.tweens.add({ targets: img, x: a.kind === 'w' ? ROOM_W / 2 : YARD_W - ROOM_W / 2, alpha: 0, duration: 260, onComplete: () => img.destroy() });
    }
    for (const id of here) {
      const a = this.arrivals[id];
      const key = a && this.artKey(a.kind, a.look);
      if (!a || !this.textures.exists(key)) continue;
      let img = yard.here.get(id);
      if (!img) {
        img = this.add.image(0, 0, key).setDisplaySize(112, 112);
        yard.layer.addAt(img, 0);
        yard.here.set(id, img);
      }
      const p = wander(a, ms - a.at);
      const left = a.at + FUSE_MS - ms;
      img.setPosition(p.x + (left < FLASH_MS && !over ? Math.sin(time / 22) * 4 : 0), p.y);
      if (id === s.bang) {
        g.fillStyle(DANGER, 0.7).fillCircle(p.x, p.y + TOP, 86);
        continue;
      }
      const k = Phaser.Math.Clamp(left / FUSE_MS, 0, 1);
      g.lineStyle(10, left < FLASH_MS ? DANGER : GOLD, 1).beginPath().arc(p.x, p.y + TOP, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k).strokePath();
    }
  }
}
