import { hiss, soundOut, tone, type Hiss, type Tone } from './engine';

/** What an effect's drawn with: notes and noise from now, tuned `k` times as high. */
interface Pen {
  tone(t: Tone): void;
  hiss(h: Hiss): void;
}

/** A run of notes, `gap` ms apart. */
const run = (p: Pen, notes: number[], gap: number, t: Omit<Tone, 'f'>) => notes.forEach((f, i) => p.tone({ ...t, f, after: (t.after ?? 0) + i * gap }));

const EFFECTS = {
  // Points, picks and answers
  point: (p: Pen) => run(p, [880, 1319], 55, { ms: 130, type: 'triangle', v: 0.22 }),
  coin: (p: Pen) => run(p, [988, 1319], 70, { ms: 220, type: 'square', v: 0.09, cut: 5000 }),
  ding: (p: Pen) => {
    p.tone({ f: 1047, ms: 500, v: 0.2 });
    p.tone({ f: 2094, ms: 260, v: 0.08 });
    p.tone({ f: 1568, ms: 420, v: 0.12, after: 60 });
  },
  tick: (p: Pen) => p.tone({ f: 1500, to: 900, ms: 30, type: 'square', v: 0.07 }),
  lock: (p: Pen) => {
    p.tone({ f: 420, to: 620, ms: 70, type: 'triangle', v: 0.22 });
    p.hiss({ ms: 25, cut: 3000, v: 0.12, after: 45 });
  },
  dud: (p: Pen) => p.tone({ f: 190, to: 140, ms: 140, type: 'square', v: 0.11, cut: 900 }),
  right: (p: Pen) => run(p, [659, 784, 1047], 75, { ms: 260, type: 'triangle', v: 0.24 }),
  wrong: (p: Pen) => {
    p.tone({ f: 233, to: 220, ms: 170, type: 'sawtooth', v: 0.14, cut: 1200, hold: 90 });
    p.tone({ f: 175, to: 160, ms: 330, type: 'sawtooth', v: 0.16, cut: 1000, after: 170, hold: 160 });
  },
  buzzer: (p: Pen) => {
    p.tone({ f: 330, ms: 260, type: 'square', v: 0.13, cut: 2200, hold: 200 });
    p.tone({ f: 415, ms: 260, type: 'square', v: 0.1, cut: 2200, hold: 200 });
  },
  sparkle: (p: Pen) => run(p, [1319, 1568, 2093, 2637], 45, { ms: 200, v: 0.11 }),
  powerup: (p: Pen) => run(p, [392, 523, 659, 784, 1047], 50, { ms: 140, type: 'square', v: 0.1, cut: 3500 }),
  gem: (p: Pen) => {
    p.tone({ f: 1175, to: 1568, ms: 180, type: 'triangle', v: 0.2 });
    p.tone({ f: 2349, ms: 120, v: 0.07, after: 40 });
  },

  // Rounds
  beep: (p: Pen) => p.tone({ f: 587, ms: 170, type: 'triangle', v: 0.3, hold: 80 }),
  go: (p: Pen) => {
    for (const f of [587, 880, 1175]) p.tone({ f, ms: 550, type: 'triangle', v: 0.17, hold: 160 });
  },
  hurry: (p: Pen) => p.tone({ f: 1245, ms: 70, type: 'square', v: 0.08, cut: 4000 }),
  out: (p: Pen) => {
    p.tone({ f: 440, to: 110, ms: 480, type: 'sawtooth', v: 0.17, cut: 1800, cutTo: 300 });
    p.hiss({ ms: 160, cut: 700, v: 0.18 });
  },
  fanfare: (p: Pen) => {
    run(p, [523, 523, 659, 784], 95, { ms: 160, type: 'sawtooth', v: 0.1, cut: 3200, hold: 60 });
    for (const f of [523, 659, 784, 1047]) p.tone({ f, ms: 900, type: 'sawtooth', v: 0.075, cut: 3600, cutTo: 900, after: 400, hold: 300, attack: 15 });
    p.hiss({ ms: 700, cut: 7000, kind: 'highpass', v: 0.05, after: 400 });
  },
  tally: (p: Pen) => run(p, Array.from({ length: 14 }, (_, i) => 440 * 2 ** (i / 12)), 65, { ms: 50, type: 'square', v: 0.05, cut: 3500 }),
  whoosh: (p: Pen) => p.hiss({ ms: 320, cut: 400, cutTo: 3200, attack: 120, v: 0.22, q: 1.4 }),

  // Moving about
  hop: (p: Pen) => p.tone({ f: 300, to: 640, ms: 100, type: 'square', v: 0.09, cut: 2500 }),
  boing: (p: Pen) => {
    p.tone({ f: 180, to: 760, ms: 260, type: 'triangle', v: 0.3 });
    p.tone({ f: 200, to: 520, ms: 160, type: 'square', v: 0.05, after: 60 });
  },
  flap: (p: Pen) => {
    p.hiss({ ms: 90, cut: 900, cutTo: 350, v: 0.26 });
    p.tone({ f: 230, to: 340, ms: 80, type: 'triangle', v: 0.12 });
  },
  whistle: (p: Pen) => p.tone({ f: 1500, to: 260, ms: 620, v: 0.16 }),
  slide: (p: Pen) => p.hiss({ ms: 220, cut: 1500, cutTo: 700, attack: 30, v: 0.14, q: 2 }),
  puff: (p: Pen) => p.hiss({ ms: 110, cut: 500, v: 0.16 }),
  boost: (p: Pen) => {
    p.hiss({ ms: 700, cut: 500, cutTo: 4500, attack: 60, v: 0.26 });
    p.tone({ f: 110, to: 660, ms: 600, type: 'sawtooth', v: 0.13, cut: 1400 });
  },
  crank: (p: Pen) => {
    p.hiss({ ms: 22, cut: 2600, v: 0.2, q: 3 });
    p.hiss({ ms: 22, cut: 1900, v: 0.16, q: 3, after: 45 });
  },

  // Hits
  thud: (p: Pen) => p.tone({ f: 150, to: 55, ms: 160, v: 0.5 }),
  thunk: (p: Pen) => {
    p.tone({ f: 260, to: 120, ms: 90, type: 'triangle', v: 0.35 });
    p.hiss({ ms: 40, cut: 1200, v: 0.16 });
  },
  clack: (p: Pen) => {
    p.tone({ f: 1250, to: 1000, ms: 55, type: 'triangle', v: 0.26 });
    p.hiss({ ms: 18, cut: 4200, v: 0.2 });
  },
  clang: (p: Pen) => {
    for (const [f, v] of [[620, 0.1], [933, 0.08], [1467, 0.06]]) p.tone({ f, ms: 340, type: 'square', v, cut: 5000 });
  },
  bonk: (p: Pen) => p.tone({ f: 520, to: 210, ms: 130, type: 'triangle', v: 0.38 }),
  splat: (p: Pen) => {
    p.hiss({ ms: 190, cut: 1400, cutTo: 280, v: 0.34 });
    p.tone({ f: 190, to: 70, ms: 150, v: 0.32 });
  },
  brick: (p: Pen) => {
    p.hiss({ ms: 120, cut: 1900, cutTo: 700, v: 0.3, q: 1.6 });
    p.tone({ f: 210, to: 110, ms: 90, type: 'square', v: 0.09, cut: 900 });
  },
  crunch: (p: Pen) => [0, 45, 95].forEach((after, i) => p.hiss({ ms: 60, cut: 1700 - i * 400, v: 0.26, after })),
  glass: (p: Pen) => {
    p.hiss({ ms: 240, cut: 5200, kind: 'highpass', v: 0.17 });
    run(p, [2637, 3520, 2960], 30, { ms: 150, v: 0.08 });
  },
  crash: (p: Pen) => {
    p.hiss({ ms: 650, cut: 1500, cutTo: 200, v: 0.42, q: 0.6 });
    p.tone({ f: 110, to: 38, ms: 420, v: 0.45 });
  },
  boom: (p: Pen) => {
    p.hiss({ ms: 750, cut: 900, cutTo: 90, kind: 'lowpass', v: 0.65 });
    p.tone({ f: 120, to: 32, ms: 600, v: 0.6 });
  },
  pins: (p: Pen) => [0, 40, 70, 130, 175, 260].forEach((after, i) => {
    p.tone({ f: [900, 740, 1020, 680, 860, 780][i], ms: 70, type: 'triangle', v: 0.24 - i * 0.025, after });
    p.hiss({ ms: 30, cut: 2600, v: 0.2 - i * 0.02, after });
  }),

  // Things
  pop: (p: Pen) => p.tone({ f: 420, to: 1150, ms: 60, v: 0.3 }),
  shot: (p: Pen) => {
    p.hiss({ ms: 200, cut: 2400, cutTo: 250, v: 0.34 });
    p.tone({ f: 320, to: 70, ms: 180, type: 'square', v: 0.16, cut: 1300 });
  },
  launch: (p: Pen) => {
    p.tone({ f: 220, to: 720, ms: 170, type: 'triangle', v: 0.26 });
    p.hiss({ ms: 160, cut: 700, cutTo: 2400, v: 0.13 });
  },
  splash: (p: Pen) => {
    p.hiss({ ms: 420, cut: 2600, cutTo: 500, attack: 8, v: 0.28, q: 0.7 });
    run(p, [520, 760, 640], 70, { ms: 70, v: 0.09, after: 60 });
  },
  drip: (p: Pen) => p.tone({ f: 700, to: 1500, ms: 70, v: 0.16 }),
  chomp: (p: Pen) => p.tone({ f: 300, to: 520, ms: 55, type: 'square', v: 0.055, cut: 1800 }),
  gobble: (p: Pen) => run(p, [330, 440, 587, 784], 45, { ms: 70, type: 'square', v: 0.11, cut: 3000 }),
  card: (p: Pen) => p.hiss({ ms: 85, cut: 3300, cutTo: 1700, attack: 12, v: 0.18, q: 1.8 }),
  stone: (p: Pen) => {
    p.tone({ f: 170, to: 120, ms: 170, type: 'square', v: 0.13, cut: 600 });
    p.hiss({ ms: 130, cut: 600, v: 0.2 });
  },
  roar: (p: Pen) => {
    p.tone({ f: 95, to: 60, ms: 1100, type: 'sawtooth', v: 0.3, cut: 700, cutTo: 260, attack: 90, hold: 500 });
    p.tone({ f: 101, to: 57, ms: 1100, type: 'sawtooth', v: 0.24, cut: 900, cutTo: 260, attack: 90, hold: 500 });
    p.hiss({ ms: 1000, cut: 420, v: 0.24, attack: 120, hold: 400 });
  },
  zap: (p: Pen) => p.tone({ f: 1900, to: 140, ms: 260, type: 'sawtooth', v: 0.13, cut: 4500 }),
  clap: (p: Pen) => [0, 11, 24].forEach((after) => p.hiss({ ms: after === 24 ? 130 : 18, cut: 1500, v: 0.25, after, q: 0.9 })),

  // Between games: a shop's bell, its till, something arriving, a deflection, a stamp.
  shopBell: (p: Pen) => {
    p.tone({ f: 1760, ms: 700, v: 0.16 });
    p.tone({ f: 2637, ms: 380, v: 0.07 });
    p.tone({ f: 1397, ms: 900, v: 0.16, after: 170 });
    p.tone({ f: 2093, ms: 420, v: 0.06, after: 170 });
  },
  till: (p: Pen) => {
    p.hiss({ ms: 50, cut: 1500, v: 0.22, q: 1.6 });
    p.hiss({ ms: 110, cut: 900, cutTo: 2200, v: 0.16, after: 60 });
    run(p, [2093, 2637], 60, { ms: 420, type: 'triangle', v: 0.17, after: 150 });
  },
  arrive: (p: Pen) => {
    p.tone({ f: 98, to: 92, ms: 700, type: 'sawtooth', v: 0.2, cut: 900, cutTo: 250, hold: 250 });
    run(p, [294, 277, 208], 150, { ms: 260, type: 'triangle', v: 0.24 });
    p.tone({ f: 104, to: 48, ms: 420, v: 0.4, after: 450 });
  },
  deflect: (p: Pen) => {
    p.hiss({ ms: 60, cut: 2800, v: 0.3, q: 1.2 });
    for (const f of [523, 787, 1244]) p.tone({ f, to: f * 0.99, ms: 620, type: 'triangle', v: 0.13 });
    p.tone({ f: 1568, to: 3136, ms: 260, v: 0.06, after: 80 });
  },
  stamp: (p: Pen) => {
    p.hiss({ ms: 70, cut: 700, kind: 'lowpass', v: 0.5 });
    p.tone({ f: 160, to: 80, ms: 130, v: 0.45 });
    run(p, [784, 988, 1319], 70, { ms: 240, type: 'triangle', v: 0.17, after: 170 });
  },

  // Gold Rush: coins and a pickaxe.
  goldPick: (p: Pen) => {
    p.hiss({ ms: 40, cut: 2600, v: 0.2 });
    p.tone({ f: 1480, to: 1400, ms: 90, type: 'triangle', v: 0.2 });
  },
  goldRight: (p: Pen) => run(p, [1175, 1568, 1976], 45, { ms: 320, type: 'triangle', v: 0.18 }),
  goldWrong: (p: Pen) => {
    p.hiss({ ms: 260, cut: 700, cutTo: 180, v: 0.35 });
    p.tone({ f: 130, to: 62, ms: 260, v: 0.4 });
  },
  goldTick: (p: Pen) => run(p, [988, 1319], 90, { ms: 45, type: 'square', v: 0.07, cut: 3500 }),
  goldWin: (p: Pen) => {
    run(p, [523, 659, 784, 1047, 1319, 1568], 80, { ms: 420, type: 'triangle', v: 0.2 });
    run(p, [2093, 2637, 3136, 2637, 3136], 70, { ms: 160, v: 0.08, after: 480 });
  },
  goldLose: (p: Pen) => {
    run(p, [392, 370, 349, 262], 190, { ms: 300, type: 'triangle', v: 0.24 });
    p.hiss({ ms: 600, cut: 500, cutTo: 120, v: 0.25, after: 570 });
  },
  /** A robot, pleased with itself: ha, ha, ha, ha, haa. */
  robotLaugh: (p: Pen) => {
    [0, 170, 340, 510, 680].forEach((after, i) => {
      const f = 250 - i * 22;
      const ms = i === 4 ? 420 : 110;
      p.tone({ f: f * 1.25, to: f * 0.8, ms, type: 'square', v: 0.12, cut: 1300, after });
      p.tone({ f: f * 2.5, to: f * 1.6, ms, type: 'sawtooth', v: 0.05, cut: 2200, after });
    });
  },
};

