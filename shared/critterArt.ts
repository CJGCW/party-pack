import type { Traits } from './critters';

// Wumbles and their robot cousins, written as SVG markup so the phones and the TV draw the same thing.
// Everything's in a box from -50 to 50 each way, standing on y = 50. Each part sits in its own group
// with a class, so it can move on its own (see the cw- rules in the phone's stylesheet):
//   cw-hop   the whole Wumble: hops and shakes
//   cw-bob   bobs gently while idle
//   cw-hat   wobbles
//   cw-eyes  blinks
//   cw-spin / cw-boing   wheels turn, springs squash
//   cw-prop / cw-flame   a robot's propeller turns, its rockets flicker
//   cw-top   everything above the feet, which rides up and down on springs
//   cw-feet cw-f{n} > cw-foot   each foot, so a hop moves them to suit (robots use cw-b{n})

/** How long each idle animation takes to come round, in seconds (the stylesheet uses the same). */
export const PERIODS = { bob: 2.4, hat: 3, eyes: 4.5, spin: 1.6, boing: 1.2 } as const;

const f = (n: number) => +n.toFixed(1);
type Pt = [number, number];

// ---------- Wumbles ----------

const LINE = '#3a2433';
const DARK = '#20142f';
const CREAM = '#fff8e7';
const FUR_LINE = '#34176f';
const FUR_DARK = '#6d3fcb';
const PATCH = '#dfcbff';
const GREY = '#6f688f';
const ink = (w = 2.2) => `stroke="${LINE}" stroke-width="${f(w)}" stroke-linejoin="round" stroke-linecap="round"`;

interface Body {
  cy: number;
  /** Round ones: their radii, and how many clumps of fur go round them. */
  round?: { rx: number; ry: number; clumps: number };
  /** Straight-sided ones: their corners, and how many clumps to a side. */
  sides?: { pts: Pt[]; perSide: number };
  /** The tummy patch's size next to the body's. The octagon's is small, which is what tells it from the circle. */
  patch: number;
  /** Where things sit: eyes down by, and scaled by; mouth down by; hat down by; horns in/out and down by; feet this far from the middle. */
  eyes: Pt;
  mouth: number;
  hat: number;
  horns: Pt;
  feet: number;
}

const regular = (n: number, r: number, cy: number, turn = -Math.PI / 2): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * 2 * Math.PI;
    return [r * Math.cos(a), cy + r * Math.sin(a)];
  });

/** By the shape trait: circle, octagon, triangle, pentagon, oval. */
const BODIES: Body[] = [
  { cy: 1, round: { rx: 29.1, ry: 29.1, clumps: 15 }, patch: 0.76, eyes: [0, 1], mouth: 1, hat: -2, horns: [1, -1], feet: 13 },
  { cy: 1, sides: { pts: regular(8, 30.8, 1, Math.PI / 8), perSide: 2 }, patch: 0.5, eyes: [0, 1], mouth: 1, hat: -2, horns: [1, -1], feet: 13 },
  { cy: 9.5, sides: { pts: regular(3, 34.1, 9.5), perSide: 5 }, patch: 0.76, eyes: [11, 0.84], mouth: 8, hat: 4, horns: [-6, 10], feet: 13 },
  { cy: 3.5, sides: { pts: regular(5, 30.1, 3.5), perSide: 3 }, patch: 0.76, eyes: [3, 1], mouth: 3, hat: 1, horns: [-3, 4], feet: 13 },
  { cy: 1, round: { rx: 15.5, ry: 25, clumps: 11 }, patch: 0.76, eyes: [-1, 0.82], mouth: -1, hat: -2, horns: [-5, 1], feet: 10.5 },
];
/** No shape: a dashed grey stand-in, for a clue that's only about a hat, eyes or feet. */
const PLAIN: Pick<Body, 'eyes' | 'mouth' | 'hat' | 'horns' | 'feet'> = { eyes: [1, 1], mouth: 1, hat: 0, horns: [0, 0], feet: 13 };
const PLAIN_BODY =
  '<path d="M0-21C20-21 25-14 25 3C25 20 20 27 0 27C-20 27-25 20-25 3C-25-14-20-21 0-21Z" fill="#b9b3d6" stroke="#5a5280" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>';

/** A clump of fur: the same circle on every shape, standing this far proud of the body's edge. */
const CLUMP = 6.6;
const PROUD = 3.65;

