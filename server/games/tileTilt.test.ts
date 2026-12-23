import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { FRAME, GRID, ROUND_MS, SHELL_R, TICK_HZ, TILE, rollShell, type TiltHostView } from '../../shared/games/tileTilt';
import type { PlayerInfo } from '../../shared/protocol';
import { READY_MS } from './boards';
import type { GameContext, MiniGame } from './MiniGame';
import { newFrame, stepFrame, tileTilt, type Frame } from './tileTilt';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

/** A player who heads for the nearest face-down panel, easing off as they get there. */
function steerToNearest(f: Frame) {
  let best = -1;
  let bestD = Infinity;
  const centre = (i: number) => ({ x: FRAME.x + ((i % GRID) + 0.5) * TILE, y: FRAME.y + (Math.floor(i / GRID) + 0.5) * TILE });
  f.flipped.forEach((up, i) => {
    if (up) return;
    const c = centre(i);
    const d = Math.hypot(c.x - f.shell.x, c.y - f.shell.y);
    if (d < bestD) [best, bestD] = [i, d];
  });
  const c = centre(best);
  const d = Math.max(60, bestD);
  return { x: (c.x - f.shell.x) / d, y: (c.y - f.shell.y) / d };
}

describe('Tile Tilt', () => {
  it('the frame tips after the phone, the shell slides faster the farther it is tipped, and its sides hold it in', () => {
    const slide = (x: number, ticks: number) => {
      const s = { x: 500, y: 500, tipX: 0, tipY: 0 };
      for (let i = 0; i < ticks; i++) rollShell(s, { x, y: 0 }, 1 / TICK_HZ);
      return s;
    };
    assert.ok(slide(1, 3).tipX < 0.5, 'it takes a moment to tip');
    assert.ok(slide(1, 20).x - 500 > (slide(0.4, 20).x - 500) * 1.5);
    const end = slide(1, 90);
    assert.equal(end.x, FRAME.x + FRAME.size - SHELL_R, 'resting against the right side');
    assert.equal(end.y, 500);
    // A hand's tremble doesn't move it.
    assert.equal(slide(0.03, 90).x, 500);
  });

  it('flips the panels the shell passes over; a careful player clears the frame well inside the round', () => {
    const f = newFrame();
    assert.equal(f.count, 1, 'the panel it starts on');
    let done = false;
    let ms = 0;
    for (; ms < ROUND_MS && !done; ms += 1000 / TICK_HZ) {
      f.tilt = steerToNearest(f);
      done = stepFrame(f, 1 / TICK_HZ);
    }
    assert.ok(done, `only ${f.count} flipped`);
    assert.ok(ms < 22_000, `took ${ms / 1000}s`);
  });

  it('finishing first scores the most; unfinished frames score for how much they flipped', () => {
    const room: PlayerInfo[] = ['A', 'B'].map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
    let host = {} as TiltHostView;
    const ctx: GameContext = {
      players: () => room,
      sendHost: (v) => (host = v as TiltHostView),
      sendPlayer: () => {},
      addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
      finish: () => {},
      showingQuestion: () => {},
    };
    const game = tileTilt.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    assert.equal(host.round.picture.length > 0, true);
    mock.timers.tick(READY_MS);
    // A steers well; B just tips one way and leaves it.
    const frames = (game as unknown as { entries: Map<string, { board: Frame }> }).entries;
    const a = frames.get('p0')!.board;
    game.onInput('p1', { type: 'tilt', x: 1, y: 1 });
    for (let ms = 0; ms < ROUND_MS && host.phase === 'play'; ms += 100) {
      game.onInput('p0', { type: 'tilt', ...steerToNearest(a) });
      mock.timers.tick(100);
    }
    assert.equal(host.phase, 'result');
    const [boardA, boardB] = host.boards;
    assert.notEqual(boardA.endedAtMs, null, 'A finished');
    assert.equal(boardB.endedAtMs, null);
    assert.ok(boardA.points > 300 && boardB.points > 0 && boardB.points < 300, `${boardA.points} vs ${boardB.points}`);
    assert.deepEqual([boardA.place, boardB.place], [1, 2]);
  });
});
