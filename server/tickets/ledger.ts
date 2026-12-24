import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SAVES_DIR } from '../saves';

// Everyone's tickets, and what they've won, by player name: kept between nights in
// saves/tickets.json. It's read once and written after every change: to a file beside it that's
// then renamed over it, so a crash halfway through leaves the old one whole.

/** One change to a balance, and what it was for. */
export interface TicketChange {
  at: string;
  by: number;
  why: string;
}

export interface SavedPlayer {
  /** As they last typed it. */
  name: string;
  tickets: number;
  /** Items won: name → times. */
  items: Record<string, number>;
  /** Things in hand that do something, for add-ons (see /local). */
  holding: Record<string, boolean>;
  /** Their latest changes, newest last. */
  changes: TicketChange[];
}

interface Saved {
  players: Record<string, SavedPlayer>;
  /** Each player's place in the order they were first seen, kept however the VIP changes. */
  seats: Record<string, number>;
  /** Whatever else an add-on keeps. */
  extra: Record<string, unknown>;
}

/** Changes kept for each player. */
const CHANGES_KEPT = 50;
/** Names are matched however they're typed: any case, spaces at the ends or not. */
export const nameKey = (name: string) => name.trim().toLowerCase();
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** The file as read, or an error if it isn't what it should be (then it's set aside, not written over). */
function parse(text: string): Saved {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || !isRecord(data.players)) throw new Error("it isn't a list of players");
  // (No prototype, so nobody can be called something it already has.)
  const players: Saved['players'] = Object.create(null);
  for (const [key, raw] of Object.entries(data.players)) {
    if (!isRecord(raw) || !isAmount(raw.tickets) || !isRecord(raw.items) || !Object.values(raw.items).every(isAmount)) throw new Error(`"${key}" doesn't make sense`);
    players[key] = {
      name: typeof raw.name === 'string' ? raw.name : key,
      tickets: raw.tickets,
      items: { ...(raw.items as Record<string, number>) },
      holding: isRecord(raw.holding) ? (raw.holding as Record<string, boolean>) : {},
      changes: Array.isArray(raw.changes) ? (raw.changes as TicketChange[]) : [],
    };
  }
  return {
    players,
    seats: Object.assign(Object.create(null), isRecord(data.seats) ? data.seats : {}),
    extra: isRecord(data.extra) ? data.extra : {},
  };
}

export class Ledger {
  private data: Saved | null = null;
  /** Changes being made together: written once, at the end. */
  private depth = 0;

  constructor(private file = join(SAVES_DIR, 'tickets.json')) {}

  private get saved(): Saved {
    return (this.data ??= this.read());
  }

  private read(): Saved {
    const fresh = (): Saved => ({ players: Object.create(null), seats: Object.create(null), extra: {} });
    if (!existsSync(this.file)) return fresh();
    try {
      return parse(readFileSync(this.file, 'utf8'));
    } catch (err) {
      const aside = this.file.replace(/(\.json)?$/, `.unreadable-${Date.now()}.json`);
      try {
        renameSync(this.file, aside);
        console.warn(`[tickets] Couldn't read ${this.file}, so it's been set aside as ${aside} and everyone starts afresh:`, err);
      } catch {
        // Can't even be moved: leave it alone, and keep to another file.
        const other = this.file.replace(/(\.json)?$/, `.new-${Date.now()}.json`);
        console.warn(`[tickets] Couldn't read ${this.file} or move it out of the way, so this is being saved in ${other} instead:`, err);
        this.file = other;
      }
      return fresh();
    }
  }

  /** Makes changes together, then saves them once. If it throws, nothing's changed. */
  change<T>(make: () => T): T {
    if (this.depth) return make();
    const before = JSON.stringify(this.saved);
    this.depth++;
    try {
      return make();
    } catch (err) {
      this.data = parse(before);
      throw err;
    } finally {
      this.depth--;
      if (JSON.stringify(this.saved) !== before) this.write();
    }
  }

