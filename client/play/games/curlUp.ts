import { AUTO_POWER, CURL, DRAG, LINE_UP, MAX_ANGLE, SPEED, THROW_X, VIEW_X, stonesEach, type CurlInput, type CurlPlayerView } from '../../../shared/games/curlUp';
import { ordinal } from '../boards';
import { capture, words } from '../canvasGame';
import { h } from '../dom';
import type { Controller } from '../main';

const W = 600;
/** The aim goes to the server at most this often. */
const SEND_MS = 90;
/** A finger moving up this far is a flick (before that, it's lining up). */
const FLICK_PX = 26;
/** Flicks, in screen heights a second: the softest that counts, and full power. */
const FLICK = { min: 0.35, max: 4.2 };
/** A flick that turns this much (radians) from its first half to its second is full curl. */
const FULL_TURN = 0.45;

/** Your end of the ice: line up, flick, and off it slides, up to the TV. */
export function createCurlUp(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: CurlPlayerView | null = null;
  let phaseEndsAt = 0;
  let lineUp = 0;
  let sentLineUp = 0;
  let turnKey = '';
  let touch: { id: number; startX: number; from: number; path: { x: number; y: number; t: number }[]; flicking: boolean } | null = null;
  /** The stone just thrown, while it's still on the phone. */
  let threw: { at: number; speed: number; angle: number; curl: number } | null = null;
  let frame = 0;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const hintEl = h('div', { class: 'po-points' });
  const canvas = h('canvas', { class: 'sz-lane' }) as HTMLCanvasElement;
  const iceEl = h('div', { class: 'sz-wrap' }, canvas);
  const infoTitle = h('div', { class: 'pd-info-title' });
  const infoLines = h('div', { class: 'pd-info-lines' });
  const infoEl = h('div', { class: 'pd-info' }, infoTitle, infoLines);
  const statsEl = h('div', { class: 'pd-stats' });
  root.append(h('div', { class: 'pd' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), hintEl, iceEl, infoEl, statsEl));
  const ctx = canvas.getContext('2d')!;

  const mine = () => !!view && view.me >= 0 && view.turn === view.me;
  const aiming = () => mine() && view!.phase === 'aim' && !threw;

  /** How far the stone's got, in the TV's units, or null once it's gone. */
  const gone = () => {
    if (!threw || !mine() || (view!.phase !== 'aim' && view!.phase !== 'slide')) return null;
    const t = (performance.now() - threw.at) / 1000;
    const slid = Math.min(t, threw.speed / DRAG);
    const up = threw.speed * slid - (DRAG * slid * slid) / 2;
    // A soft one stops short of the TV. It's shown lying there a moment.
    return up > VIEW_X - THROW_X + 60 || t > threw.speed / DRAG + 0.6 ? null : { up, across: up * Math.sin(threw.angle) + (threw.curl * CURL * 0.7 * slid * slid) / 2 };
  };

  canvas.addEventListener('pointerdown', (e) => {
    capture(canvas, e);
    if (!aiming() || touch) return;
    touch = { id: e.pointerId, startX: e.clientX, from: lineUp, path: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }], flicking: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touch?.id !== e.pointerId) return;
    touch.path.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (!touch.flicking && touch.path[0].y - e.clientY > FLICK_PX) {
      // From here it's a flick: it starts where the finger turned up the ice.
      touch.flicking = true;
      touch.path = touch.path.slice(-3);
    }
    if (!touch.flicking) lineUp = Math.max(-1, Math.min(1, touch.from + ((e.clientX - touch.startX) / canvas.getBoundingClientRect().width) * 2.4));
  });
  canvas.addEventListener('pointerup', (e) => {
    if (touch?.id !== e.pointerId) return;
    const t = touch;
    touch = null;
    if (!t.flicking || !aiming()) return;
    const { path } = t;
    const end = path[path.length - 1];
    const recent = path.filter((p) => end.t - p.t <= 110);
    const from = recent[0] ?? path[0];
    const speed = (Math.hypot(end.x - from.x, end.y - from.y) / Math.max(1, end.t - from.t)) * 1000 / window.innerHeight;
    if (speed < FLICK.min) return;
    const dir = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.x - a.x, a.y - b.y);
    const mid = path[Math.floor(path.length / 2)];
    const turn = path.length >= 5 ? dir(mid, end) - dir(path[0], mid) : 0;
    // Evened out, so the middle of the range isn't a hair's breadth.
    const power = Math.sqrt(Math.max(0, Math.min(1, (speed - FLICK.min) / (FLICK.max - FLICK.min))));
    const angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, dir(path[0], end) * 0.35));
    const curl = Math.max(-1, Math.min(1, turn / FULL_TURN));
    threw = { at: performance.now(), speed: SPEED.min + (SPEED.max - SPEED.min) * power, angle, curl };
    navigator.vibrate?.(40);
    send({ type: 'throw', y: lineUp, angle, power, curl } satisfies CurlInput);
  });
  canvas.addEventListener('pointercancel', () => (touch = null));

  const sending = setInterval(() => {
    if (!aiming() || Math.abs(lineUp - sentLineUp) <= 0.01) return;
    sentLineUp = lineUp;
    send({ type: 'lineUp', y: lineUp } satisfies CurlInput);
  }, SEND_MS);

  function ring(x: number, y: number, r: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  /** A Wumble, curled up asleep, with its player's colour round it. */
  function stone(x: number, y: number, r: number, color: string) {
    ring(x, y, r * 1.08, '#140f2e');
    ring(x, y, r, color);
    ctx.fillStyle = '#34176f';
    ctx.beginPath();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      ctx.lineTo(x + Math.cos(a) * r * (0.79 + 0.06 * Math.cos(a * 10)), y + Math.sin(a) * r * (0.79 + 0.06 * Math.cos(a * 10)));
    }
    ctx.fill();
    ring(x, y, r * 0.7, '#a274f7');
    ring(x + r * 0.1, y + r * 0.16, r * 0.42, '#dfcbff');
    ctx.strokeStyle = '#20142f';
    ctx.lineWidth = r * 0.08;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + side * r * 0.27, y - r * 0.12, r * 0.15, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y + r * 0.12, r * 0.12, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  function draw() {
    const box = iceEl.getBoundingClientRect();
    if (!box.width || !box.height || !view) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const [w, hgt] = [Math.round(box.width * dpr), Math.round(box.height * dpr)];
    if (canvas.width !== w || canvas.height !== hgt) {
      canvas.width = w;
      canvas.height = hgt;
      canvas.style.width = `${box.width}px`;
      canvas.style.height = `${box.height}px`;
    }
    const px = w / W;
    const H = hgt / px;
    ctx.setTransform(px, 0, 0, px, 0, 0);
    const color = view.players[view.me]?.color ?? '#ff5d73';
    ctx.fillStyle = '#dff1fb';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 26; i++) ctx.fillRect((i * 173) % W, (i * 97) % H, 60, 3);
    ctx.fillStyle = '#5ec8f2';
    ctx.fillRect(W / 2 - 2, 0, 4, H);
    const lane = (W / 2 - 100) / LINE_UP;
    const slid = gone();
    // The top of the phone's where the TV takes over.
    const x = W / 2 + (lineUp * LINE_UP + (slid?.across ?? 0)) * lane;
    const y = H - 150 - ((slid?.up ?? 0) * (H - 150)) / (VIEW_X - THROW_X);
    ctx.fillStyle = '#ff5d73';
    ctx.fillRect(0, H - 260, W, 8);
    if (slid) {
      words(ctx, 'Look up!', W / 2, H * 0.3, 70);
      stone(x, y, 84, color);
      return;
    }
    // The way it'll go, if it's flicked straight.
    ctx.setLineDash([16, 18]);
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(20, 15, 46, 0.28)';
    ctx.beginPath();
    ctx.moveTo(x, y - 95);
    ctx.lineTo(x, 40);
    ctx.stroke();
    ctx.setLineDash([]);
    if (touch?.flicking && touch.path.length > 1) {
      const r = canvas.getBoundingClientRect();
      ctx.strokeStyle = color;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const p of touch.path) ctx.lineTo(((p.x - r.left) / box.width) * W, ((p.y - r.top) / box.height) * H);
      ctx.stroke();
    }
    stone(x, y, 84, color);
    words(ctx, '◀ ▶', W / 2, H - 32, 30, '#6a86a8', '');
    if (!touch) {
      words(ctx, 'Flick up', W / 2, H * 0.3, 70);
      words(ctx, 'Curve it to curl', W / 2, H * 0.3 + 66, 38);
    }
  }

  function loop() {
    frame = requestAnimationFrame(loop);
    if (!view) return;
    const mineToThrow = aiming();
    const on = mineToThrow || gone() !== null;
    iceEl.hidden = hintEl.hidden = !on;
    infoEl.hidden = on;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    timerEl.textContent = mineToThrow ? `${secs}s` : '';
    timerEl.classList.toggle('low', mineToThrow && secs <= 3);
    if (on) draw();
  }
  loop();

  return {
    update(raw) {
      const next = raw as CurlPlayerView;
      const key = `${next.puzzleNumber}|${next.stone}|${next.turn}`;
      if (next.phase === 'aim' && (key !== turnKey || view?.phase !== 'aim')) {
        turnKey = key;
        lineUp = sentLineUp = next.lineUp;
        threw = null;
        touch = null;
        if (next.turn === next.me) navigator.vibrate?.([60, 60, 60]);
      }
      // Out of time, it goes by itself.
      if (view?.phase === 'aim' && next.phase === 'slide' && next.turn === next.me && !threw) threw = { at: performance.now(), speed: SPEED.min + (SPEED.max - SPEED.min) * AUTO_POWER, angle: 0, curl: 0 };
      view = next;
      phaseEndsAt = performance.now() + next.msLeft;
      const me = next.players[next.me];
      const who = next.players[next.turn];
      headerEl.textContent = `Round ${next.puzzleNumber}/${next.totalPuzzles}`;
      scoreEl.textContent = `${next.score.toLocaleString()} pts`;
      hintEl.textContent = aiming() ? 'Drag to line up, then flick up' : 'It’s on its way to the TV';
      let title = '';
      const lines: string[] = [];
      if (next.phase === 'gameEnd') {
        title = 'Round scores';
        lines.push(`You got +${(me?.gamePoints ?? 0).toLocaleString()} this round. Look at the TV!`);
      } else if (!me) {
        title = 'Watch the TV!';
        lines.push("You'll get stones next round.");
      } else if (next.phase === 'score') {
        title = me.place === 1 && me.worth > 0 ? 'Top of the round!' : 'Round over';
        lines.push(`Your stones scored ${me.worth}`, `${ordinal(me.place ?? 1)} place`, `+${me.points.toLocaleString()} points`);
      } else {
        title = next.turn === next.me ? 'Watch it go!' : `${who?.name ?? ''} to throw`;
        const order = next.players.map((_, i) => (next.turn + 1 + i) % next.players.length);
        if (next.turn !== next.me && order[0] === next.me && me.left > 0) lines.push('You’re next!');
        lines.push(`${me.left} of your ${stonesEach(next.players.length)} stones left`);
      }
      infoTitle.textContent = title;
      infoLines.replaceChildren(...lines.map((l) => h('div', {}, l)));
      statsEl.textContent = me && (next.phase === 'aim' || next.phase === 'slide') ? `As they lie, your stones are worth ${me.worth}` : '';
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearInterval(sending);
      root.replaceChildren();
    },
  };
}
