import { nameList } from '../../../shared/everyoneAnswers';
import { HIDDEN, type TossUpInput, type TossUpPlayerView } from '../../../shared/games/tossUp';
import { h } from '../dom';
import type { Controller } from '../main';
import { createReplyChoice } from './replyChoice';

export function createTossUp(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: TossUpPlayerView | null = null;
  let phaseEndsAt = 0;
  /** Set when we've just tapped BUZZ and are waiting to hear if we got it. */
  let buzzPending = false;
  /** Someone else buzzed, and we're typing an answer of our own. */
  let replying = false;
  let statusKey = '';

  const headerEl = h('span');
  const valueEl = h('span', { class: 'tu-value' });
  const scoreEl = h('span');
  const categoryEl = h('div', { class: 'tu-category' });
  const boardEl = h('div', { class: 'tu-board' });
  const statusEl = h('div', { class: 'tu-status' });

  const buzzButton = h('button', { class: 'tu-buzz', type: 'button' }, 'BUZZ');
  const answerInput = h('input', {
    class: 'tu-input',
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: 'Type the answer',
    maxlength: '80',
  });
  const timerEl = h('div', { class: 'tu-timer' });
  const answerForm = h(
    'form',
    {
      class: 'tu-answer',
      onsubmit: (e) => {
        e.preventDefault();
        if (!answerInput.value.trim()) return;
        send({ type: 'answer', text: answerInput.value } satisfies TossUpInput);
        answerInput.disabled = true;
        if (replying) answerInput.blur();
        replying = false;
      },
    },
    answerInput,
    h('button', { type: 'submit' }, 'Solve'),
  );

  const choice = createReplyChoice({
    answer() {
      if (!view?.reply) return;
      replying = true;
      if (view.reply !== 'thinking') send({ type: 'think' } satisfies TossUpInput);
      showAnswerBox();
      render();
    },
    wait() {
      replying = false;
      answerInput.blur();
      send({ type: 'wait' } satisfies TossUpInput);
      render();
    },
  });

  // Show the answer box immediately on tap: phones only open the keyboard when
  // focus happens inside the tap itself, not after the server replies.
  buzzButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!view?.canBuzz || buzzPending) return;
    buzzPending = true;
    send({ type: 'buzz' } satisfies TossUpInput);
    showAnswerBox();
  });

  root.append(
    h(
      'div',
      { class: 'tu' },
      h('div', { class: 'wr-top' }, headerEl, valueEl, scoreEl),
      categoryEl,
      boardEl,
      statusEl,
      buzzButton,
      timerEl,
      answerForm,
      choice.el,
    ),
  );

  function showAnswerBox() {
    answerInput.value = '';
    answerInput.disabled = false;
    buzzButton.hidden = true;
    answerForm.hidden = false;
    answerInput.focus();
  }

  function setStatus(text: string, kind: '' | 'good' | 'bad' = '') {
    statusEl.textContent = text;
    statusEl.className = `tu-status ${kind}`;
  }

  function drawBoard(lines: string[]) {
    boardEl.replaceChildren(
      ...lines.map((line) =>
        h(
          'div',
          { class: 'tu-line' },
          ...[...line].map((ch) =>
            h('span', { class: ch === ' ' ? 'tu-gap' : ch === HIDDEN ? 'tu-cell' : 'tu-cell shown' }, ch === HIDDEN ? '' : ch),
          ),
        ),
      ),
    );
  }

  function render() {
    if (!view) return;
    headerEl.textContent = `Puzzle ${view.puzzleNumber}/${view.totalPuzzles}`;
    valueEl.textContent = view.value.toLocaleString();
    scoreEl.textContent = `${view.score.toLocaleString()} pts`;
    categoryEl.textContent = view.category;
    drawBoard(view.lines);

    // We tapped BUZZ but someone else got there first.
    if (buzzPending && view.phase !== 'revealing' && !view.answering) buzzPending = false;
    if (view.answering) buzzPending = false;

    if (view.reply === null) replying = false;
    const answeringNow = view.answering || buzzPending || replying;
    if (answeringNow && answerForm.hidden) showAnswerBox();
    answerForm.hidden = !answeringNow;
    choice.update(view, replying, "you'll keep getting clues.");
    buzzButton.hidden = answeringNow || view.reply !== null;
    buzzButton.disabled = !view.canBuzz;
    timerEl.hidden = !view.answering && !view.reply;

    // Status line: only rewrite it when the situation changes.
    const key = `${view.puzzleNumber}|${view.phase}|${view.lockedOut}|${view.answers.length}|${view.buzzerName ?? ''}|${view.answering}|${view.reply}|${view.myAnswer}|${replying}`;
    if (key === statusKey) return;
    statusKey = key;

    const { answers } = view;
    const right = answers.filter((a) => a.correct);
    const said = view.myAnswer.toUpperCase();
    switch (view.phase) {
      case 'intro':
        setStatus(`Get ready! Worth ${view.value.toLocaleString()} points.`);
        break;
      case 'revealing':
        if (view.lockedOut) setStatus("You're out for this puzzle.", 'bad');
        else if (answers.length) setStatus(`${nameList(answers.map((a) => a.name))} got it wrong. Buzz in!`);
        else setStatus('Buzz in when you know it!');
        break;
      case 'buzzed':
        if (view.answering || replying) setStatus('Your answer:');
        else if (view.reply === 'answered') setStatus(`You said ${said}`, 'good');
        else if (view.reply) setStatus(`${view.buzzerName} buzzed in!`);
        else if (view.lockedOut) setStatus(`${view.buzzerName} is answering…`);
        else setStatus(said ? `You said ${said}. Waiting for the others…` : 'Waiting for the others…');
        break;
      case 'solved':
        setStatus(view.gotPoints ? `You got it! +${view.gotPoints.toLocaleString()}` : `${nameList(right.map((a) => a.name))} solved it!`, 'good');
        break;
      case 'unsolved':
        setStatus('Nobody solved it.');
        break;
      case 'gameEnd':
        setStatus(`Round scores: you got +${view.gamePoints.toLocaleString()} this round. Look at the TV!`, 'good');
        break;
    }
  }

  function tick() {
    if (!view || view.phase !== 'buzzed') return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    timerEl.textContent = view.answering || view.reply ? `${secs}s` : '';
    timerEl.classList.toggle('low', secs <= 5);
  }
  const interval = setInterval(tick, 200);

  answerForm.hidden = true;

  return {
    update(raw) {
      view = raw as TossUpPlayerView;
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
