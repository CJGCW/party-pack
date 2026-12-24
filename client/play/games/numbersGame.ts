import {
  DEAL_MS,
  MAX_LARGE,
  OPS,
  OP_SIGN,
  TILE_COUNT,
  TILE_MS,
  apply,
  sumLines,
  work,
  type NumbersInput,
  type NumbersPlayerView,
  type Op,
  type Step,
} from '../../../shared/games/numbersGame';
import { h } from '../dom';
import type { Controller } from '../main';

/**
 * While picking: the picker taps how many large numbers they want.
 * While solving: tap a number, a sign, then another number, and the two become their answer. Every
 * sum goes to the server as it's made, which keeps the closest, so there's nothing to hand in:
 * the best number made at any point counts, even if it's been undone since.
 */
export function createNumbersGame(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: NumbersPlayerView | null = null;
  let phaseEndsAt = 0;
  let puzzleKey = '';
  let steps: Step[] = [];
  /** The number picked up (see Step), and the sign to use on it. */
  let held: number | null = null;
  let op: Op | null = null;
  /** Why the last sum wasn't allowed, until the next tap. */
  let oops = '';

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const targetEl = h('div', { class: 'ng-target' });
  const statusEl = h('div', { class: 'ra-status' });
  const tilesEl = h('div', { class: 'ng-tiles' });
  const opsEl = h('div', { class: 'ng-ops' }, ...OPS.map((o) => h('button', { type: 'button', class: 'ng-op', 'data-op': o }, OP_SIGN[o])));
  const sumsEl = h('div', { class: 'ng-sums' });
  const largeEl = h('div', { class: 'ng-large' }, ...Array.from({ length: MAX_LARGE + 1 }, (_, n) => h('button', { type: 'button', 'data-n': String(n) }, String(n))));
  const pickEl = h('div', { class: 'ng-pick' }, h('div', { class: 'ng-ask' }, 'How many large numbers?'), largeEl, h('div', { class: 'muted' }, 'The rest are small ones, 1 to 10.'));
  const undoBtn = h('button', { class: 'secondary', type: 'button' }, 'Undo') as HTMLButtonElement;
  const clearBtn = h('button', { class: 'secondary', type: 'button' }, 'Clear') as HTMLButtonElement;
  const lockBtn = h('button', { class: 'ra-submit', type: 'button' }, 'Lock in') as HTMLButtonElement;
  const buttonsEl = h('div', { class: 'ra-buttons' }, undoBtn, clearBtn, lockBtn);

  root.append(h('div', { class: 'ra ng' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), targetEl, statusEl, tilesEl, opsEl, buttonsEl, sumsEl, pickEl));

  const solving = () => !!view && view.phase === 'solve' && !view.locked;

  function changed(hold: number | null = null) {
    send({ type: 'work', steps, hold } satisfies NumbersInput);
    render();
  }

  /** Which number's in each of the six places: a sum's answer goes where its second number was. */
  function places(): (number | null)[] {
    const at: (number | null)[] = Array.from({ length: TILE_COUNT }, (_, i) => i);
    steps.forEach((s, i) => {
      at[at.indexOf(s.a)] = null;
      at[at.indexOf(s.b)] = TILE_COUNT + i;
    });
    return at;
  }

  function tapNumber(id: number) {
    const { values } = work(view!.tiles, steps)!;
    oops = '';
    if (held === null || op === null || held === id) {
      held = held === id ? null : id;
      op = null;
      // A tile by itself can be the answer.
      if (held !== null && held < TILE_COUNT) return changed(held);
      return render();
    }
    if (apply(values[held], op, values[id]) === null) {
      const [big, small] = [Math.max(values[held], values[id]), Math.min(values[held], values[id])];
      oops = op === '/' ? `${small} doesn’t go into ${big}` : 'That makes nothing!';
      op = null;
      navigator.vibrate?.([40, 40, 40]);
      return render();
    }
    steps = [...steps, { a: held, op, b: id }];
    // The answer's picked up, ready to carry on with.
    held = TILE_COUNT + steps.length - 1;
    op = null;
    navigator.vibrate?.(10);
    changed();
  }

  tilesEl.addEventListener('pointerdown', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    if (!tile || !solving()) return;
    e.preventDefault();
    tapNumber(Number(tile.dataset.id));
  });
  opsEl.addEventListener('pointerdown', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-op]');
    if (!button || button.disabled || !solving() || held === null) return;
    e.preventDefault();
    oops = '';
    op = op === button.dataset.op ? null : (button.dataset.op as Op);
    render();
  });
  largeEl.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-n]');
    if (button) send({ type: 'pick', large: Number(button.dataset.n) } satisfies NumbersInput);
  });
  const goBack = (to: Step[]) => {
    if (!solving()) return;
    steps = to;
    held = op = null;
    oops = '';
    changed();
  };
  undoBtn.addEventListener('click', () => goBack(steps.slice(0, -1)));
  clearBtn.addEventListener('click', () => goBack([]));
  lockBtn.addEventListener('click', () => solving() && view!.made && send({ type: 'lock' } satisfies NumbersInput));

  function setStatus(text: string, kind: '' | 'good' | 'bad' = '') {
    statusEl.textContent = text;
    statusEl.className = `ra-status ${kind}`;
  }

  const away = (value: number) => {
    const off = Math.abs(value - (view?.target ?? 0));
    return off === 0 ? 'exactly' : `${off} away`;
  };

  function render() {
    if (!view) return;
    const v = view;
    const key = `${v.puzzleNumber}|${v.phase === 'pick' ? 'pick' : 'on'}`;
    if (key !== puzzleKey) {
      puzzleKey = key;
      // Fresh numbers, or back from a refresh: carry on from the sums the server has.
      steps = v.steps;
      held = op = null;
      oops = '';
    }
    headerEl.textContent = `Numbers ${v.puzzleNumber}/${v.totalPuzzles}`;
    scoreEl.textContent = `${v.score.toLocaleString()} pts`;
    const picking = v.phase === 'pick' && v.isPicker;
    pickEl.hidden = !picking;
    targetEl.hidden = v.phase === 'pick' || v.phase === 'gameEnd';
    targetEl.textContent = v.target === null ? '– – –' : String(v.target);

    renderTiles();
    opsEl.hidden = v.phase !== 'solve';
    for (const b of opsEl.querySelectorAll<HTMLButtonElement>('button')) {
      b.disabled = !solving() || held === null;
      b.classList.toggle('on', b.dataset.op === op);
    }
    buttonsEl.hidden = v.phase !== 'solve';
    undoBtn.disabled = clearBtn.disabled = !solving() || steps.length === 0;
    lockBtn.disabled = !solving() || !v.made;
    lockBtn.textContent = v.made ? `Lock in ${v.made.value}` : 'Lock in';

    const lines = (list: string[], kind = '') => list.map((l) => h('div', { class: kind }, l));
    if (v.phase === 'reveal' && v.best) {
      const exact = v.best.value === v.target;
      sumsEl.replaceChildren(
        ...(v.made?.steps.length ? [h('div', { class: 'ng-label' }, 'Yours'), ...lines(sumLines(v.tiles, v.made.steps))] : []),
        h('div', { class: 'ng-label' }, exact ? `One way to make ${v.target}` : `The closest you could get: ${v.best.value}`),
        ...lines(sumLines(v.tiles, v.best.steps), 'ng-best'),
      );
    } else sumsEl.replaceChildren(...(v.phase === 'solve' ? lines(sumLines(v.tiles, steps)) : []));

    if (v.phase === 'pick') setStatus(picking ? 'Your pick!' : `${v.pickerName} is picking the numbers…`, picking ? 'good' : '');
    else if (v.phase === 'deal') setStatus('Here they come…');
    else if (v.phase === 'solve') {
      if (v.locked) setStatus(v.made ? `${v.made.value}: ${away(v.made.value)}! Waiting…` : 'Waiting for everyone else…', 'good');
      else if (oops) setStatus(oops, 'bad');
      else if (v.made) setStatus(`Closest so far: ${v.made.value} (${away(v.made.value)})`, 'good');
      else setStatus('Tap a number, a sign, then another number.');
    } else if (v.phase === 'reveal') {
      if (!v.made) setStatus('Nothing this time.');
      else setStatus(`${v.made.value}: ${away(v.made.value)}${v.points ? `, +${v.points}` : ', too far to score'}`, v.points ? 'good' : 'bad');
    } else setStatus(`Round scores: you got +${v.gamePoints.toLocaleString()} this round. Look at the TV!`, 'good');
  }

  let shownTiles = '';
  function renderTiles() {
    const v = view!;
    tilesEl.hidden = v.phase === 'gameEnd' || (v.phase === 'pick' && v.isPicker);
    // During the deal, each turns up as it does on the TV.
    const up = v.phase === 'deal' ? (DEAL_MS - Math.max(0, phaseEndsAt - performance.now())) / TILE_MS - 0.4 : TILE_COUNT;
    const showing = v.phase === 'pick' ? 0 : Math.max(0, Math.min(TILE_COUNT, Math.ceil(up)));
    const at = v.phase === 'solve' ? places() : v.tiles.map((_, i) => i);
    const values = work(v.tiles, steps)?.values ?? v.tiles;
    const now = JSON.stringify([showing, at, values, held, v.locked, v.phase]);
    if (now === shownTiles) return;
    shownTiles = now;
    tilesEl.replaceChildren(
      ...Array.from({ length: TILE_COUNT }, (_, i) => {
        const id = at[i];
        if (id === null || id === undefined || i >= showing) return h('div', { class: `ra-tile ng-empty${v.phase === 'solve' ? ' gone' : ''}` });
        const kind = `${id >= TILE_COUNT ? ' made' : ''}${id === held && solving() ? ' selected' : ''}`;
        return h('div', { class: `ra-tile${kind}`, 'data-id': String(id) }, h('span', { class: `ra-letter${values[id] > 9999 ? ' long' : ''}` }, String(values[id])));
      }),
    );
  }

  function tick() {
    if (!view) return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    const timed = solving() || (view.phase === 'pick' && view.isPicker);
    timerEl.textContent = timed ? `${secs}s` : '';
    timerEl.classList.toggle('low', timed && secs <= 5);
    if (view.phase === 'deal') renderTiles();
  }
  const interval = setInterval(tick, 100);

  return {
    update(raw) {
      view = raw as NumbersPlayerView;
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
