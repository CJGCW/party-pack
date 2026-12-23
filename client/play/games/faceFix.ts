import { GRIPS, PASS, clampPull, plainFace, stretch, targetFor, type Face, type FixInput, type FixPlayerView, type Point } from '../../../shared/games/faceFix';
import { drawFace } from '../../faceArt';
import ballPicture from '../../img/ball.webp';
import { ordinal } from '../boards';
import { h } from '../dom';
import type { Controller } from '../main';

const SEND_MS = 150;
/** Half the room a face needs, in face units, across and down: ears, whiskers and well pulled cheeks. */
const ROOM: Point = [1.32, 1.42];
/** The ears stick up further than the chin hangs down, so the middle of the face sits this much lower. */
const LOW = 0.1;
/** How near a finger has to be to grab something, in face units. */
const REACH = 0.55;
/** How the skin springs back after a tug. */
const SPRING = 520;
const DAMPING = 15;

/** A canvas the size it's shown at, ready to draw on in CSS pixels. */
function ready(canvas: HTMLCanvasElement, w: number, hgt: number) {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const [pw, ph] = [Math.round(w * dpr), Math.round(hgt * dpr)];
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${hgt}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hgt);
  return ctx;
}

/** A rubber face: grab a bit, pull it about, and lock it in when it matches the TV. */
export function createFaceFix(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: FixPlayerView | null = null;
  let phaseEndsAt = 0;
  let face: Face = plainFace();
  /** The face as it's drawn: it wobbles its way to `face`. */
  let shown: Face = plainFace();
  let speed: Face = plainFace();
  let look: Point = [0, 0];
  let faceKey = '';
  let touched = false;
  /** The grip being pulled: which finger, and where the finger and the grip were to start with. */
  let held: { grip: number; id: number; from: Point; was: Point; at: Point } | null = null;
  let tapped = { grip: -1, at: 0 };
  let frame = 0;
  let last = 0;
  let unit = 100;
  let sent = '';
  let compared = '';

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const canvas = h('canvas', { class: 'ff-canvas' }) as HTMLCanvasElement;
  const boardEl = h('div', { class: 'ff-board' }, canvas);
  const hintEl = h('div', { class: 'pd-hint' });
  const againBtn = h('button', { type: 'button', class: 'ff-again' }, 'Start again') as HTMLButtonElement;
  const lockBtn = h('button', { type: 'button', class: 'pd-fire' }, 'Lock it in') as HTMLButtonElement;
  const editEl = h('div', { class: 'pd-aim' }, hintEl, boardEl, h('div', { class: 'pd-buttons ff-buttons' }, againBtn, lockBtn));
  const infoTitle = h('div', { class: 'pd-info-title' });
  const theirs = h('canvas') as HTMLCanvasElement;
  const yours = h('canvas') as HTMLCanvasElement;
  const pairEl = h('div', { class: 'ff-pair' }, h('figure', {}, theirs, h('figcaption', {}, 'The TV')), h('figure', {}, yours, h('figcaption', {}, 'Yours')));
  const infoLines = h('div', { class: 'pd-info-lines' });
  const tadaEl = h('div', { class: 'ff-tada', 'aria-hidden': 'true' });
  const infoEl = h('div', { class: 'pd-info' }, infoTitle, pairEl, infoLines);
  root.append(h('div', { class: 'pd' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), editEl, infoEl, tadaEl));

  const editing = () => !!view?.state && view.phase === 'aim' && view.hasBoard && !view.locked;

  /** A perfect match: Ball himself, and little Balls raining down. */
  function celebrate() {
    navigator.vibrate?.([40, 60, 40, 60, 160]);
    const rain = Array.from({ length: 22 }, () => {
      const img = h('img', { src: ballPicture, alt: '', class: 'ff-bit' });
      const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540);
      img.style.cssText = `left:${(Math.random() * 96).toFixed(1)}%;width:${(24 + Math.random() * 26).toFixed(0)}px;--spin:${spin.toFixed(0)}deg;animation-delay:${(Math.random() * 1.8).toFixed(2)}s;animation-duration:${(1.8 + Math.random() * 1.4).toFixed(2)}s`;
      return img;
    });
    tadaEl.replaceChildren(...rain, h('img', { src: ballPicture, alt: '', class: 'ff-big' }));
  }

  /** Lets the skin wobble for `secs`; true while it's still moving. */
  function wobble(secs: number) {
    let moving = false;
    face.forEach((to, i) => {
      const pull = held?.grip === i;
      for (const k of [0, 1] as const) {
        const gap = to[k] - shown[i][k];
        if (pull) {
          speed[i][k] = speed[i][k] * 0.7 + (gap / Math.max(secs, 0.004)) * 0.3;
          shown[i][k] = to[k];
        } else {
          speed[i][k] += (gap * SPRING - speed[i][k] * DAMPING) * secs;
          shown[i][k] += speed[i][k] * secs;
        }
        if (Math.abs(gap) > 0.0005 || Math.abs(speed[i][k]) > 0.005) moving = true;
      }
    });
    return moving;
  }

  function draw() {
    const box = boardEl.getBoundingClientRect();
    const [w, hgt] = [Math.floor(box.width), Math.floor(box.height)];
    if (!w || !hgt) return;
    unit = Math.min(w / ROOM[0], hgt / ROOM[1]) / 2;
    const ctx = ready(canvas, w, hgt);
    const [cx, cy] = [w / 2, hgt / 2 + LOW * unit];
    drawFace(ctx, shown, cx, cy, unit, look);
    // Where it can be grabbed.
    GRIPS.forEach(({ at }, i) => {
      const on = held?.grip === i;
      if (held && !on) return;
      const [x, y] = stretch(shown, ...at);
      ctx.beginPath();
      ctx.arc(cx + x * unit, cy + y * unit, on ? 13 : 6, 0, Math.PI * 2);
      ctx.fillStyle = on ? 'rgba(255, 209, 102, 0.35)' : 'rgba(255, 255, 255, 0.5)';
      ctx.fill();
      ctx.lineWidth = on ? 3 : 1.5;
      ctx.strokeStyle = on ? '#ffd166' : 'rgba(20, 15, 46, 0.7)';
      ctx.stroke();
    });
  }

  function loop(now: number) {
    frame = 0;
    if (!editing()) return;
    const secs = Math.min(0.03, (now - last) / 1000 || 0.016);
    last = now;
    let moving = wobble(secs / 2);
    moving = wobble(secs / 2) || moving;
    // His eyes follow what's being pulled.
    const to: Point = held ? [held.at[0] / 1.2, held.at[1] / 1.2] : [0, 0];
    look = look.map((v, k) => v + (Math.max(-1, Math.min(1, to[k])) - v) * 0.18) as Point;
    draw();
    if (moving || held || Math.hypot(look[0] - to[0], look[1] - to[1]) > 0.01) wake();
  }
  const wake = () => (frame ||= requestAnimationFrame(loop));

  /** A finger's place on the face, in face units. */
  const point = (e: PointerEvent): Point => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left - r.width / 2) / unit, (e.clientY - r.top - r.height / 2) / unit - LOW];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!editing() || held) return;
    e.preventDefault();
    const at = point(e);
    const near = GRIPS.map((g, grip) => ({ grip, far: Math.hypot(...(stretch(face, ...g.at).map((v, k) => v - at[k]) as Point)) })).sort((a, b) => a.far - b.far)[0];
    if (near.far > REACH) return;
    // A second tap in the same place lets it spring back.
    const again = tapped.grip === near.grip && performance.now() - tapped.at < 350;
    tapped = { grip: again ? -1 : near.grip, at: performance.now() };
    if (again) {
      face[near.grip] = [0, 0];
      return wake();
    }
    held = { grip: near.grip, id: e.pointerId, from: at, was: face[near.grip], at };
    navigator.vibrate?.(8);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic event (in testing) can't be captured.
    }
    wake();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!held || held.id !== e.pointerId) return;
    held.at = point(e);
    face[held.grip] = clampPull(held.grip, [held.was[0] + held.at[0] - held.from[0], held.was[1] + held.at[1] - held.from[1]]);
    if (!touched) {
      touched = true;
      render();
    }
    wake();
  });
  const letGo = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    // Twang!
    speed[held.grip] = speed[held.grip].map((v) => Math.max(-3, Math.min(3, v * 0.6))) as Point;
    held = null;
    wake();
  };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
  againBtn.addEventListener('click', () => {
    if (!editing()) return;
    held = null;
    face = plainFace();
    wake();
  });
  lockBtn.addEventListener('click', () => {
    if (!editing()) return;
    held = null;
    navigator.vibrate?.(30);
    send({ type: 'fire', face } satisfies FixInput);
  });

  const sender = setInterval(() => {
    if (!editing() || !touched) return;
    const key = JSON.stringify(face);
    if (key === sent) return;
    sent = key;
    send({ type: 'aim', face } satisfies FixInput);
  }, SEND_MS);

  function render() {
    if (!view) return;
    const v = view;
    const s = v.state;
    headerEl.textContent = `Round ${v.puzzleNumber}/${v.totalPuzzles} · Face ${v.volley}/${v.totalVolleys}`;
    scoreEl.textContent = `${v.score.toLocaleString()} pts`;
    if (s) {
      const key = `${v.seed}|${s.face}`;
      if (key !== faceKey) {
        faceKey = key;
        face = plainFace();
        shown = plainFace();
        speed = plainFace();
        held = null;
        touched = false;
        sent = '';
      }
    }
    const on = editing();
    editEl.hidden = !on;
    infoEl.hidden = on;
    hintEl.textContent = touched ? 'Double tap a dot to let it spring back.' : 'Grab a dot and pull!';
    let title = '';
    const lines: string[] = [];
    const comparing = v.phase === 'fly' && !!s && v.hasBoard;
    if (!v.hasBoard) title = "You'll get a Ball next round.";
    else if (v.phase === 'aim') title = `Locked in! ${v.lockedCount} of ${v.playing} done`;
    else if (v.phase === 'fly') {
      title = `${s?.match ?? 0}% match!`;
      if ((s?.match ?? 0) < PASS) lines.push(`Under ${PASS}% doesn’t count.`);
    }
    else if (v.phase === 'result') {
      title = v.place === 1 ? 'You fixed yo’ Ball!' : 'Round over';
      if (v.place !== null) lines.push(`${ordinal(v.place)} place`);
      lines.push(`+${v.points.toLocaleString()} points`);
    } else {
      title = 'Round scores';
      lines.push(`You got +${v.gamePoints.toLocaleString()} this round. Look at the TV!`);
    }
    infoTitle.textContent = title;
    infoLines.replaceChildren(...lines.map((l) => h('div', {}, l)));
    pairEl.hidden = !comparing;
    if (!comparing) tadaEl.replaceChildren();
    if (comparing && compared !== faceKey) {
      compared = faceKey;
      if (s!.match === 100) celebrate();
      const size = Math.floor(Math.min(260, (pairEl.clientWidth - 12) / 2));
      for (const [el, f] of [[theirs, targetFor(v.seed, s!.face)], [yours, touched ? face : plainFace()]] as const) drawFace(ready(el, size, size), f, size / 2, size * 0.53, size / (ROOM[1] * 2));
    }
    if (on) wake();
  }

  function clock() {
    if (!view) return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    timerEl.textContent = view.phase === 'aim' ? `${secs}s` : '';
    timerEl.classList.toggle('low', view.phase === 'aim' && secs <= 5);
  }
  const interval = setInterval(clock, 200);
  const resized = () => editing() && wake();
  window.addEventListener('resize', resized);

  return {
    update(raw) {
      view = raw as FixPlayerView;
      phaseEndsAt = performance.now() + view.msLeft;
      render();
      clock();
    },
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      clearInterval(sender);
      clearInterval(interval);
      window.removeEventListener('resize', resized);
      root.replaceChildren();
    },
  };
}
