// What the Queen says. She never says the same thing twice running.

const LINES = {
  offer: ['Care for a gamble?', 'You there. Feeling lucky?', 'I’m bored. Entertain me.', 'Tickets burning a hole in your pocket?', 'A little wager, before you go?', 'My robots say you won’t. Will you?'],
  no: ['Hmph. How sensible.', 'Suit yourself. Next!', 'Boo! Off you go, then.', 'Wise. Dull, but wise.'],
  start: ['Splendid! Let’s begin.', 'Ooh, I do love this one.', 'No take-backs now.', 'Off we go. Do try to keep up.', 'My robots are rubbing their hands.'],
  good: ['Oh, well done.', 'Hmm. Lucky.', 'Not bad at all.', 'You’re rather good at this.', 'Don’t get cocky.', 'I let you have that one.'],
  bad: ['Oh dear, oh dear.', 'Ha! That’s more like it.', 'Ouch. That looked sore.', 'Better luck in a moment.', 'I felt that from here.'],
  big: ['Somebody stop this!', 'My poor ticket vault…', 'Now I’m getting nervous.', 'Quit while you’re ahead. Or don’t!'],
  decide: ['Well? What’ll it be?', 'Take your time. Not too much of it.', 'Are you brave, or are you clever?', 'Tick tock.', 'I know what I’d do.'],
  sell: ['I’ll buy that bet from you, right now.', 'Tell you what. Take this and go.', 'My final offer. Until the next one.', 'A fair price, from a fair Queen.'],
  won: ['Guards! Count those again.', 'You win. This time.', 'Bravo! Now get out of my sight.', 'Fine. FINE. Take them.', 'I’ll be having words with my robots.'],
  huge: ['That’s… that’s my holiday money!', 'Shut the vault! Shut it!', 'Never, ever tell the others.'],
  part: ['Something’s better than nothing.', 'A bit of a trim, that’s all.', 'You kept your shirt, at least.'],
  even: ['Well, that was a lot of fuss over nothing.', 'All square. How dull.', 'Off you pop, then.'],
  lost: ['Mine! All mine!', 'The house thanks you.', 'Robots: one. You: nil.', 'Oh, don’t cry on the carpet.', 'Same time next week?', 'That’ll buy me a new crown.'],
};
export type Occasion = keyof typeof LINES;

let last = '';
export function queenSays(when: Occasion, random: () => number = Math.random) {
  const from = LINES[when].filter((l) => l !== last);
  return (last = from[Math.floor(random() * from.length)]);
}
