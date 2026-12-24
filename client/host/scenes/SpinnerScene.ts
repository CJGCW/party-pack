import Phaser from 'phaser';
import { DANGER, GOLD, INK, STONE, ball, shade } from '../art';
import { roundOf } from '../../../shared/protocol';
import type { CallState, RoomState, SpinState } from '../../../shared/protocol';
import { listen, net } from '../net';
import { drawNextUp, face } from '../nextUp';
import { sound } from '../sound/effects';
import { COLORS, HEIGHT, WIDTH, addBackdrop, burstConfetti, hex, panel, text } from '../theme';

const CENTER_X = WIDTH / 2;
const CENTER_Y = 590;
const RADIUS = 360;
/** Full turns before slowing to a stop. */
const TURNS = 6;

/** The calls panel, right of the wheel. */
const CALL_X = CENTER_X + RADIUS + 90;
const CALL_W = WIDTH - CALL_X - 40;

const SLICE_COLORS = ['#ff5d73', '#5ec8f2', '#ffd166', '#8b7cf6', '#6ee7b7', '#f472d0', '#ffb347', '#4cc9a0'];

/** Spins a wheel of game slices and lands the arrow on the server's chosen game. */
export class SpinnerScene extends Phaser.Scene {
  static readonly KEY = 'Spinner';

  private wheel: Phaser.GameObjects.Container | null = null;
  private arrow!: Phaser.GameObjects.Container;
  private labels: Phaser.GameObjects.Text[] = [];
  private sliceDeg = 360;
  private lastSlice = -1;
  private spinKey = '';
  private announce!: Phaser.GameObjects.Container;
  /** Everything drawn for the current spin, rebuilt each round. */
  private layer!: Phaser.GameObjects.Container;
  /** Players calling the after-round game, once the wheel stops. */
  private callLayer!: Phaser.GameObjects.Container;
  private callTimer: Phaser.GameObjects.Text | null = null;
  private callEndsAt = 0;
  private callShowTimer: Phaser.Time.TimerEvent | null = null;
  /** The game that's come up, and what's been played on it: over the wheel, once it's been seen to stop. */
  private nextLayer!: Phaser.GameObjects.Container;
  private nextTimer: Phaser.Time.TimerEvent | null = null;
  private nextClock: Phaser.GameObjects.Text | null = null;
  private playedSoFar = 0;

  constructor() {
    super(SpinnerScene.KEY);
  }

  create() {
    this.spinKey = '';
    this.lastSlice = -1;
    this.wheel = null; // the scene object is reused each time the scene starts
    addBackdrop(this);
    this.layer = this.add.container(0, 0);
    this.announce = this.add.container(CENTER_X, CENTER_Y).setDepth(30);
    this.callLayer = this.add.container(0, 0).setDepth(20);
    this.callTimer = null;
    this.nextLayer = this.add.container(0, 0).setDepth(40);
    this.nextClock = null;
    this.nextTimer = null;

    listen(this, 'room', (s: RoomState) => this.applyState(s));
    if (net.room) this.applyState(net.room);
  }

  update() {
    this.callTimer?.setText(`Starting in ${Math.max(0, Math.ceil((this.callEndsAt - performance.now()) / 1000))}`);
    if (this.nextClock?.active) this.nextClock.setText(String(Math.max(0, Math.ceil((this.callEndsAt - performance.now()) / 1000))));
    if (!this.wheel) return;
    // Flick the arrow each time a slice boundary passes under it, like a real wheel's clicker.
    const slice = this.sliceUnderArrow();
    if (slice !== this.lastSlice) {
      if (this.lastSlice !== -1) {
        this.tweens.killTweensOf(this.arrow);
        sound('tick', { k: 0.8, v: 1.6 });
        this.arrow.setAngle(-18);
        this.tweens.add({ targets: this.arrow, angle: 0, duration: 90, ease: 'Back.easeOut' });
      }
      this.lastSlice = slice;
    }
  }

  private applyState(state: RoomState) {
    if (state.picking && state.session) return this.showPicking(state);
    if (state.wheelChoice && state.session) return this.showChoice(state);
    if (!state.spin || !state.session) return;
    const key = `${state.spin.id}`;
    if (key !== this.spinKey) {
      this.spinKey = key;
      this.clearNext();
      if (!state.spin.pickedBy) {
        this.buildWheel(state.spin, state);
        this.startSpin(state.spin);
      } else sound('right');
    }
    this.showNext(state);
    this.renderCalls(state.spin.call, state);
    this.callEndsAt = performance.now() + state.spin.msLeft;
    // The calls show once the wheel stops.
    this.callShowTimer?.remove();
    this.callLayer.setVisible(state.spin.stopsInMs <= 0);
    if (state.spin.stopsInMs > 0) this.callShowTimer = this.time.delayedCall(state.spin.stopsInMs, () => this.callLayer.setVisible(true));
  }

