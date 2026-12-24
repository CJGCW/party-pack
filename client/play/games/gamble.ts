import { parseCard } from '../../../shared/cards';
import { GAMBLES, LEAST_BET, RACERS, likely, times, type Board, type GambleInput, type GamblePlayerView } from '../../../shared/tickets/gambles';
import { CURTAINS, DERBY_LENGTHS, DERBY_PAYS } from '../../../shared/tickets/odds';
import { crewPicture } from '../../crewPicture';
import queenArt from '../../img/queen.svg';
import robberArt from '../../img/robber.svg';
import { cardElement } from '../cards';
import { h } from '../dom';
import type { Controller } from '../main';

const RACER_COLORS = ['#ff5d73', '#5ec8f2', '#ffd166', '#6ee7b7'];
type Of<K extends Board['kind']> = Extract<Board, { kind: K }>;

/** The Queen's gambles: the bet, then whatever there is to choose. Everyone else sees how it's going. */
export function createGamble(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: GamblePlayerView | null = null;
  let phaseEndsAt = 0;
  /** Sent, and not heard back yet. */
  let pressed = false;
  let pressedAt = 0;
  /** What they're thinking of betting, and what it was for. */
  let amount = LEAST_BET;
  let amountFor = '';
  let stillAt = 0;

  const secs = h('span', { class: 'gm-secs' });
  const body = h('div', { class: 'gm-body' });
  const page = h('div', { class: 'gm' }, secs, body);
  root.append(page);

  function press(input: GambleInput) {
    if (pressed) return;
    pressed = true;
    pressedAt = performance.now();
    navigator.vibrate?.(14);
    send(input);
    page.classList.add('sent');
  }
  const button = (cls: string, input: GambleInput, label: string, small = '', off = false) =>
    h('button', { type: 'button', class: cls, disabled: off, onclick: () => press(input) }, label, small ? h('small', {}, small) : null);
  const queen = (cls = 'gm-queen') => h('img', { src: queenArt, alt: 'Queen Wumble', class: cls });

  /** How much: less, more, and the quick ones. `render` is called as it changes. */
  function betting(least: number, most: number, leastLabel: string, half: number) {
    amount = Math.max(least, Math.min(most, amount));
    const step = most <= 40 ? 1 : most <= 120 ? 5 : most <= 400 ? 10 : most <= 1_500 ? 50 : 100;
    const set = (n: number) => () => {
      amount = Math.max(least, Math.min(most, n));
      navigator.vibrate?.(6);
      // Still thinking about it, so it's not a no.
      if (view?.phase === 'offer' && performance.now() - stillAt > 4_000) {
        stillAt = performance.now();
        send({ type: 'still' });
      }
      render();
    };
    // To the next round number.
    const less = Math.ceil(amount / step) * step - step;
    const more = Math.floor(amount / step) * step + step;
    const b = (cls: string, label: string, n: number, aria = label) => h('button', { type: 'button', class: cls, 'aria-label': aria, onclick: set(n) }, label);
    return [
      h('div', { class: 'gm-amount' }, b('gm-step', '−', less, 'Bet less'), h('span', { class: 'gm-ticket' }, String(amount)), b('gm-step', '+', more, 'Bet more')),
      h('div', { class: 'gm-quick' }, b('', leastLabel, least), b('', 'Half', half), b('', `All ${most}`, most)),
    ];
  }

  function offer(v: GamblePlayerView) {
    const { name, how } = GAMBLES[v.game];
    return [
      queen(),
      h('h1', {}, name),
      h('div', { class: 'gm-how' }, v.dares ? `Reach a score at ${v.dareGame}, all alone. You’ll pick which after you bet.` : how),
      v.dares ? h('div', { class: 'gm-dares' }, ...v.dares.map((d) => h('div', {}, h('b', {}, String(d.target)), h('span', {}, v.dareUnit!), h('b', {}, times(d.pays))))) : '',
      ...betting(LEAST_BET, v.tickets, String(LEAST_BET), Math.floor(v.tickets / 2)),
      h('div', { class: 'gm-have' }, `You have ${v.tickets} tickets`),
      h('div', { class: 'gm-gap' }),
      button('gm-gold', { type: 'bet', amount }, `Bet ${amount}`),
      button('gm-dark', { type: 'no' }, 'No thanks'),
    ];
  }

  function moneyCards(v: GamblePlayerView, b: Of<'money-cards'>) {
    const card = b.row[b.at]!;
    const bank = Math.floor(b.bank);
    const row = h('div', { class: 'gm-cards' }, cardElement(parseCard(card)), b.canSwap ? button('gm-dark', { type: 'swap' }, 'Swap it', 'once a game') : '');
    if (!v.asking) return [row];
    const key = `call ${b.at}`;
    if (amountFor !== key) {
      amountFor = key;
      amount = b.least;
    }
    const call = (higher: boolean) => {
      const s = higher ? b.higher : b.lower;
      const label = higher ? 'Higher ▲' : 'Lower ▼';
      return s ? button(higher ? 'gm-orange' : 'gm-blue', { type: 'call', higher, bet: amount }, label, `+${Math.round((amount >= bank ? b.bank : amount) * s.pays)}, ${likely(s.chance)}`) : button(higher ? 'gm-orange' : 'gm-blue', { type: 'call', higher, bet: amount }, label, 'can’t be', true);
    };
    return [
      row,
      ...betting(b.least, bank, `Least ${b.least}`, Math.max(b.least, Math.floor(bank / 2))),
      h('div', { class: 'gm-two' }, call(false), call(true)),
      b.canLeave ? button('gm-mint', { type: 'take' }, `Leave with ${Math.round(b.bank)}`) : '',
    ];
  }

  function scratch(v: GamblePlayerView, b: Of<'robot-scratch'>) {
    return [
      h(
        'div',
        { class: 'gm-spots' },
        ...b.spots.map((s, i) => h('button', { type: 'button', class: s === null ? 'foil' : s === 'robot' ? 'robot' : 'good', disabled: !v.asking || s !== null, 'aria-label': s === null ? `Spot ${i + 1}` : s === 'robot' ? 'A robot' : times(s), onclick: () => press({ type: 'pick', n: i }) }, s === null ? '' : s === 'robot' ? h('img', { src: robberArt, alt: '' }) : times(s))),
      ),
      v.asking && b.scratched.length ? button('gm-mint', { type: 'take' }, `Take ${v.worth?.tickets ?? 0}`) : '',
    ];
  }

  const racer = (i: number) => h('img', { src: crewPicture(4 + i, RACER_COLORS[i], 120), alt: '' });
  function derby(v: GamblePlayerView, b: Of<'derby'>) {
    if (b.picked === null)
      return RACERS.map((name, i) => h('button', { type: 'button', class: 'gm-racer', disabled: !v.asking, onclick: () => press({ type: 'pick', n: i }) }, racer(i), h('span', {}, name), h('b', {}, `pays ${times(DERBY_PAYS[i])}`)));
    return [
      h(
        'div',
        { class: 'gm-race' },
        ...RACERS.map((name, i) => h('div', { class: i === b.picked ? 'mine' : '' }, h('span', { class: 'gm-track' }, h('i', { style: `left:${(b.at[i] / DERBY_LENGTHS) * 100}%` }, racer(i))), h('small', {}, `${name} ${times(DERBY_PAYS[i])}`))),
      ),
      b.offer !== null && v.asking ? button('gm-mint', { type: 'take' }, `Sell for ${b.offer}`) : '',
      b.offer !== null && v.asking ? button('gm-gold', { type: 'more' }, 'Hold on') : '',
    ];
  }

  function wheel(v: GamblePlayerView, b: Of<'big-wheel'>) {
    const sum = (l: number[]) => l.reduce((x, n) => x + n, 0);
    const mine = sum(b.player);
    return [
      h('div', { class: 'gm-scores' }, h('div', {}, h('small', {}, who(v)), h('b', {}, b.player.length ? String(mine) : '–')), h('div', {}, h('small', {}, 'The Queen'), h('b', {}, b.queen.length ? String(sum(b.queen)) : '–'))),
      v.asking ? button('gm-gold gm-big', { type: 'more' }, mine ? 'Spin again' : 'Spin!', mine ? 'over 100 loses' : '') : '',
      v.asking && mine ? button('gm-mint', { type: 'take' }, `Stay on ${mine}`) : '',
    ];
  }

  function curtains(v: GamblePlayerView, b: Of<'curtains'>) {
    const three = h(
      'div',
      { class: 'gm-curtains' },
      ...[0, 1, 2].map((i) => {
        const open = b.opened === i || b.prize !== null;
        const mine = (b.chosen ?? b.picked) === i;
        return h('button', { type: 'button', class: `${open ? 'open' : ''} ${mine ? 'mine' : ''}`, disabled: !v.asking || b.picked !== null, 'aria-label': `Curtain ${i + 1}`, onclick: () => press({ type: 'pick', n: i }) }, open ? (b.prize === i ? '🎟️' : h('img', { src: robberArt, alt: 'A robot' })) : String(i + 1));
      }),
    );
    if (b.opened === null || !v.asking) return [three];
    return [
      three,
      h('div', { class: 'gm-two' }, button('gm-orange', { type: 'more' }, 'Stay', `${Math.round(v.bet! * CURTAINS.stay)}, 1 in 3`), button('gm-blue', { type: 'swap' }, 'Switch', `${Math.round(v.bet! * CURTAINS.switch)}, 2 in 3`)),
      button('gm-mint', { type: 'take' }, `Take ${v.worth?.tickets ?? 0} and go`),
    ];
  }

  function cases(v: GamblePlayerView, b: Of<'cases'>) {
    const picking = v.asking && (b.mine === null || (b.toOpen > 0 && b.offer === null));
    const ten = h(
      'div',
      { class: 'gm-cases' },
      ...b.open.map((x, i) => h('button', { type: 'button', class: `${x !== null ? 'open' : ''} ${i === b.mine ? 'mine' : ''}`, disabled: !picking || x !== null || i === b.mine, 'aria-label': `Case ${i + 1}`, onclick: () => press({ type: 'pick', n: i }) }, x === null ? String(i + 1) : times(x))),
    );
    if (!v.asking || picking) return [ten];
    if (b.offer !== null) return [ten, button('gm-mint', { type: 'take' }, `Deal: ${b.offer}`), button('gm-orange', { type: 'more' }, 'No deal')];
    return [ten, button('gm-gold', { type: 'more' }, `Open mine, case ${b.mine! + 1}`), button('gm-blue', { type: 'swap' }, `Swap it for case ${b.other! + 1}`)];
  }

  function cards21(v: GamblePlayerView, b: Of<'cards-21'>) {
    const hand = (cards: (string | null)[]) => h('div', { class: 'gm-hand' }, ...cards.map((c) => cardElement(c === null ? null : parseCard(c))));
    return [
      h('div', { class: 'gm-label' }, `The Queen ${b.queen.includes(null) ? 'shows' : 'has'} ${b.queenTotal}`),
      hand(b.queen),
      h('div', { class: 'gm-label' }, `${who(v)}: ${b.total}${b.soft && b.total < 21 ? ` or ${b.total - 10}` : ''}`),
      hand(b.mine),
      v.asking ? h('div', { class: 'gm-two' }, button('gm-gold', { type: 'more' }, 'Draw'), button('gm-mint', { type: 'take' }, 'Hold')) : '',
    ];
  }

  function dare(v: GamblePlayerView, b: Of<'dare'>) {
    return v.dares!.map((d, i) => {
      const it = button(`gm-dare ${['gm-mint', 'gm-gold', 'gm-orange'][i]}`, { type: 'pick', n: i }, `${d.target} ${b.unit}`, `pays ${times(d.pays)}`, !v.asking);
      if (b.picked !== null && b.picked !== i) it.classList.add('faded');
      return it;
    });
  }

  const who = (v: GamblePlayerView) => (v.who === v.myId ? 'You' : (v.players.find((p) => p.id === v.who)?.name ?? 'They'));

  /** What the ticket count's of, to the one it's for. */
  function worthLabel(v: GamblePlayerView) {
    const name = v.players.find((p) => p.id === v.who)?.name ?? '';
    const { label } = v.worth!;
    const mine: Record<string, string> = { [`If ${name} stops now`]: 'If you stop now', [`If ${name} wins`]: 'If you win', [`If ${name} does it`]: 'If you do it', [`${name} has`]: 'You have' };
    return mine[label] ?? label.replace(`${name}’s`, 'Your');
  }

  function board(v: GamblePlayerView): (Node | string)[] {
    const b = v.board!;
    switch (b.kind) {
      case 'money-cards':
        return moneyCards(v, b);
      case 'robot-scratch':
        return scratch(v, b);
      case 'derby':
        return derby(v, b);
      case 'big-wheel':
        return wheel(v, b);
      case 'curtains':
        return curtains(v, b);
      case 'cases':
        return cases(v, b);
      case 'cards-21':
        return cards21(v, b);
      case 'dare':
        return dare(v, b);
    }
  }

  function render() {
    if (!view) return;
    const v = view;
    const mine = v.who === v.myId;
    const name = who(v);
    page.classList.toggle('sent', pressed);
    page.classList.toggle('watching', !mine);
    // Everyone else: who's stopped, and how it's going.
    if (!mine) {
      const result = v.paid === null ? '' : v.paid === v.bet ? `${name} gets the ${v.bet} back` : v.paid ? `${name} gets ${v.paid}!` : `${name} loses ${v.bet}`;
      body.replaceChildren(
        queen(),
        h('h1', {}, v.phase === 'offer' ? `The Queen’s stopped ${name}` : v.bet ? GAMBLES[v.game].name : `${name} said no`),
        h('div', { class: 'gm-how' }, v.phase === 'offer' ? `It’s ${GAMBLES[v.game].name}. Will they?` : v.bet ? (result || `${name} bet ${v.bet} tickets`) : ''),
        h('div', { class: 'gm-have' }, v.phase === 'over' ? '' : 'Watch the TV!'),
      );
      return;
    }
    if (v.phase === 'offer') return body.replaceChildren(...offer(v));
    if (v.bet === null) return body.replaceChildren(queen(), h('h1', {}, `“${v.queen}”`), h('div', { class: 'gm-how' }, 'You keep your tickets.'));
    if (v.phase === 'over') {
      const title = v.paid === v.bet ? 'You get it back' : v.paid ? `You get ${v.paid}` : `You lost ${v.bet}`;
      return body.replaceChildren(
        queen(),
        h('h1', {}, title),
        h('div', { class: 'gm-how' }, v.info),
        h('div', { class: 'gm-say' }, `“${v.queen}”`),
        h('span', { class: 'gm-ticket' }, String(v.tickets)),
        h('div', { class: 'gm-have' }, 'tickets now'),
      );
    }
    body.replaceChildren(
      h('div', { class: 'gm-top' }, queen('gm-small'), h('div', {}, h('h1', {}, GAMBLES[v.game].name), h('div', { class: 'gm-have' }, `You bet ${v.bet}`))),
      h('div', { class: 'gm-how', 'aria-live': 'polite' }, v.info),
      v.worth ? h('div', { class: 'gm-worth' }, worthLabel(v), h('b', {}, String(v.worth.tickets))) : '',
      h('div', { class: `gm-play ${v.game}` }, ...board(v)),
    );
  }

  function tick() {
    if (pressed && performance.now() - pressedAt > 1_500) {
      pressed = false;
      page.classList.remove('sent');
    }
    const left = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    secs.textContent = view?.asking && view.who === view.myId ? String(left) : '';
    secs.classList.toggle('low', left <= 5);
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      const was = view;
      view = raw as GamblePlayerView;
      phaseEndsAt = performance.now() + view.msLeft;
      pressed = false;
      if (!was && view.who === view.myId && view.phase === 'offer') navigator.vibrate?.([60, 60, 120]);
      if (view.phase === 'over' && was?.phase === 'play' && view.who === view.myId) navigator.vibrate?.(view.paid ? [30, 40, 30, 40, 80] : [80, 40, 200]);
      render();
      tick();
    },
    destroy() {
      clearInterval(interval);
      root.replaceChildren();
    },
  };
}
