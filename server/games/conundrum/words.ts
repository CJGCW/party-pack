import allWords from 'an-array-of-english-words';
import { CONUNDRUM_LETTERS } from '../../../shared/games/conundrum';
import { hasDefinition } from '../definitions';
import { CONSONANT_PILE, VOWEL_PILE } from '../longestWord/letters';
import { isCommonWord } from '../rackAttack/lexicon';

const NINES = allWords.filter((w) => w.length === CONUNDRUM_LETTERS && /^[a-z]+$/.test(w)).map((w) => w.toUpperCase());

const sorted = (word: string) => [...word].sort().join('');

/** How many words each set of nine letters makes. */
const anagrams = new Map<string, number>();
for (const w of NINES) anagrams.set(sorted(w), (anagrams.get(sorted(w)) ?? 0) + 1);

/** Whether the letters could have come off Longest Word's piles (which hold one K, one X and so on). */
export function drawable(word: string): boolean {
  const piles = { ...VOWEL_PILE, ...CONSONANT_PILE };
  return [...word].every((l) => --piles[l] >= 0);
}

/** Too grim for a party. Add any more that come up. */
const SKIPPED = new Set(['HOLOCAUST', 'TERRORIST']);

/** The conundrums: familiar nine-letter words with only one answer, and a meaning to show for it. */
export const CONUNDRUMS = NINES.filter((w) => anagrams.get(sorted(w)) === 1 && drawable(w) && isCommonWord(w) && hasDefinition(w) && !SKIPPED.has(w));

/** The longest run of letters the scramble and the word have in common. */
function longestRun(a: string, b: string) {
  let most = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + most + 1; j <= a.length && b.includes(a.slice(i, j)); j++) most = j - i;
  return most;
}

/** The word's letters mixed up, giving nothing away: no three in a row, and no right first letter if it can be helped. */
export function scramble(word: string): string {
  let best = '';
  let bestScore = Infinity;
  for (let tries = 0; tries < 60 && bestScore > 2; tries++) {
    const letters = [...word];
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    const mixed = letters.join('');
    const score = longestRun(mixed, word) + (mixed[0] === word[0] ? 2 : 0);
    if (score < bestScore) [best, bestScore] = [mixed, score];
  }
  return best;
}

/** Dealt from a shuffled deck, so none comes up again until they all have. */
let deck: string[] = [];
export function dealConundrum(): string {
  if (deck.length === 0) {
    deck = [...CONUNDRUMS];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  return deck.pop()!;
}