/** The outline of a body's fur: clumps evenly round a curve, or one on every corner and evenly between. */
function furPath({ cy, round, sides }: Body) {
  const inset = CLUMP - PROUD;
  const clumps: Pt[] = [];
  if (round) {
    const { rx, ry } = round;
    const STEPS = 180;
    const edge: Pt[] = Array.from({ length: STEPS + 1 }, (_, i) => {
      const a = -Math.PI / 2 + (i / STEPS) * 2 * Math.PI;
      return [rx * Math.cos(a), cy + ry * Math.sin(a)];
    });
    const along = [0];
    for (let i = 1; i <= STEPS; i++) along.push(along[i - 1] + Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]));
    for (let n = 0; n < round.clumps; n++) {
      const t = (n / round.clumps) * along[STEPS];
      const i = Math.max(1, along.findIndex((v) => v >= t));
      const k = t ? (t - along[i - 1]) / (along[i] - along[i - 1]) : 0;
      const x = edge[i - 1][0] + (edge[i][0] - edge[i - 1][0]) * k;
      const y = edge[i - 1][1] + (edge[i][1] - edge[i - 1][1]) * k;
      const [nx, ny] = [x / rx ** 2, (y - cy) / ry ** 2];
      const l = Math.hypot(nx, ny);
      clumps.push([x - (nx / l) * inset, y - (ny / l) * inset]);
    }
  }
  if (sides) {
    sides.pts.forEach(([x, y], i) => {
      const [u, v] = sides.pts[(i + 1) % sides.pts.length];
      const long = Math.hypot(u - x, v - y);
      const out = Math.hypot(x, y - cy);
      clumps.push([x - (x / out) * inset, y - ((y - cy) / out) * inset]);
      for (let j = 1; j < sides.perSide; j++) {
        const k = j / sides.perSide;
        clumps.push([x + (u - x) * k - ((v - y) / long) * inset, y + (v - y) * k + ((u - x) / long) * inset]);
      }
    });
  }
  // Arcs between the outer points where neighbouring clumps cross.
  const crossings = clumps.map(([x, y], i): Pt => {
    const [u, v] = clumps[(i + 1) % clumps.length];
    const d = Math.hypot(u - x, v - y);
    const h = Math.sqrt(CLUMP ** 2 - (d / 2) ** 2);
    return [(x + u) / 2 + ((v - y) / d) * h, (y + v) / 2 - ((u - x) / d) * h];
  });
  const at = (p: Pt) => `${f(p[0])} ${f(p[1])}`;
  const arcs = crossings.map((to, i) => {
    const from = crossings[(i + crossings.length - 1) % crossings.length];
    const [x, y] = clumps[i];
    const turn = (Math.atan2(to[1] - y, to[0] - x) - Math.atan2(from[1] - y, from[0] - x) + 4 * Math.PI) % (2 * Math.PI);
    return `A${CLUMP} ${CLUMP} 0 ${turn > Math.PI ? 1 : 0} 1 ${at(to)}`;
  });
  return `M${at(crossings[crossings.length - 1])}${arcs.join('')}Z`;
}

/** Each body's drawing, worked out once. */
const BODY_ART = BODIES.map((b) => {
  const { cy, round, sides, patch } = b;
  const tummy = round
    ? `<ellipse cx="0" cy="${cy}" rx="${f(round.rx * patch)}" ry="${f(round.ry * patch)}"`
    : `<path d="M${sides!.pts.map(([x, y]) => `${f(x * patch)} ${f(cy + (y - cy) * patch)}`).join('L')}Z"`;
  return (
    `<path d="${furPath(b)}" fill="url(#cw-fur)" stroke="${FUR_LINE}" stroke-width="2.2" stroke-linejoin="round"/>` +
    `${tummy} fill="${PATCH}" fill-opacity=".8" stroke="${PATCH}" stroke-opacity=".8" stroke-width="2" stroke-linejoin="round"/>`
  );
});

/** Each foot in its own group, pivoting at the ankle, so a hop can flap, kick or splay them (--dir: -1 left, 1 right). Drawn for the right, mirrored for the left. */
const pair = (gap: number, draw: string) =>
  [-gap, gap].map((x) => `<g class="cw-foot" style="--dir:${Math.sign(x)}"><g transform="translate(${x} 0)${x < 0 ? ' scale(-1 1)' : ''}">${draw}</g></g>`).join('');

