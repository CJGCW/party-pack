import type { Maze } from '../../shared/games/wrongTurn';

// A first-person view of a maze of square cells, drawn the old way: a ray for each column of the
// picture finds the wall there and how far off it is, and the floor and ceiling fill in the rest.
// It's drawn small and scaled up, which is quick on a phone and looks right for it.

export const VIEW = 240;
/** Half how wide the view is, at a distance of 1. */
const PLANE = 0.72;
/** How many pixels tall something 1 high is, at a distance of 1. */
const LENS = VIEW / 2 / PLANE;
const TEX = 64;

export interface Look {
  brick: [number, number, number];
  mortar: [number, number, number];
  floor: [number, number, number];
  ceiling: [number, number, number];
}

/** Each round's maze is a different place. */
export const LOOKS: Look[] = [
  { brick: [176, 18, 22], mortar: [222, 214, 210], floor: [216, 150, 24], ceiling: [206, 208, 214] },
  { brick: [72, 118, 74], mortar: [38, 52, 44], floor: [122, 104, 84], ceiling: [96, 112, 128] },
  { brick: [92, 66, 160], mortar: [34, 24, 66], floor: [58, 128, 140], ceiling: [70, 58, 104] },
];

/** Something standing in the maze (or hanging in it): a square picture that always faces us. */
export interface Sprite {
  x: number;
  y: number;
  image: ImageData;
  /** How tall it is (a corridor's 1). */
  size: number;
}

export interface Eye {
  x: number;
  y: number;
  /** Radians, 0 is along x and round clockwise. */
  angle: number;
}

const rgb = (r: number, g: number, b: number) => (255 << 24) | (Math.max(0, Math.min(255, b)) << 16) | (Math.max(0, Math.min(255, g)) << 8) | Math.max(0, Math.min(255, r));

/** The same speckles every time. */
function speckle(x: number, y: number, n = 0) {
  const h = Math.imul(x * 374761393 + y * 668265263 + n * 2147483647, 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
}

function texture(paint: (x: number, y: number) => [number, number, number]) {
  const out = new Uint32Array(TEX * TEX);
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) out[y * TEX + x] = rgb(...paint(x, y));
  return out;
}

function textures(look: Look) {
  const tint = (c: [number, number, number], by: number): [number, number, number] => [c[0] + by, c[1] + by, c[2] + by];
  return {
    // Four courses of bricks, every other one shifted along by half, lit from the top left.
    wall: texture((x, y) => {
      const row = Math.floor(y / 16);
      const [bx, by] = [(x + (row % 2) * 16) % 32, y % 16];
      if (bx < 3 || by < 3) return tint(look.mortar, (speckle(x, y) - 0.5) * 44);
      const lit = bx === 3 || by === 3 ? 34 : bx > 29 || by > 13 ? -42 : 0;
      const each = (speckle(Math.floor((x + (row % 2) * 16) / 32) % 2, row, 5) - 0.5) * 26;
      return tint(look.brick, lit + each + (speckle(x, y, 1) - 0.5) * 30);
    }),
    // The way out: a bright doorway in the wall.
    door: texture((x, y) => {
      const arch = Math.hypot((x - 32) / 21, y < 26 ? (y - 26) / 20 : 0);
      if (arch < 1) {
        const glow = 1 - arch * 0.35;
        return [255 * glow, 250 * glow, 190 * glow + 40];
      }
      if (arch < 1.22) return [255, 190, 40];
      return tint(look.brick, -30 + (speckle(x, y) - 0.5) * 30);
    }),
    floor: texture((x, y) => tint(look.floor, (speckle(x >> 1, y >> 1, 2) - 0.5) * 22 + (speckle(x, y, 3) - 0.5) * 10)),
    ceiling: texture((x, y) => tint(look.ceiling, (x % 32 < 1 || y % 32 < 1 ? -52 : 0) + (speckle(x, y, 4) - 0.5) * 74)),
  };
}

