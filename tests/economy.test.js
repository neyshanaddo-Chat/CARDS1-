// Tests for the card economy (supply limits, copy numbers, rarity, value, likes, Card Swap and the ledger).
// Run from the project folder:  node tests/economy.test.js
// It loads the game logic from server.js into a sandbox with an in-memory file system, so nothing on disk changes.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const logic = server.slice(server.indexOf('// ---------- card definitions'), server.indexOf('// ---------- HTTP'));

function world(files = {}) {
  const mem = { ...files };
  const mfs = {
    readFileSync(p) { if (p === 'base') return fs.readFileSync(path.join(ROOT, 'cards/cards.json'), 'utf8'); if (/effects\.json$/.test(p)) return fs.readFileSync(path.join(ROOT, 'cards/effects.json'), 'utf8'); if (!(p in mem)) throw new Error('none'); return mem[p]; },
    writeFileSync(p, d) { mem[p] = String(d); }, renameSync(a, b) { mem[b] = mem[a]; delete mem[a]; },
    existsSync: p => p in mem, mkdirSync() {}, readdirSync: () => [],
  };
  const ctx = { fs: mfs, path, crypto, console: { log() {}, error: (...a) => ctx.errors.push(a.join(' ')) }, errors: [], setInterval() {}, setTimeout() {}, clearTimeout() {}, Date, Math, JSON,
    BASE_CARDS: 'base', CUSTOM_CARDS: 'custom', SAVE_PATH: 'save', CARDS_DIR: '', IMAGES_DIR: '' };
  vm.createContext(ctx);
  vm.runInContext(logic + `
    accounts.forEach(a => a.device = 'dev-' + a.id);
    let clock = Date.UTC(2026, 10, 1);
    econNow = () => clock;
    this.T = { get lab() { return lab; }, get DEFS() { return DEFS; }, get ECON() { return ECON; }, set clock(v) { clock = v; }, get clock() { return clock; },
      act: (acc, type, extra = {}) => labAction({ type, account: acc, device: 'dev-' + acc, ...extra }),
      supplyOf, cardCat, auditLab, ownerFromHistory, cardStats, allStats, mint, engage, packsOf, saveCustomCard, game: () => game, setGame: g => { game = g; }, labGameCoins, startGame, actInner, learned };`, ctx);
  ctx.mem = mem;
  return ctx;
}
let passed = 0;
const test = (name, f) => { try { f(); passed++; console.log('  ✓ ' + name); } catch (e) { console.log('  ✗ ' + name + '\n    ' + (e.stack || e).split('\n').slice(0, 3).join('\n    ')); process.exitCode = 1; } };
const idOfCat = (T, cat) => Object.values(T.DEFS).find(d => !d.placeholder && d.type !== 'Character' && T.cardCat(d) === cat).id;
const rich = (T, ...accs) => { for (const a of accs) { T.act(a, 'lab'); T.lab.coins[a] = 100000; } };
const stdCard = T => Object.values(T.DEFS).find(d => !d.placeholder && d.type === 'Hero');
const clearOwned = (T) => { for (const c of Object.values(T.lab.copies)) c.owner = null; };

