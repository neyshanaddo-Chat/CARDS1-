// Tests for the nine cards added from Neyshan's Crisis 2 photos (Blood Tithe, Mote Knight, Grave Relic,
// Starfall Mace, Prism Surge, The Drowned King, The Grave Mind, Bone Archer, Pale Dawn Ring). Run from the project folder:  node tests/photo-cards.test.js
// It loads the game logic from server.js into a sandbox with an in-memory file system, so nothing on disk changes.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const logic = server.slice(server.indexOf('// ---------- card definitions'), server.indexOf('// ---------- HTTP'));

function world() {
  const mem = {};
  const mfs = {
    readFileSync(p) { if (p === 'base') return fs.readFileSync(path.join(ROOT, 'cards/cards.json'), 'utf8'); if (/effects\.json$/.test(p)) return fs.readFileSync(path.join(ROOT, 'cards/effects.json'), 'utf8'); if (!(p in mem)) throw new Error('none'); return mem[p]; },
    writeFileSync(p, d) { mem[p] = String(d); }, renameSync(a, b) { mem[b] = mem[a]; delete mem[a]; },
    existsSync: p => p in mem, mkdirSync() {}, readdirSync: () => [],
  };
  const ctx = { fs: mfs, path, crypto, console: { log() {}, error() {} }, setInterval() {}, setTimeout() {}, clearTimeout() {}, Date, Math, JSON,
    BASE_CARDS: 'base', CUSTOM_CARDS: 'custom', SAVE_PATH: 'save', CARDS_DIR: '', IMAGES_DIR: '' };
  vm.createContext(ctx);
  vm.runInContext(logic + `
    DEFS = loadDefs();
    this.T = { playCard, answerOffer, autoAnswer, inst, def, get game() { return game; },
      setup() {
        const mk = name => ({ name, token: name, character: null, deck: [], hand: [], discard: [], played: [], power: 0, removals: 0, fx: newFx() });
        game = { ...game, phase: 'playing', players: [mk('A'), mk('B')], turn: 0, lineup: [], mainDeck: [], trashed: [], bosses: [], log: [], woundsLeft: 20, kickLeft: 16 };
        return game;
      } };`, ctx);
  return ctx.T;
}
let passed = 0;
const test = (name, f) => { try { f(); passed++; console.log('  ✓ ' + name); } catch (e) { console.log('  ✗ ' + name + '\n    ' + (e.stack || e).split('\n').slice(0, 3).join('\n    ')); process.exitCode = 1; } };
const ids = list => list.map(c => c.id).sort();
function fresh() { const T = world(); const g = T.setup(); const [a, b] = g.players; return { T, g, a, b }; }
function play(T, p, id) { const c = T.inst(id); p.hand.push(c); T.playCard(p, c.uid); return c; }
const offer = (p, kind) => { const o = p.fx.offers.find(x => x.kind === kind); assert.ok(o, 'expected a ' + kind + ' choice'); return o; };

console.log('Card data');
test('all nine cards exist with art and poster files', () => {
  const T = world();
  for (const id of ['blood-tithe', 'mote-knight', 'grave-relic', 'starfall-mace', 'prism-surge', 'drowned-king', 'grave-mind', 'bone-archer', 'pale-ring']) {
    const d = T.def(id); assert.ok(d && !d.placeholder, id);
    assert.ok(fs.existsSync(path.join(ROOT, d.image)) && fs.existsSync(path.join(ROOT, d.poster)), id + ' art');
  }
});
test('no card is a DC name', () => {
  const T = world();
  for (const id of ['blood-tithe', 'mote-knight', 'grave-relic', 'starfall-mace', 'prism-surge', 'drowned-king', 'grave-mind', 'bone-archer', 'pale-ring'])
    assert.ok(!/rage blood|atom|batman|nth metal|emotional spectrum|aquaman|lantern|martian|manhunter|green arrow|white lantern/i.test(T.def(id).name + T.def(id).text));
});

