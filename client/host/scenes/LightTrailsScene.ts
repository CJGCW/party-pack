import Phaser from 'phaser';
import type { ArenaEntry, ArenaHostView } from '../../../shared/arena';
import { GRID_H, GRID_W, STEP, type RiderView, type TrailsWorld } from '../../../shared/games/lightTrails';
import { DANGER, FIRE, GOLD, SKY, ball, glow, gridFloor } from '../art';
import { ArenaScene } from '../arenaScene';
import { burst, shockwave } from '../fx';
import { hex } from '../theme';

/** A grid cell is this many world units. */
const CELL = 16;

type Cell = [number, number];

/** A rider's trail in cells, right up to its head (part way into the next cell, while boosting). */
function pathOf(r: RiderView): Cell[] {
  const path: Cell[] = [];
  for (let i = 0; i < r.trail.length; i += 2) path.push([r.trail[i], r.trail[i + 1]]);
  const [x, y] = path[path.length - 1];
  const [dx, dy] = STEP[r.dir];
  if (r.ahead && r.alive) path[path.length - 1] = [x + dx * r.ahead, y + dy * r.ahead];
  return path;
}

const lengthOf = (path: Cell[]) => path.reduce((sum, [x, y], i) => (i ? sum + Math.abs(x - path[i - 1][0]) + Math.abs(y - path[i - 1][1]) : 0), 0);

/** The path with its last `cut` cells taken off, following it back round any corners. */
function trimmed(path: Cell[], cut: number): Cell[] {
  const out = path.slice();
  while (cut > 0 && out.length > 1) {
    const [x, y] = out[out.length - 1];
    const [px, py] = out[out.length - 2];
    const d = Math.abs(x - px) + Math.abs(y - py);
    if (d > cut) {
      out[out.length - 1] = [x + ((px - x) * cut) / d, y + ((py - y) * cut) / d];
      break;
    }
    out.pop();
    cut -= d;
  }
  return out;
}

/** The last `length` cells of the path. */
function tailOf(path: Cell[], length: number): Cell[] {
  const rest = trimmed(path, length);
  return [rest[rest.length - 1], ...path.slice(rest.length - 1)];
}

/** The TV during Light Trails: the arena, everyone's trails glowing, and the walls closing in late on. */
export class LightTrailsScene extends ArenaScene<TrailsWorld> {
  static readonly KEY = 'light-trails';
  protected readonly title = 'LIGHT TRAILS';
  protected readonly scoring = 'survival';
  protected readonly worldW = GRID_W * CELL;
  protected readonly worldH = GRID_H * CELL;

  constructor() {
    super(LightTrailsScene.KEY);
  }

  /** Whether they've still got their boost, by their name. */
  protected statusText(p: ArenaEntry) {
    const boost = this.curr?.world.riders.find((r) => r.playerId === p.playerId)?.boost;
    return p.endedAtMs === null && boost === 'ready' ? '⚡ in' : super.statusText(p);
  }

  /** A dark floor with a faint grid. */
  protected drawStatic(g: Phaser.GameObjects.Graphics, _view: ArenaHostView<TrailsWorld>) {
    gridFloor(g, this.worldW, this.worldH, CELL * 2, 5);
  }

  /** A crash goes off where the rider was. */
  protected onUpdate(prev: TrailsWorld, next: TrailsWorld) {
    for (const r of next.riders) {
      if (r.boost === 'on' && prev.riders.find((o) => o.playerId === r.playerId)?.boost === 'ready') {
        const from = this.screenOf((r.trail[r.trail.length - 2] + 0.5) * CELL, (r.trail[r.trail.length - 1] + 0.5) * CELL);
        shockwave(this, from.x, from.y, GOLD, 110);
        burst(this, from.x, from.y, FIRE, 18);
      }
      if (r.alive || !prev.riders.find((o) => o.playerId === r.playerId)?.alive) continue;
      const n = r.trail.length;
      const at = this.screenOf((r.trail[n - 2] + 0.5) * CELL, (r.trail[n - 1] + 0.5) * CELL);
      burst(this, at.x, at.y, hex(r.color), 44);
      shockwave(this, at.x, at.y, hex(r.color), 130);
    }
  }