console.log('Supply and copies');
test('standard cards stop at 5 copies, across all players', () => {
  const { T } = world(); rich(T, 'neesh', 'dan', 'lochlan'); clearOwned(T);
  const d = stdCard(T); assert.equal(T.supplyOf(d), 5);
  for (const c of Object.values(T.lab.copies)) if (c.card === d.id) delete T.lab.copies[c.id];
  T.lab.minted[d.id] = 0;
  for (let i = 0; i < 5; i++) T.act(['neesh', 'dan', 'lochlan'][i % 3], 'labBuy', { id: d.id });
  assert.throws(() => T.act('neesh', 'labBuy', { id: d.id }), /Sold out/);
  assert.throws(() => T.mint(d.id, 'dan', 'buy'), /Sold out/);
  const nos = Object.values(T.lab.copies).filter(c => c.card === d.id).map(c => c.no).sort();
  assert.deepEqual(nos, [1, 2, 3, 4, 5]);
});
test('every Super-Villain has exactly one copy', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  for (const d of Object.values(T.DEFS).filter(d => d.type === 'Boss')) {
    assert.equal(T.supplyOf(d), 1);
    if (!Object.values(T.lab.copies).some(c => c.card === d.id && c.owner)) T.act('neesh', 'labBuy', { id: d.id });
    assert.throws(() => T.act('dan', 'labBuy', { id: d.id }), /Sold out/);
  }
});
test('nobody can raise a limit: owner release limit only lowers, economy.json cannot raise standard or Super-Villain', () => {
  const { T } = world({ 'economy.json': JSON.stringify({ supply: { standard: 40, supervillain: 9 } }) });
  assert.equal(T.ECON.supply.standard, 5); assert.equal(T.ECON.supply.supervillain, 1);
  rich(T, 'neesh'); const d = stdCard(T);
  T.act('neesh', 'labEdit', { id: d.id, limit: 40, cost: d.cost, power: d.power, vp: d.vp, draw: d.draw });
  assert.equal(T.supplyOf(T.DEFS[d.id]), 5);
  clearOwned(T);
  T.act('neesh', 'labEdit', { id: d.id, limit: 2, cost: d.cost, power: d.power, vp: d.vp, draw: d.draw });
  assert.equal(T.supplyOf(T.DEFS[d.id]), 2);
  assert.throws(() => T.act('dan', 'labEdit', { id: d.id, limit: 5 }), /Only/);
});
test('copy ids are unique and survive selling back (the next buyer gets the same numbered copy)', () => {
  const { T } = world(); rich(T, 'neesh', 'dan');
  const d = stdCard(T); clearOwned(T);
  const v = T.act('neesh', 'labBuy', { id: d.id });
  const mine = v.copies.filter(c => c.card === d.id)[0];
  T.act('neesh', 'labSell', { copy: mine.id });
  const v2 = T.act('dan', 'labBuy', { id: d.id });
  assert.ok(v2.copies.some(c => c.id === mine.id));
  for (let i = 0; i < 20; i++) T.act('dan', 'labPack');
  assert.deepEqual(T.auditLab(), []);
  const ids = Object.keys(T.lab.copies); assert.equal(new Set(ids).size, ids.length);
});
test('Weakness > Punch > Vulnerability limits, configurable but order enforced', () => {
  const { T } = world(); rich(T, 'neesh');
  const s = T.ECON.supply; assert.ok(s.weakness > s.punch && s.punch > s.vulnerability);
  assert.equal(T.supplyOf(T.DEFS.wound), s.weakness); assert.equal(T.supplyOf(T.DEFS.jab), s.punch); assert.equal(T.supplyOf(T.DEFS['slip-up']), s.vulnerability);
  T.act('neesh', 'labLimits', { supply: { weakness: 50, punch: 25, vulnerability: 12 } });
  assert.equal(T.supplyOf(T.DEFS.wound), 50); assert.equal(T.supplyOf(T.DEFS['slip-up']), 12);
  assert.throws(() => T.act('neesh', 'labLimits', { supply: { weakness: 10, punch: 25, vulnerability: 12 } }), /order/);
  assert.throws(() => T.act('neesh', 'labLimits', { supply: { weakness: 10, punch: 10, vulnerability: 2 } }), /order/);
  assert.throws(() => T.act('dan', 'labLimits', { supply: { weakness: 50, punch: 25, vulnerability: 12 } }), /Only/);
});
test('packs follow the availability order (Weakness most, then Punch, then Vulnerability)', () => {
  const { T } = world(); T.act('neesh', 'labLimits', { supply: { weakness: 900, punch: 800, vulnerability: 700 } });
  rich(T, 'neesh'); const n = { weakness: 0, punch: 0, vulnerability: 0, standard: 0, supervillain: 0 };
  for (let i = 0; i < 300; i++) for (const id of T.act('neesh', 'labPack').opened) n[T.cardCat(T.DEFS[T.lab.copies[id].card])]++;
  assert.ok(n.weakness > n.punch && n.punch > n.vulnerability, JSON.stringify(n));
  assert.ok(n.supervillain <= 12);
  assert.deepEqual(T.auditLab(), []);
});
test('old Card Lab saves become numbered copies, capped, extras paid back', () => {
  const d = 'bound-scholar';
  const old = { coins: { neesh: 10, dan: 0 }, owned: { neesh: { [d]: 4 }, dan: { [d]: 3 } }, swaps: [], n: 3 };
  const { T } = world({ 'lab.json': JSON.stringify(old) });
  const c = Object.values(T.lab.copies).filter(x => x.card === d);
  assert.equal(c.length, 5);
  assert.equal(c.filter(x => x.owner === 'neesh').length, 3); // turn by turn, so 3 + 2
  assert.equal(c.filter(x => x.owner === 'dan').length, 2);
  assert.ok(T.lab.coins.neesh > 10 && T.lab.coins.dan > 0);
  assert.deepEqual(T.auditLab(), []);
});
test('custom game card counts cannot go over the supply limit (no more 40)', () => {
  const { T } = world(); const g = T.game(); g.phase = 'lobby';
  const d = stdCard(T);
  T.actInner('x', { type: 'settings', count: { id: d.id, n: 40 } });
  assert.equal(T.game().counts[d.id], 5);
  const b = Object.values(T.DEFS).find(x => x.type === 'Boss');
  T.actInner('x', { type: 'settings', count: { id: b.id, n: 9 } });
  assert.equal(T.game().counts[b.id], 1);
});

