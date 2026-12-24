import type { Board, GambleView } from '../../../shared/tickets/gambles';
import type { ArenaHostView } from '../../../shared/arena';
import type { BoardView, BoardsHostView } from '../../../shared/boards';
import type { RoomState } from '../../../shared/protocol';
import type { VolleyBoardView, VolleyHostView } from '../../../shared/volleys';
import type { CritterProgress } from '../../../shared/critters';
import type { PuzzleState } from '../../../shared/physPuzzle';
import type { BarState } from '../../../shared/games/barDash';
import type { BeatState } from '../../../shared/games/powerBeat';
import type { BlackoutState } from '../../../shared/games/blackout';
import type { BlastWorld } from '../../../shared/games/blastGrid';
import type { BlockbustersHostView } from '../../../shared/games/blockbusters';
import type { BashBoardState } from '../../../shared/games/brickBash';
import type { BubbleBoardState } from '../../../shared/games/bubbleBrawl';
import type { RingWorld } from '../../../shared/games/bumpRing';
import type { SiegeView } from '../../../shared/games/castleSiege';
import type { CaveBoardState } from '../../../shared/games/caveFlyer';
import type { CrewHostView } from '../../../shared/games/clueCrew';
import type { ConcentrationHostView } from '../../../shared/games/concentration';
import type { SpotState } from '../../../shared/games/crowdSpot';
import type { CurlHostView } from '../../../shared/games/curlUp';
import type { DetourState } from '../../../shared/games/detour';
import type { DodgeState } from '../../../shared/games/dodgeBox';
import type { FixBoardState } from '../../../shared/games/faceFix';
import type { GemBoardState } from '../../../shared/games/gemRush';
import type { GlideState } from '../../../shared/games/glideDrop';
import type { HeadState } from '../../../shared/games/headBall';
import { RING_GAP, type HelixBoardState } from '../../../shared/games/helixDrop';
import type { TowerState } from '../../../shared/games/idolTower';
import type { GuardWorld } from '../../../shared/games/keepGuard';
import type { MarbleState } from '../../../shared/games/marbleRally';
import type { MuncherState } from '../../../shared/games/mazeMuncher';
import type { TurnsView } from '../../../shared/games/mineTurns';
import type { MineState } from '../../../shared/games/minesweeper';
import type { MoonWorld } from '../../../shared/games/moonDrop';
import type { PegHostView } from '../../../shared/games/pegDrop';
import type { PickCoopHostView, PickHostView } from '../../../shared/games/pickEm';
import type { PipeState } from '../../../shared/games/pipeFlow';
import type { PopBoardState } from '../../../shared/games/popChain';
import type { HopState } from '../../../shared/games/roadHop';
import type { RockState } from '../../../shared/games/rockSolid';
import type { FuseState } from '../../../shared/games/shortFuse';
import type { HopBoardState } from '../../../shared/games/skyHop';
import type { JoustWorld } from '../../../shared/games/skyJoust';
import type { SnatchView } from '../../../shared/games/snatch';
import type { SnowBoardState } from '../../../shared/games/snowChase';
import type { StackState } from '../../../shared/games/stacker';
import type { TankWorld } from '../../../shared/games/tankYard';
import { SPIN_MS, TILE_MS, type NumbersHostView } from '../../../shared/games/numbersGame';
import type { ConundrumHostView } from '../../../shared/games/conundrum';
import type { LinksHostView } from '../../../shared/games/missingLinks';
import { AMOUNTS as CASE_AMOUNTS, type CaseHostView } from '../../../shared/games/caseClosed';
import type { RobotsHostView } from '../../../shared/games/noRobots';
import type { TossUpHostView } from '../../../shared/games/tossUp';
import type { TriviaHostView } from '../../../shared/games/trivia';
import type { TossWorld } from '../../../shared/games/tubToss';
import { WORLD_W as COURSE_W, type CrashWorld } from '../../../shared/games/crashCourse';
import type { TurnWorld } from '../../../shared/games/wrongTurn';
import { TABLE_L, type RumbleWorld } from '../../../shared/games/wumbleRumble';
import type { TwentyOneHostView } from '../../../shared/games/twentyOne';
import type { UnblockState } from '../../../shared/games/unblockCar';
import type { RescueState } from '../../../shared/games/walkerRescue';
import type { WindBoardState } from '../../../shared/games/windUp';
import type { WoochaHostView } from '../../../shared/games/woochaware';
import type { WordleHostView } from '../../../shared/games/wordleRace';
import { serverNow } from '../../clock';
import { sound, type Effect, type Play } from './effects';
import { duckMusic, playMusic, setHurry, stopMusic, type Style } from './music';

// What every game sounds like. The TV hears about a game as a run of views from the server, so this
// listens to those: each game says which changes from one view to the next make which sound, and the
// games themselves don't need to know. A game with nothing here still gets its music, the countdown,
// someone going out, points going up, answers locking in and the results.

