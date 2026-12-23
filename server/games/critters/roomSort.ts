import { wumble, type Piece, type Traits } from '../../../shared/critters';
import { ROOM_LEVELS, ROOM_SORT, type RoomState } from '../../../shared/games/critterGames';
import { critterGame, randInt, randomParty, shuffled, type Board } from './engine';

export interface RoomPuzzle {
  rows: number;
  cols: number;
  doors: number;
  guests: Traits[];
  /** The traits that decide the tower, the floor and the door (as many as this level uses). */
  rule: number[];
  boarded: boolean[];
  /** A way to give everyone a room. */
  dealt: number[];
}
interface RoomBoard extends Board {
  room: (number | null)[];
  refused: number[][];
}

type Shape = Pick<RoomPuzzle, 'rows' | 'cols' | 'doors'>;
/** A room's tower, floor and door, in the order of `rule`. */
export function placeOf({ cols, doors }: Shape, room: number) {
  return [Math.floor(room / doors) % cols, Math.floor(room / (cols * doors)), room % doors];
}

export function makeRooms(level: number): RoomPuzzle {
  const { rows, cols, doors, boarded: most } = ROOM_LEVELS[level - 1];
  const used = level === 1 ? 1 : doors > 1 ? 3 : 2;
  const guests = randomParty();
  // Only things with some variety count, if there are enough of them.
  const variety = (trait: number) => new Set(guests.map((t) => t[trait])).size;
  const varied = shuffled([0, 1, 2, 3].filter((t) => variety(t) >= 4));
  const rule = [...varied, ...shuffled([0, 1, 2, 3].filter((t) => !varied.includes(t)))].slice(0, used);
  // One way it could all go, with each option given a tower, a floor or a door.
  const given = rule.map(() => shuffled([0, 1, 2, 3, 4]));
  const dealt = guests.map((t) => {
    const [col, row = 0, door = 0] = rule.map((trait, k) => given[k][t[trait]]);
    return (row * cols + col) * doors + door;
  });
  const total = rows * cols * doors;
  // Some of the rooms nobody would need are boarded up.
  const empty = shuffled(Array.from({ length: total }, (_, r) => r).filter((r) => !dealt.includes(r)));
  const closed = empty.slice(0, most ? Math.min(most, 1 + randInt(empty.length)) : 0);
  return { rows, cols, doors, guests, rule, boarded: Array.from({ length: total }, (_, r) => closed.includes(r)), dealt };
}

/**
 * Whether a guest can have a room, going by who's in already. A tower takes on whatever its first
 * guest has, and so does a floor or a door: nothing's fixed until someone's in it.
 */
export function welcome(z: RoomPuzzle, room: (number | null)[], guest: number, wants: number) {
  const at = placeOf(z, wants);
  return z.rule.every((trait, k) =>
    room.every((r, g) => r === null || (z.guests[g][trait] === z.guests[guest][trait]) === (placeOf(z, r)[k] === at[k])),
  );
}

export const roomSort = critterGame<RoomPuzzle, RoomBoard>({
  info: ROOM_SORT,
  levels: ROOM_LEVELS,
  make: makeRooms,
  board: (z) => ({ got: 0, goal: z.guests.length, room: z.guests.map(() => null), refused: z.guests.map(() => []) }),
  input(z, b, raw) {
    const input = raw as { type?: string; guest?: number; room?: number };
    const { guest, room } = input;
    if (input.type !== 'room' || !Number.isInteger(guest) || guest! < 0 || guest! >= z.guests.length || b.room[guest!] !== null) return false;
    if (!Number.isInteger(room) || room! < 0 || room! >= z.boarded.length || z.boarded[room!] || b.refused[guest!].includes(room!)) return false;
    if (welcome(z, b.room, guest!, room!)) {
      b.room = b.room.map((r, g) => (g === guest ? room! : r));
      b.got++;
      b.note = { text: 'Checked in!', kind: 'good' };
    } else {
      b.refused[guest!].push(room!);
      b.triesLeft--;
      b.note = b.triesLeft ? { text: "They don't belong in that room. The clock moves on.", kind: 'bad' } : { text: "It's midnight, and the doors are locked.", kind: 'bad' };
    }
    return true;
  },
  phone(z, b, reveal): RoomState {
    const room = reveal && b.got < b.goal ? z.dealt : b.room;
    return {
      rows: z.rows,
      cols: z.cols,
      doors: z.doors,
      boarded: z.boarded,
      rooms: z.boarded.map((_, r) => z.guests.filter((_, g) => room[g] === r)),
      guests: z.guests.map((t, i) => ({ t, room: room[i], refused: b.refused[i] })),
      rule: reveal ? z.rule : null,
    };
  },
  stage(z, reveal) {
    if (!reveal || z.doors > 1) return [{ pieces: z.guests.map((t) => wumble(t)), cols: 8 }];
    const pieces = z.boarded.map((shut, r): Piece => {
      const g = z.dealt.indexOf(r);
      return shut || g < 0 ? { k: 'x', dim: !shut } : wumble(z.guests[g]);
    });
    return [{ label: 'A guest from each room', pieces, cols: z.cols * z.doors }];
  },
});