console.log('Rarity and value');
test('rarity follows supply: Super-Villain Unique, standard Rare, sold out goes one step rarer', () => {
  const { T } = world(); rich(T, 'neesh'); clearOwned(T);
  const b = Object.values(T.DEFS).find(x => x.type === 'Boss'), d = stdCard(T);
  assert.equal(T.cardStats(b).rarity, 'unique');
  assert.equal(T.cardStats(d).rarity, 'rare');
  assert.equal(T.cardStats(T.DEFS.wound).rarity, 'common');
  for (let i = 0; i < 5; i++) T.act('neesh', 'labBuy', { id: d.id });
  assert.equal(T.cardStats(d).rarity, 'epic');
});
test('a popular Common card is worth far more than a Unique card nobody wants', () => {
  const { T } = world(); rich(T, 'neesh', 'dan', 'lochlan');
  const b = Object.values(T.DEFS).find(x => x.type === 'Boss');
  clearOwned(T); T.act('neesh', 'labBuy', { id: b.id });
  const w = 'wound';
  for (const a of ['dan', 'lochlan', 'neesh']) { T.act(a, 'labLike', { id: w, on: true }); T.act(a, 'labWant', { id: w, on: true }); T.act(a, 'labBuy', { id: w }); }
  T.learned.cards[w] = { bought: 40 };
  const sw = T.cardStats(T.DEFS[w]), sb = T.cardStats(b);
  assert.equal(sw.rarity, 'common'); assert.equal(sb.rarity, 'unique');
  assert.ok(sw.value > sb.value * 5, `common ${sw.value} vs unique ${sb.value}`);
  assert.ok(sb.value < 25, 'an unwanted Unique stays cheap: ' + sb.value);
});
test('likes raise value, losing likes lowers popularity', () => {
  const { T } = world(); rich(T, 'neesh', 'dan', 'lochlan');
  const d = stdCard(T), v0 = T.cardStats(d);
  T.act('dan', 'labLike', { id: d.id, on: true }); T.act('lochlan', 'labLike', { id: d.id, on: true });
  const v1 = T.cardStats(d); assert.ok(v1.value > v0.value && v1.popularity > v0.popularity);
  T.act('dan', 'labLike', { id: d.id, on: false });
  const v2 = T.cardStats(d); assert.ok(v2.popularity < v1.popularity && v2.value < v1.value);
});
test('scarcity adds value with the same demand, but popularity and scarcity are separate numbers', () => {
  const { T } = world(); rich(T, 'dan', 'lochlan');
  const b = Object.values(T.DEFS).find(x => x.type === 'Boss'), d = stdCard(T);
  for (const id of [b.id, d.id]) { T.act('dan', 'labLike', { id, on: true }); T.act('lochlan', 'labLike', { id, on: true }); }
  const sb = T.cardStats(b), sd = T.cardStats(d);
  assert.equal(sb.popularity, sd.popularity); assert.ok(sb.scarcity > sd.scarcity); assert.ok(sb.value > sd.value);
});