/** The tune each game has (its name makes it its own). Games not listed get 'bounce'; null is for ones that bring their own music, or want none. */
const TUNES: Record<string, Style | null> = {
  'note-rush': null, 'power-beat': null, external: null,
  'wordle-race': 'quiz', 'toss-up': 'quiz', trivia: 'quiz', 'trivia-quest': 'quiz', 'pick-em': 'quiz', 'pick-em-coop': 'quiz', 'rack-attack': 'quiz', 'clue-crew': 'sneaky', concentration: 'puzzle', blockbusters: 'quiz', twentyOne: 'lobby', 'longest-word': 'quiz', 'numbers-game': 'quiz', conundrum: 'quiz', 'missing-links': 'quiz', 'case-closed': 'sneaky', 'no-robots': 'chase', gamble: 'sneaky',
  'peg-drop': 'drift', 'maze-race': 'chase', 'star-splat': 'sport', 'cave-flyer': 'arcade', stacker: 'arcade', 'tile-tilt': 'sport', 'tempest-run': 'chase', 'helix-drop': 'arcade', 'sky-hop': 'bounce', 'snow-chase': 'chase', 'road-hop': 'bounce',
  poppit: 'puzzle', 'unblock-car': 'puzzle', blackout: 'sneaky', 'short-fuse': 'battle', detour: 'chase', minesweeper: 'sneaky', 'pipe-flow': 'puzzle', 'light-trails': 'arcade', 'bump-ring': 'sport', 'hex-heat': 'battle', 'fruit-rush': 'bounce', 'tub-toss': 'sport', 'wumble-rumble': 'bounce', 'crash-course': 'chase', 'wrong-turn': 'sneaky',
  'sky-joust': 'battle', 'keep-guard': 'battle', 'blast-grid': 'battle', 'tank-yard': 'battle', 'bubble-brawl': 'bounce', 'gem-rush': 'puzzle', 'brick-bash': 'arcade', 'castle-crush': 'battle', 'strike-zone': 'sport', 'curl-up': 'lobby', 'idol-tower': 'sneaky', 'ink-run': 'puzzle', 'gizmo-goal': 'puzzle',
  snatch: 'sneaky', 'rock-solid': 'bounce', 'flag-signal': 'dance', 'wind-up': 'bounce', 'pop-chain': 'drift', 'head-ball': 'sport', 'moon-drop': 'drift', 'dodge-box': 'chase', 'bar-dash': 'dance', 'ball-count': 'sneaky', 'crowd-spot': 'sneaky', 'face-fix': 'lobby', 'sketch-it': 'lobby', 'glide-drop': 'drift', 'marble-rally': 'arcade', 'maze-muncher': 'arcade', 'walker-rescue': 'puzzle', 'castle-siege': 'battle', woochaware: 'dance',
  'two-doors': 'puzzle', 'picky-eater': 'lobby', 'seating-chart': 'puzzle', lookalikes: 'sneaky', 'room-sort': 'puzzle', 'line-up': 'sneaky', 'lens-lab': 'drift', switchback: 'puzzle', 'stepping-stones': 'drift',
};

// ---- Listening to views -----------------------------------------------------------------------

/** What the games' views have in common, where they have it. */
interface AnyView {
  phase: string;
  msLeft?: number;
  puzzleNumber?: number;
  players?: Record<string, unknown>[];
  boards?: { endedAtMs?: number | null; boardScore: number; locked?: boolean; playerId: string }[];
}

type Hear = (was: any, now: any) => void;
type Ears<S> = (was: S, now: S, say: (name: Effect, play?: Play) => void, board: BoardView<S>) => void;

/** For a side-by-side boards game: hears each board, from its side of the TV and a touch higher or lower than its neighbours. */
const boards =
  <S>(hear: Ears<S>): Hear =>
  (was: BoardsHostView<S, unknown>, now: BoardsHostView<S, unknown>) => {
    if (now.phase !== 'play') return;
    now.boards.forEach((b, i) => {
      const before = was.boards.find((o) => o.playerId === b.playerId);
      if (before) hear(before.state, b.state, saying(i, now.boards.length), b);
    });
  };
/** For a volleys game: hears each board, whatever the phase. */
const volley =
  <S>(hear: (was: S, now: S, say: (name: Effect, play?: Play) => void) => void): Hear =>
  (was: VolleyHostView<S, unknown>, now: VolleyHostView<S, unknown>) =>
    now.boards.forEach((b: VolleyBoardView<S>, i) => {
      const before = was.boards.find((o) => o.playerId === b.playerId);
      if (before) hear(before.state, b.state, saying(i, now.boards.length));
    });
/** For a shared arena: hears its world. */
const arena =
  <W>(hear: (was: W, now: W) => void): Hear =>
  (was: ArenaHostView<W>, now: ArenaHostView<W>) => {
    if (now.phase === 'play') hear(was.world, now.world);
  };
const view = <V>(hear: (was: V, now: V) => void): Hear => hear;

const saying =
  (i: number, n: number) =>
  (name: Effect, play: Play = {}) => {
    const across = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
    sound(name, { pan: across * 0.6, v: (play.v ?? 1) * (n > 4 ? 0.75 : 0.9), k: (play.k ?? 1) * (1 + across * 0.08), after: play.after });
  };
/** From where something is across a world this wide. */
const from = (x: number, width: number): Play => ({ pan: (x / width) * 1.4 - 0.7 });
const count = (s: string, ch: string) => s.split(ch).length - 1;
const standing = (s: string) => s.length - count(s, '.') - count(s, ' ');
const rise = (n: number, step = 0.06, most = 1.6) => Math.min(most, 1 + n * step);

/** Someone's answer to a buzz has gone in (see shared/everyoneAnswers.ts), right or not. */
function replies(w: { players: { reply: string | null }[] }, n: { phase: string; players: { reply: string | null }[] }) {
  n.players.forEach((p, i) => n.phase === 'buzzed' && p.reply === 'answered' && w.players[i]?.reply !== 'answered' && sound('lock'));
}

