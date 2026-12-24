import { TEAM_NAME, openEnds, type LinkWord, type LinksInput, type LinksPlayerView } from '../../../shared/games/missingLinks';
import { h } from '../dom';
import type { Controller } from '../main';

/**
 * The chain. On your team's go, the picker taps the top or bottom of the gap to get a letter, then
 * anyone on the team types the word: just it and its neighbors show, to leave room for the keyboard.
 */
export function createMissingLinks(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: LinksPlayerView | null = null;
  let phaseEndsAt = 0;
  let turnKey = '';
  /** Why what they typed wasn't sent. */
  let oops = '';

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const teamEl = h('span', { class: 'bb-team' });
  const chainEl = h('div', { class: 'ml-chain' });
  const statusEl = h('div', { class: 'tu-status' });
  const inputEl = h('input', { class: 'pe-input', type: 'text', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send', maxlength: '30', placeholder: 'The word' });
  const answerForm = h(
    'form',
    {
      class: 'pe-form',
      onsubmit: (e) => {
        e.preventDefault();
        const text = inputEl.value.toUpperCase().replace(/[^A-Z]/g, '');
        if (!text || !canAnswer()) return;
        // A slip that can't be right shouldn't cost the team its go.
        const word = view!.words[view!.current!];
        if (!text.startsWith(word.letters)) oops = `It starts with ${word.letters}`;
        else if (text === word.letters) oops = "There's more to it than that";
        else {
          send({ type: 'answer', text } satisfies LinksInput);
          inputEl.value = '';
          return;
        }
        render();
      },
    },
    inputEl,
    h('button', { type: 'submit' }, 'Answer'),
  );
  inputEl.addEventListener('input', () => {
    if (!oops) return;
    oops = '';
    render();
  });
  root.append(h('div', { class: 'ml' }, h('div', { class: 'wr-top' }, headerEl, timerEl, teamEl), chainEl, statusEl, answerForm));

  const canAnswer = () => !!view && view.phase === 'guess' && view.myTeam === view.control && !view.gaveUp;

  chainEl.addEventListener('pointerdown', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.ml-word.open');
    if (!row || !view?.isPicker) return;
    e.preventDefault();
    navigator.vibrate?.(10);
    send({ type: 'pick', index: Number(row.dataset.index) } satisfies LinksInput);
  });

  function wordEl(w: LinkWord, i: number, v: LinksPlayerView, open: boolean) {
    const cls = ['ml-word', w.by ?? 'hidden'];
    if (open) cls.push('open');
    if (i === v.current) cls.push('current');
    const el = h('div', { class: cls.join(' ') }, ...[...w.letters].map((letter) => h('span', { class: 'ml-cell' }, letter)));
    el.dataset.index = String(i);
    return el;
  }

  function setStatus(text: string, kind: '' | 'good' | 'bad' = '') {
    statusEl.textContent = text;
    statusEl.className = `tu-status ${kind}`;
  }

  function render() {
    if (!view) return;
    const v = view;
    const key = `${v.chainNumber}|${v.phase}|${v.current}|${v.words.map((w) => w.letters.length).join()}`;
    if (key !== turnKey) {
      turnKey = key;
      oops = '';
      inputEl.value = '';
    }
    headerEl.textContent = `Chain ${v.chainNumber}/${v.totalChains}`;
    teamEl.textContent = v.myTeam ? TEAM_NAME[v.myTeam] : 'Watching';
    teamEl.className = `bb-team ${v.myTeam === 'pink' ? 'red' : v.myTeam === 'blue' ? 'white' : ''}`;

    const mine = v.myTeam === v.control;
    const ends = v.isPicker ? openEnds(v.words) : [];
    const near = canAnswer() && v.current !== null;
    chainEl.hidden = v.phase === 'gameEnd';
    chainEl.classList.toggle('near', near);
    chainEl.replaceChildren(...v.words.flatMap((w, i) => (near && Math.abs(i - v.current!) > 1 ? [] : [wordEl(w, i, v, ends.includes(i))])));

    answerForm.hidden = !canAnswer();
    if (canAnswer() && document.activeElement !== inputEl) inputEl.focus();

    const them = TEAM_NAME[v.control];
    switch (v.phase) {
      case 'pick':
        if (v.isPicker) setStatus('Your pick: tap the top or bottom of the gap.', 'good');
        else setStatus(mine ? `${v.picker?.name ?? 'Your team'} is picking a word…` : `${them} is picking a word…`);
        break;
      case 'guess':
        if (oops) setStatus(oops, 'bad');
        else if (mine && v.lastLetter) setStatus('Only its last letter is left. What is it?', 'good');
        else if (mine) setStatus('What goes between? First answer counts!', 'good');
        else setStatus(`${them} is guessing…`);
        break;
      case 'result':
        if (v.correct) setStatus(`${v.guess?.name} got it: ${v.guess?.text}!`, 'good');
        else setStatus(v.guess ? `${v.guess.name} said ${v.guess.text}. No!` : 'No answer.', 'bad');
        break;
      case 'chainEnd':
        if (v.winner === 'tie') setStatus('A tie!');
        else setStatus(v.winner === v.myTeam ? 'Your team wins the chain!' : `${TEAM_NAME[v.winner!]} wins the chain.`, v.winner === v.myTeam ? 'good' : '');
        break;
      case 'gameEnd':
        setStatus(`Round scores: you got +${v.gamePoints.toLocaleString()} this round. Look at the TV!`, 'good');
        break;
    }
  }

  function tick() {
    if (!view) return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    const timed = view.phase === 'pick' || view.phase === 'guess';
    timerEl.textContent = timed ? `${secs}s` : '';
    timerEl.classList.toggle('low', timed && secs <= 5);
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      view = raw as LinksPlayerView;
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
