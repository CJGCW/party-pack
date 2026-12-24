import type { RoomState } from '../../shared/protocol';
import { MODIFIERS, type ModifierId } from '../../shared/tickets/modifiers';
import { crewPicture } from '../crewPicture';
import { h } from './dom';

// Modifiers on the phone (see shared/tickets/modifiers.ts): picking the next game before the
// wheel, then what to play on the game that's come up.

interface Sends {
  play(id: ModifierId | null): void;
  bet(who: string): void;
  use(use: boolean): void;
  game(id: string): void;
}

/** A ring counting down the seconds. */
function ring(msLeft: number) {
  const endsAt = performance.now() + msLeft;
  const el = h('span', { class: 'mo-ring' });
  const tick = () => (el.textContent = String(Math.max(0, Math.ceil((endsAt - performance.now()) / 1000))));
  tick();
  const timer = setInterval(() => (el.isConnected ? tick() : clearInterval(timer)), 200);
  return el;
}

const nameIn = (room: RoomState, id: string) => room.players.find((p) => p.id === id)?.name ?? '?';
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

function head(small: string, title: string, msLeft: number) {
  return h('header', { class: 'mo-head' }, h('div', {}, h('small', {}, small), h('h1', {}, title)), ring(msLeft));
}

/** Before the wheel: whoever has "Pick the next game" can use it. */
export function pickingScreen(room: RoomState, me: string, send: Sends): HTMLElement {
  const p = room.picking!;
  if (p.chooserId === me) {
    return h(
      'div',
      { class: 'mo' },
      head('Your pick', 'What’s next?', p.msLeft),
      h('div', { class: 'mo-list' }, ...p.games.map((g) => h('button', { type: 'button', class: 'mo-game', onclick: () => send.game(g.id) }, g.label))),
    );
  }
  if (!p.chooserId && p.holders.includes(me) && !p.decided.includes(me)) {
    return h(
      'div',
      { class: 'mo' },
      head('Before the wheel', MODIFIERS.next.name, p.msLeft),
      h('p', {}, 'You have this. Use it now, and you choose the game instead of the wheel.'),
      h('div', { class: 'mo-gap' }),
      h('button', { type: 'button', class: 'mo-go', onclick: () => send.use(true) }, MODIFIERS.next.name),
      h('button', { type: 'button', class: 'mo-no', onclick: () => send.use(false) }, 'Not now'),
    );
  }
  const thinking = p.holders.filter((id) => !p.decided.includes(id));
  return h('div', { class: 'center' }, h('h2', {}, p.chooserId ? `${nameIn(room, p.chooserId)} is picking the next game` : `${list(thinking.map((id) => nameIn(room, id)))} can pick the next game`), h('p', {}, 'Watch the TV!'));
}

/** Once the game's come up: play one of yours on it, or save them. */
export function windowScreen(room: RoomState, me: string, send: Sends): HTMLElement {
  const spin = room.spin!;
  const w = spin.window!;
  const here = room.players.filter((p) => p.connected);
  const mine = w.played.find((p) => p.playerId === me && p.id !== 'next') ?? w.played.find((p) => p.playerId === me);

  if (mine?.pick === null) {
    return h(
      'div',
      { class: 'mo mo-hunt' },
      h('div', { class: 'mo-kind' }, MODIFIERS.bounty.name),
      h('h1', {}, 'Who’s going to lose?'),
      h('p', {}, 'If they come last, they have to: ', h('b', {}, mine.bounties!.join(' and '))),
      h(
        'div',
        { class: 'mo-list' },
        ...here
          .filter((p) => p.id !== me)
          .map((p) => h('button', { type: 'button', class: 'mo-person', onclick: () => send.bet(p.id) }, h('img', { src: crewPicture(room.players.indexOf(p), p.color, 200), alt: '' }), h('span', {}, p.name))),
      ),
      h('div', { class: 'mo-foot' }, 'If you’re wrong, nothing happens.'),
    );
  }

  const offers = w.offers[me] ?? [];
  if (offers.length) {
    const others = here.filter((p) => p.id !== me);
    const says = (id: ModifierId) => (id === 'call' && others.length === 1 ? `Win: yours triple. Lose: ${others[0].name} gets them` : MODIFIERS[id].says);
    const played = (id: ModifierId) => w.played.some((p) => p.id === id);
    const whyNot = (id: ModifierId) =>
      id === 'next' ? 'Play this before the wheel spins' : id === 'shield' ? 'Works when you need it' : (id === 'double' || id === 'all') && played(id) ? 'Someone’s already played one' : id === 'veto' && spin.vetoed ? 'One veto a round' : 'Not for this one';
    const saved = (w.holding[me] ?? []).filter((id) => !offers.includes(id));
    return h(
      'div',
      { class: 'mo' },
      head('Next up', w.game, spin.msLeft),
      h('div', { class: 'mo-ask' }, 'Play one of yours?'),
      h(
        'div',
        { class: 'mo-list' },
        ...offers.map((id) => h('button', { type: 'button', class: 'mo-card', onclick: () => send.play(id) }, h('b', {}, MODIFIERS[id].name), h('span', {}, says(id)))),
        ...saved.map((id) => h('div', { class: 'mo-card off' }, h('b', {}, MODIFIERS[id].name), h('span', {}, whyNot(id)))),
      ),
      h('button', { type: 'button', class: 'mo-go', onclick: () => send.play(null) }, offers.length + saved.length > 1 ? 'Save them' : 'Save it'),
    );
  }

  const waiting = w.waiting.filter((id) => id !== me).map((id) => nameIn(room, id));
  return h(
    'div',
    { class: 'mo' },
    head('Next up', w.game, spin.msLeft),
    h(
      'div',
      { class: 'mo-list' },
      ...w.played.map((p) =>
        h(
          'div',
          { class: 'mo-card on' },
          h('b', {}, MODIFIERS[p.id].name),
          h('span', {}, p.playerId === me ? 'You played this' : `${nameIn(room, p.playerId)} played this`, p.pick ? `, and says ${p.pick === me ? 'you’ll' : `${nameIn(room, p.pick)} will`} lose` : ''),
          !!p.bounties?.length && h('span', {}, `${p.pick === undefined ? 'The loser' : 'They'} would have to: ${p.bounties.join(' and ')}`),
        ),
      ),
    ),
    h('div', { class: 'mo-foot' }, waiting.length ? `${list(waiting)} ${waiting.length === 1 ? 'is' : 'are'} deciding…` : 'Here we go!'),
  );
}
