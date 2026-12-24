import type { GameInfo, GiveUpView } from '../protocol';
/** Each mode is a question bank in server/games/blockbusters. */
export const BLOCKBUSTERS: GameInfo = {
  id: 'blockbusters',
  name: 'Blockbusters',
  description: "Two teams race across a board of initials. Answer a question whose answer has a hexagon's initials to take it; first to link their sides wins the game, and first to two games wins the match.",
  minPlayers: 2,
  maxPlayers: 8,
  modes: [{ id: 'general', name: 'General Knowledge', description: 'Famous people, places, science and pop culture.' }],
};

/**
 * Pink links the top and bottom edges; Blue links the left and right. With an even number of
 * players the teams are equal and the board is 4 by 4. With an odd number, Pink is the smaller
 * team and the board is the show's 5 wide by 4 high, so Pink needs 4 hexagons and Blue 5.
 */
/** Shown to players as Pink ('red') and Blue ('white'). */
export type Team = 'red' | 'white';

export const boardSize = (playerCount: number) => (playerCount % 2 === 0 ? { cols: 4, rows: 4 } : { cols: 5, rows: 4 });

/**
 * Hexagons are flat-topped, in columns, with every odd column shifted down half a hexagon (as
 * on the show). Cells are numbered row by row: index = row * cols + col.
 */
export function neighbours(index: number, cols: number, rows: number): number[] {
  const col = index % cols;
  const row = Math.floor(index / cols);
  const odd = col % 2 === 1;
  const offsets = odd
    ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]]
    : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
  return offsets
    .map(([dc, dr]) => [col + dc, row + dr])
    .filter(([c, r]) => c >= 0 && c < cols && r >= 0 && r < rows)
    .map(([c, r]) => r * cols + c);
}

/** The hexagons of a winning path for `team` (top to bottom for Red, left to right for White), or null. */
export function winningPath(owners: (Team | null)[], team: Team, cols: number, rows: number): number[] | null {
  const starts = owners.flatMap((o, i) => (o === team && (team === 'red' ? i < cols : i % cols === 0) ? [i] : []));
  const isGoal = (i: number) => (team === 'red' ? Math.floor(i / cols) === rows - 1 : i % cols === cols - 1);
  const from = new Map<number, number>(starts.map((s) => [s, -1]));
  const queue = [...starts];
  while (queue.length) {
    const cell = queue.shift()!;
    if (isGoal(cell)) {
      const path: number[] = [];
      for (let c = cell; c !== -1; c = from.get(c)!) path.unshift(c);
      return path;
    }
    for (const n of neighbours(cell, cols, rows)) {
      if (owners[n] === team && !from.has(n)) {
        from.set(n, cell);
        queue.push(n);
      }
    }
  }
  return null;
}

/**
 * Where a cell's centre is, for hexagons of radius `r` with the board's top-left corner at (0, 0).
 * Odd columns sit half a hexagon lower. Works for the frame's cells outside the board too.
 */
export function hexCentre(col: number, row: number, r: number) {
  const hexH = Math.sqrt(3) * r;
  const odd = Math.abs(col % 2) === 1;
  return { x: r + col * 1.5 * r, y: hexH / 2 + row * hexH + (odd ? hexH / 2 : 0) };
}

/**
 * The ring of hexagons round the board that makes its frame, as on the show: Red's rows above and
 * below, White's columns down each side (corners included). They tile with the board's own
 * hexagons, so the bands, and the line where red meets white, follow hexagon edges. Draw them
 * clipped to the frame.
 */
export function frameCells(cols: number, rows: number): { col: number; row: number; team: Team }[] {
  const cells: { col: number; row: number; team: Team }[] = [];
  for (let col = -1; col <= cols; col++) {
    for (let row = -2; row <= rows + 1; row++) {
      if (col >= 0 && col < cols && row >= 0 && row < rows) continue;
      cells.push({ col, row, team: col < 0 || col >= cols ? 'white' : 'red' });
    }
  }
  return cells;
}

