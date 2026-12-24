import { appendFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** What lasts between nights, in /saves (not committed). Tests keep theirs out of the way. */
export const SAVES_DIR =
  process.env.PARTY_PACK_SAVES ?? (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `party-pack-test-${process.pid}`) : resolve(import.meta.dirname, '..', 'saves'));

export const RESULTS_FILE = join(SAVES_DIR, 'results.jsonl');

/** How one player did at one puzzle, and what it would pay in tickets: for tuning shared/tickets/pots.json from real play. */
export interface ResultRecord {
  date: string;
  game: string;
  mode: string;
  player: string;
  raw: number;
  share: number;
  tickets: number;
  seconds: number;
}

/** Adds to the results, one line each. */
export function saveResults(records: ResultRecord[], file = RESULTS_FILE) {
  if (!records.length) return;
  try {
    mkdirSync(join(file, '..'), { recursive: true });
    appendFileSync(file, records.map((r) => `${JSON.stringify(r)}\n`).join(''));
  } catch (err) {
    console.warn(`[saves] Couldn't write ${file}:`, err);
  }
}
