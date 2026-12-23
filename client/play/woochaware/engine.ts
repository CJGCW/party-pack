// The phone side of a WoochaWare microgame: a canvas, a frame loop, touch input
// and motion input. Every microgame draws in a fixed space scaled to fit the
// phone: W x H, or LW x LH for games played with the phone held sideways.

import type { Pic, PicValue } from '../../../shared/games/woochaware';
import { elevation, motion, sensorsLive } from '../motion';

export const W = 360;
export const H = 560;
/** Landscape microgames draw in LW x LH. */
export const LW = 560;
export const LH = 360;

/** Degrees of tilt that count as full tilt (1). */
const TILT_RANGE = 28;
/** Touch fallback: how far a drag goes for full tilt, and per radian of steering. */
const DRAG_TILT = 90;
const DRAG_STEER = 150;

export interface Pointer {
  x: number;
  y: number;
}

/**
 * Tilting, turning and shaking the phone, measured from how it was held when the
 * microgame started. Without sensors (plain-HTTP page, permission refused, a
 * laptop), dragging a finger stands in for them.
 */
export interface MotionInput {
  /** -1 to 1 on each axis, with the top edge pointing at the TV: tipping right, and towards you, is positive. */
  tilt(): Pointer;
  /** -1 to 1 on each axis: where the top edge points. Right and down are positive. */
  point(): Pointer;
  /** Radians the top edge has been raised (or lowered, below 0). */
  pitch(): number;
  /** Radians the wrist has been twisted, like turning a key: clockwise is positive. */
  twist(): number;
  /** Radians the phone's been turned any way at all from how it lay. */
  turned(): number;
  /** Knee bends so far, and whether one's under way. */
  dips(): number;
  dipping(): boolean;
  /** Upward flicks so far. */
  flicks(): number;
  /** Radians the phone has been turned, like a steering wheel: clockwise is positive. */
  steer(): number;
  /** Shakes so far (each back or forth counts). */
  shakes(): number;
  /** How much the phone is moving about, roughly 0 when still (m/s²). */
  jitter(): number;
  /** True when the sensors are working. */
  readonly sensors: boolean;
}

/** How far a drag goes for each radian the phone would be raised or lowered. */
const DRAG_PITCH = 130;

/** What a microgame can see and do. */
export interface MicroCtx {
  /** 1-3, harder each level. */
  readonly level: number;
  /** Play time in milliseconds. */
  readonly durationMs: number;
  /** Seeded random in [0, 1): the same layout on every phone. */
  readonly rng: () => number;
  readonly input: MotionInput;
  /** Ends the microgame. Only the first call to win() or lose() counts. */
  win(): void;
  lose(): void;
  /** True once won or lost. */
  readonly over: boolean;
}

export interface Micro {
  /** `dt` and `t` (time since play began) are in seconds. Keeps running after it's over, for animations. */
  update?(dt: number, t: number): void;
  draw(g: CanvasRenderingContext2D, t: number): void;
  /**
   * For microgames shown on the TV: everything `draw` needs that changes during play, sent there many
   * times a second. `show` takes it back in, on a copy made from the same seed that never runs
   * `update`. Numbers are smoothed on the way, so send anything that jumps (a count) as text.
   */
  state?(): PicValue[];
  show?(s: PicValue[]): void;
  down?(p: Pointer): void;
  /** Only while a finger is down. */
  move?(p: Pointer): void;
  up?(p: Pointer): void;
}

export interface MicrogameImpl {
  /** Survive until time runs out to win (otherwise running out of time is a loss). */
  survive?: boolean;
  /** Played with the phone held sideways: draws in LW x LH. */
  landscape?: boolean;
  create(ctx: MicroCtx): Micro;
}

/** Small seeded PRNG (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far to point (degrees) for the edge of the picture. */
const POINT_X = 18;
const POINT_Y = 16;
/** Pictures go to the TV this often. */
const PIC_GAP_MS = 38;

/** How far the phone's rolled over to the right, lying along its length. */
const twistNow = () => Math.atan2(-motion.up.x, motion.up.z);

