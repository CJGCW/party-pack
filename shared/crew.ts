import type { Traits } from './critters';

// The players' characters: Wumbles and robots, taking turns round the room. Any game or screen with
// characters in it uses these (drawn in critterArt.ts), never made-up ones.

export interface CrewMember {
  kind: 'w' | 'b';
  traits: Traits;
}

/** The robots' paints, by their first trait, to put a robot on the player with the nearest colour. */
export const BOT_COLORS = [0xff5d73, 0xffc940, 0x46cc74, 0x4fbdf3, 0xb088ff];

/** Round the colour wheel, 0 to 1. */
function hue(color: number) {
  const [r, g, b] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h / 6;
}

/** Who player number `index` is, given their colour. Everyone in a room of eight is different. */
export function crewFor(index: number, color: number): CrewMember {
  const n = Math.floor(index / 2);
  if (index % 2 === 0) return { kind: 'w', traits: [n % 5, (n * 2) % 5, (n * 3 + 1) % 5, (n + 3) % 5] };
  const far = (a: number, b: number) => Math.abs(((hue(a) - hue(b) + 1.5) % 1) - 0.5);
  const paint = BOT_COLORS.reduce((best, c, i) => (far(c, color) < far(BOT_COLORS[best], color) ? i : best), 0);
  return { kind: 'b', traits: [paint, (n + 1) % 5, n % 5, (n * 2 + 1) % 5] };
}
