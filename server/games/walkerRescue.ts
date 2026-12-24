import {
  COLS,
  RELEASE_MS,
  ROUND_MS,
  ROWS,
  SAFE_FALL,
  SAVE_POINTS,
  SKILLS,
  STEPS,
  TICK_HZ,
  WALKER_LEVELS,
  WALKER_RESCUE,
  WALKERS,
  levelGrid,
  type Mark,
  type RescueInput,
  type RescueState,
  type Skill,
  type WalkerView,
} from '../../shared/games/walkerRescue';
import { BoardsGame } from './boards';
import type { GameContext, MiniGameDefinition } from './MiniGame';

interface Walker extends WalkerView {
  fell: number;
  steps: number;
  /** Ticks till its next move (walkers move every other tick, falling every tick). */
  wait: number;
}

export interface Rescue {
  level: number;
  grid: string[][];
  walkers: Walker[];
  released: number;
  skills: Partial<Record<Skill, number>>;
  marks: Mark[];
  saved: number;
  lost: number;
  finishedAt: number | null;
}

export function newRescue(level: number): Rescue {
  const at = level % WALKER_LEVELS.length;
  return { level: at, grid: levelGrid(WALKER_LEVELS[at]).map((r) => [...r]), walkers: [], released: 0, skills: { ...WALKER_LEVELS[at].skills }, marks: [], saved: 0, lost: 0, finishedAt: null };
}

const solid = (r: Rescue, x: number, y: number) => x < 0 || x >= COLS || (y >= 0 && y < ROWS && r.grid[y][x] !== '.');
const blockerAt = (r: Rescue, x: number, y: number) => r.marks.some((m) => m.skill === 'block' && m.x === x && Math.abs(m.y - y) <= 2);

function step(r: Rescue, w: Walker) {
  const exit = WALKER_LEVELS[r.level].exit;
  if (w.y >= ROWS) {
    w.doing = 'dead';
    r.lost++;
    return;
  }
  if (w.doing === 'fall') {
    if (solid(r, w.x, w.y + 1)) {
      if (w.fell > SAFE_FALL && !w.floater) {
        w.doing = 'dead';
        r.lost++;
        return;
      }
      w.doing = 'walk';
      w.fell = 0;
    } else {
      // Floaters drift down at half speed.
      if (w.floater && w.wait-- > 0) return;
      w.wait = 1;
      w.y++;
      w.fell++;
      return;
    }
  }
  // Builders are quick (a step a tick, so the walkers behind don't run off the end); the rest move every other tick.
  if (w.doing !== 'build') {
    if (w.wait-- > 0) return;
    w.wait = 1;
  }
  if (w.doing === 'dig') {
    // Down through earth (not steel), three wide; when there's nothing left under it, it falls.
    if (w.y + 1 >= ROWS || r.grid[w.y + 1][w.x] === 'S') {
      w.doing = 'walk';
      return;
    }
    if (!solid(r, w.x, w.y + 1)) {
      w.doing = 'fall';
      return;
    }
    for (let dx = -1; dx <= 1; dx++) if (w.x + dx >= 0 && w.x + dx < COLS && r.grid[w.y + 1][w.x + dx] === '#') r.grid[w.y + 1][w.x + dx] = '.';
    w.y++;
    return;
  }
  if (w.doing === 'build') {
    // A step ahead (two cells wide) and up onto it, until the steps run out or its head bumps.
    const nx = w.x + w.dir;
    if (w.steps <= 0 || solid(r, nx, w.y - 1) || solid(r, nx, w.y - 2)) {
      w.doing = 'walk';
      return;
    }
    for (const x of [nx, nx + w.dir]) if (x >= 0 && x < COLS && r.grid[w.y][x] === '.') r.grid[w.y][x] = '#';
    w.x = nx;
    w.y--;
    w.steps--;
    return;
  }
  // Walking: on, up a small step, or turn round at a wall (or a blocker).
  const nx = w.x + w.dir;
  if (blockerAt(r, nx, w.y)) {
    w.dir = w.dir === 1 ? -1 : 1;
    return;
  }
  let up = 0;
  while (up <= 2 && solid(r, nx, w.y - up)) up++;
  if (up > 2 || solid(r, nx, w.y - up - 1)) {
    w.dir = w.dir === 1 ? -1 : 1;
    return;
  }
  w.x = nx;
  w.y -= up;
  if (Math.abs(w.x - exit.x) <= 1 && Math.abs(w.y - exit.y) <= 2) {
    w.doing = 'saved';
    r.saved++;
    return;
  }
  if (!solid(r, w.x, w.y + 1)) {
    w.doing = 'fall';
    w.fell = 0;
  }
}