/** Angle difference wrapped to -180..180 degrees. */
const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const wrapRad = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));

/**
 * Runs one microgame at a time on a canvas. load() draws its first frame, start()
 * sets it going; the result is reported once through onResult.
 *
 * A landscape microgame on a phone whose browser stays upright (rotation lock, or
 * it just hasn't turned yet) is drawn turned a quarter, so it reads right with the
 * phone turned sideways, top to the left.
 */
export class MicroRunner {
  readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private micro: Micro | null = null;
  private ctx: (MicroCtx & { finished: boolean | null }) | null = null;
  private survive = false;
  private landscape = false;
  private running = false;
  private startedAt = 0;
  private lastFrame = 0;
  private pressed = false;
  private raf = 0;
  /** Bumped on every load, so a frame loop left over from the last microgame stops itself. */
  private generation = 0;
  /** How the phone was held at the start, for measuring tilt and turn from. */
  private base: { beta: number; gamma: number; alpha: number | null; elevation: number; twist: number; up: { x: number; y: number; z: number }; steer: number; shakes: number; dips: number; flicks: number } | null = null;
  /** Touch fallback for motion: where the finger went down and where it is now. */
  private anchor: Pointer | null = null;
  private finger: Pointer | null = null;
  private touchShakes = 0;
  private swipeDir = 0;
  private swipeTravel = 0;
  /** The same for knee bends (down then up) and flicks (up). */
  private touchDips = 0;
  private touchFlicks = 0;
  private lowest = 0;
  private flicked = false;
  private sentPicAt = 0;

