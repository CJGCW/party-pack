import { GOLD_COLS, GOLD_ROWS, frameCells, hexCentre, initialsScale, type BlockbustersInput, type BlockbustersPlayerView, type Team } from '../../../shared/games/blockbusters';
import { h } from '../dom';
import type { Controller } from '../main';

const TEAM_NAME: Record<Team, string> = { red: 'PINK', white: 'BLUE' };
/** What each team is trying to link. */
const TEAM_GOAL: Record<Team, string> = { red: 'top ↕ bottom', white: 'left ↔ right' };

/**
 * Blockbusters on the phone: the board (tap a letter when it's your team's pick), a buzzer while
 * a question is up, and the choices if you buzzed in first.
 */
export function createBlockbusters(root: HTMLElement, send: (input: unknown) => void): Controller {
  let view: BlockbustersPlayerView | null = null;
  let phaseEndsAt = 0;

  const headerEl = h('span');
  const timerEl = h('span', { class: 'wr-timer' });
  const teamEl = h('span', { class: 'bb-team' });
  const boardEl = h('div', { class: 'bb-board' });
  const letterEl = h('div', { class: 'bb-letter' });
  const questionEl = h('div', { class: 'tv-question' });
  /** Read so far, and the rest kept invisible so the text doesn't jump around as it grows. */
  const readEl = h('span');
  const unreadEl = h('span', { class: 'bb-unread' });
  questionEl.append(readEl, unreadEl);
  let viewAt = 0;
  const buzzBtn = h('button', { class: 'bb-buzz', type: 'button' }, 'BUZZ');
  const inputEl = h('input', { class: 'pe-input', type: 'text', autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'send', maxlength: '80', placeholder: 'Your answer' });
  const answerForm = h(
    'form',
    {
      class: 'pe-form',
      onsubmit: (e) => {
        e.preventDefault();
        const text = inputEl.value.trim();
        if (!text || !(goldTurn() ? view!.gold!.current !== null : view?.phase === 'answer' && view.isBuzzer)) return;
        send({ type: 'answer', text } satisfies BlockbustersInput);
        inputEl.value = '';
      },
    },
    inputEl,
    h('button', { type: 'submit' }, 'Answer'),
  );
  const passBtn = h('button', { class: 'secondary', type: 'button', onclick: () => send({ type: 'pass' } satisfies BlockbustersInput) }, 'Pass');
  const goldPlay = h('span');
  const goldKeep = h('span');
  const offerEl = h(
    'div',
    { class: 'bb-offer' },
    h('button', { class: 'bb-gold', type: 'button', onclick: () => send({ type: 'gold', play: true } satisfies BlockbustersInput) }, goldPlay),
    h('button', { class: 'secondary', type: 'button', onclick: () => send({ type: 'gold', play: false } satisfies BlockbustersInput) }, goldKeep),
  );
  const rulesEl = h('div', { class: 'bb-rules' });
  /** Gold Rush: the hexagon just tapped, so the box (and the keyboard) opens with the tap. */
  let tapped: number | null = null;
  const statusEl = h('div', { class: 'tu-status' });
  root.append(h('div', { class: 'bb' }, h('div', { class: 'wr-top' }, headerEl, timerEl, teamEl), boardEl, letterEl, questionEl, buzzBtn, answerForm, passBtn, rulesEl, offerEl, statusEl));

  boardEl.addEventListener('pointerdown', (e) => {
    const hex = (e.target as HTMLElement).closest<HTMLElement>('.bb-hex.pickable');
    if (!hex || !canPick()) return;
    e.preventDefault();
    send({ type: 'pick', index: Number(hex.dataset.index) } satisfies BlockbustersInput);
    if (!goldTurn()) return;
    tapped = Number(hex.dataset.index);
    renderGold(view!);
  });
  buzzBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (canBuzz()) send({ type: 'buzz' } satisfies BlockbustersInput);
  });

  /** Gold Rush is on, and it's this player's to play. */
  const goldTurn = () => view?.phase === 'goldRush' && !!view.myGold;
  const canPick = () => (goldTurn() ? view!.gold!.current === null && tapped === null : view?.phase === 'pick' && view.myTeam === view.control);
  const canBuzz = () => view?.phase === 'question' && !!view.myTeam && !view.lockedOut.includes(view.myTeam);

  function setStatus(text: string, kind: '' | 'good' | 'bad' = '') {
    statusEl.textContent = text;
    statusEl.className = `tu-status ${kind}`;
  }

  /**
   * Flat-topped hexagons in columns, odd columns half a hexagon lower, sized to the phone. Framed
   * like the show by a ring of one team's hexagons above and below and the other's down the sides (clipped
   * by the board's edge), so the bands follow the hexagons' edges; between them the lines are dark.
   */
  function renderBoard(v: BlockbustersPlayerView) {
    const gold = v.gold?.hexes.length ? v.gold : null;
    const { cols, rows } = gold ? { cols: GOLD_COLS, rows: GOLD_ROWS } : v;
    const hexes = gold ? gold.hexes.map((x) => ({ letter: x.letter, owner: x.state === 'free' ? null : x.state })) : v.hexes;
    const current = gold ? gold.current : v.current;
    const path = gold ? gold.path : v.winningPath;
    const padRatio = 0.42;
    const width = Math.min(window.innerWidth, 520) - 40;
    const r = width / (1.5 * cols + 0.5 + padRatio * 2);
    const pad = r * padRatio;
    const hexH = Math.sqrt(3) * r;
    const height = hexH * (rows + 0.5) + pad * 2;
    boardEl.style.width = `${width}px`;
    boardEl.style.height = `${height}px`;
    const pickable = canPick();
    const placeAt = (el: HTMLElement, col: number, row: number, fontScale = 0.8) => {
      const { x, y } = hexCentre(col, row, r);
      el.style.cssText = `left:${pad + x - r}px;top:${pad + y - hexH / 2}px;width:${2 * r}px;height:${hexH}px;font-size:${r * fontScale}px`;
      return el;
    };
    const place = (el: HTMLElement, i: number) => placeAt(el, i % cols, Math.floor(i / cols), initialsScale(hexes[i].letter));
    const ring = (team: Team) => (!gold ? team : team === 'white' ? 'gold' : 'black');
    boardEl.replaceChildren(
      ...frameCells(cols, rows).map((cell) => placeAt(h('div', { class: `bb-ring ${ring(cell.team)}` }), cell.col, cell.row)),
      ...hexes.map((_, i) => place(h('div', { class: 'bb-hex-back' }), i)),
      ...hexes.map((hex, i) => {
        const cls = ['bb-hex'];
        if (hex.owner) cls.push(hex.owner);
        else if (pickable) cls.push('pickable');
        if (i === current && !hex.owner) cls.push('current');
        if (path.includes(i)) cls.push('path');
        const el = place(h('div', { class: cls.join(' ') }, hex.letter), i);
        el.dataset.index = String(i);
        return el;
      }),
    );
  }

  function render() {
    if (!view) return;
    const v = view;
    const amBuzzer = v.isBuzzer;
    headerEl.textContent = `Game ${v.board}  ·  ${v.wins.red}–${v.wins.white}`;
    teamEl.textContent = v.myTeam ? `${TEAM_NAME[v.myTeam]} ${v.myTeam === 'red' ? '↕' : '↔'}` : 'Watching';
    teamEl.className = `bb-team ${v.myTeam ?? ''}`;

    const inGold = v.gold !== null && v.phase !== 'gameEnd';
    offerEl.hidden = rulesEl.hidden = !inGold || v.phase !== 'goldOffer';
    passBtn.hidden = true;
    if (inGold) return renderGold(v);

    const asking = v.phase === 'question' || v.phase === 'answer' || v.phase === 'result';
    renderBoard(v);
    boardEl.hidden = v.phase === 'question' || v.phase === 'answer' || v.phase === 'gameEnd';
    const letter = v.current !== null ? v.hexes[v.current].letter : '';
    letterEl.hidden = !asking;
    letterEl.textContent = letter;
    letterEl.style.fontSize = `${Math.round(60 * initialsScale(letter))}px`;
    questionEl.hidden = !asking || !v.question;
    showQuestion();
    buzzBtn.hidden = v.phase !== 'question' || !v.myTeam;
    buzzBtn.disabled = !canBuzz();

    // The buzzer types their answer; keep the keyboard up.
    const typing = v.phase === 'answer' && amBuzzer;
    answerForm.hidden = !typing;
    if (typing && document.activeElement !== inputEl) inputEl.focus();
    if (!typing) inputEl.value = '';

    const mine = v.myTeam;
    switch (v.phase) {
      case 'pick':
        if (!mine) setStatus(`${TEAM_NAME[v.control]} is choosing a letter…`);
        else if (mine === v.control) setStatus(`Your team's pick: tap a letter. Link ${TEAM_GOAL[mine]}!`, 'good');
        else setStatus(`${TEAM_NAME[v.control]} is choosing a letter…`);
        break;
      case 'question':
        if (!mine) setStatus('Buzz in if you know it!');
        else if (v.lockedOut.includes(mine)) setStatus('Your team missed this one. Over to the others…', 'bad');
        else setStatus(v.lockedOut.length ? 'The other team missed it. Your chance: buzz!' : 'Know it? Buzz in!');
        break;
      case 'answer':
        if (amBuzzer) setStatus(`Type the whole answer: initials ${letter.split('').join(' ')}.`, 'good');
        else setStatus(`${v.buzzer?.name} (${TEAM_NAME[v.buzzer!.team]}) buzzed in…`);
        break;
      case 'result':
        if (v.correct === null && !v.buzzer) setStatus(`Nobody got it. It was ${v.answer}.`, 'bad');
        else if (v.correct) setStatus(`${v.buzzer?.name} got it: ${v.answer}! ${TEAM_NAME[v.buzzer!.team]} takes ${letter}.`, 'good');
        else setStatus(`${v.buzzer?.name} ${v.guess ? `said "${v.guess}"` : 'ran out of time'}: not it.`, 'bad');
        break;
      case 'boardEnd':
        if (!v.winner) setStatus('The board is full: no winner this time.');
        else setStatus(v.winner === mine ? `Your team linked ${TEAM_GOAL[v.winner]}! You win game ${v.board}.` : `${TEAM_NAME[v.winner]} wins game ${v.board}.`, v.winner === mine ? 'good' : 'bad');
        break;
      case 'gameEnd':
        setStatus(`Round scores: you got +${v.gamePoints.toLocaleString()} this round. Look at the TV!`, 'good');
        break;
    }
  }

  function renderGold(v: BlockbustersPlayerView) {
    const g = v.gold!;
    const mine = v.myGold;
    const us = v.myTeam === g.team;
    headerEl.textContent = 'Gold Rush';
    buzzBtn.hidden = true;
    renderBoard(v);
    const index = v.phase === 'goldRush' ? (g.current ?? (mine ? tapped : null)) : null;
    const typing = goldTurn() && index !== null;
    boardEl.hidden = v.phase === 'goldOffer' || typing;
    letterEl.hidden = index === null;
    if (index !== null) {
      letterEl.textContent = g.hexes[index].letter;
      letterEl.style.fontSize = `${Math.round(60 * initialsScale(g.hexes[index].letter))}px`;
    }
    questionEl.hidden = index === null;
    readEl.textContent = g.clue ?? '';
    unreadEl.textContent = '';
    passBtn.hidden = !typing;
    if (answerForm.hidden === typing) inputEl.value = '';
    answerForm.hidden = !typing;
    if (typing && document.activeElement !== inputEl) inputEl.focus();

    if (v.phase === 'goldOffer') {
      goldPlay.textContent = `Play for ${g.play}`;
      goldKeep.textContent = `Keep ${g.keep}`;
      offerEl.hidden = !mine;
      rulesEl.replaceChildren(
        h('strong', {}, 'Double or nothing!'),
        h('p', {}, `Cross the gold board, left to right, in 60 seconds. ${us ? 'You each have' : `${TEAM_NAME[g.team]} have`} ${g.keep} tickets.`),
        h('p', {}, `Win and it's ${g.play} each. Lose and it's 0: everyone on the team gets nothing from this match.`),
      );
      setStatus(mine ? "You got the most right, so it's up to you." : `${g.player.name} is deciding for ${us ? 'your team' : TEAM_NAME[g.team]}…`, mine ? 'good' : '');
    } else if (v.phase === 'goldRush') {
      const last = g.last ? `${g.last.right ? '✓' : '✗'} ${g.last.answer}` : '';
      if (typing) setStatus('Type the whole answer, or pass.');
      else if (last) setStatus(mine ? `${last}. Pick another!` : last, g.last!.right ? 'good' : 'bad');
      else setStatus(mine ? 'Tap a hexagon. Get across, left to right!' : `${g.player.name} is playing for ${g.play} each!`, 'good');
    } else {
      const each = us ? 'You each get' : `${TEAM_NAME[g.team]} each get`;
      const why = g.result === 'time' ? 'Out of time.' : "There's no way across.";
      setStatus(g.result === 'won' ? `Across! ${each} ${g.play} tickets.` : `${why} ${each} nothing from this match.`, g.result === 'won' ? 'good' : 'bad');
    }
  }

  /** The question as far as it's been read, carrying on locally while it's being read. */
  function showQuestion() {
    const v = view;
    if (!v?.question) return;
    const read = v.reading ? Math.min(v.question.length, v.revealed + Math.floor((performance.now() - viewAt) / v.charMs)) : v.revealed;
    readEl.textContent = v.question.slice(0, read);
    unreadEl.textContent = v.question.slice(read);
  }
  const reader = setInterval(() => view?.reading && showQuestion(), 30);

  function tick() {
    if (!view) return;
    const secs = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
    const timed = ['pick', 'question', 'answer', 'goldOffer', 'goldRush'].includes(view.phase);
    timerEl.textContent = timed ? `${secs}s` : '';
    timerEl.classList.toggle('low', timed && secs <= (view.phase === 'goldRush' ? 10 : 3));
  }
  const interval = setInterval(tick, 200);

  return {
    update(raw) {
      view = raw as BlockbustersPlayerView;
      tapped = null;
      viewAt = performance.now();
      phaseEndsAt = performance.now() + view.msLeft;
      render();
      tick();
    },
    destroy() {
      clearInterval(interval);
      clearInterval(reader);
      root.replaceChildren();
    },
  };
}
