import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { CHAIN_LENGTH, openEnds, type LinksHostView, type LinksPlayerView } from '../../shared/games/missingLinks';
import type { PlayerInfo } from '../../shared/protocol';
import type { GameContext, MiniGame } from './MiniGame';
import { isRightWord, missingLinks } from './missingLinks';
import { LINKS, MAX_SHORT, dealChain, makeChain, parseLinks } from './missingLinks/chains';
import { isOffensive } from './words';

const running: MiniGame[] = [];
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => {
  running.splice(0).forEach((g) => g.dispose());
  mock.timers.reset();
});

const CHAIN = ['HOT', 'DOG', 'HOUSE', 'PARTY', 'HAT', 'TRICK', 'QUESTION'];

function play(players: number, puzzles = 2) {
  const room: PlayerInfo[] = Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#ffffff', score: 0, connected: true, isVip: i === 0 }));
  const views = new Map<string, LinksPlayerView>();
  let host = {} as LinksHostView;
  let finished = false;
  const ctx: GameContext = {
    players: () => room,
    sendHost: (v) => (host = v as LinksHostView),
    sendPlayer: (id, v) => views.set(id, v as LinksPlayerView),
    addScore: (id, points) => (room.find((p) => p.id === id)!.score += points),
    finish: () => (finished = true),
    showingQuestion: () => {},
  };
  const game = missingLinks.create(ctx, 'standard', { puzzles });
  running.push(game);
  game.start();
  const inside = game as unknown as { chain: string[]; shown: number[] };
  inside.chain = [...CHAIN];
  inside.shown = CHAIN.map((w, i) => (i % 6 === 0 ? w.length : 0));
  const team = (t: string) => host.players.filter((p) => p.team === t).map((p) => p.id);
  /** Picks a word and answers it, for whoever's go it is. */
  const go = (index: number, text: string) => {
    if (host.phase === 'pick') game.onInput(host.picker!.id, { type: 'pick', index });
    const id = team(host.control)[0];
    game.onInput(id, { type: 'answer', text });
    mock.timers.tick(2_000);
  };
  return { game, room, view: (id: string) => views.get(id)!, host: () => host, team, go, finished: () => finished };
}

describe('Missing Links chains', () => {
  it('has plenty of links, none of them crude', () => {
    assert.ok(LINKS.size > 1000);
    for (const [a, after] of LINKS) for (const w of [a, ...after]) assert.ok(!isOffensive(w.toLowerCase()), w);
  });

  it('makes chains where every word follows from the last, with no repeats', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 400; n++) {
      const chain = dealChain(CHAIN_LENGTH);
      assert.equal(chain.length, CHAIN_LENGTH);
      assert.equal(new Set(chain).size, CHAIN_LENGTH);
      chain.forEach((w, i) => i && assert.ok(LINKS.get(chain[i - 1])!.has(w), `${chain[i - 1]} ${w}`));
      // Nothing else on the list with the same first letter would fit.
      for (let i = 1; i < CHAIN_LENGTH - 1; i++) {
        const also = [...LINKS.get(chain[i - 1])!].filter((w) => w !== chain[i] && w[0] === chain[i][0] && LINKS.get(w)?.has(chain[i + 1]));
        assert.deepEqual(also, [], chain.join(' '));
      }
      assert.ok(chain.slice(1, -1).filter((w) => w.length <= 4).length <= MAX_SHORT, chain.join(' '));
      seen.add(chain.join());
    }
    assert.ok(seen.size > 398);
  });

  it('reads phrases downward and loose links both ways', () => {
    const links = parseLinks('# note\nHOT: DOG, TUB\nBEE ~ HONEY\n');
    assert.deepEqual([...links.get('HOT')!], ['DOG', 'TUB']);
    assert.equal(links.has('DOG'), false);
    assert.ok(links.get('BEE')!.has('HONEY') && links.get('HONEY')!.has('BEE'));
    assert.throws(() => makeChain(links, 5));
  });

  it('forgives a typo but not a different word', () => {
    assert.ok(isRightWord('house', 'HOUSE'));
    assert.ok(isRightWord('qeustion', 'QUESTION'));
    assert.ok(!isRightWord('MOUSE', 'HOUSE'));
    assert.ok(!isRightWord('HAD', 'HAT'));
  });
});