  constructor(
    private readonly onResult: (won: boolean) => void,
    /** Called when the screen's shape changes (width / height). */
    private readonly onLayout: (aspect: number, sideways: boolean) => void = () => {},
    /** Gets the picture for the TV, a couple of dozen times a second. */
    private readonly onPic: (pic: Pic) => void = () => {},
  ) {
    this.canvas.className = 'ww-canvas';
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      this.pressed = true;
      this.input('down', e);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.pressed) this.input('move', e);
    });
    const release = (e: PointerEvent) => {
      if (!this.pressed) return;
      this.pressed = false;
      this.input('up', e);
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    window.addEventListener('resize', this.resize);
  }

  /** A landscape game drawn turned on an upright screen. */
  get sideways() {
    return this.landscape && window.innerHeight > window.innerWidth;
  }

  /** Call once the canvas is on the page. */
  layout() {
    this.resize();
  }

  private resize = () => {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const wide = this.landscape && !this.sideways;
    this.canvas.width = Math.round((wide ? LW : W) * ratio);
    this.canvas.height = Math.round((wide ? LH : H) * ratio);
    this.onLayout(this.canvas.width / this.canvas.height, this.sideways);
    if (this.micro) this.render(this.elapsed());
  };

  /** Seconds since start() (0 before it). */
  private elapsed() {
    return this.running ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  /** A touch, in the microgame's own coordinates. */
  private toGame(e: PointerEvent): Pointer {
    const rect = this.canvas.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    if (this.sideways) return { x: v * LW, y: (1 - u) * LH };
    return this.landscape ? { x: u * LW, y: v * LH } : { x: u * W, y: v * H };
  }

  private input(kind: 'down' | 'move' | 'up', e: PointerEvent) {
    if (!this.running || !this.micro || this.ctx?.over) return;
    const p = this.toGame(e);
    this.trackFinger(kind, p);
    this.micro[kind]?.(p);
  }

  /** Keeps the drag that stands in for tilting, turning and shaking. */
  private trackFinger(kind: 'down' | 'move' | 'up', p: Pointer) {
    if (kind === 'down') {
      this.anchor = this.finger = p;
      this.swipeDir = 0;
      this.swipeTravel = 0;
      this.lowest = p.y;
      this.flicked = false;
    } else if (kind === 'move' && this.finger) {
      this.lowest = Math.max(this.lowest, p.y);
      if (this.lowest - p.y > 45) {
        if (this.lowest - this.anchor!.y > 45) this.touchDips++;
        if (!this.flicked) this.touchFlicks++;
        this.flicked = true;
        this.anchor = p;
        this.lowest = p.y;
      }
      const dx = p.x - this.finger.x;
      if (dx !== 0) {
        const dir = Math.sign(dx);
        if (dir !== this.swipeDir) {
          if (this.swipeDir !== 0 && this.swipeTravel >= 30) this.touchShakes++;
          this.swipeDir = dir;
          this.swipeTravel = 0;
        }
        this.swipeTravel += Math.abs(dx);
      }
      this.finger = p;
    } else if (kind === 'up') {
      this.anchor = this.finger = null;
    }
  }

  /** Calibrates on the first reading, so "level" is however the phone was being held. */
  private baseline() {
    if (!sensorsLive()) return null;
    if (!this.base) {
      this.base = {
        beta: motion.beta!,
        gamma: motion.gamma!,
        alpha: motion.alpha,
        elevation: elevation(),
        twist: twistNow(),
        up: { ...motion.up },
        steer: this.gravityAngle(),
        shakes: motion.shakes,
        dips: motion.dips,
        flicks: motion.flicks,
      };
    }
    return this.base;
  }

  /** Which way is down within the screen's plane, in the phone's own axes. */
  private gravityAngle() {
    return Math.atan2(motion.gravity.x, motion.gravity.y);
  }

  private makeInput(): MotionInput {
    const runner = this;
    return {
      get sensors() {
        return sensorsLive();
      },
      tilt() {
        const base = runner.baseline();
        if (!base) {
          if (!runner.anchor || !runner.finger) return { x: 0, y: 0 };
          return {
            x: clamp((runner.finger.x - runner.anchor.x) / DRAG_TILT, -1, 1),
            y: clamp((runner.finger.y - runner.anchor.y) / DRAG_TILT, -1, 1),
          };
        }
        const dB = wrapDeg(motion.beta! - base.beta) / TILT_RANGE;
        const dG = wrapDeg(motion.gamma! - base.gamma) / TILT_RANGE;
        // The player's watching the TV, so it goes by the phone, however its screen has turned.
        return { x: clamp(dG, -1, 1), y: clamp(dB, -1, 1) };
      },
      point() {
        const base = runner.baseline();
        if (!base) return this.tilt();
        const x = base.alpha === null || motion.alpha === null ? wrapRad(twistNow() - base.twist) / 0.5 : -wrapDeg(motion.alpha - base.alpha) / POINT_X;
        const y = -((elevation() - base.elevation) * 180) / Math.PI / POINT_Y;
        return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
      },
      pitch() {
        const base = runner.baseline();
        if (base) return elevation() - base.elevation;
        return runner.anchor && runner.finger ? clamp((runner.anchor.y - runner.finger.y) / DRAG_PITCH, -1.5, 1.5) : 0;
      },
      twist() {
        const base = runner.baseline();
        return base ? wrapRad(twistNow() - base.twist) : this.steer();
      },
      turned() {
        const base = runner.baseline();
        if (!base) return Math.abs(this.pitch());
        const { up } = motion;
        return Math.acos(clamp(up.x * base.up.x + up.y * base.up.y + up.z * base.up.z, -1, 1));
      },
      dips() {
        const base = runner.baseline();
        return base ? motion.dips - base.dips : runner.touchDips;
      },
      dipping() {
        return runner.baseline() ? motion.dipping : !!runner.anchor && runner.lowest - runner.anchor.y > 20;
      },
      flicks() {
        const base = runner.baseline();
        return base ? motion.flicks - base.flicks : runner.touchFlicks;
      },
      steer() {
        const base = runner.baseline();
        if (!base) {
          if (!runner.anchor || !runner.finger) return 0;
          return clamp((runner.finger.x - runner.anchor.x) / DRAG_STEER, -1.2, 1.2);
        }
        // Lying flat, the phone has no "wheel" angle.
        if (Math.hypot(motion.gravity.x, motion.gravity.y) < 3) return 0;
        return -wrapRad(runner.gravityAngle() - base.steer);
      },
      shakes() {
        const base = runner.baseline();
        return base ? motion.shakes - base.shakes : runner.touchShakes;
      },
      jitter() {
        return runner.baseline() ? motion.jitter : 0;
      },
    };
  }

  load(impl: MicrogameImpl, level: number, durationMs: number, seed: number) {
    this.stopLoop();
    this.generation++;
    this.running = false;
    this.pressed = false;
    this.survive = !!impl.survive;
    this.landscape = !!impl.landscape;
    this.base = null;
    this.anchor = this.finger = null;
    this.touchShakes = this.touchDips = this.touchFlicks = 0;
    this.micro = null;
    this.resize();
    const ctx = {
      level,
      durationMs,
      rng: seededRandom(seed),
      input: this.makeInput(),
      finished: null as boolean | null,
      get over() {
        return ctx.finished !== null;
      },
      win: () => this.finish(true),
      lose: () => this.finish(false),
    };
    this.ctx = ctx;
    this.micro = impl.create(ctx);
    this.render(0);
  }

  /** Starts play with `playMs` on the clock (less than the full time if we joined late). */
  start(playMs: number) {
    if (!this.micro || this.running) return;
    this.running = true;
    // Measure tilt and turn from how the phone is held right now.
    this.base = null;
    this.baseline();
    this.startedAt = performance.now() - Math.max(0, this.ctx!.durationMs - playMs);
    this.lastFrame = performance.now();
    const generation = this.generation;
    const frame = (now: number) => {
      if (generation !== this.generation) return;
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      const t = this.elapsed();
      if (!this.ctx!.over && t * 1000 >= this.ctx!.durationMs) this.finish(this.survive);
      this.micro!.update?.(dt, t);
      this.render(t);
      if (this.micro!.state && now - this.sentPicAt >= PIC_GAP_MS) {
        this.sentPicAt = now;
        this.onPic({ t, over: this.ctx!.finished, s: this.micro!.state().map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)) });
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  /** 0-1 of the play time left, for the fuse. */
  timeLeft(): number {
    if (!this.ctx) return 0;
    if (!this.running) return 1;
    return Math.max(0, 1 - (this.elapsed() * 1000) / this.ctx.durationMs);
  }

  get result(): boolean | null {
    return this.ctx?.finished ?? null;
  }

  private finish(won: boolean) {
    if (!this.ctx || this.ctx.finished !== null || !this.running) return;
    this.ctx.finished = won;
    this.onResult(won);
  }

  private render(t: number) {
    const g = this.g;
    const k = this.canvas.width / (this.landscape && !this.sideways ? LW : W);
    // Sideways: game x runs down the screen and game y runs right to left.
    if (this.sideways) g.setTransform(0, k, -k, 0, k * W, 0);
    else g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, LW, LW);
    g.save();
    this.micro?.draw(g, t);
    g.restore();
  }

  private stopLoop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy() {
    this.stopLoop();
    this.generation++;
    window.removeEventListener('resize', this.resize);
    this.micro = null;
  }
}

