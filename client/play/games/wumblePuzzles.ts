import { PAINTS, TRAIT_BADGES, wumble, type CritterPlayerView, type Piece, type Traits } from '../../../shared/critters';
import { LENS_SLOTS, TURTLE_TRIPS } from '../../../shared/games/critterGames';
import type {
  Dir,
  DoorsState,
  Feature,
  Lens,
  LensState,
  LineUpState,
  LookalikeState,
  PickyState,
  RoomState,
  SeatingState,
  StonesState,
  SwitchState,
} from '../../../shared/games/critterGames';
import { PUZZLE_SCENES } from '../backdrop';
import { critterScreen, grid, pieceAt, pieceIcon, svgEl, tile, type CritterUi } from '../critterScreen';
import { h } from '../dom';

/** What a seat, a room or a square is filled with: daylight, so purple Wumbles stand out. */
const DAY = '#e3f1ea';
const LINE = '#6a6496';
const RED = '#ff5d73';
const GOLD = '#ffd166';
const TRAITS = ['shape', 'hat', 'eyes', 'feet'];

const live = (v: CritterPlayerView<unknown>) => v.phase === 'play' && !v.done;
const button = (label: string, click: () => void, disabled = false, secondary = false) => {
  const b = h('button', { type: 'button', class: `cr-go${secondary ? ' secondary' : ''}` }, label) as HTMLButtonElement;
  b.disabled = disabled;
  b.addEventListener('click', click);
  return b;
};
/** Makes a shape take taps. */
function tap<E extends SVGElement>(el: E, click: () => void) {
  el.addEventListener('click', click);
  el.style.cursor = 'pointer';
  return el;
}
/** A plain Wumble showing one option: "wearing a crown". */
const chip = ({ trait, value }: Feature) => {
  const t = [-1, -1, -1, -1];
  t[trait] = value;
  return wumble(t);
};
/** A labelled patch for one group of things. */
const box = (label: string, kind: string, ...children: Node[]) => h('div', { class: `cr-box ${kind}` }, h('b', {}, label), ...children);
const none = (text: string) => h('div', { class: 'cr-none' }, text);
const square = (x: number, y: number, size: number, attrs: Record<string, string | number>) => svgEl('rect', { x: x - size / 2, y: y - size / 2, width: size, height: size, rx: size / 8, ...attrs });

export const createTwoDoors = critterScreen<DoorsState>(
  (ui: CritterUi) => {
    let picked: number | null = null;
    ui.hint = 'Pick a Wumble, then a door.';
    return (v) => {
      const s = v.state;
      if (picked !== null && s.critters[picked].door !== null) picked = null;
      const doors = [0, 1].map((d) => {
        const inside = s.critters.filter((c, i) => (s.answer ? s.answer[i] === d : c.door === d));
        const refused = picked !== null && s.critters[picked].refused.includes(d);
        const door = h('button', { type: 'button', class: `cr-doorway${refused ? ' dim' : picked !== null ? ' ready' : ''}` }, h('b', {}, `Door ${'AB'[d]}`));
        // At the end, the doors say what they were after.
        if (s.rule && s.rule.door !== d) door.append(h('span', {}, 'wanted anyone else'));
        if (s.rule?.door === d) door.append(h('span', {}, s.rule.features.length > 1 ? 'wanted any of these' : 'wanted this'), grid(4, ...s.rule.features.map((f) => pieceIcon(chip(f)))));
        door.append(inside.length ? grid(4, ...inside.map((c) => pieceIcon(wumble(c.t)))) : h('span', {}, 'nobody yet'));
        door.addEventListener('click', () => picked !== null && live(v) && !refused && ui.send({ type: 'send', critter: picked, door: d }));
        return door;
      });
      const waiting = s.critters.flatMap((c, i) =>
        c.door !== null || s.answer ? [] : [tile(wumble(c.t), { on: picked === i, badge: c.refused.map((d) => `✖${'AB'[d]}`).join(' '), click: live(v) ? () => ((picked = i), ui.redraw()) : undefined })],
      );
      ui.stage.replaceChildren(h('div', { class: 'cr-two' }, ...doors), grid(6, ...waiting));
    };
  },
  PUZZLE_SCENES['two-doors'],
  ['Tap a Wumble, then a door.', 'Both doors are fussy, and they’re exact opposites. Whoever one turns away, the other lets in.', 'Everyone who got in stays on show. Look for what they share that nobody in the other door has.', 'The sixth time someone’s turned away, both doors shut for good.'],
);

