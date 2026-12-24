import { TICKET_STEP, startingSplit, type ExternalInput, type ExternalPlayerView } from '../../../shared/games/external';
import { crewPicture } from '../../crewPicture';
import { h } from '../dom';

/** After a game played away from the app, with tickets on: the VIP shares them out, or (co-op) gives each player their own. */
export function ticketSplit(send: (input: ExternalInput) => void, back: () => void) {
  let view: ExternalPlayerView | null = null;
  let coop = false;
  let sent = false;
  let people = '';
  let amounts = new Map<string, number>();

  const played = h('div', { class: 'ts-played' });
  const title = h('h1', { class: 'ts-title' });
  const splitTab = h('button', { type: 'button', onclick: () => pick(false) }, 'Split');
  const coopTab = h('button', { type: 'button', onclick: () => pick(true) }, 'Co-op');
  const list = h('div', { class: 'ts-people' });
  const left = h('div', { class: 'ts-left', 'aria-live': 'polite' });
  const give = h('button', { class: 'ts-give', type: 'button', onclick: handOut });
  const backBtn = h('button', { class: 'ts-back', type: 'button', onclick: back }, 'Still playing');
  const el = h('div', { class: 'ts' }, played, title, h('div', { class: 'ts-tabs' }, splitTab, coopTab), list, left, give, backBtn);

  /** Each side starts from its own amounts. */
  function pick(side: boolean) {
    coop = side;
    start();
    render();
  }

  function start() {
    const v = view!;
    const starts = startingSplit(v.tickets!, v.players.length, coop);
    amounts = new Map(v.players.map((p, i) => [p.id, starts[i]]));
  }

  const over = () => (coop ? 0 : view!.tickets! - [...amounts.values()].reduce((a, b) => a + b, 0));

  function move(id: string, by: number) {
    const now = amounts.get(id) ?? 0;
    const room = coop ? view!.tickets! - now : over();
    amounts.set(id, Math.max(0, Math.min(now + room, now + by)));
    render();
  }

  function handOut() {
    if (sent || over() > 0) return;
    sent = true;
    send({ type: 'handOut', coop, tickets: Object.fromEntries(amounts) });
    render();
  }

  function row(p: ExternalPlayerView['players'][number]) {
    const n = amounts.get(p.id) ?? 0;
    const most = coop ? n >= view!.tickets! : over() <= 0;
    return h(
      'div',
      { class: 'ts-person' },
      h('img', { src: crewPicture(p.seat, p.color), alt: '' }),
      h('span', { class: 'ts-name' }, p.name),
      h('span', { class: 'tk' }, String(n)),
      h('button', { type: 'button', class: 'ts-less', disabled: sent || n === 0, 'aria-label': `Take ${TICKET_STEP} from ${p.name}`, onclick: () => move(p.id, -TICKET_STEP) }, `−${TICKET_STEP}`),
      h('button', { type: 'button', class: 'ts-more', disabled: sent || most, 'aria-label': `Give ${TICKET_STEP} to ${p.name}`, onclick: () => move(p.id, TICKET_STEP) }, `+${TICKET_STEP}`),
    );
  }

  function render() {
    const v = view!;
    const most = v.tickets!;
    played.textContent = `You played ${v.name}`;
    title.textContent = coop ? `Up to ${most} tickets each` : `Split ${most} tickets`;
    splitTab.setAttribute('aria-pressed', String(!coop));
    coopTab.setAttribute('aria-pressed', String(coop));
    splitTab.disabled = coopTab.disabled = backBtn.disabled = sent;
    list.classList.toggle('many', v.players.length > 2);
    const at = list.scrollTop;
    list.replaceChildren(...v.players.map(row));
    list.scrollTop = at;
    const rest = over();
    const full = [...amounts.values()].every((n) => n === most);
    left.textContent = coop ? (full ? `Everyone gets the full ${most}` : `Each player has their own ${most}`) : rest ? `${rest} left to give out` : 'All given out';
    left.classList.toggle('over', rest > 0);
    give.disabled = sent || rest > 0;
    give.textContent = sent ? 'Done!' : 'Give them out';
  }

  return {
    el,
    update(v: ExternalPlayerView) {
      view = v;
      // Someone's come or gone: share them out afresh.
      const now = v.players.map((p) => p.id).join();
      if (now !== people) {
        people = now;
        start();
      }
      render();
    },
  };
}
