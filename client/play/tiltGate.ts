// Tilt games are played by tilting, and nothing else. Until the phone's sensors are reporting, a
// tilt game's controls are covered by this: how to turn tilt on, or why it isn't coming through.

import { h } from './dom';
import { motionRefused, needsMotionPermission, requestMotionPermission, sensorsLive } from './motion';

/** After this long without a reading, it isn't just starting up: say so. */
const WAIT_MS = 1_500;

export interface TiltGate {
  /** Shows or hides the gate. Call it often (sensors come and go between updates). Returns whether tilt's working. */
  check(): boolean;
}

/** Puts a gate in `controls`, hiding everything else in there while tilt isn't working. */
export function createTiltGate(controls: HTMLElement): TiltGate {
  const title = h('div', { class: 'pd-info-title' }, 'Turn on tilt to play');
  const text = h('div', { class: 'pd-info-lines' });
  const button = h('button', { type: 'button' }, 'Turn on tilt') as HTMLButtonElement;
  controls.prepend(h('div', { class: 'tilt-gate' }, title, text, button));
  let since: number | null = null;

  function check() {
    const live = sensorsLive();
    controls.classList.toggle('needs-tilt', !live);
    if (live) {
      since = null;
      return true;
    }
    since ??= performance.now();
    const refused = motionRefused();
    button.hidden = !needsMotionPermission() || refused;
    if (!window.isSecureContext) text.textContent = "Phones only share tilt with secure pages. Open the game's https:// address.";
    else if (refused) text.textContent = 'Tilt was refused. Close this page, open it again, and tap Allow when your phone asks.';
    else if (!button.hidden) text.textContent = 'You play this one by moving your phone. Tap the button, then tap Allow.';
    else if (performance.now() - since < WAIT_MS) text.textContent = 'Waiting for your phone…';
    else text.textContent = "Your phone isn't sending its tilt. Allow motion sensors for this page in your browser's site settings, then reload.";
    return false;
  }

  button.addEventListener('click', () => void requestMotionPermission().then(check));
  return { check };
}