export const createPickyEater = critterScreen<PickyState>(
  (ui: CritterUi) => {
    let picks: number[] = [];
    ui.hint = 'Tap toppings, then serve.';
    return (v) => {
      const s = v.state;
      const food = (list: number[]) => list.map((p) => s.toppings[p]).join(' ');
      if (s.wants) {
        ui.stage.replaceChildren(...s.customers.map((c, i) => h('div', { class: 'cr-order' }, tile(wumble(c.t), { good: c.happy }), h('span', { class: 'cr-food' }, food(s.wants![i])))));
        return;
      }
      const foods = s.toppings.map((f, i) => {
        const b = h('button', { type: 'button', class: `cr-tile cr-topping${picks.includes(i) ? ' on' : ''}` }, f);
        b.addEventListener('click', () => {
          picks = picks.includes(i) ? picks.filter((p) => p !== i) : [...picks, i];
          ui.redraw();
        });
        return b;
      });
      const plate = (p: { picks: number[] }) => h('div', { class: 'cr-plate' }, food(p.picks));
      // A plate they like piles up beside whoever liked it. Everything else goes in the bin.
      const customers = s.customers.map((c, i) => {
        const face = tile(wumble(c.t), { good: c.happy });
        if (c.happy) face.append(h('span', { class: 'cr-mood' }, 'Happy!'));
        const liked = s.plates.filter((p) => p.who === i && (c.happy ? p.full : true));
        return h('div', { class: 'cr-eater' }, face, ...(liked.length ? liked.map(plate) : [none('no likes yet')]));
      });
      const bin = s.plates.filter((p) => p.who === null);
      const same = (p: { picks: number[] }) => [...p.picks].sort((a, b) => a - b).join() === [...picks].sort((a, b) => a - b).join();
      const again = s.plates.some(same);
      ui.stage.replaceChildren(
        box('Plates they like, but want more on', 'more', grid(s.customers.length, ...customers)),
        grid(4, ...foods),
        button(again ? 'You’ve served that one' : 'Serve!', () => (ui.send({ type: 'serve', picks }), (picks = []), ui.redraw()), !picks.length || again || !live(v)),
        box('In the bin: nobody likes everything on these', 'yuck', h('div', { class: 'cr-bin' }, ...(bin.length ? bin.map(plate) : [none('nothing yet')]))),
        box(v.triesLeft ? 'Your party' : 'No more free goes: each bad plate costs you the first one', '', grid(8, ...s.party.map((t) => pieceIcon(wumble(t))))),
      );
    };
  },
  PUZZLE_SCENES['picky-eater'],
  ['Tap toppings to build a plate, then serve it. Every customer gets a look at it.', 'If one likes everything on it but wants more, it stays beside them.', 'If nobody likes everything on it, it goes in the bin. No two customers like the same topping.', 'Each heart is a free go. Once they’re gone, every plate that isn’t just right costs you a Wumble.', 'Feed everybody, and whoever’s left gets through.'],
);