console.log('Blood Tithe');
test('destroys your cost-0 card, then your foe destroys one and you draw', () => {
  const { T, g, a, b } = fresh();
  const w = T.inst('wound'); a.discard.push(w, T.inst('quick-cadet'));
  b.discard.push(T.inst('jab'), T.inst('wound')); a.deck.push(T.inst('jab'));
  play(T, a, 'blood-tithe');
  assert.equal(a.power, 2);
  T.answerOffer(a, offer(a, 'purgeOwnZero').id, w.uid);
  assert.deepEqual(ids(a.discard), ['quick-cadet']);
  T.answerOffer(a, offer(a, 'purgeFoeZero').id, 'yes');
  assert.deepEqual(ids(b.discard), ['jab'], 'foe drops their Weakness first');
  assert.equal(a.hand.length, 1, 'you draw a card');
  assert.equal(g.trashed.length, 2);
});
test('saying no to the foe means no draw', () => {
  const { T, a, b } = fresh();
  b.discard.push(T.inst('wound')); a.deck.push(T.inst('jab'));
  play(T, a, 'blood-tithe');
  assert.ok(!a.fx.offers.some(o => o.kind === 'purgeOwnZero'), 'no own choice when you have no cost-0 card');
  T.answerOffer(a, offer(a, 'purgeFoeZero').id, 'no');
  assert.equal(a.hand.length, 0); assert.equal(b.discard.length, 1);
});

console.log('Mote Knight');
test('destroy a card, take a same-cost card from the destroyed pile', () => {
  const { T, g, a } = fresh();
  const old = T.inst('quick-cadet'); g.trashed.push(old, T.inst('bloodhorn-priest'));
  const mine = T.inst('barrier-field'); a.hand.push(mine); // cost 3, like Quick Cadet
  play(T, a, 'mote-knight');
  T.answerOffer(a, offer(a, 'shrinkSwap').id, mine.uid);
  assert.deepEqual(ids(a.hand), ['quick-cadet']);
  assert.deepEqual(ids(g.trashed), ['barrier-field', 'bloodhorn-priest']);
});
test('with two choices it asks which one', () => {
  const { T, g, a } = fresh();
  g.trashed.push(T.inst('quick-cadet'), T.inst('grinner'));
  const mine = T.inst('barrier-field'); a.hand.push(mine);
  play(T, a, 'mote-knight');
  T.answerOffer(a, offer(a, 'shrinkSwap').id, mine.uid);
  const o = offer(a, 'trashPick'); assert.equal(o.cards.length, 2);
  T.answerOffer(a, o.id, o.cards.find(c => c.id === 'grinner').uid);
  assert.deepEqual(ids(a.hand), ['grinner']);
});
test('skipping keeps your hand', () => {
  const { T, a } = fresh(); a.hand.push(T.inst('jab'));
  play(T, a, 'mote-knight'); T.answerOffer(a, offer(a, 'shrinkSwap').id, 'skip');
  assert.deepEqual(ids(a.hand), ['jab']);
});

console.log('Grave Relic');
test('+3 power and gains line-up cards named like destroyed cards', () => {
  const { T, g, a } = fresh();
  g.trashed.push(T.inst('grinner'));
  g.lineup.push(T.inst('grinner'), T.inst('quick-cadet'), T.inst('grinner'));
  play(T, a, 'grave-relic');
  assert.equal(a.power, 3);
  assert.deepEqual(ids(a.discard), ['grinner', 'grinner']);
  assert.deepEqual(ids(g.lineup), ['quick-cadet']);
});

console.log('Starfall Mace');
test('your own Hero on top is drawn', () => {
  const { T, a } = fresh(); a.deck.push(T.inst('quick-cadet'));
  play(T, a, 'starfall-mace'); assert.equal(a.power, 2);
  T.answerOffer(a, offer(a, 'maceWho').id, 'me');
  assert.deepEqual(ids(a.hand), ['quick-cadet']);
});
test('your own non-Hero: choose to discard it', () => {
  const { T, a } = fresh(); a.deck.push(T.inst('wound'));
  play(T, a, 'starfall-mace'); T.answerOffer(a, offer(a, 'maceWho').id, 'me');
  T.answerOffer(a, offer(a, 'peekKeep').id, 'discard');
  assert.deepEqual(ids(a.discard), ['wound']); assert.equal(a.deck.length, 0);
});
test('on your opponent: a Hero is drawn by them, a cost-0 card is discarded', () => {
  const { T, a, b } = fresh(); b.deck.push(T.inst('jab'), T.inst('quick-cadet'));
  play(T, a, 'starfall-mace'); T.answerOffer(a, offer(a, 'maceWho').id, 'foe');
  assert.deepEqual(ids(b.hand), ['quick-cadet']);
  play(T, a, 'starfall-mace'); T.answerOffer(a, offer(a, 'maceWho').id, 'foe');
  assert.deepEqual(ids(b.discard), ['jab']);
});

console.log('Prism Surge');
test('+2 power and counts as a Power Ring', () => {
  const { T, a } = fresh(); play(T, a, 'prism-surge');
  assert.equal(a.power, 2); assert.ok(T.def('prism-surge').ring);
});