const GAMES: Record<string, Hear> = {
  // Side by side
  'sky-hop': boards<HopBoardState>((w, n, say) => {
    if (w.vy <= 0 && n.vy > 0 && !n.falling) say(n.vy > 1500 ? 'boing' : 'hop', { v: 0.8 });
    if (n.falling && !w.falling) say('whistle');
  }),
  'snow-chase': boards<SnowBoardState>((w, n, say) => {
    if (n.crashed && !w.crashed) say('crunch');
    if (n.gates > w.gates) say('ding', { v: 0.7 });
    if (n.beastBehind !== null && w.beastBehind === null) say('roar');
  }),
  'road-hop': boards<HopState>((w, n, say) => {
    if (n.hit && !w.hit) say('splat');
    else if (!n.hit && (n.row !== w.row || Math.abs(n.x - w.x) > 60)) say('hop', { v: 0.7 });
  }),
  'cave-flyer': boards<CaveBoardState>((w, n, say) => n.holding && !w.holding && say('puff')),
  stacker: boards<StackState>((w, n, say) => n.rows.length > w.rows.length && say('thunk', { k: rise(n.rows.length, 0.04, 2.4) })),
  'helix-drop': boards<HelixBoardState>((w, n, say) => {
    if (n.fire && !w.fire) say('boost');
    if (n.respawning && !w.respawning) say('splat');
    else if (Math.floor(n.depth / RING_GAP) > Math.floor(w.depth / RING_GAP)) say('drip', { k: 0.8 });
  }),
  poppit: boards<{ score: number; popped: { n: number } | null }>((w, n, say) => {
    if (n.score > w.score) for (let i = 0; i < Math.min(5, n.popped?.n ?? 1); i++) say('pop', { after: i * 60, k: 1 + i * 0.12 });
  }),
  minesweeper: boards<MineState>((w, n, say) => {
    if (n.booms > w.booms) say('boom');
    else if (n.uncovered > w.uncovered) say(n.uncovered - w.uncovered > 4 ? 'whoosh' : 'tick');
  }),
  'pipe-flow': boards<PipeState>((w, n, say) => {
    if (n.filled.length > w.filled.length) say('drip', { v: 0.7 });
    if (n.queue[0] !== w.queue[0] && n.filled.length >= w.filled.length) say('thunk', { v: 0.7 });
  }),
  'brick-bash': boards<BashBoardState>((w, n, say) => {
    if (n.smashed > w.smashed) say('brick', { k: rise(n.smashed % 10, 0.03) });
    if (n.incoming > w.incoming) say('wrong', { v: 0.6 });
    if (!n.ball && w.ball) say('whistle', { v: 0.7 });
  }),
  'gem-rush': boards<GemBoardState>((w, n, say) => {
    if (n.score > w.score) say('gem', { k: rise((n.score - w.score) / 60, 0.08, 1.8) });
    if (n.stonesSent > w.stonesSent) say('thud');
  }),
  'bubble-brawl': boards<BubbleBoardState>((w, n, say) => {
    if (n.burstId !== w.burstId) for (let i = 0; i < Math.min(6, Math.ceil(n.burst.length / 3)); i++) say('pop', { after: i * 60, k: 1 + i * 0.1 });
    if (n.shot && !w.shot) say('launch', { v: 0.7 });
    if (!n.shot && w.shot && n.burstId === w.burstId) say('thunk', { v: 0.5 });
  }),
  blackout: boards<BlackoutState>((w, n, say) => {
    if (n.building > w.building) say('powerup');
    else if (n.taps > w.taps) say('tick', { k: 0.7, v: 1.5 });
  }),
  'short-fuse': boards<FuseState>((w, n, say) => {
    if (n.bang !== null && w.bang === null) say('boom');
    else if (n.w + n.b > w.w + w.b) say('lock');
  }),
  detour: boards<DetourState>((w, n, say) => {
    if (n.home > w.home || n.delivered > w.delivered) say('ding');
    if (n.lost && !w.lost) say('crunch');
    if (n.links.length > w.links.length && n.stage === w.stage) say('thunk');
  }),
  'unblock-car': boards<UnblockState>((w, n, say) => {
    if (n.solved > w.solved) say('right');
    else if (n.moves > w.moves) say('slide');
  }),
  'idol-tower': boards<TowerState>((w, n, say) => {
    if (n.moveId === w.moveId) return;
    say('thunk');
    if (n.fell) say('crash', { after: 700 });
  }),
  'ink-run': boards<PuzzleState>((w, n, say) => heard(w, n, say)),
  'gizmo-goal': boards<PuzzleState>((w, n, say) => heard(w, n, say)),
  'marble-rally': boards<MarbleState>((w, n, say) => {
    if (n.checkpoints > w.checkpoints) say('ding');
    if (n.falling > 0 && w.falling <= 0) say('whistle');
  }),
  'maze-muncher': boards<MuncherState>((w, n, say, b) => {
    if (n.lives < w.lives) return say('out', { v: 0.8 });
    if (n.scaredMs > w.scaredMs + 500) say('powerup');
    else if (n.ghosts.length <= w.ghosts.length && n.ghosts.filter((g) => g.scared).length < w.ghosts.filter((g) => g.scared).length && n.scaredMs > 200) say('gobble');
    else if (count(n.dots, ' ') > count(w.dots, ' ') && b.endedAtMs === null) say('chomp');
    if (n.incoming > w.incoming) say('buzzer', { v: 0.5 });
  }),
  'walker-rescue': boards<RescueState>((w, n, say) => {
    if (n.level !== w.level) return say('whoosh');
    if (n.saved > w.saved) say('ding', { k: rise(n.saved) });
    if (n.lost > w.lost) say('out', { v: 0.5, k: 1.5 });
    if (n.marks.length > w.marks.length) say('lock');
  }),
  'glide-drop': boards<GlideState>((w, n, say) => {
    if (n.status === 'landed' && w.status !== 'landed') say(n.last ? (n.last >= 100 ? 'fanfare' : 'right') : 'splash');
    else if (n.open !== w.open) say('flap');
    else if (n.status === 'flying' && w.status !== 'flying') say('launch');
  }),
  'head-ball': boards<HeadState>((w, n, say) => {
    if (n.stunMs > w.stunMs) say('clang');
    else if (n.bonks > w.bonks) say('bonk');
  }),
  'rock-solid': boards<RockState>((w, n, say) => {
    if (n.hits > w.hits) say('splat');
    else if (n.blocked > w.blocked) say('clack');
    if (n.hard && !w.hard) say('stone');
  }),
  'bar-dash': boards<BarState>((w, n, say) => {
    if (n.oops > w.oops) say('glass');
    if (n.served > w.served) say('ding', { v: 0.8 });
    else if (n.drinks.length > w.drinks.length) say('slide');
    if (n.glasses.length < w.glasses.length && n.oops === w.oops) say('clack', { v: 0.6, k: 1.4 });
  }),
  'dodge-box': boards<DodgeState>((w, n, say) => {
    if (n.level > w.level) say('powerup');
    else if (n.deathId > w.deathId) say('splat');
    else if (n.coins.length > w.coins.length) say('coin');
  }),
  'flag-signal': boards<{ raised: string | null; open: boolean }>((w, n, say) => {
    if (n.raised && !w.raised) say('flap', { k: 1.3 });
  }),
  'power-beat': boards<BeatState>((w, n, say) => {
    if (n.judgedId === w.judgedId) return;
    if (n.judged === 'overload') say('zap');
    else if (n.streak && n.streak % 8 === 0) say('sparkle', { v: 0.8 });
  }),

  // All in one arena
  'light-trails': arena<{ riders: { boost?: string }[] }>((w, n) => n.riders.forEach((r, i) => r.boost === 'on' && w.riders[i]?.boost === 'ready' && sound('boost'))),
  'bump-ring': arena<RingWorld>((w, n) => {
    // A knock: two of them all at once going another way.
    const knocked = n.balls.filter((b, i) => w.balls[i] && Math.hypot(b.vx - w.balls[i].vx, b.vy - w.balls[i].vy) > 170);
    if (knocked.length > 1) sound('bonk', { k: 0.75 });
  }),
  'tub-toss': arena<TossWorld>((w, n) => {
    const heardAlready = new Set(w.events.map((e) => e.id));
    for (const e of n.events) if (!heardAlready.has(e.id)) sound(({ in: 'splash', tip: 'crash', clack: 'clack' } as const)[e.kind]);
    if (n.balls.some((b) => !w.balls.some((o) => o.id === b.id))) sound('launch');
  }),
  'wrong-turn': arena<TurnWorld>((w, n) => {
    n.runners.forEach((r, i) => {
      const was = w.runners[i];
      if (!was) return;
      if (r.doing === 'caught' && was.doing !== 'caught') {
        // Each monster has its own voice.
        sound('roar', { k: 0.75 + ((r.monster ?? '').length % 5) * 0.16 });
        sound('bonk', { after: 180, v: 0.7 });
      }
      if (r.doing !== 'caught' && was.doing === 'caught') sound('whoosh', { v: 0.8, k: 0.8 });
      if (r.outMs !== null && was.outMs === null) sound('fanfare');
      // (Only once they're further than they've been, so it can't tell anyone they've gone the right way.)
      else if (r.best > was.best && r.outMs === null) sound('ding', { k: 0.9 + r.best * 0.12, v: 0.7, after: 900 });
    });
    if (n.lastCallMs !== null && w.lastCallMs !== null && Math.ceil(n.lastCallMs / 1000) < Math.ceil(w.lastCallMs / 1000) && n.lastCallMs < 5_500) sound('beep', { v: 0.6 });
  }),
  'crash-course': arena<CrashWorld>((w, n) => {
    if (n.crashes > w.crashes) {
      sound('boom', from(n.crashAt?.x ?? COURSE_W / 2, COURSE_W));
      sound('crash', { after: 90, v: 0.8 });
    }
    // Each player's dots climb a scale, so a good run sounds like one. Shared ones ring.
    n.cars.forEach((c, i) => {
      const was = w.cars[i];
      if (!was) return;
      if (c.score > was.score) sound(c.score - was.score > 1 ? 'coin' : 'chomp', { ...from(c.x, COURSE_W), k: (i ? 1.25 : 1) + (c.score % 12) * 0.04, v: 0.7 });
      if (c.gas && !was.gas && !c.wrecked) sound('boost', { ...from(c.x, COURSE_W), v: 0.4 });
    });
    if (n.switches > w.switches) sound('slide', { v: 0.8, k: 1.2 });
    if (n.refills > w.refills) sound('sparkle', { v: 0.9 });
  }),
  'wumble-rumble': arena<RumbleWorld>((w, n) => {
    // The Wumble's end is on the left of the TV, the robot's on the right.
    if (n.hits > w.hits) sound(n.hitAt?.y ? 'clang' : 'splat', from(n.hitAt?.y ?? 0, TABLE_L));
    if (n.clacks > w.clacks) sound('clack', from(n.clackAt?.y ?? 0, TABLE_L));
    n.fighters.forEach((f, i) => {
      const was = w.fighters[i]?.doing;
      if (f.doing === 'lift' && was !== 'lift') sound('hop', { ...from(i * TABLE_L, TABLE_L), v: 0.6 });
    });
    n.balls.forEach((b) => {
      const was = w.balls[b.id]?.at;
      if (b.at === 'roll' && was !== 'roll') sound('slide', { ...from(b.y, TABLE_L), k: 0.8 });
      else if (b.at === 'rest' && was === 'roll') sound('thunk', { ...from(b.y, TABLE_L), v: 0.35, k: 1.5 });
    });
  }),
  'sky-joust': arena<JoustWorld>((w, n) => {
    if (n.bounces > w.bounces) sound('clang');
    n.riders.forEach((r, i) => {
      const was = w.riders[i];
      if (!was) return;
      if (r.down && !was.down) sound('splat', from(r.x, 1600));
      else if (r.flaps > was.flaps) sound('flap', { ...from(r.x, 1600), k: 1 + i * 0.05, v: 0.8 });
    });
  }),
  'keep-guard': arena<GuardWorld>((w, n) => {
    n.keeps.forEach((k, i) => {
      const was = w.keeps[i];
      if (!was) return;
      if (was.alive && !k.alive) sound('crash');
      else if (count(k.bricks, '1') < count(was.bricks, '1')) sound('brick');
    });
    if (n.bats > w.bats) sound('bonk', { k: 1.3, v: 0.8 });
    else if (n.bounces > w.bounces) sound('clack', { v: 0.35, k: 0.8 });
    if (n.balls.length > w.balls.length) sound('launch');
    n.balls.forEach((b) => b.hot && !w.balls.find((o) => o.id === b.id)?.hot && sound('lock'));
  }),
  'blast-grid': arena<BlastWorld>((w, n) => {
    if (n.flames.some((f) => !w.flames.includes(f)) && n.flames.length > w.flames.length) sound('boom', { v: 0.8 });
    if (n.bombs.some((b) => !w.bombs.some((o) => o.id === b.id))) sound('thunk');
    // A power-up gone with nothing burning on it: somebody has it.
    for (let i = 0; i < n.cells.length; i++) if ('bfs'.includes(w.cells[i]) && n.cells[i] === '.' && !n.flames.includes(i)) sound('powerup');
  }),
  'tank-yard': arena<TankWorld>((w, n) => {
    // (Its Gravity mode is another game to the TV: see tankGravity below.)
    if (n.shells.some((s) => !w.shells.some((o) => o.id === s.id))) sound('shot');
    n.tanks.forEach((t, i) => t.hits > (w.tanks[i]?.hits ?? 0) && sound('crash', { v: 0.8 }));
    if (n.bursts.length > w.bursts.length) sound('thud');
  }),
  'moon-drop': arena<MoonWorld>((w, n) =>
    n.landers.forEach((l, i) => {
      const was = w.landers[i];
      if (!was) return;
      if (l.status !== was.status) sound(l.status === 'landed' ? 'right' : l.status === 'crashed' ? 'boom' : 'whoosh');
      else if (l.thrusting && !was.thrusting) sound('puff', { v: 0.8 });
    }),
  ),

  // Everyone shoots at once
  'pop-chain': volley<PopBoardState>((w, n, say) => {
    if (n.chain && !w.chain) {
      // (When each dot popped, against when the tap did; -1 never did.)
      const pops = n.chain.popped.filter((t) => t >= 0).sort((a, b) => a - b);
      say('launch');
      pops.slice(0, 30).forEach((t, i) => say('pop', { after: t - n.chain!.blasts[2], k: rise(i, 0.05, 2.4) }));
    } else if (n.tapped && !w.tapped) say('lock');
  }),
  'wind-up': volley<WindBoardState>((w, n, say) => {
    if (n.energy > w.energy && !n.walking) say('crank', { k: rise(n.energy / 40, 0.08) });
  }),
  'face-fix': volley<FixBoardState>((w, n, say) => {
    if (n.match !== null && w.match === null) say(n.match >= 100 ? 'fanfare' : n.match >= 80 ? 'right' : 'boing');
  }),
  'crowd-spot': boards<SpotState>((w, n, say, b) => {
    if (n.found > w.found) say('right');
    // Only a wrong tap takes time off what the clock started with (going out has a sound of its own).
    else if (n.left < w.left && b.endedAtMs === null) say('dud');
  }),

  // Taking turns, and the rest
  'curl-up': view<CurlHostView>((w, n) => {
    if (n.phase === 'slide' && w.phase === 'aim') sound('whoosh', { v: 0.6, k: 0.6 });
    for (const k of n.knocks) if (!w.knocks.some((o) => o.id === k.id)) sound('clack', { v: 0.4 + k.hard * 0.8, k: 0.6 });
  }),
  'castle-siege': view<SiegeView>((w, n) => {
    if (n.shells.length > w.shells.length) sound('shot');
    if (n.shells.length < w.shells.length) sound('crash', { v: 0.6 });
    if (standing(n.walls) > standing(w.walls)) sound('thunk');
    if (n.cannons.length > w.cannons.length) sound('stone');
  }),
  snatch: view<SnatchView>((w, n) => {
    if (n.grab !== w.grab || w.phase !== n.phase) {
      const inMs = n.revealAt - serverNow();
      if (n.phase === 'grab' && inMs > -50) sound(n.kind === 'trap' ? 'zap' : 'ding', { after: Math.max(0, inMs) });
    }
    if (n.phase === 'won' && w.phase === 'grab') sound(n.winner ? 'gobble' : 'whoosh');
  }),
  'peg-drop': view<PegHostView>((w, n) => {
    if (n.phase !== 'shot' || w.phase === 'shot' || !n.shot) return;
    sound('launch');
    n.shot.hits.forEach((h, i) => sound('clack', { after: h.t * 1000, k: rise(i, 0.035, 2.4), v: 0.8 }));
    if (n.shot.caught) sound('gobble', { after: n.shot.endT * 1000 });
    if (n.shot.clearT !== null) sound('fanfare', { after: n.shot.clearT * 1000 });
  }),
  'star-splat': view<{ players: { stars: number; ballsLeft: number }[] }>((w, n) =>
    n.players.forEach((p, i) => {
      const was = w.players[i];
      if (was && p.stars > was.stars) sound('sparkle');
      else if (was && p.ballsLeft < was.ballsLeft) sound('splat');
    }),
  ),
  'maze-race': view<{ players: { place: number | null }[] }>((w, n) => n.players.forEach((p, i) => p.place !== null && w.players[i]?.place === null && sound('right'))),
  'sketch-it': view<{ phase: string; turn: number; word: string; players: { gotIt: number | null }[] }>((w, n) => {
    if (n.turn === w.turn) n.players.forEach((p, i) => p.gotIt !== null && w.players[i]?.gotIt === null && sound('right'));
    if (n.phase === 'draw' && n.word !== w.word && n.turn === w.turn) sound('sparkle');
  }),
  'wordle-race': view<WordleHostView>((w, n) =>
    n.players.forEach((p, i) => {
      const was = w.players[i];
      if (!was || p.rows.length <= was.rows.length) return;
      if (p.solved) return sound('right');
      const row = p.rows[p.rows.length - 1];
      row.forEach((r, k) => sound(r === 'correct' ? 'point' : 'tick', { after: k * 90, v: 0.7 }));
    }),
  ),
  'toss-up': view<TossUpHostView>((w, n) => {
    const letters = (v: TossUpHostView) => v.lines.join('').replace(/[^A-Z]/g, '').length;
    if (n.phase === 'buzzed' && w.phase === 'revealing') sound('buzzer');
    else if (n.phase === 'revealing' && letters(n) > letters(w)) sound('drip', { v: 0.7 });
    replies(w, n);
    if (n.answers.length && !w.answers.length) sound(n.answers.some((a) => a.correct) ? 'right' : 'wrong');
  }),
  trivia: view<TriviaHostView>((w, n) => quizReveal(w, n)),
  'trivia-quest': view<TriviaHostView>((w, n) => quizReveal(w, n)),
  'pick-em': view<PickHostView>((w, n) => {
    if (n.phase === 'reveal' && w.phase !== 'reveal') sound(n.players.some((p) => p.right > 0) ? 'right' : 'wrong');
    n.players.forEach((p, i) => n.phase === 'answering' && p.found > (w.players[i]?.found ?? 0) && sound('point'));
  }),
  'pick-em-coop': view<PickCoopHostView>((w, n) => {
    const heardAlready = new Set(w.feed.map((e) => e.seq));
    for (const e of n.feed) if (!heardAlready.has(e.seq)) sound(e.result === 'right' ? 'right' : e.result === 'wrong' ? 'wrong' : 'dud');
  }),
  'longest-word': view<{ letters: string[] }>((w, n) => n.letters.length > w.letters.length && sound('card')),
  'numbers-game': view<NumbersHostView>((w, n) => {
    if (n.phase === 'deal' && w.phase !== 'deal') {
      n.tiles.forEach((_, i) => sound('card', { after: i * TILE_MS }));
      // The target spins fast, then slower, and stops.
      for (let t = 0, gap = 70; t < SPIN_MS - 60; t += gap, gap *= 1.05) sound('tick', { after: n.tiles.length * TILE_MS + t, v: 0.8 });
    }
    if (n.phase === 'solve' && w.phase !== 'solve') sound('go', { v: 0.8 });
    n.players.forEach((p, i) => n.phase === 'solve' && p.locked && !w.players[i]?.locked && sound('lock'));
    if (n.phase === 'reveal' && w.phase !== 'reveal') sound(n.players.some((p) => p.points > 0) ? 'right' : 'wrong');
  }),
  'missing-links': view<LinksHostView>((w, n) => {
    if (n.phase === 'guess' && w.phase !== 'guess') sound('card');
    if (n.phase === 'result' && w.phase !== 'result') {
      sound(n.correct ? 'right' : 'wrong');
      if (n.correct) sound('clang', { after: 220, v: 0.6 });
    }
    if (n.phase === 'chainEnd' && w.phase !== 'chainEnd') sound('fanfare');
  }),
  'case-closed': view<CaseHostView>((w, n) => {
    if (n.ours && !w.ours) sound('lock');
    n.players.forEach((p, i) => p.answered && !w.players[i]?.answered && (n.phase === 'offer' || n.phase === 'swap') && sound('lock'));
    if (n.phase === w.phase) return;
    if (n.phase === 'opening') {
      sound('whoosh');
      for (let i = 0; i < 6; i++) sound('tick', { after: 560 + i * 95, k: 0.7 + i * 0.05 });
    }
    if (n.phase === 'opened') {
      sound('clack');
      // One of the big ones going hurts; a small one is a relief.
      const at = CASE_AMOUNTS.indexOf(n.opened[n.opened.length - 1].cents);
      sound(at >= 20 ? 'wrong' : at >= 13 ? 'dud' : 'ding', { after: 120 });
    }
    if (n.phase === 'call') for (const ring of [0, 850, 1700]) for (let i = 0; i < 8; i++) sound('hurry', { after: ring + i * 55, k: i % 2 ? 1 : 1.25 });
    if (n.phase === 'offer') sound('coin');
    if (n.phase === 'swap') sound('sparkle');
    if (n.phase === 'decided') {
      if (n.players.some((p) => p.choice === 'deal')) [0, 130, 260].forEach((after) => sound('coin', { after }));
      else sound('thunk');
    }
    if (n.phase === 'final') sound('tally');
    if (n.phase === 'reveal') sound('fanfare');
  }),
  conundrum: view<ConundrumHostView>((w, n) => {
    if (n.phase === 'solve' && w.phase === 'ready') sound('whoosh');
    if (n.phase === 'buzzed' && w.phase !== 'buzzed') sound('buzzer');
    replies(w, n);
    if (n.answers.length && !w.answers.length) sound(n.answers.some((a) => a.correct) ? 'right' : 'wrong');
    else if (n.phase === 'reveal' && w.phase !== 'reveal') sound('dud');
  }),
  blockbusters: view<BlockbustersHostView>((w, n) => {
    if (n.buzzer && !w.buzzer) sound('buzzer');
    if (n.correct !== null && w.correct === null) sound(n.correct ? 'right' : 'wrong');
    if (n.phase === 'question' && w.phase === 'pick') sound('whoosh');
    if (n.phase === 'goldOffer' && w.phase !== 'goldOffer') sound('powerup');
    if (n.phase === 'goldRush' && w.phase === 'goldOffer') sound('go');
    if (!n.gold || !w.gold) return;
    if (n.gold.current !== null && w.gold.current === null) sound('goldPick');
    if (n.gold.last && n.gold.last.index !== w.gold.last?.index) sound(n.gold.last.right ? 'goldRight' : 'goldWrong');
    if (n.gold.result && !w.gold.result) sound(n.gold.result === 'won' ? 'goldWin' : 'goldLose', { after: n.gold.result === 'time' ? 0 : 350 });
  }),
  concentration: view<ConcentrationHostView>((w, n) =>
    n.players.forEach((p, i) => {
      const was = w.players[i];
      if (!was) return;
      if (p.pairsFound > was.pairsFound) sound('ding');
      else if (p.guesses > was.guesses) sound('card');
    }),
  ),
  'clue-crew': view<CrewHostView>((w, n) => {
    if (n.last && JSON.stringify(n.last) !== JSON.stringify(w.last)) sound(({ target: 'right', neutral: 'dud', trap: 'boom', stop: 'lock' } as const)[n.last.kind]);
    if (n.clue && !w.clue) sound('sparkle');
  }),
  // The Queen's gambles: the more there is to lose, the higher it all sounds.
  gamble: view<GambleView>((w, n) => {
    if (n.phase === 'over' && w.phase !== 'over') {
      if (n.paid === null || n.paid === n.bet) sound(n.paid === null ? 'dud' : 'coin');
      else if (n.paid >= n.bet! * 3) {
        sound('goldWin');
        sound('till', { after: 900 });
      } else if (n.paid > n.bet!) {
        sound('fanfare');
        sound('till', { after: 700 });
      } else if (n.paid) sound('coin');
      else {
        sound('goldLose');
        sound('robotLaugh', { after: 1_100 });
      }
      return;
    }
    if (n.phase === 'play' && w.phase === 'offer') return sound('stamp');
    const [a, b] = [w.board, n.board];
    if (!a || !b) return;
    const k = 0.8 + Math.min(1, Math.log2(Math.max(1, (n.worth?.tickets ?? 0) / Math.max(1, n.bet ?? 1))) / 4) * 0.7;
    gambled(a, b, k);
  }),
  // (The light ticks for itself, on the TV: see NoRobotsScene.)
  'no-robots': view<RobotsHostView>((w, n) => {
    if (n.phase !== w.phase || n.landings !== w.landings) {
      const l = n.landed;
      const up = 0.8 + Math.min(1, n.pile / 6000) * 0.6;
      if (n.phase === 'robot') {
        sound('buzzer');
        sound('crunch', { after: 650 });
      } else if (n.phase === 'sides') sound('lock');
      else if (n.phase === 'show' && l && n.landings !== w.landings) {
        if (l.is === 'points' && l.jackpot) sound('fanfare');
        else if (l.is === 'modifier') sound('sparkle');
        else if (l.is === 'double' || (l.is === 'points' && l.spin)) sound('powerup', { k: up });
        else sound('right', { k: up });
      } else if (n.phase === 'kept' && n.kept?.points) sound('till');
      else if (n.phase === 'ready') sound('whoosh', { v: 0.7 });
      else if (n.phase === 'result') sound(n.players.some((p) => p.bank) ? 'fanfare' : 'wrong');
    }
  }),
  twentyOne: view<TwentyOneHostView>((w, n) => {
    if (n.phase === 'dealing' && w.phase !== 'dealing') for (let i = 0; i < 4; i++) sound('card', { after: i * 130 });
    if (n.lastAction && n.lastAction.seq !== w.lastAction?.seq) sound(({ draw: 'card', hold: 'thud', bust: 'out', timeout: 'dud' } as const)[n.lastAction.kind]);
  }),
  woochaware: view<WoochaHostView>((w, n) => {
    if (n.phase === 'intro' && w.phase !== 'intro') sound(n.speedUp ? 'powerup' : 'whoosh');
    if (n.phase === 'play' && w.phase !== 'play') sound('go', { v: 0.7 });
    n.players.forEach((p, i) => p.result !== null && w.players[i]?.result === null && sound(p.result ? 'point' : 'dud'));
    if (n.phase === 'result' && w.phase !== 'result') sound(n.players.some((p) => p.result) ? 'right' : 'wrong');
  }),
};

