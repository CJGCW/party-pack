import Phaser from 'phaser';
import type { ArenaEntry, ArenaHostView } from '../../../shared/arena';
import { WRONG_TURN, type TurnWorld } from '../../../shared/games/wrongTurn';
import { MONSTERS, MONSTER_BY_ID, monsterSvg } from '../../../shared/monsterArt';
import { GOLD, INK, shade } from '../art';
import { ArenaScene } from '../arenaScene';
import { Cast, crewFor } from '../crew';
import { burst, popText } from '../fx';
import { hex, text } from '../theme';

type G = Phaser.GameObjects.Graphics;
const [W, H] = [1500, 935];
/** The same places as the mazes on the phones (see client/play/maze3d.ts). */
const PLACES = [
  { brick: 0xb01216, mortar: 0xded6d2, floor: 0xd89618, wall: 0xced0d6 },
  { brick: 0x48764a, mortar: 0x26342c, floor: 0x7a6854, wall: 0x607080 },
  { brick: 0x5c42a0, mortar: 0x221842, floor: 0x3a808c, wall: 0x463a68 },
];
const [LEFT, RIGHT] = [150, 1390];

/** The TV during Wrong Turn: how far through everyone is, and who's just met a monster. It doesn't show which way anything was. */
export class WrongTurnScene extends ArenaScene<TurnWorld> {
  static readonly KEY = WRONG_TURN.id;
  protected readonly title = 'WRONG TURN';
  protected readonly scoring = 'best';
  protected readonly worldW = W;
  protected readonly worldH = H;
  private cast: Cast | null = null;
  private monsters: Phaser.GameObjects.Image[] = [];
  private names: Phaser.GameObjects.Text[] = [];
  private calls: Phaser.GameObjects.Text | null = null;
  /** Where each of them's drawn: they're flung back to the start, not just put there. */
  private at: number[] = [];
  private caughtAt: number[] = [];
  private flungFrom: number[] = [];
  private drawnAt = 0;

  constructor() {
    super(WrongTurnScene.KEY);
  }

