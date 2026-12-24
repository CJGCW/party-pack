import { MODIFIER_IDS, isModifier, type ModifierId, type PlayedModifier, type WindowState } from '../../shared/tickets/modifiers';
import { ledger } from './ledger';

// The modifiers being played on one round's game. What's played is taken from its owner straight
// away and noted down, so if the round's abandoned or the server stops, it goes back to them.

const OUT_KEY = 'modifiersOut';
interface Out {
  room: string;
  name: string;
  id: ModifierId;
}
const out = () => ledger.extra<Out[]>(OUT_KEY) ?? [];
const setOut = (list: Out[]) => ledger.setExtra(OUT_KEY, list.length ? list : undefined);

/** Gives back what was being played when the server last stopped. */
export function giveBackUnfinished() {
  if (!out().length) return;
  ledger.change(() => {
    for (const { name, id } of out()) ledger.player(name).holding[id] = true;
    setOut([]);
  });
}

export const held = (name: string): ModifierId[] => {
  const { holding } = ledger.player(name);
  return MODIFIER_IDS.filter((id) => holding[id]);
};

/** The ones someone could win: not what they hold, nor what's turned off. */
export const findable = (name: string, { shields, bounties }: { shields: boolean; bounties: boolean }) => {
  const has = held(name);
  return MODIFIER_IDS.filter((id) => !has.includes(id) && (id !== 'shield' || shields) && (id !== 'bounty' || bounties));
};
export const giveModifiers = (name: string, ids: ModifierId[]) =>
  ledger.change(() => {
    for (const id of ids) ledger.player(name).holding[id] = true;
  });

interface Here {
  id: string;
  name: string;
}

/** What the game that's come up allows. */
export interface GameTerms {
  /** Its name. */
  name: string;
  /** Somebody can win it against somebody else. */
  versus: boolean;
  /** There's another game to spin instead. */
  another: boolean;
  /** Something for a loser to do, different from these if it can be; null if there's nothing. */
  drawBounty: (avoid: string[]) => string | null;
}

export class RoundModifiers {
  /** Played on the game that's up now. */
  played: PlayedModifier[] = [];
  private saved = new Set<string>();
  /** Whose veto's been used: that was theirs for the round. */
  private vetoedBy: string | null = null;
  private terms: GameTerms | null = null;
  private bounties = false;

  constructor(
    private readonly room: string,
    /** Who's here (connected), when it's asked. */
    private readonly here: () => Here[],
    /** Anyone's name, here or not. */
    private readonly nameOf: (id: string) => string,
  ) {}

  // ---- Taking them, and giving them back ----

  private take(playerId: string, id: ModifierId) {
    const name = this.nameOf(playerId);
    ledger.change(() => {
      delete ledger.player(name).holding[id];
      setOut([...out(), { room: this.room, name, id }]);
    });
  }

  /** These go back to whoever played them. */
  giveBack(list = this.played) {
    if (!list.length) return;
    ledger.change(() => {
      for (const p of list) {
        const name = this.nameOf(p.playerId);
        ledger.player(name).holding[p.id] = true;
        const all = out();
        const at = all.findIndex((o) => o.room === this.room && o.name === name && o.id === p.id);
        if (at >= 0) setOut(all.filter((_, i) => i !== at));
      }
    });
    this.played = this.played.filter((p) => !list.includes(p));
  }

  /** The rest have done what they do: they're used up. */
  finish() {
    if (out().some((o) => o.room === this.room)) setOut(out().filter((o) => o.room !== this.room));
    this.played = [];
  }

  // ---- Before the wheel ----

  /** Who here could pick the next game. */
  pickers() {
    return this.here()
      .filter((p) => held(p.name).includes('next'))
      .map((p) => p.id);
  }

  playNext(playerId: string) {
    this.take(playerId, 'next');
    this.played.push({ playerId, id: 'next' });
  }

  // ---- Once a game's come up ----

  /** A game's come up. Returns whether there's anyone who could play something on it. */
  open(terms: GameTerms) {
    this.terms = terms;
    this.saved.clear();
    this.bounties = terms.versus && terms.drawBounty([]) !== null;
    return this.here().some((p) => this.offers(p.id).length > 0);
  }

  /** What this player could play now. */
  offers(playerId: string): ModifierId[] {
    const here = this.here();
    const me = here.find((p) => p.id === playerId);
    if (!me || !this.terms || this.vetoedBy === playerId || this.saved.has(playerId) || this.played.some((p) => p.playerId === playerId)) return [];
    const up = (id: ModifierId) => this.played.some((p) => p.id === id);
    const against = here.length > 1 && this.terms.versus;
    return held(me.name).filter((id) => {
      switch (id) {
        case 'veto':
          return !this.vetoedBy && this.terms!.another;
        case 'double':
          return !up('double');
        case 'all':
          return against && !up('all');
        case 'call':
          return against;
        case 'bounty':
          return against && this.bounties;
        default:
          return false;
      }
    });
  }

  /** Who hasn't decided yet: they could play something, or have still to say who'll lose. */
  waiting() {
    return this.here()
      .filter((p) => this.offers(p.id).length > 0 || this.played.some((m) => m.playerId === p.id && m.pick === null))
      .map((p) => p.id);
  }

  /** Plays one, or (null) saves them all for later. Returns an error, or null. */
  play(playerId: string, id: unknown): string | null {
    if (id === null) {
      if (!this.offers(playerId).length) return 'There is nothing to play right now.';
      this.saved.add(playerId);
      return null;
    }
    if (!isModifier(id) || !this.offers(playerId).includes(id)) return "You can't play that now.";
    this.take(playerId, id);
    const played: PlayedModifier = { playerId, id };
    if (id === 'bounty') {
      played.bounties = [];
      if (this.here().length > 2) played.pick = null;
    }
    this.played.push(played);
    if (id === 'bounty' || id === 'double') this.drawBounties();
    return null;
  }

  /** One for each Bounty Hunting, or two with Double stakes: all different, while there are enough. */
  private drawBounties() {
    const each = this.played.some((p) => p.id === 'double') ? 2 : 1;
    for (const p of this.played) {
      while (p.bounties && p.bounties.length < each) {
        const next = this.terms!.drawBounty(this.played.flatMap((o) => o.bounties ?? []));
        if (next === null) break;
        p.bounties.push(next);
      }
    }
  }

  /** Bounty Hunting: who they say will lose. */
  pick(playerId: string, who: string): string | null {
    const mine = this.played.find((p) => p.playerId === playerId && p.pick === null);
    if (!mine) return 'There is nothing to pick right now.';
    if (who === playerId || !this.here().some((p) => p.id === who)) return "You can't pick them.";
    mine.pick = who;
    return null;
  }

  /** Someone's veto was the last thing played: everything else goes back, and that was their one for the round. */
  veto(): string | null {
    const veto = this.played.find((p) => p.id === 'veto');
    if (!veto) return null;
    this.vetoedBy = veto.playerId;
    this.giveBack(this.played.filter((p) => p !== veto));
    this.finish();
    return veto.playerId;
  }

  /** Time's up: a Bounty Hunting nobody was named for goes back. */
  close() {
    this.giveBack(this.played.filter((p) => p.pick === null));
    this.terms = null;
  }

  view(): WindowState {
    const here = this.here();
    return {
      game: this.terms?.name ?? '',
      played: this.played.map((p) => ({ ...p })),
      holding: Object.fromEntries(here.map((p) => [p.id, held(p.name)])),
      offers: Object.fromEntries(here.map((p) => [p.id, this.offers(p.id)])),
      waiting: this.waiting(),
    };
  }
}
