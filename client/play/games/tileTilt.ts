import { GRID, type TiltPlayerState } from '../../../shared/games/tileTilt';
import type { Controller } from '../main';
import { createTiltPad } from '../tiltPad';

/** Tip the phone like a tray to tip your frame and slide your shell on the TV (see ../tiltPad). */
export function createTileTilt(root: HTMLElement, send: (input: unknown) => void): Controller {
  return createTiltPad<TiltPlayerState>(root, send, {
    scoring: 'race',
    hint: 'Hold your phone flat like a tray and tip it: your frame on the TV tips with it. Slide the shell over every panel!',
    stats: (v) => `${v.state?.flipped ?? 0} of ${GRID * GRID} panels flipped · ${v.going} of ${v.playing} still going`,
  });
}
