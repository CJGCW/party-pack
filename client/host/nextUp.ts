import Phaser from 'phaser';
import type { RoomState } from '../../shared/protocol';
import { MODIFIERS, type PlayedModifier, type WindowState } from '../../shared/tickets/modifiers';
import { crewPicture } from '../crewPicture';
import { HEIGHT, WIDTH, hex, text } from './theme';

const GOLD = '#ffd166';
const SOFT = '#d5cff5';
type Thing = Phaser.GameObjects.GameObject;

/** Someone's character, in a square with its top left corner at (x, y), sharp at that size. */
export function face(scene: Phaser.Scene, room: { players: { id: string; color: string }[] }, id: string, x: number, y: number, size: number) {
  const image = scene.add.image(x, y, '__WHITE').setOrigin(0).setVisible(false);
  const seat = room.players.findIndex((p) => p.id === id);
  if (seat < 0) return image;
  const { color } = room.players[seat];
  const px = size > 120 ? 400 : 160;
  const key = `face-${seat}-${color}-${px}`;
  const ready = () => image.active && image.setTexture(key).setDisplaySize(size, size).setVisible(true);
  if (scene.textures.exists(key)) ready();
  else {
    const event = Phaser.Textures.Events.ADD_KEY + key;
    const loading = scene.textures.listenerCount(event) > 0;
    scene.textures.once(event, () => queueMicrotask(ready));
    if (!loading) scene.textures.addBase64(key, crewPicture(seat, color, px));
  }
  return image;
}

/** Shrinks a line until it fits, then cuts it short if it still doesn't. */
export function fit(t: Phaser.GameObjects.Text, width: number, least = 20, height = Infinity) {
  let size = parseInt(String(t.style.fontSize), 10);
  while ((t.width > width || t.height > height) && size > least) t.setFontSize((size -= 2));
  for (let s = t.text; t.width > width && s.length > 1; ) t.setText(`${(s = s.slice(0, -1)).trimEnd()}…`);
  return t;
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** What the things played add up to, in words. */
function meaning(played: PlayedModifier[], name: (id: string) => string) {
  const has = (id: string) => played.some((p) => p.id === id);
  const hunts = played.filter((p) => p.bounties);
  const out: string[] = [];
  if (has('double')) out.push(`Everyone’s tickets are doubled${hunts.length ? `, and so ${hunts.length > 1 ? 'are the bounties' : 'is the bounty'}` : ''}.`);
  const callers = played.filter((p) => p.id === 'call').map((p) => name(p.playerId));
  if (callers.length) out.push(`${list(callers)} called it: triple tickets for winning, none for losing.`);
  if (has('all')) out.push('The winner takes everyone’s tickets.');
  return out.join(' ');
}

/**
 * The game that's come up, with everything that's been played on it and who's still deciding.
 * Returns the countdown, for the scene to keep up to date.
 */
export function drawNextUp(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, room: RoomState, w: WindowState | null, title: string, pickedBy: string | null) {
  layer.removeAll(true);
  const add = <T extends Thing>(o: T) => (layer.add(o), o);
  const name = (id: string) => room.players.find((p) => p.id === id)?.name ?? '?';
  add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x140f2e).setOrigin(0));
  add(text(scene, 72, 88, pickedBy ? `Next up, picked by ${name(pickedBy)}` : 'Next up', 44, SOFT).setOrigin(0, 0.5));
  add(fit(text(scene, 72, 204, title, 170, '#ffffff', { fontStyle: '700' }).setOrigin(0, 0.5), 1500, 60));
  add(scene.add.graphics().lineStyle(16, hex(GOLD), 1).strokeCircle(1753, 159, 87));
  const clock = add(text(scene, 1753, 159, '', 96, '#ffffff', { fontStyle: '700' }));
  const played = w?.played.filter((p) => p.id !== 'next') ?? [];

  // What the loser would have to do, a bar each.
  const hunts = played.filter((p) => p.bounties);
  const gap = 20;
  const barH = Math.min(196, (430 - gap * (hunts.length - 1)) / Math.max(1, hunts.length));
  let y = 330;
  hunts.forEach((p, i) => {
    const top = y + i * (barH + gap);
    const small = barH < 150;
    add(scene.add.graphics().fillStyle(0x8f1d3c, 1).fillRoundedRect(72, top, WIDTH - 144, barH, small ? 22 : 34));
    const who = p.pick === undefined ? 'The loser has to' : p.pick ? `If ${name(p.pick)} comes last, they have to` : `${name(p.playerId)} is picking who’ll lose. They’d have to`;
    const label = text(scene, WIDTH - 116, top + barH / 2, small ? MODIFIERS.bounty.name : MODIFIERS.bounty.name.replace(' ', '\n'), small ? 36 : 52, GOLD, { fontStyle: '700', align: 'right', lineSpacing: -12 }).setOrigin(1, 0.5);
    add(label);
    const room_ = WIDTH - 144 - 88 - label.width - 40;
    add(fit(text(scene, 116, top + barH * 0.25, who, small ? 28 : 40, '#ffd9e2').setOrigin(0, 0.5), room_));
    const what = text(scene, 116, top + barH * 0.64, p.bounties!.join(' and '), small ? 44 : 78, '#ffffff', { fontStyle: '700', wordWrap: { width: room_ }, lineSpacing: -10 }).setOrigin(0, 0.5);
    add(fit(what, room_, 22, barH * 0.68));
  });
  y += hunts.length ? hunts.length * (barH + gap) + 16 : 60;

  // Who's played what.
  if (played.length) {
    const across = played.length <= 4 ? Math.max(2, played.length) : Math.ceil(played.length / 2);
    const down = Math.ceil(played.length / across);
    const between = 28;
    const cw = (WIDTH - 144 - between * (across - 1)) / across;
    const ch = down > 1 || hunts.length > 1 ? 120 : 178;
    played.forEach((p, i) => {
      const x = 72 + (i % across) * (cw + between);
      const top = y + Math.floor(i / across) * (ch + 20);
      const pic = ch * 0.73;
      add(scene.add.graphics().fillStyle(0x2c2366, 1).fillRoundedRect(x, top, cw, ch, 30));
      add(face(scene, room, p.playerId, x + 24, top + (ch - pic) / 2, pic));
      const left = x + 24 + pic + 20;
      add(fit(text(scene, left, top + ch * 0.32, `${name(p.playerId)} played`, ch > 150 ? 38 : 28, SOFT).setOrigin(0, 0.5), cw - pic - 60));
      add(fit(text(scene, left, top + ch * 0.66, MODIFIERS[p.id].name, ch > 150 ? 54 : 38, GOLD, { fontStyle: '700' }).setOrigin(0, 0.5), cw - pic - 60));
    });
  } else if (w) {
    add(text(scene, 72, 520, 'Got something to play on this? It’s on your phone.', 54, '#ffffff', { fontStyle: '500' }).setOrigin(0, 0.5));
  }

  if (!w) {
    if (pickedBy) add(face(scene, room, pickedBy, WIDTH / 2 - 260, 440, 520));
    return clock;
  }
  const words = meaning(played, name);
  if (words) add(fit(text(scene, 72, 955, words, 44, '#ffffff', { fontStyle: '500', wordWrap: { width: WIDTH - 144 } }).setOrigin(0, 0.5), WIDTH - 144, 26, 110));
  add(fit(text(scene, 72, 1034, w.waiting.length ? `Deciding: ${list(w.waiting.map(name))}` : 'Here we go!', 34, SOFT, { fontStyle: '500' }).setOrigin(0, 0.5), WIDTH - 144));
  return clock;
}
