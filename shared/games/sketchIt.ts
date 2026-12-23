import type { GameInfo } from '../protocol';

export const SKETCH_IT: GameInfo = {
  id: 'sketch-it',
  name: 'Sketch It',
  description: 'Take turns drawing something tricky on your phone (a saying, a scene, someone up to something) while everyone else watches it appear on the TV and types guesses. The quicker you guess, the more you score; the artist scores for everyone who gets it.',
  minPlayers: 2,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Everyone draws once a round (twice with two players).' }],
};

// Turns go round: the artist draws on their phone, the strokes go to the server and on to the TV,
// and everyone else guesses on theirs (matched forgivingly, as Pick 'Em's typed answers are).
// Drawings are in canvas units: CANVAS_W × CANVAS_H.

export const DRAW_MS = 75_000;
export const REVEAL_MS = 4_500;
export const CANVAS_W = 1000;
export const CANVAS_H = 700;
/** Halfway through, the first letter of each word is shown as a hint. */
export const HINT_AT = 0.5;
export const INK_COLORS = ['#140f2e', '#ff5d73', '#4cd37a', '#5ec8f2', '#ffd166', '#ffffff'];
export const INK_WIDTHS = [6, 14, 30];

/**
 * What to draw (all family friendly): things that take some working out, both to draw and to guess, not
 * ones you'd know from the first line. Anything after a slash is another way to say it that counts too.
 */
export const SKETCH_WORDS = [
  // Doing things
  'walking the dog', 'flying a kite', 'brushing your teeth', 'taking a selfie', 'riding a roller coaster', 'bungee jumping', 'walking a tightrope', 'blowing out candles',
  'building a sandcastle', 'milking a cow', 'arm wrestling', 'roasting marshmallows/toasting marshmallows', 'changing a light bulb', 'popping a balloon', 'snoring', 'sneezing',
  'sleepwalking', 'juggling', 'hitchhiking', 'limbo/limbo dancing', 'leapfrog', 'tug of war', 'hide and seek', 'pillow fight', 'food fight', 'snowball fight', 'thumb war', 'egg and spoon race',
  'pie in the face/pie to the face', 'cannonball/dive bomb', 'belly flop', 'karaoke', 'crowd surfing', 'air guitar', 'moonwalk/moonwalking', 'conga line', 'musical chairs', 'piggyback/piggyback ride',
  // Places and situations
  'traffic jam', 'stage fright', 'bad hair day', 'flat tire/flat tyre', 'waiting in line/queue', 'lost luggage', 'surprise party', 'haunted house', 'desert island', 'treasure island',
  'lemonade stand', 'bouncy castle/bounce house', 'car wash', 'drive through/drive thru', 'escape room', 'petting zoo', 'black hole', 'quicksand', 'avalanche', 'power cut/power outage/blackout',
  'rush hour', 'jet lag', 'brain freeze', 'full moon', 'wishing well', 'crime scene', 'lost and found', 'garage sale/yard sale', 'movie theater/cinema', 'water slide',
  'tree house', 'ski lift', 'laundry day', 'bedtime story', 'birthday wish', 'first day of school', 'family photo/family portrait', 'shooting star', 'sunburn', 'hiccups',
  // Characters
  'tooth fairy', 'abominable snowman/yeti', 'headless horseman', 'snake charmer', 'knight in shining armor/knight in shining armour', 'mad scientist', 'ventriloquist', 'mime/mime artist', 'couch potato', 'bookworm',
  'night owl', 'party animal', "teacher's pet", 'secret agent/spy', 'lifeguard', 'beekeeper', 'firefighter/fireman', 'tour guide', 'human cannonball', 'loch ness monster',
  'bigfoot/sasquatch', 'cyclops', 'three blind mice', 'humpty dumpty', 'sleeping beauty', 'robin hood', 'sherlock holmes', 'frankenstein/frankensteins monster', 'invisible man', 'medusa',
  // Things that take some working out
  'message in a bottle', 'jack in the box', 'house of cards', 'whoopee cushion', 'rubber duck', 'disco ball', 'lava lamp', 'alarm clock', 'swiss army knife', 'magic carpet/flying carpet',
  'crystal ball', 'time machine', 'fortune cookie', 'wedding cake', 'banana split', 'spaghetti and meatballs', 'fish and chips', 'hot dog stand', 'chocolate fountain', 'gingerbread house',
  'jigsaw puzzle', 'rocking horse', 'trojan horse', 'totem pole', 'cuckoo clock', 'grandfather clock', 'vending machine', 'shopping cart/shopping trolley', 'bunk bed/bunk beds', 'bubble wrap',
  'parachute', 'boomerang', 'stilts', 'trampoline', 'pogo stick', 'hula hoop', 'yo yo', 'slingshot', 'scarecrow', 'weather vane',
  'periscope', 'catapult', 'drawbridge', 'chandelier', 'hourglass', 'compass', 'toothpaste', 'earwax', 'shadow puppet', 'snow globe',
  // Sayings
  'walking the plank', 'raining cats and dogs', 'cat got your tongue', 'elephant in the room', 'piece of cake', 'when pigs fly/pigs might fly', 'spill the beans', 'cold feet', 'butterflies in my stomach/butterflies in your stomach', 'cold shoulder',
  'two left feet', 'green thumb/green fingers', 'heart of gold', 'broken heart', 'head in the clouds', 'big cheese', 'top dog', 'eager beaver', 'bull in a china shop', 'needle in a haystack',
  'hold your horses', 'break the ice', 'hit the hay', 'under the weather', 'kick the bucket', 'fish out of water', 'ants in your pants', "wolf in sheep's clothing", 'monkey business', 'wild goose chase',
];

