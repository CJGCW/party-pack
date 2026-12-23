import { hiss, soundOut, tone } from './engine';

// The music: a small band playing tunes written by rule. A style says what kind of tune (its chords,
// drums and instruments); a game's name picks the key, the speed and the melody from it, so every
// game has a tune of its own and it's the same tune every time.

export type Style = 'bounce' | 'chase' | 'puzzle' | 'quiz' | 'arcade' | 'sport' | 'sneaky' | 'battle' | 'drift' | 'lobby' | 'dance';

interface Band {
  /** Evens the styles out (measured). */
  loud: number;
  bpm: number;
  minor: boolean;
  /** How late every other sixteenth is (0 straight, 0.33 a full shuffle). */
  swing: number;
  /** Four-bar chord runs, as steps of the scale (0 is home). The first is the verse, the second the middle bit. */
  chords: [number[], number[]];
  /** A bar in sixteenths: x plays, X plays louder. */
  kick: string;
  snare: string;
  hat: string;
  /** Which note of the chord on each sixteenth: 1 root, 5 fifth, 8 octave. */
  bass: string;
  bassSound: 'round' | 'buzz' | 'pluck';
  /** Where the chords go, and what plays them. */
  comp: string;
  compSound: 'stab' | 'pad' | 'mallet' | 'arp' | 'organ';
  lead: 'square' | 'mallet' | 'flute' | 'saw' | 'pluck';
  /** How many of a phrase's sixteenths have a tune note (about). */
  busy: number;
}