/** A walker reaching a dig, build or float takes it on (and it's used up). */
function takeMark(r: Rescue, w: Walker) {
  const i = r.marks.findIndex((m) =>
    m.skill === 'float'
      ? !w.floater && (w.doing === 'walk' || w.doing === 'fall') && Math.abs(m.x - w.x) <= 1 && Math.abs(m.y - w.y) <= 2
      : m.skill !== 'block' && w.doing === 'walk' && m.x === w.x && Math.abs(m.y - w.y) <= 1,
  );
  if (i < 0) return;
  const m = r.marks[i];
  r.marks.splice(i, 1);
  if (m.skill === 'float') w.floater = true;
  else {
    w.doing = m.skill as 'dig' | 'build';
    w.steps = STEPS;
  }
}

/** Moves the level on one tick, `ms` into the round. Returns true once every walker's out and home (or lost). */
export function tickRescue(r: Rescue, ms: number): boolean {
  if (r.released < WALKERS && ms >= r.released * RELEASE_MS) {
    const door = WALKER_LEVELS[r.level].door;
    r.walkers.push({ id: ++r.released, x: door.x, y: door.y, dir: 1, doing: 'fall', floater: false, fell: 0, steps: 0, wait: 0 });
  }
  const gone = (w: Walker) => w.doing === 'saved' || w.doing === 'dead';
  for (const w of r.walkers) {
    if (gone(w)) continue;
    step(r, w);
    if (!gone(w)) takeMark(r, w);
  }
  const done = r.released === WALKERS && r.walkers.every(gone);
  if (done && r.finishedAt === null) r.finishedAt = ms;
  return done;
}

/** How close (cells) a tap has to be to a placed skill to take it back. */
const REACH = { x: 2, y: 3 };

/** Puts a skill on the level at the tapped cell, or takes back the one there. Blocks, digs and builds go on the ground nearest the tap; a float goes where it's put. */
export function place(r: Rescue, skill: Skill | null, tx: number, ty: number) {
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  const x = Math.max(0, Math.min(COLS - 1, Math.round(tx)));
  const y = Math.max(0, Math.min(ROWS - 1, Math.round(ty)));
  const near = r.marks
    .map((m, i) => ({ i, d: Math.abs(m.x - x) + Math.abs(m.y - y) }))
    .filter(({ i }) => Math.abs(r.marks[i].x - x) <= REACH.x && Math.abs(r.marks[i].y - y) <= REACH.y)
    .sort((a, b) => a.d - b.d)[0];
  if (near) {
    const [m] = r.marks.splice(near.i, 1);
    r.skills[m.skill] = (r.skills[m.skill] ?? 0) + 1;
    return true;
  }
  if (!skill || (r.skills[skill] ?? 0) <= 0) return false;
  let at = skill === 'float' && !solid(r, x, y) ? y : -1;
  // The nearest cell to stand in (air with ground under it), looking down first.
  for (let d = 0; at < 0 && d <= 6; d++) for (const yy of [y + d, y - d]) if (at < 0 && yy >= 0 && yy + 1 < ROWS && !solid(r, x, yy) && solid(r, x, yy + 1)) at = yy;
  if (at < 0) return false;
  r.marks.push({ skill, x, y: at });
  r.skills[skill] = (r.skills[skill] ?? 0) - 1;
  return true;
}

class WalkerRescue extends BoardsGame<Rescue, RescueState, RescueState> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'best', tickHz: TICK_HZ, hostEveryTicks: 2 });
  }

  protected newBoard() {
    return newRescue(this.puzzleIndex);
  }

  protected stepBoard(r: Rescue, _dt: number, roundMs: number) {
    return tickRescue(r, roundMs);
  }

  protected boardInput(r: Rescue, raw: unknown) {
    const input = raw as RescueInput;
    if (input?.type !== 'place' || (input.skill !== null && !SKILLS.includes(input.skill)) || this.phase !== 'play') return false;
    return place(r, input.skill, input.x, input.y);
  }

  /** Saved walkers, and a point for every second to spare if it's all done. */
  protected boardScore(r: Rescue) {
    return r.saved * SAVE_POINTS + (r.finishedAt !== null && r.saved > 0 ? Math.round((ROUND_MS - r.finishedAt) / 1000) : 0);
  }

  /** Tickets are for walkers saved, not the time. */
  protected ticketResult(r: Rescue) {
    return { score: r.saved, did: { amount: r.saved, of: 'walkers saved' } };
  }

  protected hostState(r: Rescue): RescueState {
    return {
      level: r.level,
      grid: r.grid.map((row) => row.join('')).join(''),
      walkers: r.walkers.filter((w) => w.doing !== 'saved' && w.doing !== 'dead').map(({ id, x, y, dir, doing, floater }) => ({ id, x, y, dir, doing, floater })),
      saved: r.saved,
      lost: r.lost,
      out: r.released,
      skills: r.skills,
      marks: r.marks,
    };
  }

  protected playerState(r: Rescue) {
    return this.hostState(r);
  }
}

export const walkerRescue: MiniGameDefinition = {
  info: WALKER_RESCUE,
  create: (ctx, _modeId, options) => new WalkerRescue(ctx, options.puzzles),
};