  private clearNext() {
    this.nextTimer?.remove();
    this.nextTimer = this.nextClock = null;
    this.playedSoFar = 0;
    this.nextLayer.removeAll(true);
  }

  /** The game that's come up, when things can be played on it (or it was picked, and there's no wheel). */
  private showNext(state: RoomState) {
    const spin = state.spin!;
    this.nextTimer?.remove();
    if (!spin.window && !spin.pickedBy) return;
    const entry = spin.entries[spin.targetIndex];
    const draw = () => {
      const s = net.room ?? state;
      if (s.spin?.id !== spin.id) return;
      this.nextClock = drawNextUp(this, this.nextLayer, s, s.spin.window, s.spin.window?.game ?? entry.label, s.spin.pickedBy);
      const n = s.spin.window?.played.length ?? 0;
      if (n > this.playedSoFar) sound(s.spin.window!.played.at(-1)!.id === 'bounty' ? 'stamp' : 'powerup');
      this.playedSoFar = n;
    };
    // The wheel stops, and there's a moment to see what on. (Straight away once it's up.)
    if (spin.pickedBy || this.nextLayer.length) draw();
    else this.nextTimer = this.time.delayedCall(spin.stopsInMs + 1300, draw);
  }

  /** Before the wheel: who can pick the next game, or is. */
  private showPicking(state: RoomState) {
    const p = state.picking!;
    this.callEndsAt = performance.now() + p.msLeft;
    const thinking = p.chooserId ? [p.chooserId] : p.holders.filter((id) => !p.decided.includes(id));
    const key = `pick|${state.session!.round}|${p.chooserId}|${thinking.join()}`;
    if (key === this.spinKey) return;
    if (p.chooserId) sound('powerup');
    this.spinKey = key;
    this.clearNext();
    this.layer.removeAll(true);
    this.announce.removeAll(true);
    this.callLayer.removeAll(true);
    this.wheel = null;
    this.layer.add(text(this, CENTER_X, 70, `Round ${roundOf(state.session!)}`, 52, COLORS.accent, { fontStyle: '700' }));
    this.renderScores(state);
    const size = Math.min(300, 1600 / thinking.length);
    thinking.forEach((id, i) => {
      const x = CENTER_X + (i - (thinking.length - 1) / 2) * size * 1.1;
      this.layer.add(face(this, state, id, x - size / 2, 250, size));
      const who = state.players.find((o) => o.id === id);
      this.layer.add(text(this, x, 280 + size, who?.name ?? '?', Math.min(72, size / 4), '#ffffff', { fontStyle: '700' }));
    });
    this.layer.add(text(this, CENTER_X, 730, p.chooserId ? 'is picking the next game…' : 'can pick the next game', 56, COLORS.text));
    this.callTimer = text(this, CENTER_X, 830, '', 40, COLORS.muted);
    this.layer.add(this.callTimer);
  }

  /** Before the spin, with two wheels: who's picking, and the two wheels up for grabs. */
  private showChoice(state: RoomState) {
    const choice = state.wheelChoice!;
    const key = `choose|${state.session!.round}`;
    this.callEndsAt = performance.now() + choice.msLeft;
    if (key === this.spinKey) return;
    this.spinKey = key;
    this.clearNext();
    this.layer.removeAll(true);
    this.announce.removeAll(true);
    this.callLayer.removeAll(true);
    this.wheel = null;
    const chooser = state.players.find((p) => p.id === choice.chooserId);
    const round = state.session!;
    this.layer.add(text(this, CENTER_X, 70, `Round ${roundOf(round)}`, 52, COLORS.accent, { fontStyle: '700' }));
    this.renderScores(state);
    if (choice.isLoser) this.layer.add(text(this, CENTER_X, 300, 'Last place picks the wheel', 44, COLORS.muted));
    this.layer.add(text(this, CENTER_X, choice.isLoser ? 400 : 340, chooser?.name ?? '?', 110, chooser?.color ?? COLORS.text, { fontStyle: '700' }));
    this.layer.add(text(this, CENTER_X, choice.isLoser ? 510 : 450, 'is choosing…', 50, COLORS.text));
    [['App games', -1], ['Other games', 1]].forEach(([label, side]) => {
      const x = CENTER_X + (side as number) * 300;
      this.layer.add(panel(this, x - 260, 620, 520, 170));
      this.layer.add(text(this, x, 705, label as string, 56, COLORS.accent, { fontStyle: '700' }));
    });
    this.callTimer = text(this, CENTER_X, 860, '', 40, COLORS.muted);
    this.layer.add(this.callTimer);
  }