export type Effect = keyof typeof EFFECTS;
/** How much to turn each up by, measured so they come out as loud as each other: small ones at about half that, big ones at nearly twice. */
const LOUD: Record<Effect, number> = {
  point: 2.6, coin: 3.8, ding: 1.6, tick: 7, lock: 1.8, dud: 2.3, right: 1.8, wrong: 1.8, buzzer: 0.71, sparkle: 3.3, powerup: 3, gem: 3.2, beep: 0.8,
  go: 1.3, hurry: 3.9, out: 2.5, fanfare: 2.9, tally: 4.3, whoosh: 4.4, hop: 2.2, boing: 1.9, flap: 2.6, whistle: 2, slide: 9.5, puff: 15, boost: 3.9,
  crank: 16, thud: 3.1, thunk: 2.2, clack: 4.7, clang: 2.2, bonk: 1.8, splat: 2.6, brick: 6, crunch: 11, glass: 2.9, crash: 4.3, boom: 3.7, pins: 2.9,
  pop: 2.7, shot: 1.9, launch: 2, splash: 3.6, drip: 2.3, chomp: 4.6, gobble: 3.6, card: 9.1, stone: 4.9, roar: 1.7, zap: 5.1, clap: 4.2,
  goldPick: 3, goldRight: 2.4, goldWrong: 2.4, goldTick: 4.5, goldWin: 2, goldLose: 2.2,
  shopBell: 2.4, till: 3, arrive: 1.8, deflect: 2.4, stamp: 2.2, robotLaugh: 1.8,
};
export const EFFECT_NAMES = Object.keys(EFFECTS) as Effect[];