  protected setup() {
    this.cast = null;
    this.monsters = [];
    this.names = [];
    this.calls = null;
    this.at = [];
    for (const m of MONSTERS) {
      const key = `monster-${m.id}`;
      if (this.textures.exists(key)) continue;
      const img = new Image();
      img.onload = () => {
        if (!this.textures.exists(key)) this.textures.addImage(key, img);
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(monsterSvg(m.id, 320))}`;
    }
  }

  protected statusText(p: ArenaEntry) {
    const w = this.curr?.world;
    const r = w?.runners.find((o) => o.playerId === p.playerId);
    if (!r || !w) return '';
    return r.outMs !== null ? `${(r.outMs / 1000).toFixed(1)}s` : `${r.best} of ${w.junctions}`;
  }

  private rows(n: number) {
    const tall = Math.min(300, (H - 30) / n);
    const top = (H - tall * n) / 2;
    return { tall, y: (i: number) => top + i * tall };
  }

  /** Where junction `j` is across the TV (the way out's past the last). */
  private doorX(j: number, junctions: number) {
    return LEFT + ((RIGHT - LEFT) * (j + 1)) / (junctions + 1);
  }

  protected drawStatic(g: G, view: ArenaHostView<TurnWorld>) {
    const { runners, junctions } = view.world;
    const place = PLACES[(view.puzzleNumber - 1) % PLACES.length];
    const { tall, y } = this.rows(runners.length);
    this.at = runners.map(() => LEFT);
    this.caughtAt = runners.map(() => -1e9);
    this.flungFrom = runners.map(() => LEFT);
    if (!this.cast) {
      this.names = Array.from({ length: 8 }, () => text(this, 0, 0, '', 26, '#ffffff', { fontStyle: '700' }).setOrigin(0, 0));
      this.worldLayer.add(this.names);
      this.cast = new Cast(this, this.worldLayer, 200);
      this.monsters = Array.from({ length: 8 }, () => this.add.image(0, 0, '__DEFAULT').setVisible(false).setOrigin(0.5, 1));
      this.calls = text(this, W / 2, 0, '', 64, '#ffd166', { fontStyle: '700' }).setOrigin(0.5, 0).setVisible(false);
      this.worldLayer.add([...this.monsters, this.calls]);
    }
    runners.forEach((r, i) => this.cast?.ready(crewFor(i, hex(r.color)), 'scared'));
    this.names.forEach((n, i) => {
      const r = runners[i];
      n.setVisible(!!r);
      if (r) n.setText(r.name).setColor(r.color).setPosition(24, y(i) + 12);
    });

    g.fillStyle(INK, 1).fillRect(0, 0, W, H);
    runners.forEach((r, i) => {
      const top = y(i) + 4;
      const h = tall - 8;
      const floor = h * 0.2;
      const wallH = h - floor;
      // A corridor: a brick wall, and the floor in front of it.
      g.fillStyle(place.mortar, 1).fillRect(0, top, W, wallH);
      const bh = Math.max(14, wallH / 7);
      const bw = bh * 2.3;
      for (let row = 0; row * bh < wallH; row++) {
        for (let x = -((row % 2) * bw) / 2; x < W; x += bw) {
          const [x0, x1] = [Math.max(0, x + 2), Math.min(W, x + bw - 2)];
          const y1 = Math.min(wallH, (row + 1) * bh - 2);
          if (x1 <= x0 || y1 <= row * bh + 2) continue;
          const c = shade(place.brick, (((row * 7 + Math.floor(x / bw) * 13) % 5) - 2) * 0.05 - 0.22);
          g.fillStyle(c, 1).fillRect(x0, top + row * bh + 2, x1 - x0, y1 - row * bh - 2);
        }
      }
      g.fillStyle(0x000000, 0.28).fillRect(0, top, W, wallH * 0.16);
      g.fillStyle(place.floor, 1).fillRect(0, top + wallH, W, floor);
      g.fillStyle(0x000000, 0.25).fillRect(0, top + wallH, W, floor * 0.22);
      g.fillStyle(hex(r.color), 1).fillRect(0, top, 10, h);
      g.fillStyle(INK, 0.72).fillRoundedRect(14, top + 4, Math.min(230, 30 + r.name.length * 17), 36, 10);
      // A dark way through at each junction, and the light at the end.
      const doorH = wallH * 0.84;
      const doorW = Math.min(110, doorH * 0.62);
      for (let j = 0; j <= junctions; j++) {
        const x = this.doorX(j, junctions);
        const last = j === junctions;
        const arch = (w: number, dh: number, c: number, a = 1) => {
          g.fillStyle(c, a).fillRoundedRect(x - w / 2, top + wallH - dh, w, dh, { tl: w / 2, tr: w / 2, bl: 0, br: 0 });
        };
        if (last) arch(doorW + 60, doorH + 24, GOLD, 0.2);
        arch(doorW + 16, doorH + 8, last ? GOLD : shade(place.wall, -0.25));
        arch(doorW, doorH, last ? 0xfff6cc : 0x0c0818);
      }
    });
  }

  protected onUpdate(prev: TurnWorld, next: TurnWorld) {
    const { tall, y } = this.rows(next.runners.length);
    next.runners.forEach((r, i) => {
      const was = prev.runners[i];
      if (!was) return;
      const x = this.at[i] ?? LEFT;
      if (r.doing === 'caught' && was.doing !== 'caught') {
        this.caughtAt[i] = performance.now();
        const p = this.screenOf(Math.max(260, x), y(i) + tall * 0.3);
        popText(this, p.x, p.y, `${MONSTER_BY_ID[r.monster!].name}!`, '#ffd166', Math.min(58, tall * 0.3));
      }
      if (r.doing !== 'caught' && was.doing === 'caught') this.flungFrom[i] = x;
      if (r.outMs !== null && was.outMs === null) {
        const p = this.screenOf(RIGHT, y(i) + tall * 0.5);
        burst(this, p.x, p.y, GOLD, 40);
        burst(this, p.x, p.y, hex(r.color), 30);
      }
    });
  }

  protected drawWorld(g: G, _prev: TurnWorld, curr: TurnWorld, _t: number, time: number) {
    const cast = this.cast;
    if (!cast) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.drawnAt) / 1000);
    this.drawnAt = now;
    const { tall, y } = this.rows(curr.runners.length);
    cast.begin();
    this.monsters.forEach((m) => m.setVisible(false));
    curr.runners.forEach((r, i) => {
      const from = r.junction === 0 ? LEFT - 60 : this.doorX(r.junction - 1, curr.junctions);
      const to = this.doorX(r.junction, curr.junctions);
      const goal = r.outMs !== null ? RIGHT : from + (to - from) * r.along;
      const x = this.at[i] ?? goal;
      const gap = goal - x;
      // Back to the start at a run (and head over heels); otherwise close behind where they are.
      const back = gap < -80 && r.doing !== 'caught';
      this.at[i] = back ? x - Math.min(-gap, 2600 * dt) : x + gap * (1 - Math.exp(-dt * 14));
      const floorY = y(i) + tall - 4 - (tall - 8) * 0.07;
      const size = tall * 0.6;
      const caught = r.doing === 'caught';
      const step = r.doing === 'run' && !back ? Math.abs(Math.sin(time / 75 + i)) * size * 0.07 : 0;
      g.fillStyle(0x000000, 0.3).fillEllipse(this.at[i], floorY, size * 0.6, size * 0.13);
      cast.put(`r${i}`, crewFor(i, hex(r.color)), this.at[i], floorY - step - (back ? size * 0.2 : 0), size, {
        lean: back ? -time / 60 : caught ? Math.sin(time / 30) * 0.1 : r.doing === 'run' ? Math.sin(time / 75 + i) * 0.07 : 0,
        look: caught ? 'scared' : undefined,
        alpha: r.outMs !== null ? 0.9 : 1,
      });
      if (r.doing === 'wait') {
        const q = size * 0.16;
        g.fillStyle(0xffffff, 0.9);
        for (let k = 0; k < 3; k++) g.fillCircle(this.at[i] + (k - 1) * q * 1.3, floorY - size * 1.12 - (Math.floor(time / 250) % 3 === k ? 5 : 0), q * 0.4);
      }
      const m = this.monsters[i];
      if (caught && r.monster && this.textures.exists(`monster-${r.monster}`)) {
        const k = Math.min(1, (now - this.caughtAt[i]) / 220);
        const big = tall * 0.86 * (0.5 + 0.5 * k) * (1 + Math.sin(time / 50) * 0.03);
        m.setTexture(`monster-${r.monster}`).setVisible(true).setDisplaySize(big, big).setPosition(this.at[i] + size * 0.62, floorY).setRotation(Math.sin(time / 60) * 0.07);
      }
    });
    cast.end();
    const left = curr.lastCallMs;
    this.calls?.setVisible(left !== null && left > 0);
    if (left !== null) this.calls?.setText(`${Math.ceil(left / 1000)} seconds left!`);
  }
}
