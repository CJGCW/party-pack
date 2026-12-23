import type { HeatPhone } from '../../../shared/games/hexHeat';
import type { Controller } from '../main';
import { createTiltPad } from '../tiltPad';

const NAMES = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'ORANGE', 'WHITE'];

/** Tip the phone to roll onto the colour of the flag (see ../tiltPad). */
export function createHexHeat(root: HTMLElement, send: (input: unknown) => void): Controller {
  return createTiltPad<HeatPhone>(root, send, {
    scoring: 'survival',
    hint: 'Hold your phone flat and tip it to roll. Get onto the colour of the flag before the others sink!',
    stats: (v) => {
      const s = v.state;
      const left = `${v.going} of ${v.playing} still in`;
      if (!s || v.endedAtMs !== null || s.stage === 'wait' || s.stage === 'rise') return left;
      return `${s.safe ? `Stay on ${NAMES[s.called]}!` : `Get on ${NAMES[s.called]}!`} · ${left}`;
    },
    ended: (v) => (v.endedAtMs !== null ? `In the lava at ${Math.floor(v.endedAtMs / 1000)}s` : ''),
  });
}
