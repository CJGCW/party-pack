/** Detour's stamps, for the phone and the TV: a colour each, and an outline inside a unit circle. */
export const STAMP_COLORS = ['#ff5d73', '#5ec8f2', '#4cd37a', '#ffd166', '#b48cff'];
const ring = (n: number, turn = -Math.PI / 2) => Array.from({ length: n }, (_, i): [number, number] => [Math.cos(turn + (i / n) * Math.PI * 2), Math.sin(turn + (i / n) * Math.PI * 2)]);
export const STAMP_SHAPES: [number, number][][] = [
  ring(28).map(([x, y]) => [x * 0.86, y * 0.86]),
  ring(4, Math.PI / 4),
  ring(3).map(([x, y]) => [x * 1.05, y * 1.05 + 0.18]),
  ring(10).map(([x, y], i) => (i % 2 ? [x * 0.45, y * 0.45] : [x * 1.08, y * 1.08])),
  ring(4).map(([x, y]) => [x * 0.8, y * 1.08]),
];
