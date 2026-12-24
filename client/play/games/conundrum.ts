import { nameList } from '../../../shared/everyoneAnswers';
import { CONUNDRUM_LETTERS, type ConundrumInput, type ConundrumPlayerView } from '../../../shared/games/conundrum';
import { h } from '../dom';
import type { Controller } from '../main';
import { createReplyChoice } from './replyChoice';

/**
 * The scrambled letters and a buzzer. Shuffle them while you think; buzz, and the buzzer gives way
 * to the letters to spell the word with, tapping them into place against a clock of your own.
 */
export function createConundrum(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: ConundrumPlayerView | null = null;
  let phaseEndsAt = 0;
  let puzzleKey = 0;
  /** Letters in the order shown, and the word being spelt, as indexes into view.letters. */
  let order: number[] = [];
  let spelt: number[] = [];
  /** Handed in, waiting to hear. */
  let sent = false;
  /** Someone else buzzed, and we're spelling an answer of our own. */
  let replying = false;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const scoreEl = h('span');
  const wordEl = h('div', { class: 'lw-word' });
  const statusEl = h('div', { class: 'ra-status' });
  const lettersEl = h('div', { class: 'lw-letters' });
  const meaningEl = h('div', { class: 'cn-meaning' });
  const buzzBtn = h('button', { class: 'tu-buzz', type: 'button' }, 'BUZZ') as HTMLButtonElement;
  const shuffleBtn = h('button', { class: 'secondary', type: 'button' }, 'Shuffle') as HTMLButtonElement;
  const clearBtn = h('button', { class: 'secondary', type: 'button' }, 'Clear') as HTMLButtonElement;
  const doneBtn = h('button', { class: 'ra-submit', type: 'button' }, 'That’s it!') as HTMLButtonElement;
  const buttonsEl = h('div', { class: 'ra-buttons cn-buttons' }, shuffleBtn, clearBtn, doneBtn);
  const choice = createReplyChoice({
    answer() {
      if (!view?.reply) return;
      replying = true;
      sent = false;
      spelt = [];
      if (view.reply !== 'thinking') send({ type: 'think' } satisfies ConundrumInput);
      render();
    },
    wait() {
      replying = false;
      send({ type: 'wait' } satisfies ConundrumInput);
      render();
    },
  });

  root.append(h('div', { class: 'ra lw cn' }, h('div', { class: 'wr-top' }, headerEl, timerEl, scoreEl), wordEl, statusEl, lettersEl, meaningEl, buzzBtn, buttonsEl, choice.el));

  const spelling = () => (!!view?.answering || replying) && !sent;

  buzzBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!view?.canBuzz) return;
    navigator.vibrate?.(30);
    send({ type: 'buzz' } satisfies ConundrumInput);
  });
  lettersEl.addEventListener('pointerdown', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-index]');
    if (!tile || !spelling()) return;
    e.preventDefault();
    const i = Number(tile.dataset.index);
    if (spelt.includes(i)) return;
    spelt.push(i);
    navigator.vibrate?.(10);
    render();
  });
  wordEl.addEventListener('pointerdown', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-pos]');
    if (!tile || !spelling()) return;
    e.preventDefault();
    spelt.splice(Number(tile.dataset.pos), 1);
    render();
  });
  shuffleBtn.addEventListener('click', () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    render();
  });
  clearBtn.addEventListener('click', () => {
    spelt = [];
    render();
  });
  doneBtn.addEventListener('click', () => {
    if (!spelling() || spelt.length < CONUNDRUM_LETTERS) return;
    send({ type: 'answer', word: spelt.map((i) => view!.letters[i]).join('') } satisfies ConundrumInput);
    if (replying) replying = false;
    else sent = true;
    render();
  });

  function tile(letter: string, extra = '') {
    return h('div', { class: `ra-tile${extra}` }, h('span', { class: 'ra-letter' }, letter));
  }

  function setStatus(text: string, kind: '' | 'good' | 'bad' = '') {
    statusEl.textContent = text;
    statusEl.className = `ra-status ${kind}`;
  }

  function render() {
    if (!view) return;
    const v = view;
    if (v.puzzleNumber !== puzzleKey) {
      puzzleKey = v.puzzleNumber;
      order = Array.from({ length: CONUNDRUM_LETTERS }, (_, i) => i);
    }
    if (!v.reply) replying = false;
    const open = v.answering || replying;
    if (!open) {
      spelt = [];
      sent = false;
    }
    headerEl.textContent = `Conundrum ${v.puzzleNumber}/${v.totalPuzzles}`;
    scoreEl.textContent = `${v.score.toLocaleString()} pts`;

    const used = new Set(spelt);
    lettersEl.replaceChildren(
      ...order.map((i) => {
        if (!v.letters) return h('div', { class: 'ra-tile cn-down' });
        const el = tile(v.letters[i], used.has(i) ? ' used' : '');
        el.dataset.index = String(i);
        return el;
      }),
    );
    lettersEl.hidden = v.phase === 'reveal' || v.phase === 'gameEnd';

    const word = v.answer?.word ?? spelt.map((i) => v.letters[i]).join('');
    wordEl.replaceChildren(
      ...[...word].map((l, pos) => {
        const el = tile(l);
        el.dataset.pos = String(pos);
        return el;
      }),
    );
    wordEl.hidden = !open && v.phase !== 'reveal';
    const d = v.phase === 'reveal' ? v.answer?.definition : null;
    meaningEl.textContent = d ? `${v.answer!.word.toLowerCase()} (${d.partOfSpeech}): ${d.text}` : '';

    choice.update(v, replying, "you'll get more time.");
    buzzBtn.hidden = v.answering || v.reply !== null || v.phase === 'reveal' || v.phase === 'gameEnd';
    buzzBtn.disabled = !v.canBuzz;
    buttonsEl.hidden = v.phase !== 'solve' && v.phase !== 'buzzed';
    clearBtn.hidden = doneBtn.hidden = !open;
    clearBtn.disabled = !spelling() || spelt.length === 0;
    doneBtn.disabled = !spelling() || spelt.length < CONUNDRUM_LETTERS;

    const wrong = v.answers.filter((a) => !a.correct);
    const right = v.answers.filter((a) => a.correct);
    if (v.phase === 'ready') setStatus('Finger on the buzzer…');
    else if (v.phase === 'solve') {
      if (v.out) setStatus('You’re out for this one.', 'bad');
      else if (wrong.length > 1) setStatus(`${nameList(wrong.map((a) => a.name))} got it wrong. Buzz in!`);
      else if (wrong.length) setStatus(wrong[0].text ? `${wrong[0].name} said ${wrong[0].text}. No! Buzz in!` : `${wrong[0].name} ran out of time. Buzz in!`);
      else setStatus('Buzz when you see the word!');
    } else if (v.phase === 'buzzed') {
      if (open) setStatus('Spell it out!', 'good');
      else if (v.reply === 'answered') setStatus(`You said ${v.myAnswer}`, 'good');
      else if (v.reply || v.out) setStatus(`${v.buzzerName} buzzed!`);
      else setStatus(v.myAnswer ? `You said ${v.myAnswer}. Waiting for the others…` : 'Waiting for the others…');
    }
    else if (v.phase === 'reveal') setStatus(v.points ? `You got it! +${v.points}` : right.length ? `${nameList(right.map((a) => a.name))} got it!` : 'Nobody got it.', v.points ? 'good' : '');
    else setStatus(`Round scores: you got +${v.gamePoints.toLocaleString()} this round. Look at the TV!`, 'good');
  }

  function tick() {
    if (!view) return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    const timed = view.answering || view.reply !== null || (view.phase === 'solve' && !view.out);
    timerEl.textContent = timed ? `${secs}s` : '';
    timerEl.classList.toggle('low', timed && secs <= 5);
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      view = raw as ConundrumPlayerView;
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
