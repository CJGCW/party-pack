import type { GameInfo } from '../protocol';

export const WOOCHAWARE: GameInfo = {
  id: 'woochaware',
  name: 'WoochaWare',
  description: 'Rapid-fire microgames where your phone is the controller. Hold it how the TV says, watch the TV, and do what it shouts. Four lives a stage!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Stages of ten microgames that keep speeding up.' }],
};

// ---- Poses -----------------------------------------------------------------------

/** A way to hold the phone. Everyone looks at the TV, so the phone can go anywhere. */
export interface Pose {
  name: string;
  /** Short, for the phone and for when it's come up before. */
  how: string;
  /** Read out, very seriously, the first time it comes up in a game. */
  lesson: string;
}

export const POSES = {
  remote: {
    name: 'The Remote',
    how: 'Flat, pointing at the TV',
    lesson: 'Hold the phone flat and point it at the television. You have trained for this your whole life.',
  },
  candle: {
    name: 'The Candle',
    how: 'Upright in one fist, screen facing you',
    lesson: 'Hold the phone upright in one fist, with the screen facing you. Do not blow on it.',
  },
  wheel: {
    name: 'The Wheel',
    how: 'Sideways, a hand on each end',
    lesson: 'Turn the phone on its side and take an end in each hand. Check your mirrors.',
  },
  tray: {
    name: 'The Tray',
    how: 'Flat on your open palm',
    lesson: 'Rest the phone flat on your open palm, pointing at the television. You are a waiter now. Stand up straight.',
  },
  hat: {
    name: 'The Hat',
    how: 'On top of your head, both hands on it',
    lesson: 'Place the phone on top of your head, and hold it there with both hands. Say nothing.',
  },
  trunk: {
    name: 'The Trunk',
    how: 'One end at your nose, the other at the TV',
    lesson: 'Touch one end of the phone to your nose, and point the other at the television. You are an elephant. This is fine.',
  },
  table: {
    name: 'The Table',
    how: 'Lying down, face up. Hands off!',
    lesson: 'Lay the phone down, face up, and take your hands away. Do not touch it. You will know when.',
  },
  holster: {
    name: 'The Holster',
    how: 'At your hip, pointing at the floor',
    lesson: 'Hold the phone at your hip, pointing at the floor. Put your other hand on your other hip. Narrow your eyes.',
  },
  sword: {
    name: 'The Sword',
    how: 'Both hands round one end, pointing up',
    lesson: 'Grip one end of the phone with both hands, and hold it up in front of you. Breathe. Do not let go.',
  },
} as const satisfies Record<string, Pose>;

export type PoseId = keyof typeof POSES;

/** Said with the first pose of every game. */
export const GRIP_WARNING = 'Keep a tight grip, and mind the person next to you. Small moves are plenty.';

/** One microgame: the server picks these, the phone plays them, and the TV shows them. */
export interface MicrogameInfo {
  id: string;
  /** Title, e.g. "Bug Off". */
  name: string;
  /** The one-word order shown as it starts, e.g. "SWAT!". */
  command: string;
  /** What to do, for the debug list. */
  hint: string;
  /** Play time at level 1; faster levels get less (see LEVEL_SPEED). */
  durationMs: number;
  /** How to hold the phone. The touch games have none: they're off for now, and kept for later. */
  pose?: PoseId;
}