/** The same effect can't start again within this long, so eight boards at once don't make a roar of it. */
const GAP_MS = 55;
const last = new Map<Effect, number>();

export interface Play {
  /** Louder or quieter, and higher or lower, than usual (1). */
  v?: number;
  k?: number;
  /** -1 left to 1 right. */
  pan?: number;
  /** ms from now. */
  after?: number;
}

/** Plays an effect on any audio clock (the TV's, or one being recorded). */
export function playOn(a: BaseAudioContext, out: AudioNode, name: Effect, at: number, { v = 1, k = 1, pan = 0 }: Play = {}) {
  const gain = a.createGain();
  gain.gain.value = v * LOUD[name];
  const place = a.createStereoPanner();
  place.pan.value = Math.max(-1, Math.min(1, pan));
  gain.connect(place).connect(out);
  EFFECTS[name]({
    tone: (t) => tone(a, gain, at, { ...t, f: t.f * k, to: (t.to ?? t.f) * k }),
    hiss: (h) => hiss(a, gain, at, { ...h, cut: h.cut * Math.sqrt(k), cutTo: (h.cutTo ?? h.cut) * Math.sqrt(k) }),
  });
}

/** Plays an effect on the TV (nothing, if there's no sound). */
export function sound(name: Effect, play: Play = {}) {
  const to = soundOut('effects');
  if (!to) return;
  const now = performance.now() + (play.after ?? 0);
  if (Math.abs(now - (last.get(name) ?? -1e9)) < GAP_MS) return;
  last.set(name, now);
  playOn(to.ctx, to.out, name, to.ctx.currentTime + 0.005 + (play.after ?? 0) / 1000, play);
}
