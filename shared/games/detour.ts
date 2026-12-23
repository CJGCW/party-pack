import type { BoardsHostView, BoardsPlayerView } from '../boards';
import type { GameInfo } from '../protocol';

export const DETOUR: GameInfo = {
  id: 'detour',
  name: 'Detour',
  description: 'Parcels slide down four chutes. Draw a link between two chutes and every parcel that reaches it has to cross over. Get each parcel into the van with the same stamp. Links stay where you draw them, so think ahead!',
  minPlayers: 1,
  maxPlayers: 8,
  modes: [{ id: 'standard', name: 'Standard', description: 'Deliver as many as you can in 90 seconds.' }],
};

// A side-by-side boards game (see shared/boards.ts), scored by parcels delivered. Everyone gets
// the same parcels, vans and starting links. Where a parcel ends up can be worked out from the
// links alone, so the phone, the TV and the server all do that for themselves (`routeFor`), and
// only the links are sent.

export const ROUND_MS = 90_000;
export const CHUTES = 4;
/** This many parcels home finishes a stage. */
export const STAGE_PARCELS = 4;
/** A lost parcel stops the board for this long. */
export const FREEZE_MS = 3_000;
/** How long parcels wait at the top, so you can see what's coming. */
export const WAIT_MS = 1_000;
/** The server waits this long after a parcel's down before judging it, in case a link's still on its way. */
export const GRACE_MS = 350;

/** The board. Chutes run from TOP to BOTTOM. */
export const BOARD_W = 600;
export const BOARD_H = 990;
export const TOP = 120;
export const BOTTOM = 850;
export const chuteX = (c: number) => 75 + c * 150;
/** Parcels whizz over links this many times faster than they slide down. */
export const LINK_HURRY = 2.5;
/** Links on the same chute have to be this far apart, and can't slope more than this. */
export const LINK_GAP = 15;
export const MAX_SLOPE = 110;

/** Stamps, by number: circle, square, triangle, star, diamond. */
export const STAMPS = 5;

/** A link from chute `c` (at height `y1`) to the next one along (at `y2`). It works on parcels that reach it from `at` on, ms into the round. */
export interface Link {
  c: number;
  y1: number;
  y2: number;
  at: number;
}

export interface Parcel {
  chute: number;
  stamp: number;
}

export interface Stage {
  /** How fast parcels go, in board units a second. */
  speed: number;
  /** The stamp each chute's van takes, or null for a bin. */
  vans: (number | null)[];
  /** Links that are there from the start. */
  links: Link[];
}

/** The stages, in order: how many parcels at once, how many of the four have vans, how fast, and how many links are already there. */
const STAGES = [
  { together: 1, vans: 1, speed: 220, links: 0 },
  { together: 1, vans: 2, speed: 240, links: 0 },
  { together: 2, vans: 2, speed: 240, links: 0 },
  { together: 1, vans: 2, speed: 275, links: 4 },
  { together: 2, vans: 3, speed: 260, links: 0 },
  { together: 2, vans: 4, speed: 275, links: 4 },
  { together: 1, vans: 3, speed: 360, links: 8 },
  { together: 3, vans: 4, speed: 270, links: 0 },
  { together: 2, vans: 4, speed: 310, links: 8 },
  { together: 3, vans: 4, speed: 310, links: 4 },
];
const planFor = (stage: number) => {
  const plan = STAGES[stage < STAGES.length ? stage : 5 + (stage % 5)];
  return { ...plan, speed: plan.speed * 1.15 + Math.max(0, stage - STAGES.length + 1) * 14 };
};

