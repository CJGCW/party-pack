import type { GameInfo, PlayerInfo } from '../../shared/protocol';
import type { ModifierId, OwedBounty } from '../../shared/tickets/modifiers';
import type { Earned, PuzzleResult } from '../../shared/tickets/tickets';

/** What a running mini game is allowed to do to its room. */
export interface GameContext {
  /** Players currently in the room (including disconnected ones, check `connected`). */
  players(): PlayerInfo[];
  sendHost(view: unknown): void;
  sendPlayer(playerId: string, view: unknown): void;
  addScore(playerId: string, points: number): void;
  /** Ends the game and returns everyone to the lobby. */
  finish(): void;
  /**
   * Says who won and lost the round outright, instead of it being worked out from the points
   * (e.g. a game played away from the app where everyone lost). Call it before finish().
   */
  setRoundResult?(result: RoundResult): void;
  /**
   * A puzzle's over, and how everyone who played it did: called once a puzzle. Tickets are worked
   * out from it (see shared/tickets), and it's saved for tuning them. `parts`: how many of these
   * make up the game, if it isn't one for each of the lobby's puzzles.
   */
  puzzleOver?(results: PuzzleResult[], parts?: number): void;
  /** Games played after rounds: this was the session's last round, whatever was left of it. */
  endSession?(): void;
  /**
   * Trivia-style games: a question is now on screen (it stays current until the next one), so
   * the VIP can flag it for review. The answers only go to the review file, never to phones.
   */
  showingQuestion(question: QuestionForReview): void;
}

/** A question as saved for review if it's flagged. */
export interface QuestionForReview {
  /** E.g. the film or topic banner, or Blockbusters' initials. */
  banner?: string;
  question: string;
  answers: string[];
  wrong?: string[];
}

export interface MiniGame {
  start(): void;
  onInput(playerId: string, input: unknown): void;
  /** The player held down "I give up": they forfeit the puzzle or turn in play (see GiveUpView). */
  giveUp?(playerId: string): void;
  /** Re-send current views, e.g. after the host or a player reconnects. */
  syncHost(): void;
  syncPlayer(playerId: string): void;
  /** Games with teams: who was on each, and how it did. Asked when the game's finished. */
  teams?(): { members: string[]; score: number }[];
  /** Stop timers. Called whenever the game ends, normally or not. */
  dispose(): void;
}

/** Settings that apply to whichever game is played. */
export interface GameOptions {
  /** How many puzzles to play (Letter Drop puzzles, Word Rush words). */
  puzzles: number;
  /** WoochaWare debug: practice just this microgame. */
  microgame?: string;
  /** Trivia: mix Pick 'Em lists in with the questions. */
  mixLists?: boolean;
  /** Games with lobby choices played after rounds: the choices as picked (choice id → option id or ANY_OPTION). */
  choices?: Record<string, string>;
  /** Games played after rounds: who won and who lost the round just played. */
  roundResult?: RoundResult;
  /** A game played away from the app: its name. */
  externalGame?: string;
  /** Tickets are on (MiniGameDefinition.paysTickets), so games can show and play for them. */
  tickets?: boolean;
  /** Playing for modifiers too (see shared/tickets/modifiers.ts): the ones each player could find, as they don't hold them, and handing over what they've won. */
  finds?: { for(playerId: string): ModifierId[]; give(playerId: string, ids: ModifierId[]): void };
  /** Games played after rounds: the game just played, and what it paid everyone in tickets (whether or not they're on). */
  finished?: { name: string; earned: Earned[] };
  /** Games played after rounds: what the loser of the game just played has to do (see shared/tickets/modifiers.ts). */
  owed?: OwedBounty[];
  /** A callable game played after rounds (GameInfo.calls): the options players called this round. */
  calls?: string[];
}

/** The round just played: the players with the most points from it, and those with the fewest. */
export interface RoundResult {
  winners: string[];
  losers: string[];
}

export interface MiniGameDefinition {
  info: GameInfo;
  /** `modeId` is always one of `info.modes`. */
  create(ctx: GameContext, modeId: string, options: GameOptions): MiniGame;
  /** Games played after rounds: whether there's nothing to play for this round (e.g. nobody won), so it's skipped. */
  skipAfterRound?(options: GameOptions): boolean;
  /** Games played after rounds: whether, with these lobby choices, games pay tickets to spend in it. */
  paysTickets?(choices: Record<string, string> | undefined): boolean;
  /** Games played after rounds, that take tickets: something for a loser to do, not one of `avoid` if it can help it (null: there's nothing). */
  drawBounty?(avoid: string[]): string | null;
  /**
   * Games played after rounds: asked at the start of each session. True means rounds carry on,
   * however many the lobby set, until the game calls GameContext.endSession. Asked again after
   * each time it's played: once it's false, the lobby's number applies after all.
   */
  endlessSession?(choices: Record<string, string> | undefined, players: number): boolean;
  /** Callable games (GameInfo.calls): calls each player gets, asked at the start of each session (e.g. read from a file). 0 means it's automatic (see CallInfo.perPlayer). */
  callsPerPlayer?(): number;
  /** Callable games: which options can be called, given the lobby choices (all of them if missing). */
  callOptions?(choices: Record<string, string> | undefined): string[];
}