export const MICROGAMES = [
  { id: 'swat', name: 'Bug Off', command: 'SWAT!', hint: 'Tap every fly.', durationMs: 5000 },
  { id: 'pump', name: 'Big Bang Balloon', command: 'PUMP!', hint: 'Tap fast until the balloon pops.', durationMs: 4500 },
  { id: 'pour', name: "Fill 'Er Up", command: 'POUR!', hint: 'It pours by itself. Tap to stop it between the lines.', durationMs: 5000 },
  { id: 'pull', name: 'Carrot Top', command: 'PULL!', hint: 'Grab each carrot and drag it up out of the ground.', durationMs: 6500 },
  { id: 'slice', name: 'Fruit Salad', command: 'SLICE!', hint: 'Swipe through every fruit, one slash per swipe.', durationMs: 5000 },
  { id: 'trace', name: 'Steady Hand', command: 'TRACE!', hint: 'Drag along the path without leaving it.', durationMs: 6000 },
  { id: 'answer', name: 'Hold the Line', command: 'ANSWER!', hint: 'Tap the phone that is ringing.', durationMs: 3500 },
  { id: 'sneak', name: 'Bone Thief', command: 'SNEAK!', hint: "Drag the bone away. Freeze when the dog looks!", durationMs: 6500 },
  { id: 'catch', name: 'Egg Drop', command: 'CATCH!', hint: 'Slide the basket under every egg.', durationMs: 5500 },
  { id: 'scrub', name: 'Dish Duty', command: 'SCRUB!', hint: 'Rub the plate clean.', durationMs: 5000 },
  { id: 'twirl', name: 'Pie in the Sky', command: 'TWIRL!', hint: 'Spin the pizza a quarter turn per press: grab, turn, let go, repeat.', durationMs: 6000 },
  { id: 'saw', name: 'Lumberjack', command: 'SAW!', hint: 'Drag back and forth to saw the log.', durationMs: 5000 },
  { id: 'jump', name: 'Rope Trick', command: 'JUMP!', hint: 'Tap to jump over the rope.', durationMs: 6000 },
  { id: 'bounce', name: 'Keepy Uppy', command: 'KEEP IT UP!', hint: "Tap the ball so it doesn't land.", durationMs: 5500 },
  { id: 'maze', name: 'Lost Marble', command: 'ESCAPE!', hint: 'Drag the marble out without touching walls.', durationMs: 7000 },
  { id: 'odd', name: 'Odd One Out', command: 'FIND IT!', hint: "Tap the one that's different.", durationMs: 4000 },
  { id: 'targets', name: 'Shooting Gallery', command: 'SHOOT!', hint: 'Tap every target.', durationMs: 5000 },
  { id: 'flip', name: 'Flapjack', command: 'FLIP!', hint: "Swipe up when it's golden. Not raw, not burnt!", durationMs: 5000 },
  { id: 'stack', name: 'Tower Time', command: 'STACK!', hint: 'Tap to drop each block on the tower.', durationMs: 7000 },
  { id: 'shade', name: 'Sun Screen', command: 'SHADE!', hint: 'Keep the umbrella over them.', durationMs: 5000 },
  { id: 'dodge', name: 'Rock Slide', command: 'DODGE!', hint: 'Drag to dodge the falling rocks.', durationMs: 5000 },
  { id: 'cannon', name: 'Cannon Ball', command: 'FIRE!', hint: "Tap when it's aimed at the target.", durationMs: 5000 },
  { id: 'scan', name: 'Self Checkout', command: 'SCAN!', hint: 'Drag the barcode over the red laser.', durationMs: 5000 },
  { id: 'pick', name: 'Nose Job', command: 'PICK!', hint: 'Get your finger in the nostril.', durationMs: 4500 },
  { id: 'zip', name: 'Zip It', command: 'ZIP!', hint: 'Drag the zipper all the way up.', durationMs: 4000 },
  // Pose games: the phone's the controller, and everyone watches the TV.
  { id: 'roll', name: 'Hole in One', command: 'ROLL!', hint: 'Tilt to roll the ball into the hole. Miss the traps!', durationMs: 6500, pose: 'tray' },
  { id: 'balance', name: 'Tray Trouble', command: 'BALANCE!', hint: "Tilt to keep the drink on the tray when the wind blows.", durationMs: 6000, pose: 'tray' },
  { id: 'level', name: 'Spirit Level', command: 'LEVEL IT!', hint: 'Tilt until the bubble sits in the ring, and hold it.', durationMs: 6000, pose: 'tray' },
  { id: 'search', name: 'Lights Out', command: 'SEARCH!', hint: 'Point the flashlight around and find the cat.', durationMs: 6000, pose: 'remote' },
  { id: 'ski', name: 'Slalom', command: 'SLALOM!', hint: 'Turn the wheel to ski through every gate.', durationMs: 6500, pose: 'wheel' },
  { id: 'drive', name: 'Road Trip', command: 'STEER!', hint: 'Turn the phone like a wheel to dodge the cones.', durationMs: 6000, pose: 'wheel' },
  { id: 'tea', name: 'Tea Time', command: 'POUR!', hint: 'Turn the phone clockwise to pour, back to stop at the line.', durationMs: 6500, pose: 'candle' },
  { id: 'dial', name: 'Combination', command: 'CRACK IT!', hint: 'Twist your wrist to dial in each number of the combination.', durationMs: 8000, pose: 'remote' },
  { id: 'ketchup', name: 'Ketchup', command: 'SHAKE!', hint: 'Shake gently to get the ketchup out.', durationMs: 5000, pose: 'candle' },
  { id: 'spoon', name: 'Egg and Spoon', command: 'STEADY!', hint: "Keep the egg on the spoon. Don't jiggle!", durationMs: 6000, pose: 'tray' },
  { id: 'pancake', name: 'Pancake Day', command: 'FLIP!', hint: "Flick up when it's golden. Not raw, not burnt!", durationMs: 5500, pose: 'remote' },
  { id: 'knees', name: 'Knees Bend', command: 'SQUAT!', hint: 'Bend your knees and stand back up, over and over.', durationMs: 6500, pose: 'hat' },
  { id: 'nod', name: 'Yes or No', command: 'NOD!', hint: 'Nod if the answer is yes. Keep still if it is no.', durationMs: 5000, pose: 'trunk' },
  { id: 'pickup', name: 'Pick Up!', command: 'ANSWER!', hint: 'Grab it and put it to your ear when it rings. Not before!', durationMs: 5500, pose: 'table' },
  { id: 'noon', name: 'High Noon', command: 'WAIT FOR IT…', hint: 'When it says DRAW, point the phone at the TV. Not before!', durationMs: 5500, pose: 'holster' },
  { id: 'cut', name: 'One Cut', command: 'CHOP!', hint: 'One short chop, as the fruit crosses the circle.', durationMs: 4500, pose: 'sword' },
] as const satisfies readonly MicrogameInfo[];