const rand = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
};
function shuffled<T>(random: () => number, list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Whether a link can go there: the right shape, clear of the others on both chutes, and not crossing one. */
export function canLink(links: Link[], l: Pick<Link, 'c' | 'y1' | 'y2'>) {
  if (!Number.isInteger(l.c) || l.c < 0 || l.c >= CHUTES - 1) return false;
  if (![l.y1, l.y2].every((y) => Number.isFinite(y) && y >= TOP + 20 && y <= BOTTOM - 20) || Math.abs(l.y1 - l.y2) > MAX_SLOPE) return false;
  const near = (a: number, b: number) => Math.abs(a - b) < LINK_GAP;
  return links.every((o) => {
    if (o.c === l.c) return !near(o.y1, l.y1) && !near(o.y2, l.y2) && o.y1 < l.y1 === o.y2 < l.y2;
    if (o.c === l.c - 1) return !near(o.y2, l.y1);
    if (o.c === l.c + 1) return !near(o.y1, l.y2);
    return true;
  });
}

/** A round's stage number `n` (from 0). */
export function stageFor(seed: number, n: number): Stage {
  const plan = planFor(n);
  const random = rand(seed + n * 7_919);
  random();
  const stamps = shuffled(random, Array.from({ length: STAMPS }, (_, i) => i));
  const chutes = shuffled(random, [0, 1, 2, 3]).slice(0, plan.vans);
  const vans: (number | null)[] = [null, null, null, null];
  chutes.forEach((c, i) => (vans[c] = stamps[i]));
  const links: Link[] = [];
  for (let tries = 0; links.length < plan.links && tries < 200; tries++) {
    const y = TOP + 60 + random() * (BOTTOM - TOP - 120);
    const l = { c: Math.floor(random() * 3), y1: Math.round(y), y2: Math.round(y + (random() - 0.5) * 80), at: 0 };
    // Spread out, with room to draw between them.
    if (canLink(links, l) && links.every((o) => Math.abs(o.y1 - l.y1) > 36 || Math.abs(o.c - l.c) > 1)) links.push(l);
  }
  return { speed: plan.speed, vans, links };
}

/** The parcels that come down together, on go number `go` of a stage. No two are for the same van, so they can all get home. */
export function parcelsFor(seed: number, stage: number, go: number): Parcel[] {
  const { together } = planFor(stage);
  const random = rand(seed + stage * 7_919 + go * 104_729 + 31);
  random();
  const chutes = shuffled(random, [0, 1, 2, 3]);
  const stamps = shuffled(
    random,
    stageFor(seed, stage).vans.filter((s) => s !== null),
  );
  return stamps.slice(0, together).map((stamp, i) => ({ chute: chutes[i], stamp }));
}

export interface Route {
  /** Where it turns: each point, and when it's there. */
  points: { x: number; y: number; at: number }[];
  /** The chute it comes out of. */
  end: number;
  /** When it gets to the bottom. */
  downAt: number;
}

/** The way a parcel goes, setting off down `chute` at `from` (ms into the round). It has to take every link it meets. */
export function routeFor(links: Link[], chute: number, speed: number, from: number): Route {
  let c = chute;
  let y = TOP;
  let at = from;
  const points = [{ x: chuteX(c), y, at }];
  // Every turn is a link's end, so it can't take more turns than this without going round for ever.
  for (let turns = 0; turns < links.length * 2 + 2; turns++) {
    let next: { link: Link; y: number; to: number; toY: number } | null = null;
    for (const l of links) {
      const here = l.c === c ? { y: l.y1, to: c + 1, toY: l.y2 } : l.c === c - 1 ? { y: l.y2, to: c - 1, toY: l.y1 } : null;
      if (!here || here.y <= y + 0.01 || (next && here.y >= next.y)) continue;
      // Drawn after it went by: no use to this one.
      if (l.at > at + ((here.y - y) / speed) * 1000) continue;
      next = { link: l, ...here };
    }
    if (!next) break;
    at += ((next.y - y) / speed) * 1000;
    points.push({ x: chuteX(c), y: next.y, at });
    at += (Math.hypot(chuteX(next.to) - chuteX(c), next.toY - next.y) / (speed * LINK_HURRY)) * 1000;
    c = next.to;
    y = next.toY;
    points.push({ x: chuteX(c), y, at });
  }
  at += ((BOTTOM - y) / speed) * 1000;
  points.push({ x: chuteX(c), y: BOTTOM, at });
  return { points, end: c, downAt: at };
}

/** Where a parcel is on its way, at `ms`. */
export function along(route: Route, ms: number) {
  const { points } = route;
  if (ms <= points[0].at) return points[0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (ms > b.at) continue;
    const t = b.at === a.at ? 1 : (ms - a.at) / (b.at - a.at);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  return points[points.length - 1];
}

export interface DetourState {
  stage: number;
  /** Which lot of parcels this is in the stage, and when they set off (ms into the round). */
  go: number;
  from: number;
  /** Home so far this stage, and altogether. */
  home: number;
  delivered: number;
  /** All the links on the board, starting ones first. */
  links: Link[];
  /** Whether the last lot lost one, which stops the board until just before `from`. */
  lost: boolean;
}

export type DetourHostView = BoardsHostView<DetourState>;
export type DetourPlayerView = BoardsPlayerView<DetourState>;
export type DetourInput = { type: 'link'; stage: number } & Link;