function feet(i: number, gap: number) {
  switch (i) {
    case 0: // Boots
      return pair(gap, `<path d="M-6 25H6V36C14 36 18 40 18 47V50H-6Z" fill="#a8562f" ${ink()}/><path d="M-6 46H18V50H-6Z" fill="#5d2b18" ${ink(1.5)}/><path d="M-7.5 25H7.5V31H-7.5Z" fill="#fff1d0" ${ink(1.8)}/>`);
    case 1: // Wheels
      return pair(gap, `<path d="M0 22V40" stroke="#8a83b3" stroke-width="5"/><g class="cw-spin"><circle cx="0" cy="40" r="10" fill="#8a83b3" ${ink()}/><circle cx="0" cy="40" r="5.6" fill="${CREAM}"/><path d="M0 34.5V45.5M-4.8 37.2L4.8 42.8M-4.8 42.8L4.8 37.2" stroke="#4a4468" stroke-width="1.5"/></g>`);
    case 2: { // Springs: 26 tall, which the cw-ride rules in the stylesheet count on
      const coil = 'M0 24L-7 28L7 32.5L-7 37L7 41.5L0 45';
      return pair(gap, `<g class="cw-boing"><path d="${coil}" fill="none" ${ink(6.2)}/><path d="${coil}" fill="none" stroke="#e3e8f5" stroke-width="3" stroke-linejoin="round"/><path d="M-9 45H9V50H-9Z" fill="#8c93ad" ${ink(1.9)}/></g>`);
    }
    case 3: // Flippers
      return pair(gap, `<path d="M-3 24H4L6 36C12 39 18 44 21 49Q15 47 11 50Q6 47 2 50Q-3 47-8 50Q-8 42-3 36Z" fill="#ff9430" ${ink()}/><path d="M3 39L11 46M0 39L1 46" stroke="#c45a0c" stroke-width="2" stroke-linecap="round"/>`);
    case 4: // Stilts
      return pair(gap, `<path d="M0 22V48" ${ink(7.9)}/><path d="M0 22V48" stroke="${CREAM}" stroke-width="4.4"/><path d="M0 27V31M0 35V39M0 43V47" stroke="#e8415c" stroke-width="4.4"/><path d="M-6 49.5H6" ${ink(3.3)}/>`);
    default: // None: plain little legs
      return pair(gap, `<path d="M0 25V46M-1 47H6" fill="none" stroke="${GREY}" stroke-width="4" stroke-linecap="round"/>`);
  }
}

function hat(i: number, hornsIn: number) {
  switch (i) {
    case 0: { // Party hat
      const cone = 'M-15-17Q0-12 15-17L2-46Q0-49-2-46Z';
      return (
        `<path d="${cone}" fill="#ff8fc7"/><path d="M-11.5-24.5Q0-20 11.5-24.5L8.4-31Q0-28-8.4-31Z" fill="${CREAM}"/><path d="M-5.3-38Q0-36 5.3-38L2-46Q0-49-2-46Z" fill="${CREAM}"/>` +
        `<path d="M-9-19l2-4M-3-17l1-4M4-17l0-4M10-19l-1-4" fill="none" stroke="${LINE}" stroke-width="1.1" stroke-linecap="round" opacity=".4"/>` +
        `<path d="${cone}" fill="none" ${ink()}/><circle cx="0" cy="-46" r="5.6" fill="${CREAM}" ${ink(2)}/>`
      );
    }
    case 1: // Crown
      return `<path d="M-19-17L-23-38L-10.5-29L0-45L10.5-29L23-38L19-17Q0-11-19-17Z" fill="#ffd23d" ${ink()}/><path d="M-19-17Q0-11 19-17L18-22Q0-16-18-22Z" fill="#e8971c"/><circle cx="0" cy="-25" r="3.8" fill="#ff3d63" ${ink(1.3)}/><g fill="${CREAM}" ${ink(1.3)}><circle cx="-23" cy="-39" r="3"/><circle cx="0" cy="-46" r="3.2"/><circle cx="23" cy="-39" r="3"/></g>`;
    case 2: { // Antenna
      const stalk = 'M0-17C-9-26 7-27 1-36';
      return `<path d="${stalk}" fill="none" ${ink(4.8)}/><path d="${stalk}" fill="none" stroke="#dfe3f2" stroke-width="1.8" stroke-linecap="round"/><circle cx="1" cy="-40" r="8.4" fill="#f6ff7a" ${ink()}/><circle cx="-1.6" cy="-42.8" r="2.4" fill="#fff"/>`;
    }
    case 3: { // Top hat
      const crown = 'M-13.5-15L-15.5-45Q0-50 15.5-45L13.5-15Z';
      return `<path d="${crown}" fill="#1f8a83"/><path d="M-14-24.5L-14.6-32Q0-28 14.6-32L14-24.5Q0-20 -14-24.5Z" fill="${CREAM}"/><path d="M-10-42v7" stroke="#8be0d4" stroke-width="3" stroke-linecap="round"/><path d="${crown}" fill="none" ${ink()}/><path d="M-25-19.5Q0-10 25-19.5Q26-14 19-12.5Q0-8-19-12.5Q-26-14-25-19.5Z" fill="#1f8a83" ${ink()}/>`;
    }
    case 4: { // Horns
      const horn = `<path d="M9-20C20-20 24-28 21-43C32-34 33-14 18-10Z" fill="#fff1d0" ${ink()}/><path d="M20.5-18.5l4 2.4M23.5-25.5l4 .8" stroke="#c79b62" stroke-width="2.4" stroke-linecap="round"/>`;
      return `<g transform="translate(${hornsIn} 0)">${horn}</g><g transform="translate(${-hornsIn} 0) scale(-1 1)">${horn}</g>`;
    }
    default:
      return '';
  }
}