console.log('Stopping fake popularity');
test('duplicate likes count once', () => {
  const { T } = world(); rich(T, 'dan'); const d = stdCard(T);
  T.act('dan', 'labLike', { id: d.id, on: true }); const a = T.cardStats(d).likes;
  T.act('dan', 'labLike', { id: d.id, on: true }); T.act('dan', 'labLike', { id: d.id, on: true });
  assert.equal(T.cardStats(d).likes, a); assert.equal(a, 1);
});
test("a creator's own likes do not count", () => {
  const { T } = world({ custom: JSON.stringify([{ id: 'my-blob', name: 'Blob', type: 'Hero', cost: 2 }]) });
  rich(T, 'neesh', 'dan');
  T.act('neesh', 'labLike', { id: 'my-blob', on: true }); assert.equal(T.cardStats(T.DEFS['my-blob']).likes, 0);
  T.act('dan', 'labLike', { id: 'my-blob', on: true }); assert.equal(T.cardStats(T.DEFS['my-blob']).likes, 1);
  assert.equal(T.cardStats(T.DEFS['my-blob']).creator, 'neesh');
});
test('flipping a like over and over is refused and flagged; flagged likes count half', () => {
  const { T } = world(); rich(T, 'dan'); const d = stdCard(T);
  for (let i = 0; i < 4; i++) T.act('dan', 'labLike', { id: d.id, on: i % 2 === 0 });
  assert.throws(() => T.act('dan', 'labLike', { id: d.id, on: true }), /a lot today/);
  assert.ok(T.lab.flags.some(f => f.acc === 'dan'));
  const e = stdCard(T) === d ? Object.values(T.DEFS).filter(x => x.type === 'Hero' && !x.placeholder)[1] : d;
  T.clock += 864e5 * 2; T.act('dan', 'labLike', { id: e.id, on: true });
  assert.equal(T.cardStats(e).likes, 0.5);
  T.clock += 864e5 * 8; assert.equal(T.cardStats(e).likes, 1);
});
test('bursts of likes are rate limited and flagged', () => {
  const { T } = world(); rich(T, 'dan');
  const ids = Object.values(T.DEFS).filter(x => !x.placeholder && x.type !== 'Character').map(x => x.id);
  assert.throws(() => { for (const id of ids) T.act('dan', 'labLike', { id, on: true }); }, /Slow down/);
  assert.ok(T.lab.flags.some(f => /10 minutes/.test(f.why)));
});
test('many offers from one player count as one swap request; open offers weigh less than completed trades', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const d = stdCard(T); T.act('neesh', 'labBuy', { id: d.id }); T.act('neesh', 'labBuy', { id: d.id });
  const theirs = Object.values(T.lab.copies).filter(c => c.card === d.id && c.owner === 'neesh').map(c => c.id);
  T.act('dan', 'labOffer', { want: [theirs[0]], coins: 5 }); T.act('dan', 'labOffer', { want: [theirs[1]], coins: 6 });
  const s = T.cardStats(d); assert.equal(s.requests, 1);
  const P = T.ECON.value.points; assert.ok(P.trade > P.request);
});
test('repeat trades between the same two players count once (no wash trading)', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const d = stdCard(T); T.act('neesh', 'labBuy', { id: d.id });
  const id = Object.values(T.lab.copies).find(c => c.card === d.id && c.owner === 'neesh').id;
  for (let i = 0; i < 4; i++) {
    const [from, to] = i % 2 ? ['neesh', 'dan'] : ['dan', 'neesh'];
    const v = T.act(from, 'labOffer', { want: [id], coins: 10 });
    T.act(to, 'labAnswer', { offer: v.offers[v.offers.length - 1].id, yes: true });
  }
  assert.equal(T.cardStats(d).trades, 1);
});
test('one strange trade price does not take over the value', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const d = stdCard(T); T.act('neesh', 'labBuy', { id: d.id });
  const before = T.cardStats(d).value;
  const id = Object.values(T.lab.copies).find(c => c.card === d.id && c.owner === 'neesh').id;
  const v = T.act('dan', 'labOffer', { want: [id], coins: 50000 });
  T.act('neesh', 'labAnswer', { offer: v.offers[v.offers.length - 1].id, yes: true });
  const s = T.cardStats(d); assert.ok(s.market >= 50000);
  assert.ok(s.value < 0.2 * 50000, 'value ' + s.value);
  assert.ok(s.value > before);
});

