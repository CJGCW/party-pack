import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseExternalGames } from '../shared/games/external';

export interface Config {
  /**
   * Debug mode: the VIP picks a specific game to play from the lobby, instead of
   * a multi-round session where the wheel picks each game at random.
   */
  debugMode: boolean;
  /**
   * WoochaWare debug: the lobby lists only WoochaWare's microgames, and the VIP
   * picks one to practise (once at each speed level). Takes priority over debugMode.
   * Ignored when WoochaWare is turned off.
   */
  woochaDebug: boolean;
  /**
   * WoochaWare on or off. On, it's one of the games, and phones join over HTTPS
   * (with a self-signed certificate) so their browsers allow the motion sensors its
   * tilt and shake games use. Off, it's left out entirely, phones join over plain
   * HTTP (no certificate warning), and woochaDebug is ignored. The host screen is
   * always plain HTTP.
   */
  woochaware: boolean;
  /**
   * Blockbusters themes on or off. Off (for now, while the game itself is being tuned),
   * Blockbusters plays General Knowledge only. On, every question file in
   * server/games/blockbusters is a topic, chosen under its slice on the wheel.
   */
  blockbustersThemes: boolean;
  /**
   * For trying out the Queen's gambles: who she stops after every game, and what with, as
   * "Alex: derby" (the gambles are in shared/tickets/gambles.ts; "Alex" alone gets any of them).
   * Tickets and Gambles still have to be on. Empty for how it's meant to be.
   */
  gamble: string;
}

const DEFAULTS: Config = { debugMode: false, woochaDebug: false, woochaware: true, blockbustersThemes: false, gamble: '' };
const CONFIG_FILE = resolve(import.meta.dirname, '..', 'party-pack.config.json');

/**
 * Settings come from party-pack.config.json, and environment variables override
 * them (PARTY_PACK_DEBUG=1 turns on debug mode, as `npm run dev:debug` does, and
 * PARTY_PACK_WOOCHA_DEBUG=1 turns on WoochaWare debug, as `npm run dev:woocha` does;
 * PARTY_PACK_WOOCHAWARE=0 turns WoochaWare and HTTPS off, and PARTY_PACK_BLOCKBUSTERS_THEMES=1
 * turns Blockbusters themes on; PARTY_PACK_GAMBLE="Alex: derby" is `gamble`).
 */
function loadConfig(): Config {
  let fromFile: Partial<Config> = {};
  if (existsSync(CONFIG_FILE)) {
    try {
      fromFile = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
    } catch (err) {
      console.warn(`Couldn't read ${CONFIG_FILE}, using defaults:`, err);
    }
  }
  const config: Config = { ...DEFAULTS, ...fromFile };

  const debugEnv = process.env.PARTY_PACK_DEBUG;
  if (debugEnv !== undefined) config.debugMode = /^(1|true|yes|on)$/i.test(debugEnv);
  const woochaEnv = process.env.PARTY_PACK_WOOCHA_DEBUG;
  if (woochaEnv !== undefined) config.woochaDebug = /^(1|true|yes|on)$/i.test(woochaEnv);
  const woochawareEnv = process.env.PARTY_PACK_WOOCHAWARE;
  if (woochawareEnv !== undefined) config.woochaware = /^(1|true|yes|on)$/i.test(woochawareEnv);
  const themesEnv = process.env.PARTY_PACK_BLOCKBUSTERS_THEMES;
  if (themesEnv !== undefined) config.blockbustersThemes = /^(1|true|yes|on)$/i.test(themesEnv);
  config.gamble = String(process.env.PARTY_PACK_GAMBLE ?? config.gamble ?? '');
  // With WoochaWare off there's nothing to debug, so its debug mode can't take over the lobby.
  if (!config.woochaware) config.woochaDebug = false;
  return config;
}

export const config = loadConfig();

/**
 * The other games a new room's lobby starts with: `externalGames` in party-pack.config.json, a list
 * of names. It's read as each room is made, so changing the file needs no restart. Names are
 * tidied as the lobby's box does (no blanks or repeats, 20 at most).
 */
export function configuredExternalGames(file = CONFIG_FILE): string[] {
  if (!existsSync(file)) return [];
  try {
    const list: unknown = JSON.parse(readFileSync(file, 'utf8')).externalGames;
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.some((name) => typeof name !== 'string')) {
      console.warn(`externalGames in ${file} should be a list of names: ignoring it.`);
      return [];
    }
    return parseExternalGames(list.join('\n'));
  } catch (err) {
    console.warn(`Couldn't read ${file}, starting with no other games:`, err);
    return [];
  }
}
