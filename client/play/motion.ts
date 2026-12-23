// The phone's motion sensors, mostly for WoochaWare's poses.
//
// Browsers only share them on secure (HTTPS) pages, and iPhones also ask the
// player's permission, which has to be requested from a tap.

const GRAVITY = 9.81;
/** A gentle shake: a jolt of this much (m/s², gravity removed), counted once per change of direction. */
const SHAKE_THRESHOLD = 4;
const SHAKE_GAP_MS = 140;

export const motion = {
  /** deviceorientation: front-back (beta) and left-right (gamma) tilt in degrees. */
  beta: null as number | null,
  gamma: null as number | null,
  /** Compass-ish heading in degrees: only changes in it mean anything. Goes down as the phone turns right. */
  alpha: null as number | null,
  /** Which way is up, in the phone's own axes: x to its right, y to its top edge, z out of the screen. */
  up: { x: 0, y: 1, z: 0 },
  orientationAt: 0,
  /** Smoothed gravity from devicemotion, in the device's own axes (m/s²). */
  gravity: { x: 0, y: GRAVITY, z: 0 },
  motionAt: 0,
  /** Shakes counted since the page loaded (each back or forth counts once). */
  shakes: 0,
  /** Smoothed size of non-gravity movement (m/s²): about 0 when held still. */
  jitter: 0,
  /** Knee bends counted since the page loaded, and whether one's under way. */
  dips: 0,
  dipping: false,
  /** Upward flicks counted since the page loaded. */
  flicks: 0,
};

/** A knee bend: dropping, then pushing back up, each at least this hard (m/s²). */
const DIP_PUSH = 1.1;
const DIP_GAP_MS = 420;
/** A flick: the top edge whipping up this fast (radians a second), or the whole phone jolted up this hard (m/s²). */
const FLICK_TURN = 2.6;
const FLICK_JOLT = 5.5;
const FLICK_GAP_MS = 350;
/** Real upward movement (m/s², gravity removed), smoothed, and gravity as this phone measures it. */
let heave = 0;
let weight = GRAVITY;
let lastDipAt = 0;
let lastFlickAt = 0;
let lastRise = { at: 0, elevation: 0 };

function countFlick(now: number) {
  if (now - lastFlickAt < FLICK_GAP_MS) return;
  lastFlickAt = now;
  motion.flicks++;
}

/** How far the top edge points above level, in radians. */
export const elevation = () => Math.asin(Math.max(-1, Math.min(1, motion.up.y)));

let permissionGranted = false;
let permissionRefused = false;
let lastShakeAt = 0;
let lastShake = { x: 0, y: 0, z: 0 };

window.addEventListener('deviceorientation', (e) => {
  if (e.beta === null || e.gamma === null) return;
  motion.beta = e.beta;
  motion.gamma = e.gamma;
  motion.alpha = e.alpha;
  const now = performance.now();
  motion.orientationAt = now;
  const [b, c] = [(e.beta * Math.PI) / 180, (e.gamma * Math.PI) / 180];
  motion.up = { x: -Math.cos(b) * Math.sin(c), y: Math.sin(b), z: Math.cos(b) * Math.cos(c) };
  const gap = now - lastRise.at;
  if (gap >= 40) {
    if (gap < 200 && ((elevation() - lastRise.elevation) * 1000) / gap > FLICK_TURN) countFlick(now);
    lastRise = { at: now, elevation: elevation() };
  }
});

window.addEventListener('devicemotion', (e) => {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x === null || a.y === null || a.z === null) return;
  const now = performance.now();
  const g = motion.gravity;
  // Low-pass for gravity; what's left over is the hand's movement.
  if (now - motion.motionAt > 500) Object.assign(g, { x: a.x, y: a.y, z: a.z });
  else {
    g.x += (a.x - g.x) * 0.12;
    g.y += (a.y - g.y) * 0.12;
    g.z += (a.z - g.z) * 0.12;
  }
  motion.motionAt = now;
  countMoves(a.x, a.y, a.z, now);
  const lin = { x: a.x - g.x, y: a.y - g.y, z: a.z - g.z };
  const size = Math.hypot(lin.x, lin.y, lin.z);
  motion.jitter += (size - motion.jitter) * 0.15;
  if (size > SHAKE_THRESHOLD && now - lastShakeAt > SHAKE_GAP_MS) {
    // Only count it when the jolt changes direction, so one push isn't several shakes.
    const reversed = lin.x * lastShake.x + lin.y * lastShake.y + lin.z * lastShake.z <= 0;
    if (reversed) {
      motion.shakes++;
      lastShakeAt = now;
      lastShake = lin;
    }
  }
});

/** Up-and-down movement, whichever way the phone's being held: knee bends and flicks. */
function countMoves(x: number, y: number, z: number, now: number) {
  const { up, gravity: g } = motion;
  // iPhones report gravity the other way round from everything else.
  const along = g.x * up.x + g.y * up.y + g.z * up.z;
  if (Math.abs(along) < 3) return;
  const lift = Math.sign(along) * (x * up.x + y * up.y + z * up.z);
  weight += (lift - weight) * 0.01;
  weight = Math.max(9, Math.min(10.6, weight));
  heave += (lift - weight - heave) * 0.25;
  if (lift - weight > FLICK_JOLT) countFlick(now);
  if (!motion.dipping && heave < -DIP_PUSH && now - lastDipAt > DIP_GAP_MS) motion.dipping = true;
  else if (motion.dipping && heave > DIP_PUSH) {
    // Slowing down at the bottom: that's a knee bend.
    motion.dipping = false;
    motion.dips++;
    lastDipAt = now;
  }
}

/** True while the sensors are actually reporting. */
export function sensorsLive(): boolean {
  return performance.now() - motion.orientationAt < 1000 && motion.beta !== null;
}

type PermissionApi = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** iPhones need a tap to grant motion access, once per page load. */
export function needsMotionPermission(): boolean {
  if (permissionGranted || !window.isSecureContext) return false;
  return typeof (window.DeviceOrientationEvent as unknown as PermissionApi | undefined)?.requestPermission === 'function';
}

/** Call from a tap. Resolves whether or not the player allowed it. */
export async function requestMotionPermission(): Promise<void> {
  const apis = [window.DeviceOrientationEvent, window.DeviceMotionEvent] as unknown as (PermissionApi | undefined)[];
  try {
    const results = await Promise.all(apis.map((api) => (api?.requestPermission ? api.requestPermission() : 'granted')));
    permissionGranted = results.every((r) => r === 'granted');
    permissionRefused = !permissionGranted;
  } catch {
    // Not from a tap: ask again at the next one.
  }
}

/** The player said no. An iPhone won't ask again until the page is opened afresh. */
export const motionRefused = () => permissionRefused;

/** The screen's rotation from the phone's natural (portrait) orientation: 0, 90, 180 or 270. */
export function screenAngle(): number {
  const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
  return ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
}