console.log('Card Swap');
test('a swap moves the existing copies; no new copy is made, history proves the owner', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const [a, b] = Object.values(T.DEFS).filter(x => x.type === 'Hero' && !x.placeholder);
  T.act('neesh', 'labBuy', { id: a.id }); T.act('dan', 'labBuy', { id: b.id });
  const ca = Object.values(T.lab.copies).find(c => c.card === a.id && c.owner === 'neesh').id;
  const cb = Object.values(T.lab.copies).find(c => c.card === b.id && c.owner === 'dan').id;
  const count = Object.keys(T.lab.copies).length;
  T.act('neesh', 'labList', { copy: ca });
  const v = T.act('dan', 'labOffer', { give: [cb], want: [ca] });
  const offer = v.offers[v.offers.length - 1];
  assert.equal(T.act('neesh', 'lab').offers.find(o => o.id === offer.id).status, 'open');
  T.act('neesh', 'labAnswer', { offer: offer.id, yes: true });
  assert.equal(T.lab.copies[ca].owner, 'dan'); assert.equal(T.lab.copies[cb].owner, 'neesh');
  assert.equal(Object.keys(T.lab.copies).length, count);
  assert.equal(T.ownerFromHistory(ca), 'dan'); assert.equal(T.ownerFromHistory(cb), 'neesh');
  assert.ok(!T.lab.listings.some(l => l.status === 'open' && l.copy === ca), 'listing closes after the swap');
  assert.equal(T.act('neesh', 'labCopy', { id: ca }).verified, true);
});
test('reject, cancel offer, cancel listing; only the right person can do each', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const d = stdCard(T); T.act('neesh', 'labBuy', { id: d.id });
  const id = Object.values(T.lab.copies).find(c => c.card === d.id && c.owner === 'neesh').id;
  const l = T.act('neesh', 'labList', { copy: id }).listings.find(x => x.copy.id === id);
  assert.throws(() => T.act('dan', 'labUnlist', { id: l.id }), /Only/);
  let v = T.act('dan', 'labOffer', { want: [id], coins: 3 }); let o = v.offers[v.offers.length - 1];
  assert.throws(() => T.act('dan', 'labAnswer', { offer: o.id, yes: true }), /someone else/);
  T.act('neesh', 'labAnswer', { offer: o.id, yes: false }); assert.equal(T.lab.offers.find(x => x.id === o.id).status, 'rejected');
  v = T.act('dan', 'labOffer', { want: [id], coins: 4 }); o = v.offers[v.offers.length - 1];
  assert.throws(() => T.act('neesh', 'labCancel', { offer: o.id }), /Only/);
  T.act('dan', 'labCancel', { offer: o.id }); assert.equal(T.lab.offers.find(x => x.id === o.id).status, 'cancelled');
  T.act('neesh', 'labUnlist', { id: l.id }); assert.equal(T.lab.listings.find(x => x.id === l.id).status, 'cancelled');
  assert.equal(T.lab.copies[id].owner, 'neesh');
});
test('an offer closes if a card in it is sent away first; you cannot offer cards that are not yours', () => {
  const { T } = world(); rich(T, 'neesh', 'dan', 'lochlan'); clearOwned(T);
  const d = stdCard(T); T.act('neesh', 'labBuy', { id: d.id });
  const id = Object.values(T.lab.copies).find(c => c.card === d.id && c.owner === 'neesh').id;
  const v = T.act('dan', 'labOffer', { want: [id], coins: 3 }); const o = v.offers[v.offers.length - 1];
  T.act('neesh', 'labSend', { to: 'lochlan', copies: [id] });
  assert.equal(T.lab.offers.find(x => x.id === o.id).status, 'void');
  assert.throws(() => T.act('dan', 'labOffer', { give: [id], want: [id] }), /isn't yours|one other player/);
});
test('private collections: only listed cards can be asked for', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const d = stdCard(T); T.act('neesh', 'labBuy', { id: d.id });
  const id = Object.values(T.lab.copies).find(c => c.card === d.id && c.owner === 'neesh').id;
  T.act('neesh', 'labPrivacy', { value: 'listed' });
  assert.equal(T.act('dan', 'lab').people.find(p => p.id === 'neesh').copies, null);
  assert.throws(() => T.act('dan', 'labOffer', { want: [id], coins: 1 }), /only swaps/);
  T.act('neesh', 'labList', { copy: id });
  T.act('dan', 'labOffer', { want: [id], coins: 1 });
});
test('suggested exchanges pair cards each side wants', () => {
  const { T } = world(); rich(T, 'neesh', 'dan'); clearOwned(T);
  const [a, b] = Object.values(T.DEFS).filter(x => x.type === 'Hero' && !x.placeholder);
  T.act('neesh', 'labBuy', { id: a.id }); T.act('dan', 'labBuy', { id: b.id });
  T.act('neesh', 'labWant', { id: b.id, on: true }); T.act('dan', 'labWant', { id: a.id, on: true });
  const s = T.act('neesh', 'lab').suggestions;
  assert.ok(s.some(x => x.get.card === b.id && x.give.card === a.id && /each want/.test(x.why)));
});

