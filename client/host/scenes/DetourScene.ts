import Phaser from 'phaser';
import type { BoardView } from '../../../shared/boards';
import { BOARD_H, BOARD_W, BOTTOM, CHUTES, STAGE_PARCELS, TOP, WAIT_MS, along, chuteX, parcelsFor, routeFor, stageFor, type DetourState, type Parcel, type Stage } from '../../../shared/games/detour';
import { STAMP_COLORS, STAMP_SHAPES } from '../../detourArt';
import { DANGER, GOLD, INK, block } from '../art';
import { BoardsScene, type BoardSlot } from '../boardsScene';
import { popText } from '../fx';
import { COLORS, hex, text } from '../theme';

type G = Phaser.GameObjects.Graphics;
type Slot = BoardSlot<DetourState, DetourState>;

const HEAD = 90;
const STEEL = 0x8f98bd;

/** The TV during Detour: everyone's chutes, links and parcels. */
export class DetourScene extends BoardsScene<DetourState> {
  static readonly KEY = 'detour';
  protected readonly title = 'DETOUR';
  protected readonly scoring = 'best' as const;
  protected readonly boardW = BOARD_W;
  protected readonly boardH = BOARD_H + HEAD;
  private labels = new Map<string, Phaser.GameObjects.Text>();
  private startedAt = 0;
  private stages = new Map<string, { plan: Stage; parcels: Parcel[] }>();

  constructor() {
    super(DetourScene.KEY);
  }

  protected setup() {
    this.labels.clear();
    this.stages.clear();
  }

  protected snapshot(board: BoardView<DetourState>) {
    this.startedAt = performance.now() - this.view!.roundMs;
    return board.state;
  }

  protected statusText(board: BoardView<DetourState>) {
    return `${board.boardScore} delivered`;
  }

  protected resultTitle(board: BoardView<DetourState>) {
    return { title: `${board.boardScore} DELIVERED`, good: board.place === 1 && board.boardScore > 0 };
  }

  protected onSnapshot(slot: Slot, prev: DetourState, next: DetourState) {
    const at = this.screenOf(slot, BOARD_W / 2, HEAD + BOTTOM - 60);
    if (next.delivered > prev.delivered) popText(this, at.x, at.y, `+${next.delivered - prev.delivered}`, '#6ee7b7', 40);
    if (next.lost && (next.go !== prev.go || next.stage !== prev.stage)) popText(this, at.x, at.y - 40, 'LOST ONE!', COLORS.danger, 36);
  }

  protected drawStatic(slot: Slot, g: G) {
    g.fillStyle(0xffffff, 0.045);
    for (let i = 0; i < 10; i++) g.fillRect(0, HEAD + i * 100, BOARD_W, 50);
    const label = text(this, BOARD_W / 2, HEAD - 14, '', 28, COLORS.text, { fontStyle: '700' });
    slot.container.add(label);
    this.labels.set(slot.playerId, label);
  }

  private stamp(g: G, n: number, x: number, y: number, r: number) {
    const pts = (k: number) => STAMP_SHAPES[n].map(([px, py]) => new Phaser.Math.Vector2(x + px * k, y + py * k));
    g.lineStyle(7, INK, 1).strokePoints(pts(r), true, true);
    g.fillStyle(hex(STAMP_COLORS[n]), 1).fillPoints(pts(r), true, true);
  }

  private parcel(g: G, n: number, x: number, y: number) {
    block(g, x - 38, y - 38, 76, 76, 0xd9a45f);
    this.stamp(g, n, x, y + 3, 23);
  }

  protected drawBoard(slot: Slot, g: G) {
    const v = this.view;
    if (!v) return;
    const s = slot.curr!.snap;
    const key = `${v.seed}|${s.stage}|${s.go}`;
    let stage = this.stages.get(key);
    if (!stage) {
      if (this.stages.size > 60) this.stages.clear();
      this.stages.set(key, (stage = { plan: stageFor(v.seed, s.stage), parcels: parcelsFor(v.seed, s.stage, s.go) }));
    }
    const { plan, parcels } = stage;
    const ms = v.phase === 'play' ? performance.now() - this.startedAt : 0;
    this.labels.get(slot.playerId)?.setText(`Stage ${s.stage + 1} · ${s.home} of ${STAGE_PARCELS} home`);
    if (s.lost && v.phase === 'play' && ms < s.from - WAIT_MS) g.fillStyle(DANGER, 0.2).fillRect(0, HEAD, BOARD_W, BOARD_H);
    const pipe = (x1: number, y1: number, x2: number, y2: number, w: number, color: number) => {
      g.lineStyle(w, color, 1).lineBetween(x1, y1 + HEAD, x2, y2 + HEAD);
      g.fillStyle(color, 1).fillCircle(x1, y1 + HEAD, w / 2).fillCircle(x2, y2 + HEAD, w / 2);
    };
    for (const [w, edge] of [[30, true], [20, false]] as const) {
      for (let c = 0; c < CHUTES; c++) pipe(chuteX(c), TOP - 24, chuteX(c), BOTTOM + 14, w, edge ? INK : STEEL);
      for (const l of s.links) pipe(chuteX(l.c), l.y1, chuteX(l.c + 1), l.y2, w - 4, edge ? INK : l.at === 0 ? STEEL : GOLD);
    }
    for (let c = 0; c < CHUTES; c++) {
      const x = chuteX(c);
      const y = HEAD + BOTTOM + 74;
      const van = plan.vans[c];
      if (van === null) {
        block(g, x - 44, y - 44, 88, 94, 0x5b5480);
        g.lineStyle(9, DANGER, 1).lineBetween(x - 15, y - 12, x + 15, y + 18).lineBetween(x + 15, y - 12, x - 15, y + 18);
      } else {
        g.fillStyle(INK, 1).fillCircle(x - 36, y + 44, 15).fillCircle(x + 36, y + 44, 15);
        block(g, x - 62, y - 46, 124, 90, 0xf3f0ff);
        this.stamp(g, van, x, y - 5, 28);
      }
    }
    if (v.phase === 'result' || v.phase === 'gameEnd') return;
    for (const p of parcels) {
      if (v.phase !== 'play' || ms < s.from) {
        this.parcel(g, p.stamp, chuteX(p.chute), HEAD + 62);
        continue;
      }
      const route = routeFor(s.links, p.chute, plan.speed, s.from);
      if (ms >= route.downAt) continue;
      const at = along(route, ms);
      this.parcel(g, p.stamp, at.x, at.y + HEAD);
    }
  }
}
