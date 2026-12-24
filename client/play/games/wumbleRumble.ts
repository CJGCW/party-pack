import { STANDALONE_BOX, standaloneSvg } from '../../../shared/critterArt';
import type { Traits } from '../../../shared/critters';
import { BALL_R, BALLS, TABLE_L, TABLE_W, fighterArt, onTable, type BallView, type RumbleInput, type RumblePlayerState, type RumblePlayerView, type TableView } from '../../../shared/games/wumbleRumble';
import { canvasGame, capture, words } from '../canvasGame';
import type { Controller } from '../main';

const W = 600;
const H = 800;
/**
 * The table from low down behind your fighter. Things lie on it from `EDGE` (in table units); nearer
 * than that they're down on the shelf in front, where your fighter stands with your balls.
 */
const TABLE: TableView = { middle: W / 2, nearY: 610, farY: 312, nearW: 580, farW: 372 };
const EDGE = 95;
/** How far below the table the shelf is, in pixels. */
const STEP_DOWN = 84;
/** Taps from here down are for you; further up is their side. */
const MINE_Y = 470;
/** A tap this close to a ball (in table units, across) is for that ball. */
const GRAB = 75;
const TALL = { near: 172, far: 108 };
const FEET = (STANDALONE_BOX / 2 + 48) / STANDALONE_BOX;
const INK = '#140f2e';

