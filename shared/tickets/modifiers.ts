import sheet from './modifiers.json';
import type { Earned } from './tickets';

// Modifiers: things a player can hold and play on a game when it's paying tickets. Names, prices
// and wording are in modifiers.json; what they do to a game's tickets is worked out here.

export const MODIFIER_IDS = ['next', 'veto', 'all', 'call', 'double', 'bounty', 'shield'] as const;
export type ModifierId = (typeof MODIFIER_IDS)[number];
export interface ModifierInfo {
  name: string;
  tickets: number;
  says: string;
  /** Played before the wheel spins, once it's landed, or never (it works by itself). */
  when: string;
}
export const MODIFIERS: Record<ModifierId, ModifierInfo> = sheet.modifiers;
/** How long there is to play one. */
export const WINDOW_MS = sheet.windowSeconds * 1000;
export const isModifier = (id: unknown): id is ModifierId => MODIFIER_IDS.includes(id as ModifierId);

/** The lobby's switches for these, by choice id, on whichever after-round game takes the tickets. */
export const MODIFIERS_SWITCH = 'modifiers';
export const GAMBLES_SWITCH = 'gambles';
export const SHIELDS_SWITCH = 'shields';

/** One that's been played on a game. */
export interface PlayedModifier {
  playerId: string;
  id: ModifierId;
  /** Bounty Hunting: what the loser would have to do. */
  bounties?: string[];
  /** Bounty Hunting with three or more here: who they say will lose (null until they've said). Not there with two: it's whoever loses. */
  pick?: string | null;
}

/** Before the wheel: whoever holds one can pick the next game. */
export interface PickingState {
  /** Who could use theirs, and who's said not now. */
  holders: string[];
  decided: string[];
  /** The first to say yes, choosing from the games. */
  chooserId: string | null;
  games: { id: string; label: string }[];
  msLeft: number;
}

/** After the wheel: playing them on the game that came up. */
export interface WindowState {
  /** The game, as it'll be played ("Team Trivia" when the wheel says "Trivia"). */
  game: string;
  played: PlayedModifier[];
  /** What each player here holds, and what they could play now. */
  holding: Record<string, ModifierId[]>;
  offers: Record<string, ModifierId[]>;
  /** Who's still thinking. */
  waiting: string[];
}

/** Something the loser has to do. */
export interface OwedBounty {
  who: string;
  /** Who played it. */
  from: string;
  bounties: string[];
}

export interface Settled {
  /** What everyone takes away, with the reasons it changed. */
  earned: Earned[];
  /** Played, but there was nothing to go on: these go back to their owners. */
  back: PlayedModifier[];
  owed: OwedBounty[];
}

/**
 * What a game pays once everything played on it has been worked out: Double stakes, then Call it,
 * then Winner takes all, then who owes a bounty.
 * `teams`: who was on whose side, in a game with teams (otherwise it's everyone for themselves).
 */
export function settle(
  paid: Earned[],
  played: PlayedModifier[],
  { winners, losers, teams }: { winners: string[]; losers: string[]; teams?: string[][] | null },
  nameOf: (id: string) => string,
): Settled {
  const has = (id: ModifierId) => played.some((p) => p.id === id);
  const earned = paid.map((e) => ({ ...e, why: [...(e.why ?? [])] }));
  const back: PlayedModifier[] = [];
  const of = (id: string) => {
    let e = earned.find((o) => o.id === id);
    if (!e) earned.push((e = { id, tickets: 0, note: '', why: [] }));
    return e;
  };
  const side = (id: string) => teams?.find((t) => t.includes(id)) ?? [id];
  // Whoever did best comes first, for tickets that don't split evenly.
  const best = (ids: string[], tickets: Map<string, number>) =>
    [...ids].sort((a, b) => Number(winners.includes(b)) - Number(winners.includes(a)) || (tickets.get(b) ?? 0) - (tickets.get(a) ?? 0));
  const split = (total: number, among: string[]) => among.map((id, i) => ({ id, tickets: Math.floor(total / among.length) + (i < total % among.length ? 1 : 0) }));

  if (has('double')) {
    for (const e of earned) {
      e.tickets *= 2;
      e.why.push('Double stakes');
    }
  }

  const callers = played.filter((p) => p.id === 'call');
  if (callers.length && !winners.length) back.push(...callers);
  else if (callers.length) {
    for (const { playerId } of callers) of(playerId);
    // All from what they had before anyone's call, so the order doesn't matter.
    const before = new Map(earned.map((e) => [e.id, e.tickets]));
    for (const caller of callers) {
      const id = caller.playerId;
      const mine = before.get(id)!;
      if (winners.includes(id)) {
        if (!winners.every((w) => side(id).includes(w))) of(id).why.push('Called it, and tied');
        else {
          of(id).tickets += mine * 2;
          of(id).why.push('Tripled: called it');
        }
        continue;
      }
      const others = best(earned.map((e) => e.id).filter((o) => !side(id).includes(o)), before);
      if (!others.length) {
        back.push(caller);
        continue;
      }
      of(id).tickets -= mine;
      of(id).why.push('Called it, and lost');
      for (const s of split(mine, others)) {
        of(s.id).tickets += s.tickets;
        if (s.tickets) of(s.id).why.push(`${nameOf(id)} called it and lost: +${s.tickets}`);
      }
    }
  }

  const all = played.find((p) => p.id === 'all');
  if (all && !winners.length) back.push(all);
  else if (all) {
    for (const id of winners) of(id);
    const before = new Map(earned.map((e) => [e.id, e.tickets]));
    const pot = earned.reduce((sum, e) => sum + e.tickets, 0);
    const shares = split(pot, best(winners, before));
    for (const e of earned) {
      e.tickets = shares.find((s) => s.id === e.id)?.tickets ?? 0;
      e.why.push('Winner takes all');
    }
  }

  // Two players: whoever lost (a tie's nobody). More: only if they named someone who came last.
  const owed = played.flatMap((p): OwedBounty[] => {
    if (p.id !== 'bounty' || !p.bounties?.length) return [];
    const who = p.pick === undefined ? (losers.length === 1 ? losers[0] : null) : p.pick && losers.includes(p.pick) ? p.pick : null;
    return who ? [{ who, from: p.playerId, bounties: p.bounties }] : [];
  });
  return { earned, back, owed };
}
