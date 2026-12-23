import type { BoardsPlayerView, BoardsScoring } from '../../shared/boards';
import { boardsClock, boardsInfo, isPlaying } from './boards';
import { h } from './dom';

/** What a canvas game says about itself. `P` is its own part of the phone's view. */
export interface CanvasGameOptions<P> {
  /** The board's size, in its own units. It's scaled to fit the phone. */
  width: number;
  height: number;
  scoring: BoardsScoring;
  /** Draws the board, every frame it's showing, `ms` into the round. */
  draw(ctx: CanvasRenderingContext2D, view: BoardsPlayerView<P>, ms: number): void;
  /** The line over the board. */
  status?(view: BoardsPlayerView<P>): string;
  /** How a run went, for the result. */
  score(view: BoardsPlayerView<P>): string;
  /** What to say when a run's over before the round is. */
  ended?(view: BoardsPlayerView<P>): string;
  /** Keep the board up this long after a run ends, to show how it ended. */
  lingerMs?: number;
}

/**
 * A phone screen that's mostly one canvas: the header, the clock, a line of status, the board
 * (fitted to the screen and drawn every frame) and what shows in its place between runs. A game
 * listens to `canvas` itself, and turns a touch into board units with `at`.
 */
export function canvasGame<P>(root: HTMLElement, options: CanvasGameOptions<P>, under?: HTMLElement) {
  let view: BoardsPlayerView<P> | null = null;
  let phaseEndsAt = 0;
  /** performance.now() at the start of the round. */
  let startedAt = 0;
  let endedAt = 0;
  let scale = 1;
  let fitted = '';
  let frame = 0;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const statusEl = h('div', { class: 'po-points' });
  const canvas = h('canvas', { class: 'po-canvas' }) as HTMLCanvasElement;
  const boardEl = h('div', { class: 'po-board pp-board' }, canvas);
  const infoTitle = h('div', { class: 'pd-info-title' });
  const infoLines = h('div', { class: 'pd-info-lines' });
  const infoEl = h('div', { class: 'pd-info' }, infoTitle, infoLines);
  root.append(h('div', { class: 'pd' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), statusEl, boardEl, ...(under ? [under] : []), infoEl));
  const ctx = canvas.getContext('2d')!;

  const roundMs = () => (view?.phase === 'play' ? Math.max(0, performance.now() - startedAt) : 0);
  const showing = () => !!view?.state && (isPlaying(view) || (endedAt > 0 && performance.now() - endedAt < (options.lingerMs ?? 0)));

  function fit() {
    const box = boardEl.getBoundingClientRect();
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const key = `${box.width}x${box.height}x${dpr}`;
    if (key === fitted || !box.width || !box.height) return;
    fitted = key;
    scale = Math.min(box.width / options.width, (box.height - 8) / options.height);
    canvas.width = Math.round(options.width * scale * dpr);
    canvas.height = Math.round(options.height * scale * dpr);
    canvas.style.width = `${Math.round(options.width * scale)}px`;
    canvas.style.height = `${Math.round(options.height * scale)}px`;
  }

  function loop() {
    frame = requestAnimationFrame(loop);
    if (!view) return;
    const v = view;
    const on = showing();
    boardEl.hidden = statusEl.hidden = !on;
    if (under) under.hidden = !on;
    infoEl.hidden = on;
    const clock = boardsClock(v, phaseEndsAt);
    timerEl.textContent = clock.text;
    timerEl.classList.toggle('low', clock.low);
    if (!on) return;
    statusEl.textContent = options.status?.(v) ?? '';
    fit();
    const px = canvas.width / options.width;
    ctx.setTransform(px, 0, 0, px, 0, 0);
    options.draw(ctx, v, roundMs());
  }
  loop();

  return {
    canvas,
    view: () => view,
    roundMs,
    /** Playing right now: past the countdown, and their run isn't over. */
    live: () => !!view?.state && view.phase === 'play' && isPlaying(view),
    /** Where a touch is on the board, in its units. */
    at(e: PointerEvent) {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    },
    update(raw: unknown) {
      const next = raw as BoardsPlayerView<P>;
      if (next.endedAtMs === null) endedAt = 0;
      else if (!endedAt && view?.endedAtMs === null) endedAt = performance.now();
      view = next;
      phaseEndsAt = performance.now() + next.msLeft;
      startedAt = performance.now() - next.roundMs;
      headerEl.textContent = `Round ${next.puzzleNumber}/${next.totalPuzzles}`;
      scoreEl.textContent = `${next.score.toLocaleString()} pts`;
      const { title, lines } = boardsInfo(next, options.scoring, { ended: options.ended && ((v) => options.ended!(v as BoardsPlayerView<P>)), score: (v) => options.score(v as BoardsPlayerView<P>) });
      infoTitle.textContent = title;
      infoLines.replaceChildren(...lines.map((l) => h('div', {}, l)));
    },
    destroy() {
      cancelAnimationFrame(frame);
      root.replaceChildren();
    },
  };
}

/** Text on a canvas, in the app's font, outlined so it reads over anything. */
export function words(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color = '#ffffff', outline = '#140f2e') {
  ctx.font = `700 ${px}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = px * 0.18;
    ctx.strokeStyle = outline;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/** Remembers which finger is doing what: `capture` keeps a drag going when it leaves the canvas. */
export function capture(el: HTMLElement, e: PointerEvent) {
  e.preventDefault();
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // A synthetic event (in testing) can't be captured.
  }
}