function eyes(i: number) {
  const eye = (x: number, y: number, r: number, look = 0) => {
    const p = r * 0.52;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${FUR_LINE}" stroke-width="1.8"/><circle cx="${f(x + look)}" cy="${f(y + r * 0.12)}" r="${f(p)}" fill="${DARK}"/><circle cx="${f(x + look + p * 0.35)}" cy="${f(y - p * 0.3)}" r="${f(p * 0.36)}" fill="#fff"/>`;
  };
  switch (i) {
    case 0: // Two
      return eye(-10, -2, 8.6, 1) + eye(10, -2, 8.6, -1);
    case 1: // One big one
      return eye(0, -2, 13.5);
    case 2: // Three
      return eye(-14.5, 2, 6.4, 0.6) + eye(14.5, 2, 6.4, -0.6) + eye(0, -7, 6.8);
    case 3: // Sleepy
      return [-10.5, 10.5]
        .map(
          (x) =>
            `<path d="M${x - 8.5} 1A8.5 8.5 0 0 1 ${x + 8.5} 1Q${x} 6 ${x - 8.5} 1Z" fill="${FUR_DARK}" stroke="${FUR_LINE}" stroke-width="1.8" stroke-linejoin="round"/>` +
            `<path d="M${x - 8.5} 1Q${x} 6.5 ${x + 8.5} 1M${x - 5} 3.6l-1.6 3.4M${x} 4.4v3.6M${x + 5} 3.6l1.6 3.4" fill="none" stroke="${DARK}" stroke-width="2.4" stroke-linecap="round"/>`,
        )
        .join('');
    case 4: // Shades
      return `<path d="M-26-9Q0-13 26-9L24 0Q20 9 11 8Q4 7 2 0Q0-3-2 0Q-4 7-11 8Q-20 9-24 0Z" fill="${DARK}" stroke="${DARK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M-19-5L-14-5.6M-19 0L-11-5.8M7-5L12-5.4M7 0L15-5.4" stroke="#7fd6ff" stroke-width="2.6" stroke-linecap="round"/>`;
    default: // None: little dots
      return `<circle cx="-9" cy="0" r="3" fill="${DARK}"/><circle cx="9" cy="0" r="3" fill="${DARK}"/>`;
  }
}

/** A smile with one snaggle tooth. */
const MOUTH = `<path d="M-7 13Q0 19 7 13" fill="none" stroke="${DARK}" stroke-width="2.4" stroke-linecap="round"/><path d="M1.5 15.6l4-1.6v4.6h-3.6z" fill="#fff" stroke="${DARK}" stroke-width="1.2" stroke-linejoin="round"/>`;

// ---------- Robot cousins ----------