  protected drawWorld(g: Phaser.GameObjects.Graphics, prev: TrailsWorld, curr: TrailsWorld, t: number, time: number) {
    // The walls, where they've closed in to.
    if (curr.inset > 0) {
      const w = curr.inset * CELL;
      g.fillStyle(DANGER, 0.35 + 0.15 * Math.sin(time / 150));
      g.fillRect(0, 0, this.worldW, w).fillRect(0, this.worldH - w, this.worldW, w).fillRect(0, 0, w, this.worldH).fillRect(this.worldW - w, 0, w, this.worldH);
    }
    g.lineStyle(6, curr.inset > 0 ? DANGER : SKY, 0.7).strokeRect(curr.inset * CELL, curr.inset * CELL, this.worldW - 2 * curr.inset * CELL, this.worldH - 2 * curr.inset * CELL);

    for (const r of curr.riders) {
      const color = hex(r.color);
      const was = prev.riders.find((o) => o.playerId === r.playerId);
      // The head moves smoothly along its path, from how far it had got to how far it has.
      const path = pathOf(r);
      const moved = r.alive && was ? lengthOf(path) - lengthOf(pathOf(was)) : 0;
      const shown = moved > 0 && moved <= 4 ? trimmed(path, moved * (1 - t)) : path;
      const [hx, hy] = shown[shown.length - 1];
      const pts = shown.map(([x, y]) => new Phaser.Math.Vector2((x + 0.5) * CELL, (y + 0.5) * CELL));
      const alpha = r.alive ? 1 : 0.35;
      g.lineStyle(CELL * 1.6, color, 0.22 * alpha).strokePoints(pts, false);
      g.lineStyle(CELL * 0.8, color, alpha).strokePoints(pts, false);
      g.lineStyle(CELL * 0.25, 0xffffff, 0.6 * alpha).strokePoints(pts, false);
      if (!r.alive) continue;
      // The cycle: a bright head, pointing the way it's going.
      const before = shown[shown.length - 2];
      const [dx, dy] = before && (before[0] !== hx || before[1] !== hy) ? [Math.sign(hx - before[0]), Math.sign(hy - before[1])] : STEP[r.dir];
      const cx = (hx + 0.5) * CELL;
      const cy = (hy + 0.5) * CELL;
      if (r.boost === 'on') {
        // Flames out of the back, and a hot streak down its trail.
        const hot = shown.length > 1 ? tailOf(shown, 9) : [];
        g.lineStyle(CELL * 1.1, FIRE, 0.75).strokePoints(hot.map(([x, y]) => new Phaser.Math.Vector2((x + 0.5) * CELL, (y + 0.5) * CELL)), false);
        const lick = 4.6 + Math.sin(time / 24) * 1.2;
        for (const [k, c] of [[1, FIRE], [0.62, GOLD]] as const) {
          g.fillStyle(c, 0.95).fillTriangle(cx - dx * CELL * lick * k, cy - dy * CELL * lick * k, cx - dy * CELL * k, cy + dx * CELL * k, cx + dy * CELL * k, cy - dx * CELL * k);
        }
        glow(g, cx, cy, CELL * 6, GOLD);
      }
      glow(g, cx, cy, CELL * 3.4, color);
      g.fillStyle(color, 1).fillTriangle(cx + dx * CELL * 1.6, cy + dy * CELL * 1.6, cx - dy * CELL * 0.9, cy + dx * CELL * 0.9, cx + dy * CELL * 0.9, cy - dx * CELL * 0.9);
      ball(g, cx, cy, CELL * 0.72, 0xffffff);
    }
  }
}