  private write() {
    const temp = `${this.file}.tmp`;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(temp, `${JSON.stringify(this.saved, null, 2)}\n`);
      // On Windows something looking at the file (a virus checker, say) can be in the way for a moment.
      for (let tries = 0; ; tries++) {
        try {
          return renameSync(temp, this.file);
        } catch (err) {
          if (tries >= 20) throw err;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
        }
      }
    } catch (err) {
      console.warn(`[tickets] Couldn't save ${this.file} (it'll try again at the next change):`, err);
    }
  }

  /** Someone's record, to read. Change it only inside `change`. */
  player(name: string): SavedPlayer {
    const key = nameKey(name);
    return (this.saved.players[key] ??= { name: name.trim(), tickets: 0, items: {}, holding: {}, changes: [] });
  }

  tickets(name: string) {
    return this.saved.players[nameKey(name)]?.tickets ?? 0;
  }

  /** Adds tickets to someone's balance. */
  add(name: string, amount: number, why: string) {
    if (!Number.isInteger(amount) || amount < 0) throw new Error(`Can't add ${amount} tickets`);
    if (amount) this.change(() => this.move(name, amount, why));
  }

  /** Takes tickets, if they have that many. Returns whether it did. */
  take(name: string, amount: number, why: string): boolean {
    if (!Number.isInteger(amount) || amount < 0) throw new Error(`Can't take ${amount} tickets`);
    if (this.tickets(name) < amount) return false;
    if (amount) this.change(() => this.move(name, -amount, why));
    return true;
  }

  private move(name: string, by: number, why: string) {
    const p = this.player(name);
    p.name = name.trim();
    p.tickets += by;
    p.changes = [...p.changes, { at: new Date().toISOString(), by, why }].slice(-CHANGES_KEPT);
  }

  /** Everyone's wins added together. */
  everyonesItems(): Record<string, number> {
    const all: Record<string, number> = {};
    for (const p of Object.values(this.saved.players)) for (const [item, n] of Object.entries(p.items)) all[item] = (all[item] ?? 0) + n;
    return all;
  }

  /**
   * Gives each player a place the first time they're seen: the VIP first, then everyone else in
   * the order they joined, each in the lowest one free.
   */
  seat(players: { name: string; isVip: boolean }[]) {
    this.change(() => {
      const { seats } = this.saved;
      for (const p of [...players.filter((o) => o.isVip), ...players.filter((o) => !o.isVip)]) {
        const key = nameKey(p.name);
        if (seats[key] !== undefined) continue;
        const taken = new Set(Object.values(seats));
        let i = 0;
        while (taken.has(i)) i++;
        seats[key] = i;
      }
    });
  }

  seatOf(name: string): number | undefined {
    return this.saved.seats[nameKey(name)];
  }

  extra<T>(key: string): T | undefined {
    return this.saved.extra[key] as T | undefined;
  }

  setExtra(key: string, value: unknown) {
    this.change(() => {
      if (value === undefined) delete this.saved.extra[key];
      else this.saved.extra[key] = value;
    });
  }

  /** Everyone there's something saved for. */
  everyone(): { name: string; tickets: number; items: number }[] {
    return Object.values(this.saved.players)
      .map((p) => ({ name: p.name, tickets: p.tickets, items: Object.values(p.items).reduce((a, b) => a + b, 0) }))
      .filter((p) => p.tickets || p.items)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Back to no tickets: one player, or everyone. */
  resetTickets(name: string | null) {
    this.change(() => {
      for (const p of this.these(name)) if (p.tickets) this.move(p.name, -p.tickets, 'reset');
    });
  }

  /** Forgets what's been won (which puts it back in stock): one player, or everyone (and then the order they're in, too). */
  resetItems(name: string | null) {
    this.change(() => {
      for (const p of this.these(name)) p.items = {};
      if (name === null) this.saved.seats = Object.create(null);
    });
  }

  private these(name: string | null) {
    if (name === null) return Object.values(this.saved.players);
    const p = this.saved.players[nameKey(name)];
    return p ? [p] : [];
  }
}

/** The one everything uses. */
export const ledger = new Ledger();