const BOT_LINE = '#2b2140';
const STEEL = '#c3cbe0';
const GUNMETAL = '#6d769a';
const SCREEN = '#9ff5ff';
const bink = (w = 2.2) => `stroke="${BOT_LINE}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
/** Red, gold, green, blue, violet: each paint, its light and its dark. */
const BOT_PAINTS = [
  ['#ff5d73', '#ffa3ad', '#c93450'],
  ['#ffc940', '#ffe89a', '#d98d14'],
  ['#46cc74', '#a4efb0', '#1f8f50'],
  ['#4fbdf3', '#b2e8ff', '#2179bd'],
  ['#b088ff', '#dcc8ff', '#7545cf'],
];

/**
 * Chest marks: heart, star, bolt, plus, moon. Never one of the Wumbles' body shapes (or anything close): a
 * triangle on a robot next to a triangle Wumble would look like a clue when it isn't.
 */
const MARKS = [
  'M0 10.5C-15 0-11-10-5.5-10C-2.5-10-.6-8 0-6C.6-8 2.5-10 5.5-10C11-10 15 0 0 10.5Z',
  `M${Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 5.4 : 12;
    return `${f(r * Math.cos(a))} ${f(1 + r * Math.sin(a))}`;
  }).join('L')}Z`,
  'M3.5-12L-8.5 2H-1.5L-4.5 12L8.5-3H1.5Z',
  'M-3.8-11H3.8V-3.8H11V3.8H3.8V11H-3.8V3.8H-11V-3.8H-3.8Z',
  'M4-11.5A11.5 11.5 0 1 0 10.5 6A9.5 9.5 0 0 1 4-11.5Z',
];

function botTop(i: number) {
  switch (i) {
    case 0: // Propeller
      return `<path d="M0-20V-38" ${bink(5.5)}/><path d="M0-20V-38" stroke="${STEEL}" stroke-width="2"/><g class="cw-prop"><path d="M0-38C-6-46-22-46-24-40C-22-34-6-34 0-38ZM0-38C6-46 22-46 24-40C22-34 6-34 0-38Z" fill="#ff9430" ${bink()}/></g><circle cx="0" cy="-39" r="4" fill="${CREAM}" ${bink(1.8)}/>`;
    case 1: // Rabbit ears
      return `<path d="M-4-20L-19-42M4-20L19-42" ${bink(5.5)}/><path d="M-4-20L-19-42M4-20L19-42" stroke="${STEEL}" stroke-width="2"/><circle cx="-19.5" cy="-43" r="5" fill="#ff5d73" ${bink()}/><circle cx="19.5" cy="-43" r="5" fill="#ff5d73" ${bink()}/><path d="M-10-19Q0-30 10-19Z" fill="${GUNMETAL}" ${bink()}/>`;
    case 2: // Siren
      return `<path d="M-13-23V-33A13 13 0 0 1 13-33V-23Z" fill="#ff4d5e" ${bink()}/><path d="M-7-28V-33A7 7 0 0 1-1-39.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M-17-24H17V-18H-17Z" fill="${STEEL}" ${bink()}/>`;
    case 3: // Dish
      return `<path d="M0-19V-30" ${bink(6)}/><path d="M0-19V-30" stroke="${STEEL}" stroke-width="2.2"/><g transform="rotate(-28 0 -33)"><path d="M-20-36Q0-14 20-36Z" fill="${CREAM}" ${bink()}/><ellipse cx="0" cy="-36" rx="20" ry="4.5" fill="${STEEL}" ${bink()}/><path d="M0-36V-46" ${bink(3)}/><circle cx="0" cy="-47" r="3" fill="#ff5d73" ${bink(1.6)}/></g>`;
    default: // Chimney
      return `<g fill="#f3f0ff" ${bink(1.8)}><circle cx="15" cy="-46" r="4"/><circle cx="6" cy="-43" r="5.5"/></g><path d="M-9-19L-7-37H7L9-19Z" fill="${GUNMETAL}" ${bink()}/><path d="M-10-40H10V-34H-10Z" fill="#ffc940" ${bink()}/>`;
  }
}

function botBase(i: number) {
  switch (i) {
    case 0: // Tracks
      return `<rect x="-29" y="29" width="58" height="21" rx="10.5" fill="#4c4668" ${bink()}/><g fill="${STEEL}" ${bink(1.6)}><circle cx="-18" cy="39.5" r="5.5"/><circle cx="0" cy="39.5" r="5.5"/><circle cx="18" cy="39.5" r="5.5"/></g>`;
    case 1: // One ball
      return `<circle cx="0" cy="37.5" r="12.5" fill="#ff9430"/><path d="M-12 36Q0 42 12 36" fill="none" stroke="${CREAM}" stroke-width="4"/><circle cx="0" cy="37.5" r="12.5" fill="none" ${bink()}/><path d="M-14 25H14L11 32H-11Z" fill="${STEEL}" ${bink()}/>`;
    case 2: // Skirt
      return `<path d="M-16 26H16L30 45Q0 53-30 45Z" fill="#2f9f96" ${bink()}/><path d="M-7 28L-12 47M7 28L12 47" stroke="#8be0d4" stroke-width="2.5" stroke-linecap="round"/>`;
    case 3: // Bent legs
      return pair(12, `<path d="M0 25L13 36L4 47" fill="none" ${bink(7.5)}/><path d="M0 25L13 36L4 47" fill="none" stroke="${STEEL}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="13" cy="36" r="3.6" fill="${CREAM}" ${bink(1.6)}/><path d="M-3 50H12L9 45H1Z" fill="${GUNMETAL}" ${bink(1.8)}/>`);
    default: // Rockets
      return pair(14, `<g class="cw-flame"><path d="M-6 39Q-6 45 0 53Q6 45 6 39Z" fill="#ff9430" ${bink(1.8)}/><path d="M-3 39Q-2 43 0 47Q2 43 3 39Z" fill="#fff07a"/></g><path d="M-6 25H6L9 40H-9Z" fill="${CREAM}" ${bink()}/><path d="M-7.6 33H7.6L8.5 37H-8.5Z" fill="#ff5d73"/>`);
  }
}

