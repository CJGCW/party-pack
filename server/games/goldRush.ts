import { join } from 'node:path';
import { GOLD_COLS, GOLD_ROWS, winningPath, type GoldHex, type GoldLast } from '../../shared/games/blockbusters';
import { isRightAnswer, shownAnswer } from './blockbusters/answers';
import { loadQuestionFile, shuffle, type Question } from './questions';

/** The most letters that fit a hexagon. */
const MOST_LETTERS = 5;

/**
 * One letter for every word, small ones included ("The Statue of Liberty" -> TSOL), hyphens
 * splitting them. Not the main game's rule (see answerInitials).
 */
export const goldInitials = (answer: string) =>
  shownAnswer(answer)
    .split(/[\s-]+/)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, '')[0]?.toUpperCase() ?? '')
    .join('');

// In a folder of its own: every .txt straight in ./blockbusters is a topic.
const QUESTIONS = loadQuestionFile(
  join(import.meta.dirname, 'blockbusters', 'gold-rush', 'goldRush.txt'),
  (q) => q.correct.length === 1 && goldInitials(q.correct[0]).length > 0 && goldInitials(q.correct[0]).length <= MOST_LETTERS,
  'gold rush',
);

/** Clues already on a board, so the next few Gold Rushes have new ones. */
const seen = new Set<Question>();

/** A clue for every hexagon, all with different initials, unseen ones first. */
function deal(count: number): Question[] {
  const board = new Map<string, Question>();
  const add = (questions: Question[]) => {
    for (const q of shuffle([...questions])) {
      if (board.size < count && !board.has(goldInitials(q.correct[0]))) board.set(goldInitials(q.correct[0]), q);
    }
  };
  add(QUESTIONS.filter((q) => !seen.has(q)));
  if (board.size < count) {
    seen.clear();
    add(QUESTIONS);
  }
  for (const q of board.values()) seen.add(q);
  return shuffle([...board.values()]);
}

/**
 * The board for Gold Rush, one player against the clock (which the game keeps): right answers turn
 * hexagons gold, wrong ones and passes black, and gold has to reach from the left side to the right.
 */
export class GoldRush {
  readonly questions = deal(GOLD_COLS * GOLD_ROWS);
  readonly hexes: GoldHex[] = this.questions.map((q) => ({ letter: goldInitials(q.correct[0]), state: 'free' }));
  current: number | null = null;
  last: GoldLast | null = null;

  get question() {
    return this.current === null ? null : this.questions[this.current];
  }

  pick(index: unknown): boolean {
    if (this.current !== null || !Number.isInteger(index) || this.hexes[index as number]?.state !== 'free') return false;
    this.current = index as number;
    return true;
  }

  /** What's typed, or null to pass. */
  answer(text: string | null) {
    if (this.current === null) return;
    const answer = this.question!.correct[0];
    const right = !!text && isRightAnswer(text, answer);
    this.hexes[this.current].state = right ? 'gold' : 'black';
    this.last = { index: this.current, right, answer: shownAnswer(answer) };
    this.current = null;
  }

  private across(open: (state: GoldHex['state']) => boolean) {
    return winningPath(this.hexes.map((h) => (open(h.state) ? 'white' : null)), 'white', GOLD_COLS, GOLD_ROWS);
  }

  /** The gold path from side to side, once there is one. */
  get path() {
    return this.across((s) => s === 'gold');
  }

  /** Black all the way through: there's no getting across any more. */
  get blocked() {
    return !this.across((s) => s !== 'black');
  }
}
