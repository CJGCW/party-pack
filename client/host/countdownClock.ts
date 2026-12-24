import Phaser from 'phaser';
import { sound } from './sound/effects';
import { COLORS } from './theme';

/** The last few seconds, in red and ticking. */
const LOW_SECS = 5;

/** The big clock on the TV for the 30-second rounds (Longest Word, Numbers Game, Conundrum): a face that fills in as time runs out. */
export class CountdownClock {
  private readonly g: Phaser.GameObjects.Graphics;
  private shownSecs = -1;

  constructor(
    scene: Phaser.Scene,
    private readonly x: number,
    private readonly y: number,
    private readonly r: number,
  ) {
    this.g = scene.add.graphics();
  }

  clear() {
    this.g.clear();
    this.shownSecs = -1;
  }

  draw(leftMs: number, totalMs: number) {
    const { g, x, y, r } = this;
    const secs = Math.ceil(leftMs / 1000);
    if (secs !== this.shownSecs) {
      this.shownSecs = secs;
      if (secs > 0 && secs <= LOW_SECS) sound('hurry');
    }
    const done = 1 - leftMs / Math.max(1, totalMs);
    const start = -Math.PI / 2;
    g.clear();
    g.fillStyle(0xf6f3ff, 1).fillCircle(x, y, r);
    g.fillStyle(secs <= LOW_SECS ? 0xff5d73 : 0x5ec8f2, 1);
    g.slice(x, y, r - 10, start, start + done * Math.PI * 2, false).fillPath();
    g.lineStyle(10, COLORS.panelLight, 1).strokeCircle(x, y, r);
    for (let i = 0; i < 12; i++) {
      const a = start + (i / 12) * Math.PI * 2;
      const r1 = i % 3 === 0 ? r - 40 : r - 25;
      g.lineStyle(i % 3 === 0 ? 8 : 4, 0x140f2e, 1);
      g.lineBetween(x + Math.cos(a) * r1, y + Math.sin(a) * r1, x + Math.cos(a) * (r - 10), y + Math.sin(a) * (r - 10));
    }
    const hand = start + done * Math.PI * 2;
    g.lineStyle(10, 0x140f2e, 1).lineBetween(x, y, x + Math.cos(hand) * (r - 30), y + Math.sin(hand) * (r - 30));
    g.fillStyle(0x140f2e, 1).fillCircle(x, y, 14);
  }
}