/** Still hands, for a copy that only gets drawn. */
const NO_INPUT: MotionInput = {
  sensors: false,
  tilt: () => ({ x: 0, y: 0 }),
  point: () => ({ x: 0, y: 0 }),
  pitch: () => 0,
  twist: () => 0,
  turned: () => 0,
  dips: () => 0,
  dipping: () => false,
  flicks: () => 0,
  steer: () => 0,
  shakes: () => 0,
  jitter: () => 0,
};

/**
 * The TV's copy of a player's microgame: made from the same seed, so it's laid out the same,
 * and drawn from the pictures their phone sends rather than played.
 */
export class MicroMirror {
  private readonly micro: Micro;
  private readonly ctx: { over: boolean };
  private prev: Pic | null = null;
  private curr: Pic | null = null;
  private currAt = 0;

  constructor(impl: MicrogameImpl, level: number, durationMs: number, seed: number) {
    this.ctx = { over: false };
    const { ctx } = this;
    this.micro = impl.create({ level, durationMs, rng: seededRandom(seed), input: NO_INPUT, win() {}, lose() {}, get over() { return ctx.over; } });
  }

  add(pic: Pic) {
    if (this.curr && pic.t <= this.curr.t) return;
    this.prev = this.curr ?? pic;
    this.curr = pic;
    this.currAt = performance.now();
  }