export type MicrogameId = (typeof MICROGAMES)[number]['id'];

/** The microgames in play: the ones with a pose. */
export const PLAYABLE: readonly MicrogameInfo[] = (MICROGAMES as readonly MicrogameInfo[]).filter((m) => m.pose);

export function findMicrogame(id: string): MicrogameInfo | undefined {
  return MICROGAMES.find((m) => m.id === id);
}

/** Levels 1-3: faster and harder. Play time is the microgame's durationMs times this. */
export const LEVEL_SPEED = [1, 0.85, 0.72] as const;
export const MAX_LEVEL = 3;
/** Microgames in a stage (a "puzzle" in the lobby), and the level of each: it speeds up twice. */
export const STAGE_LEVELS = [1, 1, 1, 1, 2, 2, 2, 3, 3, 3] as const;
/** Lives at the start of every stage. Lose them all and you're out until the next one. */
export const LIVES = 4;
/** Lasting the stage scores this. Going out scores less, by how far you got. */
export const STAGE_POINTS = 1_000;
export const pointsFor = (outAt: number | null) => (outAt === null ? STAGE_POINTS : Math.round((STAGE_POINTS * 0.9 * (outAt + 1)) / STAGE_LEVELS.length));

/** After a microgame's play time, how long the server waits for the phones' results. */
export const PLAY_GRACE_MS = 800;

export function playTime(info: MicrogameInfo, level: number): number {
  return Math.round(info.durationMs * LEVEL_SPEED[Math.min(MAX_LEVEL, Math.max(1, level)) - 1]);
}

/**
 * 'pose': how to hold the phone.
 * 'intro': the command, big, before the microgame starts.
 * 'play': everyone plays with their phone, watching the TV.
 * 'result': who made it.
 * 'stageEnd': after each stage, who lasted.
 * 'gameEnd': round scores.
 */
export type WoochaPhase = 'pose' | 'intro' | 'play' | 'result' | 'stageEnd' | 'gameEnd';

/** What the TV needs to draw a player's microgame: see Micro.state in client/play/woochaware/engine.ts. Numbers are smoothed, the rest snap. */
export type PicValue = number | string | boolean | null;
export interface Pic {
  /** Seconds since play began, on that phone. */
  t: number;
  /** Won or lost yet. */
  over: boolean | null;
  s: PicValue[];
}

interface WoochaViewBase {
  phase: WoochaPhase;
  /** Counts every microgame of the whole game, from 0. */
  round: number;
  /** Which microgame of the stage, from 0, and how many. */
  inStage: number;
  perStage: number;
  /** Stage (puzzle) number from 1, and how many. */
  stage: number;
  totalStages: number;
  microgameId: string;
  /** The pose hasn't come up yet this game: explain it properly. */
  poseNew: boolean;
  /** The very first pose of the game. */
  first: boolean;
  level: number;
  /** Same seed on every phone, so everyone gets the same layout. */
  seed: number;
  /** Play time for this microgame at this level. */
  durationMs: number;
  msLeft: number;
  /** Debug practice: one microgame at each level, no scoring screens. */
  practice: boolean;
  /** At 'intro': this microgame is faster than the last one, so announce it. */
  speedUp: boolean;
}

export interface WoochaHostPlayer {
  id: string;
  name: string;
  color: string;
  score: number;
  gamePoints: number;
  /** This microgame: true won, false failed, null still playing. */
  result: boolean | null;
  lives: number;
  /** Out of lives until the next stage. */
  out: boolean;
  /** This stage's points, at 'stageEnd'. */
  stagePoints: number;
  /** Their microgame as it looks right now. */
  pic: Pic | null;
}

export interface WoochaHostView extends WoochaViewBase {
  players: WoochaHostPlayer[];
}

export interface WoochaPlayerView extends WoochaViewBase {
  /** This microgame's result as the server has it (null until reported). */
  myResult: boolean | null;
  lives: number;
  out: boolean;
  stagePoints: number;
  gamePoints: number;
  score: number;
}

/** 'result' is sent once per microgame, when the phone wins or fails it; 'pic' many times a second, for the TV. */
export type WoochaInput = { type: 'result'; round: number; won: boolean } | ({ type: 'pic'; round: number } & Pic);
