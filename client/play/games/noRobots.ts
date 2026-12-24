import { LEFT_WAY, RIGHT_WAY, ROBOTS_AND_OUT, SQUARES, modifierNames, nextDoor, points, says, spinsOf, type RobotsInput, type RobotsPlayerView } from '../../../shared/games/noRobots';
import robber from '../../img/robber.svg';
import { h } from '../dom';
import type { Controller } from '../main';

/** Stop the light, then go again or keep the pile. */
export function createNoRobots(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: RobotsPlayerView | null = null;
  let phaseEndsAt = 0;
  /** Already pressed, for what's on now. */
  let pressed = '';

  const timer = h('span', { class: 'nr-secs' });
  const robots = h('div', { class: 'nr-robots' });
  const kind = h('small');
  const pile = h('b');
  const extra = h('span');
  const card = h('div', { class: 'nr-pile' }, kind, pile, extra);
  const info = h('div', { class: 'nr-info', 'aria-live': 'polite' });
  const buttons = h('div', { class: 'nr-buttons' });
  root.append(h('div', { class: 'nr' }, h('div', { class: 'nr-top' }, h('h1', {}, 'No Robots!'), timer, robots), card, info, h('div', { class: 'nr-gap' }), buttons));

  const moment = (v: RobotsPlayerView) => `${v.puzzleNumber} ${v.turn} ${v.phase} ${v.landings}`;
  function press(input: RobotsInput) {
    if (!view || pressed === moment(view)) return;
    pressed = moment(view);
    navigator.vibrate?.(input.type === 'stop' ? 25 : 12);
    send(input);
    render();
  }

  /** What's on a square, in a couple of words. */
  function square(v: RobotsPlayerView, i: number) {
    const f = SQUARES[i].faces[v.faces[i]];
    return f.is === 'points' ? points(f.points) + (f.spin ? ' and a spin' : '') : '';
  }

  function render() {
    if (!view) return;
    const v = view;
    const me = v.players.find((p) => p.id === v.myId);
    const mine = v.turn === v.myId;
    const name = (id: string | null) => v.players.find((p) => p.id === id)?.name ?? 'Someone';
    const { say, under } = says(v);
    const got = me?.robots ?? 0;
    robots.replaceChildren(
      ...(me?.playing ? Array.from({ length: ROBOTS_AND_OUT }, (_, i) => h('img', { src: robber, alt: i ? '' : `${got} of ${ROBOTS_AND_OUT} robots`, class: i < got ? '' : 'none' })) : []),
    );
    const on = !!v.turn && !['result', 'gameEnd'].includes(v.phase);
    card.classList.toggle('bad', v.phase === 'robot');
    card.classList.toggle('watching', on && !mine);
    if (on) {
      const robbed = v.phase === 'robot';
      const kept = v.phase === 'kept';
      kind.textContent = robbed ? 'Robot!' : kept ? say : mine ? 'Your pile' : `${name(v.turn)}’s pile`;
      pile.textContent = points(kept ? (v.kept?.points ?? 0) : v.pile);
      const mods = kept ? (v.kept?.modifiers ?? []) : v.pileModifiers;
      extra.textContent = robbed ? under : mods.length ? `and ${modifierNames(mods)}` : '';
    } else {
      kind.textContent = v.phase === 'gameEnd' ? 'This round, you got' : 'You banked';
      pile.textContent = points(v.phase === 'gameEnd' ? (me?.gamePoints ?? 0) : (me?.bank ?? 0));
      extra.textContent = v.phase === 'result' && me?.modifiers.length ? `and ${modifierNames(me.modifiers)}` : '';
    }

    const safe = me?.bank || me?.modifiers.length ? `${[me.bank ? points(me.bank) : '', modifierNames(me.modifiers)].filter(Boolean).join(' + ')} safe in the bank` : '';
    const lines: string[] = [];
    if (!me?.playing) lines.push('You’re in from the next round. Watch the TV!');
    else if (v.phase === 'result') lines.push(say);
    else if (v.phase === 'gameEnd') lines.push('Look at the TV!');
    else if (mine) {
      if (v.phase === 'show' || v.phase === 'sides') lines.push(say);
      if (v.phase !== 'kept') lines.push(v.passed ? `${spinsOf(v.spins)} left, ${v.passed} passed to you` : `${spinsOf(v.spins)} left`);
      else if (v.kept?.to) lines.push(`${name(v.kept.to)} gets your ${spinsOf(v.kept.spins)}`);
      if (v.passed && v.pile && v.phase !== 'kept') lines.push('What you’d banked is at stake until you’ve used them');
      if (safe) lines.push(safe);
    } else {
      if (me.out) lines.push('Three robots: you’re out this round');
      else if (!me.played) lines.push(`${spinsOf(me.spins)} waiting for you`);
      else if (me.spins) lines.push(`You’ve been passed ${spinsOf(me.spins)}`);
      if (safe) lines.push(safe);
    }
    info.replaceChildren(...lines.map((l) => h('div', {}, l)));

    const done = pressed === moment(v);
    const button = (cls: string, input: RobotsInput, label: string, small = '') => h('button', { type: 'button', class: cls, disabled: done, onclick: () => press(input) }, label, small ? h('small', {}, small) : null);
    if (!mine) buttons.replaceChildren();
    else if (v.phase === 'run') buttons.replaceChildren(button('nr-stop', { type: 'stop' }, 'Stop!'));
    else if (v.phase === 'sides') {
      const [l, r] = ([LEFT_WAY, RIGHT_WAY] as const).map((way) => square(v, nextDoor(v.target!, way)));
      buttons.replaceChildren(h('div', { class: 'nr-sides' }, button('nr-spin', { type: 'side', way: LEFT_WAY }, '← Left', l), button('nr-spin', { type: 'side', way: RIGHT_WAY }, 'Right →', r)));
    } else if (v.phase === 'show' && v.canSpin) {
      const keep = v.heir ? `and give ${name(v.heir)} your ${spinsOf(v.spins)}` : `and lose your ${spinsOf(v.spins)}`;
      buttons.replaceChildren(button('nr-spin', { type: 'spin' }, 'Spin again'), v.canKeep ? button('nr-keep', { type: 'keep' }, 'Keep it', keep) : '');
    } else buttons.replaceChildren();
  }

  function tick() {
    const v = view;
    const mine = !!v && v.turn === v.myId && (v.phase === 'run' || v.phase === 'sides' || (v.phase === 'show' && v.canSpin));
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    timer.textContent = mine ? String(secs) : '';
    timer.classList.toggle('low', secs <= 3);
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      const was = view;
      view = raw as RobotsPlayerView;
      phaseEndsAt = performance.now() + view.msLeft;
      if (was && was.turn !== view.turn && view.turn === view.myId) navigator.vibrate?.([30, 60, 30]);
      if (was?.phase !== 'robot' && view.phase === 'robot' && view.turn === view.myId) navigator.vibrate?.([80, 40, 160]);
      render();
      tick();
    },
    destroy() {
      clearInterval(interval);
      root.replaceChildren();
    },
  };
}
