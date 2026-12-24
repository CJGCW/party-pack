import { matchAnswer } from '../pickEm';

/** The answer as shown, and the other ways to type it ("Spider-Man | Spiderman"). */
const answerParts = (answer: string) => answer.split('|').map((part) => part.trim()).filter(Boolean);

/** The answer as shown (its first form). */
export const shownAnswer = (answer: string) => answerParts(answer)[0] ?? answer;

/**
 * The initials on an answer's hexagon: one letter per capitalised word ("Albert Einstein" -> AE),
 * skipping a leading "The" and small lower-case words ("Statue of Liberty" -> SL, "Vincent van
 * Gogh" -> VG). A word in capitals gives every letter ("DNA" -> DNA, "H2O" -> HO), and hyphens
 * split words ("X-Ray" -> XR).
 */
export function answerInitials(answer: string): string {
  const words = shownAnswer(answer).replace(/^(the|a|an)\s+/i, '').split(/[\s-]+/);
  let initials = '';
  for (const word of words) {
    const clean = word.replace(/[^A-Za-z0-9]/g, '');
    if (/^[A-Z0-9]{2,}$/.test(clean)) initials += clean.replace(/[0-9]/g, '');
    else if (/^[A-Z]/.test(clean)) initials += clean[0];
  }
  return initials;
}

/** Ways to type an answer that count as right: any of its forms, with or without a leading "The" (the matcher forgives case, accents and small typos). */
export function answerForms(answer: string): string[] {
  const forms = new Set<string>();
  for (const part of answerParts(answer)) {
    forms.add(part);
    forms.add(part.replace(/^(the|a|an)\s+/i, ''));
  }
  return [...forms];
}

/** Whether a typed answer is right. */
export const isRightAnswer = (text: string, answer: string) => matchAnswer(text, [answerForms(answer)]) === 0;