const screenEye = (x: number) => `<rect x="${x - 4.5}" y="-16.5" width="9" height="10" rx="3.5" fill="${SCREEN}"/><rect x="${x - 2.5}" y="-15" width="3" height="3.5" rx="1.5" fill="#fff"/>`;

// ---------- Drawing them ----------

/** The shading for the fur and each robot's paint, once per page or picture. */
export function artDefs() {
  return (
    `<radialGradient id="cw-fur" cx=".38" cy=".28" r=".85"><stop offset="0" stop-color="#dcc3ff"/><stop offset=".42" stop-color="#a274f7"/><stop offset="1" stop-color="${FUR_DARK}"/></radialGradient>` +
    BOT_PAINTS.map(
      ([paint, light, dark], i) =>
        `<linearGradient id="cw-bot${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".35" stop-color="${paint}"/><stop offset="1" stop-color="${dark}"/></linearGradient>`,
    ).join('')
  );
}

/** An animation's delay, so it carries on where it was when the Wumble's redrawn at `clock` seconds. */
function delay(period: number, clock: number, offset: number) {
  return `animation-delay:-${((((clock + offset) % period) + period) % period).toFixed(2)}s`;
}

export interface ArtOptions {
  /** Seconds on a steady clock (e.g. performance.now() / 1000), so idle animations don't jump when redrawn. */
  clock?: number;
  /** False to leave out the shadow at its feet, for something that draws its own. */
  shadow?: boolean;
  /** Seen from behind, for someone facing away from the viewer. */
  back?: boolean;
}

/** Each one keeps its own rhythm, so a crowd doesn't move in step. */
const rhythm = (t: Traits) => ((t[0] + 1) * 7 + (t[1] + 1) * 13 + (t[2] + 1) * 17 + (t[3] + 1) * 23) * 0.37;

function stand(below: string, above: string, bob: string, topStyle = '', shadow = true) {
  return (
    `<g transform="translate(0 1) scale(.94)">${shadow ? '<ellipse cx="0" cy="50" rx="27" ry="4.5" fill="#140f2e" opacity=".32"/>' : ''}` +
    `<g class="cw-hop"><g class="cw-bob" style="${bob}">${below}` +
    // Everything above the feet, so springs can carry the body down and up with them.
    `<g class="cw-top"${topStyle}>${above}</g></g></g></g>`
  );
}