/** Something happening in a gamble. `k` goes up with what's at stake. */
function gambled(w: Board, n: Board, k: number) {
  if (n.kind === 'money-cards' && w.kind === n.kind) {
    if (n.at > w.at) {
      sound('card');
      sound(n.last!.by > 0 ? 'right' : n.last!.by < 0 ? 'wrong' : 'ding', { k: n.last!.by > 0 ? k : 1, after: 260 });
    } else if (n.row[n.at] !== w.row[w.at]) sound('card');
  } else if (n.kind === 'robot-scratch' && w.kind === n.kind) {
    if (n.scratched.length === w.scratched.length) return;
    sound('slide');
    sound(n.times ? 'right' : 'buzzer', { k: n.times ? k : 1, after: 200 });
  } else if (n.kind === 'derby' && w.kind === n.kind) {
    if (n.picked !== w.picked) sound('shopBell');
    if (n.offer !== null && w.offer === null) sound('till');
    n.at.forEach((at, i) => at > w.at[i] && sound('hop', { k: 0.8 + at * 0.08, pan: at / 7 - 0.5 }));
  } else if (n.kind === 'big-wheel' && w.kind === n.kind) {
    if (n.spinning && !w.spinning) sound('whoosh');
    else if (!n.spinning && w.spinning) sound('lock');
  } else if (n.kind === 'curtains' && w.kind === n.kind) {
    if (n.picked !== w.picked || n.chosen !== w.chosen) sound('lock');
    if (n.opened !== w.opened) sound('whoosh');
  } else if (n.kind === 'cases' && w.kind === n.kind) {
    if (n.mine !== w.mine) sound('lock');
    const opened = n.open.findIndex((x, i) => x !== null && w.open[i] === null);
    if (opened >= 0) {
      sound('clack');
      sound(n.open[opened]! >= 1.5 ? 'wrong' : n.open[opened]! <= 0.5 ? 'point' : 'ding', { after: 180 });
    }
    if (n.offer !== null && w.offer === null) sound('till');
  } else if (n.kind === 'cards-21' && w.kind === n.kind) {
    if (n.mine.length > w.mine.length || n.queen.join() !== w.queen.join()) sound('card');
    if (n.total > 21 && w.total <= 21) sound('buzzer', { after: 250 });
  } else if (n.kind === 'dare' && w.kind === n.kind && n.picked !== w.picked) sound('stamp');
}