test('just looking does not tell the phones to reload (no refresh loop)', () => {
  const { T } = world(); T.act('neesh', 'lab'); const n = T.lab.n || 0;
  T.act('neesh', 'lab'); T.act('dan', 'lab'); assert.equal(T.lab.n || 0, n);
  T.act('neesh', 'labPack'); assert.ok(T.lab.n > n);
});

console.log('Games');
test('game popularity counts likes, players, games played and repeat players', () => {
  const { T } = world(); rich(T, 'neesh', 'dan');
  const g0 = T.act('neesh', 'lab').games[0];
  T.setGame({ ...T.game(), players: [{ account: 'neesh', name: 'Neyshan' }, { account: 'dan', name: 'Daniel' }], scores: [{ name: 'Neyshan' }, { name: 'Daniel' }] });
  T.labGameCoins('Neyshan'); T.labGameCoins('Daniel');
  T.act('dan', 'labGameLike', { id: 'apes', on: true });
  const g = T.act('neesh', 'lab').games[0];
  assert.equal(g.plays, 2); assert.equal(g.players, 2); assert.equal(g.repeat, 2); assert.equal(g.likes, 1);
  assert.ok(g.value > g0.value);
});

console.log('Creator packs');
const mk = (T, card) => T.saveCustomCard({ card });
test('a pack made as an add-on, or that boosts the other pack, gets the Addition badge', () => {
  const { T } = world();
  mk(T, { name: 'Owl', type: 'Hero', pack: 'Night Watch', cost: 3, power: 2 });
  mk(T, { name: 'Bat', type: 'Hero', pack: 'Night Watch', cost: 4, draw: 1 });
  mk(T, { name: 'Gadget', type: 'Gear', pack: 'Toolkit', addOnFor: 'Night Watch', cost: 2, power: 1 });
  mk(T, { name: 'Rally', type: 'Power', pack: 'Team Up', cost: 3, effects: [{ id: 'cond:{"need":"Hero","power":"{n}"}', n: 2 }] });
  mk(T, { name: 'Lone', type: 'Place', pack: 'Swamp', cost: 5, vp: 2 });
  const packs = Object.fromEntries(T.packsOf('neesh').map(p => [p.name, p]));
  assert.equal(packs['Night Watch'].cards.length, 2);
  assert.ok(packs.Toolkit.addition); assert.match(packs.Toolkit.worksWith[0].why.join(), /add-on for Night Watch/);
  assert.ok(packs['Team Up'].addition); assert.equal(packs['Team Up'].worksWith[0].with, 'Night Watch'); assert.match(packs['Team Up'].worksWith[0].why.join(), /boosts Hero/);
  assert.ok(packs['Night Watch'].addition, 'the base pack also shows what goes with it');
  assert.equal(packs.Swamp.addition, false); assert.equal(packs.Swamp.worksWith.length, 0);
});
test('same-name packs ignore capital letters, and cards with no pack stay out', () => {
  const { T } = world();
  mk(T, { name: 'A', type: 'Hero', pack: 'Storm ' }); mk(T, { name: 'B', type: 'Hero', pack: 'storm' }); mk(T, { name: 'C', type: 'Hero' });
  const packs = T.packsOf('neesh'); assert.equal(packs.length, 1); assert.equal(packs[0].cards.length, 2);
});
test('a card cannot be an add-on for its own pack, and add-on needs a pack', () => {
  const { T } = world();
  const a = mk(T, { name: 'A', type: 'Hero', pack: 'Solo', addOnFor: 'Solo' }); const b = mk(T, { name: 'B', type: 'Hero', addOnFor: 'Solo' });
  assert.equal(b.addOnFor, ''); const p = T.packsOf('neesh'); assert.equal(p[0].addOnFor, ''); assert.equal(a.pack, 'Solo');
});
test('Creator Profiles lists the packs', () => {
  const { T } = world(); mk(T, { name: 'A', type: 'Hero', pack: 'One' }); rich(T, 'neesh');
  const c = T.act('neesh', 'lab').creators.find(x => x.id === 'neesh'); assert.equal(c.packs[0].name, 'One');
});

console.log(`\n${passed} passed${process.exitCode ? ', some failed' : ''}`);
