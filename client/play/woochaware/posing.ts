// Microgames built round a pose (see POSES): the phone's on your head, at your nose, at your hip.
// Nobody can see its screen there, so everything's big enough to follow on the TV. Each has a look
// of its own. They work by dragging too, for phones without sensors (see MotionInput).

import { H, W, byLevel, circle, clamp, emoji, label, pick, rand, randInt, roundRect, type MicrogameImpl } from './engine';

type G = CanvasRenderingContext2D;

function poly(g: G, color: string, ...points: [number, number][]) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function line(g: G, color: string, width: number, ...points: [number, number][]) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.stroke();
}

function ellipse(g: G, x: number, y: number, rx: number, ry: number, color: string, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
}

/** Mixes two '#rrggbb' colours. */
function mix(a: string, b: string, k: number) {
  const at = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * clamp(k, 0, 1))).join()})`;
}

// ---- Pancake Day: a pink and mint diner ------------------------------------------

/** Flick up when it's golden. */
export const pancake: MicrogameImpl = {
  create(ctx) {
    const window = byLevel(ctx, [1.0, 0.8, 0.62]);
    const golden = rand(ctx.rng, 1.3, ctx.durationMs / 1000 - 0.8 - window);
    const burnt = golden + window;
    let cook = 0;
    let flicks = 0;
    /** Seconds since it was flipped, or caught fire. */
    let after = 0;
    let verdict: 'raw' | 'golden' | 'burnt' | null = null;
    return {
      update(dt, t) {
        if (verdict) {
          after += dt;
          return;
        }
        // By the clock, not frame by frame, so it cooks the same on a slow phone.
        cook = t;
        if (ctx.input.flicks() > flicks) {
          flicks = ctx.input.flicks();
          verdict = cook < golden ? 'raw' : 'golden';
        } else if (cook > burnt) verdict = 'burnt';
        if (verdict === 'golden') ctx.win();
        else if (verdict) ctx.lose();
      },
      state: () => [cook, after, verdict],
      show(s) {
        [cook, after, verdict] = s as [number, number, typeof verdict];
      },
      draw(g, t) {
        for (let y = 0; y < 14; y++) for (let x = 0; x < 9; x++) {
          g.fillStyle = (x + y) % 2 ? '#ffd9e4' : '#fff6f0';
          g.fillRect(x * 40, y * 40, 40, 40);
        }
        roundRect(g, 0, 440, W, 120, 0, '#7fd8be');
        roundRect(g, 0, 440, W, 12, 0, '#4fae94');
        for (let i = 0; i < 5; i++) ellipse(g, 120 + i * 30, 436 - Math.abs(Math.sin(t * 9 + i * 2)) * 6, 9, 16, i % 2 ? '#ff8a3d' : '#ffd166');
        const ready = clamp((cook - golden + 0.5) / 0.5, 0, 1);
        const gone = clamp((cook - burnt + 0.35) / 0.35, 0, 1);
        const color = gone > 0 ? mix('#d98a2b', '#2b1a12', gone) : mix('#fff1c9', '#e9a13b', ready * 0.9 + clamp(cook / golden, 0, 1) * 0.1);
        // Up, over and back down, if it was flipped.
        const up = verdict === 'golden' || verdict === 'raw' ? clamp(after / 0.75, 0, 1) : 0;
        const hop = Math.sin(up * Math.PI) * 250;
        const spin = up * Math.PI * 2;
        const flat = Math.abs(Math.cos(spin));
        line(g, '#2a2f3d', 26, [262, 402], [352, 372]);
        ellipse(g, 170, 404, 118, 34, '#2a2f3d');
        ellipse(g, 170, 396, 104, 25, '#454c5f');
        const [px, py] = [170, 386 - hop];
        if (!(verdict === 'raw' && up >= 1)) {
          ellipse(g, px, py + 9, 88, 20 + 40 * (1 - flat), mix('#000000', '#a8641f', 0.8));
          ellipse(g, px, py, 88, 20 + 40 * (1 - flat), color);
          // Its face: bored, then thrilled, then alarmed.
          if (hop < 20) {
            const wide = verdict === 'burnt' || gone > 0.3 ? 9 : ready > 0.9 ? 7 : 4;
            for (const side of [-1, 1]) {
              circle(g, px + side * 28, py - 4, wide, '#3b1d0c');
              if (wide > 5) circle(g, px + side * 28 + 2, py - 7, wide * 0.35, '#ffffff');
            }
            if (ready > 0.9 && gone === 0) ellipse(g, px, py + 7, 13, 6, '#8c2f2f');
            else line(g, '#3b1d0c', 4, [px - 9, py + 7], [px + 9, py + (gone ? 4 : 7)]);
          }
        } else {
          // Raw all over the counter.
          ellipse(g, 180, 480, 130, 30, '#fff1c9');
          ellipse(g, 90, 505, 34, 12, '#fff1c9');
        }
        const smoke = gone > 0 ? 5 : ready > 0.9 && !verdict ? 3 : 0;
        for (let i = 0; i < smoke; i++) {
          const k = (t * 0.7 + i / smoke) % 1;
          g.globalAlpha = 0.5 * (1 - k);
          circle(g, 120 + i * 26 + Math.sin(t * 3 + i) * 8, 350 - k * 170, 12 + k * 16, gone ? '#3b3b44' : '#ffffff');
          g.globalAlpha = 1;
        }
        if (verdict === 'golden') label(g, 'PERFECT!', 180, 90, 58, '#ffd166');
        else if (verdict === 'raw') label(g, 'STILL RAW!', 180, 90, 50, '#ff5d73');
        else if (verdict === 'burnt') label(g, 'BURNT!', 180, 90, 58, '#ff5d73');
        else label(g, ready > 0.9 ? 'NOW!' : 'Not yet…', 180, 90, ready > 0.9 ? 72 : 34, ready > 0.9 ? '#ffd166' : '#ffffff');
      },
    };
  },
};

// ---- Knees Bend: a very eighties workout tape -------------------------------------

/** Squat down and up, over and over. */
export const knees: MicrogameImpl = {
  create(ctx) {
    const need = byLevel(ctx, [3, 4, 4]);
    let down = 0;
    let done = 0;
    let held = 0;
    return {
      update(dt) {
        held = ctx.input.dipping() ? 0.3 : Math.max(0, held - dt);
        const target = !ctx.over && held > 0 ? 1 : 0;
        down += (target - down) * Math.min(1, dt * 12);
        if (ctx.over) return;
        done = Math.max(done, ctx.input.dips());
        if (done >= need) ctx.win();
      },
      state: () => [down, `${done}`],
      show(s) {
        down = s[0] as number;
        done = Number(s[1]);
      },
      draw(g, t) {
        const sky = ['#2b1055', '#5b2a86', '#b2458f', '#ff6f91', '#ff9671', '#ffc75f'];
        sky.forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect(0, i * 70, W, 71);
        });
        circle(g, 180, 330, 130, '#fff07c');
        for (let i = 0; i < 6; i++) {
          g.fillStyle = sky[Math.min(5, 2 + Math.floor(i / 2))];
          g.fillRect(40, 300 + i * 26, 280, 3 + i * 2);
        }
        g.fillStyle = '#1a0b3b';
        g.fillRect(0, 420, W, 140);
        for (let i = -6; i <= 6; i++) line(g, '#ff4fd8', 2, [180 + i * 22, 420], [180 + i * 90, H]);
        for (const y of [430, 446, 470, 506]) line(g, '#ff4fd8', 2, [0, y], [W, y]);

        // The instructor. His knees go out and everything above comes down.
        const won = ctx.over && done >= need;
        const bob = won ? Math.abs(Math.sin(t * 10)) * 18 : 0;
        const hip = 392 + down * 62 - bob;
        const knee = 28 + down * 44;
        for (const side of [-1, 1]) {
          const x = 180 + side * 24;
          line(g, '#f0b58a', 24, [x, hip], [180 + side * (knee + 12), (hip + 508) / 2 - down * 4]);
          line(g, '#26e0c8', 22, [180 + side * (knee + 12), (hip + 508) / 2 - down * 4], [180 + side * 40, 500]);
          roundRect(g, 180 + side * 44 - 24, 496, 48, 18, 9, '#ffffff');
        }
        roundRect(g, 138, hip - 118, 84, 128, 30, '#ff3d9a');
        poly(g, '#ffe14d', [140, hip - 58], [220, hip - 84], [220, hip - 64], [140, hip - 38]);
        // Both hands holding the phone on his head.
        const head = hip - 158;
        for (const side of [-1, 1]) {
          line(g, '#f0b58a', 18, [180 + side * 40, hip - 100], [180 + side * 78, head - 6]);
          line(g, '#f0b58a', 16, [180 + side * 78, head - 6], [180 + side * 34, head - 56]);
        }
        ellipse(g, 180, head, 38, 44, '#f0b58a');
        ellipse(g, 180, head - 30, 44, 26, '#6b3a1e');
        roundRect(g, 140, head - 26, 80, 14, 7, '#26e0c8');
        roundRect(g, 146, head - 68, 68, 12, 5, '#14101f');
        roundRect(g, 152, head - 70, 56, 5, 2, '#7ee8ff');
        for (const side of [-1, 1]) circle(g, 180 + side * 14, head - 2, 4.5, '#2a1408');
        ellipse(g, 180, head + 14, 22, 7, '#6b3a1e');
        if (down > 0.5 || won) ellipse(g, 180, head + 26, 8, 6, '#8c2f2f');
        if (down > 0.4) for (const side of [-1, 1]) emoji(g, '💦', 180 + side * 74, head - 40, 26, { flip: side < 0 });

        for (let i = 0; i < need; i++) {
          const x = 180 + (i - (need - 1) / 2) * 66;
          circle(g, x, 50, 26, '#1a0b3b');
          circle(g, x, 50, 20, i < done ? '#26e0c8' : '#4a2a7a');
          if (i < done) label(g, '✓', x, 52, 26, '#ffffff');
        }
        if (won) label(g, 'FEEL THE BURN!', 180, 130, 40, '#fff07c');
        else if (!ctx.over) label(g, down > 0.5 ? 'AND UP!' : 'AND DOWN!', 180, 130, 40, '#ffffff');
        else label(g, 'PUNY!', 180, 130, 52, '#ff5d73');
      },
    };
  },
};

// ---- Yes or No: a cardboard quiz show with an elephant in charge -------------------

interface Quiz {
  q: string;
  /** A picture to go with it. */
  e: string;
  yes: boolean;
}
const THINGS: [string, string][] = [['a banana', '🍌'], ['a duck', '🦆'], ['a shoe', '👟'], ['a cake', '🎂'], ['a bus', '🚌'], ['a cactus', '🌵'], ['a snail', '🐌'], ['a hat', '🎩'], ['a carrot', '🥕'], ['a tooth', '🦷']];
const FACTS: Quiz[] = [
  { q: 'Do spiders have eight legs?', e: '🕷️', yes: true },
  { q: 'Is ice hotter than soup?', e: '🍜', yes: false },
  { q: 'Do penguins live in the desert?', e: '🐧', yes: false },
  { q: 'Is a tomato a fruit?', e: '🍅', yes: true },
  { q: 'Do bees make honey?', e: '🐝', yes: true },
  { q: 'Is the Moon made of cheese?', e: '🌕', yes: false },
  { q: 'Can snakes ride bicycles?', e: '🐍', yes: false },
  { q: 'Do cows lay eggs?', e: '🐮', yes: false },
  { q: 'Does a week have seven days?', e: '📅', yes: true },
  { q: 'Do octopuses have eight arms?', e: '🐙', yes: true },
  { q: 'Is a whale a fish?', e: '🐋', yes: false },
  { q: 'Do frogs start out as tadpoles?', e: '🐸', yes: true },
];

/** Nod for yes; keep still for no. */
export const nod: MicrogameImpl = {
  create(ctx) {
    const quiz = ((): Quiz => {
      if (ctx.level === 1) {
        const [name] = pick(ctx.rng, THINGS);
        const yes = ctx.rng() < 0.5;
        const e = pick(ctx.rng, THINGS.filter(([n]) => (n === name) === yes))[1];
        return { q: `Is this ${name}?`, e, yes };
      }
      if (ctx.level === 2 || ctx.rng() < 0.5) return pick(ctx.rng, FACTS);
      const [a, b] = [randInt(ctx.rng, 3, 9), randInt(ctx.rng, 3, 9)];
      const yes = ctx.rng() < 0.5;
      return { q: `Is ${a} + ${b} = ${a + b + (yes ? 0 : pick(ctx.rng, [-2, -1, 1, 2]))}?`, e: '🧮', yes };
    })();
    /** A nod's this far down (radians) and a good bit back up. */
    const DOWN = 0.19;
    let angle = 0;
    let top = 0;
    let low = 0;
    let nodded = false;
    let right: boolean | null = null;
    const settle = (won: boolean) => {
      right = won;
      if (won) ctx.win();
      else ctx.lose();
    };
    return {
      update(dt, t) {
        const now = ctx.input.pitch();
        angle += (now - angle) * Math.min(1, dt * 20);
        if (ctx.over) return;
        top = Math.max(top - dt * 0.15, now);
        low = now > top - DOWN * 0.5 ? now : Math.min(low, now);
        if (top - low > DOWN && now - low > DOWN * 0.45) {
          nodded = true;
          settle(quiz.yes);
        } else if (t > ctx.durationMs / 1000 - 0.15) settle(!quiz.yes);
      },
      state: () => [angle, nodded, right],
      show(s) {
        [angle, nodded, right] = s as [number, boolean, boolean | null];
      },
      draw(g, t) {
        for (let i = 0; i < 12; i++) poly(g, i % 2 ? '#1f6f8b' : '#2a8fb0', [180, 470], [180 + Math.cos((i / 12) * Math.PI * 2 + t * 0.15) * 700, 470 + Math.sin((i / 12) * Math.PI * 2 + t * 0.15) * 700], [180 + Math.cos(((i + 1) / 12) * Math.PI * 2 + t * 0.15) * 700, 470 + Math.sin(((i + 1) / 12) * Math.PI * 2 + t * 0.15) * 700]);
        // The question on its board, with bulbs round it.
        roundRect(g, 14, 16, 332, 236, 18, '#7a3b12');
        roundRect(g, 28, 30, 304, 208, 10, '#fff3d6');
        for (let i = 0; i < 12; i++) circle(g, 34 + i * 26.5, 23, 5, (i + Math.floor(t * 6)) % 2 ? '#ffe14d' : '#c26a2a');
        g.fillStyle = '#3b1d0c';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '700 30px Fredoka, system-ui, sans-serif';
        const words = quiz.q.split(' ');
        const lines = [''];
        for (const w of words) {
          const next = `${lines[lines.length - 1]} ${w}`.trim();
          if (g.measureText(next).width > 280) lines.push(w);
          else lines[lines.length - 1] = next;
        }
        lines.forEach((l, i) => g.fillText(l, 180, 66 + i * 34));
        emoji(g, quiz.e, 180, 160 + lines.length * 10, 86);
        // The host. You're the elephant: it nods when you do.
        const y = 420 - clamp(angle, -0.5, 0.4) * 70;
        roundRect(g, 60, 480, 240, 90, 16, '#c0392b');
        roundRect(g, 60, 480, 240, 12, 6, '#e8604c');
        poly(g, '#8a94a6', [120, 500], [240, 500], [226, y + 30], [134, y + 30]);
        for (const side of [-1, 1]) {
          ellipse(g, 180 + side * 76, y - 4, 46, 58, '#7b8597', side * 0.2);
          ellipse(g, 180 + side * 78, y - 2, 31, 42, '#e7a6b5', side * 0.2);
        }
        ellipse(g, 180, y, 62, 66, '#9aa5b8');
        for (const side of [-1, 1]) {
          circle(g, 180 + side * 24, y - 14, 10, '#ffffff');
          circle(g, 180 + side * 24, y - 12 - clamp(angle, -0.3, 0.3) * 14, 5, '#1c1c28');
        }
        line(g, '#9aa5b8', 32, [180, y + 14], [180 + Math.sin(t * 2) * 4, y + 56 - angle * 46], [204, y + 82 - angle * 60]);
        line(g, '#7b8597', 3, [166, y + 34], [194, y + 34]);
        poly(g, '#ffe14d', [164, 496], [180, 506], [196, 496], [196, 518], [180, 508], [164, 518]);
        if (right !== null) label(g, right ? (nodded ? 'YES!' : 'CORRECT!') : nodded ? 'IT’S A NO!' : 'IT WAS YES!', 180, 304, right ? 56 : 46, right ? '#ffe14d' : '#ff5d73');
        else label(g, 'Nod for yes. Still for no.', 180, 290, 24, '#ffffff');
      },
    };
  },
};

// ---- Pick Up!: black and white, and up to no good ----------------------------------

const CALLERS = ['It’s your mum.', 'Wrong number.', 'It’s for the duck.', 'They hung up.', 'It’s coming from inside the house.', 'It’s about your car.'];

/** Leave it alone until it rings, then get it to your ear. */
export const pickup: MicrogameImpl = {
  create(ctx) {
    const rings = rand(ctx.rng, 1.3, ctx.durationMs / 1000 - byLevel(ctx, [2.4, 2.1, 1.8]));
    /** From level 2, a duck goes off first. */
    const quack = ctx.level > 1 ? rand(ctx.rng, 0.5, rings - 0.5) : -1;
    const caller = pick(ctx.rng, CALLERS);
    let lift = 0;
    let bumped = 0;
    let verdict: 'early' | 'answered' | null = null;
    let buzzed = false;
    return {
      update(dt, t) {
        const turned = ctx.input.turned();
        lift += (clamp(turned / 1.1, 0, 1) - lift) * Math.min(1, dt * 14);
        if (ctx.over) return;
        if (t < rings) {
          bumped = ctx.input.jitter() > 2.2 ? bumped + dt : 0;
          if (turned > 0.28 || bumped > 0.08) {
            verdict = 'early';
            ctx.lose();
          }
          return;
        }
        if (!buzzed) {
          buzzed = true;
          navigator.vibrate?.([260, 120, 260, 120, 260]);
        }
        if (turned > 0.85) {
          verdict = 'answered';
          navigator.vibrate?.(0);
          ctx.win();
        }
      },
      state: () => [lift, verdict],
      show(s) {
        [lift, verdict] = s as [number, typeof verdict];
      },
      draw(g, t) {
        const ringing = t >= rings && !ctx.over;
        g.fillStyle = '#17171b';
        g.fillRect(0, 0, W, H);
        // Blinds, and a lamp.
        for (let i = 0; i < 9; i++) poly(g, '#26262d', [0, 40 + i * 34], [150, 20 + i * 34], [150, 34 + i * 34], [0, 54 + i * 34]);
        poly(g, 'rgba(255,255,245,0.16)', [200, 120], [20, 430], [350, 430], [240, 120]);
        line(g, '#3c3c46', 6, [220, 0], [220, 92]);
        poly(g, '#5a5a66', [190, 124], [250, 124], [236, 88], [204, 88]);
        g.fillStyle = '#4a4a55';
        g.fillRect(0, 430, W, 14);
        g.fillStyle = '#2f2f37';
        g.fillRect(0, 444, W, 116);
        // The duck. It knows something.
        const quacking = quack >= 0 && t > quack && t < quack + 0.55 && t < rings;
        ellipse(g, 312, 412, 30, 18, '#c9c9d2');
        circle(g, 294, 384 - (quacking ? 4 : 0), 17, '#c9c9d2');
        poly(g, '#8d8d99', [282, 380], [262, quacking ? 374 : 384], [282, 390]);
        if (quacking) poly(g, '#8d8d99', [282, 390], [264, 398], [282, 396]);
        circle(g, 290, 380, 2.5, '#17171b');
        if (quacking) label(g, 'QUACK!', 262, 336, 34, '#ffffff');
        // The phone: the receiver jumps as it rings, and goes up with yours.
        const shake = ringing ? Math.sin(t * 70) * 5 : 0;
        poly(g, '#0a0a0d', [62, 430], [218, 430], [190, 352], [90, 352]);
        poly(g, '#34343e', [90, 352], [190, 352], [184, 344], [96, 344]);
        circle(g, 140, 392, 27, '#d9d9e2');
        for (let i = 0; i < 9; i++) circle(g, 140 + Math.cos(i * 0.66 + 0.6) * 18, 392 + Math.sin(i * 0.66 + 0.6) * 18, 3.6, '#17171b');
        g.save();
        g.translate(140 + shake, 336 - lift * 150 - (ringing ? Math.abs(Math.sin(t * 35)) * 9 : 0));
        g.rotate(-lift * 1.1);
        roundRect(g, -76, -12, 152, 20, 10, '#0a0a0d');
        roundRect(g, -84, -14, 40, 36, 14, '#0a0a0d');
        roundRect(g, 44, -14, 40, 36, 14, '#0a0a0d');
        roundRect(g, -64, -9, 128, 5, 2, '#4a4a55');
        g.restore();
        if (ringing) {
          label(g, 'RING!', 100 + Math.sin(t * 40) * 6, 200, 66, '#ffffff');
          label(g, 'RING!', 246, 262 + Math.cos(t * 40) * 6, 44, '#ff5d73');
        } else if (verdict === 'answered') {
          label(g, '“Hello?”', 180, 70, 46, '#ffffff');
          label(g, caller, 180, 496, 24, '#ffffff');
        } else if (verdict === 'early') {
          label(g, 'NOBODY RANG.', 180, 70, 42, '#ff5d73');
          label(g, 'The duck saw everything.', 180, 496, 24, '#ffffff');
        } else if (ctx.over) label(g, 'They gave up.', 180, 70, 40, '#ff5d73');
        else label(g, 'Hands off…', 180, 70, 34, '#c9c9d2');
      },
    };
  },
};

// ---- High Noon: orange woodcut western, with fruit ---------------------------------

const ALMOST = ['DRAWER', 'DRAGON', 'DRAIN', 'DRAMA', 'DRAUGHT', 'DROP'];

/** Wait for DRAW, then point at the TV before the cactus does. */
export const noon: MicrogameImpl = {
  create(ctx) {
    const draws = rand(ctx.rng, 1.8, ctx.durationMs / 1000 - 1.5);
    const quick = byLevel(ctx, [1.15, 0.95, 0.8]);
    /** Words that are nearly it. */
    const feints: { word: string; at: number }[] = [];
    for (let i = 0; i < byLevel(ctx, [0, 1, 2]); i++) {
      const at = 0.6 + ((draws - 0.7) / 2) * i;
      if (at + 0.5 < draws) feints.push({ word: pick(ctx.rng, ALMOST), at });
    }
    let lift = 0;
    let after = 0;
    let verdict: 'early' | 'slow' | 'won' | null = null;
    return {
      update(dt, t) {
        const raised = ctx.input.pitch();
        lift += (clamp(raised / 1.0, 0, 1) - lift) * Math.min(1, dt * 18);
        if (verdict) {
          after += dt;
          return;
        }
        if (t < draws ? raised > 0.35 : raised > 0.6) verdict = t < draws ? 'early' : 'won';
        else if (t > draws + quick) verdict = 'slow';
        if (verdict === 'won') ctx.win();
        else if (verdict) ctx.lose();
      },
      state: () => [lift, after, verdict],
      show(s) {
        [lift, after, verdict] = s as [number, number, typeof verdict];
      },
      draw(g, t) {
        ['#ffb347', '#ff9a3c', '#ff7f32', '#f0642b'].forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect(0, i * 90, W, 91);
        });
        circle(g, 180, 250, 84, '#ffe08a');
        for (let i = 0; i < 16; i++) line(g, '#ffe08a', 4, [180 + Math.cos(i * 0.3927) * 98, 250 + Math.sin(i * 0.3927) * 98], [180 + Math.cos(i * 0.3927) * (118 + (i % 2) * 14), 250 + Math.sin(i * 0.3927) * (118 + (i % 2) * 14)]);
        poly(g, '#8a2f16', [0, 330], [50, 250], [110, 250], [130, 330]);
        poly(g, '#8a2f16', [236, 330], [262, 220], [330, 220], [360, 330]);
        g.fillStyle = '#5a1c0e';
        g.fillRect(0, 330, W, 230);
        for (let i = 0; i < 9; i++) line(g, '#7a2a14', 3, [(i * 53) % 360, 352 + ((i * 37) % 190)], [((i * 53) % 360) + 34, 352 + ((i * 37) % 190)]);

        // The cactus, in its hat.
        const hit = verdict === 'won' ? clamp((after - 0.12) / 0.5, 0, 1) : 0;
        const fires = verdict === 'slow' || verdict === 'early';
        g.save();
        g.translate(256, 420);
        g.rotate(hit * 1.35);
        roundRect(g, -24, -150, 48, 152, 24, '#173a24');
        for (const side of [-1, 1]) line(g, '#173a24', 22, [side * 20, -62], [side * 50, -66], [side * 50, side < 0 && fires ? -84 : -100]);
        for (const side of [-1, 1]) line(g, '#ffe08a', 4, [side * 14 - 5, -122 + side * 3], [side * 14 + 5, -122 - side * 3]);
        for (const side of [-1, 1]) circle(g, side * 11, -112, 3.5, '#ffe08a');
        line(g, '#ffe08a', 3, [-7, -95], [7, hit ? -90 : -95]);
        if (fires) emoji(g, '🍌', -70, -88, 40, { rot: -0.4 });
        g.restore();
        g.save();
        g.translate(256 + hit * 60, 268 - Math.sin(hit * Math.PI) * 110);
        g.rotate(hit * 5);
        ellipse(g, 0, 6, 50, 9, '#2b0d06');
        roundRect(g, -25, -30, 50, 36, 12, '#2b0d06');
        g.restore();

        // Your arm, coming up out of the holster with a banana.
        const a = 1.25 - lift * 1.6;
        g.save();
        g.translate(18, 500);
        g.rotate(a);
        roundRect(g, -40, -28, 150, 56, 20, '#2b0d06');
        roundRect(g, 92, -24, 40, 48, 16, '#d99a6c');
        emoji(g, '🍌', 146, -8, 66, { rot: 2.4 });
        g.restore();
        if (verdict === 'won' && after < 0.35) for (let i = 0; i < 6; i++) circle(g, 130 + after * 340 + i * 5, 380 - after * 60 + Math.sin(i * 3) * 14, 7, '#ffe14d');
        if (fires && after > 0.1) {
          circle(g, 180, 300, clamp((after - 0.1) * 900, 0, 150), '#fff3d0');
          if (after > 0.25) label(g, 'SPLAT!', 180, 300, 66, '#ff5d73');
        }

        const feint = feints.find((f) => t >= f.at && t < f.at + 0.5);
        if (verdict === 'won') label(g, 'YOU WIN, PARTNER', 180, 70, 34, '#ffe08a');
        else if (verdict) label(g, verdict === 'early' ? 'TOO SOON!' : 'TOO SLOW!', 180, 70, 50, '#ffffff');
        else if (t >= draws) label(g, 'DRAW!', 180, 74, 96, '#ffffff');
        else if (feint) label(g, feint.word, 180, 74, 62, '#ffffff');
        else label(g, 'Steady…', 180, 74, 36, '#ffe08a');
      },
    };
  },
};

// ---- One Cut: ink on paper ---------------------------------------------------------

const FRUIT = ['🍉', '🍍', '🥥', '🍈', '🥬', '🧀'];

/** One chop, just as it crosses the circle. */
export const cut: MicrogameImpl = {
  create(ctx) {
    const slack = byLevel(ctx, [0.24, 0.19, 0.15]);
    const crosses = rand(ctx.rng, 1.6, ctx.durationMs / 1000 - 0.75);
    const food = pick(ctx.rng, FRUIT);
    /** At level 3 it hangs in the air on the way, for nerves. */
    const hangs = ctx.level === 3;
    const [CX, CY] = [180, 290];
    let chopT = -1;
    let clock = 0;
    let highest = 0;
    let verdict: 'early' | 'late' | 'clean' | null = null;
    return {
      update(dt, t) {
        clock = t;
        if (ctx.over) return;
        const p = ctx.input.pitch();
        highest = Math.max(highest - dt * 0.2, p);
        if (highest - p > 0.5) {
          chopT = t;
          // The phone takes a moment to come down, so allow a little more after than before.
          const off = t - 0.06 - crosses;
          verdict = Math.abs(off) <= slack ? 'clean' : off < 0 ? 'early' : 'late';
        } else if (t > crosses + slack + 0.1) verdict = 'late';
        if (verdict === 'clean') ctx.win();
        else if (verdict) ctx.lose();
      },
      state: () => [clock, `${chopT}`, verdict],
      show(s) {
        clock = s[0] as number;
        chopT = Number(s[1]);
        verdict = s[2] as typeof verdict;
      },
      draw(g) {
        g.fillStyle = '#f3ead7';
        g.fillRect(0, 0, W, H);
        for (let i = 0; i < 5; i++) ellipse(g, 60 + i * 74, 470 + (i % 2) * 18, 70, 22, 'rgba(40,40,46,0.10)');
        poly(g, 'rgba(40,40,46,0.16)', [0, 420], [90, 250], [150, 330], [240, 200], [360, 420]);
        circle(g, 292, 136, 40, '#c8382e');
        // Where it'll be: -1 thrown, 0 in the circle, then on past.
        let k = (clock - crosses) / 0.95;
        if (hangs && k < -0.35) k = k > -0.95 ? -0.35 - (k + 0.35) * 0.05 : k + 0.57;
        const at = (q: number): [number, number] => [CX + q * 230, CY - 40 + q * q * 260 - (1 - Math.min(1, q * q)) * -40];
        const sliced = verdict === 'clean' ? clock - chopT : -1;
        // The ring closes as it arrives.
        const close = clamp((crosses - clock) / 1.1, 0, 1);
        g.strokeStyle = '#1d1d22';
        g.lineWidth = 9;
        g.beginPath();
        g.arc(CX, CY, 62, 0.35, Math.PI * 2 - 0.1);
        g.stroke();
        if (!ctx.over) {
          g.strokeStyle = close < 0.12 ? '#c8382e' : 'rgba(29,29,34,0.45)';
          g.lineWidth = 5;
          g.beginPath();
          g.arc(CX, CY, 62 + close * 120, 0, Math.PI * 2);
          g.stroke();
        }
        if (sliced < 0) {
          const [x, y] = at(k);
          emoji(g, food, x, y, 92, { rot: k * 2.2 });
        } else {
          for (const side of [-1, 1]) {
            g.save();
            g.translate(CX + side * (10 + sliced * 130), CY + sliced * sliced * 420);
            g.rotate(side * sliced * 1.6);
            g.beginPath();
            g.rect(side < 0 ? -70 : 0, -70, 70, 140);
            g.clip();
            emoji(g, food, 0, 0, 96);
            g.restore();
          }
          for (let i = 0; i < 9; i++) circle(g, CX + Math.cos(i * 0.7) * sliced * 330, CY + Math.sin(i * 0.7) * sliced * 260 + sliced * sliced * 300, 7, '#c8382e');
        }
        // The stroke of the blade.
        const since = chopT >= 0 ? clock - chopT : -1;
        if (since >= 0 && since < 0.5) {
          g.globalAlpha = 1 - since * 2;
          poly(g, '#1d1d22', [CX + 90, CY - 190], [CX + 104, CY - 178], [CX - 70, CY + 180], [CX - 78, CY + 176]);
          g.globalAlpha = 1;
        }
        // You, waiting.
        const down = chopT >= 0;
        poly(g, '#1d1d22', [120, H], [150, 462], [210, 462], [240, H]);
        circle(g, 180, 442, 24, '#1d1d22');
        circle(g, 188, 414, 9, '#1d1d22');
        line(g, '#1d1d22', 9, [206, 484], down ? [262, 520] : [226, 446]);
        line(g, '#6c6c76', 6, down ? [262, 520] : [226, 446], down ? [330, 540] : [252, 370]);
        if (verdict) label(g, verdict === 'clean' ? 'SO CLEAN' : verdict === 'early' ? 'TOO SOON' : 'TOO LATE', 180, 52, 50, verdict === 'clean' ? '#ffd166' : '#ff5d73');
        else label(g, 'Wait for it…', 180, 52, 32, '#ffffff');
      },
    };
  },
};
