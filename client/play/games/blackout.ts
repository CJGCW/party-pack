import { SIZE, isLit, tap, type BlackoutInput, type BlackoutPlayerView, type BlackoutState } from '../../../shared/games/blackout';
import { canvasGame, words } from '../canvasGame';
import { h } from '../dom';
import type { Controller } from '../main';

const W = 600;
const TOP = 74;
const H = TOP + W;
const PAD = 34;
const CELL = (W - PAD * 2) / SIZE;
/** After the last light goes out, how long the dark building's up before the next. */
const DARK_MS = 700;

/** The building: tap a window to switch it and its neighbours. */
export function createBlackout(root: HTMLElement, send: (input: unknown) => void): Controller {
  /** What's showing: taps show at once, and the server catches up. */
  let lights = 0;
  let taps = 0;
  let shown = '';
  /** Taps sent that the server hasn't answered yet. */
  let waiting = 0;
  let darkUntil = 0;
  let last = 0;
  /** When each window last switched, for its little pop. */
  const switched = new Array<number>(SIZE * SIZE).fill(-1e9);

  const restart = h('button', { type: 'button', class: 'gm-again' }, 'Start over');
  const game = canvasGame<BlackoutState>(
    root,
    {
      width: W,
      height: H,
      scoring: 'best',
      draw,
      status: (v) => (v.state ? `Building ${v.state.building + 1} · ${taps} ${taps === 1 ? 'tap' : 'taps'} (best ${v.state.fewest}) · ${v.boardScore} pts` : ''),
      score: (v) => `${v.state?.building ?? 0} ${v.state?.building === 1 ? 'building' : 'buildings'}, ${v.boardScore} points`,
    },
    restart,
  );
  const state = () => (game.view() as BlackoutPlayerView | null)?.state ?? null;

  game.canvas.addEventListener('pointerdown', (e) => {
    const s = state();
    if (!s || !game.live() || performance.now() < darkUntil) return;
    e.preventDefault();
    const { x, y } = game.at(e);
    const col = Math.floor((x - PAD) / CELL);
    const row = Math.floor((y - TOP - PAD) / CELL);
    if (col < 0 || col >= SIZE || row < 0 || row >= SIZE || lights === 0) return;
    const window = row * SIZE + col;
    const next = tap(lights, window);
    for (let i = 0; i < SIZE * SIZE; i++) if (isLit(next, i) !== isLit(lights, i)) switched[i] = performance.now();
    lights = next;
    taps++;
    waiting++;
    navigator.vibrate?.(12);
    send({ type: 'tap', building: s.building, window } satisfies BlackoutInput);
  });
  restart.addEventListener('click', () => {
    const s = state();
    if (!s || !game.live() || performance.now() < darkUntil) return;
    waiting++;
    send({ type: 'restart', building: s.building } satisfies BlackoutInput);
  });

  function draw(ctx: CanvasRenderingContext2D) {
    const now = performance.now();
    const dark = now < darkUntil;
    ctx.fillStyle = '#120d30';
    ctx.fillRect(0, 0, W, H);
    // The moon and a few stars, behind the roof.
    ctx.fillStyle = '#fff0c9';
    ctx.beginPath();
    ctx.arc(W - 74, 34, 22, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 9; i++) ctx.fillRect(40 + i * 52, 14 + ((i * 29) % 40), 4, 4);
    ctx.fillStyle = '#4a3f86';
    ctx.fillRect(10, TOP - 14, W - 20, 20);
    ctx.fillStyle = '#3a3174';
    ctx.fillRect(18, TOP, W - 36, H - TOP);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const on = !dark && isLit(lights, i);
      const pop = Math.max(0, 1 - (now - switched[i]) / 180) * 5;
      const x = PAD + (i % SIZE) * CELL + 9 - pop;
      const y = TOP + PAD + Math.floor(i / SIZE) * CELL + 9 - pop;
      const w = CELL - 18 + pop * 2;
      ctx.fillStyle = '#140f2e';
      ctx.beginPath();
      ctx.roundRect(x - 5, y - 5, w + 10, w + 10, 14);
      ctx.fill();
      ctx.fillStyle = on ? '#ffd166' : '#251d55';
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, 10);
      ctx.fill();
      if (on) {
        ctx.fillStyle = '#fff0c9';
        ctx.fillRect(x + 8, y + 8, w - 16, w * 0.32);
      }
      ctx.fillStyle = on ? '#b9803f' : '#140f2e';
      ctx.fillRect(x + w / 2 - 3, y, 6, w);
      ctx.fillRect(x, y + w / 2 - 3, w, 6);
    }
    if (dark) {
      words(ctx, 'Zzz…', W / 2, TOP + 250, 84, '#b2e8ff');
      words(ctx, `+${last}`, W / 2, TOP + 345, 58, '#ffd166');
    }
  }

  return {
    update(raw) {
      const next = raw as BlackoutPlayerView;
      const s = next.state;
      const key = `${next.seed}|${s?.building}`;
      if (s) {
        if (key !== shown) {
          if (shown.startsWith(`${next.seed}|`)) {
            darkUntil = performance.now() + DARK_MS;
            last = s.last;
            navigator.vibrate?.([20, 40, 20]);
          }
          shown = key;
          waiting = 0;
        } else waiting = Math.max(0, waiting - 1);
        // Mid-flurry, the taps still on their way are already showing.
        if (waiting === 0) {
          lights = s.lights;
          taps = s.taps;
        }
      }
      game.update(raw);
    },
    destroy: () => game.destroy(),
  };
}
