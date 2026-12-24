import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What can come straight after each word, reading down a chain. */
export type Links = Map<string, Set<string>>;

/** Reads the links file (see the top of links.txt for how it's written). */
export function parseLinks(file: string): Links {
  const links: Links = new Map();
  const add = (from: string, to: string) => {
    const after = links.get(from) ?? new Set();
    links.set(from, after.add(to));
  };
  for (const raw of file.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const both = line.includes('~');
    const [from, rest] = line.split(both ? '~' : ':').map((s) => s.trim().toUpperCase());
    const words = (rest ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (words.length === 0 || ![from, ...words].every((w) => /^[A-Z]{3,9}$/.test(w))) {
      console.warn(`[missing links] Skipping a line that isn't "WORD: WORD, WORD": ${line}`);
      continue;
    }
    for (const to of words) {
      add(from, to);
      if (both) add(to, from);
    }
  }
  return links;
}

export const LINKS = parseLinks(readFileSync(join(import.meta.dirname, 'links.txt'), 'utf8'));

/** Two words too alike to sit in the same chain (SNOW and SNOWMAN, SHOE and SHOES). */
const alike = (a: string, b: string) => a.includes(b) || b.includes(a);

/**
 * Whether `word` is the only one with its first letter that fits between its neighbors: nobody
 * should be told a good answer is wrong.
 */
function onlyFit(links: Links, before: string, word: string, after: string) {
  for (const other of links.get(before) ?? []) {
    if (other !== word && other[0] === word[0] && links.get(other)?.has(after)) return false;
  }
  return true;
}

/** Short words link to everything, so left to chance they'd be most of every chain. */
const weight = (word: string) => [0.25, 0.3, 1, 1.6, 2.2][Math.min(4, Math.max(0, word.length - 3))];
const SHORT = 4;
/** The most words of four letters or fewer to find in one chain. */
export const MAX_SHORT = 2;

function pickWord(words: string[]) {
  let r = Math.random() * words.reduce((sum, w) => sum + weight(w), 0);
  return words.find((w) => (r -= weight(w)) < 0) ?? words[words.length - 1];
}

/** Makes a chain of this many words by following links at random. `avoid`: words seen lately. */
export function makeChain(links: Links, length: number, avoid: Set<string> = new Set()): string[] {
  const starts = [...links.keys()];
  for (let tries = 0; tries < 4000; tries++) {
    const chain = [starts[Math.floor(Math.random() * starts.length)]];
    // Give up on avoiding repeats before giving up on a chain.
    const fresh = (w: string) => tries > 2000 || !avoid.has(w);
    if (!fresh(chain[0])) continue;
    while (chain.length < length) {
      const last = chain[chain.length - 1];
      const next = [...(links.get(last) ?? [])].filter(
        (w) => fresh(w) && !chain.some((c) => alike(c, w)) && (chain.length === length - 1 || links.has(w)) && (chain.length < 2 || onlyFit(links, chain[chain.length - 2], last, w)),
      );
      if (next.length === 0) break;
      chain.push(pickWord(next));
    }
    if (chain.length < length) continue;
    if (tries < 3000 && chain.slice(1, -1).filter((w) => w.length <= SHORT).length > MAX_SHORT) continue;
    return chain;
  }
  throw new Error('Not enough links to make a chain');
}

/** Words from the last few chains, so the same ones don't keep coming up. */
const recent: string[] = [];
const RECENT = 140;

export function dealChain(length: number): string[] {
  const chain = makeChain(LINKS, length, new Set(recent));
  recent.push(...chain);
  recent.splice(0, Math.max(0, recent.length - RECENT));
  return chain;
}
