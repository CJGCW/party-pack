import type { RingPlayerView, Surface } from '../../../shared/games/bumpRing';
import type { Controller } from '../main';
import { createTiltPad } from '../tiltPad';

const SURFACE_TIPS: Record<Surface, string> = { plain: '', ice: ' · Slippery middle!', rocks: ' · Rocky bumps!' };

/** Tip the phone to roll your ball on the TV (see ../tiltPad). It buzzes when you're bumped. */
export function createBumpRing(root: HTMLElement, send: (input: unknown) => void): Controller {
  let bumps = 0;
  const pad = createTiltPad<{ surface: Surface; bumps: number }>(root, send, {
    scoring: 'survival',
    hint: 'Hold your phone flat and tip it to roll. The faster you hit someone, the farther they fly!',
    stats: (v) => `${v.going} of ${v.playing} still on${SURFACE_TIPS[v.state?.surface ?? 'plain']}`,
    ended: (v) => (v.endedAtMs !== null ? `Knocked off at ${Math.floor(v.endedAtMs / 1000)}s` : ''),
  });
  return {
    update(raw) {
      const now = (raw as RingPlayerView).state?.bumps ?? 0;
      if (now > bumps) navigator.vibrate?.(35);
      bumps = now;
      pad.update(raw);
    },
    destroy: () => pad.destroy(),
  };
}