  /** Who's called what (the after-round game, see GameInfo.calls), and who can still call. */
  private renderCalls(call: CallState | null, state: RoomState) {
    this.callLayer.removeAll(true);
    this.callTimer = null;
    if (!call) return;
    const cx = CALL_X + CALL_W / 2;
    const name = (id: string) => state.players.find((p) => p.id === id);
    const label = (id: string) => call.options.find((o) => o.id === id)?.label ?? id;
    const waiting = call.eligible.filter((id) => !call.decided.includes(id));
    const lines = call.called.length + waiting.length;
    const h = 200 + Math.max(1, call.called.length) * 90 + (waiting.length ? 110 : 0);
    const top = CENTER_Y - h / 2;
    this.callLayer.add(panel(this, CALL_X, top, CALL_W, h));
    this.callLayer.add(text(this, cx, top + 50, 'CALL THIS ROUND?', 34, COLORS.accent, { fontStyle: '700' }).setLetterSpacing(3));
    let y = top + 130;
    if (!call.called.length) {
      this.callLayer.add(text(this, cx, y, lines ? 'No calls yet' : 'No calls', 32, COLORS.muted));
      y += 90;
    }
    for (const c of call.called) {
      const who = name(c.playerId);
      this.callLayer.add(text(this, cx, y - 18, who?.name ?? '?', 36, who?.color ?? COLORS.text, { fontStyle: '700' }));
      this.callLayer.add(text(this, cx, y + 22, `called a ${label(c.option)}!`, 30, COLORS.text));
      y += 90;
    }
    if (waiting.length) {
      const names = waiting.map((id) => name(id)?.name ?? '?').join(', ');
      this.callLayer.add(text(this, cx, y + 10, `Deciding: ${names}`, 26, COLORS.muted, { wordWrap: { width: CALL_W - 40 }, align: 'center' }));
      y += 110;
    }
    this.callTimer = text(this, cx, top + h - 40, '', 28, COLORS.muted);
    this.callLayer.add(this.callTimer);
  }

  private sliceUnderArrow(): number {
    // Slices are laid out clockwise from the top, and the arrow points down at the top,
    // so the slice under it is found by undoing the wheel's rotation.
    const local = Phaser.Math.Angle.WrapDegrees(-(this.wheel?.angle ?? 0));
    const offset = (local + 360) % 360;
    return Math.floor(offset / this.sliceDeg);
  }

  private buildWheel(spin: SpinState, state: RoomState) {
    this.layer.removeAll(true);
    this.announce.removeAll(true);

    const { entries } = spin;
    const round = state.session!;
    const wheelName = spin.wheel ? ` · ${spin.wheel === 'app' ? 'App games' : 'Other games'}` : '';
    this.layer.add(text(this, CENTER_X, 70, `Round ${roundOf(round)}${wheelName}`, 52, COLORS.accent, { fontStyle: '700' }));
    this.renderScores(state);
    if (spin.vetoed) this.layer.add(text(this, CENTER_X, 116, `${state.players.find((p) => p.id === spin.vetoed!.by)?.name ?? '?'} vetoed ${spin.vetoed.game}`, 32, '#ff8a9a', { fontStyle: '700' }));

    this.sliceDeg = 360 / entries.length;
    const wheel = this.add.container(CENTER_X, CENTER_Y);
    this.wheel = wheel;
    this.layer.add(wheel);
    const g = this.add.graphics();
    entries.forEach((_, i) => {
      const start = Phaser.Math.DegToRad(-90 + i * this.sliceDeg);
      const end = Phaser.Math.DegToRad(-90 + (i + 1) * this.sliceDeg);
      g.fillStyle(hex(SLICE_COLORS[i % SLICE_COLORS.length]), 1);
      g.slice(0, 0, RADIUS, start, end, false);
      g.fillPath();
      g.lineStyle(6, 0x140f2e, 1);
      g.slice(0, 0, RADIUS, start, end, false);
      g.strokePath();
    });
    // Light on the top of the wheel, and a rim with lamps round it.
    g.fillStyle(0xffffff, 0.08).fillEllipse(-RADIUS * 0.15, -RADIUS * 0.3, RADIUS * 1.3, RADIUS * 1.0);
    g.lineStyle(30, INK, 1).strokeCircle(0, 0, RADIUS + 4);
    g.lineStyle(20, STONE, 1).strokeCircle(0, 0, RADIUS + 4);
    g.lineStyle(4, shade(STONE, 0.4), 1).strokeCircle(0, 0, RADIUS - 2);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ball(g, Math.cos(a) * (RADIUS + 4), Math.sin(a) * (RADIUS + 4), 7, i % 2 ? GOLD : 0xffffff);
    }
    wheel.add(g);

