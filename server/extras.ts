import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Express } from 'express';
import type { RoomManager } from './rooms';

/** What a machine-local add-on's server routes get to work with. */
export interface ExtraContext {
  rooms: RoomManager;
}

/**
 * Machine-local add-ons (in /local, which isn't committed) can add routes to the server: each
 * folder with an http.ts that exports `routes(app, ctx)`. Without the folder there are none.
 */
const ADDON_DIR = resolve(import.meta.dirname, '..', 'local');

export async function addExtraRoutes(app: Express, ctx: ExtraContext) {
  if (!existsSync(ADDON_DIR)) return;
  for (const entry of readdirSync(ADDON_DIR, { withFileTypes: true })) {
    const file = join(ADDON_DIR, entry.name, 'http.ts');
    if (!entry.isDirectory() || !existsSync(file)) continue;
    try {
      const mod = (await import(pathToFileURL(file).href)) as { routes?: (app: Express, ctx: ExtraContext) => void };
      mod.routes?.(app, ctx);
    } catch (err) {
      console.warn(`[add-ons] Couldn't load ${entry.name}'s routes:`, err);
    }
  }
}