/** One of them, `px` across, drawn once so it's quick to draw again. */
function picture(kind: 'w' | 'b', traits: Traits, px: number, back = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const img = new Image();
  img.onload = () => canvas.getContext('2d')!.drawImage(img, 0, 0, px, px);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg(kind, traits, px, { shadow: false, back }))}`;
  return canvas;
}

/** Where a spot is on the screen: on the table, or dropped off the end of it onto the shelf. */
function place(x: number, y: number) {
  const p = onTable(TABLE, x, y);
  const off = Math.max(0, Math.min(1, (EDGE - y) / 60));
  return { ...p, y: p.y + off * off * STEP_DOWN };
}

/** How many balls are at your end or on their way to it. */
const yours = (s: RumblePlayerState | null | undefined) => (s ? s.balls.filter((b) => b.end === 0).length : 0);

/** Your end of the table. Tap a ball and your fighter fetches it and rolls it at them; tap the floor to run there. */
export function createWumbleRumble(root: HTMLElement, send: (input: unknown) => void): Controller {
  let art: { key: string; me: HTMLCanvasElement; them: HTMLCanvasElement } | null = null;
  let before: { at: number; state: RumblePlayerState } | null = null;
  let now: { at: number; state: RumblePlayerState } | null = null;
  /** The crowd in the stands: everyone in it's drawn once, and jumps when someone's hit. */
  const crowd = Array.from({ length: 10 }, (_, i) => picture(i % 2 ? 'b' : 'w', [i % 5, (i * 2 + 1) % 5, (i * 3) % 5, (i + 2) % 5], 192));
  let cheerAt = -1e9;
  let bonkAt = -1e9;
  let threwAt = -1e9;
  let theyThrewAt = -1e9;
  /** Where the last tap to run was, for its ring. */
  let ran: { x: number; at: number } | null = null;

  const game = canvasGame<RumblePlayerState>(root, {
    width: W,
    height: H,
    scoring: 'best',
    draw,
    status: (v) => {
      const mine = yours(v.state);
      return `You ${mine}, ${v.state?.themName ?? 'them'} ${BALLS - mine}`;
    },
    score: (v) => `${BALLS - v.boardScore} left on your side`,
    ended: () => 'All ten on your side!',
  });

  game.canvas.addEventListener('pointerdown', (e) => {
    const s = game.view()?.state;
    if (!s || !game.live()) return;
    capture(game.canvas, e);
    const p = game.at(e);
    if (p.y < MINE_Y) return;
    const x = (p.x - W / 2) * (TABLE_W / TABLE.nearW) + TABLE_W / 2;
    const near = s.balls.filter((b) => b.at === 'rest' && b.end === 0).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    navigator.vibrate?.(6);
    if (near && Math.abs(near.x - x) < GRAB) {
      ran = null;
      return send({ type: 'ball', id: near.id } satisfies RumbleInput);
    }
    ran = { x: Math.max(BALL_R, Math.min(TABLE_W - BALL_R, x)), at: performance.now() };
    send({ type: 'go', x } satisfies RumbleInput);
  });

  function table(ctx: CanvasRenderingContext2D, s: RumblePlayerState) {
    const t = performance.now();
    /** A flat shape from y0 to y1 along the table, `down` pixels below it. */
    const quad = (y0: number, y1: number, x0: number, x1: number, fill: string, down = 0) => {
      const p = [onTable(TABLE, x0, y0), onTable(TABLE, x1, y0), onTable(TABLE, x1, y1), onTable(TABLE, x0, y1)];
      ctx.beginPath();
      p.forEach((q) => ctx.lineTo(q.x, q.y + down));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const mine = getComputedStyle(document.documentElement).getPropertyValue('--player') || '#ffffff';
    // The stands, with a row standing behind a row, and the wall in front of them.
    ctx.fillStyle = '#1a1440';
    ctx.fillRect(0, 0, W, H);
    const cheer = Math.max(0, 1 - (t - cheerAt) / 1400);
    for (let row = 0; row < 2; row++) {
      const px = 92 + row * 18;
      ctx.fillStyle = row ? '#2a2162' : '#211a50';
      ctx.fillRect(0, 88 + row * 72, W, 100);
      ctx.globalAlpha = row ? 0.85 : 0.6;
      for (let i = 0; i < 8; i++) {
        const hop = Math.abs(Math.sin(t / 110 + i * 1.7 + row)) * 20 * cheer;
        ctx.drawImage(crowd[(i * 3 + row * 5) % crowd.length], (i + (row ? 0.5 : 0.1)) * (W / 7.6) - px / 2, 8 + row * 66 - hop, px, px);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#b9803f';
    ctx.fillRect(0, 172, W, 12);
    ctx.fillStyle = '#6f4a22';
    ctx.fillRect(0, 184, W, 44);
    // The floor.
    ctx.fillStyle = '#2a2360';
    ctx.fillRect(0, 228, W, H - 228);
    ctx.fillStyle = '#312a6e';
    for (let k = 0; k < 7; k += 2) {
      const y = 228 + k * k * 12;
      ctx.fillRect(0, y, W, 12 + k * 9);
    }

    const rail = 26;
    const far = TABLE_L + 70;
    // The gap under the table, your shelf down in front of it, then the table.
    quad(-EDGE - 10, EDGE, -rail - 14, TABLE_W + rail + 14, '#0c0820', STEP_DOWN - 50);
    quad(-EDGE + 10, EDGE - 12, -rail - 14, TABLE_W + rail + 14, mine, STEP_DOWN);
    quad(-EDGE + 10, EDGE - 12, -rail - 14, TABLE_W + rail + 14, 'rgba(20,15,46,.5)', STEP_DOWN);
    const [sl, sr] = [onTable(TABLE, -rail - 14, -EDGE + 10), onTable(TABLE, TABLE_W + rail + 14, -EDGE + 10)];
    ctx.fillStyle = '#0c0820';
    ctx.fillRect(sl.x, sl.y + STEP_DOWN - 1, sr.x - sl.x, 14);

    const [l, r] = [onTable(TABLE, -rail, EDGE), onTable(TABLE, TABLE_W + rail, EDGE)];
    ctx.fillStyle = '#6f4a22';
    ctx.fillRect(l.x, l.y - 1, r.x - l.x, 20);
    quad(EDGE, far, -rail, TABLE_W + rail, '#b9803f');
    quad(EDGE + 14, far - 14, 0, TABLE_W, '#3a3180');
    ctx.globalAlpha = 0.24;
    quad(EDGE + 14, TABLE_L / 2, 0, TABLE_W, mine);
    quad(TABLE_L / 2, far - 14, 0, TABLE_W, s.themColor);
    ctx.globalAlpha = 0.4;
    quad(TABLE_L - 55, far - 14, 0, TABLE_W, s.themColor);
    ctx.globalAlpha = 0.5;
    quad(TABLE_L / 2 - 6, TABLE_L / 2 + 6, 0, TABLE_W, '#ffffff');
    ctx.globalAlpha = 1;
  }

  function fighter(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, feetY: number, tall: number, doing: RumblePlayerState['me']['doing'], safe: boolean, lunge: number, color: string) {
    const t = performance.now();
    const size = (tall * STANDALONE_BOX) / 100;
    ctx.fillStyle = 'rgba(20,15,46,.4)';
    ctx.beginPath();
    ctx.ellipse(x, feetY, tall * 0.34, tall * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = tall * 0.028;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.save();
    ctx.translate(x, feetY - (doing === 'run' ? Math.abs(Math.sin(t / 70)) * tall * 0.07 : 0) + lunge);
    ctx.rotate(doing === 'dizzy' ? Math.sin(t / 170) * 0.24 : doing === 'run' ? Math.sin(t / 70) * 0.07 : 0);
    if (safe && Math.floor(t / 90) % 2) ctx.globalAlpha = 0.55;
    ctx.drawImage(img, -size / 2, -size * FEET, size, size);
    ctx.restore();
    if (doing !== 'dizzy') return;
    for (let k = 0; k < 4; k++) {
      const a = t / 260 + (k * Math.PI) / 2;
      words(ctx, '★', x + Math.cos(a) * tall * 0.34, feetY - tall * 0.95 + Math.sin(a) * tall * 0.09, tall * 0.17, '#ffd166');
    }
  }

  function ball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r);
    g.addColorStop(0, '#ffe0b0');
    g.addColorStop(0.35, '#ff9f43');
    g.addColorStop(1, '#c96a1c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // A stripe that goes over the top as it rolls.
    const up = Math.cos(turn);
    if (Math.sin(turn) < 0) return;
    ctx.strokeStyle = 'rgba(255,240,214,.85)';
    ctx.lineWidth = r * 0.2;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.9, Math.max(0.01, r * 0.9 * Math.abs(up)), 0, up > 0 ? Math.PI * 1.08 : Math.PI * 0.08, up > 0 ? Math.PI * 1.92 : Math.PI * 0.92);
    ctx.stroke();
  }

  function draw(ctx: CanvasRenderingContext2D, v: RumblePlayerView) {
    const s = v.state!;
    const t = performance.now();
    const round = v.puzzleNumber;
    if (art?.key !== `${s.side}|${round}`) {
      const [mine, other] = [fighterArt(s.side, round), fighterArt(1 - s.side, round)];
      art = { key: `${s.side}|${round}`, me: picture(mine.kind, mine.traits, 512, true), them: picture(other.kind, other.traits, 320) };
    }
    // Between the last two updates, so it's smooth.
    const k = before && now ? Math.min(1, (t - now.at) / Math.max(1, now.at - before.at)) : 1;
    const was = before?.state ?? s;
    const mix = (a: number, b: number) => a + (b - a) * k;
    const spin = (t: number, ms: number) => (t < ms ? Math.sin((t / ms) * Math.PI) : 0);
    table(ctx, s);
    // How many are at each end, painted on the table (so they lie flat).
    const mine = yours(s);
    ctx.globalAlpha = 0.35;
    for (const [n, y, px] of [[mine, 0.33, 150], [BALLS - mine, 0.73, 112]] as const) {
      const at = onTable(TABLE, TABLE_W / 2, TABLE_L * y);
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.scale(1.35, 0.6);
      words(ctx, String(n), 0, 0, px, '#ffffff', '');
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    const them = onTable(TABLE, mix(was.them.x, s.them.x), TABLE_L + 60);
    fighter(ctx, art.them, them.x, them.y + 2, TALL.far, s.them.doing, s.them.safe, spin(t - theyThrewAt, 240) * 10, s.themColor);
    const balls = s.balls.map((b): BallView => ({ ...b, x: mix(was.balls[b.id].x, b.x), y: mix(was.balls[b.id].y, b.y) })).sort((a, b) => b.y - a.y);
    const me = place(mix(was.me.x, s.me.x), 0);
    const meY = me.y - 8;
    const put = (b: BallView) => {
      const p = place(b.x, b.y);
      const r = BALL_R * p.scale;
      ctx.fillStyle = 'rgba(20,15,46,.4)';
      ctx.beginPath();
      ctx.ellipse(p.x + r * 0.15, p.y + r * 0.2, r * 1.15, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      if (b.at === 'rest' && b.end === 0) {
        // Yours to tap: a ring, brighter on the one you've tapped.
        const on = s.target === b.id;
        ctx.strokeStyle = on ? '#ffd166' : 'rgba(255,255,255,.55)';
        ctx.lineWidth = on ? 7 : 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y - r * 0.5, r * (on ? 1.5 + Math.sin(t / 90) * 0.08 : 1.3), 0, Math.PI * 2);
        ctx.stroke();
      }
      ball(ctx, p.x, p.y - r * 0.5, r, b.at === 'roll' ? (b.y / BALL_R) % (Math.PI * 2) : 1);
    };
    for (const b of balls) if (b.at !== 'held' && b.y >= EDGE) put(b);
    for (const b of s.balls) {
      if (b.at !== 'held') continue;
      if (b.end === 1) ball(ctx, them.x, them.y - TALL.far * 1.05, BALL_R * them.scale, 1);
    }
    if (ran && t - ran.at < 350) {
      const p = onTable(TABLE, ran.x, 0);
      ctx.strokeStyle = `rgba(255,255,255,${1 - (t - ran.at) / 350})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(p.x, meY, 40 + (t - ran.at) / 9, 12 + (t - ran.at) / 30, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    fighter(ctx, art.me, me.x, meY, TALL.near, s.me.doing, s.me.safe, -spin(t - threwAt, 240) * 26, getComputedStyle(document.documentElement).getPropertyValue('--player') || '#fff');
    // The balls at their heels, over their feet, so each one's there to see and tap.
    for (const b of balls) if (b.at !== 'held' && b.y < EDGE) put(b);
    if (s.me.doing === 'lift') ball(ctx, me.x, meY - TALL.near * 1.08, BALL_R * me.scale, 1);
    if (t - bonkAt < 900) words(ctx, 'BONK!', W / 2, 400 - (t - bonkAt) / 20, 92, '#ffd166');
    if (v.phase === 'ready') words(ctx, 'Tap your balls to throw them back', W / 2, 420, 31);
  }

  return {
    update(raw: unknown) {
      const v = raw as RumblePlayerView;
      if (v.state) {
        const last = now?.state;
        // A new round starts afresh, without sliding everything back to its place.
        const fresh = !last || v.phase === 'ready' || last.side !== v.state.side;
        if (!fresh) {
          for (const who of ['me', 'them'] as const) if (v.state[who].doing === 'dizzy' && last[who].doing !== 'dizzy') cheerAt = performance.now();
          if (v.state.me.doing === 'dizzy' && last.me.doing !== 'dizzy') {
            bonkAt = performance.now();
            navigator.vibrate?.([80, 40, 120]);
          }
          if (v.state.me.doing === 'throw' && last.me.doing !== 'throw') {
            threwAt = performance.now();
            navigator.vibrate?.(18);
          }
          if (v.state.them.doing === 'throw' && last.them.doing !== 'throw') theyThrewAt = performance.now();
        }
        before = fresh ? null : now;
        now = { at: performance.now(), state: v.state };
      }
      game.update(raw);
    },
    destroy: game.destroy,
  };
}