/**
 * 'pick': the team in control chooses a letter.
 * 'question': the question is read out a letter at a time; anyone not locked out can buzz,
 *   which stops the reading where it is.
 * 'answer': whoever buzzed types their answer.
 * 'result': whether they were right, and the answer.
 * 'boardEnd': a team linked its sides.
 * 'goldOffer': with tickets on, the winners can play Gold Rush for double or nothing.
 * 'goldRush': they are. 'goldEnd': how it went.
 */
export type BlockbustersPhase = 'pick' | 'question' | 'answer' | 'result' | 'boardEnd' | 'goldOffer' | 'goldRush' | 'goldEnd' | 'gameEnd';

/** Games to win the match. */
export const WINS_NEEDED = 2;

/** Gold Rush's board, crossed left to right. */
export const GOLD_COLS = 5;
export const GOLD_ROWS = 4;

export interface GoldHex {
  letter: string;
  state: 'free' | 'gold' | 'black';
}

/** The hexagon just played, and its answer. */
export interface GoldLast {
  index: number;
  right: boolean;
  answer: string;
}

export interface GoldView {
  /** Who decides, and plays. */
  player: { id: string; name: string };
  team: Team;
  /** Tickets each: what they have, and what they'd have by winning. */
  keep: number;
  play: number;
  /** Empty until they're playing. */
  hexes: GoldHex[];
  current: number | null;
  clue: string | null;
  last: GoldLast | null;
  /** The gold path, once they've won. */
  path: number[];
  result: 'won' | 'blocked' | 'time' | null;
}

/** Text size for a hexagon's initials, as a share of its radius: smaller the more there are. */
export const initialsScale = (initials: string) => [0.8, 0.8, 0.62, 0.46, 0.38, 0.32][Math.min(5, initials.length)];

export interface BlockbustersHex {
  /** The initials of the answer (one or more letters, e.g. "AE" for Albert Einstein). */
  letter: string;
  owner: Team | null;
}

export interface BlockbustersPlayerInfo {
  id: string;
  name: string;
  color: string;
  /** Null for someone who joined after the teams were made (they watch). */
  team: Team | null;
  score: number;
  gamePoints: number;
}

interface ViewBase {
  phase: BlockbustersPhase;
  /** Which game of the match this is. */
  board: number;
  cols: number;
  rows: number;
  hexes: BlockbustersHex[];
  /** The team choosing the next letter. */
  control: Team;
  /** The hexagon being played for. */
  current: number | null;
  /** The whole question; only the first `revealed` characters have been read out so far. */
  question: string | null;
  revealed: number;
  /** Still being read: one more character every `charMs`, starting from `revealed`. */
  reading: boolean;
  charMs: number;
  /** Who buzzed, and which teams can't buzz on this question any more. */
  buzzer: { id: string; name: string; team: Team } | null;
  lockedOut: Team[];
  /** At 'result': what the buzzer typed, whether it was right (null if nobody buzzed), and the answer. */
  guess: string | null;
  correct: boolean | null;
  answer: string | null;
  /** Gold Rush, from the offer on. */
  gold: GoldView | null;
  /** At 'boardEnd': the winners and their path. */
  winner: Team | null;
  winningPath: number[];
  /** Games each team has won. */
  wins: Record<Team, number>;
  msLeft: number;
}

export interface BlockbustersHostView extends ViewBase {
  topic: string;
  players: BlockbustersPlayerInfo[];
}

export interface BlockbustersPlayerView extends ViewBase, GiveUpView {
  myTeam: Team | null;
  /** Gold Rush is this player's to decide on and play. */
  myGold: boolean;
  /** This player buzzed in (and answers). */
  isBuzzer: boolean;
  /** Points this game, and in the whole session. */
  gamePoints: number;
  score: number;
}

export type BlockbustersInput = { type: 'pick'; index: number } | { type: 'buzz' } | { type: 'answer'; text: string } | { type: 'gold'; play: boolean } | { type: 'pass' };
