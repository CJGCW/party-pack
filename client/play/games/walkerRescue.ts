import { CELL, COLS, ROWS, SKILLS, WALKERS, WALKER_LEVELS, WALKER_TALL, walkerArt, type Mark, type RescueInput, type RescuePlayerView, type Skill } from '../../../shared/games/walkerRescue';
import { STANDALONE_BOX, standaloneSvg } from '../../../shared/critterArt';
import { boardsClock, boardsInfo, isPlaying } from '../boards';
import { h } from '../dom';
import type { Controller } from '../main';

const SKILL_NAMES: Record<Skill, string> = { block: 'Block', dig: 'Dig', build: 'Build', float: 'Float' };
const W = COLS * CELL;
const H = ROWS * CELL;

/** Your level: pick a skill, then tap the level to put it there (tap one again to take it back). */
export function createWalkerRescue(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: RescuePlayerView | null = null;
  let phaseEndsAt = 0;
  let chosen: Skill | null = null;
  let scale = 1;
  /** The walkers' pictures, each made when it's first out. */
  const art = new Map<number, HTMLImageElement>();
  const artFor = (id: number) => {
    let img = art.get(id);
    if (!img) {
      img = new Image();
      const { kind, traits } = walkerArt(id);
      img.src = `data:image/svg+xml;base64,${btoa(standaloneSvg(kind, traits, 96, { shadow: false }))}`;
      art.set(id, img);
    }
    return img;
  };

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const msgEl = h('div', { class: 'po-points' });
  const canvas = h('canvas', { class: 'po-canvas' }) as HTMLCanvasElement;
  const boardEl = h('div', { class: 'po-board pp-board' }, canvas);
  const trayEl = h('div', { class: 'pp-tray' });
  const playEl = h('div', { class: 'pd-aim' }, boardEl, trayEl);
  const infoTitle = h('div', { class: 'pd-info-title' });
  const infoLines = h('div', { class: 'pd-info-lines' });
  const infoEl = h('div', { class: 'pd-info' }, infoTitle, infoLines);
  root.append(h('div', { class: 'pd po' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), msgEl, playEl, infoEl));
  const ctx = canvas.getContext('2d')!;

  canvas.addEventListener('pointerdown', (e) => {
    const s = view?.state;
    if (!s || !view || view.phase !== 'play' || !isPlaying(view)) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / scale / CELL);
    const y = Math.floor((e.clientY - r.top) / scale / CELL);
    // Without a skill picked, a tap can still take one back (the server says whether there's one there).
    if (!chosen && !s.marks.some((m) => Math.abs(m.x - x) <= 2 && Math.abs(m.y - y) <= 3)) {
      msgEl.textContent = 'Pick a skill first!';
      return;
    }
    navigator.vibrate?.(15);
    send({ type: 'place', skill: chosen, x, y } satisfies RescueInput);
  });

  /** A placed skill, drawn on the cell a walker stands in. */
  function drawMark(m: Mark) {
    const x = m.x * CELL + CELL / 2;
    const foot = (m.y + 1) * CELL;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    if (m.skill === 'block') {
      // A little striped barrier.
      ctx.fillStyle = '#ff5d73';
      ctx.fillRect(x - 4, foot - 18, 8, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 4, foot - 13, 8, 3);
      ctx.fillRect(x - 4, foot - 6, 8, 3);
    } else if (m.skill === 'dig') {
      // A shovel-down arrow.
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(x - 6, foot - 12);
      ctx.lineTo(x + 6, foot - 12);
      ctx.lineTo(x, foot - 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x - 2, foot - 20, 4, 9);
    } else if (m.skill === 'build') {
      // Steps going up.
      ctx.fillStyle = '#5ec8f2';
      for (let i = 0; i < 3; i++) ctx.fillRect(x - 6 + i * 4, foot - 4 - i * 4, 12 - i * 4, 4);
    } else {
      // An umbrella.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, foot - 10, 7, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x, foot - 10);
      ctx.lineTo(x, foot - 2);
      ctx.stroke();
    }
  }

  function draw() {
    const s = view?.state;
    if (!s) return;
    const box = boardEl.getBoundingClientRect();
    scale = Math.min(box.width / W, box.height / H) || 0.4;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    canvas.style.width = `${Math.round(W * scale)}px`;
    canvas.style.height = `${Math.round(H * scale)}px`;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.fillStyle = '#2a2160';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < s.grid.length; i++) {
      const ch = s.grid[i];
      if (ch === '.') continue;
      ctx.fillStyle = ch === 'S' ? '#7d7896' : '#8f5f34';
      ctx.fillRect((i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL);
    }
    const exit = WALKER_LEVELS[s.level].exit;
    ctx.fillStyle = '#4cd37a';
    ctx.fillRect(exit.x * CELL - 12, (exit.y - 3) * CELL, 24, 3 * CELL);
    for (const m of s.marks) drawMark(m);
    for (const w of s.walkers) {
      const img = artFor(w.id);
      const size = (WALKER_TALL * STANDALONE_BOX) / 100;
      // (Until its picture's in, the next update draws it.)
      if (img.complete && img.naturalWidth) ctx.drawImage(img, w.x * CELL + CELL / 2 - size / 2, (w.y + 1) * CELL + 1 - size * 0.929, size, size);
    }
  }

  function renderTray() {
    const s = view?.state;
    if (!s) return;
    trayEl.replaceChildren(
      ...SKILLS.filter((k) => s.skills[k] !== undefined).map((k) => {
        const left = s.skills[k] ?? 0;
        const b = h('button', { type: 'button', class: chosen === k ? 'on' : '' }, `${SKILL_NAMES[k]} ×${left}`) as HTMLButtonElement;
        b.disabled = left <= 0;
        b.addEventListener('click', () => {
          chosen = chosen === k ? null : k;
          msgEl.textContent = chosen ? `Tap the level to put a ${SKILL_NAMES[chosen].toLowerCase()} there` : '';
          renderTray();
        });
        return b;
      }),
    );
  }

  function render() {
    if (!view) return;
    const v = view;
    const s = v.state;
    headerEl.textContent = `Round ${v.puzzleNumber}/${v.totalPuzzles}`;
    scoreEl.textContent = `${v.score.toLocaleString()} pts`;
    const playing = isPlaying(v);
    playEl.hidden = !playing;
    infoEl.hidden = playing;
    if (s) {
      if (chosen && (s.skills[chosen] ?? 0) <= 0) chosen = null;
      if (!chosen) msgEl.textContent = `${WALKER_LEVELS[s.level].name}: ${s.saved} of ${WALKERS} saved, ${s.lost} lost`;
    }
    renderTray();
    const info = boardsInfo(v, 'best', { ended: () => `${s?.saved ?? 0} saved!`, score: () => `${s?.saved ?? 0} saved` });
    infoTitle.textContent = info.title;
    infoLines.replaceChildren(...info.lines.map((l) => h('div', {}, l)));
    draw();
  }

  function tick() {
    if (!view) return;
    const clock = boardsClock(view, phaseEndsAt);
    timerEl.textContent = clock.text;
    timerEl.classList.toggle('low', clock.low);
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      view = raw as RescuePlayerView;
      phaseEndsAt = performance.now() + view.msLeft;
      render();
      tick();
    },
    destroy() {
      clearInterval(interval);
      root.replaceChildren();
    },
  };
}
