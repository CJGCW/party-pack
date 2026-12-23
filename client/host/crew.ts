// The players' characters on the TV: Wumbles and robots, taking turns round the room. Any game with
// characters in it uses these (drawn in shared/critterArt.ts), never made-up ones.

import Phaser from 'phaser';
import { STANDALONE_BOX, standaloneSvg } from '../../shared/critterArt';
import type { Traits } from '../../shared/critters';

export interface CrewMember {
  kind: 'w' | 'b';
  traits: Traits;
}

/** The robots' paints, by their first trait, to put a robot on the player with the nearest colour. */
export const BOT_COLORS = [0xff5d73, 0xffc940, 0x46cc74, 0x4fbdf3, 0xb088ff];
/** Pixels across for the textures. */
const ART_PX = 320;
/** Where the feet are in the picture, as a share of its height. */
const FEET = (STANDALONE_BOX / 2 + 48) / STANDALONE_BOX;

/** Who player number `index` is, given their colour. Everyone in a room of eight is different. */
export function crewFor(index: number, color: number): CrewMember {
  const n = Math.floor(index / 2);
  if (index % 2 === 0) return { kind: 'w', traits: [n % 5, (n * 2) % 5, (n * 3 + 1) % 5, (n + 3) % 5] };
  const hue = (c: number) => Phaser.Display.Color.IntegerToColor(c).h;
  const far = (a: number, b: number) => Math.abs(((hue(a) - hue(b) + 1.5) % 1) - 0.5);
  const paint = BOT_COLORS.reduce((best, c, i) => (far(c, color) < far(BOT_COLORS[best], color) ? i : best), 0);
  return { kind: 'b', traits: [paint, (n + 1) % 5, n % 5, (n * 2 + 1) % 5] };
}

/** Ways one can look other than their own colours: turned to stone, white as snow, or blue with fright. */
export type Look = 'stone' | 'snow' | 'scared';
const LOOKS: Record<Look, string> = {
  stone: '.27 .5 .1 0 .02 .26 .5 .1 0 .01 .3 .52 .12 0 .06 0 0 0 1 0',
  snow: '.3 .35 .1 0 .36 .28 .38 .1 0 .38 .22 .34 .16 0 .46 0 0 0 1 0',
  scared: '.2 .2 .1 0 .02 .24 .3 .12 0 .08 .3 .4 .3 0 .36 0 0 0 1 0',
};

/** The key of a texture of one of them, and a call once it's ready (straight away if it is). */
function crewTexture(scene: Phaser.Scene, member: CrewMember, ready: () => void, px = ART_PX, look?: Look) {
  const key = `crew-${member.kind}-${member.traits.join('')}${px === ART_PX ? '' : `-${px}`}${look ? `-${look}` : ''}`;
  if (scene.textures.exists(key)) {
    ready();
    return key;
  }
  const had = scene.textures.listenerCount(Phaser.Textures.Events.ADD_KEY + key) > 0;
  scene.textures.once(Phaser.Textures.Events.ADD_KEY + key, ready);
  if (had) return key;
  let svg = standaloneSvg(member.kind, member.traits, px, { shadow: false });
  if (look) {
    svg = svg
      .replace('</defs>', `<filter id="look" x="-60" y="-60" width="120" height="120" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feColorMatrix values="${LOOKS[look]}"/></filter></defs><g filter="url(#look)">`)
      .replace('</svg>', '</g></svg>');
  }
  scene.textures.addBase64(key, `data:image/svg+xml;base64,${btoa(svg)}`);
  return key;
}

/** A picture of one of them. It's hidden until the art's ready and `placeCrew` puts it somewhere. */
export function addCrew(scene: Phaser.Scene, member: CrewMember) {
  const image = scene.add.image(0, 0, '__WHITE').setVisible(false).setData('ready', false);
  const key: string = crewTexture(scene, member, () => {
    // (In a moment, if it's ready straight away: `key` isn't set yet.)
    queueMicrotask(() => image.active && image.setTexture(key).setOrigin(0.5, FEET).setData('ready', true));
  });
  return image;
}

/** Stands one at (x, y), `tall` pixels high, leaning by `lean` radians. */
export function placeCrew(image: Phaser.GameObjects.Image, x: number, y: number, tall: number, lean = 0, alpha = 1) {
  image.setVisible(image.getData('ready') as boolean).setPosition(x, y).setRotation(lean).setAlpha(alpha);
  image.setDisplaySize((tall * STANDALONE_BOX) / 100, (tall * STANDALONE_BOX) / 100);
}

export interface Pose {
  /** Leaning (or turned) by this many radians. */
  lean?: number;
  alpha?: number;
  look?: Look;
  /** A colour to tint them, e.g. a flash of red. */
  tint?: number;
  /** Stretched this many times as tall (and thinner to match), or squashed. */
  stretch?: number;
  /** (x, y) is their middle, not their feet, and they turn about it. */
  middle?: boolean;
}

/**
 * Everyone on one board or in one world, for games that draw afresh every frame. Each frame: `begin`,
 * `put` whoever's there, `end`. Later ones go in front, and `front` (cleared by `begin`) is over them all.
 */
export class Cast {
  readonly front: Phaser.GameObjects.Graphics;
  private images = new Map<string, Phaser.GameObjects.Image>();
  private seen = new Set<string>();
  private px: number;

  /** They go in `layer`, over what's there now. `tall` is about how many screen pixels tall they'll be, to draw them that sharp. */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Container,
    tall: number,
  ) {
    this.front = scene.add.graphics();
    layer.add(this.front);
    this.px = [48, 96, 192, ART_PX].find((px) => px >= tall * 1.3) ?? 480;
  }

  begin() {
    this.seen.clear();
    return this.front.clear();
  }

  /** Has a look's picture ready before it's needed, so it doesn't blink as it changes. */
  ready(member: CrewMember, look: Look) {
    crewTexture(this.scene, member, () => {}, this.px, look);
  }

  /** Puts one at (x, y), `tall` high in the layer's units. `id` says which it is from frame to frame. */
  put(id: string, member: CrewMember, x: number, y: number, tall: number, { lean = 0, alpha = 1, look, tint = 0xffffff, stretch = 1, middle = false }: Pose = {}) {
    let image = this.images.get(id);
    if (!image) {
      image = this.scene.add.image(0, 0, '__WHITE').setVisible(false);
      this.layer.add(image);
      this.images.set(id, image);
    }
    this.seen.add(id);
    const key = crewTexture(this.scene, member, () => {}, this.px, look);
    const there = this.scene.textures.exists(key);
    if (there && image.texture.key !== key) image.setTexture(key);
    const size = (tall * STANDALONE_BOX) / 100;
    image
      .setVisible(there)
      .setOrigin(0.5, middle ? 0.5 : FEET)
      .setPosition(x, y)
      .setRotation(lean)
      .setAlpha(alpha)
      .setTint(tint)
      .setDisplaySize(size / Math.sqrt(stretch), size * stretch);
    this.layer.moveBelow<Phaser.GameObjects.GameObject>(image, this.front);
  }

  end() {
    for (const [id, image] of this.images) if (!this.seen.has(id)) image.setVisible(false);
  }
}

/** A disc in a player's colour under their feet, so everyone can find theirs. */
export function spot(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, color: number, alpha = 1) {
  g.fillStyle(0x140f2e, 0.75 * alpha).fillEllipse(x, y, w + 8, w * 0.36 + 8);
  g.fillStyle(color, alpha).fillEllipse(x, y, w, w * 0.36);
}