describe('Missing Links', () => {
  it('shares the players between the teams and shows only the ends', () => {
    const g = play(5);
    assert.deepEqual([g.team('blue').length, g.team('pink').length], [3, 2]);
    assert.deepEqual(openEnds(g.host().words), [1, 5]);
    assert.ok(g.host().words.slice(1, 6).every((w) => w.letters === '' && w.by === null));
    // Nothing sent gives away how long the hidden ones are.
    for (const v of [g.host(), g.view('p0')]) assert.deepEqual(Object.keys(v.words[2]).sort(), ['by', 'letters']);
  });

  it('only the picker picks, only from the ends, and it gives one letter', () => {
    const g = play(4);
    const { control, picker } = g.host();
    const mate = g.team(control).find((id) => id !== picker!.id)!;
    g.game.onInput(mate, { type: 'pick', index: 1 });
    g.game.onInput(picker!.id, { type: 'pick', index: 3 });
    assert.equal(g.host().phase, 'pick');
    g.game.onInput(picker!.id, { type: 'pick', index: 1 });
    assert.equal(g.host().phase, 'guess');
    assert.equal(g.host().words[1].letters, 'D');
    // The other team can't answer; a teammate can.
    g.game.onInput(g.team(control === 'pink' ? 'blue' : 'pink')[0], { type: 'answer', text: 'DOG' });
    assert.equal(g.host().phase, 'guess');
    g.game.onInput(mate, { type: 'answer', text: 'dog' });
    assert.equal(g.host().words[1].by, control);
    mock.timers.tick(2_000);
    assert.equal(g.host().control, control, 'right keeps control');
    assert.notEqual(g.host().picker!.id, picker!.id, 'the pick moves round');
  });

  it('wrong hands over with the letters left showing, and the last letter never comes', () => {
    const g = play(2);
    const first = g.host().control;
    g.go(1, 'DAY');
    assert.notEqual(g.host().control, first);
    assert.equal(g.host().words[1].letters, 'D');
    g.go(1, 'DEN');
    assert.equal(g.host().words[1].letters, 'DO');
    g.game.onInput(g.host().picker!.id, { type: 'pick', index: 1 });
    assert.equal(g.host().lastLetter, true);
    assert.equal(g.host().words[1].letters, 'DO');
    g.go(1, 'DOE');
    assert.equal(g.host().words[1].by, 'nobody', 'both teams missed it with one letter to go');
    assert.equal(g.host().words[1].letters, 'DOG');
    assert.equal(g.room.reduce((n, p) => n + p.score, 0), 0);
  });

  it('scores 100 a word, 200 for the last and 400 for winning the chain, for the whole team', () => {
    const g = play(4);
    const winners = g.host().control;
    for (const i of [1, 2, 3, 4]) g.go(i, CHAIN[i]);
    // One word left: no need to pick.
    assert.equal(g.host().phase, 'guess');
    assert.equal(g.host().current, 5);
    g.go(5, 'TRICK');
    assert.equal(g.host().phase, 'chainEnd');
    assert.equal(g.host().winner, winners);
    for (const p of g.room) assert.equal(p.score, g.team(winners).includes(p.id) ? 1000 : 0);
    mock.timers.tick(7_000);
    assert.equal(g.host().chainNumber, 2);
    assert.notEqual(g.host().control, winners, 'the team behind starts');
  });

  it('a team passes once everyone on it has, and time does it for them', () => {
    const g = play(4);
    const { control, picker } = g.host();
    g.game.onInput(picker!.id, { type: 'pick', index: 5 });
    const [a, b] = g.team(control);
    g.game.giveUp!(a);
    assert.equal(g.view(a).gaveUp, true);
    g.game.onInput(a, { type: 'answer', text: 'TRICK' });
    assert.equal(g.host().phase, 'guess');
    g.game.giveUp!(b);
    assert.equal(g.host().phase, 'result');
    mock.timers.tick(2_000);
    assert.notEqual(g.host().control, control);
    mock.timers.tick(12_000);
    mock.timers.tick(20_000);
    mock.timers.tick(2_000);
    assert.equal(g.host().control, control);
  });

  it('carries on with one team if the other leaves', () => {
    const g = play(2);
    const gone = g.host().control === 'pink' ? 'blue' : 'pink';
    g.room.find((p) => p.id === g.team(gone)[0])!.connected = false;
    g.go(1, 'DAY');
    assert.notEqual(g.host().control, gone);
    assert.equal(g.host().phase, 'pick');
  });
});