/** The ball-and-drawing puzzles: something settling, or the ball let go, and getting there. */
function heard(w: PuzzleState, n: PuzzleState, say: (name: Effect, play?: Play) => void) {
  if (n.level > w.level) say('powerup');
  if (n.moveId === w.moveId) return;
  say(n.runs > w.runs ? 'launch' : 'thunk');
  if (n.solved && !w.solved) say('right', { after: n.shot ? (n.shot.frames / n.shot.fps) * 1000 : 0 });
}

function quizReveal(w: TriviaHostView, n: TriviaHostView) {
  if (n.phase === 'question' && w.phase !== 'question') sound('whoosh', { v: 0.7 });
  if (n.phase === 'reveal' && w.phase !== 'reveal') sound(n.players.some((p) => p.correct) ? 'right' : 'wrong');
}

/** Games the TV shows as if they were another (`asGame`). */
const AS_GAMES: Record<string, Hear> = {
  'mine-turns': view<TurnsView>((w, n) => {
    if (n.taps > w.taps) sound(n.lastHit ? 'boom' : 'tick');
    else if (n.turn !== w.turn) sound('drip');
  }),
  'tank-gravity': volley<{ hp: number }>((w, n, say) => n.hp < w.hp && say('boom')),
};

// ---- What every game has ----------------------------------------------------------------------

