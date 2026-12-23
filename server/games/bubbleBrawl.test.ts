import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { PlayerInfo } from '../../shared/protocol';
import { CLEAR_GARBAGE, DEAD_ROW, MATCH, MAX_AIM, SHOT_SPEED, TICK_HZ, ceilingEvery, cellCenter, flightOf, neighbours, packGrid, unpackGrid, type BubbleHostView } from '../../shared/games/bubbleBrawl';
import { READY_MS } from './boards';
import { aimAt, bubbleBrawl, fireShot, newBubbles, stepBubbles, type Bubbles } from './bubbleBrawl';
import { levelGrid, levelSize, loose } from './bubbleLevels';
import type { GameContext, MiniGame } from './MiniGame';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => {
  for (const g of running.splice(0)) g.dispose();
  mock.timers.reset();
});

/** An empty board, for setting up by hand. */
function empty(): Bubbles {
  const b = newBubbles(1);
  b.grid = b.grid.map((row) => row.map(() => -1));
  return b;
}

/** Runs a board until its shot lands; returns what dropped. */
function land(b: Bubbles, ms = 1000) {
  let dropped = 0;
  for (let i = 0; i < 90 && b.shot; i++) dropped += stepBubbles(b, ms).garbage;
  assert.equal(b.shot, null, 'landed');
  return dropped;
}