/** A Wumble: shape, hat, eyes, feet. A -1 trait is left plain. */
export function wumbleSvg(t: Traits, { clock = 0, shadow = true, back = false }: ArtOptions = {}) {
  const [shape, hatI, eyesI, feetI] = t;
  const fit = BODIES[shape] ?? PLAIN;
  const seed = rhythm(t);
  const boing = delay(PERIODS.boing, clock, seed);
  const feetSvg = feet(feetI, fit.feet)
    .replaceAll('class="cw-spin"', `class="cw-spin" style="${delay(PERIODS.spin, clock, seed)}"`)
    .replaceAll('class="cw-boing"', `class="cw-boing" style="${boing}"`);
  return stand(
    `<g class="cw-feet cw-f${feetI}">${feetSvg}</g>`,
    (BODY_ART[shape] ?? PLAIN_BODY) +
      (back
        ? ''
        : `<g transform="translate(0 ${fit.mouth})">${MOUTH}</g>` +
          `<g class="cw-eyes" style="${delay(PERIODS.eyes, clock, seed * 2)}"><g transform="translate(0 ${fit.eyes[0]}) scale(${fit.eyes[1]})">${eyes(eyesI)}</g></g>`) +
      `<g class="cw-hat" style="${delay(PERIODS.hat, clock, seed * 1.3)}"><g transform="translate(0 ${hatI === 4 ? fit.horns[1] : fit.hat})">${hat(hatI, fit.horns[0])}</g></g>`,
    delay(PERIODS.bob, clock, seed),
    feetI === 2 ? ` style="${boing}"` : '',
    shadow,
  );
}

/** A robot cousin: colour, chest mark, what's on top, what's underneath. */
export function botSvg(t: Traits, { clock = 0, shadow = true, back = false }: ArtOptions = {}) {
  const [colour, mark, topI, baseI] = t;
  const seed = rhythm(t);
  return stand(
    `<g class="cw-feet cw-b${baseI}">${botBase(baseI)}</g>`,
    `<g class="cw-hat" style="${delay(PERIODS.hat, clock, seed * 1.3)}">${botTop(topI)}</g>` +
      `<g fill="${STEEL}" ${bink()}><rect x="-33" y="-6" width="8" height="14" rx="3"/><rect x="25" y="-6" width="8" height="14" rx="3"/></g>` +
      `<rect x="-28" y="-22" width="56" height="51" rx="9" fill="url(#cw-bot${colour})" ${bink(2.4)}/>` +
      (back
        ? // A hatch with air slots, where the face and the chest mark would be.
          `<rect x="-18" y="-14" width="36" height="35" rx="6" fill="${STEEL}" ${bink(1.8)}/><path d="M-10-5H10M-10 3.5H10M-10 12H10" stroke="${BOT_LINE}" stroke-width="3" stroke-linecap="round"/>`
        : `<rect x="-23" y="-18.5" width="46" height="16" rx="6" fill="#241a3d"/>` +
          `<g class="cw-eyes" style="${delay(PERIODS.eyes, clock, seed * 2)}">${screenEye(-11)}${screenEye(11)}</g>` +
          `<path d="M-4.5-8Q0-5 4.5-8" fill="none" stroke="${SCREEN}" stroke-width="1.8" stroke-linecap="round"/>` +
          `<rect x="-18" y="-.5" width="36" height="26.5" rx="6" fill="${CREAM}" ${bink(1.8)}/><path transform="translate(0 12.7)" d="${MARKS[mark]}" fill="${BOT_LINE}"/>`) +
      `<g fill="${BOT_LINE}" opacity=".55"><circle cx="-23" cy="3" r="1.5"/><circle cx="23" cy="3" r="1.5"/><circle cx="-23" cy="23.5" r="1.5"/><circle cx="23" cy="23.5" r="1.5"/></g>`,
    delay(PERIODS.bob, clock, seed),
    '',
    shadow,
  );
}

/** How wide the box is in `standaloneSvg`: a little over 100, so tall hats aren't cut off. */
export const STANDALONE_BOX = 112;

/** A whole SVG file of one of them, `px` across and still, for the TV to load as a texture. */
export function standaloneSvg(kind: 'w' | 'b', t: Traits, px: number, options: ArtOptions = {}) {
  const half = STANDALONE_BOX / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${-half} ${-half} ${STANDALONE_BOX} ${STANDALONE_BOX}"><defs>${artDefs()}</defs>${kind === 'w' ? wumbleSvg(t, options) : botSvg(t, options)}</svg>`;
}
