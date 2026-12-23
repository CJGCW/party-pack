import { MAX_LEAN, MIN_PULL, RELOAD_MS, type TossInput, type TossPlayerState, type TossPlayerView } from '../../../shared/games/tubToss';
import { canvasGame, capture, words } from '../canvasGame';
import type { Controller } from '../main';

const W = 600;
const H = 860;
/** Where the ball sits when nobody's pulling, and how far a full pull is. */
const REST = { x: W / 2, y: 300 };
const FULL = 380;
/** Aim goes to the TV at most this often. */
const SEND_MS = 50;

/** Your slingshot: pull the ball back and let go. The aim shows on the TV, so you can keep your eyes up there. */
export function createTubToss(root: HTMLElement, send: (input: unknown) => void): Controller {
  let pull: { finger: number; x: number; y: number; dx: number; dy: number } | null = null;
  let loadedAt = 0;
  let firedAt = -1e9;
  let scored = 0;
  let cheerAt = -1e9;
  let sent = '';

  const game = canvasGame<TossPlayerState>(root, {
    width: W,
    height: H,
    scoring: 'best',
    draw,
    status: (v) => `${v.boardScore} points`,
    score: (v) => `${v.boardScore} points`,
  });

  /** The way it'll go: against the pull. */
  function aim() {
    if (!pull) return { angle: 0, power: 0 };
    const down = Math.max(1, pull.dy);
    return { angle: Math.max(-MAX_LEAN, Math.min(MAX_LEAN, Math.atan2(-pull.dx, down))), power: Math.min(1, Math.hypot(pull.dx, down) / FULL) };
  }

  game.canvas.addEventListener('pointerdown', (e) => {
    if (pull || !game.view()?.state) return;
    capture(game.canvas, e);
    // From wherever the finger lands, so there's no need to look for the ball.
    pull = { finger: e.pointerId, ...game.at(e), dx: 0, dy: 0 };
  });
  game.canvas.addEventListener('pointermove', (e) => {
    if (pull?.finger !== e.pointerId) return;
    const { x, y } = game.at(e);
    const before = Math.floor(aim().power * 8);
    pull.dx = x - pull.x;
    pull.dy = y - pull.y;
    if (Math.floor(aim().power * 8) !== before) navigator.vibrate?.(4);
  });
  game.canvas.addEventListener('pointerup', (e) => {
    if (pull?.finger !== e.pointerId) return;
    const { angle, power } = aim();
    pull = null;
    sent = '';
    if (!game.live() || power < MIN_PULL || performance.now() < loadedAt) return send({ type: 'aim', angle: 0, power: 0 } satisfies TossInput);
    send({ type: 'fire', angle, power } satisfies TossInput);
    loadedAt = performance.now() + RELOAD_MS;
    firedAt = performance.now();
    navigator.vibrate?.(25);
  });
  game.canvas.addEventListener('pointercancel', () => {
    pull = null;
    send({ type: 'aim', angle: 0, power: 0 } satisfies TossInput);
  });
  const sending = setInterval(() => {
    if (!pull) return;
    const { angle, power } = aim();
    const key = `${angle.toFixed(2)},${power.toFixed(2)}`;
    if (key === sent) return;
    sent = key;
    send({ type: 'aim', angle, power } satisfies TossInput);
  }, SEND_MS);

  function draw(ctx: CanvasRenderingContext2D, v: TossPlayerView) {
    const now = performance.now();
    const color = getComputedStyle(document.documentElement).getPropertyValue('--player').trim() || '#ff5d73';
    const { angle, power } = aim();
    ctx.fillStyle = '#2c2366';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2f7d4f';
    ctx.fillRect(0, H - 90, W, 90);
    const wood = (x1: number, y1: number, x2: number, y2: number, w: number) => {
      for (const [k, c] of [[w + 12, '#140f2e'], [w, '#b9803f']] as const) {
        ctx.lineCap = 'round';
        ctx.lineWidth = k;
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    };
    const loaded = now >= loadedAt;
    const reach = power * FULL;
    const bx = REST.x - Math.sin(angle) * reach;
    const by = REST.y + Math.cos(angle) * reach;
    const band = (x: number) => {
      ctx.lineCap = 'round';
      ctx.lineWidth = 15 - power * 6;
      ctx.strokeStyle = '#ff9f43';
      ctx.beginPath();
      ctx.moveTo(x, REST.y - 20);
      ctx.lineTo(loaded ? bx : REST.x + Math.sin((now - firedAt) / 18) * 16 * Math.max(0, 1 - (now - firedAt) / 300), loaded ? by : REST.y);
      ctx.stroke();
    };
    band(REST.x + 105);
    wood(REST.x, H - 60, REST.x, REST.y + 170, 40);
    wood(REST.x, REST.y + 170, REST.x - 105, REST.y - 30, 32);
    wood(REST.x, REST.y + 170, REST.x + 105, REST.y - 30, 32);
    if (loaded) {
      ctx.fillStyle = '#140f2e';
      ctx.beginPath();
      ctx.arc(bx, by, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(bx, by, 39, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.ellipse(bx - 13, by - 16, 12, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    band(REST.x - 105);
    // Power, up the side.
    ctx.fillStyle = '#140f2e';
    ctx.fillRect(22, 200, 34, 480);
    ctx.fillStyle = power > 0.85 ? '#ff5d73' : '#ffd166';
    ctx.fillRect(28, 206 + 468 * (1 - power), 22, 468 * power);
    if (now - cheerAt < 900) words(ctx, 'IN!', W / 2, 120 - (now - cheerAt) / 20, 90, '#6ee7b7');
    else if (!pull && v.phase === 'play' && now - firedAt > 4_000) words(ctx, 'Pull back, let go', W / 2, 110, 48);
    else if (v.phase === 'ready') words(ctx, 'Pull back, let go', W / 2, 110, 48);
  }

  return {
    update(raw) {
      const s = (raw as TossPlayerView).state;
      if (s && s.scored > scored) {
        cheerAt = performance.now();
        navigator.vibrate?.([30, 30, 60]);
      }
      scored = s?.scored ?? 0;
      game.update(raw);
    },
    destroy() {
      clearInterval(sending);
      game.destroy();
    },
  };
}
