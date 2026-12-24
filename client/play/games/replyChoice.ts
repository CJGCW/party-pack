import type { Reply } from '../../../shared/everyoneAnswers';
import { h } from '../dom';

/**
 * Someone else has buzzed: answer as well, or wait. Used by the games in shared/everyoneAnswers.ts.
 * With the answer box open only "Wait" is left, small, so there's room for the box (and the keyboard).
 */
export function createReplyChoice(on: { answer(): void; wait(): void }) {
  const answerLabel = h('span');
  const answerNote = h('small');
  const waitLabel = h('span');
  const waitNote = h('small');
  const answerBtn = h('button', { class: 'rc-answer', type: 'button' }, answerLabel, answerNote);
  const waitBtn = h('button', { class: 'rc-wait', type: 'button' }, waitLabel, waitNote);
  // On the tap itself: phones only open the keyboard for a box focused there and then.
  answerBtn.addEventListener('click', () => on.answer());
  waitBtn.addEventListener('click', () => {
    navigator.vibrate?.(10);
    on.wait();
  });
  const el = h('div', { class: 'rc' }, answerBtn, waitBtn);
  el.hidden = true;

  return {
    el,
    /** `ifWrong`: what waiting gets you if the buzzer's wrong ("you'll keep getting clues."). */
    update(v: { reply: Reply | null; buzzerName: string | null; tickets: boolean }, boxOpen: boolean, ifWrong: string) {
      el.hidden = v.reply === null;
      if (v.reply === null) return;
      const answered = v.reply === 'answered';
      const waiting = v.reply === 'waiting';
      el.classList.toggle('open', boxOpen);
      answerBtn.hidden = boxOpen;
      answerBtn.classList.toggle('chosen', answered);
      waitBtn.classList.toggle('chosen', waiting && !boxOpen);
      answerLabel.textContent = answered ? 'Change my answer' : `Answer for ${v.tickets ? 'tickets' : 'points'}`;
      answerNote.textContent = "If you're wrong, you could be out.";
      waitLabel.textContent = waiting && !boxOpen ? 'Waiting' : boxOpen || answered ? 'Wait instead' : 'Wait';
      waitNote.textContent = boxOpen ? '' : `If ${v.buzzerName ?? 'they'} is wrong, ${ifWrong}`;
    },
  };
}
