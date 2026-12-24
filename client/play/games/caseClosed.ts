import { AMOUNTS, CASES, money, type CaseInput, type CasePlayerView } from '../../../shared/games/caseClosed';
import { h } from '../dom';
import type { Controller } from '../main';

/** The cases to pick from on your turn, the Banker's offers to answer, and what's still in play. */
export function createCaseClosed(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: CasePlayerView | null = null;
  let phaseEndsAt = 0;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const statusEl = h('div', { class: 'tu-status' });
  const casesEl = h('div', { class: 'cc-cases' }, ...Array.from({ length: CASES }, (_, i) => h('button', { type: 'button', class: 'cc-case', 'data-number': String(i + 1) }, String(i + 1))));
  const offerEl = h('div', { class: 'cc-offer' });
  const [yes, no] = ['good', 'bad'].map((kind) => h('button', { type: 'button', class: `cc-choice ${kind}` }));
  const choicesEl = h('div', { class: 'cc-choices' }, yes, no);
  const half = AMOUNTS.length / 2;
  const amount = (cents: number) => h('div', { class: 'cc-amount', 'data-cents': String(cents) }, money(cents));
  const boardEl = h('div', { class: 'cc-board' }, h('div', {}, ...AMOUNTS.slice(0, half).map(amount)), h('div', { class: 'high' }, ...AMOUNTS.slice(half).map(amount)));
  root.append(h('div', { class: 'cc' }, h('div', { class: 'wr-top' }, headerEl, timerEl), statusEl, casesEl, offerEl, choicesEl, boardEl));

  casesEl.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.cc-case');
    if (!el || !view?.myTurn) return;
    navigator.vibrate?.(10);
    send({ type: 'case', number: Number(el.dataset.number) } satisfies CaseInput);
  });
  const choose = (first: boolean) => () => {
    if (!view?.canChoose) return;
    navigator.vibrate?.(15);
    const choice = view.phase === 'swap' ? (first ? 'keep' : 'swap') : first ? 'deal' : 'no';
    send({ type: 'choice', choice } satisfies CaseInput);
  };
  yes.addEventListener('click', choose(true));
  no.addEventListener('click', choose(false));

  function setStatus(text: string, kind: '' | 'good' | 'bad' = '') {
    statusEl.textContent = text;
    statusEl.className = `tu-status ${kind}`;
  }

  function render() {
    if (!view) return;
    const v = view;
    const me = v.players.find((p) => p.id === v.myId);
    const dealt = !!me && me.cents !== null;
    headerEl.textContent = !me?.playing ? 'Watching' : v.phase === 'reveal' || !dealt ? (v.ours ? `Our case: ${v.ours}` : 'Case Closed') : `You took ${money(me.cents!)}`;

    const grid = ['choose', 'pick', 'opening', 'opened'].includes(v.phase);
    casesEl.hidden = !grid;
    casesEl.classList.toggle('mine', v.myTurn);
    for (const el of casesEl.children as Iterable<HTMLElement>) {
      const n = Number(el.dataset.number);
      const gone = v.opened.some((o) => o.number === n);
      el.className = ['cc-case', gone ? 'gone' : '', n === v.ours ? 'ours' : '', n === v.current && !gone ? 'current' : ''].join(' ').trim();
      (el as HTMLButtonElement).disabled = !v.myTurn || gone || n === v.ours;
    }
    for (const el of boardEl.querySelectorAll<HTMLElement>('.cc-amount')) el.classList.toggle('gone', v.opened.some((o) => String(o.cents) === el.dataset.cents));

    const asking = v.phase === 'offer' || v.phase === 'swap';
    choicesEl.hidden = !asking || (!v.canChoose && !v.myChoice);
    yes.textContent = v.phase === 'swap' ? `Keep ${v.ours}` : 'Deal';
    no.textContent = v.phase === 'swap' ? `Swap for ${v.other?.number}` : 'No deal';
    for (const [el, mine] of [[yes, ['deal', 'keep']], [no, ['no', 'swap']]] as const) {
      el.disabled = !v.canChoose;
      el.classList.toggle('picked', !!v.myChoice && (mine as readonly string[]).includes(v.myChoice));
    }

    offerEl.hidden = !['offer', 'decided', 'reveal'].includes(v.phase) || (v.phase === 'decided' && v.offer === null);
    if (v.phase === 'reveal') offerEl.replaceChildren(h('b', {}, me?.playing ? money(me.cents!) : money(v.oursCents!)), h('span', {}, me?.playing ? `+${me.points.toLocaleString()} points` : 'was in our case'));
    else if (v.offer !== null) offerEl.replaceChildren(h('span', {}, 'The Banker offers'), h('b', {}, money(v.offer)), h('span', {}, v.pastOffers.length ? `Before: ${v.pastOffers.slice(-3).map(money).join(', ')}` : 'His first offer'));

    const turn = v.turn?.name ?? 'Someone';
    const more = `${v.toOpen} to open before the next offer`;
    switch (v.phase) {
      case 'choose':
        setStatus(v.myTurn ? 'Pick the case to keep for everyone!' : `${turn} is picking a case for everyone…`, v.myTurn ? 'good' : '');
        break;
      case 'pick':
        setStatus(v.myTurn ? `Your turn: open a case. ${more}.` : `${turn} is picking a case. ${more}.`, v.myTurn ? 'good' : '');
        break;
      case 'opening':
        setStatus(`Opening case ${v.current}…`);
        break;
      case 'opened':
        setStatus(`Case ${v.current} had ${money(v.opened[v.opened.length - 1].cents)}`, 'good');
        break;
      case 'call':
        setStatus('The Banker is calling…', 'good');
        break;
      case 'offer':
      case 'swap':
        if (v.canChoose) setStatus(v.phase === 'swap' ? 'Two cases left. Keep ours, or swap?' : 'Deal, or no deal?', 'good');
        else setStatus(dealt ? 'You’re out with your money. The others are deciding…' : 'Locked in. Waiting for the others…');
        break;
      case 'decided':
        if (me?.choice === 'deal') setStatus(`Deal! You take ${money(me.cents!)}.`, 'good');
        else if (me?.choice === 'no') setStatus('No deal!', 'bad');
        else if (me?.choice) setStatus(me.choice === 'swap' ? `You swapped for case ${v.other?.number}.` : `You kept case ${v.ours}.`, 'good');
        else setStatus('Look at the TV!');
        break;
      case 'final':
        setStatus(`Opening case ${v.ours}…`);
        break;
      case 'reveal':
        setStatus(`Our case had ${money(v.oursCents!)}.${me?.winner ? ' You had the most!' : ''}`, me?.winner ? 'good' : '');
        break;
    }
  }

  function tick() {
    if (!view) return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    const timed = ['choose', 'pick', 'offer', 'swap'].includes(view.phase);
    timerEl.textContent = timed ? `${secs}s` : '';
    timerEl.classList.toggle('low', timed && secs <= 5);
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      view = raw as CasePlayerView;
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
