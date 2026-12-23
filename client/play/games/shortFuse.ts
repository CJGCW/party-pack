import { standaloneSvg } from '../../../shared/critterArt';
import { FLASH_MS, FUSE_MS, ROOM_W, YARD_H, YARD_W, arrivalsFor, looksFor, roomAt, wander, type Arrival, type FuseInput, type FusePlayerView, type FuseState, type Kind } from '../../../shared/games/shortFuse';
import { canvasGame, capture, words } from '../canvasGame';
import type { Controller } from '../main';

const ART_PX = 224;
/** After a bang, how long the smoke's up. */
const BANG_MS = 1_800;

/** Where someone in the yard is, on this phone: wandering from somewhere, or under a finger. */
interface Loose {
  from: { x: number; y: number; vx: number; vy: number };
  /** When it set off from there, ms into the round. */
  since: number;
  /** The finger holding it, and where that is. */
  held: { finger: number; x: number; y: number } | null;
}

function picture(kind: Kind, traits: number[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ART_PX;
  const img = new Image();
  img.onload = () => canvas.getContext('2d')!.drawImage(img, 0, 0, ART_PX, ART_PX);
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg(kind, traits, ART_PX))}`;
  return canvas;
}

/** The yard: drag Wumbles left and robots right, several at once if you can. */
export function createShortFuse(root: HTMLElement, send: (input: unknown) => void): Controller {
  let seed = -1;
  let arrivals: Arrival[] = [];
  let pictures: Record<Kind, HTMLCanvasElement[]> = { w: [], b: [] };
  const loose = new Map<number, Loose>();
  /** Dropped in a room, whether or not the server's heard yet. */
  const home = new Set<number>();
  /** Those walking on into a room after being dropped: from where, and when. */
  let going: { a: Arrival; x: number; y: number; at: number }[] = [];
  let bangAt = 0;
  let bangSpot = { x: YARD_W / 2, y: YARD_H / 2 };

  const game = canvasGame<FuseState>(root, {
    width: YARD_W,
    height: YARD_H,
    scoring: 'best',
    draw,
    status: (v) => `${v.boardScore} sorted`,
    score: (v) => `${v.boardScore} sorted`,
    ended: (v) => `BANG! ${v.boardScore} sorted`,
    lingerMs: BANG_MS,
  });

  const placeOf = (id: number, ms: number) => {
    const l = loose.get(id)!;
    return l.held ?? wander(l.from, ms - l.since);
  };

  game.canvas.addEventListener('pointerdown', (e) => {
    if (!game.live()) return;
    capture(game.canvas, e);
    const { x, y } = game.at(e);
    const ms = game.roundMs();
    let best = -1;
    let near = 74;
    for (const [id, l] of loose) {
      if (l.held) continue;
      const p = placeOf(id, ms);
      const d = Math.hypot(p.x - x, p.y - y);
      // In a crush, the one with least time left.
      if (d < near - 12 || (d < near + 12 && d < 74 && best >= 0 && id < best)) [best, near] = [id, d];
    }
    if (best < 0) return;
    loose.get(best)!.held = { finger: e.pointerId, x, y };
    navigator.vibrate?.(8);
  });
  game.canvas.addEventListener('pointermove', (e) => {
    for (const l of loose.values()) {
      if (l.held?.finger !== e.pointerId) continue;
      const { x, y } = game.at(e);
      l.held.x = Math.max(20, Math.min(YARD_W - 20, x));
      l.held.y = Math.max(30, Math.min(YARD_H - 30, y));
    }
  });
  const letGo = (e: PointerEvent) => {
    for (const [id, l] of loose) {
      if (l.held?.finger !== e.pointerId) continue;
      const { x, y } = l.held;
      l.held = null;
      const room = roomAt(x);
      if (room && game.live()) {
        const a = arrivals[id];
        send({ type: 'sort', id, room } satisfies FuseInput);
        if (a.kind === room) {
          home.add(id);
          loose.delete(id);
          going.push({ a, x, y, at: performance.now() });
          navigator.vibrate?.(15);
        } else l.from = { x, y, vx: 0, vy: 0 };
        return;
      }
      // Back in the yard, it wanders on from there.
      l.from = { x, y, vx: arrivals[id].vx, vy: arrivals[id].vy };
      l.since = game.roundMs();
    }
  };
  game.canvas.addEventListener('pointerup', letGo);
  game.canvas.addEventListener('pointercancel', letGo);

  function stand(ctx: CanvasRenderingContext2D, a: Arrival, x: number, y: number, size: number) {
    ctx.drawImage(pictures[a.kind][a.look], x - size / 2, y - size / 2, size, size);
  }

  /** The fuse: a cord curling off the top that burns down, with a spark at its end. */
  function fuse(ctx: CanvasRenderingContext2D, x: number, y: number, left: number, now: number) {
    const k = Math.max(0, Math.min(1, left / FUSE_MS));
    const flash = left < FLASH_MS && Math.floor(now / 110) % 2 === 0;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    const from = -Math.PI / 2;
    ctx.strokeStyle = 'rgba(20, 15, 46, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, 60, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = flash ? '#ffffff' : left < FLASH_MS ? '#ff5d73' : k < 0.5 ? '#ff9f43' : '#ffd166';
    ctx.beginPath();
    ctx.arc(x, y, 60, from, from + Math.PI * 2 * k);
    ctx.stroke();
    const sx = x + Math.cos(from + Math.PI * 2 * k) * 60;
    const sy = y + Math.sin(from + Math.PI * 2 * k) * 60;
    ctx.fillStyle = '#fff0c9';
    ctx.beginPath();
    ctx.arc(sx, sy, 7 + 3 * Math.sin(now / 40), 0, Math.PI * 2);
    ctx.fill();
  }

  function draw(ctx: CanvasRenderingContext2D, v: FusePlayerView, ms: number) {
    const now = performance.now();
    ctx.fillStyle = '#e9e1cf';
    ctx.fillRect(0, 0, YARD_W, YARD_H);
    ctx.fillStyle = '#ded3bb';
    for (let r = 0; r < 11; r++) for (let c = r % 2; c < 4; c += 2) ctx.fillRect(ROOM_W + c * 85, r * 96, 85, 96);
    // The rooms: a purple burrow, and a steel garage.
    ctx.fillStyle = '#7d55d6';
    ctx.fillRect(0, 0, ROOM_W, YARD_H);
    ctx.fillStyle = '#6d769a';
    ctx.fillRect(YARD_W - ROOM_W, 0, ROOM_W, YARD_H);
    ctx.fillStyle = '#140f2e';
    ctx.fillRect(ROOM_W - 6, 0, 6, YARD_H);
    ctx.fillRect(YARD_W - ROOM_W, 0, 6, YARD_H);
    if (pictures.w.length) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(pictures.w[0], ROOM_W / 2 - 60, 50, 114, 114);
      ctx.drawImage(pictures.b[0], YARD_W - ROOM_W / 2 - 54, 50, 114, 114);
      ctx.globalAlpha = 1;
    }
    words(ctx, 'WUMBLES', ROOM_W / 2 - 3, 34, 23);
    words(ctx, 'ROBOTS', YARD_W - ROOM_W / 2 + 3, 34, 23);
    const s = v.state!;
    words(ctx, String([...home].filter((id) => arrivals[id]?.kind === 'w').length || s.w), ROOM_W / 2 - 3, 208, 54);
    words(ctx, String([...home].filter((id) => arrivals[id]?.kind === 'b').length || s.b), YARD_W - ROOM_W / 2 + 3, 208, 54);

    going = going.filter((g) => now - g.at < 450);
    for (const g of going) {
      const t = (now - g.at) / 450;
      ctx.globalAlpha = 1 - t;
      stand(ctx, g.a, g.x + (g.a.kind === 'w' ? -60 : 60) * t, g.y - 20 * Math.sin(t * Math.PI), 100 * (1 - t * 0.4));
      ctx.globalAlpha = 1;
    }
    const playing = v.phase === 'play' && v.endedAtMs === null;
    if (playing) {
      for (const a of arrivals) {
        if (a.at > ms) break;
        if (!home.has(a.id) && !loose.has(a.id)) loose.set(a.id, { from: a, since: a.at, held: null });
      }
    }
    // Oldest on top, since they're the ones to grab. Anyone held is above everybody.
    const order = [...loose.keys()].sort((a, b) => (loose.get(a)!.held ? 1 : 0) - (loose.get(b)!.held ? 1 : 0) || b - a);
    for (const id of order) {
      const a = arrivals[id];
      const l = loose.get(id)!;
      const p = placeOf(id, playing ? ms : 0);
      const pop = playing ? Math.min(1, (ms - a.at) / 250) : 1;
      if (bangAt && id === v.state!.bang) continue;
      const shake = playing && a.at + FUSE_MS - ms < FLASH_MS ? Math.sin(now / 22) * 4 : 0;
      if (playing) fuse(ctx, p.x + shake, p.y, a.at + FUSE_MS - ms, now);
      stand(ctx, a, p.x + shake, p.y - (l.held ? 8 : 0), (l.held ? 122 : 100) * pop);
    }
    if (bangAt) {
      const t = Math.min(1, (now - bangAt) / BANG_MS);
      const r = 40 + 460 * Math.sqrt(t);
      for (const [k, c] of [[1, '#ff5d73'], [0.76, '#ff9f43'], [0.5, '#ffd166'], [0.25, '#ffffff']] as const) {
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.fillStyle = c;
        ctx.beginPath();
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const d = r * k * (i % 2 ? 0.78 : 1);
          ctx.lineTo(bangSpot.x + Math.cos(a) * d, bangSpot.y + Math.sin(a) * d);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      words(ctx, 'BANG!', YARD_W / 2, YARD_H / 2, 120, '#ffd166');
    }
  }

  return {
    update(raw) {
      const next = raw as FusePlayerView;
      if (next.seed !== seed) {
        seed = next.seed;
        arrivals = arrivalsFor(seed);
        const looks = looksFor(seed);
        pictures = { w: looks.w.map((t) => picture('w', t)), b: looks.b.map((t) => picture('b', t)) };
        loose.clear();
        home.clear();
        going = [];
        bangAt = 0;
      }
      const s = next.state;
      if (s && next.phase === 'play') {
        // Back after losing the connection: anyone long gone from the server's list is home.
        const waiting = new Set(s.waiting);
        const newest = Math.max(-1, ...s.waiting);
        for (const a of arrivals) {
          if (a.id >= newest) break;
          if (!waiting.has(a.id) && !home.has(a.id) && a.id !== s.bang) {
            home.add(a.id);
            loose.delete(a.id);
          }
        }
      }
      if (s && s.bang !== null && !bangAt) {
        bangAt = performance.now();
        if (loose.has(s.bang)) bangSpot = { ...placeOf(s.bang, game.roundMs()) };
        for (const l of loose.values()) if (l.held) [l.from, l.held] = [{ ...l.held, vx: 0, vy: 0 }, null];
        for (const [id, l] of loose) l.from = { ...placeOf(id, game.roundMs()), vx: 0, vy: 0 };
        navigator.vibrate?.([80, 40, 200]);
      }
      game.update(raw);
    },
    destroy: () => game.destroy(),
  };
}
