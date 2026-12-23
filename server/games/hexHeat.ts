import {
  ACCEL,
  DEAD_ZONE,
  DOWN_MS,
  FRICTION,
  HEX_HEAT,
  HOP,
  LAYOUT,
  MAX_SPEED,
  PLAYER_R,
  ROUND_MS,
  SHOVE,
  SINK_DEPTH,
  TICK_HZ,
  TILE_COLORS,
  WAIT_MS,
  WORLD,
  callMs,
  hash,
  riseMs,
  sinkMs,
  tileAt,
  type HeatPhone,
  type HeatStage,
  type HeatWorld,
} from '../../shared/games/hexHeat';
import type { TiltInput } from '../../shared/games/tileTilt';
import { ArenaGame } from './arena';
import type { GameContext, MiniGameDefinition } from './MiniGame';

/** Falling onto something lower (units/s²), and hopping up onto something higher (units/s). */
const GRAVITY = 1_800;
const HOP_SPEED = 420;

export interface Roller {
  playerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  tilt: { x: number; y: number };
  in: boolean;
}

export interface Floor {
  seed: number;
  colors: number[];
  rollers: Roller[];
  calls: number;
  called: number;
  stage: HeatStage;
  /** When the current stage ends (ms into the round). */
  stageEndsAt: number;
  stageLength: number;
  /** How far the hexes that weren't called have sunk. */
  depth: number;
}

/** Where the colours go this round: one hex of each. */
export function colorFloor(seed: number) {
  const colors = TILE_COLORS.map((_, i) => i);
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(hash(seed, 100 + i) * (i + 1));
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }
  return colors;
}

/** The colour for call `n`, at random, but never the one just called: everyone has to move. */
export function nextCall(seed: number, n: number, last: number) {
  const others = TILE_COLORS.map((_, i) => i).filter((c) => c !== last);
  return others[Math.floor(hash(seed, 7 + n) * others.length)];
}

export function newFloor(seed: number, playerIds: string[]): Floor {
  const n = playerIds.length;
  return {
    seed,
    colors: colorFloor(seed),
    rollers: playerIds.map((playerId, i) => {
      const a = (i / n) * Math.PI * 2 + Math.PI / 4;
      const r = n > 4 ? 105 : n > 1 ? 80 : 0;
      return { playerId, x: WORLD / 2 + Math.cos(a) * r, y: WORLD / 2 + Math.sin(a) * r, z: 0, vx: 0, vy: 0, vz: 0, tilt: { x: 0, y: 0 }, in: true };
    }),
    calls: 0,
    called: nextCall(seed, 0, -1),
    stage: 'wait',
    stageEndsAt: WAIT_MS,
    stageLength: WAIT_MS,
    depth: 0,
  };
}

/** How high a tile's top is now (0, or below it once it's sinking). */
export function topOf(f: Floor, tile: number) {
  return f.colors[tile] === f.called ? 0 : -f.depth;
}

const NEXT: Record<HeatStage, HeatStage> = { wait: 'call', call: 'sink', sink: 'down', down: 'rise', rise: 'wait' };

function stageLength(stage: HeatStage, call: number) {
  return { wait: WAIT_MS, call: callMs(call), sink: sinkMs(call), down: DOWN_MS, rise: riseMs(call) }[stage];
}

/** Moves the calls and the floor on to `roundMs`. */
function moveFloor(f: Floor, roundMs: number) {
  while (roundMs >= f.stageEndsAt) {
    f.stage = NEXT[f.stage];
    if (f.stage === 'wait') {
      f.calls++;
      f.called = nextCall(f.seed, f.calls, f.called);
    }
    f.stageLength = stageLength(f.stage, f.calls);
    f.stageEndsAt += f.stageLength;
  }
  const done = 1 - (f.stageEndsAt - roundMs) / f.stageLength;
  f.depth = { wait: 0, call: 0, sink: SINK_DEPTH * done, down: SINK_DEPTH, rise: SINK_DEPTH * (1 - done) }[f.stage];
}

