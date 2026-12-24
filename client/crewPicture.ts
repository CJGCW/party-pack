import { crewFor } from '../shared/crew';
import { standaloneSvg } from '../shared/critterArt';

/** A picture of player number `seat`'s character, for a page (as an image's `src`). */
export function crewPicture(seat: number, color: string, px = 240) {
  const { kind, traits } = crewFor(Math.max(0, seat), parseInt(color.slice(1), 16));
  return `data:image/svg+xml;base64,${btoa(standaloneSvg(kind, traits, px, { shadow: false }))}`;
}
