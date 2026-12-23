import { COLORS, MAX_AIM, type BubblePlayerState } from '../../../shared/games/bubbleBrawl';
import type { Controller } from '../main';
import { createSteerPad } from '../steerPad';

/** Aim at your cluster on the TV by turning the phone (see ../steerPad); fire and swap with the buttons. */
export function createBubbleBrawl(root: HTMLElement, send: (input: unknown) => void): Controller {
  return createSteerPad<BubblePlayerState>(root, send, {
    scoring: 'survival',
    // Gentle, for a fine aim: about 60 degrees of turn (or drag right across) aims right out to the side.
    wheelGain: 1.3,
    flatDegPerRad: 28,
    dragPxPerRad: 150,
    maxAngle: MAX_AIM,
    hint: 'Turn your phone like a steering wheel to aim, and watch the dotted line on the TV. Three of a colour pop. (Lying flat? Tilt it.)',
    dragHint: 'Drag left and right on the dial to aim, and watch the dotted line on the TV. Three of a colour pop.',
    actions: [
      { label: 'FIRE', input: { type: 'fire' } },
      { label: 'SWAP', input: { type: 'swap' }, quiet: true },
    ],
    balls: (v) => (v.state ? { current: COLORS[v.state.current], next: COLORS[v.state.next] } : null),
    stats: (v) => {
      const s = v.state;
      if (!s) return '';
      const incoming = s.incoming ? ` · ${s.incoming} coming your way!` : '';
      return `Level ${s.level} · ${s.popped} popped · ${s.sent} sent${incoming}`;
    },
    ended: (v) => (v.endedAtMs !== null ? `Over the line at ${Math.floor(v.endedAtMs / 1000)}s` : ''),
  });
}
