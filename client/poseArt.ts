// The pose pictures for WoochaWare: someone holding their phone in a ridiculous way, drawn like a
// safety card on a plane. Drawn with a canvas, for the TV and the phones alike.

import type { PoseId } from '../shared/games/woochaware';

type P = [number, number];
type G = CanvasRenderingContext2D;

const INK = '#2a2a3a';
const SKIN = '#f2c49b';
const SHIRT = '#4c6fb1';
const TROUSERS = '#3a3f58';
const PHONE = '#e8412f';

/** Drawn 400 x 400, from the side, facing the TV on the right (or `front`, facing us). */
interface Figure {
  front?: boolean;
  /** Where each hand goes: the near one, then the far one. */
  hands: [P, P];
  /** The middle of the phone, its size, and its turn in degrees. */
  phone: { at: P; w: number; h: number; turn: number };
  /** An arrow for how it moves: from, bend, to. */
  arrow?: [P, P, P];
}

const FIGURES: Record<PoseId, Figure> = {
  remote: { hands: [[232, 206], [150, 246]], phone: { at: [262, 200], w: 70, h: 14, turn: -4 }, arrow: [[306, 196], [326, 192], [346, 190]] },
  candle: { front: true, hands: [[262, 206], [132, 250]], phone: { at: [262, 170], w: 34, h: 72, turn: 0 }, arrow: [[302, 206], [322, 168], [300, 130]] },
  wheel: { front: true, hands: [[256, 190], [144, 190]], phone: { at: [200, 190], w: 104, h: 48, turn: 0 }, arrow: [[318, 232], [336, 190], [312, 152]] },
  tray: { hands: [[250, 214], [146, 250]], phone: { at: [262, 198], w: 72, h: 13, turn: 0 }, arrow: [[232, 168], [262, 152], [294, 168]] },
  hat: { hands: [[222, 62], [178, 62]], phone: { at: [200, 50], w: 78, h: 14, turn: 0 }, arrow: [[300, 70], [312, 120], [300, 170]] },
  trunk: { hands: [[262, 122], [238, 134]], phone: { at: [276, 108], w: 74, h: 14, turn: 0 }, arrow: [[326, 84], [340, 108], [326, 134]] },
  table: { hands: [[176, 236], [160, 246]], phone: { at: [290, 250], w: 66, h: 12, turn: 0 }, arrow: [[290, 226], [280, 168], [232, 118]] },
  holster: { hands: [[222, 254], [150, 240]], phone: { at: [232, 282], w: 15, h: 66, turn: -10 }, arrow: [[262, 300], [312, 280], [318, 222]] },
  sword: { hands: [[246, 196], [240, 212]], phone: { at: [258, 158], w: 15, h: 72, turn: 12 }, arrow: [[290, 118], [328, 138], [330, 184]] },
};

function limb(g: G, from: P, to: P, upper: number, lower: number, bend: number, width: number, color: string) {
  const d = Math.min(upper + lower - 1, Math.hypot(to[0] - from[0], to[1] - from[1]));
  const base = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const a = Math.acos(Math.max(-1, Math.min(1, (upper * upper + d * d - lower * lower) / (2 * upper * d))));
  const joint: P = [from[0] + Math.cos(base + a * bend) * upper, from[1] + Math.sin(base + a * bend) * upper];
  for (const [w, c] of [[width + 7, INK], [width, color]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(...joint);
    g.lineTo(...to);
    g.stroke();
  }
}

function shape(g: G, fill: string, draw: () => void) {
  g.beginPath();
  draw();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.stroke();
}

/** Draws a pose into a 400 x 400 space. `t` (seconds) keeps the arrow moving. */
export function drawPose(g: G, id: PoseId, t = 0) {
  const { front, hands, phone, arrow } = FIGURES[id];
  g.save();
  const table = id === 'table';
  if (table) {
    shape(g, '#c99a5b', () => g.roundRect(222, 258, 150, 16, 4));
    shape(g, '#a97c42', () => g.rect(350, 274, 12, 106));
  }
  const shoulder: P = [200, 164];
  const [near, far] = hands;
  const drawPhone = () => {
    g.save();
    g.translate(...phone.at);
    g.rotate((phone.turn * Math.PI) / 180);
    shape(g, PHONE, () => g.roundRect(-phone.w / 2, -phone.h / 2, phone.w, phone.h, 5));
    if (Math.min(phone.w, phone.h) > 25) {
      g.fillStyle = '#ffd9d3';
      g.fillRect(-phone.w / 2 + 7, -phone.h / 2 + 7, phone.w - 14, phone.h - 14);
    }
    g.restore();
  };

  // Far arm, legs, body, head, near arm.
  if (front) {
    for (const side of [-1, 1]) limb(g, [200 + side * 17, 262], [200 + side * 26, 372], 58, 58, side * -0.2, 24, TROUSERS);
    shape(g, SHIRT, () => g.roundRect(160, 146, 80, 126, 26));
  } else {
    limb(g, shoulder, far, 58, 56, 1, 20, '#3d5a92');
    limb(g, [200, 262], [188, 372], 58, 56, -0.4, 26, '#2f3449');
    limb(g, [200, 262], [214, 372], 58, 56, -0.4, 26, TROUSERS);
    shape(g, SHIRT, () => g.roundRect(170, 146, 62, 126, 26));
  }
  shape(g, SKIN, () => g.ellipse(200, 102, 36, 40, 0, 0, Math.PI * 2));
  shape(g, '#5a3a22', () => {
    g.arc(200, 98, 40, Math.PI, Math.PI * (front ? 2 : 1.86));
    g.quadraticCurveTo(200, 74, 160, 98);
  });
  // A face with no feelings about any of this.
  g.fillStyle = INK;
  for (const x of front ? [186, 214] : [218]) {
    g.beginPath();
    g.arc(x, 102, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = INK;
  g.lineWidth = 3.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(front ? 190 : 212, 122);
  g.lineTo(front ? 210 : 226, 122);
  g.stroke();

  if (front) {
    // Elbows out.
    limb(g, [234, 166], near, 46, 46, -1, 20, SHIRT);
    limb(g, [166, 166], far, 46, 46, 1, 20, SHIRT);
    drawPhone();
  } else {
    if (id !== 'tray') drawPhone();
    limb(g, shoulder, near, 58, 56, 1, 20, SHIRT);
    if (id === 'tray') drawPhone();
  }
  for (const [x, y] of hands) shape(g, SKIN, () => g.arc(x, y, 11, 0, Math.PI * 2));

  if (arrow) {
    const [a, b, c] = arrow;
    g.strokeStyle = PHONE;
    g.lineWidth = 7;
    g.setLineDash([14, 11]);
    g.lineDashOffset = -t * 40;
    g.beginPath();
    g.moveTo(...a);
    g.quadraticCurveTo(...b, ...c);
    g.stroke();
    g.setLineDash([]);
    const turn = Math.atan2(c[1] - b[1], c[0] - b[0]);
    g.translate(...c);
    g.rotate(turn);
    g.fillStyle = PHONE;
    g.beginPath();
    g.moveTo(18, 0);
    g.lineTo(-7, -13);
    g.lineTo(-7, 13);
    g.fill();
  }
  g.restore();
}
