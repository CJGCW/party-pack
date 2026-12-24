import { DOTS, GAP, LANES, LIVES, WORLD_H, WORLD_W, halfOf, quarterOf, trackAt, type CarView, type CrashInput, type CrashPlayerState, type CrashPlayerView } from '../../../shared/games/crashCourse';
import { canvasGame, capture, words } from '../canvasGame';
import type { Controller } from '../main';

const W = 600;
const H = 920;
/** The little track along the top. */
const MAP = { x: 16, y: 96, w: W - 32 };
const SCALE = MAP.w / WORLD_W;
const TOP = MAP.y + WORLD_H * SCALE + 26;
const INK = '#140f2e';
type Pad = 'out' | 'in' | 'gas';
type Box = { x: number; y: number; w: number; h: number };

/** Where the buttons are. */
const PAD_H = H - TOP - 16;
const PADS: Record<Pad, Box> = {
  out: { x: 16, y: TOP, w: 300, h: (PAD_H - 14) / 2 },
  in: { x: 16, y: TOP + (PAD_H - 14) / 2 + 14, w: 300, h: (PAD_H - 14) / 2 },
  gas: { x: 330, y: TOP, w: W - 346, h: PAD_H },
};

/** Adds a star to the path. */
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const d = i % 2 ? r * 0.5 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/** The controls: OUT and IN to change lanes at the next gap, and the gas pedal. The driving's on the TV, with a little track here too. */
export function createCrashCourse(root: HTMLElement, send: (input: unknown) => void): Controller {
  /** Fingers on the pedal. */
  const down = new Set<number>();
  const pressedAt: Record<Pad, number> = { out: -1e9, in: -1e9, gas: -1e9 };
  let crashes = 0;
  let crashedAt = -1e9;
  let keyGas = false;

  const game = canvasGame<CrashPlayerState>(root, {
    width: W,
    height: H,
    scoring: 'best',
    draw,
    status: (v) => (v.state ? `You ${v.state.me.score}, ${v.state.themName} ${v.state.them.score}` : ''),
    score: (v) => `${v.boardScore}`,
  });

  function lane(by: 1 | -1) {
    if (!game.view()?.state) return;
    pressedAt[by > 0 ? 'in' : 'out'] = performance.now();
    navigator.vibrate?.(10);
    send({ type: 'lane', by } satisfies CrashInput);
  }
  function pedal() {
    const on = down.size > 0 || keyGas;
    if (on) pressedAt.gas = performance.now();
    send({ type: 'gas', on } satisfies CrashInput);
  }

  game.canvas.addEventListener('pointerdown', (e) => {
    const s = game.view()?.state;
    if (!s) return;
    capture(game.canvas, e);
    const { x, y } = game.at(e);
    for (const [name, b] of Object.entries(PADS) as [Pad, Box][]) {
      if (x < b.x - 7 || x > b.x + b.w + 7 || y < b.y - 7 || y > b.y + b.h + 7) continue;
      if (name !== 'gas') return lane(name === 'in' ? 1 : -1);
      down.add(e.pointerId);
      navigator.vibrate?.(14);
      return pedal();
    }
  });
  for (const type of ['pointerup', 'pointercancel'] as const) game.canvas.addEventListener(type, (e) => down.delete(e.pointerId) && pedal());

  const onKey = (e: KeyboardEvent) => {
    if (e.type === 'keydown' && e.repeat) return;
    if (e.key === ' ' || e.key === 'Shift') {
      e.preventDefault();
      keyGas = e.type === 'keydown';
      return pedal();
    }
    if (e.type !== 'keydown') return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') lane(-1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') lane(1);
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  function map(ctx: CanvasRenderingContext2D, s: CrashPlayerState, mine: string) {
    ctx.save();
    ctx.translate(MAP.x, MAP.y);
    ctx.scale(SCALE, SCALE);
    const round = (lane: number, fill: string) => {
      const h = halfOf(lane);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(WORLD_W / 2 - h.x, WORLD_H / 2 - h.y, h.x * 2, h.y * 2, 38);
      ctx.fill();
    };
    round(-0.5, '#1d1836');
    round(LANES - 0.5, INK);
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#6370d8';
    ctx.lineCap = 'round';
    for (let i = 0; i <= LANES; i++) {
      const from = i === 0 || i === LANES ? 0 : GAP;
      const q = quarterOf(i - 0.5);
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        for (let n = 0; n <= 60; n++) {
          const p = trackAt(i - 0.5, k, from + ((q - from * 2) * n) / 60);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
    }
    // The dots for you: your own and the shared ones. Theirs are only faint.
    DOTS.forEach((d, i) => {
      if (s.dots[i] !== '1') return;
      const kind = s.kinds[i];
      const theirs = kind !== 's' && kind !== String(s.side);
      ctx.globalAlpha = theirs ? 0.35 : 1;
      ctx.fillStyle = kind === 's' ? '#ffffff' : theirs ? s.themColor : mine;
      ctx.beginPath();
      if (kind === 's') star(ctx, d.x, d.y, 23);
      else ctx.arc(d.x, d.y, theirs ? 9 : 14, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    const car = (c: CarView, color: string, me: boolean) => {
      if (c.wrecked || (c.safe && Math.floor(performance.now() / 80) % 2)) return;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.lineWidth = me ? 16 : 9;
      ctx.strokeStyle = me ? '#ffffff' : INK;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(56, 0);
      ctx.lineTo(18, -31);
      ctx.lineTo(-46, -31);
      ctx.lineTo(-46, 31);
      ctx.lineTo(18, 31);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    };
    car(s.them, s.themColor, false);
    car(s.me, mine, true);
    ctx.restore();
    // Your cars left.
    for (let i = 0; i < LIVES; i++) {
      ctx.fillStyle = i < LIVES - s.crashes ? mine : '#3b3170';
      ctx.beginPath();
      ctx.roundRect(W / 2 + (i - 1) * 52 - 20, MAP.y + (WORLD_H * SCALE) / 2 - 10, 40, 20, 7);
      ctx.fill();
    }
  }

  function pad(ctx: CanvasRenderingContext2D, name: Pad, b: Box, s: CrashPlayerState, mine: string) {
    const lit = name === 'gas' ? s.me.gas : performance.now() - pressedAt[name] < 130;
    // How many lanes over they're set to go at the next gap.
    const set = name === 'in' ? Math.max(0, s.me.next) : name === 'out' ? Math.max(0, -s.me.next) : 0;
    const stuck = (name === 'in' && s.me.lane + s.me.next >= LANES - 1) || (name === 'out' && s.me.lane + s.me.next <= 0);
    const fill = name === 'gas' ? '#ff8a3d' : set ? '#ffd166' : '#3b3185';
    const drop = lit ? 4 : 10;
    ctx.fillStyle = '#0c0920';
    ctx.beginPath();
    ctx.roundRect(b.x, b.y + 4, b.w, b.h, 28);
    ctx.fill();
    ctx.globalAlpha = stuck && !set ? 0.45 : 1;
    ctx.fillStyle = lit ? '#ffffff' : fill;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y + 10 - drop, b.w, b.h - 10, 28);
    ctx.fill();
    const color = lit || set || name === 'gas' ? INK : '#ffffff';
    const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2 - drop / 2];
    words(ctx, name.toUpperCase(), cx, name === 'gas' ? cy : cy - 18, name === 'gas' ? 62 : 54, color, '');
    if (name === 'gas') {
      words(ctx, 'hold', cx, cy + 50, 28, color, '');
    } else {
      // Away from the middle or in to it, whichever side of the track they're on, and how many lanes they're set to change.
      ctx.fillStyle = color;
      const y = cy + 36;
      for (const side of [-1, 1]) {
        const [tip, base] = name === 'out' ? [cx + side * 64, cx + side * 36] : [cx + side * 36, cx + side * 64];
        ctx.beginPath();
        ctx.moveTo(tip, y);
        ctx.lineTo(base, y - 17);
        ctx.lineTo(base, y + 17);
        ctx.fill();
      }
      if (set > 1) words(ctx, `×${set}`, cx, y, 34, color, '');
    }
    ctx.globalAlpha = 1;
    if (name === 'gas' && s.me.gas) {
      ctx.strokeStyle = mine;
      ctx.lineWidth = 6;
      ctx.stroke();
    }
  }

  function draw(ctx: CanvasRenderingContext2D, v: CrashPlayerView) {
    const s = v.state!;
    const t = performance.now();
    const mine = getComputedStyle(document.documentElement).getPropertyValue('--player') || '#ffffff';
    ctx.fillStyle = '#1c1640';
    ctx.fillRect(0, 0, W, H);
    // What's worth what, in the colors to look for.
    for (const [x, color, what] of [[38, mine, 'yours: 1'], [222, '#ffffff', 'anyone’s: 2'], [456, s.themColor, 'theirs']] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      if (color === '#ffffff') star(ctx, x, 48, 19);
      else ctx.arc(x, 48, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.font = `700 29px ${getComputedStyle(document.body).fontFamily}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(what, x + 26, 49);
    }
    ctx.textAlign = 'center';
    map(ctx, s, mine);
    if (t - crashedAt < 1000) words(ctx, 'BOOM!', W / 2, MAP.y + (WORLD_H * SCALE) / 2, 96, '#ffd166');
    for (const [name, b] of Object.entries(PADS) as [Pad, Box][]) pad(ctx, name, b, s, mine);
  }

  return {
    update(raw: unknown) {
      const s = (raw as CrashPlayerView).state;
      if (s) {
        if (s.crashes > crashes) {
          crashedAt = performance.now();
          navigator.vibrate?.([120, 40, 200]);
        }
        crashes = s.crashes;
      }
      game.update(raw);
    },
    destroy() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      game.destroy();
    },
  };
}