export function maze3d() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = VIEW;
  const ctx = canvas.getContext('2d')!;
  const picture = ctx.createImageData(VIEW, VIEW);
  const px = new Uint32Array(picture.data.buffer);
  const depth = new Float32Array(VIEW);
  const looks = new Map<Look, ReturnType<typeof textures>>();

  /** A color with some of its light gone: `light` out of 256. */
  const dim = (c: number, light: number) => (255 << 24) | (((((c >> 16) & 255) * light) >> 8) << 16) | (((((c >> 8) & 255) * light) >> 8) << 8) | (((c & 255) * light) >> 8);
  const lightAt = (d: number) => Math.max(70, Math.min(256, 285 - d * 27));

  return {
    canvas,
    draw(maze: Maze, look: Look, eye: Eye, sprites: Sprite[], bob = 0) {
      let tex = looks.get(look);
      if (!tex) looks.set(look, (tex = textures(look)));
      const [dx, dy] = [Math.cos(eye.angle), Math.sin(eye.angle)];
      const [sx, sy] = [-dy * PLANE, dx * PLANE];
      const middle = VIEW / 2 + bob;

      // The floor and the ceiling, a row at a time: everything on a row's the same way off.
      for (let y = 0; y < VIEW; y++) {
        const below = y + 0.5 - middle;
        const far = (LENS * 0.5) / Math.max(0.5, Math.abs(below));
        const t = below > 0 ? tex.floor : tex.ceiling;
        const light = lightAt(far);
        const [stepX, stepY] = [(far * 2 * sx) / VIEW, (far * 2 * sy) / VIEW];
        let fx = eye.x + far * (dx - sx);
        let fy = eye.y + far * (dy - sy);
        const row = y * VIEW;
        for (let x = 0; x < VIEW; x++) {
          px[row + x] = dim(t[(((fy * TEX) | 0) & 63) * TEX + (((fx * TEX) | 0) & 63)], light);
          fx += stepX;
          fy += stepY;
        }
      }

      for (let x = 0; x < VIEW; x++) {
        const across = (2 * (x + 0.5)) / VIEW - 1;
        const [rx, ry] = [dx + sx * across, dy + sy * across];
        let [cx, cy] = [Math.floor(eye.x), Math.floor(eye.y)];
        const [ax, ay] = [Math.abs(1 / rx), Math.abs(1 / ry)];
        const [gx, gy] = [rx < 0 ? -1 : 1, ry < 0 ? -1 : 1];
        let nx = (rx < 0 ? eye.x - cx : cx + 1 - eye.x) * ax;
        let ny = (ry < 0 ? eye.y - cy : cy + 1 - eye.y) * ay;
        let side = 0;
        let cell = 0;
        // From cell to cell till there's a wall.
        for (let n = 0; n < 80 && !cell; n++) {
          if (nx < ny) {
            nx += ax;
            cx += gx;
            side = 0;
          } else {
            ny += ay;
            cy += gy;
            side = 1;
          }
          cell = cx < 0 || cy < 0 || cx >= maze.size || cy >= maze.size ? 1 : maze.cells[cy * maze.size + cx];
        }
        const d = Math.max(0.02, side ? ny - ay : nx - ax);
        depth[x] = d;
        const at = side ? eye.x + d * rx : eye.y + d * ry;
        const u = Math.min(63, ((at - Math.floor(at)) * TEX) | 0);
        const t = cell === 2 ? tex.door : tex.wall;
        const light = cell === 2 ? 256 : lightAt(d) * (side ? 0.78 : 1);
        const tall = LENS / d;
        const top = middle - tall / 2;
        const [from, to] = [Math.max(0, Math.ceil(top)), Math.min(VIEW, Math.ceil(top + tall))];
        const step = TEX / tall;
        let v = (from - top) * step;
        for (let y = from; y < to; y++) {
          px[y * VIEW + x] = dim(t[(v & 63) * TEX + u], light);
          v += step;
        }
      }

      const ahead = sprites.map((s) => ({ ...s, d: (s.x - eye.x) * dx + (s.y - eye.y) * dy, a: ((s.x - eye.x) * -dy + (s.y - eye.y) * dx) / PLANE })).sort((a, b) => b.d - a.d);
      for (const s of ahead) {
        if (s.d < 0.15) continue;
        const tall = (LENS * s.size) / s.d;
        const left = (VIEW / 2) * (1 + s.a / s.d) - tall / 2;
        const top = middle + (LENS * 0.5) / s.d - tall;
        const data = new Uint32Array(s.image.data.buffer);
        const n = s.image.width;
        const light = Math.max(150, lightAt(s.d));
        for (let x = Math.max(0, Math.ceil(left)); x < Math.min(VIEW, left + tall); x++) {
          if (s.d > depth[x]) continue;
          const u = Math.min(n - 1, (((x - left) / tall) * n) | 0);
          for (let y = Math.max(0, Math.ceil(top)); y < Math.min(VIEW, top + tall); y++) {
            const c = data[Math.min(n - 1, (((y - top) / tall) * n) | 0) * n + u];
            if (c >>> 24 > 127) px[y * VIEW + x] = dim(c, light);
          }
        }
      }
      ctx.putImageData(picture, 0, 0);
    },
  };
}