  /** Draws it in its own space (W x H, or LW x LH): scale `g` first. */
  draw(g: CanvasRenderingContext2D) {
    const { prev, curr } = this;
    let t = 0;
    if (prev && curr) {
      const k = clamp((performance.now() - this.currAt) / Math.max(20, (curr.t - prev.t) * 1000), 0, 1);
      t = prev.t + (curr.t - prev.t) * k;
      this.ctx.over = curr.over !== null;
      this.micro.show?.(curr.s.map((v, i) => {
        const was = prev.s[i];
        return typeof v === 'number' && typeof was === 'number' ? was + (v - was) * k : v;
      }));
    }
    g.save();
    this.micro.draw(g, t);
    g.restore();
  }
}

// ---- Line-art sprites ------------------------------------------------------------

const sprites = new Map<string, HTMLCanvasElement | null>();

/**
 * A black-on-white line drawing as a transparent sprite: the white goes see-through
 * and the ink keeps its darkness, so it can be drawn over other things. Loads once;
 * returns null until it's ready (call it at module load to start loading early).
 */
export function inkSprite(url: string, size = 720): HTMLCanvasElement | null {
  if (sprites.has(url)) return sprites.get(url)!;
  sprites.set(url, null);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    const k = Math.min(1, size / Math.max(img.width, img.height));
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const data = g.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
      const alpha = ((255 - lum) * d[i + 3]) / 255;
      d[i] = d[i + 1] = d[i + 2] = 20;
      d[i + 3] = Math.min(255, alpha * 1.15);
    }
    g.putImageData(data, 0, 0);
    sprites.set(url, c);
  };
  img.src = url;
  return null;
}

// ---- Helpers for microgames ---------------------------------------------------

export const PALETTE = {
  bg: '#140f2e',
  panel: '#2c2366',
  panelLight: '#3b3185',
  text: '#ffffff',
  muted: '#b8b0e8',
  accent: '#ffd166',
  danger: '#ff5d73',
  correct: '#4caf6a',
  blue: '#5ec8f2',
  purple: '#8b7cf6',
  pink: '#f472d0',
};

export const rand = (rng: () => number, min: number, max: number) => min + rng() * (max - min);
export const randInt = (rng: () => number, min: number, max: number) => Math.floor(rand(rng, min, max + 1));
export const pick = <T>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
/** By level: [level 1, level 2, level 3]. */
export const byLevel = <T>(ctx: MicroCtx, values: readonly [T, T, T]): T => values[clamp(ctx.level, 1, 3) - 1];

/** Distance from point p to the segment a-b. */
export function distToSegment(p: Pointer, a: Pointer, b: Pointer): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const u = len2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  return dist(p.x, p.y, a.x + u * dx, a.y + u * dy);
}

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

export function emoji(g: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number, opts: { rot?: number; flip?: boolean; alpha?: number } = {}) {
  g.save();
  g.translate(x, y);
  if (opts.rot) g.rotate(opts.rot);
  if (opts.flip) g.scale(-1, 1);
  if (opts.alpha !== undefined) g.globalAlpha = opts.alpha;
  g.font = `${size}px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 0, 0);
  g.restore();
}

export function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string = PALETTE.text) {
  g.save();
  g.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = Math.max(3, size / 7);
  g.strokeStyle = PALETTE.bg;
  g.lineJoin = 'round';
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
  g.restore();
}

/** Fills the whole screen with a top-to-bottom gradient (pass `height` LH for landscape games). */
export function fillBg(g: CanvasRenderingContext2D, top: string, bottom = top, height = H) {
  const grad = g.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, LW, H);
}

export function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = color;
  g.fill();
}