const BANDS: Record<Style, Band> = {
  bounce: { loud: 0.80, bpm: 132, minor: false, swing: 0.12, chords: [[0, 5, 3, 4], [3, 4, 2, 5]], kick: 'X.....x.X.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: '1...5...1...5.8.', bassSound: 'round', comp: '..x...x...x...x.', compSound: 'stab', lead: 'square', busy: 0.42 },
  chase: { loud: 0.84, bpm: 152, minor: true, swing: 0, chords: [[0, 0, 5, 6], [3, 3, 4, 4]], kick: 'X...x...X...x...', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx', bass: '1.1.1.8.1.1.5.8.', bassSound: 'buzz', comp: 'x..x..x.........', compSound: 'stab', lead: 'saw', busy: 0.4 },
  puzzle: { loud: 1.49, bpm: 98, minor: false, swing: 0.1, chords: [[0, 2, 3, 0], [5, 3, 1, 4]], kick: 'x.........x.....', snare: '........x.......', hat: '..x...x...x...x.', bass: '1.......5.......', bassSound: 'round', comp: 'x..x..x..x..x...', compSound: 'arp', lead: 'mallet', busy: 0.26 },
  quiz: { loud: 1.48, bpm: 114, minor: false, swing: 0.3, chords: [[0, 5, 1, 4], [3, 6, 2, 5]], kick: 'x.......x.......', snare: '....x.......x...', hat: 'x...x.x.x...x.x.', bass: '1...3...5...6...', bassSound: 'pluck', comp: '......x.......x.', compSound: 'organ', lead: 'pluck', busy: 0.24 },
  arcade: { loud: 0.98, bpm: 126, minor: true, swing: 0, chords: [[0, 5, 2, 6], [5, 6, 0, 0]], kick: 'X...X...X...X...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: '..1...1...1...8.', bassSound: 'buzz', comp: 'xxxxxxxxxxxxxxxx', compSound: 'arp', lead: 'saw', busy: 0.3 },
  sport: { loud: 1.18, bpm: 120, minor: false, swing: 0.16, chords: [[0, 0, 3, 4], [5, 3, 4, 4]], kick: 'X..x....X.x.....', snare: '....X..x....X...', hat: 'x.xxx.xxx.xxx.xx', bass: '1..1..8...1.5.8.', bassSound: 'pluck', comp: '...x..x....x..x.', compSound: 'stab', lead: 'square', busy: 0.34 },
  sneaky: { loud: 1.56, bpm: 104, minor: true, swing: 0.26, chords: [[0, 0, 4, 0], [3, 0, 4, 4]], kick: 'x.........x.....', snare: '............x...', hat: '....x.......x.x.', bass: '1...5...8...5.4.', bassSound: 'pluck', comp: '....x.......x...', compSound: 'mallet', lead: 'pluck', busy: 0.26 },
  battle: { loud: 0.77, bpm: 138, minor: true, swing: 0, chords: [[0, 6, 5, 4], [3, 6, 2, 4]], kick: 'X..x..X.X..x..X.', snare: '....X.......X.xx', hat: 'x.x.x.x.x.x.x.x.', bass: '1.11..1.1.11..5.', bassSound: 'buzz', comp: 'x...............', compSound: 'pad', lead: 'saw', busy: 0.32 },
  drift: { loud: 0.87, bpm: 88, minor: false, swing: 0, chords: [[0, 4, 5, 3], [1, 3, 0, 4]], kick: 'x.........x.....', snare: '........x.......', hat: '....x.......x...', bass: '1.......1...5...', bassSound: 'round', comp: 'x...............', compSound: 'pad', lead: 'flute', busy: 0.22 },
  lobby: { loud: 0.90, bpm: 108, minor: false, swing: 0.22, chords: [[0, 3, 1, 4], [5, 1, 3, 4]], kick: 'x......xx.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: '1.....5.8...5...', bassSound: 'round', comp: '..x...x...x..x..', compSound: 'organ', lead: 'mallet', busy: 0.28 },
  dance: { loud: 0.92, bpm: 120, minor: true, swing: 0, chords: [[0, 5, 2, 6], [3, 5, 6, 6]], kick: 'X...X...X...X...', snare: '....X.......X...', hat: '..X...X...X...X.', bass: '..1...1...1.8.1.', bassSound: 'buzz', comp: 'x..x..x...x..x..', compSound: 'stab', lead: 'square', busy: 0.36 },
};

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const STEPS = 16;
const PHRASE = 4;
/** The tune's shape: verse, verse, the middle bit, verse. */
const FORM = [0, 0, 1, 0];

function randomFrom(seed: string) {
  let s = 2166136261;
  for (const ch of seed) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A tune, ready to play a sixteenth at a time. */
export interface Tune {
  bpm: number;
  loud: number;
  /** Plays sixteenth `n` (from 0, round and round) at `at` on the audio clock. */
  step(a: BaseAudioContext, out: AudioNode, n: number, at: number, parts?: Parts): void;
}

/** Which of the band are playing (all of them, unless it says). */
export interface Parts {
  drums?: boolean;
  hats?: boolean;
  bass?: boolean;
  comp?: boolean;
  lead?: boolean;
}

/** `key` is semitones from A; the rest come from the style and the name unless they're given. */
export function tuneFor(name: string, style: Style, given: { bpm?: number; key?: number; minor?: boolean } = {}): Tune {
  const band = BANDS[style];
  const random = randomFrom(`${name}|${style}`);
  const bpm = given.bpm ?? Math.round(band.bpm * (0.95 + random() * 0.1));
  const key = given.key ?? Math.floor(random() * 10) - 5;
  const scale = (given.minor ?? band.minor) ? MINOR : MAJOR;
  const pitch = (degree: number, octave: number) => 220 * 2 ** ((key + scale[((degree % 7) + 7) % 7]) / 12 + Math.floor(degree / 7) + octave);
  // The tunes for the verse and the middle bit: two bars of an idea, then the same rhythm answering it.
  const melodies = [0, 1].map((part) => {
    const rhythm = Array.from({ length: STEPS * 2 }, (_, i) => {
      const strong = i % 4 === 0 ? 1.7 : i % 2 === 0 ? 1.15 : 0.3;
      return i < STEPS * 2 - 3 && random() < band.busy * strong;
    });
    rhythm[0] = part === 0 || random() < 0.5;
    const notes: (number | null)[] = [];
    let at = part ? 4 : 2;
    for (let i = 0; i < STEPS * PHRASE; i++) {
      if (!rhythm[i % (STEPS * 2)]) {
        notes.push(null);
        continue;
      }
      const root = band.chords[part][Math.floor(i / STEPS)];
      // Mostly to the note next door, landing on one of the chord's on the beat; kept within a singable range.
      const leap = random() < 0.2 ? 3 : 1;
      at += (random() < 0.5 + at * -0.06 + 0.12 ? 1 : -1) * leap;
      at = Math.max(-2, Math.min(8, at));
      if (i % 4 === 0) for (const by of [0, 1, -1, 2]) if ([0, 2, 4].includes((((at + by - root) % 7) + 7) % 7)) { at += by; break; }
      notes.push(at);
    }
    // It comes to rest at the end of the phrase.
    notes[STEPS * 3 + 8] = part ? 4 : 0;
    for (let i = STEPS * 3 + 9; i < STEPS * PHRASE; i++) notes[i] = null;
    return notes;
  });

  function step(a: BaseAudioContext, out: AudioNode, n: number, when: number, { drums = true, hats = true, bass = true, comp = true, lead = true }: Parts = {}) {
    const six = 15 / bpm;
    const at = when + (n % 2 ? band.swing * six : 0);
    const s = n % STEPS;
    const bar = Math.floor(n / STEPS) % (PHRASE * FORM.length);
    const part = FORM[Math.floor(bar / PHRASE)];
    const root = band.chords[part][bar % PHRASE];
    const last = bar % PHRASE === PHRASE - 1;
    if (drums) {
      if (band.kick[s] !== '.') tone(a, out, at, { f: 140, to: 42, ms: 190, v: band.kick[s] === 'X' ? 0.62 : 0.46, attack: 1 });
      // A little fill to end each phrase.
      const fill = last && s >= 12 && bar % 8 === 7;
      if (band.snare[s] !== '.' || fill) {
        const v = band.snare[s] === 'X' ? 0.3 : 0.22;
        hiss(a, out, at, { ms: 120, cut: 1900, v, q: 0.7 });
        tone(a, out, at, { f: 210, to: 150, ms: 70, type: 'triangle', v: v * 0.7 });
      }
    }
    if (hats && band.hat[s] !== '.') hiss(a, out, at, { ms: s % 4 === 2 ? 55 : 28, cut: 7500, kind: 'highpass', v: band.hat[s] === 'X' ? 0.13 : 0.075 });
    if (bass && band.bass[s] !== '.') {
      const f = pitch(root + Number(band.bass[s]) - 1, -2);
      const beat = six * 1000;
      if (band.bassSound === 'round') tone(a, out, at, { f, ms: beat * 3.4, type: 'triangle', v: 0.42, hold: beat });
      else if (band.bassSound === 'buzz') tone(a, out, at, { f, ms: beat * 1.9, type: 'sawtooth', v: 0.3, cut: 900, cutTo: 260, hold: beat * 0.6 });
      else tone(a, out, at, { f, ms: beat * 2.6, type: 'square', v: 0.24, cut: 1100, cutTo: 180 });
    }
    if (comp && band.comp[s] !== '.') {
      const chord = [0, 2, 4].map((d) => root + d);
      if (band.compSound === 'arp') {
        const f = pitch(chord[[0, 1, 2, 1][Math.floor(s / (band.busy < 0.28 ? 3 : 1)) % 4]], 0);
        tone(a, out, at, { f, ms: 150, type: 'triangle', v: 0.12 });
      } else {
        const how = { stab: { ms: 130, type: 'sawtooth', v: 0.05, cut: 2400 }, pad: { ms: six * 15500, type: 'sawtooth', v: 0.032, cut: 1100, attack: 160, hold: six * 9000 }, mallet: { ms: 260, type: 'sine', v: 0.1 }, organ: { ms: 170, type: 'square', v: 0.036, cut: 1500, hold: 90 } }[band.compSound] as { ms: number; type: OscillatorType; v: number };
        for (const d of chord) tone(a, out, at, { ...how, f: pitch(d, 0) });
      }
    }
    const note = melodies[part][(bar % PHRASE) * STEPS + s];
    if (lead && note !== null) {
      const f = pitch(note, 1);
      if (band.lead === 'square') tone(a, out, at, { f, ms: 210, type: 'square', v: 0.075, cut: 3200, hold: 60 });
      else if (band.lead === 'saw') [-6, 6].forEach((detune) => tone(a, out, at, { f, ms: 260, type: 'sawtooth', v: 0.05, cut: 2600, cutTo: 1200, hold: 90, detune }));
      else if (band.lead === 'pluck') tone(a, out, at, { f, ms: 240, type: 'triangle', v: 0.17 });
      else if (band.lead === 'flute') tone(a, out, at, { f, ms: 620, v: 0.13, attack: 40, hold: 260 });
      else {
        tone(a, out, at, { f, ms: 420, v: 0.16, attack: 2 });
        tone(a, out, at, { f: f * 4, ms: 90, v: 0.035, attack: 1 });
      }
    }
  }
  return { bpm, loud: band.loud, step };
}

// ---- Playing it on the TV ---------------------------------------------------------------------

/** Notes are handed to the audio clock this far ahead (a page in the background only wakes once a second). */
const AHEAD = 0.25;
const AHEAD_HIDDEN = 1.4;
const FADE = 0.5;

let playing: { key: string; stop: () => void; quiet: (on: boolean) => void } | null = null;
/** Set to true to push the tune along (the last seconds of a round). */
let hurry = false;

export const setHurry = (on: boolean) => (hurry = on);

/** Turns the music down under something else (results, a question being read), or back up. */
export const duckMusic = (on: boolean) => playing?.quiet(on);

export function stopMusic() {
  playing?.stop();
  playing = null;
}

/** Plays a game's tune from the top, unless it's the one already playing. */
export function playMusic(name: string, style: Style) {
  const key = `${name}|${style}`;
  if (playing?.key === key) return;
  stopMusic();
  hurry = false;
  const tune = tuneFor(name, style);
  let n = 0;
  let next = 0;
  playing = {
    key,
    ...keepPlaying(tune.loud, (a, out, until) => {
      if (next < a.currentTime) next = a.currentTime + 0.06;
      while (next < until) {
        tune.step(a, out, n++, next);
        next += 15 / (tune.bpm * (hurry ? 1.14 : 1));
      }
    }),
  };
}

/**
 * Plays a tune locked to a clock the phones share, for the music games: beat 0 is when `beatsIn()`
 * passes 0. `partsAt` says who's playing at each beat (null for nobody).
 */
export function playToClock(tune: Tune, beatsIn: () => number, partsAt: (beat: number) => Parts | null) {
  let n: number | null = null;
  return keepPlaying(tune.loud, (a, out, until) => {
    const six = 15 / tune.bpm;
    const now = beatsIn() * 4;
    // Where each sixteenth falls on the audio clock, worked out afresh each time so the two can't drift apart.
    const at = (step: number) => a.currentTime + (step - now) * six;
    if (n === null || at(n) < a.currentTime - 0.2) n = Math.max(0, Math.ceil(now));
    for (; at(n) < until; n++) {
      const parts = partsAt(n / 4);
      if (parts) tune.step(a, out, n, Math.max(a.currentTime, at(n)), parts);
    }
  });
}

/** Calls `write` over and over to write the music up to a little way ahead, into its own volume that fades out when it's stopped. */
function keepPlaying(loud: number, write: (a: AudioContext, out: AudioNode, until: number) => void) {
  let own: { a: AudioContext; gain: GainNode } | null = null;
  let quiet = false;
  const volume = () => loud * (quiet ? 0.35 : 1);
  const tick = () => {
    const to = soundOut('music');
    if (!to) {
      // Switched off part way through: what's already written goes too.
      own?.gain.disconnect();
      own = null;
      return;
    }
    if (!own) {
      own = { a: to.ctx, gain: to.ctx.createGain() };
      own.gain.gain.value = volume();
      own.gain.connect(to.out);
    }
    write(to.ctx, own.gain, to.ctx.currentTime + (document.hidden ? AHEAD_HIDDEN : AHEAD));
  };
  const timer = setInterval(tick, 60);
  tick();
  return {
    stop() {
      clearInterval(timer);
      if (!own) return;
      const { a, gain } = own;
      gain.gain.setTargetAtTime(0, a.currentTime, FADE / 4);
      setTimeout(() => gain.disconnect(), FADE * 1000 + 200);
    },
    quiet(on: boolean) {
      quiet = on;
      own?.gain.gain.setTargetAtTime(volume(), own.a.currentTime, 0.15);
    },
  };
}
