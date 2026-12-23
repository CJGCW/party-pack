// The TV's sound: one audio clock for everything, with a volume each for music and effects. It's all
// made on the spot from oscillators and noise, so there are no sound files to load.
//
// A browser won't make a sound until someone's touched the page, so until then a note in the corner
// says so. M on the TV's keyboard goes round: everything, effects only, silent.

export type Level = 'all' | 'effects' | 'off';
const LEVELS: Level[] = ['all', 'effects', 'off'];
const WORDS: Record<Level, string> = { all: '🔊 Music and effects', effects: '🔉 Effects only', off: '🔇 Sound off' };
const KEY = 'party-pack-sound';
const MUSIC_VOLUME = 0.7;
const EFFECTS_VOLUME = 1.2;

let ctx: AudioContext | null = null;
let music: GainNode | null = null;
let effects: GainNode | null = null;
let level: Level = 'all';
let note: HTMLElement | null = null;
let noteTimer = 0;

try {
  const saved = localStorage.getItem(KEY) as Level | null;
  if (saved && LEVELS.includes(saved)) level = saved;
} catch {
  // Storage can be off; it starts at everything.
}

/** The clock and where to play into, or null while there's no sound (not allowed yet, or switched off). */
export function soundOut(kind: 'music' | 'effects') {
  if (!ctx || ctx.state !== 'running' || level === 'off' || (kind === 'music' && level !== 'all')) return null;
  return { ctx, out: kind === 'music' ? music! : effects! };
}

/** How far behind the audio clock the speakers are (seconds), as far as the computer knows. */
export const lag = () => (ctx ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0);

/** Music and effects through one limiter, so a busy moment gets no louder than a TV should. */
export function mixer(a: BaseAudioContext) {
  const squash = a.createDynamicsCompressor();
  squash.threshold.value = -14;
  squash.ratio.value = 8;
  squash.attack.value = 0.004;
  squash.release.value = 0.18;
  // (And a little off the top, as a limiter lets the very start of a bang through.)
  const top = a.createGain();
  top.gain.value = 0.85;
  squash.connect(top).connect(a.destination);
  const bus = (volume: number) => {
    const g = a.createGain();
    g.gain.value = volume;
    g.connect(squash);
    return g;
  };
  return { music: bus(MUSIC_VOLUME), effects: bus(EFFECTS_VOLUME) };
}

/** Sets up the sound: call once, as the TV page starts. */
export function startSound() {
  const wake = () => {
    if (!ctx) {
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      ({ music, effects } = mixer(ctx));
      ctx.addEventListener('statechange', showNote);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    showNote();
  };
  // It may be allowed straight away (some TV setups allow it); if not, the first touch or key does it.
  wake();
  for (const event of ['pointerdown', 'keydown'] as const) window.addEventListener(event, wake);
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'm' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    level = LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length];
    try {
      localStorage.setItem(KEY, level);
    } catch {
      // It just won't be remembered.
    }
    say(`${WORDS[level]} (M to change)`, 2_500);
  });
}

function showNote() {
  if (ctx?.state === 'running') say('', 0);
  else if (level !== 'off') say('🔇 Click here or press any key for sound', 0);
}

/** A small note in the corner of the TV, over the game. */
function say(words: string, ms: number) {
  if (!note) {
    note = document.createElement('div');
    note.style.cssText =
      'position:fixed;right:18px;bottom:14px;z-index:10;padding:8px 16px;border-radius:999px;background:rgba(10,7,32,.85);color:#fff;font:600 18px Fredoka,sans-serif;pointer-events:none;transition:opacity .3s';
    document.body.append(note);
  }
  clearTimeout(noteTimer);
  if (words) note.textContent = words;
  note.style.opacity = words ? '1' : '0';
  if (words && ms) noteTimer = window.setTimeout(() => (note!.style.opacity = '0'), ms);
}

// ---- What sounds are made of ------------------------------------------------------------------

export interface Tone {
  /** Hertz, and what it slides to by the end (the same, unless it says). */
  f: number;
  to?: number;
  /** Seconds. */
  ms: number;
  type?: OscillatorType;
  v?: number;
  /** ms from now, ms to full volume, and ms it holds there before dying away. */
  after?: number;
  attack?: number;
  hold?: number;
  /** A low-pass filter at this many hertz, sliding to `cutTo`. */
  cut?: number;
  cutTo?: number;
  /** Out of tune by this many cents. */
  detune?: number;
}

const SILENT = 0.0001;

/** One note. */
export function tone(a: BaseAudioContext, out: AudioNode, at: number, { f, to = f, ms, type = 'sine', v = 0.3, after = 0, attack = 4, hold = 0, cut, cutTo = cut, detune = 0 }: Tone) {
  const t = at + after / 1000;
  const end = t + ms / 1000;
  const osc = a.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(Math.max(1, f), t);
  if (to !== f) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), end);
  shape(a, osc, out, t, end, v, attack, hold, cut, cutTo, 'lowpass');
  osc.start(t);
  osc.stop(end + 0.02);
}

export interface Hiss {
  ms: number;
  v?: number;
  after?: number;
  attack?: number;
  hold?: number;
  /** The band it's in (hertz), sliding to `cutTo`, and how it's filtered. */
  cut: number;
  cutTo?: number;
  kind?: BiquadFilterType;
  q?: number;
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

/** A burst of noise: splashes, crashes, drums. */
export function hiss(a: BaseAudioContext, out: AudioNode, at: number, { ms, v = 0.3, after = 0, attack = 2, hold = 0, cut, cutTo = cut, kind = 'bandpass', q = 1 }: Hiss) {
  let buffer = noises.get(a);
  if (!buffer) {
    buffer = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(a, buffer);
  }
  const t = at + after / 1000;
  const end = t + ms / 1000;
  const src = a.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  shape(a, src, out, t, end, v, attack, hold, cut, cutTo, kind, q);
  src.start(t, Math.random() * 1.5);
  src.stop(end + 0.02);
}

/** Runs a source through its filter and its volume: up, held, and away to nothing. */
function shape(a: BaseAudioContext, src: AudioNode, out: AudioNode, t: number, end: number, v: number, attack: number, hold: number, cut: number | undefined, cutTo: number | undefined, kind: BiquadFilterType, q = 0.8) {
  const gain = a.createGain();
  const up = Math.min(t + attack / 1000, end - 0.002);
  gain.gain.setValueAtTime(SILENT, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(SILENT * 2, v), up);
  if (hold) gain.gain.setValueAtTime(Math.max(SILENT * 2, v), Math.min(end - 0.001, up + hold / 1000));
  gain.gain.exponentialRampToValueAtTime(SILENT, end);
  if (cut) {
    const filter = a.createBiquadFilter();
    filter.type = kind;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(cut, t);
    if (cutTo && cutTo !== cut) filter.frequency.exponentialRampToValueAtTime(cutTo, end);
    src.connect(filter).connect(gain);
  } else src.connect(gain);
  gain.connect(out);
}