    // Labels read outward from the hub along the middle of each slice.
    this.labels = entries.map((entry, i) => {
      const mid = -90 + (i + 0.5) * this.sliceDeg;
      const rad = Phaser.Math.DegToRad(mid);
      const size = entries.length > 6 ? 30 : 38;
      const label = text(this, Math.cos(rad) * RADIUS * 0.58, Math.sin(rad) * RADIUS * 0.58, entry.label, size, '#140f2e', {
        fontStyle: '700',
      }).setAngle(mid);
      // Shrink long names so they stay between the hub and the rim.
      const maxWidth = RADIUS * 0.7;
      if (label.width > maxWidth) label.setScale(maxWidth / label.width);
      wheel.add(label);
      return label;
    });

    const hub = this.add.graphics();
    ball(hub, 0, 0, 52, GOLD);
    wheel.add(hub);

    // The arrow sits above the wheel pointing down at the top slice, pivoting near its top.
    this.arrow = this.add.container(CENTER_X, CENTER_Y - RADIUS - 30);
    this.layer.add(this.arrow);
    const a = this.add.graphics();
    a.fillStyle(INK, 1);
    a.fillTriangle(-46, -36, 46, -36, 0, 80);
    a.fillStyle(shade(DANGER, -0.3), 1);
    a.fillTriangle(-36, -28, 36, -28, 0, 62);
    a.fillStyle(DANGER, 1);
    a.fillTriangle(-36, -28, 18, -28, 0, 62);
    ball(a, 0, -30, 22, 0xffffff);
    this.arrow.add(a);
  }

  private startSpin(spin: SpinState) {
    const offsetInSlice = Phaser.Math.FloatBetween(0.2, 0.8) * this.sliceDeg;
    // Rotating clockwise by R puts local angle -R under the arrow, so aim for minus the target.
    const finalAngle = TURNS * 360 - (spin.targetIndex * this.sliceDeg + offsetInSlice);
    const entry = spin.entries[spin.targetIndex];

    if (spin.stopsInMs <= 0) {
      // Joined after the wheel already stopped (e.g. the TV page was refreshed).
      this.wheel?.setAngle(finalAngle);
      this.lastSlice = this.sliceUnderArrow();
      this.showChosen(entry.label, spin.targetIndex);
      return;
    }

    this.wheel?.setAngle(0);
    this.lastSlice = this.sliceUnderArrow();
    this.tweens.addCounter({
      from: 0,
      to: finalAngle,
      duration: spin.stopsInMs,
      ease: 'Quart.easeOut',
      onUpdate: (tween) => this.wheel?.setAngle(tween.getValue() ?? 0),
      onComplete: () => this.showChosen(entry.label, spin.targetIndex),
    });
  }

  private showChosen(label: string, index: number) {
    sound('right');
    const chosen = this.labels[index];
    this.tweens.add({ targets: chosen, scale: chosen.scale * 1.25, duration: 300, yoyo: true, repeat: 2 });
    const banner = text(this, 0, 0, label.toUpperCase(), 84, COLORS.text, {
      fontStyle: '700',
      stroke: '#140f2e',
      strokeThickness: 12,
    }).setScale(0);
    this.announce.add(banner);
    this.tweens.add({ targets: banner, scale: 1, duration: 500, ease: 'Back.easeOut' });
    burstConfetti(this, CENTER_X - 300, CENTER_Y, 60);
    burstConfetti(this, CENTER_X + 300, CENTER_Y, 60);
  }

  /** Running totals, once there are any. */
  private renderScores(state: RoomState) {
    const players = [...state.players].sort((a, b) => b.score - a.score);
    if (!players.some((p) => p.score > 0)) return;
    const line = players.map((p) => `${p.name} ${p.score.toLocaleString()}`).join('     ');
    this.layer.add(text(this, CENTER_X, HEIGHT - 40, line, 30, COLORS.muted));
  }
}
