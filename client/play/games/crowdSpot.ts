import { STANDALONE_BOX, standaloneSvg } from '../../../shared/critterArt';
import type { Traits } from '../../../shared/critters';
import { CHEER_MS, FIELD_H, FIELD_W, MOST_MS, PAUSE_MS, WRONG_MS, clockAt, crowdFor, personAt, personUnder, type Crowd, type SpotInput, type SpotPlayerView } from '../../../shared/games/crowdSpot';
import { boardsInfo } from '../boards';
import { pieceIcon } from '../critterScreen';
import { h } from '../dom';
import type { Controller } from '../main';

/** Each robot's picture, this many pixels across. */
const ART_PX = 256;
/** When a clock runs out, how long you're shown where the wanted one was. */
const SHOW_MS = 2_600;
const LOW_MS = 5_000;

/** A robot's picture, drawn once: browsers are slow to draw an SVG over and over. */
function picture(t: Traits) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ART_PX;
  const img = new Image();
  img.onload = () => canvas.getContext('2d')!.drawImage(img, 0, 0, ART_PX, ART_PX);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg('b', t, ART_PX, { shadow: false }))}`;
  return canvas;
}

/** A poster of who's wanted, and the crowd they're in: find them and tap them. */
export function createCrowdSpot(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: SpotPlayerView | null = null;
  /** performance.now() at the start of the round. */
  let startedAt = 0;
  let phaseEndsAt = 0;
  let crowd: Crowd | null = null;
  let last: Crowd | null = null;
  let crowdKey = '';
  let pictures: HTMLCanvasElement[] = [];
  let lastPictures: HTMLCanvasElement[] = [];
  /** How the last crowd was standing when it was solved. */
  let lastMs = 0;
  /** Wrongly tapped in this crowd, and when and where. */
  const wrong = new Map<number, { at: number; x: number; y: number }>();
  let endedAt = 0;
  let endedMs = 0;
  let scale = 1;
  let size = '';
  let frame = 0;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const posterPic = h('div');
  const posterEl = h('div', { class: 'cs-poster' }, 'WANTED', posterPic);
  const secsEl = h('span', { class: 'cs-secs' });
  const countEl = h('span', { class: 'cs-count' });
  const barEl = h('i');
  const topEl = h('div', { class: 'cs-top' }, posterEl, h('div', { class: 'cs-side' }, h('div', { class: 'cs-clock' }, secsEl, countEl), h('div', { class: 'cs-bar' }, barEl)));
  const canvas = h('canvas', { class: 'po-canvas' }) as HTMLCanvasElement;
  const boardEl = h('div', { class: 'po-board pp-board' }, canvas);
  const infoTitle = h('div', { class: 'pd-info-title' });
  const infoLines = h('div', { class: 'pd-info-lines' });
  const infoEl = h('div', { class: 'pd-info' }, infoTitle, infoLines);
  root.append(h('div', { class: 'pd cs' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), topEl, boardEl, infoEl));
  const ctx = canvas.getContext('2d')!;

  const roundMs = () => (view?.phase === 'play' ? Math.max(0, performance.now() - startedAt) : 0);
  const going = () => !!view?.state && view.hasBoard && view.endedAtMs === null && (view.phase === 'ready' || view.phase === 'play');
  const showing = () => endedAt > 0 && performance.now() - endedAt < SHOW_MS && (view?.phase === 'play' || view?.phase === 'result');

  canvas.addEventListener('pointerdown', (e) => {
    if (!going() || view!.phase !== 'play' || !crowd) return;
    const s = view!.state!;
    const ms = roundMs() - s.from;
    if (ms < 0) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / scale;
    const y = (e.clientY - r.top) / scale;
    const who = personUnder(crowd, x, y, ms, new Set(wrong.keys()));
    if (who < 0) return;
    if (who !== crowd.answer) {
      wrong.set(who, { at: performance.now(), x, y });
      navigator.vibrate?.([40, 40, 40]);
    } else navigator.vibrate?.(20);
    send({ type: 'tap', crowd: s.found, who } satisfies SpotInput);
  });

  function fit() {
    const box = boardEl.getBoundingClientRect();
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const key = `${box.width}x${box.height}x${dpr}`;
    if (key === size || !box.width || !box.height) return;
    size = key;
    scale = Math.min(box.width / FIELD_W, (box.height - 8) / FIELD_H);
    canvas.width = Math.round(FIELD_W * scale * dpr);
    canvas.height = Math.round(FIELD_H * scale * dpr);
    canvas.style.width = `${Math.round(FIELD_W * scale)}px`;
    canvas.style.height = `${Math.round(FIELD_H * scale)}px`;
  }

  const botAt = (pic: HTMLCanvasElement, x: number, y: number, big = 1) => {
    const w = STANDALONE_BOX * big;
    ctx.drawImage(pic, x - w / 2, y - w / 2, w, w);
  };
  const words = (s: string, x: number, y: number, px: number, color: string) => {
    ctx.font = `700 ${px}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = px * 0.2;
    ctx.strokeStyle = '#140f2e';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  };

  /** Just the wanted one, lit up, where it was standing all along. */
  function found(c: Crowd, pics: HTMLCanvasElement[], ms: number, t: number, others: number) {
    ctx.globalAlpha = others;
    if (others > 0) c.people.forEach((p, i) => i !== c.answer && botAt(pics[p.who], ...xy(c, i, ms)));
    ctx.globalAlpha = 1;
    const [x, y] = xy(c, c.answer, ms);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(x, y, 74 + 5 * Math.sin(t / 90), 0, Math.PI * 2);
    ctx.fill();
    botAt(pics[0], x, y - Math.abs(Math.sin(t / 130)) * 22, 1.15);
    return [Math.max(80, Math.min(FIELD_W - 80, x)), y < 160 ? y + 125 : y - 95] as const;
  }
  const xy = (c: Crowd, i: number, ms: number): [number, number] => {
    const p = personAt(c, i, ms);
    return [p.x, p.y];
  };

  function draw() {
    fit();
    if (!crowd || !view?.state) return;
    const s = view.state;
    const now = performance.now();
    const ms = roundMs() - s.from;
    const px = canvas.width / FIELD_W;
    ctx.setTransform(px, 0, 0, px, 0, 0);
    const poster = !showing() && (view.phase === 'ready' || (ms < 0 && ms > CHEER_MS - PAUSE_MS));
    ctx.fillStyle = poster ? '#2c2366' : '#e6e1f4';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    if (showing()) {
      const [x, y] = found(crowd, pictures, endedMs, now - endedAt, 0.18);
      words('Here!', x, y, 44, '#ffd166');
    } else if (poster) {
      // The next one's poster, big, before the crowd turns up.
      ctx.save();
      ctx.translate(FIELD_W / 2, FIELD_H / 2);
      ctx.rotate(-0.03);
      ctx.fillStyle = '#f3dfb0';
      ctx.strokeStyle = '#8a5a34';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(-190, -250, 380, 500, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5a3416';
      ctx.font = '700 76px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WANTED', 0, -160);
      botAt(pictures[0], 0, 45, 3);
      ctx.restore();
    } else if (ms < 0 && last) {
      const [x, y] = found(last, lastPictures, lastMs, PAUSE_MS + ms, 0);
      words('+5', x, y, 60, '#4cd37a');
    } else {
      crowd.people.forEach((p, i) => {
        const w = wrong.get(i);
        // A wrong one flickers, then goes.
        if (w && (now - w.at > 600 || Math.floor((now - w.at) / 70) % 2)) return;
        botAt(pictures[p.who], ...xy(crowd!, i, ms));
      });
      for (const w of wrong.values()) {
        const t = (now - w.at) / 1000;
        if (t < 1) words(`−${WRONG_MS / 1000}`, Math.max(70, Math.min(FIELD_W - 70, w.x)), Math.max(70, w.y - 40 - t * 60), 64, '#ff5d73');
      }
    }
  }

  function clock() {
    if (!view?.state) return;
    const left = clockAt(view.state, roundMs());
    secsEl.textContent = String(Math.ceil(left / 1000));
    barEl.style.width = `${(left / MOST_MS) * 100}%`;
    topEl.classList.toggle('cs-low', left <= LOW_MS && view.phase === 'play');
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    timerEl.textContent = view.phase === 'ready' ? `Starting in ${secs}` : '';
  }

  let shown = '';
  function render() {
    if (!view) return;
    const board = going() || showing();
    const v = view;
    const key = `${board}|${v.phase}|${v.going}|${v.place}|${v.score}|${v.puzzleNumber}|${v.boardScore}`;
    if (key === shown) return;
    shown = key;
    headerEl.textContent = `Round ${v.puzzleNumber}/${v.totalPuzzles}`;
    scoreEl.textContent = `${v.score.toLocaleString()} pts`;
    countEl.textContent = `${v.boardScore} found`;
    topEl.hidden = boardEl.hidden = !board;
    infoEl.hidden = board;
    const finds = (o: { boardScore: number }) => `You found ${o.boardScore}`;
    const { title, lines } = boardsInfo(v, 'best', { ended: (o) => `Time's up! ${finds(o)}`, score: finds });
    infoTitle.textContent = title;
    infoLines.replaceChildren(...lines.map((l) => h('div', {}, l)));
  }

  function loop() {
    render();
    if (!boardEl.hidden) {
      clock();
      draw();
    }
    frame = requestAnimationFrame(loop);
  }
  loop();

  return {
    update(raw) {
      const before = view;
      const was = roundMs();
      view = raw as SpotPlayerView;
      phaseEndsAt = performance.now() + view.msLeft;
      startedAt = performance.now() - view.roundMs;
      const s = view.state;
      if (!s) return;
      if (view.endedAtMs === null) endedAt = 0;
      else if (!endedAt && before && before.endedAtMs === null) {
        endedAt = performance.now();
        endedMs = Math.max(0, was - s.from);
      }
      const key = `${view.seed}|${s.found}`;
      if (key === crowdKey) return;
      crowdKey = key;
      last = before?.seed === view.seed ? crowd : null;
      lastPictures = pictures;
      lastMs = before?.state ? Math.max(0, was - before.state.from) : 0;
      crowd = crowdFor(view.seed, s.found);
      pictures = crowd.cast.map(picture);
      wrong.clear();
      posterPic.replaceChildren(pieceIcon({ k: 'b', t: crowd.cast[0] }));
    },
    destroy() {
      cancelAnimationFrame(frame);
      root.replaceChildren();
    },
  };
}
