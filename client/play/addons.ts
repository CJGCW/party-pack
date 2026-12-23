import type { RoomState } from '../../shared/protocol';
import type { Controller } from './main';

/** A machine-local add-on game's phone screen (local/<name>/phone.ts; see server/games/addons.ts). */
export interface PhoneAddOn {
  gameId: string;
  create(root: HTMLElement, send: (input: unknown) => void): Controller;
}

/** What a machine-local add-on's phone extra is told whenever the room changes. */
export interface PhoneExtraContext {
  room: RoomState;
  playerId: string;
  /** This phone's id, kept across visits (the server knows the player by it). */
  sessionId: string;
  /** The server's address, e.g. http://10.0.0.26:3000. */
  server: string;
}

/** Something a machine-local add-on adds to the phone outside any game (local/<name>/extra.ts). */
export interface PhoneExtra {
  update(ctx: PhoneExtraContext): void;
}

/** Every add-on's phone extras; none if /local isn't there. */
export const PHONE_EXTRAS = Object.values(import.meta.glob<PhoneExtra>('../../local/*/extra.ts', { eager: true }));

/** Every add-on's phone screen; none if /local isn't there. */
export const PHONE_ADDONS = Object.values(import.meta.glob<PhoneAddOn>('../../local/*/phone.ts', { eager: true }));