const RESULTS = ['result', 'reveal', 'roundEnd', 'handEnd', 'boardEnd', 'stageEnd', 'solved', 'unsolved', 'score'];
/** A player's answer, word or vote being in, whatever the game calls it. */
const IN = ['answered', 'locked', 'submitted', 'voted', 'ready'] as const;

/** Someone going out or finishing, points going up, answers going in, shots flying, and the results. */
function everyGame(was: AnyView, now: AnyView, own: boolean) {
  const over = now.phase === 'gameEnd' || RESULTS.includes(now.phase);
  if (now.phase !== was.phase) {
    if (RESULTS.includes(now.phase) && (now.boards || now.players?.some((p) => 'place' in p))) sound('fanfare');
    if (now.phase === 'gameEnd') sound('tally', { after: 350 });
    if (now.phase === 'fly') shots(now as unknown as VolleyHostView<{ shot?: { fps: number; frames: number; tracks: { keys: number[] }[] } | null }>);
  }
  if (over) return;
  const boardsNow: { playerId: string; endedAtMs?: number | null; locked?: boolean; score: number }[] =
    now.boards?.map((b) => ({ ...b, score: b.boardScore })) ?? (now.players ?? []).filter((p) => 'endedAtMs' in p).map((p) => p as never);
  const boardsWas = was.boards?.map((b) => ({ ...b, score: b.boardScore })) ?? (was.players as typeof boardsNow | undefined) ?? [];
  for (const b of boardsNow) {
    const before = boardsWas.find((o) => o.playerId === b.playerId);
    if (!before) continue;
    if (b.endedAtMs != null && before.endedAtMs === null) sound('out');
    if (b.locked && !before.locked) sound('lock');
    if (!own && now.phase === 'play' && b.score > before.score) sound('point');
  }
  if (now.players && !now.boards) {
    now.players.forEach((p, i) => {
      const before = was.players?.[i];
      if (before) for (const key of IN) if (p[key] === true && before[key] === false) return sound('lock');
    });
    // The Wumble puzzles.
    if (now.players[0] && 'triesLeft' in now.players[0]) {
      (now.players as unknown as CritterProgress[]).forEach((p, i) => {
        const before = (was.players as unknown as CritterProgress[] | undefined)?.[i];
        if (!before) return;
        if (p.got > before.got) sound(p.done ? 'right' : 'ding');
        else if (p.lost > before.lost || p.triesLeft < before.triesLeft) sound('dud');
      });
    }
  }
}

