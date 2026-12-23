import { FLAGS, type Flag, type FlagInput, type FlagPlayerView } from '../../../shared/games/flagSignal';
import { serverNow } from '../../clock';
import { boardsClock, boardsInfo, isPlaying } from '../boards';
import { h } from '../dom';
import type { Controller } from '../main';

const KEYS: Record<string, Flag> = { ArrowLeft: 'white', ArrowRight: 'red' };

/** Two flags to raise, white on the left and red on the right, the same way round as on the TV. One go a call. */
export function createFlagSignal(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: FlagPlayerView | null = null;
  let phaseEndsAt = 0;
  /** The flag just tapped, shown up straight away; the server's word follows. */
  let tapped: { flag: Flag; call: number } | null = null;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const label = h('div', { class: 'po-points' });
  const buttons = FLAGS.map((flag) => {
    const btn = h('button', { type: 'button', class: `fs-flag fs-${flag}`, 'aria-label': `Raise the ${flag} flag` }, h('div', { class: 'fs-pole' }, h('div', { class: 'fs-cloth' })), h('div', { class: 'fs-name' }, flag.toUpperCase())) as HTMLButtonElement;
    // On press, not on click, so it counts from the instant the finger lands.
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      raise(flag);
    });
    return btn;
  });
  const flagsEl = h('div', { class: 'fs-flags' }, ...buttons);
  const infoTitle = h('div', { class: 'pd-info-title' });
  const infoLines = h('div', { class: 'pd-info-lines' });
  const infoEl = h('div', { class: 'pd-info' }, infoTitle, infoLines);
  root.append(h('div', { class: 'pd' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), label, flagsEl, infoEl));

  /** The flag that's up now, if any. */
  const up = () => {
    const s = view?.state;
    if (!s) return null;
    return s.raised ?? (tapped && tapped.call === s.call && s.open ? tapped.flag : null);
  };

  function raise(flag: Flag) {
    const s = view?.state;
    if (!view || !s || view.phase !== 'play' || !isPlaying(view) || !s.open || up()) return;
    tapped = { flag, call: s.call };
    navigator.vibrate?.(15);
    send({ type: 'raise', flag, at: Math.round(serverNow()) } satisfies FlagInput);
    render();
  }

  const onKey = (e: KeyboardEvent) => {
    const flag = KEYS[e.code];
    if (!flag || e.repeat) return;
    e.preventDefault();
    raise(flag);
  };
  window.addEventListener('keydown', onKey);

  function render() {
    if (!view) return;
    const v = view;
    const s = v.state;
    headerEl.textContent = `Round ${v.puzzleNumber}/${v.totalPuzzles}`;
    scoreEl.textContent = `${v.score.toLocaleString()} pts`;
    const playing = isPlaying(v);
    flagsEl.hidden = label.hidden = !playing;
    infoEl.hidden = playing;
    const raised = up();
    flagsEl.classList.toggle('open', !!s?.open && !raised);
    buttons.forEach((btn, i) => {
      btn.classList.toggle('up', raised === FLAGS[i]);
      btn.classList.toggle('down', !!raised && raised !== FLAGS[i]);
    });
    label.textContent = raised ? 'Your flag is up!' : 'Raise the same flag as the referee. Don’t fall for a fake!';
    const info = boardsInfo(v, 'survival', { ended: (o) => (o.endedAtMs === null ? '' : s?.out === 'wrong' ? 'Wrong flag!' : 'Too slow!') });
    infoTitle.textContent = info.title;
    infoLines.replaceChildren(...info.lines.map((l) => h('div', {}, l)));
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
      const wasOut = view?.state?.out;
      view = raw as FlagPlayerView;
      phaseEndsAt = performance.now() + view.msLeft;
      if (view.state?.out && !wasOut) navigator.vibrate?.([60, 40, 160]);
      render();
      tick();
    },
    destroy() {
      clearInterval(interval);
      window.removeEventListener('keydown', onKey);
      root.replaceChildren();
    },
  };
}
