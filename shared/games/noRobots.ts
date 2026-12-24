import type { GameInfo } from '../protocol';
import { MODIFIERS, type ModifierId } from '../tickets/modifiers';
import board from './noRobotsBoard.json';

export const NO_ROBOTS: GameInfo = {
  id: 'no-robots',
  name: 'No Robots!',
  description: 'Stop the light on a flashing board and pile up the points. Keep your pile while you can: land on a robot and it takes the lot.',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Everyone has 5 spins each round, and a different player starts each one.' }],
};

export type Face =
  | { is: 'points'; points: number; spin?: boolean; jackpot?: boolean }
  | { is: 'double' }
  | { is: 'mystery'; from: number; to: number; step: number }
  | { is: 'sides' }
  | { is: 'modifier' }
  | { is: 'robot' };

export interface Square {
  col: number;
  row: number;
  faces: Face[];
}

/** The squares, clockwise from the top left, so the ones either side in the list are next door. */
export const SQUARES = board.squares as Square[];
/** Spins each to start with, and robots that put you out. */
export const SPINS = board.spins;
export const ROBOTS_AND_OUT = board.robotsAndOut;
/** How much of the time there's a modifier up, and how often it's the shield. */
export const WHITE_SHOWING = board.whiteShowing;
export const SHIELD_OF_WHITE = board.shieldOfWhite;
/** For landing on a modifier you have already. */
export const PLAIN_MODIFIER_POINTS = board.plainModifierPoints;
/** The squares that can have a modifier on them. */
export const WHITE_SQUARES = SQUARES.flatMap((s, i) => (s.faces.some((f) => f.is === 'modifier') ? [i] : []));
// (The arrows are in the bottom right corner, so the square to their left is the next one round.)
export const LEFT_WAY = 1;
export const RIGHT_WAY = -1;
export const nextDoor = (square: number, way: -1 | 1) => (square + way + SQUARES.length) % SQUARES.length;

/**
 * 'intro': who starts. 'ready': whose turn it is.
 * 'run': the light's jumping about until they stop it; 'slow': it's stopping on `target`.
 * 'sides': they pick a side. 'show': what they got, and what next.
 * 'robot': the whole pile's gone. 'kept': it's in the bank, and any spins left go to someone.
 * 'result': the puzzle's over. 'gameEnd': everyone's points for the round.
 */
export type RobotsPhase = 'intro' | 'ready' | 'run' | 'slow' | 'sides' | 'show' | 'robot' | 'kept' | 'result' | 'gameEnd';

/** What was landed on. */
export type Landed =
  | { is: 'points'; points: number; spin: boolean; jackpot: boolean }
  | { is: 'double' }
  | { is: 'mystery'; points: number }
  | { is: 'modifier'; id: ModifierId }
  | { is: 'sides' }
  | { is: 'robot'; lost: number; lostModifiers: ModifierId[]; out: boolean };

export interface Kept {
  points: number;
  modifiers: ModifierId[];
  spins: number;
  /** Who gets the spins they had left (null: nobody, or there weren't any). */
  to: string | null;
}

export interface RobotsPlayer {
  id: string;
  name: string;
  color: string;
  connected: boolean;
  /** False for someone who joined part way through a puzzle (they're in the next one). */
  playing: boolean;
  bank: number;
  modifiers: ModifierId[];
  robots: number;
  out: boolean;
  /** They've had their turn. */
  played: boolean;
  /** Spins they'll have. */
  spins: number;
  /** Over the whole game. */
  gamePoints: number;
}

export interface RobotsHostView {
  phase: RobotsPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  /** Which face each square's showing. */
  faces: number[];
  /** The modifier that's up, if there is one. */
  white: { square: number; id: ModifierId } | null;
  /** Where the light's stopping, or has stopped. */
  target: number | null;
  /** Whose turn it is. */
  turn: string | null;
  pile: number;
  pileModifiers: ModifierId[];
  spins: number;
  /** How many of those were passed to them: they have to use these. */
  passed: number;
  /** What was landed on last. Goes up by one with each. */
  landed: Landed | null;
  landings: number;
  kept: Kept | null;
  canSpin: boolean;
  canKeep: boolean;
  /** Who'd get the spins they have left, if they keep it now. */
  heir: string | null;
  players: RobotsPlayer[];
  msLeft: number;
}
export interface RobotsPlayerView extends RobotsHostView {
  myId: string;
}

