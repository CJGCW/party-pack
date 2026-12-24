// Buzzer games where everyone can answer (Letter Drop, Conundrum): once someone buzzes, everyone
// else still in can answer too, in the same time, or wait. Nobody hears who's right till all the
// answers are in. A wrong answer puts you out if nobody was right; whoever waited plays on.

/** What someone's doing while there's an answer to give. */
export type Reply = 'thinking' | 'answered' | 'waiting';

/** An answer, once they're all shown. */
export interface ShownAnswer {
  playerId: string;
  name: string;
  /** '' if they buzzed and gave none. */
  text: string;
  correct: boolean;
  /** What it scored. */
  points: number;
}

/** The buzzer being right leaves half for anyone else who was. */
const ALSO_RIGHT = 0.5;
/** The buzzer being wrong, when more than one other was right. */
const SHARED_RIGHT = 0.75;

/** What each answer's worth, as a share of the puzzle. */
export function answerShares(answers: { playerId: string; correct: boolean }[], buzzerId: string): Map<string, number> {
  const right = answers.filter((a) => a.correct).map((a) => a.playerId);
  const buzzerRight = right.includes(buzzerId);
  return new Map(right.map((id) => [id, id === buzzerId ? 1 : buzzerRight ? ALSO_RIGHT : right.length === 1 ? 1 : SHARED_RIGHT]));
}

/** "ALEX", "ALEX and SAM", "ALEX, SAM and JO". */
export function nameList(names: string[]) {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