describe('Bubble Brawl', () => {
  it('everyone starts with the same cluster and the same bubbles coming', () => {
    const a = newBubbles(42);
    const b = newBubbles(42);
    assert.deepEqual(a.grid, b.grid);
    assert.deepEqual([a.current, a.next], [b.current, b.next]);
  });

  it('levels hang together, fit well above the line, start with something to pop, and get bigger', () => {
    for (const seed of [1, 42, 977, 123_456]) {
      for (let level = 1; level <= 16; level++) {
        const grid = levelGrid(seed, level, DEAD_ROW + 2);
        assert.deepEqual(grid, levelGrid(seed, level, DEAD_ROW + 2));
        const cells = grid.flatMap((row, r) => row.flatMap((c, i) => (c >= 0 ? [[r, i, c]] : [])));
        assert.ok(cells.length >= 14, `${seed}/${level}: ${cells.length}`);
        assert.ok(Math.max(...cells.map(([r]) => r)) < levelSize(level).rows);
        assert.equal(loose(grid).length, 0);
        assert.ok(new Set(cells.map(([, , c]) => c)).size <= levelSize(level).colors);
        // Pairs to add a third to.
        const pairs = cells.filter(([r, i, c]) => neighbours(r, i).some(([nr, ni]) => grid[nr]?.[ni] === c)).length;
        assert.ok(pairs >= cells.length / 3, `${seed}/${level}: ${pairs} of ${cells.length} have a match beside them`);
        assert.deepEqual(unpackGrid(packGrid(grid), grid.length), grid);
      }
    }
    assert.ok(levelSize(1).colors < levelSize(5).colors && levelSize(1).rows < levelSize(6).rows);
  });

  it('a shot goes exactly where the aiming line says, off the walls too', () => {
    for (let aim = -MAX_AIM; aim <= MAX_AIM; aim += 0.09) {
      const b = newBubbles(8);
      const { cell } = flightOf(b.grid, 0, aim);
      const was = b.grid.map((row) => [...row]);
      aimAt(b, aim);
      b.current = 4;
      fireShot(b);
      const popped = b.popped;
      land(b);
      if (!cell) assert.fail('it always lands');
      assert.equal(was[cell[0]][cell[1]], -1);
      if (b.popped === popped) assert.equal(b.grid[cell[0]][cell[1]], 4);
      else assert.ok(b.popped >= MATCH);
    }
  });

  it('tapping FIRE goes by the aim just before the tap, so a nudge doesn’t spoil it', () => {
    const b = newBubbles(8);
    aimAt(b, 0.4);
    for (let i = 0; i < 5; i++) stepBubbles(b, 100);
    aimAt(b, 0.55);
    fireShot(b);
    assert.ok(Math.abs(Math.atan2(b.shot!.vx, -b.shot!.vy) - 0.4) < 1e-9);
  });

  it('clearing the board brings the next level, the ceiling back up, and garbage for a rival', () => {
    const b = empty();
    b.grid[0][3] = 2;
    b.grid[0][4] = 2;
    b.drops = 3;
    const at = cellCenter(1, 3, 3);
    b.shot = { x: at.x, y: at.y + 40, vx: 0, vy: -SHOT_SPEED, color: 2 };
    assert.equal(land(b), CLEAR_GARBAGE);
    assert.equal(b.level, 2);
    assert.equal(b.drops, 0);
    assert.deepEqual(b.grid, levelGrid(b.seed, 2, DEAD_ROW + 2));
    const colors = new Set(b.grid.flat());
    assert.ok(colors.has(b.current) && colors.has(b.next), 'bubbles that match something');
    for (let i = 0; i <= (ceilingEvery(0) / 1000) * TICK_HZ; i++) stepBubbles(b, 1000);
    assert.equal(b.drops, 1);
  });

  it('three of a colour pop, and what hangs from them drops', () => {
    const b = empty();
    // Two reds on the ceiling with two blues hanging below them, and a green off to the side.
    b.grid[0][3] = 0;
    b.grid[0][4] = 0;
    b.grid[1][3] = 3;
    b.grid[2][3] = 3;
    b.grid[0][0] = 2;
    // A red shot coming up into the gap beside them.
    const at = cellCenter(1, 2);
    b.shot = { x: at.x, y: at.y + 40, vx: 0, vy: -SHOT_SPEED, color: 0 };
    const dropped = land(b);
    assert.equal(b.popped, 3);
    assert.equal(dropped, 2, 'the blues dropped');
    assert.equal(b.grid[0][0], 2, 'the green still hangs');
    assert.equal(b.grid.flat().filter((c) => c >= 0).length, 1);
  });

  it('a shot that does not make three just sticks', () => {
    const b = empty();
    b.grid[0][3] = 1;
    const at = cellCenter(1, 3);
    b.shot = { x: at.x, y: at.y + 40, vx: 0, vy: -SHOT_SPEED, color: 0 };
    assert.equal(land(b), 0);
    assert.equal(b.grid[1][3], 0);
  });

  it('garbage lands after your next shot; the ceiling comes down; over the line and you are out', () => {
    const b = newBubbles(3);
    b.incoming = 5;
    const before = b.grid.flat().filter((c) => c >= 0).length;
    fireShot(b);
    land(b);
    assert.equal(b.level, 1);
    assert.equal(b.incoming, 0);
    assert.ok(b.grid.flat().filter((c) => c >= 0).length >= before + 1 + 5 - b.burst.length / 4);
    const lowest = Math.max(...b.grid.map((row, r) => (row.some((c) => c >= 0) ? r : -1)));
    let ticks = 0;
    while (!stepBubbles(b, 0).lost) ticks++;
    assert.equal(b.drops, DEAD_ROW - lowest);
    // Late in the round it comes down faster.
    assert.ok(ceilingEvery(110_000) < ceilingEvery(50_000) && ceilingEvery(50_000) < ceilingEvery(0));
    assert.ok(ticks / TICK_HZ > 30);
  });

  it('garbage goes round the rivals still in; the last one standing ends the round', () => {
    const room: PlayerInfo[] = ['A', 'B', 'C'].map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
    let host = {} as BubbleHostView;
    const ctx: GameContext = {
      players: () => room,
      sendHost: (v) => (host = v as BubbleHostView),
      sendPlayer: () => {},
      addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
      finish: () => {},
      showingQuestion: () => {},
    };
    const game = bubbleBrawl.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    mock.timers.tick(READY_MS);
    // Reaching inside: what A's drops would do.
    const inside = game as unknown as { entries: Map<string, { board: Bubbles }>; sendGarbage(from: Bubbles, n: number): string | null };
    const board = (id: string) => inside.entries.get(id)!.board;
    assert.deepEqual([1, 2, 3, 4].map(() => inside.sendGarbage(board('p0'), 2)).sort(), ['p1', 'p1', 'p2', 'p2']);
    assert.equal(board('p1').incoming + board('p2').incoming, 8);
    assert.equal(board('p0').incoming, 0, 'never to yourself');
    // Nobody fires: the ceiling comes down on everyone and they all go out together.
    for (let i = 0; i < 400 && host.phase === 'play'; i++) mock.timers.tick(500);
    assert.equal(host.phase, 'result');
  });

  it('with two left, the first out ends the round', () => {
    const room: PlayerInfo[] = ['A', 'B'].map((name, i) => ({ id: `p${i}`, name, color: '#fff', score: 0, connected: true, isVip: i === 0 }));
    let host = {} as BubbleHostView;
    const ctx: GameContext = {
      players: () => room,
      sendHost: (v) => (host = v as BubbleHostView),
      sendPlayer: () => {},
      addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
      finish: () => {},
      showingQuestion: () => {},
    };
    const game = bubbleBrawl.create(ctx, 'standard', { puzzles: 1 });
    running.push(game);
    game.start();
    mock.timers.tick(READY_MS);
    const inside = game as unknown as { entries: Map<string, { board: Bubbles }> };
    // B's bubbles reach the line.
    const b = inside.entries.get('p1')!.board;
    b.grid[DEAD_ROW][0] = 1;
    mock.timers.tick(100);
    assert.equal(host.phase, 'result');
    assert.equal(host.boards[0].place, 1);
    assert.equal(host.boards[1].place, 2);
  });
});