export type RobotsInput = { type: 'stop' } | { type: 'spin' } | { type: 'keep' } | { type: 'side'; way: -1 | 1 };

export const points = (n: number) => n.toLocaleString('en-US');
const and = (parts: string[]) => parts.join(' + ');
export const modifierNames = (ids: ModifierId[]) => and(ids.map((id) => MODIFIERS[id].name));
export const spinsOf = (n: number) => `${n} spin${n === 1 ? '' : 's'}`;

/** What's going on, in a big line and a small one. */
export function says(v: RobotsHostView): { say: string; under: string } {
  const name = (id: string | null) => v.players.find((p) => p.id === id)?.name ?? 'Someone';
  const who = name(v.turn);
  const l = v.landed;
  const next = !v.canSpin ? 'That was the last spin' : v.passed > 0 ? `${spinsOf(v.passed)} still to use` : v.canKeep ? 'Go again, or keep it?' : 'Go again?';
  switch (v.phase) {
    case 'intro':
      return { say: v.totalPuzzles > 1 ? `Round ${v.puzzleNumber} of ${v.totalPuzzles}` : 'Here we go', under: `${spinsOf(SPINS)} each. ${name(v.turn)} starts` };
    case 'ready':
      return { say: `${who}’s turn`, under: v.passed ? `${spinsOf(v.passed)} passed to them${v.pile ? ', with what they’d banked at stake' : ''}` : spinsOf(v.spins) };
    case 'run':
    case 'slow':
      return { say: `${who}’s pile`, under: v.pileModifiers.length ? `and ${modifierNames(v.pileModifiers)}` : v.phase === 'run' ? 'Tap Stop when you dare' : '' };
    case 'sides':
      return { say: 'Left or right?', under: 'Pick the square next door' };
    case 'show':
      if (!l) break;
      if (l.is === 'robot') return { say: `${who}’s pile`, under: next };
      if (l.is === 'points') return { say: l.jackpot ? 'JACKPOT!' : `+${points(l.points)}${l.spin ? ' and a spin' : ''}`, under: next };
      if (l.is === 'double') return { say: 'Doubled!', under: next };
      if (l.is === 'mystery') return { say: `Mystery: ${points(l.points)}`, under: next };
      if (l.is === 'modifier') return { say: `${MODIFIERS[l.id].name}!`, under: v.passed || !v.canSpin ? next : 'It’s in the pile. Keep it, or risk it?' };
      break;
    case 'robot':
      if (l?.is !== 'robot') break;
      if (l.out) return { say: 'ROBOT!', under: `Three robots. ${who} is out!` };
      return { say: 'ROBOT!', under: l.lost || l.lostModifiers.length ? `It took ${and([...(l.lost ? [points(l.lost)] : []), ...l.lostModifiers.map((id) => MODIFIERS[id].name)])}` : 'There was nothing to take' };
    case 'kept':
      if (!v.kept) break;
      return {
        say: v.kept.points || v.kept.modifiers.length ? `Kept ${v.kept.points || !v.kept.modifiers.length ? points(v.kept.points) : modifierNames(v.kept.modifiers)}` : 'Nothing to keep',
        under: v.kept.to ? `${name(v.kept.to)} gets ${spinsOf(v.kept.spins)}` : v.kept.points && v.kept.modifiers.length ? `and ${modifierNames(v.kept.modifiers)}` : '',
      };
    case 'result': {
      const most = Math.max(...v.players.map((p) => p.bank));
      const best = v.players.filter((p) => p.playing && p.bank === most).map((p) => p.name);
      return { say: most === 0 ? 'The robots win!' : best.length > 1 ? 'It’s a tie!' : `${best[0]} banked the most!`, under: most === 0 ? 'Nobody banked a thing' : `${best.join(' and ')} with ${points(most)}` };
    }
  }
  return { say: '', under: '' };
}