export const createSeatingChart = critterScreen<SeatingState>(
  (ui: CritterUi) => {
    let picked: number | null = null;
    /** The seat last asked for, until we hear back. */
    let asked: number | null = null;
    ui.hint = 'Pick a Wumble, then a seat.';
    const CELL = 24;
    const GAP = 9;
    return (v) => {
      const s = v.state;
      const seated = s.answer ?? s.seated;
      if (asked !== null && picked !== null && s.seated[asked] === picked) picked = asked = null;
      const at = (i: number) => ({ x: s.seats[i].x * (CELL + GAP) + CELL / 2, y: s.seats[i].y * (CELL + GAP) + CELL / 2 });
      const width = Math.max(...s.seats.map((p) => p.x)) * (CELL + GAP) + CELL;
      const height = Math.max(...s.seats.map((p) => p.y)) * (CELL + GAP) + CELL;
      const board = svgEl('svg', { viewBox: `-2 -2 ${width + 4} ${height + 4}`, class: 'cr-board' });
      for (const [a, b] of s.edges) {
        const [p, q] = [at(a), at(b)];
        const bad = s.clash && ((a === s.clash.seat && s.clash.with.includes(b)) || (b === s.clash.seat && s.clash.with.includes(a)));
        const good = seated[a] !== null && seated[b] !== null;
        board.append(svgEl('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: bad ? RED : good ? '#4cd37a' : '#fff4d6', 'stroke-width': bad || good ? 3.4 : 2.4 }));
      }
      seated.forEach((who, seat) => {
        const { x, y } = at(seat);
        const bad = s.clash?.with.includes(seat);
        const mine = who !== null && who === picked;
        board.append(square(x, y, CELL, { fill: bad ? '#f2b9bd' : DAY, stroke: bad ? RED : mine || (picked !== null && who === null) ? GOLD : LINE, 'stroke-width': bad || mine ? 1.6 : 0.8 }));
        if (who !== null) board.append(pieceAt(wumble(s.critters[who]), x, y, CELL * 0.94));
        if (!live(v)) return;
        board.append(
          tap(square(x, y, CELL, { fill: 'transparent' }), () => {
            if (who === null) {
              if (picked === null) return;
              asked = seat;
              ui.send({ type: 'sit', critter: picked, seat });
              return;
            }
            // Tapping someone seated picks them up to move; tapping them again sends them off.
            if (mine) {
              ui.send({ type: 'stand', seat });
              picked = null;
            } else {
              picked = who;
              asked = null;
              ui.redraw();
            }
          }),
        );
      });
      const pool = s.critters.flatMap((t, i) => (seated.includes(i) ? [] : [tile(wumble(t), { on: picked === i, click: live(v) ? () => ((picked = i), ui.redraw()) : undefined })]));
      ui.stage.replaceChildren(board, grid(6, ...pool));
    };
  },
  PUZZLE_SCENES['seating-chart'],
  ['Tap a Wumble, then a seat. The first can sit anywhere.', 'Wumbles joined by a line need at least one thing the same: shape, hat, eyes or feet.', 'If they don’t, the ones they clash with go red. There’s no penalty, so try things.', 'Tap someone seated to move them. Tap them twice to send them off.'],
);

export const createLookalikes = critterScreen<LookalikeState>(
  (ui: CritterUi) => {
    let picked: number | null = null;
    ui.hint = 'Pick the Wumble you think goes with a robot at the top.';
    return (v) => {
      const s = v.state;
      const robot = (i: number): Piece => ({ k: 'b', t: s.bots[i] });
      const pairs = s.answer ? s.wanted.map((b): [number, number] => [s.answer!.indexOf(b), b]) : s.pairs;
      const cousin = new Map(pairs.map(([w, b]) => [b, w]));
      const seen = new Set(pairs.map(([w]) => w));
      if (picked !== null && seen.has(picked)) picked = null;
      const wanted = grid(3, ...s.wanted.map((b) => tile(robot(b), { good: cousin.has(b), badge: cousin.has(b) ? '✔' : '' })));
      wanted.classList.add('cr-wanted');
      const pair = (w: number, b: number) => h('div', { class: 'cr-pair' }, pieceIcon(wumble(s.critters[w])), pieceIcon(robot(b)));
      if (s.answer) {
        ui.stage.replaceChildren(box('The cousins', '', grid(3, ...pairs.map(([w, b]) => pair(w, b)))));
        return;
      }
      const bot = (w: number) => pairs.find(([x]) => x === w)![1];
      const right = pairs.filter(([, b]) => s.wanted.includes(b));
      const branch = [...s.branch.map((w) => pair(w, bot(w))), ...Array.from({ length: Math.max(0, 6 - s.branch.length) }, () => h('div', { class: 'cr-perch' }))];
      const others = s.bots.flatMap((_, i) => (s.wanted.includes(i) || cousin.has(i) ? [] : [pieceIcon(robot(i))]));
      ui.stage.replaceChildren(
        box('Find the cousins of these three', '', wanted),
        ...(right.length ? [box('Found', '', grid(3, ...right.map(([w, b]) => pair(w, b))))] : []),
        box('The branch: wrong ones, with their real cousins', '', grid(3, ...branch)),
        ...(s.lost.length ? [box('Bumped off', '', grid(6, ...s.lost.map((w) => pair(w, bot(w)))))] : []),
        grid(6, ...s.critters.flatMap((t, i) => (seen.has(i) ? [] : [tile(wumble(t), { on: picked === i, click: live(v) ? () => ((picked = i), ui.redraw()) : undefined })]))),
        button('Send them', () => picked !== null && ui.send({ type: 'send', critter: picked }), picked === null || !live(v)),
        box('The other robots', '', grid(8, ...others)),
      );
    };
  },
  PUZZLE_SCENES['lookalikes'],
  ['Every Wumble has one robot cousin. Three of the robots are at the top.', 'Tap the Wumble you think is one of their cousins, and send them.', 'Wrong? They wait on the branch beside their real cousin. Use it: if two Wumbles wear the same hat, their robots have something the same too.', 'The branch holds six. After that, each wrong one bumps the oldest off for good.', 'Find all three, and everyone who’s left gets through.'],
);

export const createRoomSort = critterScreen<RoomState>(
  (ui: CritterUi) => {
    let picked: number | null = null;
    /** The tower being looked at, when each has several doors to a floor. */
    let tower = 0;
    return (v) => {
      const s = v.state;
      const wide = s.doors > 1;
      if (picked !== null && s.guests[picked].room !== null) picked = null;
      ui.hint = picked === null ? 'Pick a guest, then a room.' : wide ? 'Pick a tower, then a door.' : 'Now pick a room.';
      const CELL = 30;
      const GAP = 5;
      const across = wide ? s.doors : s.cols;
      const board = svgEl('svg', { viewBox: `-1 -1 ${across * (CELL + GAP) - GAP + 2} ${s.rows * (CELL + GAP) - GAP + 2}`, class: 'cr-board' });
      const refused = picked === null ? [] : s.guests[picked].refused;
      const roomAt = (row: number, col: number, door: number) => (row * s.cols + col) * s.doors + door;
      for (let row = 0; row < s.rows; row++) {
        for (let i = 0; i < across; i++) {
          const room = wide ? roomAt(row, tower, i) : roomAt(row, i, 0);
          const inside = s.rooms[room];
          const x = i * (CELL + GAP) + CELL / 2;
          const y = row * (CELL + GAP) + CELL / 2;
          if (s.boarded[room]) {
            board.append(square(x, y, CELL, { fill: '#3a2a1c', stroke: '#8a5a34', 'stroke-width': 1 }));
            for (const d of [-6, 5]) board.append(svgEl('line', { x1: x - 13, y1: y + d + 4, x2: x + 13, y2: y + d - 3, stroke: '#b07a45', 'stroke-width': 5, 'stroke-linecap': 'round' }));
            continue;
          }
          const no = refused.includes(room);
          board.append(square(x, y, CELL, { fill: no ? '#f2b9bd' : DAY, stroke: picked !== null && !no ? GOLD : LINE, 'stroke-width': 1 }));
          // Room-mates share the room: one fills it, more stand closer together.
          const n = Math.ceil(Math.sqrt(inside.length));
          inside.forEach((t, k) => {
            const step = CELL / Math.max(1, n);
            board.append(pieceAt(wumble(t), x + ((k % n) - (n - 1) / 2) * step, y + (Math.floor(k / n) - (Math.ceil(inside.length / n) - 1) / 2) * step, step * 0.96));
          });
          if (live(v) && picked !== null && !no) board.append(tap(square(x, y, CELL, { fill: 'transparent' }), () => ui.send({ type: 'room', guest: picked, room })));
        }
      }
      // With five towers of five doors, look at one tower at a time, with a little map of them all.
      const towers = Array.from({ length: s.cols }, (_, col) => {
        const W = s.doors * 7;
        const map = svgEl('svg', { viewBox: `-1 -1 ${W + 1} ${s.rows * 9 + 1}` });
        for (let row = 0; row < s.rows; row++)
          for (let d = 0; d < s.doors; d++) {
            const inside = s.rooms[roomAt(row, col, d)].length;
            map.append(svgEl('rect', { x: d * 7, y: row * 9, width: 6, height: 8, rx: 1, fill: inside ? '#7b4fd0' : refused.includes(roomAt(row, col, d)) ? '#f2b9bd' : '#fffdf4', stroke: LINE, 'stroke-width': 0.5 }));
          }
        const b = h('button', { type: 'button', class: `cr-tower${tower === col ? ' on' : ''}`, 'aria-label': `Tower ${col + 1}` });
        b.append(map, h('span', {}, String(col + 1)));
        b.addEventListener('click', () => ((tower = col), ui.redraw()));
        return b;
      });
      // The clock: five minutes for every wrong room, and it stops at midnight.
      const mins = 5 * v.triesLeft;
      const clock = h('div', { class: 'cr-clock' }, v.triesLeft ? `🕚 ${mins} minutes to midnight` : '🕛 Midnight');
      const waiting = s.guests.flatMap((g, i) => (g.room !== null || s.rule ? [] : [tile(wumble(g.t), { on: picked === i, badge: g.refused.length ? '✖' : '', click: live(v) ? () => ((picked = i), ui.redraw()) : undefined })]));
      const said = s.rule && box('Tonight it was all about', '', none(s.rule.map((t, i) => `${TRAIT_BADGES[t]} ${TRAITS[t]} for the ${s.rows === 1 ? 'room' : ['tower', 'floor', 'door'][i]}`).join(', ')));
      ui.stage.replaceChildren(...(wide ? [grid(s.cols, ...towers)] : []), ...(said ? [] : [clock]), board, ...(said ? [said] : [grid(6, ...waiting)]));
    };
  },
  PUZZLE_SCENES['room-sort'],
  ['Tap a guest, then a room. The first guest can go anywhere.', 'Something about them decides who goes where, like their hat. Guests who match on it belong together.', 'With more floors, one thing decides the floor (across) and another decides the tower (up and down). Very hard adds the door.', 'Each wrong room moves the clock on five minutes. At midnight, anyone without a room is out for the night.'],
);

export const createLineUp = critterScreen<LineUpState>(
  (ui: CritterUi) => {
    let picked: number | null = null;
    return (v) => {
      const s = v.state;
      if (picked !== null && s.line.includes(picked)) picked = null;
      ui.hint = picked === null ? 'Pick a Wumble, then a stone.' : 'Now tap the stone where they belong.';
      const clues = s.ladders.map((l, n) => {
        const steps = l.values.flatMap((value, i) => [
          ...(i ? [h('span', { class: 'cr-then' }, '›')] : []),
          value === null ? h('span', { class: 'cr-gap' }, '?') : pieceIcon(chip({ trait: l.trait, value })),
        ]);
        const what = `${TRAIT_BADGES[l.trait]} ${s.ladders.length > 1 ? (n ? `Then, in each group, by ${TRAITS[l.trait]}` : `First by ${TRAITS[l.trait]}`) : `By ${TRAITS[l.trait]}, first to last`}`;
        return box(what, '', h('div', { class: 'cr-ladder' }, ...steps));
      });
      if (!s.ladders.length) clues.push(box('No clues this time', '', none('Two things about them decide the order. Work out which.')));
      const line = s.answer ?? s.line;
      const stones = line.map((who, place) => {
        if (who !== null) return tile(wumble(s.critters[who]), { good: !!s.answer || (s.last?.critter === who && s.last.from === s.last.to), badge: String(place + 1) });
        const b = h('button', { type: 'button', class: `cr-stone${picked !== null ? ' ready' : ''}${s.last?.from === place ? ' no' : ''}` }, String(place + 1)) as HTMLButtonElement;
        b.disabled = !live(v);
        b.addEventListener('click', () => picked !== null && ui.send({ type: 'place', critter: picked, place }));
        return b;
      });
      const pool = s.critters.flatMap((t, i) => (line.includes(i) ? [] : [tile(wumble(t), { on: picked === i, click: live(v) ? () => ((picked = i), ui.redraw()) : undefined })]));
      ui.stage.replaceChildren(...clues, grid(6, ...stones), grid(6, ...pool));
    };
  },
  PUZZLE_SCENES['line-up'],
  ['The clue shows the order, first to last. A question mark is a part that’s worn away.', 'Tap a Wumble, then the stone they belong on. There’s a stone for everyone, so work out how many of each come first.', 'Get it wrong and they hop to a stone where they do belong. That’s a clue, but it costs a heart.', 'Lose your last heart and the gate shuts on everyone still waiting.'],
);

export const createLensLab = critterScreen<LensState>(
  (ui: CritterUi) => {
    let held: number | null = null;
    let sides: [number[], number[]] = [[], []];
    let who: number | null = null;
    let picture: number | null = null;
    let round = -1;
    /** What a lens shows: everything it changes, on a plain Wumble. */
    const lensPiece = (l: Lens) => {
      const t = [-1, -1, -1, -1];
      for (const { trait, value } of l) t[trait] = value === 'next' ? -1 : value;
      return wumble(t);
    };
    const cycles = (l: Lens) => l.filter((c) => c.value === 'next').map((c) => c.trait);
    const says = (l: Lens) => l.map(({ trait, value }) => (value === 'next' ? `Next ${TRAITS[trait]}` : `Changes ${TRAITS[trait]}`)).join(', ');
    const lens = (l: Lens, cls: string, click?: () => void) => {
      const turning = cycles(l);
      const b = h('button', { type: 'button', class: `cr-lens ${turning.length ? 'next' : ''} ${cls}`, 'aria-label': says(l) }, pieceIcon(lensPiece(l))) as HTMLButtonElement;
      if (turning.length) b.append(h('span', { class: 'cr-mood' }, turning.map((t) => `${TRAIT_BADGES[t]}↻`).join('')));
      if (click) b.addEventListener('click', click);
      else b.disabled = true;
      return b;
    };
    return (v) => {
      const s = v.state;
      if (s.round !== round) {
        round = s.round;
        held = who = picture = null;
        sides = [[], []];
      }
      const last = s.last
        ? [box(`Last go: ${s.last.hits.every(Boolean) ? 'a match' : 'what came out'}`, '', ...s.last.left.map((t, i) => h('div', { class: `cr-result${s.last!.hits[i] ? ' good' : ''}` }, pieceIcon(wumble(t)), s.last!.hits[i] ? '=' : '≠', pieceIcon(wumble(s.last!.right[i])))))]
        : [];
      if (s.kind !== 'lens') {
        const [w, p] = s.answer ? [s.answer.left[0], s.answer.right[0]] : [who, picture];
        ui.hint = w === null ? 'Pick a Wumble and a picture.' : p === null ? 'Now pick a picture.' : 'Same? Then look through.';
        const crowd = s.party.flatMap(({ t, fate }, i) => (fate === 'waiting' ? [tile(wumble(t), { on: w === i, click: live(v) ? () => ((who = i), ui.redraw()) : undefined })] : []));
        const gallery = s.pictures.map((t, i) => tile(wumble(t), { on: p === i, click: live(v) ? () => ((picture = i), ui.redraw()) : undefined }));
        gallery.forEach((g) => g.classList.add('cr-framed'));
        const row = (label: string, lenses: Lens[] | undefined, on: Node) => box(label, '', h('div', { class: 'cr-side' }, on, ...(lenses ?? []).map((l) => lens(l, 'fixed'))));
        const blank = () => h('span', { class: 'cr-slot blank' }, '?');
        ui.stage.replaceChildren(
          ...(s.fixed ? [row('These lenses change the Wumble', s.fixed[0], w === null ? blank() : pieceIcon(wumble(s.party[w].t))), row('These change the picture', s.fixed[1], p === null ? blank() : pieceIcon(wumble(s.pictures[p])))] : []),
          box('Pictures', '', grid(6, ...gallery)),
          ...(crowd.length ? [box('Wumbles', '', grid(6, ...crowd))] : []),
          ...(s.answer || !crowd.length ? [] : [button('Look through', () => ui.send({ type: 'look', critter: who, picture }), who === null || picture === null || !live(v))]),
          ...last,
        );
        return;
      }
      ui.hint = held === null ? 'Pick a lens, then a slot.' : 'Now tap an empty slot.';
      const shown = s.answer ? [s.answer.left, s.answer.right] : sides;
      const used = sides.flat();
      const side = (n: 0 | 1, label: string, pictures: Traits[]) => {
        const slots = Array.from({ length: LENS_SLOTS }, (_, k) => {
          const i = shown[n][k];
          if (i !== undefined) return lens(s.tray[i], '', live(v) ? () => ((sides[n] = sides[n].filter((x) => x !== i)), ui.redraw()) : undefined);
          const slot = h('button', { type: 'button', class: 'cr-slot', 'aria-label': 'Empty slot' }, '+') as HTMLButtonElement;
          slot.disabled = !live(v);
          slot.addEventListener('click', () => {
            if (held === null) return;
            sides[n] = [...sides[n], held];
            held = null;
            ui.redraw();
          });
          return slot;
        });
        return box(label, '', h('div', { class: 'cr-side' }, ...pictures.map((t) => pieceIcon(wumble(t))), ...slots));
      };
      const tray = s.tray.map((l, i) => lens(l, `${held === i ? 'on' : ''} ${used.includes(i) ? 'used' : ''}`, live(v) && !used.includes(i) ? () => ((held = held === i ? null : i), ui.redraw()) : undefined));
      const turning = [...new Set(s.tray.flatMap(cycles))];
      const queue = s.party.flatMap(({ t, fate }, i) => (fate === 'waiting' && !s.up.includes(i) ? [pieceIcon(wumble(t))] : []));
      ui.stage.replaceChildren(
        side(0, s.up.length > 1 ? 'Wumbles' : 'Wumble', s.up.map((i) => s.party[i].t)),
        side(1, s.up.length > 1 ? 'Pictures' : 'Picture', s.pictures),
        ...(s.answer ? [] : [box('Lenses: beside a row, the nearest one works first', '', grid(6, ...tray)), button('Look through', () => ui.send({ type: 'look', left: sides[0], right: sides[1] }), !live(v))]),
        // A lens that moves things along needs its order spelt out.
        ...(s.answer ? [] : turning.map((trait) => box(`${TRAIT_BADGES[trait]}↻ moves ${trait === 0 ? 'shapes' : trait === 1 ? 'hats' : TRAITS[trait]} along one`, '', h('div', { class: 'cr-ladder' }, ...[0, 1, 2, 3, 4].flatMap((value) => [pieceIcon(chip({ trait, value })), h('span', { class: 'cr-then' }, value === 4 ? '↺' : '›')]))))),
        ...last,
        ...(queue.length && !s.answer ? [box('Still to go', '', grid(8, ...queue))] : []),
      );
    };
  },
  PUZZLE_SCENES['lens-lab'],
  ['Make the Wumble and the picture come out exactly the same.', 'A lens changes what it shows: a crown lens puts a crown on whoever’s behind it. Everything else stays as it was.', 'Beside the Wumble, a lens changes the Wumble. Beside the picture, it changes the picture.', 'Every Wumble gets one go. If it’s not the same, they’re lost, so check before you look through.'],
);

export const createSwitchback = critterScreen<SwitchState>(
  (ui: CritterUi) => {
    let picked: number | null = null;
    let start = 0;
    let walked = '';
    ui.hint = 'Trace the way first, then pick who goes next.';
    const CELL = 20;
    const COLORS = ['#3fa7ee', '#ff7ab8', '#4cd37a'];
    const TURN: Record<Dir, number> = { 0: 0, 1: 90, 2: 180, 3: 270 };
    const arrow = (x: number, y: number, dir: Dir, attrs: Record<string, string | number>) => svgEl('path', { d: 'M-6-2.200H1V-5.500L7 0L1 5.500V2.200H-6Z', transform: `translate(${x} ${y}) rotate(${TURN[dir]})`, 'stroke-linejoin': 'round', ...attrs });
    return (v) => {
      const s = v.state;
      if (picked !== null && s.critters[picked].fate !== 'waiting') picked = null;
      const LEFT = 15;
      const RIGHT = 15;
      const board = svgEl('svg', { viewBox: `${-LEFT} -1 ${s.cols * CELL + LEFT + RIGHT} ${s.rows * CELL + 2}`, class: 'cr-board' });
      const mid = (cell: number) => ({ x: (cell % s.cols) * CELL + CELL / 2, y: Math.floor(cell / s.cols) * CELL + CELL / 2 });
      s.tiles.forEach((t, cell) => {
        const { x, y } = mid(cell);
        const dark = (Math.floor(cell / s.cols) + (cell % s.cols)) % 2;
        board.append(svgEl('rect', { x: x - CELL / 2, y: y - CELL / 2, width: CELL, height: CELL, fill: dark ? '#d3e8dd' : DAY }));
        if (!t) return;
        if (t.kind === 'hole') board.append(svgEl('ellipse', { cx: x, cy: y, rx: 8, ry: 6.5, fill: '#1c1533', stroke: '#6b4a2a', 'stroke-width': 1.6 }));
        else if (t.kind === 'button') board.append(svgEl('circle', { cx: x, cy: y, r: 6.5, fill: COLORS[t.color], stroke: '#3a2433', 'stroke-width': 1.4 }), svgEl('circle', { cx: x, cy: y - 1, r: 3.8, fill: '#fff', opacity: 0.45 }));
        else {
          const now = s.flipped[cell] ? t.flip! : t.dir;
          const then = t.flip === undefined ? null : s.flipped[cell] ? t.dir : t.flip;
          const paint = t.color === undefined ? (then === null ? '#ffffff' : '#ffe08a') : COLORS[t.color];
          // Where it'll point once it swaps shows faintly behind.
          if (then !== null) board.append(arrow(x, y, then, { fill: 'none', stroke: '#3a2433', 'stroke-width': 0.8, 'stroke-dasharray': '1.6 1.3', opacity: 0.75 }));
          if (t.only) {
            const [dx, dy] = [[3.5, 0], [0, 3.5], [-3.5, 0], [0, -3.5]][now];
            board.append(arrow(x + dx, y + dy, now, { fill: '#c9b6f7', stroke: '#3a2433', 'stroke-width': 1 }), svgEl('circle', { cx: x - dx, cy: y - dy, r: 7, fill: '#fffdf4', stroke: '#3a2433', 'stroke-width': 0.8 }), pieceAt(chip(t.only), x - dx, y - dy + 0.3, 14.5));
          } else board.append(arrow(x, y, now, { fill: paint, stroke: '#3a2433', 'stroke-width': 1.1 }));
        }
      });
      s.starts.forEach((row, i) => {
        const y = row * CELL + CELL / 2;
        const on = start === i || s.starts.length === 1;
        const go = arrow(-7, y, 0, { fill: on ? GOLD : '#fff4d6', stroke: '#3a2433', 'stroke-width': 1.2, opacity: on ? 1 : 0.6 });
        board.append(go);
        if (s.starts.length > 1 && live(v)) board.append(tap(svgEl('rect', { x: -LEFT, y: y - CELL / 2, width: LEFT + 4, height: CELL, fill: 'transparent' }), () => ((start = i), ui.redraw())));
      });
      board.append(
        svgEl('rect', { x: s.cols * CELL, y: s.home[0] * CELL, width: RIGHT - 1, height: s.home.length * CELL, rx: 4, fill: '#8fcf7a', stroke: '#3a2433', 'stroke-width': 1 }),
        svgEl('text', { x: s.cols * CELL + 7, y: (s.home[0] + s.home.length / 2) * CELL + 4, 'font-size': 12, 'text-anchor': 'middle' }, '🏠'),
      );
      if (s.last && !s.answer) {
        const { cells, home, critter } = s.last;
        const points = cells.map(mid);
        const end = points[points.length - 1];
        board.append(svgEl('polyline', { points: [{ x: -4, y: points[0].y }, ...points, ...(home ? [{ x: s.cols * CELL, y: end.y }] : [])].map((p) => `${p.x},${p.y}`).join(' '), fill: 'none', stroke: home ? '#2f9a58' : '#d3364f', 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-dasharray': '3 2', opacity: 0.8, 'pointer-events': 'none' }));
        const who = pieceAt(wumble(s.critters[critter].t), 0, 0, 17, { 'pointer-events': 'none' });
        const mover = svgEl('g', {}, who);
        board.append(mover);
        const to = (p: { x: number; y: number }) => `translate(${p.x}px, ${p.y}px)`;
        mover.style.transform = to(home ? { x: s.cols * CELL + 6, y: end.y } : end);
        // Walk it once, the first time it's drawn.
        const key = `${v.puzzleNumber}|${critter}`;
        if (key !== walked && points.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) mover.animate(points.map((p) => ({ transform: to(p) })), { duration: Math.min(3000, points.length * 130) });
        walked = key;
      }
      const order = s.answer && box(s.starts.length > 1 ? 'An order that works, and which way in' : 'An order that works', '', grid(8, ...s.answer.map((r) => tile(wumble(s.critters[r.who].t), { badge: s.starts.length > 1 ? (r.start ? 'low' : 'top') : '' }))));
      const pool = s.critters.flatMap((c, i) => (c.fate !== 'waiting' ? [] : [tile(wumble(c.t), { on: picked === i, click: live(v) ? () => ((picked = i), ui.redraw()) : undefined })]));
      ui.stage.replaceChildren(
        board,
        ...(order
          ? [order]
          : [
              grid(6, ...pool),
              button('Send them', () => picked !== null && ui.send({ type: 'send', critter: picked, start }), picked === null || !live(v)),
            ]),
      );
    };
  },
  PUZZLE_SCENES['switchback'],
  ['Wumbles set off from the gold arrow and walk straight until an arrow turns them. Get them to the green ledge.', 'An arrow with a picture only turns Wumbles who match it. Everyone else walks straight over.', 'A yellow arrow swaps to its dotted way after each Wumble. A coloured one swaps when someone steps on its button.', 'So the order matters. Nothing’s hidden: trace it with your finger.', 'Everyone gets one walk. Anyone who falls down a hole or off the board is lost, and arrows that swapped stay swapped.'],
);

/** A turtle: its shell shows what it steps on. */
function turtle({ trait, value }: Feature) {
  const skin = { fill: '#7fbf5a', stroke: '#2f4a24', 'stroke-width': 2.6 };
  const el = svgEl('svg', { viewBox: '-52 -52 104 104' });
  for (const [x, y] of [[-26, 24], [22, 24], [-26, -22], [22, -22]]) el.append(svgEl('ellipse', { cx: x, cy: y, rx: 11, ry: 8, ...skin }));
  el.append(svgEl('circle', { cx: 40, cy: 0, r: 11, ...skin }), svgEl('circle', { cx: 43, cy: -4, r: 2.4, fill: '#20142f' }), svgEl('circle', { cx: 43, cy: 4, r: 2.4, fill: '#20142f' }));
  el.append(svgEl('circle', { cx: -2, cy: 0, r: 32, fill: '#fff4d6', stroke: '#2f4a24', 'stroke-width': 3 }));
  el.append(shellMark(trait, value));
  return el;
}
/** Just the colour, just the shape, or just the mark of a stone. */
function shellMark(trait: number, value: number) {
  const g = svgEl('g', { transform: 'translate(-2 0)' });
  if (trait === 1) g.append(svgEl('circle', { r: 25, fill: PAINTS[value] }));
  else if (trait === 0) {
    const n = [0, 4, 6, 4][value];
    const turn = value === 1 ? Math.PI / 4 : value === 3 ? Math.PI / 2 : 0;
    const paint = { fill: '#b9b3d6', stroke: '#3a2433', 'stroke-width': 3, 'stroke-linejoin': 'round' };
    g.append(n ? svgEl('polygon', { points: Array.from({ length: n }, (_, i) => `${(24 * Math.cos(turn + (i / n) * 2 * Math.PI)).toFixed(1)},${(24 * Math.sin(turn + (i / n) * 2 * Math.PI)).toFixed(1)}`).join(' '), ...paint }) : svgEl('circle', { r: 21, ...paint }));
  } else {
    // The mark as it's drawn on a stone, without the stone.
    const mark = pieceAt({ k: 't', t: [0, 0, value] }, 0, 0, 100).lastElementChild!;
    mark.setAttribute('transform', 'scale(1.05)');
    g.append(mark);
  }
  return g;
}

export const createSteppingStones = critterScreen<StonesState>(
  (ui: CritterUi) => {
    const CELL = 20;
    const LEFT = 12;
    let picked: number | null = null;
    /** Swapping: on, and the first stone picked. */
    let swapping = false;
    let first: number | null = null;
    return (v) => {
      const s = v.state;
      if (picked !== null && s.turtles[picked].trips >= TURTLE_TRIPS) picked = null;
      if (!s.swapsLeft) swapping = false;
      if (!swapping) first = null;
      ui.hint = swapping ? 'Tap any two stones to swap them.' : picked === null ? 'Pick a turtle, and look for its way across.' : 'Its stones are lit up. Tap a gold arrow to set off from there.';
      const board = svgEl('svg', { viewBox: `${-LEFT} -1 ${s.size * CELL + LEFT + 1} ${s.size * CELL + 2}`, class: 'cr-board cr-tall' });
      const mid = (cell: number) => ({ x: (cell % s.size) * CELL + CELL / 2, y: Math.floor(cell / s.size) * CELL + CELL / 2 });
      const shell = picked === null ? null : s.turtles[picked].shell;
      s.tiles.forEach((t, cell) => {
        const { x, y } = mid(cell);
        const lit = shell !== null && t[shell.trait] === shell.value;
        const stepped = s.last?.path.includes(cell);
        board.append(square(x, y, CELL - 0.8, { fill: stepped ? (s.last!.across ? '#2f9a58' : '#d3364f') : lit ? '#fff3c4' : '#2b6f86', stroke: first === cell ? GOLD : 'none', 'stroke-width': 1.6 }));
        const stone = pieceAt({ k: 't', t }, x, y, CELL * 0.84);
        if (shell !== null && !lit) stone.setAttribute('opacity', '0.35');
        board.append(stone);
        if (s.crabs.includes(cell)) board.append(svgEl('text', { x, y: y + 5.5, 'font-size': 16, 'text-anchor': 'middle', 'pointer-events': 'none' }, '🦀'));
        if (swapping && live(v)) {
          board.append(
            tap(square(x, y, CELL, { fill: 'transparent' }), () => {
              // Stay swapping: there are often several to do.
              if (first === null) first = cell;
              else {
                if (first !== cell) ui.send({ type: 'swap', a: first, b: cell });
                first = null;
              }
              ui.redraw();
            }),
          );
        } else if (lit && cell % s.size === 0 && live(v)) {
          board.append(svgEl('path', { d: 'M-5-4L4 0L-5 4Z', transform: `translate(${-LEFT / 2} ${y})`, fill: GOLD, stroke: '#3a2433', 'stroke-width': 0.8 }));
          board.append(tap(svgEl('rect', { x: -LEFT, y: y - CELL / 2, width: CELL + LEFT, height: CELL, fill: 'transparent' }), () => ui.send({ type: 'send', turtle: picked, start: cell / s.size })));
        }
      });
      const turtles = s.turtles.map((t, i) => {
        const done = t.trips >= TURTLE_TRIPS;
        const b = h('button', { type: 'button', class: `cr-tile turtle${picked === i ? ' on' : ''}${done || s.answer?.[i] ? ' good' : ''}` }, turtle(t.shell)) as HTMLButtonElement;
        if (s.answer) b.append(h('span', { class: 'cr-mood' }, s.answer[i] ? 'Can' : 'Can’t'));
        else if (t.trips) b.append(h('span', { class: 'cr-mood' }, done ? 'Done' : '1 left'));
        b.disabled = done || !live(v);
        b.addEventListener('click', () => ((picked = picked === i ? null : i), (swapping = false), ui.redraw()));
        return b;
      });
      const tools = [
        ...(s.swaps ? [button(swapping ? 'Stop swapping' : `Swap stones (${s.swapsLeft})`, () => ((swapping = !swapping), ui.redraw()), !live(v) || !s.swapsLeft, true)] : []),
        ...(s.crabs.length ? [button('Wait for the crabs', () => ui.send({ type: 'wait' }), !live(v), true)] : []),
      ];
      ui.stage.replaceChildren(
        board,
        grid(6, ...turtles),
        ...(tools.length && !s.answer ? [h('div', { class: tools.length > 1 ? 'cr-buttons' : '' }, ...tools)] : []),
        ...(s.waiting.length && !s.answer ? [box('Waiting for a ride', '', grid(8, ...s.waiting.map((t) => pieceIcon(wumble(t)))))] : []),
      );
    };
  },
  PUZZLE_SCENES['stepping-stones'],
  ['Each turtle’s shell shows what it steps on: a colour, a shape or a mark.', 'Tap a turtle to light up its stones. It needs an unbroken way from the left edge to the right. No diagonals.', 'Tap the gold arrow on the left where its way starts. It takes one Wumble across, and each turtle can go twice.', 'There’s no penalty for a wrong try. Some turtles may have no way across.', 'On harder boards, swap stones to mend the gaps, before your swaps run out. Crabs block the stone they’re on, so wait for them to move.'],
);
