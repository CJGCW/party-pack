import type { SavedSummary } from '../../shared/protocol';
import { h } from './dom';

type What = 'tickets' | 'items';

/** Who's picked, and what's waiting on "are you sure?" (kept while the lobby redraws). */
let who: string | null = null;
let asking: What | null = null;
let open = false;

/** The lobby's saved tickets and wins, for the VIP to reset: one player's or everyone's, each apart, after asking. */
export function savedReset(saved: SavedSummary[], reset: (what: What, name: string | null) => void, redraw: () => void) {
  if (who !== null && !saved.some((p) => p.name === who)) [who, asking] = [null, null];
  const set = (change: () => void) => () => {
    change();
    redraw();
  };
  if (!open) return h('button', { type: 'button', class: 'secondary saved-open', onclick: set(() => (open = true)) }, 'Saved tickets and wins');

  const about = (p: SavedSummary) => `${p.tickets} ticket${p.tickets === 1 ? '' : 's'}, ${p.items} won`;
  const pick = (name: string | null, label: string, note: string) =>
    h('button', { type: 'button', class: `saved-who${who === name ? ' on' : ''}`, onclick: set(() => ([who, asking] = [name, null])) }, h('span', {}, label), h('small', {}, note));
  const whose = who === null ? "everyone's" : `${who}'s`;
  const ask = (what: What) => h('button', { type: 'button', class: 'secondary', onclick: set(() => (asking = what)) }, what === 'tickets' ? 'Reset tickets' : 'Reset wins');

  return h(
    'div',
    { class: 'saved' },
    h('div', { class: 'choice-title' }, 'Saved tickets and wins'),
    saved.length ? null : h('div', { class: 'muted' }, 'Nothing saved yet.'),
    !!saved.length && h('div', { class: 'saved-people' }, pick(null, 'Everyone', `${saved.length} saved`), ...saved.map((p) => pick(p.name, p.name, about(p)))),
    !!saved.length && !asking && h('div', { class: 'saved-row' }, ask('tickets'), ask('items')),
    asking &&
      h(
        'div',
        { class: 'saved-sure' },
        h('div', {}, asking === 'tickets' ? `Take away all of ${whose} tickets?` : `Forget everything ${who ?? 'everyone'} has won? They start again from the bottom, and it all goes back in stock.`),
        h('div', { class: 'muted' }, "Are you sure? This can't be undone."),
        h(
          'div',
          { class: 'saved-row' },
          h('button', { type: 'button', class: 'secondary', onclick: set(() => (asking = null)) }, 'Keep'),
          h(
            'button',
            {
              type: 'button',
              class: 'saved-yes',
              onclick: () => {
                const what = asking!;
                asking = null;
                reset(what, who);
              },
            },
            asking === 'tickets' ? 'Reset tickets' : 'Reset wins',
          ),
        ),
      ),
    h('button', { type: 'button', class: 'secondary', onclick: set(() => ([open, asking] = [false, null])) }, 'Close'),
  );
}