/** Shots played back from their recordings: off they go, then a knock as each thing they reach first moves. */
function shots(v: VolleyHostView<{ shot?: { fps: number; frames: number; tracks: { keys: number[] }[] } | null }>) {
  let flying = false;
  v.boards.forEach((b, i) => {
    const shot = b.state.shot;
    if (!shot?.tracks) return;
    flying = true;
    const starts = shot.tracks.map((t) => t.keys[0] ?? 0).filter((f) => f > 2).sort((x, y) => x - y);
    if (!starts.length) return;
    const say = saying(i, v.boards.length);
    // The first knock's the big one; the rest are gathered up so it's a clatter and not a drone.
    const big = v.boards.length > 1 ? 0.8 : 1;
    say(currentGame === 'strike-zone' ? 'pins' : 'crash', { after: (starts[0] / shot.fps) * 1000, v: big * Math.min(1, 0.5 + starts.length * 0.06) });
    let last = starts[0];
    for (const f of starts) {
      if (f - last < shot.fps * 0.14) continue;
      last = f;
      say('thunk', { after: (f / shot.fps) * 1000, v: 0.6, k: 1.2 });
    }
  });
  if (flying) sound(currentGame === 'strike-zone' ? 'slide' : 'launch', { k: currentGame === 'strike-zone' ? 0.5 : 1 });
}

