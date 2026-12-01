// Tests for Card Studio music and sounds: saving a card's or a game's sounds, owner-only, and the automatic sounds in public/sound.js.
// Run from the project folder:  node tests/sounds.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const logic = server.slice(server.indexOf('// ---------- card definitions'), server.indexOf('// ---------- HTTP'));
function world() {
  const mem = {};
  const mfs = {
    readFileSync(p) { if (p === 'base') return fs.readFileSync(path.join(ROOT, 'cards/cards.json'), 'utf8'); if (/effects\.json$/.test(p)) return fs.readFileSync(path.join(ROOT, 'cards/effects.json'), 'utf8'); if (!(p in mem)) throw new Error('none'); return mem[p]; },
    writeFileSync(p, d) { mem[p] = String(d); }, renameSync(a, b) { mem[b] = mem[a]; delete mem[a]; }, existsSync: p => p in mem, mkdirSync() {}, readdirSync: () => [],
  };
  const ctx = { fs: mfs, path, crypto, console: { log() {}, error() {} }, setInterval() {}, setTimeout() {}, clearTimeout() {}, Date, Math, JSON,
    BASE_CARDS: 'base', CUSTOM_CARDS: 'custom', SAVE_PATH: 'save', CARDS_DIR: '', IMAGES_DIR: '' };
  vm.createContext(ctx);
  vm.runInContext(logic + `
    accounts.forEach(a => a.device = 'dev-' + a.id);
    this.T = { get DEFS() { return DEFS; }, get v() { return defsVersion; }, act: (dev, extra) => actInner('', { device: dev, ...extra }) };`, ctx);
  ctx.mem = mem;
  return ctx;
}
let passed = 0;
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
const test = (name, f) => { try { f(); passed++; console.log('  ✓ ' + name); } catch (e) { console.log('  ✗ ' + name + '\n    ' + (e.stack || e).split('\n').slice(0, 3).join('\n    ')); process.exitCode = 1; } };
const someChar = w => Object.values(w.T.DEFS).find(c => c.type === 'Character').id;

test('the owner sets a character theme and sound, and the card carries it', () => {
  const w = world(), id = someChar(w), v = w.T.v;
  w.T.act('dev-neesh', { type: 'soundSet', target: 'card', id, sound: { music: { theme: 'storm', seed: 42 }, sfx: { ability: 'thunder' } } });
  same(w.T.DEFS[id].sound, { music: { theme: 'storm', seed: 42 }, sfx: { ability: 'thunder' } });
  assert.ok(w.T.v > v, 'phones are told to reload cards');
});
test('only the owner can change sounds', () => {
  const w = world(), id = someChar(w);
  assert.throws(() => w.T.act('dev-dan', { type: 'soundSet', target: 'card', id, sound: { music: { theme: 'storm', seed: 1 } } }), /can change sounds/);
  assert.strictEqual(w.T.DEFS[id].sound, undefined);
});
test('bad values are dropped and unknown cards are refused', () => {
  const w = world(), id = someChar(w);
  w.T.act('dev-neesh', { type: 'soundSet', target: 'card', id, sound: { music: { theme: '<script>', seed: 99999 }, sfx: { play: 'zap', hack: 'boom', buy: 'x'.repeat(50) } } });
  same(w.T.DEFS[id].sound, { sfx: { play: 'zap' } });
  assert.throws(() => w.T.act('dev-neesh', { type: 'soundSet', target: 'card', id: 'nope', sound: {} }), /not found/);
});
test('game sounds save, and null puts the automatic sounds back', () => {
  const w = world();
  const r = w.T.act('dev-neesh', { type: 'soundSet', target: 'game', id: 'eights', sound: { music: { theme: 'casino', seed: 5 }, sfx: { turn: 'chime' } } });
  same(r.games.eights.music, { theme: 'casino', seed: 5 });
  same(w.T.act('', { type: 'sounds' }).games.eights.sfx, { turn: 'chime' });
  w.T.act('dev-neesh', { type: 'soundSet', target: 'game', id: 'eights', sound: null });
  same(w.T.act('', { type: 'sounds' }).games, {});
});

// sound.js in a pretend browser (no audio device needed for these)
const store = {};
const win = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } };
const sctx = { window: win, localStorage: win.localStorage, document: { addEventListener() {}, hidden: false }, setInterval, clearInterval, setTimeout, Math, console };
vm.createContext(sctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/sound.js'), 'utf8'), sctx);
const S = win.DBSound;
test('every card gets its own automatic theme and sounds from real themes and effects', () => {
  const cards = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/cards.json'), 'utf8'));
  const tunes = new Set();
  for (const c of cards) {
    const s = S.forCard(c);
    assert.ok(S.THEMES.some(t => t.id === s.music.theme), c.id + ' theme');
    for (const e in s.sfx) assert.ok(S.SFX_IDS.includes(s.sfx[e]), c.id + ' ' + e);
    tunes.add(s.music.theme + ':' + s.music.seed);
  }
  const chars = cards.filter(c => c.type === 'Character').map(c => { const m = S.forCard(c).music; return m.theme + ':' + m.seed; });
  assert.strictEqual(new Set(chars).size, chars.length, 'no two characters share a tune');
});
test('Card Studio picks win over the automatic ones, and game picks over game defaults', () => {
  const s = S.forCard({ id: 'x', name: 'Bolt', type: 'Hero', sound: { sfx: { play: 'heal' } } });
  assert.strictEqual(s.sfx.play, 'heal'); assert.strictEqual(s.sfx.buy, 'coin');
  S.setSaved({ games: { gin: { music: { theme: 'calm', seed: 2 } } } });
  same(S.forGame('gin').music, { theme: 'calm', seed: 2 });
  assert.strictEqual(S.forGame('gin').sfx.play, 'flip');
});
test('volume and mute are saved on the phone', () => {
  S.set('musicVol', 20); S.set('sfx', false);
  assert.strictEqual(S.prefs.musicVol, 20); assert.strictEqual(S.prefs.sfxOn, false);
  assert.ok(/Effects off/.test(S.controls()));
});
console.log(`\n${passed} passed`);