/** Moves everyone and the floor on to `roundMs`. Returns those who went in the lava. */
export function heatOn(f: Floor, dt: number, roundMs: number): string[] {
  moveFloor(f, roundMs);
  const dead = (v: number) => (Math.abs(v) < DEAD_ZONE ? 0 : v);
  const keep = Math.exp(-FRICTION * dt);
  const going = f.rollers.filter((r) => r.in);
  for (const r of going) {
    const [tx, ty] = [dead(r.tilt.x), dead(r.tilt.y)];
    const push = (ACCEL * dt) / Math.max(1, Math.hypot(tx, ty));
    r.vx = (r.vx + tx * push) * keep;
    r.vy = (r.vy + ty * push) * keep;
    const speed = Math.hypot(r.vx, r.vy);
    if (speed > MAX_SPEED) [r.vx, r.vy] = [(r.vx * MAX_SPEED) / speed, (r.vy * MAX_SPEED) / speed];
  }
  // Shoving: balls that meet push apart.
  for (let i = 0; i < going.length; i++) {
    for (let j = i + 1; j < going.length; j++) {
      const [a, b] = [going[i], going[j]];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      if (d >= PLAYER_R * 2 || Math.abs(a.z - b.z) > PLAYER_R) continue;
      const [nx, ny] = [(b.x - a.x) / d, (b.y - a.y) / d];
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      // Speeds only: where they go next is up to the floor, below.
      const push = (Math.max(0, closing) * (1 + SHOVE)) / 2 + (PLAYER_R * 2 - d) * 4;
      a.vx -= push * nx;
      a.vy -= push * ny;
      b.vx += push * nx;
      b.vy += push * ny;
    }
  }
  const out: string[] = [];
  const drown = (r: Roller) => {
    r.in = false;
    out.push(r.playerId);
  };
  for (const r of going) {
    const from = tileAt(LAYOUT, r.x, r.y);
    let [x, y] = [r.x + r.vx * dt, r.y + r.vy * dt];
    const to = tileAt(LAYOUT, x, y);
    // A hex too high to hop onto is a wall.
    if (to >= 0 && to !== from && topOf(f, to) - r.z > HOP) {
      const wall = LAYOUT.tiles[to];
      const here = from >= 0 ? LAYOUT.tiles[from] : { x: r.x, y: r.y };
      const d = Math.hypot(wall.x - here.x, wall.y - here.y) || 1;
      const [nx, ny] = [(wall.x - here.x) / d, (wall.y - here.y) / d];
      const into = r.vx * nx + r.vy * ny;
      if (into > 0) [r.vx, r.vy] = [r.vx - into * nx * 1.4, r.vy - into * ny * 1.4];
      [x, y] = [r.x, r.y];
    }
    r.x = x;
    r.y = y;
    const tile = tileAt(LAYOUT, x, y);
    // Off the floor altogether.
    if (tile < 0) {
      drown(r);
      continue;
    }
    const top = topOf(f, tile);
    if (r.z < top) {
      r.z = Math.min(top, r.z + HOP_SPEED * dt);
      r.vz = 0;
    } else {
      r.vz -= GRAVITY * dt;
      r.z += r.vz * dt;
      if (r.z <= top) [r.z, r.vz] = [top, 0];
    }
    // Still on one that's under.
    if (f.stage === 'down' && f.colors[tile] !== f.called) drown(r);
  }
  return out;
}

class HexHeat extends ArenaGame<Floor, HeatWorld, HeatPhone> {
  constructor(ctx: GameContext, totalPuzzles: number) {
    super(ctx, totalPuzzles, { roundMs: ROUND_MS, scoring: 'survival', tickHz: TICK_HZ, hostEveryTicks: 2, lastOneStanding: true });
  }

  protected newWorld(seed: number, playerIds: string[]) {
    return newFloor(seed, playerIds);
  }

  protected stepWorld(f: Floor, dt: number, roundMs: number) {
    return heatOn(f, dt, roundMs);
  }

  protected worldInput(f: Floor, playerId: string, raw: unknown) {
    const input = raw as TiltInput;
    const r = f.rollers.find((o) => o.playerId === playerId);
    if (!r || input.type !== 'tilt' || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return false;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    r.tilt = { x: clamp(input.x), y: clamp(input.y) };
    return false;
  }

  protected hostState(f: Floor): HeatWorld {
    return {
      colors: f.colors,
      called: f.called,
      stage: f.stage,
      stageMs: Math.max(0, f.stageEndsAt - this.roundMs()),
      stageLength: f.stageLength,
      depth: Math.round(f.depth * 10) / 10,
      players: f.rollers.map((r) => ({
        playerId: r.playerId,
        color: this.ctx.players().find((p) => p.id === r.playerId)?.color ?? '#fff',
        x: Math.round(r.x * 10) / 10,
        y: Math.round(r.y * 10) / 10,
        z: Math.round(r.z * 10) / 10,
        vx: Math.round(r.vx),
        vy: Math.round(r.vy),
        in: r.in,
      })),
    };
  }

  protected playerState(f: Floor, playerId: string): HeatPhone {
    const r = f.rollers.find((o) => o.playerId === playerId);
    const tile = r ? tileAt(LAYOUT, r.x, r.y) : -1;
    return { called: f.called, stage: f.stage, safe: tile >= 0 && f.colors[tile] === f.called };
  }
}

export const hexHeat: MiniGameDefinition = {
  info: HEX_HEAT,
  create: (ctx, _modeId, options) => new HexHeat(ctx, options.puzzles),
};
