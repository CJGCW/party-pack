import { WAYS, along, lengthOf, makeMaze, type Maze, type Point, type TurnInput, type TurnPlayerState, type TurnPlayerView, type Way } from '../../../shared/games/wrongTurn';
import { MONSTERS, MONSTER_BY_ID, monsterSvg, type MonsterId } from '../../../shared/monsterArt';
import { canvasGame, capture, words } from '../canvasGame';
import type { Controller } from '../main';
import { LOOKS, VIEW, maze3d, type Eye, type Sprite } from '../maze3d';

const W = 600;
const H = 860;
/** The view, with how far along they are over it and the ways to go under it. */
const TOP = 58;
const SIZE = 600;
const PAD_Y = TOP + SIZE + 16;
const PAD_H = H - PAD_Y - 10;
const INK = '#140f2e';
/** We look from this far behind where they are, so at a junction you see its openings and not the wall across it. */
const BEHIND = 0.95;
/** Corners are rounded off over this much of the path. */
const ROUND = 0.42;
const SPRITE = 160;

const pads: Record<Way, { x: number; w: number }> = { left: { x: 10, w: 186 }, ahead: { x: 207, w: 186 }, right: { x: 404, w: 186 } };

/** The first-person maze, and three ways to go. */
export function createWrongTurn(root: HTMLElement, send: (input: unknown) => void): Controller {
  const view3d = maze3d();
  const art = new Map<MonsterId, ImageData>();
  for (const m of MONSTERS) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = SPRITE;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, SPRITE, SPRITE);
      art.set(m.id, ctx.getImageData(0, 0, SPRITE, SPRITE));
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(monsterSvg(m.id, SPRITE))}`;
  }

  let maze: { key: string; maze: Maze } | null = null;
  let eye: Eye | null = null;
  let drawnAt = 0;
  /** Where the last update had them, and when it came, to run on from. */
  let seen: { state: TurnPlayerState; at: number } | null = null;
  let caughtAt = -1e9;
  let passedAt = -1e9;
  let outAt = -1e9;
  let tapped: { way: Way; at: number } | null = null;
  /** What they pressed down a wrong way: it does nothing, but it shows, so it's no clue. */
  let sham: Way | null = null;

  const game = canvasGame<TurnPlayerState>(root, {
    width: W,
    height: H,
    scoring: 'best',
    draw,
    status: ({ state: s }) => {
      if (!s) return '';
      if (s.lastCallMs !== null && s.outMs === null) return `Someone’s out! ${Math.ceil(s.lastCallMs / 1000)} seconds left`;
      return s.falls ? `Caught ${s.falls} time${s.falls === 1 ? '' : 's'}` : 'Find the way out';
    },
    score: ({ state: s }) => (!s ? '' : s.outMs !== null ? `Out in ${(s.outMs / 1000).toFixed(1)} seconds` : `You got past ${s.best} of ${s.size.junctions} junctions`),
    ended: () => 'You’re out!',
    lingerMs: 1_700,
  });

  /** The ways at the next junction: past the wrong turn they've just taken it looks as if there's another to come. */
  function nextWays(s: TurnPlayerState, m: Maze) {
    return m.junctions[s.wrong ? s.junction + 1 : s.junction]?.ways ?? [];
  }

  function go(way: Way) {
    const s = game.view()?.state;
    if (!s || !maze || s.outMs !== null || s.doing === 'caught' || !nextWays(s, maze.maze).includes(way)) return;
    tapped = { way, at: performance.now() };
    navigator.vibrate?.(10);
    if (s.wrong) sham = way;
    else send({ type: 'go', way } satisfies TurnInput);
  }

  game.canvas.addEventListener('pointerdown', (e) => {
    capture(game.canvas, e);
    const { x, y } = game.at(e);
    // The buttons, or that side of the view.
    if (y > TOP) go(WAYS[Math.max(0, Math.min(2, Math.floor((x / W) * 3)))]);
  });
  const onKey = (e: KeyboardEvent) => {
    const way = ({ ArrowLeft: 'left', ArrowUp: 'ahead', ArrowRight: 'right' } as const)[e.key as 'ArrowLeft'];
    if (!way) return;
    e.preventDefault();
    if (!e.repeat) go(way);
  };
  window.addEventListener('keydown', onKey);

  /** Where they are `s` along the way they're going, running back onto the way they came and on into the way they've picked. */
  function pathAt(st: TurnPlayerState, m: Maze, s: number) {
    const path = st.wrong ? m.junctions[st.junction].wrong[st.wrong]!.path : m.legs[st.junction];
    if (s < 0) {
      const before: Point[] | undefined = st.wrong ? m.legs[st.junction] : m.legs[st.junction - 1];
      return before ? along(before, lengthOf(before) + s) : along(path, 0);
    }
    const n = lengthOf(path);
    if (s > n && !st.wrong && st.pick) {
      const j = m.junctions[st.junction];
      return along(st.pick === j.right ? m.legs[st.junction + 1] : j.wrong[st.pick]!.path, s - n);
    }
    return along(path, Math.min(s, n));
  }

  function eyeAt(st: TurnPlayerState, m: Maze, s: number): Eye {
    let [x, y] = [0, 0];
    for (let i = 0; i < 9; i++) {
      const p = pathAt(st, m, s - ROUND + (i * ROUND) / 4);
      x += p.x / 9;
      y += p.y / 9;
    }
    // Facing where they're heading, a little ahead.
    const [a, b] = [pathAt(st, m, s + 0.05), pathAt(st, m, s + 0.75)];
    const angle = Math.hypot(b.x - a.x, b.y - a.y) > 0.05 ? Math.atan2(b.y - a.y, b.x - a.x) : pathAt(st, m, s).angle;
    return { x, y, angle };
  }

  function draw(ctx: CanvasRenderingContext2D, v: TurnPlayerView) {
    const s = v.state!;
    const t = performance.now();
    const key = `${s.seed}|${s.size.junctions}`;
    if (maze?.key !== key) {
      maze = { key, maze: makeMaze(s.seed, s.size) };
      eye = null;
      sham = null;
    }
    const m = maze.maze;
    const caught = s.doing === 'caught';
    const out = s.outMs !== null;

    // Run on from the last update, so it's smooth however they come.
    const path = s.wrong ? m.junctions[s.junction].wrong[s.wrong]!.path : m.legs[s.junction];
    let far = s.s;
    if (s.doing === 'run' && v.phase === 'play' && seen) far += Math.min(0.15, (t - seen.at) / 1000) * 3.2;
    if (!s.pick && !s.wrong) far = Math.min(far, lengthOf(path));
    let to = eyeAt(s, m, far - BEHIND);
    // Out through the door, into the light.
    const leaving = out ? Math.min(1, (t - outAt) / 900) : 0;
    if (out) {
      const end = along(path, lengthOf(path));
      const step = leaving * (BEHIND + 0.35);
      to = { x: end.x + Math.cos(end.angle) * (step - BEHIND), y: end.y + Math.sin(end.angle) * (step - BEHIND), angle: end.angle };
    }
    const dt = Math.min(0.1, (t - drawnAt) / 1000);
    drawnAt = t;
    if (!eye || Math.hypot(to.x - eye.x, to.y - eye.y) > 1.5) eye = { ...to };
    else {
      const k = 1 - Math.exp(-dt * 16);
      const turn = Math.atan2(Math.sin(to.angle - eye.angle), Math.cos(to.angle - eye.angle));
      eye = { x: eye.x + (to.x - eye.x) * k, y: eye.y + (to.y - eye.y) * k, angle: eye.angle + turn * (1 - Math.exp(-dt * 11)) };
    }

    const sprites: Sprite[] = [];
    let got: MonsterId | null = null;
    for (const j of m.junctions) {
      for (const way of j.ways) {
        const w = j.wrong[way];
        const image = w && art.get(w.monster);
        if (!w || !image) continue;
        let { x, y } = w.path[w.path.length - 1];
        if (caught && s.wrong === way && j === m.junctions[s.junction]) {
          // Got them: it comes right up to their face.
          got = w.monster;
          const k = Math.min(1, (t - caughtAt) / 260);
          const near = 0.52 + Math.sin(t / 45) * 0.03;
          x += (eye.x + Math.cos(eye.angle) * near - x) * k * k;
          y += (eye.y + Math.sin(eye.angle) * near - y) * k * k;
        }
        sprites.push({ x, y, image, size: 0.82 });
      }
    }
    const running = s.doing === 'run' && v.phase === 'play';
    view3d.draw(m, LOOKS[(v.puzzleNumber - 1) % LOOKS.length], eye, sprites, running ? Math.sin(t / 95) * 2.2 : 0);

    ctx.fillStyle = '#1c1640';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, TOP, SIZE, SIZE, 18);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    const shake = caught && t - caughtAt < 900 ? 9 : 0;
    ctx.drawImage(view3d.canvas, 0, 0, VIEW, VIEW, Math.sin(t / 17) * shake - shake, TOP + Math.cos(t / 21) * shake - shake, SIZE + shake * 2, SIZE + shake * 2);
    ctx.imageSmoothingEnabled = true;
    if (caught) {
      const k = (t - caughtAt) / 1500;
      ctx.fillStyle = `rgba(200,20,40,${Math.max(0, 0.45 - k)})`;
      ctx.fillRect(0, TOP, SIZE, SIZE);
      // To black, and back at the start.
      ctx.fillStyle = `rgba(10,6,24,${Math.max(0, Math.min(1, (k - 0.72) * 5))})`;
      ctx.fillRect(0, TOP, SIZE, SIZE);
      if (got && k < 0.85) words(ctx, `${MONSTER_BY_ID[got].name}!`, W / 2, TOP + 74, 62, '#ffd166');
      if (k > 0.3) words(ctx, 'Back to the start', W / 2, TOP + SIZE - 56, 40);
    } else if (out) {
      ctx.fillStyle = `rgba(255,250,214,${leaving * 0.94})`;
      ctx.fillRect(0, TOP, SIZE, SIZE);
      words(ctx, 'You’re out!', W / 2, TOP + SIZE / 2, 84, '#ffd166');
    } else if (v.phase === 'ready') {
      words(ctx, 'One way’s right.', W / 2, TOP + 200, 50, '#ffd166');
      words(ctx, 'Remember the wrong ones!', W / 2, TOP + 256, 38);
    } else if (s.doing === 'wait') {
      words(ctx, 'Which way?', W / 2, TOP + 74 + Math.sin(t / 200) * 4, 54, '#ffd166');
    }
    ctx.restore();

    // A door for each junction, lit once they're past it.
    const n = s.size.junctions;
    // Once a monster's got them, the junction where they went wrong shows red.
    const here = s.wrong && !caught ? s.junction + 1 : s.junction;
    for (let i = 0; i <= n; i++) {
      const x = W / 2 + (i - n / 2) * 64;
      if (i < n) {
        ctx.fillStyle = i < here ? '#9be36a' : '#3b3170';
        ctx.fillRect(x + 12, 27, 40, 6);
      }
      const on = i < here;
      const pop = i === here - 1 && t - passedAt < 300 ? 1.25 : 1;
      ctx.fillStyle = i === n ? '#ffd166' : on ? '#9be36a' : i === here ? (caught ? '#ff4d5e' : '#ffffff') : '#3b3170';
      ctx.beginPath();
      if (i === n) ctx.roundRect(x - 13, 13, 26, 34, [13, 13, 3, 3]);
      else ctx.arc(x, 30, 15 * pop, 0, Math.PI * 2);
      ctx.fill();
      if (i < n) words(ctx, String(i + 1), x, 31, 19, on || i === here ? INK : '#a99fe0', '');
    }

    const ways = nextWays(s, m);
    const pick = s.wrong ? sham : s.pick;
    for (const way of WAYS) {
      const b = pads[way];
      const can = ways.includes(way) && !caught && !out;
      const lit = tapped?.way === way && t - tapped.at < 120;
      const on = can && pick === way;
      const drop = lit ? 3 : 9;
      ctx.globalAlpha = can ? 1 : 0.3;
      ctx.fillStyle = '#0c0920';
      ctx.beginPath();
      ctx.roundRect(b.x, PAD_Y + 4, b.w, PAD_H, 26);
      ctx.fill();
      ctx.fillStyle = lit && can ? '#ffffff' : on ? '#ffd166' : '#4a3fa8';
      ctx.beginPath();
      ctx.roundRect(b.x, PAD_Y + 9 - drop, b.w, PAD_H - 9, 26);
      ctx.fill();
      if (can || caught || out) {
        ctx.save();
        ctx.translate(b.x + b.w / 2, PAD_Y + PAD_H / 2 - drop / 2);
        ctx.rotate({ left: -Math.PI / 2, ahead: 0, right: Math.PI / 2 }[way]);
        ctx.fillStyle = (lit && can) || on ? INK : '#ffffff';
        ctx.beginPath();
        for (const [x, y] of [[0, -48], [46, 2], [19, 2], [19, 46], [-19, 46], [-19, 2], [-46, 2]]) ctx.lineTo(x, y);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }

  return {
    update(raw: unknown) {
      const s = (raw as TurnPlayerView).state;
      const t = performance.now();
      if (s) {
        const was = seen?.state;
        const same = was && was.seed === s.seed;
        if (s.doing === 'caught' && !(same && was.doing === 'caught')) {
          caughtAt = t;
          navigator.vibrate?.([140, 40, 220]);
        }
        if (same && (s.junction !== was.junction || s.wrong !== was.wrong)) {
          sham = null;
          if (s.junction > was.junction || s.wrong) passedAt = t;
        }
        if (s.outMs !== null && !(same && was.outMs !== null)) {
          outAt = t;
          navigator.vibrate?.([40, 40, 40, 40, 120]);
        }
        seen = { state: s, at: t };
      }
      game.update(raw);
    },
    destroy() {
      window.removeEventListener('keydown', onKey);
      game.destroy();
    },
  };
}