console.log('The Drowned King');
test('draws a card; foe puts two cost-0 cards on the bottom of their deck', () => {
  const { T, a, b } = fresh();
  a.deck.push(T.inst('jab'));
  const top = T.inst('quick-cadet'); b.deck.push(top);
  b.discard.push(T.inst('wound'), T.inst('jab'), T.inst('grinner'), T.inst('jab'));
  play(T, a, 'drowned-king');
  assert.equal(a.hand.length, 1);
  assert.deepEqual(ids(b.discard), ['grinner', 'wound']);
  assert.deepEqual(ids(b.deck.slice(0, 2)), ['jab', 'jab']); assert.equal(b.deck[b.deck.length - 1], top, 'top card unchanged');
});
test('a Defense card blocks it', () => {
  const { T, b } = fresh(); const a = T.game.players[0];
  b.hand.push(T.inst('barrier-field')); b.discard.push(T.inst('jab'));
  play(T, a, 'drowned-king');
  assert.deepEqual(ids(b.discard), ['barrier-field', 'jab']);
});

console.log('The Grave Mind');
test('+3 power; foe discards at random and you may play it, then it stays theirs', () => {
  const { T, a, b } = fresh();
  b.hand.push(T.inst('quick-cadet')); a.deck.push(T.inst('jab'));
  play(T, a, 'grave-mind');
  assert.deepEqual(ids(b.discard), ['quick-cadet']); assert.equal(b.hand.length, 0);
  T.answerOffer(a, offer(a, 'borrowFoe').id, 'yes');
  assert.equal(a.power, 4, '+3 and Quick Cadet +1'); assert.equal(a.hand.length, 1, 'Quick Cadet drew a card');
  assert.deepEqual(ids(b.discard), ['quick-cadet']); assert.deepEqual(ids(a.played), ['grave-mind']);
});
test('saying no plays nothing', () => {
  const { T, a, b } = fresh(); b.hand.push(T.inst('quick-cadet'));
  play(T, a, 'grave-mind'); T.answerOffer(a, offer(a, 'borrowFoe').id, 'no');
  assert.equal(a.power, 3);
});

console.log('Bone Archer');
test('+2 power; foe destroys a Starter in hand (Vulnerability first)', () => {
  const { T, g, a, b } = fresh();
  b.hand.push(T.inst('jab'), T.inst('slip-up'), T.inst('grinner'));
  play(T, a, 'bone-archer'); assert.equal(a.power, 2);
  assert.deepEqual(ids(b.hand), ['grinner', 'jab']); assert.deepEqual(ids(g.trashed), ['slip-up']);
});
test('no Starter in hand: top card of their deck is destroyed', () => {
  const { T, g, a, b } = fresh();
  b.hand.push(T.inst('grinner')); b.deck.push(T.inst('jab'), T.inst('quick-cadet'));
  play(T, a, 'bone-archer');
  assert.deepEqual(ids(g.trashed), ['quick-cadet']); assert.equal(b.deck.length, 1);
});

console.log('Pale Dawn Ring');
test('brings a destroyed Hero back into your opponent\'s discard pile', () => {
  const { T, g, a, b } = fresh();
  g.trashed.push(T.inst('quick-cadet'), T.inst('grinner'));
  play(T, a, 'pale-ring');
  const o = offer(a, 'trashHero'); assert.deepEqual(ids(o.cards), ['quick-cadet']);
  T.answerOffer(a, o.id, o.cards[0].uid);
  T.answerOffer(a, offer(a, 'heroWhere').id, 'foe');
  assert.deepEqual(ids(b.discard), ['quick-cadet']); assert.deepEqual(ids(g.trashed), ['grinner']); assert.equal(a.power, 0);
});
test('+2 power if you decline, or if no Hero was destroyed', () => {
  const { T, g, a } = fresh(); g.trashed.push(T.inst('quick-cadet'));
  play(T, a, 'pale-ring'); T.answerOffer(a, offer(a, 'trashHero').id, 'none');
  assert.equal(a.power, 2);
  const w = fresh(); play(w.T, w.a, 'pale-ring'); assert.equal(w.a.power, 2);
  assert.ok(T.def('pale-ring').ring && T.def('pale-ring').vpRings);
});

console.log('Bot / end of turn');
test('unanswered choices are settled automatically', () => {
  const { T, a, b } = fresh();
  a.discard.push(T.inst('wound')); b.discard.push(T.inst('wound')); a.deck.push(T.inst('jab'), T.inst('grinner'));
  play(T, a, 'blood-tithe'); play(T, a, 'starfall-mace');
  T.autoAnswer(a);
  assert.equal(a.fx.offers.length, 0);
});
console.log(`\n${passed} passed${process.exitCode ? ', some failed' : ''}`);
