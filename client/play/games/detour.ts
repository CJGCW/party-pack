import { BOARD_H, BOARD_W, BOTTOM, CHUTES, MAX_SLOPE, STAGE_PARCELS, TOP, WAIT_MS, along, canLink, chuteX, parcelsFor, routeFor, stageFor, type DetourInput, type DetourPlayerView, type DetourState, type Link, type Parcel, type Stage } from '../../../shared/games/detour';
import { STAMP_COLORS, STAMP_SHAPES } from '../../detourArt';
import { canvasGame, capture, words } from '../canvasGame';
import type { Controller } from '../main';

/** The sorting office: drag from one chute to the next to link them. */
export function createDetour(root: HTMLElement, send: (input: unknown) => void): Controller {
  let plan: Stage | null = null;
  let parcels: Parcel[] = [];
  let planKey = '';
  /** Links drawn here that the server hasn't sent back yet. */
  let mine: Link[] = [];
  let mineStage = -1;
  let drag: { finger: number; c: number; y: number; x: number; at: number } | null = null;
  /** A link that couldn't go there, for a moment. */
  let refused: { l: Pick<Link, 'c' | 'y1' | 'y2'>; until: number } | null = null;
  /** The last lot, landing: which chute, and whether it was right. */
  let landed: { chute: number; stamp: number; right: boolean; at: number }[] = [];

  const game = canvasGame<DetourState>(root, {
    width: BOARD_W,
    height: BOARD_H,
    scoring: 'best',
    draw,
    status: (v) => (v.state ? `Stage ${v.state.stage + 1} · ${v.state.home} of ${STAGE_PARCELS} home · ${v.boardScore} delivered` : ''),
    score: (v) => `${v.boardScore} delivered`,
  });
  const state = () => (game.view() as DetourPlayerView | null)?.state ?? null;
  const links = () => [...(state()?.links ?? []), ...mine];

  /** What a drag makes: from the chute it started on, to the next one that way. */
  function linkFrom(d: NonNullable<typeof drag>): Pick<Link, 'c' | 'y1' | 'y2'> | null {
    const dx = d.x - chuteX(d.c);
    if (Math.abs(dx) < 50) return null;
    const right = dx > 0;
    if ((right && d.c >= CHUTES - 1) || (!right && d.c <= 0)) return null;
    const clampY = (y: number) => Math.round(Math.max(TOP + 22, Math.min(BOTTOM - 22, y)));
    const a = clampY(d.y);
    const b = clampY(Math.max(a - MAX_SLOPE, Math.min(a + MAX_SLOPE, d.at)));
    return right ? { c: d.c, y1: a, y2: b } : { c: d.c - 1, y1: b, y2: a };
  }

  game.canvas.addEventListener('pointerdown', (e) => {
    if (!game.live() || drag) return;
    capture(game.canvas, e);
    const { x, y } = game.at(e);
    const c = Math.max(0, Math.min(CHUTES - 1, Math.round((x - chuteX(0)) / 150)));
    drag = { finger: e.pointerId, c, y, x, at: y };
  });
  game.canvas.addEventListener('pointermove', (e) => {
    if (drag?.finger !== e.pointerId) return;
    const { x, y } = game.at(e);
    drag.x = x;
    drag.at = y;
    // As soon as it's across, it's drawn, and the finger can carry straight on to the next chute.
    if (Math.abs(x - chuteX(drag.c)) >= 132) finish(true);
  });
  function finish(carryOn: boolean) {
    const s = state();
    if (!drag || !s) return;
    const d = drag;
    const l = linkFrom(d);
    drag = null;
    if (!l || !game.live()) return;
    if (!canLink(links(), l)) {
      refused = { l, until: performance.now() + 450 };
      navigator.vibrate?.([30, 30]);
      return;
    }
    const link: Link = { ...l, at: Math.round(game.roundMs()) };
    mine.push(link);
    mineStage = s.stage;
    navigator.vibrate?.(12);
    send({ type: 'link', stage: s.stage, ...link } satisfies DetourInput);
    if (carryOn) drag = { finger: d.finger, c: d.x > chuteX(d.c) ? d.c + 1 : d.c - 1, y: d.at, x: d.x, at: d.at };
  }
  game.canvas.addEventListener('pointerup', (e) => drag?.finger === e.pointerId && finish(false));
  game.canvas.addEventListener('pointercancel', () => (drag = null));

  function stamp(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, r: number) {
    ctx.beginPath();
    for (const [px, py] of STAMP_SHAPES[n]) ctx.lineTo(x + px * r, y + py * r);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#140f2e';
    ctx.stroke();
    ctx.fillStyle = STAMP_COLORS[n];
    ctx.fill();
  }
  function parcel(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, k = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.fillStyle = '#140f2e';
    ctx.beginPath();
    ctx.roundRect(-39, -39, 78, 78, 12);
    ctx.fill();
    ctx.fillStyle = '#d9a45f';
    ctx.beginPath();
    ctx.roundRect(-34, -34, 68, 68, 8);
    ctx.fill();
    ctx.fillStyle = '#f0cf9a';
    ctx.fillRect(-34, -34, 68, 12);
    stamp(ctx, n, 0, 5, 23);
    ctx.restore();
  }
  function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, color: string) {
    ctx.lineCap = 'round';
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function draw(ctx: CanvasRenderingContext2D, v: DetourPlayerView, ms: number) {
    const s = v.state!;
    if (!plan) return;
    const now = performance.now();
    const frozen = s.lost && v.phase === 'play' && ms < s.from - WAIT_MS;
    ctx.fillStyle = frozen ? '#4a2350' : '#2c2366';
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let i = 0; i < 10; i++) ctx.fillRect(0, i * 100, BOARD_W, 50);
    const all = links();
    for (const [w, color] of [[30, '#140f2e'], [20, '#8f98bd']] as const) {
      for (let c = 0; c < CHUTES; c++) line(ctx, chuteX(c), TOP - 24, chuteX(c), BOTTOM + 14, w, color);
      for (const l of all) line(ctx, chuteX(l.c), l.y1, chuteX(l.c + 1), l.y2, w - 4, w === 30 ? color : l.at === 0 ? '#8f98bd' : '#ffd166');
    }
    if (drag) {
      const l = linkFrom(drag);
      if (l) {
        ctx.globalAlpha = 0.7;
        line(ctx, chuteX(l.c), l.y1, chuteX(l.c + 1), l.y2, 14, canLink(all, l) ? '#fff0c9' : '#ff5d73');
        ctx.globalAlpha = 1;
      } else line(ctx, chuteX(drag.c), drag.y, drag.x, drag.at, 12, 'rgba(255,240,201,0.6)');
    }
    if (refused && now < refused.until) line(ctx, chuteX(refused.l.c), refused.l.y1, chuteX(refused.l.c + 1), refused.l.y2, 14, '#ff5d73');

    for (let c = 0; c < CHUTES; c++) {
      const van = plan.vans[c];
      const hit = landed.find((l) => l.chute === c && now - l.at < 700);
      const bounce = hit ? Math.sin(((now - hit.at) / 700) * Math.PI) * 10 : 0;
      ctx.save();
      ctx.translate(chuteX(c), BOTTOM + 74 + bounce);
      ctx.fillStyle = '#140f2e';
      if (van === null) {
        // A bin.
        ctx.beginPath();
        ctx.roundRect(-46, -44, 92, 96, 12);
        ctx.fill();
        ctx.fillStyle = '#5b5480';
        ctx.fillRect(-40, -30, 80, 76);
        ctx.fillStyle = '#7a7299';
        ctx.fillRect(-46, -44, 92, 16);
        line(ctx, -16, -6, 16, 26, 9, '#ff5d73');
        line(ctx, 16, -6, -16, 26, 9, '#ff5d73');
      } else {
        ctx.beginPath();
        ctx.roundRect(-64, -48, 128, 94, 16);
        ctx.fill();
        ctx.fillStyle = '#f3f0ff';
        ctx.beginPath();
        ctx.roundRect(-58, -42, 116, 82, 11);
        ctx.fill();
        ctx.fillStyle = '#c3cbe0';
        ctx.fillRect(-58, 26, 116, 14);
        stamp(ctx, van, 0, -6, 29);
        ctx.fillStyle = '#140f2e';
        for (const x of [-36, 36]) {
          ctx.beginPath();
          ctx.arc(x, 46, 15, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    const playing = v.phase === 'play';
    parcels.forEach((p) => {
      const waiting = !playing || ms < s.from;
      if (waiting) {
        const k = frozen ? 0.8 : 1 + 0.06 * Math.sin(now / 110);
        parcel(ctx, p.stamp, chuteX(p.chute), 62, k);
        return;
      }
      const route = routeFor(all, p.chute, plan!.speed, s.from);
      if (ms < route.downAt) {
        const at = along(route, ms);
        parcel(ctx, p.stamp, at.x, at.y);
      } else if (!landed.some((l) => l.stamp === p.stamp && now - l.at < 1_500)) {
        const right = plan!.vans[route.end] === p.stamp;
        landed.push({ chute: route.end, stamp: p.stamp, right, at: now });
        navigator.vibrate?.(right ? 25 : [60, 40, 60]);
      }
    });
    landed = landed.filter((l) => now - l.at < 1_500);
    for (const l of landed) {
      const t = (now - l.at) / 1_000;
      if (t < 1) words(ctx, l.right ? '+1' : 'LOST', chuteX(l.chute), BOTTOM - 10 - t * 50, 46, l.right ? '#6ee7b7' : '#ff5d73');
    }
    if (frozen) {
      words(ctx, 'Wrong van!', BOARD_W / 2, 370, 78, '#ff5d73');
      words(ctx, String(Math.max(1, Math.ceil((s.from - WAIT_MS - ms) / 1000))), BOARD_W / 2, 470, 90);
    } else if (playing && s.go === 0 && s.stage > 0 && ms < s.from - 500) words(ctx, `Stage ${s.stage + 1}`, BOARD_W / 2, 400, 90, '#ffd166');
  }

  return {
    update(raw) {
      const next = raw as DetourPlayerView;
      const s = next.state;
      if (s) {
        const key = `${next.seed}|${s.stage}|${s.go}`;
        if (key !== planKey) {
          planKey = key;
          plan = stageFor(next.seed, s.stage);
          parcels = parcelsFor(next.seed, s.stage, s.go);
        }
        if (s.stage !== mineStage) mine = [];
        // Those the server's got, or turned down (it answers every one).
        mine = mine.filter((m) => !s.links.some((l) => l.c === m.c && l.y1 === m.y1 && l.y2 === m.y2) && canLink(s.links, m));
      }
      game.update(raw);
    },
    destroy: () => game.destroy(),
  };
}