let lastView: AnyView | null = null;
let currentGame = '';
let hurryTimer = 0;

/** A new view from the game that's on. */
export function hearView(gameId: string, now: unknown) {
  const v = now as (AnyView & { asGame?: string }) | null;
  if (!v?.phase) return;
  const was = lastView;
  lastView = v;
  if (!was || (was as { asGame?: string }).asGame !== v.asGame) return newPhase(v);
  // Between rounds there's a fresh board, which isn't something happening.
  const round = (o: AnyView) => o.puzzleNumber ?? 0;
  if (round(was) === round(v)) {
    // (A dare is the real game, sounds and all.)
    const own = (v.asGame ? (AS_GAMES[v.asGame] ?? (gameId === 'gamble' ? GAMES[v.asGame] : null)) : GAMES[gameId]) ?? null;
    try {
      own?.(was, v);
      everyGame(was, v, !!own);
    } catch (err) {
      // A sound's never worth stopping a game for.
      console.warn(`[sound] ${gameId}:`, err);
    }
  }
  if (was.phase !== v.phase || round(was) !== round(v)) newPhase(v);
}

/** The music goes quiet for the results, stops for the scores, and hurries up as a round runs out. */
function newPhase(v: AnyView) {
  duckMusic(RESULTS.includes(v.phase));
  if (v.phase === 'gameEnd') stopMusic();
  clearTimeout(hurryTimer);
  setHurry(false);
  const long = (v.msLeft ?? 0) > 25_000;
  if (long && ['play', 'race', 'playing', 'solve', 'goldRush'].includes(v.phase)) hurryTimer = window.setTimeout(() => setHurry(true), v.msLeft! - 10_000);
}

let lastRoom = '';

/** Where the evening's got to: its music, and a sound as each part starts. */
export function hearRoom(room: RoomState) {
  const key = `${room.phase}|${room.gameId ?? ''}|${room.session?.round ?? ''}`;
  if (key === lastRoom) return;
  const [phase] = lastRoom.split('|');
  lastRoom = key;
  if (room.phase === 'game' && room.gameId) {
    if (room.gameId !== currentGame || phase !== 'game') {
      currentGame = room.gameId;
      lastView = null;
      const style = TUNES[currentGame] === undefined ? 'bounce' : TUNES[currentGame];
      if (style) playMusic(currentGame, style);
      else stopMusic();
      duckMusic(false);
      sound('whoosh');
    }
    return;
  }
  clearTimeout(hurryTimer);
  lastView = null;
  currentGame = '';
  if (room.phase === 'spinning') stopMusic();
  else if (room.phase === 'results') {
    playMusic('results', 'dance');
    sound('fanfare');
  } else playMusic(room.phase === 'standings' ? 'standings' : 'lobby', 'lobby');
  duckMusic(false);
}

/** Which tune a game has, for anything that wants to play it by itself. */
export const styleOf = (gameId: string): Style => TUNES[gameId] ?? 'bounce';
export const TUNED_GAMES = Object.keys(TUNES).filter((id) => TUNES[id]);