/** Every word once in an order of its own for each `seed`: a game deals from the top, so none comes up twice. */
export function wordDeck(seed: number) {
  let s = seed >>> 0 || 1;
  const random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const deck = [...SKETCH_WORDS];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** A word's forms: the one shown first, then the others that count. */
export const wordForms = (word: string) => word.split('/');

/** Whether a wrong guess has one of the word's own words in it (not "the", "in"…), so it's nearly there. */
export function isClose(guess: string, word: string) {
  const parts = (t: string) => t.toLowerCase().replace(/['’]/g, '').split(/[^a-z]+/).filter((w) => w.length > 3 && !['your', 'with', 'when', 'under'].includes(w));
  const mine = parts(guess);
  return wordForms(word).some((form) => parts(form).some((w) => mine.includes(w)));
}

/** Where the hint's letters are: the first of each word. */
export const hintLetters = (word: string) => [...word].flatMap((_, i) => (i === 0 || word[i - 1] === ' ' ? [i] : []));

/** The word as blanks (letters shown where `shown`), spaces and apostrophes kept. */
export const blanks = (word: string, shown: number[] = []) => [...word].map((ch, i) => (ch === ' ' ? '  ' : /[^a-z]/i.test(ch) || shown.includes(i) ? ch.toUpperCase() : '_')).join(' ');

export interface Stroke {
  id: number;
  color: number;
  width: number;
  /** x, y pairs in canvas units. */
  points: number[];
}

export type SketchPhase = 'draw' | 'reveal' | 'result' | 'gameEnd';

export interface SketchPlayer {
  id: string;
  name: string;
  color: string;
  /** Guessed this turn, and how quickly (ms). */
  gotIt: number | null;
  turnPoints: number;
  roundPoints: number;
  points: number;
  gamePoints: number;
}

export interface SketchView {
  phase: SketchPhase;
  puzzleNumber: number;
  totalPuzzles: number;
  turn: number;
  turns: number;
  artist: string;
  /** The word as blanks (with any hint letters), or in full at the reveal (and on the artist's phone). */
  word: string;
  strokes: Stroke[];
  players: SketchPlayer[];
  msLeft: number;
  /** On a phone: whose phone it is, and their wrong guesses this turn. */
  you?: string;
  misses?: { text: string; close: boolean }[];
}

export type SketchInput =
  /** Adds points to a stroke (starting it if it's new). */
  | { type: 'ink'; id: number; color: number; width: number; points: number[] }
  | { type: 'clear' }
  | { type: 'guess'; text: string };
