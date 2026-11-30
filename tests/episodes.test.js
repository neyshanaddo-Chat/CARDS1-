// Tests for comics and episodes: making a comic is free, turning it into an episode costs coins,
// and the maker earns coins the first time each other player watches it.
// Run from the project folder:  node tests/episodes.test.js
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
    accounts.forEach(a => a.device = 'dev-' + a.id);
    this.T = { get lab() { return lab; }, get DEFS() { return DEFS; }, get ECON() { return ECON; },
      act: (acc, type, extra = {}) => labAction({ type, account: acc, device: 'dev-' + acc, ...extra }) };`, ctx);
  return ctx.T;
}
let passed = 0;
const test = (name, f) => { try { f(); passed++; console.log('  ✓ ' + name); } catch (e) { console.log('  ✗ ' + name + '\n    ' + (e.stack || e).split('\n').slice(0, 3).join('\n    ')); process.exitCode = 1; } };
const heroes = T => Object.values(T.DEFS).filter(d => !d.placeholder && d.type === 'Hero').map(d => d.id);
const comic = (T, n = 3) => ({ title: 'Night Shift', transition: 'wipe', panels: heroes(T).slice(0, n).map((card, i) => ({ card, text: 'Panel ' + (i + 1), sfx: 'POW!', motion: 'shake' })) });

console.log('Comics and episodes');
test('making and saving a comic is free and private', () => {
  const T = world(); T.act('neesh', 'lab'); const coins = T.lab.coins.neesh;
  const v = T.act('neesh', 'labComicSave', { comic: comic(T) });
  assert.equal(v.coins, coins);
  assert.equal(v.comics.length, 1); assert.equal(v.comic.panels.length, 3); assert.equal(v.comic.ep, null);
  assert.equal(T.act('dan', 'lab').episodes.length, 0);
  assert.equal(T.act('dan', 'lab').comics.length, 0);
});
test('bad input is cleaned: unknown motions, long text, too many panels, missing cards', () => {
  const T = world();
  const c = comic(T, 1); c.panels[0].motion = 'explode'; c.panels[0].text = 'x'.repeat(500);
  const v = T.act('neesh', 'labComicSave', { comic: c });
  assert.equal(v.comic.panels[0].motion, 'zoom-in'); assert.equal(v.comic.panels[0].text.length, 160);
  const many = comic(T, 1); many.panels = Array(40).fill(many.panels[0]);
  assert.equal(T.act('neesh', 'labComicSave', { comic: many }).comic.panels.length, T.ECON.episode.maxPanels);
  assert.throws(() => T.act('neesh', 'labComicSave', { comic: { panels: [{ card: 'not-a-card' }] } }), /no longer exists/);
});
test('paying turns a comic into an episode everyone can see, priced by panel count', () => {
  const T = world(); T.act('neesh', 'lab');
  const id = T.act('neesh', 'labComicSave', { comic: comic(T, 4) }).comic.id;
  const before = T.lab.coins.neesh, price = T.ECON.episode.base + 4 * T.ECON.episode.perPanel;
  const v = T.act('neesh', 'labEpisode', { id });
  assert.equal(v.coins, before - price); assert.equal(v.comic.ep.no, 1); assert.equal(v.comic.ep.paid, price);
  const dan = T.act('dan', 'lab');
  assert.equal(dan.episodes.length, 1); assert.equal(dan.episodes[0].byName, 'Neyshan');
  assert.ok(T.lab.tx.some(t => t.kind === 'episode' && t.coins === price));
});
test('not enough coins, too few panels, or someone else’s comic cannot be released', () => {
  const T = world(); T.act('neesh', 'lab');
  const id = T.act('neesh', 'labComicSave', { comic: comic(T, 3) }).comic.id;
  T.lab.coins.neesh = 1;
  assert.throws(() => T.act('neesh', 'labEpisode', { id }), /costs/);
  T.lab.coins.neesh = 1000;
  assert.throws(() => T.act('dan', 'labEpisode', { id }), /Only the person/);
  const one = T.act('neesh', 'labComicSave', { comic: comic(T, 1) }).comic.id;
  assert.throws(() => T.act('neesh', 'labEpisode', { id: one }), /at least/);
});
test('the episode is a snapshot: later edits do not change it until re-released, which keeps its number', () => {
  const T = world(); T.act('neesh', 'lab'); T.lab.coins.neesh = 1000;
  const id = T.act('neesh', 'labComicSave', { comic: comic(T, 2) }).comic.id;
  T.act('neesh', 'labEpisode', { id });
  const c2 = comic(T, 3); c2.title = 'New title';
  let v = T.act('neesh', 'labComicSave', { id, comic: c2 });
  assert.equal(v.comic.ep.title, 'Night Shift'); assert.equal(v.comic.ep.panels.length, 2); assert.equal(v.comic.changed, true);
  v = T.act('neesh', 'labEpisode', { id });
  assert.equal(v.comic.ep.title, 'New title'); assert.equal(v.comic.ep.no, 1); assert.equal(v.comic.changed, false);
});
test('the maker earns coins once per other viewer; watching your own earns nothing', () => {
  const T = world(); T.act('neesh', 'lab'); T.act('dan', 'lab'); T.lab.coins.neesh = 1000;
  const id = T.act('neesh', 'labComicSave', { comic: comic(T) }).comic.id;
  T.act('neesh', 'labEpisode', { id });
  const c0 = T.lab.coins.neesh;
  T.act('neesh', 'labWatch', { id }); assert.equal(T.lab.coins.neesh, c0);
  T.act('dan', 'labWatch', { id }); T.act('dan', 'labWatch', { id });
  assert.equal(T.lab.coins.neesh, c0 + T.ECON.episode.viewCoins);
  const v = T.act('dan', 'lab'); assert.equal(v.episodes[0].ep.views, 1); assert.equal(v.episodes[0].ep.watched, true);
});
test('likes: one per player, not on your own episode', () => {
  const T = world(); T.act('neesh', 'lab'); T.lab.coins.neesh = 1000;
  const id = T.act('neesh', 'labComicSave', { comic: comic(T) }).comic.id;
  T.act('neesh', 'labEpisode', { id });
  assert.throws(() => T.act('neesh', 'labEpisodeLike', { id, on: true }), /own/);
  T.act('dan', 'labEpisodeLike', { id, on: true }); T.act('dan', 'labEpisodeLike', { id, on: true });
  assert.equal(T.act('dan', 'lab').episodes[0].ep.likes, 1);
  T.act('dan', 'labEpisodeLike', { id, on: false });
  assert.equal(T.act('dan', 'lab').episodes[0].ep.liked, false);
});
test('deleting a comic removes its episode; only the maker can delete', () => {
  const T = world(); T.act('neesh', 'lab'); T.lab.coins.neesh = 1000;
  const id = T.act('neesh', 'labComicSave', { comic: comic(T) }).comic.id;
  T.act('neesh', 'labEpisode', { id });
  assert.throws(() => T.act('dan', 'labComicDelete', { id }), /Only the person/);
  T.act('neesh', 'labComicDelete', { id });
  assert.equal(T.act('dan', 'lab').episodes.length, 0);
});
console.log(`\n${passed} passed`);
