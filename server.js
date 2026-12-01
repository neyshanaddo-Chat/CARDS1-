// Deck Builder: a private two-player deck building game for your home wifi.
// No installs needed beyond Node.js. Run:  node server.js
if (Number(process.versions.node.split('.')[0]) < 16) {
  console.error('\n  This game needs a newer Node.js (version 16 or later). You have ' + process.version + '.');
  console.error('  Get the LTS version from https://nodejs.org, install it, then start the game again.\n');
  process.exit(1);
}
const http = require('http');
const dgram = require('dgram');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;
const CARDS_DIR = path.join(ROOT, 'cards');
const IMAGES_DIR = path.join(CARDS_DIR, 'images');
const BASE_CARDS = path.join(CARDS_DIR, 'cards.json');
const CUSTOM_CARDS = path.join(CARDS_DIR, 'my-cards.json');
const CONFIG_PATH = path.join(ROOT, 'config.json');
const SAVE_PATH = path.join(ROOT, 'saved-game.json');

fs.mkdirSync(IMAGES_DIR, { recursive: true });

// ---------- config / PIN ----------
let config = {};
try { config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch {}
if (!config.pin) {
  config.pin = String(crypto.randomInt(1000, 10000));
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}
const PIN = String(config.pin);

// ---------- card definitions ----------
function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
// Card Lab changes to any card (original or your own): cost, power, VP, cards drawn, rarity and release limit.
const TWEAKS_PATH = path.join(CARDS_DIR, 'card-tweaks.json');
const TWEAK_KEYS = ['cost', 'power', 'vp', 'draw', 'rarity', 'limit'];
// Card Studio music and sound choices: { cards: { id: sound }, games: { id: sound } }. Cards get them as card.sound.
const SOUNDS_PATH = path.join(CARDS_DIR, 'card-sounds.json');
const SOUND_EVENTS = ['play', 'attack', 'buy', 'defeat', 'ability', 'turn', 'boss', 'shuffle', 'win', 'lose'];
function cleanSound(x) {
  if (!x || typeof x !== 'object') return null;
  const id = v => (typeof v === 'string' && /^[a-z0-9-]{1,20}$/.test(v) ? v : null);
  const out = {};
  if (x.music && id(x.music.theme)) out.music = { theme: id(x.music.theme), seed: Math.min(9999, Math.max(0, Math.round(Number(x.music.seed) || 0))) };
  const fx = {}; for (const e of SOUND_EVENTS) if (x.sfx && id(x.sfx[e])) fx[e] = id(x.sfx[e]);
  if (Object.keys(fx).length) out.sfx = fx;
  if (x.charMusic !== undefined) out.charMusic = !!x.charMusic;
  return Object.keys(out).length ? out : null;
}
function loadDefs() {
  const base = readJson(BASE_CARDS, []);
  const custom = readJson(CUSTOM_CARDS, []).map(c => ({ ...c, custom: true }));
  const tweaks = readJson(TWEAKS_PATH, {});
  const map = {};
  for (const c of [...base, ...custom]) map[c.id] = c;
  const sounds = readJson(SOUNDS_PATH, {}).cards || {};
  for (const id in sounds) if (map[id]) map[id] = { ...map[id], sound: sounds[id] };
  for (const id in tweaks) if (map[id]) { const t = {}; for (const k of TWEAK_KEYS) if (tweaks[id][k] !== undefined) t[k] = tweaks[id][k]; map[id] = { ...map[id], ...t, tweaked: true, orig: Object.fromEntries(TWEAK_KEYS.map(k => [k, map[id][k]])) }; }
  return map;
}
let DEFS = loadDefs();
const def = id => DEFS[id] || { id, name: 'Unknown card', type: 'Hero', cost: 0 };

// ---------- helpers ----------
let uidCounter = Date.now() % 100000;
const inst = id => ({ uid: 'u' + (uidCounter++), id });
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const STARTER_POWER = 'jab', STARTER_BLANK = 'slip-up', KICK = 'haymaker', WOUND = 'wound';
const SPECIAL = new Set([STARTER_POWER, STARTER_BLANK, KICK, WOUND]);
const NOT_MAIN = new Set(['Boss', 'Character']);

// ---------- game state ----------
function freshGame(players = []) {
  return {
    phase: 'lobby',
    players: players.map(p => ({ name: p.name, token: p.token, character: p.character || null, account: p.account || null, bot: !!p.bot })),
    usePlaceholders: true,
    bossCount: 8,
    log: [],
  };
}
let game = readJson(SAVE_PATH, null) || freshGame();
// Player accounts (picked on the Play screen; each can be renamed).
const ACCOUNTS_PATH = path.join(path.dirname(SAVE_PATH), 'accounts.json');
let accounts = readJson(ACCOUNTS_PATH, null) || [{ id: 'lochlan', name: 'Lochlan' }, { id: 'neesh', name: 'Neyshan' }, { id: 'dan', name: 'Daniel' }];
// One-time update of the old default names (Neesh -> Neyshan, Dan -> Daniel).
for (const [id, was, now] of [['neesh', 'Neesh', 'Neyshan'], ['dan', 'Dan', 'Daniel']]) { const x = accounts.find(a => a.id === id); if (x && !x.v2) { if (x.name === was) x.name = now; x.v2 = true; } }
const DEV_PATH = path.join(path.dirname(SAVE_PATH), 'dev-requests.json');
// Agent mode: what the computer has learned from your games (saved in learned.json).
const LEARN_PATH = path.join(path.dirname(SAVE_PATH), 'learned.json');
let learned = readJson(LEARN_PATH, null) || { cards: {}, games: 0, buys: 0 };
function saveLearned() { try { fs.writeFileSync(LEARN_PATH, JSON.stringify(learned)); } catch (e) { console.error('Could not save learning:', e.message); } }
function lc(id) { return learned.cards[id] || (learned.cards[id] = { seen: 0, bought: 0, won: 0, lost: 0 }); }
// Wifi invite QR codes: only the owner's phone can make one; each code works once, for 10 minutes.
const OWNER_ID = 'neesh';
const invites = new Map();
let INVITE_BASE = null;
function isOwnerDevice(device) { const o = accounts.find(x => x.id === OWNER_ID); return !!(o && o.device && o.device === String(device || '')); }
function saveAccounts() { try { fs.writeFileSync(ACCOUNTS_PATH, JSON.stringify(accounts, null, 1)); } catch (e) { console.error('Could not save accounts:', e.message); } }
function save() {
  try { fs.writeFileSync(SAVE_PATH + '.tmp', JSON.stringify(game)); fs.renameSync(SAVE_PATH + '.tmp', SAVE_PATH); } catch (e) { console.error('Could not save game:', e.message); }
}
function log(msg) {
  game.log.push(msg);
  game.logN = (game.logN || 0) + 1; // running count, so phones can tell which lines are new
  if (game.log.length > 80) game.log.splice(0, game.log.length - 80);
}

function draw(p, n) {
  for (let i = 0; i < n; i++) {
    if (p.deck.length === 0) {
      if (p.discard.length === 0) return;
      p.deck = shuffle(p.discard);
      p.discard = [];
      log(`${p.name} shuffles their discard pile into a new deck.`);
    }
    p.hand.push(p.deck.pop());
  }
}

// Pack mode: the counts printed in cards.json (placeholder cards are left out).
// Custom mode: the players' own numbers from the lobby, falling back to the pack count.
function packCount(d) { return d.placeholder ? 0 : (d.count === undefined ? 1 : Number(d.count)); }
function countFor(d) {
  if (game.deckMode === 'collection') return game.collection ? (game.collection[d.id] || 0) : packCount(d);
  if (game.deckMode === 'custom' && game.counts && game.counts[d.id] !== undefined) return Math.max(0, Number(game.counts[d.id]) || 0);
  return packCount(d);
}
function startGame() {
  DEFS = loadDefs();
  const all = Object.values(DEFS).filter(d => !d.deleted);
  game.collection = game.deckMode === 'collection' ? collectionCounts() : null;
  // How many copies of each card: the real pack's numbers, or the players' own numbers in Custom mode.
  const n = d => countFor(d);
  let mainDefs = all.filter(d => !NOT_MAIN.has(d.type) && !SPECIAL.has(d.id));
  let bossDefs = all.filter(d => d.type === 'Boss' && n(d) > 0);

  const mainDeck = [];
  for (const d of mainDefs) for (let i = 0; i < n(d); i++) mainDeck.push(inst(d.id));
  if (game.collection) { // Collection game: a standard-sized deck, picked at random from the cards you own
    const size = all.filter(d => !NOT_MAIN.has(d.type) && !SPECIAL.has(d.id)).reduce((t, d) => t + packCount(d), 0);
    shuffle(mainDeck); mainDeck.splice(Math.max(15, size));
  }
  if (mainDeck.length < 15) {
    // Too few cards for a game: top up with the placeholder cards.
    for (const d of all.filter(d => !NOT_MAIN.has(d.type) && !SPECIAL.has(d.id) && d.placeholder))
      for (let i = 0; i < (Number(d.count) || 1); i++) mainDeck.push(inst(d.id));
    log('The main deck had fewer than 15 cards, so placeholder cards were mixed in.');
  }
  if (bossDefs.length < 2) bossDefs = all.filter(d => d.type === 'Boss');
  shuffle(mainDeck);

  let bosses = shuffle(bossDefs.map(d => inst(d.id))).slice(0, Math.max(2, game.bossCount));
  // Cheapest boss goes on top so the first fight is the easiest.
  // A Super-Villain marked "first" always starts on top; otherwise the cheapest one does.
  const firstDef = bossDefs.find(d => d.first);
  bosses = bosses.filter(b => !firstDef || b.id !== firstDef.id);
  if (firstDef) bosses = bosses.slice(0, Math.max(1, game.bossCount - 1));
  bosses.sort((a, b) => (def(a.id).cost || 0) - (def(b.id).cost || 0));
  const first = firstDef ? inst(firstDef.id) : bosses.shift();
  bosses = [first, ...shuffle(bosses)];

  game.phase = 'playing';
  game.mainDeck = mainDeck;
  game.lineup = mainDeck.splice(0, 5);
  game.bosses = bosses;
  game.kickLeft = n(def(KICK));
  game.woundsLeft = n(def(WOUND));
  game.instantWinner = null;
  game.trashed = [];
  game.endPending = false;
  game.scores = null;
  game.log = [];
  // Characters: keep each player's pick, otherwise deal a random one (never the same as the other player).
  const chars = shuffle(all.filter(d => d.type === 'Character').map(d => d.id));
  for (const p of game.players) if (p.character && !DEFS[p.character]) p.character = null;
  for (const p of game.players) if (!p.character) p.character = chars.find(id => !game.players.some(q => q.character === id)) || null;
  game.players = game.players.map(p => {
    const deck = [];
    for (let i = 0; i < n(def(STARTER_POWER)); i++) deck.push(inst(STARTER_POWER));
    for (let i = 0; i < n(def(STARTER_BLANK)); i++) deck.push(inst(STARTER_BLANK));
    const np = { name: p.name, token: p.token, character: p.character, account: p.account || null, bot: !!p.bot, deck: shuffle(deck), hand: [], discard: [], played: [], power: 0, removals: 0, fx: newFx() };
    draw(np, 5);
    return np;
  });
  // Who goes first is random; every phone plays the same reveal (gameId) before turn 1.
  game.turn = crypto.randomInt(0, 2);
  game.turnNumber = 1;
  game.gameId = crypto.randomBytes(4).toString('hex');
  game.startedAt = Date.now();
  log(`New game! ${game.players[game.turn].name} goes first.`);
  log(`First Super-Villain: ${def(game.bosses[0].id).name}.`);
}

function newFx() { return { villains: [], gear: 0, abilityUsed: false, galeUsed: false, drawOnRemove: 0, offers: [] }; }
const charOf = p => p.character;

// Gale Engine: once per turn, +2 power as soon as 4+ different card types are in your discard pile.
function checkGale(p) {
  if (charOf(p) !== 'gale-engine' || p.fx.galeUsed) return;
  const types = new Set(p.discard.map(c => def(c.id).type));
  if (types.size >= 4) {
    p.fx.galeUsed = true; p.power += 2;
    log(`${p.name}'s Gale Engine: 4 card types in the discard pile, +2 power.`);
  }
}

function useAbility(p, choice) {
  const ch = charOf(p);
  if (p.fx.abilityUsed) throw new Error('You already used your character ability this turn.');
  if (ch === 'bolt-herald') {
    if (p.power < 4) throw new Error('You need 4 power.');
    if (!game.mainDeck.length) throw new Error('The main deck is empty.');
    p.power -= 4; p.fx.abilityUsed = true;
    const c = game.mainDeck.pop();
    if (choice === 'top') p.deck.push(c); else p.discard.push(c);
    log(`${p.name}'s Bolt Herald pays 4 power and calls down ${def(c.id).name} (${choice === 'top' ? 'on top of their deck' : 'into their discard pile'}).`);
  } else if (ch === 'duskglider') {
    const i = p.hand.findIndex(c => c.id === STARTER_POWER);
    if (i < 0) throw new Error('You need a Punch in your hand.');
    p.fx.abilityUsed = true;
    p.discard.push(p.hand.splice(i, 1)[0]);
    draw(p, 1);
    log(`${p.name}'s Duskglider discards a Punch and draws a card.`);
  } else throw new Error('Your character has no ability to use. It works by itself.');
}

// Defense: a Defense card in hand is discarded to avoid the attack (automatic).
function tryBlock(target, source) {
  const k = target.hand.findIndex(c => def(c.id).defense);
  if (k < 0) return false;
  const blocker = target.hand.splice(k, 1)[0];
  target.discard.push(blocker);
  const bd = def(blocker.id);
  log(`${target.name} discards ${bd.name} to avoid ${source}'s attack.`);
  if (bd.defenseBonus === 'heroOrDraw') {
    const h = target.discard.findIndex(c => def(c.id).type === 'Hero');
    if (h >= 0) { const c = target.discard.splice(h, 1)[0]; target.hand.push(c); log(`${target.name} puts ${def(c.id).name} from their discard pile into their hand.`); }
    else { draw(target, 1); log(`${target.name} draws a card.`); }
  }
  if (bd.defenseBonus === 'draw2') { draw(target, 2); log(`${target.name} draws two cards.`); }
  if (bd.defenseBonus === 'villainOrDraw') {
    const h = target.discard.findIndex(c => def(c.id).type === 'Villain' && cost(c) <= 7);
    if (h >= 0) { const c = target.discard.splice(h, 1)[0]; target.hand.push(c); log(`${target.name} puts ${def(c.id).name} from their discard pile into their hand.`); }
    else { draw(target, 1); log(`${target.name} draws a card.`); }
  }
  if (bd.defenseBonus === 'draw') { draw(target, 1); log(`${target.name} draws a card.`); }
  if (bd.defenseBonus === 'dumpWeak') {
    const weak = target.hand.filter(c => c.id === STARTER_BLANK || c.id === WOUND);
    if (weak.length) { target.hand = target.hand.filter(c => !weak.includes(c)); target.discard.push(...weak); draw(target, weak.length); log(`${target.name} also discards ${weak.length} weak card${weak.length > 1 ? 's' : ''} and draws ${weak.length}.`); }
  }
  if (charOf(target) === 'gilded-ace') { draw(target, 1); log(`${target.name}'s Gilded Ace draws a card for dodging the attack.`); }
  return true;
}
function giveWounds(target, n, source) {
  if (tryBlock(target, source)) return;
  let got = 0;
  for (let i = 0; i < n && game.woundsLeft > 0; i++) {
    game.woundsLeft--;
    target.discard.push(inst(WOUND));
    got++;
  }
  if (got) log(`${target.name} gains ${got} Weakness${got > 1 ? 'es' : ''} from ${source}.`);
}

// ---------- choices a card asks the player to make ----------
// Each pending choice sits in p.fx.offers until answered (or auto-answered at end of turn).
const cost = c => Number(def(c.id).cost) || 0;
const cheapestIdx = (list, min = 0) => {
  let best = -1;
  list.forEach((c, i) => { if (cost(c) >= min && (best < 0 || cost(c) < cost(list[best]))) best = i; });
  return best;
};
// Index of a cost-0 card in a pile, taking the ids in `order` first (or -1).
const zeroPick = (list, order) => { for (const id of order) { const j = list.findIndex(c => c.id === id && cost(c) === 0); if (j >= 0) return j; } return list.findIndex(c => cost(c) === 0); };
const uniqueById = list => list.filter((c, i) => list.findIndex(x => x.id === c.id) === i);
const toHandOk = (c, o) => (!o.cardId || c.id === o.cardId) && (!o.cardType || def(c.id).type === o.cardType);
function offer(p, o) { p.fx.offers.push({ id: 'o' + (uidCounter++), ...o }); }
function answerOffer(p, offerId, choice) {
  const i = p.fx.offers.findIndex(o => o.id === offerId);
  if (i < 0) throw new Error('That choice is no longer open.');
  const o = p.fx.offers[i];
  if (o.kind === 'whirlwind') {
    if (choice === 'yes') {
      const n = p.hand.length;
      p.discard.push(...p.hand); p.hand = [];
      draw(p, 4);
      log(`${p.name} discards their hand (${n} card${n === 1 ? '' : 's'}) and draws 4.`);
    }
  } else if (o.kind === 'heroToTop') {
    if (choice && choice !== 'skip') {
      const j = p.discard.findIndex(c => c.uid === choice && def(c.id).type === 'Hero');
      if (j < 0) throw new Error('Pick a Hero from your discard pile.');
      const c = p.discard.splice(j, 1)[0]; p.deck.push(c);
      log(`${p.name} puts ${def(c.id).name} on top of their deck.`);
    }
  } else if (o.kind === 'pickOne') {
    const k = o.cards.findIndex(c => c.uid === choice);
    if (k < 0) throw new Error('Pick one of the two cards.');
    const keep = o.cards[k], other = o.cards[1 - k];
    p.hand.push(keep);
    if (other) game.mainDeck.unshift(other);
    log(`${p.name} gains ${def(keep.id).name} into their hand${other ? ' and puts the other card on the bottom of the main deck' : ''}.`);
  } else if (o.kind === 'fromDiscard') {
    const picks = String(choice || '').split(',').filter(Boolean).slice(0, o.max);
    const got = [];
    for (const id of picks) { const j = p.discard.findIndex(c => c.uid === id); if (j >= 0) got.push(p.discard.splice(j, 1)[0]); }
    if (got.length) { p.hand.push(...got); log(`${p.name} puts ${got.map(c => def(c.id).name).join(' and ')} from their discard pile into their hand.`); }
    else { p.power += o.fallback; log(`${p.name} takes +${o.fallback} power instead.`); }
  } else if (o.kind === 'typeSweep') {
    const got = choice && choice !== 'none' ? p.discard.filter(c => def(c.id).type === choice && cost(c) <= 3) : [];
    if (got.length) { p.discard = p.discard.filter(c => !got.includes(c)); p.hand.push(...got); log(`${p.name} puts ${got.length} ${choice} card${got.length === 1 ? '' : 's'} from their discard pile into their hand.`); }
    else { p.power += o.fallback; log(`${p.name} takes +${o.fallback} power instead.`); }
  } else if (o.kind === 'replay') {
    const c = choice && choice !== 'none' ? p.played.find(x => x.uid === choice && x.uid !== o.self && ['Hero', 'Villain'].includes(def(x.id).type)) : null;
    if (c) { baseEffects(p, def(c.id)); log(`${p.name} plays ${def(c.id).name} again.`); }
    else { p.power += o.fallback; log(`${p.name} takes +${o.fallback} power instead.`); }
  } else if (o.kind === 'lineupGear') {
    const g = game.lineup.filter(c => def(c.id).type === 'Gear');
    if (choice === 'yes' && g.length) { game.lineup = game.lineup.filter(c => !g.includes(c)); p.hand.push(...g); log(`${p.name} takes ${g.map(c => def(c.id).name).join(', ')} from the line-up into their hand.`); }
    else { p.power += o.fallback; log(`${p.name} takes +${o.fallback} power instead.`); }
  } else if (o.kind === 'discardToTop') {
    if (choice && choice !== 'skip') {
      const j = p.discard.findIndex(c => c.uid === choice);
      if (j < 0) throw new Error('Pick a card from your discard pile.');
      if (o.filter && def(p.discard[j].id).type !== o.filter) throw new Error('That card is the wrong type.');
      const c = p.discard.splice(j, 1)[0]; p.deck.push(c); log(`${p.name} puts ${def(c.id).name} on top of their deck.`);
    }
  } else if (o.kind === 'destroyForPower') {
    const j = choice && choice !== 'none' ? p.hand.findIndex(c => c.uid === choice) : -1;
    if (j >= 0) { const c = p.hand.splice(j, 1)[0]; game.trashed.push(c); p.power += o.yes; log(`${p.name} destroys ${def(c.id).name} for +${o.yes} power.`); }
    else { p.power += o.no; log(`${p.name} takes +${o.no} power.`); }
  } else if (o.kind === 'peekOwnTop') {
    const j = p.deck.findIndex(c => c.uid === o.card.uid);
    if (j >= 0) {
      const c = p.deck.splice(j, 1)[0];
      if (choice === 'destroy') { game.trashed.push(c); log(`${p.name} destroys ${def(c.id).name} from the top of their deck.`); }
      else if (choice === 'discard') { p.discard.push(c); log(`${p.name} discards ${def(c.id).name} from the top of their deck.`); }
      else { p.deck.push(c); log(`${p.name} leaves the top card of their deck.`); }
    }
  } else if (o.kind === 'borrowLineup') {
    const c = choice && choice !== 'none' ? game.lineup.find(x => x.uid === choice && ['Hero', 'Villain'].includes(def(x.id).type)) : null;
    if (c) { c.borrowedBy = p.name; baseEffects(p, def(c.id)); log(`${p.name} borrows ${def(c.id).name} from the line-up and plays it.`); }
  } else if (o.kind === 'mainPeek2') {
    const picks = String(choice || '').split(',').filter(Boolean);
    const moved = [];
    for (const id of picks) { const j = game.mainDeck.findIndex(c => c.uid === id); if (j >= game.mainDeck.length - 2 && j >= 0) moved.push(game.mainDeck.splice(j, 1)[0]); }
    game.lineup.push(...moved);
    log(moved.length ? `${p.name} puts ${moved.map(c => def(c.id).name).join(' and ')} into the line-up.` : `${p.name} puts both cards back on the main deck.`);
  } else if (o.kind === 'heroTopOrDraw') {
    const j = choice && choice !== 'draw' ? p.discard.findIndex(c => c.uid === choice && def(c.id).type === 'Hero') : -1;
    if (j >= 0) { const c = p.discard.splice(j, 1)[0]; p.deck.push(c); log(`${p.name} puts ${def(c.id).name} on top of their deck.`); }
    else { draw(p, 1); log(`${p.name} draws a card.`); }
  } else if (o.kind === 'discardToHand') {
    const picks = String(choice || '').split(',').filter(x => x && x !== 'skip').slice(0, o.max);
    const got = [];
    for (const id of picks) { const j = p.discard.findIndex(c => c.uid === id && toHandOk(c, o)); if (j >= 0) got.push(p.discard.splice(j, 1)[0]); }
    if (got.length) { p.hand.push(...got); log(`${p.name} puts ${got.map(c => def(c.id).name).join(' and ')} from their discard pile into their hand.`); }
  } else if (o.kind === 'villainTopOrDraw') {
    const j = choice && choice !== 'draw' ? p.discard.findIndex(c => c.uid === choice && def(c.id).type === 'Villain') : -1;
    if (j >= 0) { const c = p.discard.splice(j, 1)[0]; p.deck.push(c); log(`${p.name} puts ${def(c.id).name} on top of their deck.`); }
    else { draw(p, 1); log(`${p.name} draws a card.`); }
  } else if (o.kind === 'locDiscard') {
    if (choice === 'discard' && p.deck.length && p.deck[p.deck.length - 1].uid === o.card.uid) { p.discard.push(p.deck.pop()); log(`${p.name} discards ${def(o.card.id).name} from the top of their deck.`); }
  } else if (o.kind === 'gainGear') {
    const j = game.lineup.findIndex(c => c.uid === choice && def(c.id).type === 'Gear' && cost(c) <= o.max);
    if (j >= 0) { const c = game.lineup.splice(j, 1)[0]; p.hand.push(c); log(`${p.name} takes ${def(c.id).name} from the line-up into their hand.`); }
    else { p.power += 2; log(`${p.name} takes +2 power instead.`); }
  } else if (o.kind === 'keepOne') {
    const keep = o.cards.find(c => c.uid === choice) || o.cards[0];
    const gone = o.cards.filter(c => c !== keep);
    for (const c of o.cards) { const j = p.deck.findIndex(x => x.uid === c.uid); if (j >= 0) p.deck.splice(j, 1); }
    p.deck.push(keep);
    for (const c of gone) { game.trashed.push(c); p.power += cost(c); log(`${p.name} destroys ${def(c.id).name} and gets +${cost(c)} power.`); }
  } else if (o.kind === 'peekKeep') {
    if (choice === 'discard' && p.deck.length && p.deck[p.deck.length - 1].uid === o.card.uid) { p.discard.push(p.deck.pop()); log(`${p.name} discards ${def(o.card.id).name} from the top of their deck.`); }
  } else if (o.kind === 'lineupToTop') {
    const j = game.lineup.findIndex(c => c.uid === choice);
    if (j >= 0) { const c = game.lineup.splice(j, 1)[0]; p.deck.push(c); log(`${p.name} puts ${def(c.id).name} from the line-up on top of their deck.`); }
  } else if (o.kind === 'budgetGain') {
    const picks = String(choice || '').split(',').filter(Boolean);
    const got = game.lineup.filter(c => picks.includes(c.uid) && !c.borrowedBy);
    if (got.length && got.reduce((t, c) => t + cost(c), 0) <= o.max) {
      game.lineup = game.lineup.filter(c => !got.includes(c)); p.hand.push(...got);
      log(`${p.name} takes ${got.map(c => def(c.id).name).join(' and ')} from the line-up into their hand.`);
    } else if (got.length) throw new Error(`Pick cards worth ${o.max} cost or less in total.`);
    else { p.power += 3; log(`${p.name} takes +3 power instead.`); }
  } else if (o.kind === 'destroyLineup') {
    if (choice && choice !== 'skip') {
      const j = game.lineup.findIndex(c => c.uid === choice);
      if (j < 0) throw new Error('Pick a card in the line-up.');
      const c = game.lineup.splice(j, 1)[0]; game.trashed.push(c);
      log(`${p.name} destroys ${def(c.id).name} from the line-up.`);
      if (game.mainDeck.length) game.lineup.splice(j, 0, game.mainDeck.pop());
    }
  } else if (o.kind === 'deckToDiscard') {
    if (choice === 'yes') { p.discard.push(...p.deck); p.deck = []; log(`${p.name} puts their deck into their discard pile.`); }
  } else if (o.kind === 'copyGear') {
    const src = [...p.discard, ...p.played].find(c => c.uid === choice && def(c.id).type === 'Gear');
    if (choice && choice !== 'skip') {
      if (!src) throw new Error('Pick an Equipment card.');
      p.fx.offers.splice(i, 1);
      const copy = { uid: 'u' + (uidCounter++), id: src.id };
      log(`${o.source} copies ${def(src.id).name}.`);
      p.hand.push(copy); p.fx.copying = true;
      try { playCard(p, copy.uid); } finally { p.fx.copying = false; }
      const k = p.played.findIndex(c => c.uid === copy.uid); if (k >= 0) p.played.splice(k, 1);
      return;
    }
  } else if (o.kind === 'purgeOwnZero') {
    if (choice && choice !== 'skip') {
      const j = p.discard.findIndex(c => c.uid === choice && cost(c) === 0);
      if (j < 0) throw new Error('Pick a card costing 0 from your discard pile.');
      const c = p.discard.splice(j, 1)[0]; game.trashed.push(c); log(`${p.name} destroys ${def(c.id).name} from their discard pile (${o.source}).`);
    }
  } else if (o.kind === 'purgeFoeZero') {
    const f = game.players[1 - game.players.indexOf(p)];
    if (choice === 'yes') {
      const j = zeroPick(f.discard, [WOUND, STARTER_BLANK, STARTER_POWER]);
      if (j >= 0) { const c = f.discard.splice(j, 1)[0]; game.trashed.push(c); log(`${f.name} destroys ${def(c.id).name} from their discard pile, so ${p.name} draws a card (${o.source}).`); draw(p, 1); }
      else log(`${f.name} has no card costing 0 in their discard pile (${o.source}).`);
    }
  } else if (o.kind === 'shrinkSwap') {
    if (choice && choice !== 'skip') {
      const j = p.hand.findIndex(c => c.uid === choice);
      if (j < 0) throw new Error('Pick a card in your hand.');
      const c = p.hand.splice(j, 1)[0]; game.trashed.push(c);
      const k = cost(c), same = game.trashed.filter(x => x !== c && cost(x) === k);
      log(`${p.name} destroys ${def(c.id).name} (${o.source}).`);
      if (same.length === 1) { game.trashed.splice(game.trashed.indexOf(same[0]), 1); p.hand.push(same[0]); log(`${p.name} takes ${def(same[0].id).name} from the destroyed pile into their hand.`); }
      else if (same.length) offer(p, { kind: 'trashPick', source: o.source, cards: uniqueById(same) });
      else log(`No other card costing ${k} is in the destroyed pile.`);
    }
  } else if (o.kind === 'trashPick') {
    const j = game.trashed.findIndex(c => c.uid === choice && o.cards.some(x => x.uid === choice));
    if (j < 0) throw new Error('Pick one of the destroyed cards.');
    const c = game.trashed.splice(j, 1)[0]; p.hand.push(c); log(`${p.name} takes ${def(c.id).name} from the destroyed pile into their hand.`);
  } else if (o.kind === 'maceWho') {
    const who = choice === 'foe' ? game.players[1 - game.players.indexOf(p)] : p;
    const t = revealTop(who);
    if (!t) log(`${who.name} has no cards to reveal (${o.source}).`);
    else if (def(t.id).type === 'Hero') { who.hand.push(who.deck.pop()); log(`${who.name} reveals ${def(t.id).name}, a Hero, and draws it (${o.source}).`); }
    else if (who === p) { log(`${p.name} reveals ${def(t.id).name} on top of their deck.`); offer(p, { kind: 'peekKeep', source: o.source, card: t }); }
    else if (cost(t) === 0) { who.discard.push(who.deck.pop()); log(`${who.name} reveals ${def(t.id).name} and discards it (${o.source}).`); }
    else log(`${who.name} reveals ${def(t.id).name} and keeps it on top of their deck (${o.source}).`);
  } else if (o.kind === 'borrowFoe') {
    if (choice === 'yes') {
      p.fx.offers.splice(i, 1);
      const copy = { uid: 'u' + (uidCounter++), id: o.card.id };
      log(`${p.name} plays their opponent's ${def(o.card.id).name}, which stays in its owner's discard pile (${o.source}).`);
      p.hand.push(copy); p.fx.copying = true;
      try { playCard(p, copy.uid); } finally { p.fx.copying = false; }
      const k = p.played.findIndex(c => c.uid === copy.uid); if (k >= 0) p.played.splice(k, 1);
      return;
    }
  } else if (o.kind === 'trashHero') {
    const c = choice && choice !== 'none' ? game.trashed.find(x => x.uid === choice && def(x.id).type === 'Hero') : null;
    if (c) offer(p, { kind: 'heroWhere', source: o.source, card: c });
    else { p.power += 2; log(`${o.source}: +2 power.`); }
  } else if (o.kind === 'heroWhere') {
    const j = game.trashed.findIndex(x => x.uid === o.card.uid);
    if (j >= 0) {
      const who = choice === 'foe' ? game.players[1 - game.players.indexOf(p)] : p;
      const c = game.trashed.splice(j, 1)[0]; who.discard.push(c);
      log(`${p.name} takes ${def(c.id).name} from the destroyed pile and puts it in ${who === p ? 'their own' : who.name + "'s"} discard pile (${o.source}).`);
    }
  } else if (o.kind === 'destroyHand' && o.optional && (!choice || choice === 'skip')) {
    // chose not to destroy
  } else if (o.kind === 'destroyHand') {
    const j = p.hand.findIndex(c => c.uid === choice);
    if (j < 0) throw new Error('Pick a card in your hand to destroy.');
    const c = p.hand.splice(j, 1)[0]; game.trashed.push(c);
    log(`${p.name} destroys ${def(c.id).name} from their hand.`);
  }
  p.fx.offers.splice(i, 1);
}
// Defaults used if a player ends their turn without answering.
function autoAnswer(p) {
  while (p.fx.offers.length) {
    const o = p.fx.offers[0];
    if (o.kind === 'pickOne') answerOffer(p, o.id, o.cards[0].uid);
    else if (o.kind === 'destroyHand' && o.optional) { const w = p.hand.find(c => c.id === STARTER_BLANK || c.id === WOUND); answerOffer(p, o.id, w ? w.uid : 'skip'); }
    else if (o.kind === 'destroyHand' && p.hand.length) answerOffer(p, o.id, p.hand[cheapestIdx(p.hand)].uid);
    else if (o.fallback || ['destroyForPower', 'borrowLineup', 'mainPeek2'].includes(o.kind)) answerOffer(p, o.id, 'none');
    else if (o.kind === 'heroTopOrDraw' || o.kind === 'villainTopOrDraw') answerOffer(p, o.id, 'draw');
    else if (o.kind === 'purgeOwnZero') { const j = zeroPick(p.discard, [WOUND, STARTER_BLANK]); answerOffer(p, o.id, j >= 0 ? p.discard[j].uid : 'skip'); }
    else if (o.kind === 'purgeFoeZero') answerOffer(p, o.id, 'yes');
    else if (o.kind === 'trashPick') answerOffer(p, o.id, o.cards.slice().sort((x, y) => (Number(def(y.id).vp) || 0) - (Number(def(x.id).vp) || 0))[0].uid);
    else if (o.kind === 'maceWho') answerOffer(p, o.id, 'me');
    else if (o.kind === 'trashHero') { const h = o.cards.slice().sort((x, y) => cost(y) - cost(x))[0]; answerOffer(p, o.id, h && cost(h) >= 3 ? h.uid : 'none'); }
    else if (o.kind === 'heroWhere') answerOffer(p, o.id, 'me');
    else if (o.kind === 'borrowFoe') answerOffer(p, o.id, cost(o.card) > 0 ? 'yes' : 'no');
    else if (o.kind === 'gainGear' || o.kind === 'budgetGain') answerOffer(p, o.id, 'none');
    else if (o.kind === 'keepOne') { const best = o.cards.slice().sort((a, b) => cost(b) - cost(a))[0]; answerOffer(p, o.id, best.uid); }
    else if (o.kind === 'discardToHand') answerOffer(p, o.id, p.discard.filter(c => toHandOk(c, o)).slice(0, o.max).map(c => c.uid).join(','));
    else p.fx.offers.shift();
  }
}

// ---------- Super-Villain first appearance attacks ----------
function appearAttack(b) {
  const kind = b.appear || (b.attack ? 'weakness' : null);
  if (!kind) return;
  const victims = game.players.filter(pl => !tryBlock(pl, b.name));
  const destroy = (pl, idx, how) => {
    if (idx < 0) { log(`${pl.name} has nothing to lose to ${b.name}.`); return; }
    const c = pl.hand.splice(idx, 1)[0]; game.trashed.push(c);
    log(`${pl.name} ${how} ${def(c.id).name} (${b.name}).`);
  };
  if (kind === 'weakness') for (const pl of victims) giveWounds(pl, Number(b.attack) || 1, b.name);
  if (kind === 'destroyCostly') for (const pl of victims) destroy(pl, cheapestIdx(pl.hand, 1), 'destroys');
  if (kind === 'costliest') {
    const totals = victims.map(pl => pl.hand.reduce((s, c) => s + cost(c), 0));
    const top = Math.max(-1, ...totals);
    victims.forEach((pl, i) => {
      if (!pl.hand.length) return;
      if (totals[i] === top) destroy(pl, crypto.randomInt(0, pl.hand.length), 'has the costliest hand and loses');
      else destroy(pl, cheapestIdx(pl.hand), 'destroys');
    });
  }
  if (kind === 'gainTopWeak') for (const pl of victims) {
    if (!game.mainDeck.length) break;
    const c = game.mainDeck.pop(); pl.discard.push(c); log(`${pl.name} gains ${def(c.id).name} (${b.name}).`);
    if (cost(c) >= 4) gainWeakness(pl, 2, b.name);
  }
  if (kind === 'destroyHero') for (const pl of victims) {
    for (const pile of ['hand', 'discard']) {
      const heroes = pl[pile].map((c, k) => [c, k]).filter(([c]) => def(c.id).type === 'Hero').sort((x, y) => cost(x[0]) - cost(y[0]));
      if (heroes.length) { const c = pl[pile].splice(heroes[0][1], 1)[0]; game.trashed.push(c); log(`${pl.name} destroys ${def(c.id).name} (${b.name}).`); break; }
      if (pile === 'discard') log(`${pl.name} has no Hero to lose (${b.name}).`);
    }
  }
  if (kind === 'discardTwo') for (const pl of victims) {
    const sorted = pl.hand.slice().sort((x, y) => cost(x) - cost(y)).slice(0, 2);
    pl.hand = pl.hand.filter(c => !sorted.includes(c)); pl.discard.push(...sorted);
    if (sorted.length) log(`${pl.name} discards ${sorted.map(c => def(c.id).name).join(' and ')} (${b.name}).`);
  }
  if (kind === 'costliest3Weak') {
    const totals = victims.map(pl => pl.hand.reduce((s, c) => s + cost(c), 0));
    const top = Math.max(-1, ...totals);
    victims.forEach((pl, i) => { if (totals[i] === top) gainWeakness(pl, 3, b.name); });
  }
  if (kind === 'swapOne' && victims.length === 2) {
    const [x, y] = victims;
    const cx = x.hand.length ? x.hand.splice(cheapestIdx(x.hand), 1)[0] : null;
    const cy = y.hand.length ? y.hand.splice(cheapestIdx(y.hand), 1)[0] : null;
    if (cx) y.hand.push(cx); if (cy) x.hand.push(cy);
    log(`${x.name} and ${y.name} swap a card from their hands (${b.name}).`);
  }
  if (kind === 'gearToLineup') {
    const g = game.lineup.filter(c => def(c.id).type === 'Gear');
    game.lineup = game.lineup.filter(c => def(c.id).type !== 'Gear'); game.trashed.push(...g);
    if (g.length) log(`${b.name} destroys ${g.length} Equipment card${g.length === 1 ? '' : 's'} in the line-up.`);
    for (const pl of victims) {
      for (const pile of ['hand', 'discard']) {
        const k = pl[pile].findIndex(c => def(c.id).type === 'Gear');
        if (k >= 0) { const c = pl[pile].splice(k, 1)[0]; game.lineup.push(c); log(`${pl.name} puts ${def(c.id).name} into the line-up (${b.name}).`); break; }
      }
    }
  }
  if (kind === 'reveal3') for (const pl of victims) {
    const top = [];
    for (let k = 0; k < 3; k++) { if (!pl.deck.length) { if (!pl.discard.length) break; pl.deck = shuffle(pl.discard); pl.discard = []; } top.push(pl.deck.pop()); }
    const i = cheapestIdx(top, 1);
    if (i >= 0) { const c = top.splice(i, 1)[0]; game.trashed.push(c); log(`${pl.name} reveals 3 cards and destroys ${def(c.id).name} (${b.name}).`); }
    pl.discard.push(...top);
  }
  if (kind === 'destroyCompare') {
    const lost = victims.map(pl => { if (!pl.hand.length) return null; const c = pl.hand.splice(cheapestIdx(pl.hand), 1)[0]; game.trashed.push(c); log(`${pl.name} destroys ${def(c.id).name} (${b.name}).`); return c; });
    const costs = lost.map(c => (c ? cost(c) : -1)); const top = Math.max(...costs);
    if (costs.filter(x => x === top).length === 1 && top >= 0) { const w = victims[costs.indexOf(top)]; draw(w, 2); log(`${w.name} destroyed the costliest card and draws two.`); }
  }
  if (kind === 'discardGear') for (const pl of victims) {
    const g = pl.hand.findIndex(c => def(c.id).type === 'Gear');
    if (g >= 0) { pl.discard.push(pl.hand.splice(g, 1)[0]); log(`${pl.name} discards an Equipment card (${b.name}).`); }
    else {
      for (let k = 0; k < 2 && pl.hand.length; k++) pl.discard.push(pl.hand.splice(crypto.randomInt(0, pl.hand.length), 1)[0]);
      log(`${pl.name} has no Equipment, so discards two random cards (${b.name}).`);
    }
  }
}

function baseEffects(p, d) {
  p.power += Number(d.power) || 0;
  if (d.draw) draw(p, Number(d.draw));
  if (d.remove) p.removals += Number(d.remove);
  if (d.attack) giveWounds(game.players[1 - game.players.indexOf(p)], Number(d.attack), d.name);
}
function gainWeakness(pl, n, source) {
  let got = 0;
  for (let i = 0; i < n && game.woundsLeft > 0; i++) { game.woundsLeft--; pl.discard.push(inst(WOUND)); got++; }
  if (got) log(`${pl.name} gains ${got} Weakness${got > 1 ? 'es' : ''} (${source}).`);
}

// "If you play or have played a X this turn" bonuses: checked now and again whenever another card is played.
function condMet(p, cond, selfUid) {
  return p.played.some(x => x.uid !== selfUid && def(x.id).type === cond);
}
function checkConds(p) {
  for (const c of p.fx.conds || []) {
    if (c.done || !condMet(p, c.need, c.uid)) continue;
    c.done = true;
    if (c.power) { p.power += c.power; log(`${c.name}: +${c.power} power (you played a ${c.need === 'Starter' ? 'Starter' : c.need}).`); }
    if (c.remove) { p.removals += c.remove; log(`${c.name}: you may destroy a card in your hand or discard pile.`); }
  }
}
function revealTop(pl) {
  if (!pl.deck.length) { if (!pl.discard.length) return null; pl.deck = shuffle(pl.discard); pl.discard = []; }
  return pl.deck[pl.deck.length - 1];
}
function playCard(p, uid) {
  const i = p.hand.findIndex(c => c.uid === uid);
  if (i < 0) throw new Error('That card is not in your hand.');
  const c = p.hand.splice(i, 1)[0];
  const d = def(c.id);
  p.fx.offers = p.fx.offers.filter(o => o.kind !== 'whirlwind');
  p.played.push(c);
  p.power += Number(d.power) || 0;
  const bits = [];
  if (d.power) bits.push(`+${d.power} power`);
  if (d.draw) { draw(p, Number(d.draw)); bits.push(`draws ${d.draw}`); }
  if (d.remove) { p.removals += Number(d.remove); bits.push(`may remove ${d.remove} card${d.remove > 1 ? 's' : ''}`); }
  if (d.removeDraw) { p.removals += Number(d.removeDraw); p.fx.drawOnRemove += Number(d.removeDraw); bits.push(`may destroy up to ${d.removeDraw} cards, drawing one for each`); }
  log(`${p.name} plays ${d.name}${bits.length ? ' (' + bits.join(', ') + ')' : ''}.`);
  if (d.whirlwind && p.played.length === 1 && p.hand.length + p.deck.length + p.discard.length > 0) offer(p, { kind: 'whirlwind', source: d.name });
  if (d.heroToTop && p.discard.some(x => def(x.id).type === 'Hero')) offer(p, { kind: 'heroToTop', source: d.name });
  if (d.peek2 && game.mainDeck.length) offer(p, { kind: 'pickOne', source: d.name, cards: game.mainDeck.splice(-2).reverse() });
  if (d.destroyHand && p.hand.length) offer(p, { kind: 'destroyHand', source: d.name, optional: d.destroyHand === 'may' });
  if (d.toHand) { const o = { kind: 'discardToHand', source: d.name, max: d.toHand.max || 1, cardId: d.toHand.id, cardType: d.toHand.type }; if (p.discard.some(x => toHandOk(x, o))) offer(p, o); }
  if (d.destroyLineup && game.lineup.length) offer(p, { kind: 'destroyLineup', source: d.name });
  if (d.deckToDiscard && p.deck.length) offer(p, { kind: 'deckToDiscard', source: d.name });
  if (d.copyGear && [...p.discard, ...p.played].some(x => def(x.id).type === 'Gear')) offer(p, { kind: 'copyGear', source: d.name });
  if (d.heroDiscardPower) { const n = p.discard.filter(x => def(x.id).type === 'Hero').length; if (n) { p.power += n * d.heroDiscardPower; log(`${d.name}: +${n * d.heroDiscardPower} power for ${n} Hero${n > 1 ? 'es' : ''} in the discard pile.`); } }
  if (d.perDefense) { const n = p.played.filter(x => x.uid !== c.uid && def(x.id).defense).length; if (n) { p.power += n * d.perDefense; log(`${d.name}: +${n * d.perDefense} power for Defense cards played.`); } }
  if (d.defense) for (const x of p.played) { const xd = def(x.id); if (x.uid !== c.uid && xd.perDefense) { p.power += xd.perDefense; log(`${xd.name}: +${xd.perDefense} power for a Defense card.`); } }
  if (d.crown || c.id === 'mister-whimsy') crownCheck(p);
  if (d.villainTopOrDraw) { if (p.discard.some(x => def(x.id).type === 'Villain')) offer(p, { kind: 'villainTopOrDraw', source: d.name }); else { draw(p, 1); log(`${p.name} draws a card.`); } }
  if (d.gainGear) { if (game.lineup.some(x => def(x.id).type === 'Gear' && cost(x) <= d.gainGear)) offer(p, { kind: 'gainGear', source: d.name, max: d.gainGear }); else { p.power += 2; log(`${d.name}: +2 power.`); } }
  if (d.keepOne) {
    const top = []; for (let k = 0; k < 2; k++) { const t = revealTop(p); if (!t) break; top.push(p.deck.pop()); }
    p.deck.push(...top.slice().reverse());
    if (top.length === 1) { p.deck.pop(); game.trashed.push(top[0]); p.power += cost(top[0]); log(`${p.name} destroys ${def(top[0].id).name} and gets +${cost(top[0])} power.`); }
    else if (top.length) offer(p, { kind: 'keepOne', source: d.name, cards: top });
  }
  if (d.echoPower) { const best = Math.max(0, ...p.played.filter(x => x.uid !== c.uid).map(x => Number(def(x.id).power) || 0)); if (best) { p.power += best; log(`${d.name}: +${best} power.`); } }
  if (d.heroAllPower) { const n = [...p.discard, ...p.played].filter(x => def(x.id).type === 'Hero').length; if (n) { p.power += n * d.heroAllPower; log(`${d.name}: +${n * d.heroAllPower} power for ${n} Hero${n > 1 ? 'es' : ''}.`); } }
  if (d.powerDiscardPower) { const n = p.discard.filter(x => def(x.id).type === 'Power').length; if (n) { p.power += n * d.powerDiscardPower; log(`${d.name}: +${n * d.powerDiscardPower} power for Super Powers in the discard pile.`); } }
  if (d.peekKeep) { const t = revealTop(p); if (t) { log(`${p.name} reveals ${def(t.id).name} on top of their deck.`); offer(p, { kind: 'peekKeep', source: d.name, card: t }); } }
  if (d.ringForge) {
    const rs = game.lineup.filter(x => def(x.id).ring);
    if (rs.length) { game.lineup = game.lineup.filter(x => !rs.includes(x)); p.hand.push(...rs); log(`${p.name} takes ${rs.map(x => def(x.id).name).join(', ')} into their hand.`); }
    if (game.lineup.length) offer(p, { kind: 'lineupToTop', source: d.name });
  }
  if (d.locationFetch) {
    const j = p.discard.findIndex(x => def(x.id).type === 'Place');
    if (j >= 0) { const l = p.discard.splice(j, 1)[0]; (p.ongoing = p.ongoing || []).push(l); log(`${p.name} puts ${def(l.id).name} into play from their discard pile.`); locationTick(p, l); }
    const n = (p.ongoing || []).some(x => def(x.id).type === 'Place') ? 3 : 2; p.power += n; log(`${d.name}: +${n} power.`);
  }
  if (d.takeMainTop && game.mainDeck.length) { const t = game.mainDeck.pop(); p.hand.push(t); log(`${p.name} takes ${def(t.id).name} from the main deck into their hand.`); }
  if (d.playMainTop && game.mainDeck.length) {
    const t = game.mainDeck[game.mainDeck.length - 1];
    log(`${d.name} reveals ${def(t.id).name} from the main deck.`);
    if (!['Boss', 'Place'].includes(def(t.id).type)) { const copy = { uid: 'u' + (uidCounter++), id: t.id }; p.hand.push(copy); playCard(p, copy.uid); const k = p.played.findIndex(x => x.uid === copy.uid); if (k >= 0) p.played.splice(k, 1); }
  }
  if (d.budgetGain) { if (game.lineup.some(x => cost(x) <= d.budgetGain)) offer(p, { kind: 'budgetGain', source: d.name, max: d.budgetGain }); else { p.power += 3; log(`${d.name}: +3 power.`); } }
  if (d.cond) { (p.fx.conds = p.fx.conds || []).push({ uid: c.uid, name: d.name, ...d.cond }); }
  if (d.selfStack) { const n = p.discard.filter(x => x.id === c.id).length; if (n) { p.power += n * d.selfStack; log(`${d.name}: +${n * d.selfStack} power for ${n} more in the discard pile.`); } }
  if (d.destroyForPower && p.hand.length) offer(p, { kind: 'destroyForPower', source: d.name, yes: d.destroyForPower[0], no: d.destroyForPower[1] });
  else if (d.destroyForPower) { p.power += d.destroyForPower[1]; }
  if (d.peekOwnTop) { const t = revealTop(p); if (t) offer(p, { kind: 'peekOwnTop', source: d.name, card: t }); }
  if (d.borrowLineup && game.lineup.some(x => ['Hero', 'Villain'].includes(def(x.id).type))) offer(p, { kind: 'borrowLineup', source: d.name });
  if (d.mainPeek2 && game.mainDeck.length) offer(p, { kind: 'mainPeek2', source: d.name, cards: game.mainDeck.slice(-2).reverse() });
  if (d.heroTopOrDraw) { if (p.discard.some(x => def(x.id).type === 'Hero')) offer(p, { kind: 'heroTopOrDraw', source: d.name }); else { draw(p, 1); log(`${p.name} draws a card.`); } }
  if (d.ringPower) {
    const rings = new Set([...p.discard, ...p.played].filter(x => def(x.id).ring).map(x => x.id));
    if (rings.size) { p.power += rings.size * d.ringPower; log(`${d.name}: +${rings.size * d.ringPower} power for ${rings.size} different Power Ring${rings.size > 1 ? 's' : ''}.`); }
    const playedRings = new Set(p.played.filter(x => def(x.id).ring).map(x => x.id));
    if (playedRings.size >= 3) { log(`${p.name} has played three different Power Rings with ${d.name}!`); game.instantWinner = p.name; }
  }
  if (d.purgeZero) { // You, your opponent, both or neither destroy a cost-0 card from the discard pile. If your opponent does, you draw.
    if (p.discard.some(x => cost(x) === 0)) offer(p, { kind: 'purgeOwnZero', source: d.name });
    offer(p, { kind: 'purgeFoeZero', source: d.name });
  }
  if (d.shrinkSwap && p.hand.length) offer(p, { kind: 'shrinkSwap', source: d.name });
  if (d.trashNameGain) {
    const names = new Set(game.trashed.map(x => def(x.id).name));
    const got = game.lineup.filter(x => !x.borrowedBy && names.has(def(x.id).name));
    if (got.length) { game.lineup = game.lineup.filter(x => !got.includes(x)); p.discard.push(...got); log(`${p.name} gains ${got.map(x => def(x.id).name).join(', ')} from the line-up (${d.name}).`); }
    else log(`${d.name}: no line-up card shares a name with a destroyed card.`);
  }
  if (d.maceReveal) offer(p, { kind: 'maceWho', source: d.name });
  if (d.trashHero) { const hs = uniqueById(game.trashed.filter(x => def(x.id).type === 'Hero')); if (hs.length) offer(p, { kind: 'trashHero', source: d.name, cards: hs }); else { p.power += 2; log(`${d.name}: +2 power.`); } }
  if (d.attackKind) {
    const o = game.players[1 - game.players.indexOf(p)];
    if (!tryBlock(o, d.name)) {
      if (d.attackKind === 'discardCostly') {
        const k = cheapestIdx(o.hand, 3);
        if (k >= 0) {
          const x = o.hand.splice(k, 1)[0]; o.discard.push(x); log(`${o.name} discards ${def(x.id).name} (${d.name}).`);
          const pu = o.discard.findIndex(y => y.id === STARTER_POWER);
          if (pu >= 0) { o.hand.push(o.discard.splice(pu, 1)[0]); log(`${o.name} puts a Punch from their discard pile into their hand.`); }
        } else log(`${o.name} has no card costing 3 or more (${d.name}).`);
      }
      if (d.attackKind === 'discardCheapest' && o.hand.length) {
        const x = o.hand.splice(cheapestIdx(o.hand), 1)[0]; o.discard.push(x); log(`${o.name} discards ${def(x.id).name} (${d.name}).`);
      }
      if (d.attackKind === 'topCost1') {
        const t = revealTop(o);
        if (t) { log(`${o.name} reveals ${def(t.id).name} (cost ${cost(t)}).`); if (cost(t) >= 1) { o.discard.push(o.deck.pop()); log(`${o.name} discards it.`); } }
      }
      if (d.attackKind === 'randomDiscard' && o.hand.length) {
        const x = o.hand.splice(Math.floor(Math.random() * o.hand.length), 1)[0]; o.discard.push(x); log(`${o.name} discards ${def(x.id).name} at random (${d.name}).`);
      }
      if (d.attackKind === 'zeroToBottom') {
        const moved = [];
        for (let k = 0; k < 2; k++) { const j = zeroPick(o.discard, [STARTER_POWER, STARTER_BLANK, WOUND]); if (j < 0) break; moved.push(o.discard.splice(j, 1)[0]); }
        o.deck.unshift(...moved);
        log(moved.length ? `${o.name} puts ${moved.map(x => def(x.id).name).join(' and ')} from their discard pile on the bottom of their deck (${d.name}).` : `${o.name} has no card costing 0 in their discard pile (${d.name}).`);
      }
      if (d.attackKind === 'starterOrTop') {
        const k = zeroPick(o.hand.filter(x => def(x.id).type === 'Starter'), [STARTER_BLANK, STARTER_POWER]);
        const starters = o.hand.filter(x => def(x.id).type === 'Starter');
        if (k >= 0) { const x = starters[k]; o.hand.splice(o.hand.indexOf(x), 1); game.trashed.push(x); log(`${o.name} destroys ${def(x.id).name} from their hand (${d.name}).`); }
        else { const t = revealTop(o); if (t) { o.deck.pop(); game.trashed.push(t); log(`${o.name} has no Starter in hand, so destroys ${def(t.id).name} from the top of their deck (${d.name}).`); } }
      }
      if (d.attackKind === 'randomBorrow' && o.hand.length) {
        const x = o.hand.splice(crypto.randomInt(0, o.hand.length), 1)[0]; o.discard.push(x); log(`${o.name} discards ${def(x.id).name} at random (${d.name}).`);
        if (!['Boss', 'Place', 'Character'].includes(def(x.id).type)) offer(p, { kind: 'borrowFoe', source: d.name, card: x });
      }
      if (d.attackKind === 'oddTop') {
        const t = revealTop(o);
        if (t) { log(`${o.name} reveals ${def(t.id).name} (cost ${cost(t)}).`); if (cost(t) % 2 === 1) gainWeakness(o, 1, d.name); }
      }
    }
  }
  checkConds(p);
  if (d.ongoing) { const k = p.played.indexOf(c); if (k >= 0) p.played.splice(k, 1); (p.ongoing = p.ongoing || []).push(c); log(`${d.name} stays in front of ${p.name} for the rest of the game.`); locationTick(p, c); }
  if (d.fromDiscard) offer(p, { kind: 'fromDiscard', source: d.name, max: d.fromDiscard, fallback: 3 });
  if (d.typeSweep) offer(p, { kind: 'typeSweep', source: d.name, fallback: 3 });
  if (d.replay) offer(p, { kind: 'replay', source: d.name, fallback: 3, self: c.uid });
  if (d.lineupGear) offer(p, { kind: 'lineupGear', source: d.name, fallback: 3 });
  if (d.discardToTop && p.discard.some(x => d.discardToTop === true || def(x.id).type === d.discardToTop)) offer(p, { kind: 'discardToTop', source: d.name, filter: d.discardToTop === true ? null : d.discardToTop });
  if (d.typesPower) {
    const n = new Set(p.played.map(x => def(x.id).type)).size;
    p.power += n * d.typesPower; log(`${d.name}: ${n} card type${n === 1 ? '' : 's'} played, +${n * d.typesPower} power.`);
  }
  if (d.gearFromDiscard) {
    const g = p.discard.filter(x => def(x.id).type === 'Gear');
    p.discard = p.discard.filter(x => def(x.id).type !== 'Gear'); p.hand.push(...g);
    log(`${p.name} takes ${g.length} Equipment card${g.length === 1 ? '' : 's'} from their discard pile into their hand.`);
  }
  if (d.drawToCost) {
    let total = 0, n = 0;
    while (total < d.drawToCost && (p.deck.length || p.discard.length)) { draw(p, 1); const x = p.hand[p.hand.length - 1]; total += cost(x); n++; if (n > 30) break; }
    log(`${p.name} draws ${n} card${n === 1 ? '' : 's'} (total cost ${total}).`);
  }
  // Character abilities that trigger on playing cards
  const ch = p.fx.copying ? null : charOf(p);
  if (ch === 'talon-warden' && d.type === 'Hero') { p.power += 1; log(`Talon Warden: +1 power for a Hero.`); }
  if (ch === 'echo-lark' && (d.type === 'Villain' || d.type === 'Boss') && !p.fx.villains.includes(c.id)) { p.fx.villains.push(c.id); p.power += 1; log(`Echo Lark: +1 power for a new Villain.`); }
  if (ch === 'midnight-swift' && d.type === 'Gear') {
    p.fx.gear++;
    if (p.fx.gear === 1) { p.power += 1; log(`Midnight Swift: first Equipment, +1 power.`); }
    if (p.fx.gear === 2) { draw(p, 1); log(`Midnight Swift: second Equipment, draws a card.`); }
  }
  if (ch === 'gilded-ace' && d.defense) { p.power += 1; log(`Gilded Ace: +1 power for a Defense card.`); }
  if (d.attack) {
    const o = game.players[1 - game.players.indexOf(p)];
    giveWounds(o, Number(d.attack), d.name);
  }
}

// Puppeteer's Crown with Mister Whimsy: play each Hero and Villain in the line-up, then return them (once per Crown).
function crownCheck(p) {
  const crowns = p.played.filter(x => def(x.id).crown && !x.crownDone);
  if (!crowns.length || !p.played.some(x => x.id === 'mister-whimsy')) return;
  for (const cr of crowns) {
    cr.crownDone = true;
    log(`${def(cr.id).name}: ${p.name} plays each Hero and Villain in the line-up.`);
    for (const lc of game.lineup.filter(x => ['Hero', 'Villain'].includes(def(x.id).type))) {
      const copy = { uid: 'u' + (uidCounter++), id: lc.id };
      p.hand.push(copy); playCard(p, copy.uid);
      const k = p.played.findIndex(x => x.uid === copy.uid); if (k >= 0) p.played.splice(k, 1);
    }
  }
}
function buy(p, from, uid) {
  let card, cost;
  if (from === 'lineup') {
    const i = game.lineup.findIndex(c => c.uid === uid);
    if (i < 0) throw new Error('That card is no longer in the line-up.');
    card = game.lineup[i]; cost = Number(def(card.id).cost) || 0;
    if (card.borrowedBy) throw new Error('That card is borrowed this turn and goes back at the end of the turn.');
    if (p.power < cost) throw new Error(`You need ${cost} power.`);
    game.lineup.splice(i, 1);
  } else if (from === 'kick') {
    if (game.kickLeft <= 0) throw new Error('No Kicks left.');
    cost = Number(def(KICK).cost) || 3;
    if (p.power < cost) throw new Error(`You need ${cost} power.`);
    game.kickLeft--; card = inst(KICK);
  } else if (from === 'boss') {
    if (!game.bosses.length) throw new Error('No Super-Villain left.');
    if (game.bossHidden) throw new Error('The next Super-Villain stays face down until the end of the turn. Only one can be defeated per turn.');
    card = game.bosses[0]; cost = Number(def(card.id).cost) || 0;
    if (p.power < cost) throw new Error(`You need ${cost} power to defeat this Super-Villain.`);
    game.bosses.shift();
  } else throw new Error('Unknown pile.');
  p.power -= cost;
  p.discard.push(card);
  log(from === 'boss' ? `${p.name} DEFEATS ${def(card.id).name}!` : `${p.name} buys ${def(card.id).name}.`);
  if (def(card.id).onGainRemove) { p.removals += def(card.id).onGainRemove; log(`${def(card.id).name}: ${p.name} may destroy up to ${def(card.id).onGainRemove} cards in their hand or discard pile.`); }
  if (from === 'boss') {
    if (game.bosses.length) {
      // Official rule: the next Super-Villain is flipped face up at the end of the turn.
      game.bossHidden = true;
      log('The next Super-Villain stays face down until the end of this turn.');
    } else {
      game.endPending = true;
      log('That was the last Super-Villain. The game ends after this turn.');
    }
  }
}

function removeCard(p, uid) {
  if (p.removals <= 0) throw new Error('You have no card removals left this turn.');
  for (const pile of ['hand', 'discard']) {
    const i = p[pile].findIndex(c => c.uid === uid);
    if (i >= 0) {
      const c = p[pile].splice(i, 1)[0];
      game.trashed.push(c);
      p.removals--;
      log(`${p.name} removes ${def(c.id).name} from their deck for good.`);
      if (p.fx.drawOnRemove > 0) { p.fx.drawOnRemove--; draw(p, 1); log(`${p.name} draws a card.`); }
      return;
    }
  }
  throw new Error('You can only remove a card from your hand or discard pile.');
}

function endTurn(p) {
  autoAnswer(p);
  for (const c of game.lineup) delete c.borrowedBy;
  p.discard.push(...p.played, ...p.hand);
  p.played = []; p.hand = []; p.power = 0; p.removals = 0; p.fx = newFx();
  draw(p, 5);
  while (game.lineup.length < 5 && game.mainDeck.length) game.lineup.push(game.mainDeck.pop());
  log(`${p.name} ends their turn.`);
  if (game.bossHidden && game.bosses.length) {
    game.bossHidden = false;
    const nb = def(game.bosses[0].id);
    log(`A new Super-Villain appears: ${nb.name}!`);
    appearAttack(nb);
  }
  if (game.instantWinner) return finishGame(`${game.instantWinner} played three different Power Rings.`);
  if (game.endPending || game.lineup.length < 5) return finishGame(game.lineup.length < 5 ? 'The main deck ran out.' : 'All Super-Villains are defeated.');
  game.turn = 1 - game.turn;
  game.turnNumber++;
  startOfTurn(game.players[game.turn]);
}

// Location effects: once per turn (when played, then at the start of each of your turns).
function locationTick(p, l) {
  const d = def(l.id);
  if (d.reveal) {
    const t = revealTop(p); if (!t) return;
    if (def(t.id).type === d.reveal) { p.hand.push(p.deck.pop()); log(`${d.name}: ${p.name} reveals and draws ${def(t.id).name}.`); }
    else { log(`${d.name}: ${p.name} reveals ${def(t.id).name}.`); offer(p, { kind: 'locDiscard', source: d.name, card: t }); }
  }
  if (d.bigBossDraw && game.bosses.length && cost(game.bosses[0]) >= d.bigBossDraw) { draw(p, 1); log(`${d.name}: the Super-Villain costs ${d.bigBossDraw} or more, so ${p.name} draws a card.`); }
}
function startOfTurn(p) {
  for (const l of p.ongoing || []) if (def(l.id).type === 'Place') locationTick(p, l);
  const n = (p.ongoing || []).reduce((s, c) => s + (Number(def(c.id).power) || 0), 0);
  if (n) { p.power += n; log(`${p.name} starts with +${n} power from cards in front of them.`); }
}
function ownedCards(p) { return [...p.deck, ...p.hand, ...p.discard, ...p.played, ...(p.ongoing || [])]; }
function finishGame(reason) {
  game.phase = 'over';
  game.scores = game.players.map(p => {
    const cards = ownedCards(p);
    const villains = new Set(cards.filter(c => def(c.id).type === 'Villain').map(c => c.id)).size;
    const rings = cards.filter(c => def(c.id).ring).length;
    const heroes = new Set(cards.filter(c => def(c.id).type === 'Hero').map(c => c.id)).size;
    const vp = cards.reduce((s, c) => { const x = def(c.id); return s + (Number(x.vp) || 0) + (x.vpVillains ? villains : 0) + (x.vpRings ? rings : 0) + (x.vpHeroes ? heroes : 0) + (x.vpPer7 ? Math.floor(cards.length / 7) : 0); }, 0);
    const bosses = cards.filter(c => def(c.id).type === 'Boss').length;
    return { name: p.name, vp, bosses, cards: cards.length };
  });
  const [a, b] = game.scores;
  const winner = game.instantWinner || (a.vp !== b.vp ? (a.vp > b.vp ? a.name : b.name) : a.bosses !== b.bosses ? (a.bosses > b.bosses ? a.name : b.name) : null);
  game.result = { reason, winner };
  // Agent mode learns which cards end up in winning decks.
  game.players.forEach((p, i) => { const won = winner && game.scores[i].name === winner; for (const id of new Set(ownedCards(p).map(c => c.id))) lc(id)[won ? 'won' : 'lost']++; });
  learned.games++; saveLearned();
  try { labGameCoins(winner); } catch (e) { console.error('Card Lab coins:', e.message); }
  log(`Game over. ${reason} ${winner ? winner + ' wins!' : "It's a tie!"}`);
}

// ---------- what each player is allowed to see ----------
function viewFor(token) {
  const seat = game.players.findIndex(p => p.token === token);
  const v = {
    phase: game.phase,
    seat,
    usePlaceholders: game.usePlaceholders,
    deckMode: game.deckMode || 'pack',
    counts: game.counts || {},
    bossCount: game.bossCount,
    solo: !!game.solo,
    botMode: game.botMode || 'agent',
    botLevel: game.botLevel || 'medium',
    learned: { games: learned.games, buys: learned.buys },
    labN: lab.n || 0,
    accounts: accounts.map(x => ({ id: x.id, name: x.name, owner: x.device ? String(x.device).slice(0, 8) : null })),
    log: game.log.slice(-40),
    logN: game.logN || 0,
    defsVersion: defsVersion,
    players: game.players.map((p, i) => ({
      name: p.name,
      account: p.account || null,
      bot: !!p.bot,
      online: p.bot || [...clients].some(c => c.token === p.token),
      handCount: p.hand ? p.hand.length : 0,
      deckCount: p.deck ? p.deck.length : 0,
      discardCount: p.discard ? p.discard.length : 0,
      discardTop: p.discard && p.discard.length ? p.discard[p.discard.length - 1] : null,
      played: p.played || [],
      ongoing: p.ongoing || [],
      power: p.power || 0,
      character: p.character || null,
      abilityUsed: p.fx ? p.fx.abilityUsed : false,
    })),
  };
  if (game.phase === 'lobby') return v;
  Object.assign(v, {
    turn: game.turn,
    turnNumber: game.turnNumber,
    gameId: game.gameId || null,
    lineup: game.lineup,
    boss: game.bossHidden ? null : (game.bosses[0] || null),
    bossHidden: !!game.bossHidden,
    bossesLeft: game.bosses.length,
    kickLeft: game.kickLeft,
    woundsLeft: game.woundsLeft,
    mainLeft: game.mainDeck.length,
    endPending: game.endPending,
    scores: game.scores,
    result: game.result,
  });
  if (seat >= 0) {
    const me = game.players[seat];
    v.hand = me.hand;
    v.discard = me.discard;
    v.removals = me.removals;
    v.offers = (me.fx && me.fx.offers || []).map(o => ({ ...o, heroes: o.kind === 'heroToTop' ? me.discard.filter(c => def(c.id).type === 'Hero') : undefined }));
  }
  return v;
}

// ---------- live updates (Server-Sent Events) ----------
const clients = new Set();
let defsVersion = 1;
function broadcast() {
  save();
  for (const c of clients) c.res.write(`data: ${JSON.stringify(viewFor(c.token))}\n\n`);
}
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 20000);

// ---------- computer opponent (1 player mode) ----------
let botTimer = null;
const botName = () => (game.botMode || 'agent') === 'agent' ? 'Agent' : `Rival (${({ easy: 'Easy', medium: 'Medium', hard: 'Hard' })[game.botLevel || 'medium']})`;
function scheduleBot() {
  if (botTimer) return;
  const b = game.players.find(p => p.bot);
  if (!b) return;
  if (!(game.phase === 'playing' && game.players[game.turn] === b)) return;
  const reveal = game.turnNumber === 1 && game.startedAt ? Math.max(0, game.startedAt + 4500 - Date.now()) : 0; // let the who-goes-first reveal finish
  botTimer = setTimeout(() => { botTimer = null; try { botStep(b); } catch (e) { console.error('Bot:', e.message); try { actInner(b.token, { type: 'endTurn' }); } catch {} } broadcast(); scheduleBot(); }, Math.max(950, reveal)); // slow enough to watch each move
}
function botStep(p) {
  if (!(game.phase === 'playing' && game.players[game.turn] === p)) return;
  if (p.character === 'duskglider' && !p.fx.abilityUsed && p.hand.some(c => c.id === STARTER_POWER)) return actInner(p.token, { type: 'ability' });
  if (p.hand.length) return actInner(p.token, { type: 'play', uid: p.hand[0].uid });
  const level = (game.botMode || 'agent') === 'agent' ? 'hard' : (game.botLevel || 'medium');
  const junk = level !== 'easy' && p.removals > 0 && [...p.hand, ...p.discard].find(c => c.id === STARTER_BLANK || c.id === WOUND);
  if (junk) return actInner(p.token, { type: 'remove', uid: junk.uid });
  const boss = game.bosses[0];
  if (boss && !game.bossHidden && p.power >= (Number(def(boss.id).cost) || 0)) return actInner(p.token, { type: 'buy', from: 'boss' });
  const opts = game.lineup.filter(c => !c.borrowedBy && cost(c) > 0 && cost(c) <= p.power).sort((x, y) => cost(y) - cost(x));
  if (level === 'easy') { // Easy: buys a random card it can afford, sometimes nothing
    if (opts.length && Math.random() < 0.7) return actInner(p.token, { type: 'buy', from: 'lineup', uid: opts[Math.floor(Math.random() * opts.length)].uid });
    return actInner(p.token, { type: 'endTurn' });
  }
  if (opts.length && (game.botMode || 'agent') !== 'agent' && level === 'hard') { // Hard: weighs victory points too
    const val = c => cost(c) + 1.5 * (Number(def(c.id).vp) || 0);
    opts.sort((x, y) => val(y) - val(x));
  }
  if (opts.length && (game.botMode || 'agent') === 'agent') {
    // Agent mode: like the cards you buy most when you could afford them, and the cards that end up in winning decks.
    const score = c => { const k = learned.cards[c.id] || { seen: 0, bought: 0, won: 0, lost: 0 }; return cost(c) + 4 * (k.bought + 1) / (k.seen + 2) + 3 * (k.won + 1) / (k.won + k.lost + 2); };
    opts.sort((x, y) => score(y) - score(x));
  }
  if (opts.length) return actInner(p.token, { type: 'buy', from: 'lineup', uid: opts[0].uid });
  if (p.power >= 3 && game.kickLeft > 0) return actInner(p.token, { type: 'buy', from: 'kick' });
  return actInner(p.token, { type: 'endTurn' });
}
// ---------- actions ----------
function act(token, a) {
  const out = actInner(token, a);
  scheduleBot();
  return out;
}
function actInner(token, a) {
  const seat = game.players.findIndex(p => p.token === token);
  const me = game.players[seat];
  if (/^lab[A-Z]?/.test(String(a.type))) return labAction(a);
  switch (a.type) {
    case 'claimAccount': {
      const acc = accounts.find(x => x.id === a.id);
      const dev = String(a.device || '');
      if (!acc || !dev) throw new Error('Pick a name first.');
      if (acc.device && acc.device !== dev) throw new Error(`${acc.name} is already used on another phone.`);
      for (const x of accounts) if (x !== acc && x.device === dev) delete x.device; // one name per phone
      acc.device = dev; saveAccounts();
      return {};
    }
    case 'createAccount': {
      const name = String(a.name || '').trim().slice(0, 20);
      const dev = String(a.device || '');
      if (!name || !dev) throw new Error('Type a name first.');
      if (accounts.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error('That name is taken. Pick it from the list or try another.');
      for (const x of accounts) if (x.device === dev) delete x.device;
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) + '-' + crypto.randomBytes(2).toString('hex');
      accounts.push({ id, name, device: dev }); saveAccounts();
      return { id };
    }
    case 'isOwner': return { owner: isOwnerDevice(a.device) };
    case 'sounds': return { games: readJson(SOUNDS_PATH, {}).games || {} };
    case 'soundSet': { // Card Studio: a card's or a game's music and sound effects (null puts the automatic ones back)
      if (!isOwnerDevice(a.device)) throw new Error(`Only ${(accounts.find(x => x.id === OWNER_ID) || {}).name || 'the owner'}'s phone can change sounds.`);
      const kind = a.target === 'game' ? 'games' : 'cards', id = String(a.id || '');
      if (!/^[\w-]{1,60}$/.test(id) || (kind === 'cards' && !DEFS[id])) throw new Error('Card not found.');
      const all = readJson(SOUNDS_PATH, {}); all.cards = all.cards || {}; all.games = all.games || {};
      const snd = cleanSound(a.sound);
      if (snd) all[kind][id] = snd; else delete all[kind][id];
      fs.writeFileSync(SOUNDS_PATH, JSON.stringify(all, null, 2));
      DEFS = { ...DEFS, ...loadDefs() };
      defsVersion++;
      broadcast();
      return { games: all.games, sound: snd };
    }
    case 'invite': {
      const owner = accounts.find(x => x.id === OWNER_ID);
      if (!owner || !owner.device || owner.device !== String(a.device || '')) throw new Error(`Only ${owner ? owner.name : 'the owner'}'s phone can make an invite code.`);
      for (const [k, t] of invites) if (t < Date.now()) invites.delete(k);
      const code = crypto.randomBytes(9).toString('base64url');
      invites.set(code, Date.now() + 10 * 60 * 1000);
      return { code, base: INVITE_BASE };
    }
    case 'devRequest': {
      const text = String(a.text || '').trim().slice(0, 2000);
      if (!text) throw new Error('Type the change first.');
      const list = readJson(DEV_PATH, []); list.push({ text, from: String(a.from || '').slice(0, 20), at: new Date().toISOString() });
      try { fs.writeFileSync(DEV_PATH, JSON.stringify(list, null, 1)); } catch (e) { console.error('Could not save dev request:', e.message); }
      return {};
    }
    case 'releaseAccount': {
      const acc = accounts.find(x => x.id === a.id);
      if (acc) { delete acc.device; saveAccounts(); }
      return {};
    }
    case 'join': {
      if (me) return { token };
      const acc = accounts.find(x => x.id === a.account);
      if (acc && acc.device && acc.device !== String(a.device || '')) throw new Error(`${acc.name} belongs to another phone. Play as your own name.`);
      const already = acc && game.players.find(p => p.account === acc.id && !p.bot);
      if (already) return { token: already.token }; // same person on another device
      const name = acc ? acc.name : (String(a.name || '').trim().slice(0, 20) || 'Player');
      if (a.solo) {
        if (game.players.length && !(game.phase === 'lobby' && game.players.every(p => p.bot))) throw new Error('A game is already set up. Open Settings and choose "Clear seats" to start a 1 player game.');
        game = { ...freshGame(), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount, deckMode: game.deckMode, counts: game.counts, botMode: game.botMode, botLevel: game.botLevel, solo: true };
      } else if (game.solo) {
        if (game.phase === 'playing') throw new Error('A 1 player game is running. Open Settings and choose "Clear seats" first.');
        game = { ...freshGame(), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount, deckMode: game.deckMode, counts: game.counts };
      }
      if (game.players.filter(p => !p.bot).length >= 2) throw new Error('Two players are already seated. Open Settings and choose "Clear seats".');
      if (!game.players.length) { // the first player picks the game
        if (['pack', 'custom', 'collection'].includes(a.deckMode)) game.deckMode = a.deckMode;
        if (a.botMode === 'agent' || a.botMode === 'simple') game.botMode = a.botMode;
        if (['easy', 'medium', 'hard'].includes(a.botLevel)) game.botLevel = a.botLevel;
      }
      const t = crypto.randomBytes(12).toString('hex');
      game.players.push({ name, token: t, account: acc ? acc.id : null });
      log(`${name} sits down.`);
      if (a.solo) { game.players.push({ name: botName(), token: 'bot-' + crypto.randomBytes(8).toString('hex'), bot: true }); log('The computer sits down.'); }
      return { token: t };
    }
    case 'renameAccount': {
      const acc = accounts.find(x => x.id === a.id);
      const name = String(a.name || '').trim().slice(0, 20);
      if (!acc || !name) throw new Error('Type a name first.');
      if (acc.device && acc.device !== String(a.device || '')) throw new Error('You can only change your own name.');
      if (accounts.some(x => x !== acc && x.name.toLowerCase() === name.toLowerCase())) throw new Error('Someone already has that name.');
      acc.name = name; saveAccounts();
      for (const p of game.players) if (p.account === acc.id) p.name = name;
      return {};
    }
    case 'settings':
      if (game.phase !== 'lobby') throw new Error('Change settings before starting.');
      if (typeof a.usePlaceholders === 'boolean') game.usePlaceholders = a.usePlaceholders;
      if (a.bossCount) game.bossCount = Math.min(12, Math.max(2, Number(a.bossCount)));
      if (['pack', 'custom', 'collection'].includes(a.deckMode)) game.deckMode = a.deckMode;
      if (a.count && DEFS[a.count.id]) { game.counts = game.counts || {}; const cd = DEFS[a.count.id]; game.counts[a.count.id] = Math.min(collectable(cd) ? supplyOf(cd) : ECON.supply.standard, Math.max(0, Math.round(Number(a.count.n) || 0))); } // no more copies than can exist
      if (a.resetCounts) game.counts = {};
      if (['easy', 'medium', 'hard'].includes(a.botLevel)) game.botLevel = a.botLevel;
      if (a.botMode === 'agent' || a.botMode === 'simple') game.botMode = a.botMode;
      { const b = game.players.find(x => x.bot); if (b) b.name = botName(); }
      return {};
    case 'clearSeats':
      game = freshGame();
      return {};
  }
  if (!me) throw new Error('Join the game first.');
  if (!me.fx) me.fx = newFx();
  switch (a.type) {
    case 'start':
      if (game.players.length < 2) throw new Error('Waiting for a second player.');
      if (game.phase === 'playing') throw new Error('A game is already running.');
      startGame();
      return {};
    case 'pickCharacter': {
      if (game.phase === 'playing') throw new Error('Pick a character before the game starts.');
      if (a.id && def(a.id).type !== 'Character') throw new Error('Unknown character.');
      const other = game.players.find(p => p !== me && p.character === a.id);
      if (a.id && other) throw new Error(`${other.name} already picked that character.`);
      me.character = a.id || null;
      return {};
    }
    case 'toLobby':
      game = { ...freshGame(game.players), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount, deckMode: game.deckMode, counts: game.counts, botMode: game.botMode, botLevel: game.botLevel, solo: game.solo };
      return {};
    case 'leave':
      if (game.phase === 'playing') throw new Error('Quit the game first.');
      if (game.solo) game = { ...freshGame(), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount, deckMode: game.deckMode, counts: game.counts };
      else { game.players.splice(seat, 1); log(`${me.name} leaves.`); }
      return {};
  }
  if (game.phase !== 'playing') throw new Error('The game is not running.');
  if (a.type === 'remove') { if (game.turn !== seat) throw new Error('Not your turn.'); removeCard(me, a.uid); checkGale(me); return {}; }
  if (game.turn !== seat) throw new Error("It's not your turn yet.");
  switch (a.type) {
    case 'play': playCard(me, a.uid); break;
    case 'playAll': { let guard = 0; while (me.hand.length && guard++ < 50) playCard(me, me.hand[0].uid); break; }
    case 'buy': {
      const choices = me.bot ? [] : game.lineup.filter(c => !c.borrowedBy && cost(c) > 0 && cost(c) <= me.power).map(c => c.id);
      const picked = a.from === 'lineup' ? (game.lineup.find(c => c.uid === a.uid) || {}).id : a.from === 'kick' ? 'kick' : null;
      buy(me, a.from, a.uid);
      if (!me.bot && picked) { for (const id of choices) lc(id).seen++; if (a.from === 'kick') lc('kick').seen++; lc(picked).bought++; learned.buys++; saveLearned(); }
      break;
    }
    case 'endTurn': endTurn(me); break;
    case 'ability': useAbility(me, a.choice); break;
    case 'answer': answerOffer(me, a.offer, a.choice); break;
    default: throw new Error('Unknown action.');
  }
  if (game.phase === 'playing' && game.players[game.turn] === me) checkGale(me);
  return {};
}

// ---------- custom cards ----------
const CARD_TYPES = ['Hero', 'Villain', 'Power', 'Gear', 'Place', 'Boss'];
// Effect pick list for the card editor (cards/effects.json). Each pick sets a flag the game engine already understands.
const EFFECTS = readJson(path.join(CARDS_DIR, 'effects.json'), []);
function fillN(v, n) { return v === '{n}' ? n : (v && typeof v === 'object' && !Array.isArray(v)) ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, fillN(b, n)])) : v; }
function applyEffects(card, picks) {
  const texts = [], kept = [];
  for (const pk of Array.isArray(picks) ? picks.slice(0, 12) : []) {
    const e = EFFECTS.find(x => x.id === String(pk && pk.id));
    if (!e || card[e.k] !== undefined) continue; // one setting per flag
    const n = e.nums ? Math.min(e.nums[1], Math.max(e.nums[0], Math.round(Number(pk.n) || e.nums[0]))) : null;
    card[e.k] = fillN(e.v, n);
    if (e.text) texts.push(e.text.split('{n}').join(n));
    kept.push(e.nums ? { id: e.id, n } : { id: e.id });
  }
  if (card.type === 'Place') card.ongoing = true;
  card.fx = kept;
  return texts;
}
// Card look settings saved with a custom card (the Card Creator's character and layout choices). Too big = dropped, never half-cut.
function cleanDesign(d) {
  if (!d || typeof d !== 'object') return null;
  const j = JSON.stringify(d);
  return j.length <= 12000 ? JSON.parse(j) : null;
}
function saveCustomCard(body) {
  const c = body.card || {};
  const list = readJson(CUSTOM_CARDS, []);
  const existing = c.id ? list.find(x => x.id === c.id) : null;
  const id = existing ? existing.id : 'my-' + crypto.randomBytes(4).toString('hex');
  const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
  const card = {
    id,
    name: String(c.name || 'My card').slice(0, 40),
    type: CARD_TYPES.includes(c.type) ? c.type : 'Hero',
    cost: num(c.cost, 0, 20),
    power: num(c.power, 0, 20),
    draw: num(c.draw, 0, 5),
    attack: num(c.attack, 0, 3),
    defense: !!c.defense,
    remove: num(c.remove, 0, 3),
    vp: num(c.vp, -5, 20),
    count: num(c.count, 1, 10),
    text: String(c.text || '').slice(0, 200),
    note: String(c.note || c.text || '').slice(0, 200),
    fullArt: !!c.fullArt,
    design: cleanDesign(c.design),
    image: existing ? existing.image : null,
  };
  const fxText = applyEffects(card, c.effects);
  card.text = [...fxText, card.note].filter(Boolean).join(' ').slice(0, 600);
  // The original photo (kept so the card can be re-edited, and listed in My photos).
  const keepRaw = card.design && typeof card.design.rawImage === 'string' && /^cards\/images\/[\w.-]+$/.test(card.design.rawImage) ? card.design.rawImage : null;
  if (card.design) card.design.rawImage = keepRaw;
  if (body.rawData) {
    const r = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(body.rawData);
    if (!r) throw new Error('Photo must be a JPEG, PNG or WebP image.');
    const rf = `${id}-${Date.now()}-photo.${r[1] === 'jpeg' ? 'jpg' : r[1]}`;
    fs.writeFileSync(path.join(IMAGES_DIR, rf), Buffer.from(r[2], 'base64'));
    card.design = card.design || {}; card.design.rawImage = 'cards/images/' + rf;
  }
  if (body.imageData) {
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(body.imageData);
    if (!m) throw new Error('Photo must be a JPEG, PNG or WebP image.');
    const file = `${id}-${Date.now()}${card.design ? '-art' : ''}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(IMAGES_DIR, file), Buffer.from(m[2], 'base64'));
    card.image = 'cards/images/' + file;
  }
  if (existing) list[list.indexOf(existing)] = card; else list.push(card); // replace, so removed effects are really gone
  fs.writeFileSync(CUSTOM_CARDS, JSON.stringify(list, null, 2));
  DEFS = { ...DEFS, ...loadDefs() };
  defsVersion++;
  return card;
}
function deleteCustomCard(id) {
  const list = readJson(CUSTOM_CARDS, []);
  const c = list.find(x => x.id === id);
  if (!c) throw new Error('Card not found.');
  c.deleted = true; // kept so a game in progress can still show it
  fs.writeFileSync(CUSTOM_CARDS, JSON.stringify(list, null, 2));
  DEFS = { ...DEFS, ...loadDefs() };
  defsVersion++;
}

// ---------- Card economy: numbered copies, supply limits, rarity, popularity, estimated value and Card Swap ----------
// This part runs on the laptop server and inside the phone version (tools/build-phone.js copies it).
//
// THE CONFIGURATION. Every number the economy uses is here. On the laptop you can also put any of these keys
// in economy.json (next to server.js) to change them without touching the code. The owner's phone can change
// the Weakness, Punch and Vulnerability limits in Card Lab > Economy.
const ECONOMY_DEFAULTS = {
  // Most copies of one card design that can ever exist, across every player on this game.
  supply: {
    standard: 5,      // every normal card (Heroes, Villains, Super Powers, Equipment, Locations, Kick, cards you make)
    supervillain: 1,  // every Super-Villain: one copy only
    weakness: 30,     // the three basic cards keep this order: Weakness > Punch > Vulnerability
    punch: 20,
    vulnerability: 10,
  },
  basicOrder: ['weakness', 'punch', 'vulnerability'], // most common first; enforced whenever the limits change
  // Rarity = how hard a card is to get. It comes from the permitted supply, then moves up one step once every copy is out.
  // It never sets the value.
  rarityTiers: ['common', 'uncommon', 'rare', 'epic', 'unique'],
  rarityNames: { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', unique: 'Unique' },
  rarityBySupply: [[1, 'unique'], [5, 'rare'], [15, 'uncommon']], // supply up to N copies -> tier; above the last = common
  soldOutStep: 1, // all copies issued: one tier rarer (never up to Unique)
  // Shop price for a fresh copy from the bank. This is a fixed issue price, not the card's value.
  shopPrice: { standard: 30, supervillain: 80, weakness: 3, punch: 5, vulnerability: 8 },
  sellBack: 0.5, // selling a copy back to the bank gives this share of its shop price
  // Card packs: each slot picks a category by these weights (Weakness most likely, then Punch, then Vulnerability),
  // then a random card in it that still has copies left.
  pack: { price: 40, size: 5, weights: { weakness: 40, punch: 28, vulnerability: 16, standard: 15, supervillain: 1 } },
  start: { coins: 100, packs: 2 }, // a new player's first visit
  gameCoins: 15, winCoins: 10,
  // Estimated value, in coins. It is an estimate of demand, never a sale price.
  //   popularity  = like×likes + want×wants + owner×owners + request×swap requests + trade×completed trades
  //                 + play×times bought in games + history×(average popularity over the last 14 days)
  //   scarcity    = 0.5×(1/√supply) + 0.5×(issued/supply)            (0 to 1)
  //   pressure    = min(pressureCap, (wants + swap requests) / (copies left in the bank + 1))
  //   model value = base + scarcityPoints×scarcity + popularity×coinsPerPoint×(1 + scarcityBoost×scarcity)×(1 + pressureBoost×pressure)
  //   value       = model value blended with the median of recent trade prices (more weight the more trades there are)
  // Scarcity only adds a little on its own (at most base + scarcityPoints); demand has no ceiling. So a Unique card
  // nobody wants stays cheap, and a Common card everybody wants can be worth far more.
  value: {
    base: 1, scarcityPoints: 10, coinsPerPoint: 2, scarcityBoost: 0.5, pressureBoost: 0.25, pressureCap: 3,
    points: { like: 6, want: 8, owner: 3, request: 4, trade: 10, play: 0.5, history: 0.3 },
    playCap: 40,                // times-bought-in-games counted at most this many
    market: { days: 30, maxTrades: 7, weightPerTrade: 0.15, maxWeight: 0.5 },
    tradeDays: 30,              // completed trades in the last N days count toward popularity
    washDays: 7,                // the same two players trading the same card again within N days does not count again
  },
  gameValue: { coinsPerPoint: 2, points: { like: 6, player: 5, play: 1, repeat: 8, creator: 0.5 } },
  creatorPoints: { like: 1, want: 1, trade: 2, gameLike: 2 },
  // Stopping fake popularity: one like and one want per player per card, a cap on how fast anyone can change them,
  // and a player who keeps flipping the same like gets flagged (their likes count for less for a while).
  antiSpam: { changesPer10Min: 30, togglesPerDay: 4, flaggedWeight: 0.5, flagDays: 7, selfLikes: false },
};
const ECON_PATH = path.join(path.dirname(SAVE_PATH), 'economy.json');
function deepMerge(a, b) { if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b; const o = { ...a }; for (const k in b) o[k] = a && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deepMerge(a[k], b[k]) : b[k]; return o; }
const LAB_PATH = path.join(path.dirname(SAVE_PATH), 'lab.json');
let lab = readJson(LAB_PATH, null) || {};
let econNow = () => Date.now(); // swapped out by the tests
function econ() {
  const e = deepMerge(ECONOMY_DEFAULTS, readJson(ECON_PATH, {}));
  e.supply = { ...e.supply, ...((lab.config && lab.config.supply) || {}) };
  e.supply.standard = Math.min(ECONOMY_DEFAULTS.supply.standard, Math.max(1, Number(e.supply.standard) || 5)); // nobody can raise these two
  e.supply.supervillain = 1;
  return e;
}
let ECON = econ();
function checkBasicOrder(s, order) {
  for (const k of order) if (!(Number.isInteger(s[k]) && s[k] >= 1 && s[k] <= 999)) throw new Error('Each limit must be a whole number from 1 to 999.');
  for (let i = 1; i < order.length; i++) if (!(s[order[i - 1]] > s[order[i]])) throw new Error('Keep the order: Weakness more than Punch, Punch more than Vulnerability.');
}
// quiet: keep it on disk without telling the phones to reload (used when someone only looks)
function saveLab(quiet) { if (!quiet) lab.n = (lab.n || 0) + 1; try { fs.writeFileSync(LAB_PATH, JSON.stringify(lab)); } catch (e) { console.error('Could not save Card Lab:', e.message); } }
const HOUSE = 'house'; // the original card set
const collectable = d => !!(d && !d.deleted && !d.placeholder && d.type !== 'Character');
function cardCat(d) {
  if (d.type === 'Boss') return 'supervillain';
  if (d.id === WOUND || d.type === 'Weakness') return 'weakness';
  if (d.id === STARTER_POWER) return 'punch';
  if (d.id === STARTER_BLANK) return 'vulnerability';
  return 'standard';
}
// Permitted supply: the category limit, or lower if the owner set a lower release limit for that card. Never higher.
function supplyOf(d) {
  const cap = ECON.supply[cardCat(d)];
  const own = d.limit !== undefined && d.limit !== null && d.limit !== '' ? Math.round(Number(d.limit)) : 0;
  return own >= 1 ? Math.min(cap, own) : cap;
}
const creatorOf = d => d.creator || (d.custom ? OWNER_ID : HOUSE);
const priceOf = d => ECON.shopPrice[cardCat(d)];
const accName = id => id === HOUSE ? 'Deck Builder (original set)' : ((accounts.find(x => x.id === id) || {}).name || id);

// ----- the ledger: every copy, every move -----
function newId(p) { return p + econNow().toString(36) + crypto.randomBytes(3).toString('hex'); }
function tx(kind, f) { const t = { id: newId('t'), at: econNow(), kind, ...f }; lab.tx.push(t); return t; }
function labInit() {
  lab.v = lab.v || 0;
  for (const k of ['coins', 'copies', 'minted', 'likes', 'wants', 'gameLikes', 'gameStats', 'privacy', 'hist']) lab[k] = lab[k] || {};
  for (const k of ['tx', 'listings', 'offers', 'likeLog', 'flags', 'swaps']) lab[k] = lab[k] || [];
  if (lab.v < 2) { const had = !!lab.owned; migrateLab(); if (had) saveLab(); }
}
// Old Card Lab saves kept a count per card. Turn each into numbered copies, up to the new limits; any extra copies are paid back in coins.
function migrateLab() {
  const old = lab.owned || {};
  const queue = [];
  const accs = Object.keys(old);
  for (let round = 0; accs.some(a => Object.values(old[a]).some(n => n > round)); round++) // one copy each in turn, so nobody loses out first
    for (const a of accs) for (const [id, n] of Object.entries(old[a])) if (n > round) queue.push([a, id]);
  for (const [a, id] of queue) {
    const d = DEFS[id];
    if (collectable(d) && (lab.minted[id] || 0) < supplyOf(d)) mint(id, a, 'migrate');
    else { lab.coins[a] = (lab.coins[a] || 0) + (d ? priceOf(d) : 10); tx('refund', { to: a, card: id, coins: d ? priceOf(d) : 10, note: 'Over the new copy limit' }); }
  }
  delete lab.owned;
  lab.v = 2;
}
// A new copy from the bank: reuses a copy that was sold back first, otherwise the next copy number. Refuses past the limit.
function mint(cardId, to, how) {
  const d = DEFS[cardId];
  if (!collectable(d)) throw new Error("That card isn't a collectable card.");
  // A copy whose number is above a lowered limit stays in the bank unused, and comes back if the limit goes up again.
  const back = Object.values(lab.copies).filter(c => c.card === cardId && !c.owner && c.no <= supplyOf(d)).sort((a, b) => a.no - b.no)[0];
  let c = back;
  if (!c) {
    const no = (lab.minted[cardId] || 0) + 1;
    if (no > supplyOf(d)) throw new Error(`Sold out: only ${supplyOf(d)} ${d.name} can exist.`);
    const id = `${cardId}#${no}`;
    if (lab.copies[id]) throw new Error('Copy number already used.'); // never happens: numbers only go up
    c = lab.copies[id] = { id, card: cardId, no, owner: null, issuedAt: econNow() };
    lab.minted[cardId] = no;
  }
  c.owner = to;
  tx(how, { copies: [c.id], to });
  return c;
}
const copiesOf = acc => Object.values(lab.copies).filter(c => c.owner === acc);
const issuedOf = cardId => Object.values(lab.copies).filter(c => c.card === cardId && c.owner).length;
function bankLeft(d) { return supplyOf(d) - issuedOf(d.id); }
function transfer(ids, from, to) { for (const id of ids) { const c = lab.copies[id]; if (!c || c.owner !== from) throw new Error('A card in this swap has changed hands.'); } for (const id of ids) lab.copies[id].owner = to; }
// Copies that move stop being listed, and any other open offer that needed them is closed.
function afterMove(ids, keep) {
  const set = new Set(ids);
  for (const l of lab.listings) if (l.status === 'open' && set.has(l.copy)) { l.status = 'swapped'; l.closedAt = econNow(); }
  for (const o of lab.offers) if (o.status === 'open' && o !== keep && [...o.give, ...o.want].some(id => set.has(id))) { o.status = 'void'; o.closedAt = econNow(); }
}
function labStart(id) { // first visit: coins and two free packs
  if (lab.coins[id] !== undefined) return;
  lab.coins[id] = ECON.start.coins;
  for (let i = 0; i < ECON.start.packs; i++) openPack(id, 'start');
}
// A card pack: Weakness is the most likely, then Punch, then Vulnerability, then normal cards; a Super-Villain is rarest.
function openPack(acc, how) {
  const got = [];
  const pool = cat => Object.values(DEFS).filter(d => collectable(d) && cardCat(d) === cat && bankLeft(d) > 0);
  for (let i = 0; i < ECON.pack.size; i++) {
    const cats = Object.entries(ECON.pack.weights).filter(([k, w]) => w > 0 && pool(k).length);
    if (!cats.length) break;
    let r = crypto.randomInt(0, cats.reduce((t, [, w]) => t + Math.round(w * 100), 0));
    let cat = cats[0][0]; for (const [k, w] of cats) { r -= Math.round(w * 100); if (r < 0) { cat = k; break; } }
    const list = pool(cat);
    got.push(mint(list[crypto.randomInt(0, list.length)].id, acc, how).id);
  }
  return got;
}
// Self-check: every copy number is unique, nothing is over its limit, every owner is real. Run after loading and by the tests.
function auditLab() {
  const problems = [], seen = new Set(), per = {};
  for (const [k, c] of Object.entries(lab.copies)) {
    const key = c.card + '#' + c.no;
    if (k !== c.id || seen.has(key)) problems.push('Duplicate copy ' + c.id);
    seen.add(key);
    if (!c.owner) continue;
    per[c.card] = (per[c.card] || 0) + 1;
    const d = DEFS[c.card]; if (d && c.no > supplyOf(d)) problems.push(`${c.id} is above the limit of ${supplyOf(d)}`);
    if (c.owner && !accounts.some(a => a.id === c.owner)) problems.push(`${c.id} belongs to an unknown player`);
  }
  for (const [id, n] of Object.entries(per)) { const d = DEFS[id]; if (d && n > supplyOf(d)) problems.push(`${d.name}: ${n} copies, limit ${supplyOf(d)}`); }
  return problems;
}
// Who owns a copy, worked out only from the transaction history (so ownership can be checked).
function ownerFromHistory(copyId) {
  let o = null;
  for (const t of lab.tx) {
    if (t.kind === 'swap') { if ((t.give || []).includes(copyId)) o = t.to; else if ((t.want || []).includes(copyId)) o = t.from; }
    else if ((t.copies || []).includes(copyId)) o = t.kind === 'sell' ? null : t.to;
  }
  return o;
}

// ----- likes, wants and stopping fake popularity -----
function flagged(acc) { const since = econNow() - ECON.antiSpam.flagDays * 864e5; return lab.flags.some(f => f.acc === acc && f.at > since); }
function engage(acc, kind, target, on) {
  const now = econNow(), A = ECON.antiSpam;
  lab.likeLog = lab.likeLog.filter(x => x.at > now - 864e5);
  const recent = lab.likeLog.filter(x => x.acc === acc && x.at > now - 6e5).length;
  if (recent >= A.changesPer10Min) { lab.flags.push({ acc, at: now, why: 'Too many likes or wants in 10 minutes' }); throw new Error('Slow down a little: too many likes in a few minutes.'); }
  const flips = lab.likeLog.filter(x => x.acc === acc && x.kind === kind && x.target === target).length;
  if (flips >= A.togglesPerDay) { if (!lab.flags.some(f => f.acc === acc && f.target === target && f.at > now - 864e5)) lab.flags.push({ acc, at: now, target, why: `Changed the same ${kind} ${flips} times today` }); throw new Error(`You've changed that ${kind} a lot today. Try again tomorrow.`); }
  const store = kind === 'gameLike' ? lab.gameLikes : kind === 'want' ? lab.wants : lab.likes;
  const m = store[target] = store[target] || {};
  if (on && m[acc]) return; if (!on && !m[acc]) return; // a second like does nothing
  if (on) m[acc] = now; else delete m[acc];
  lab.likeLog.push({ acc, kind, target, at: now });
}
// A like or want counts 1, less from a flagged player, and not at all from the card's own creator or a computer player.
function genuine(map, creator) { let n = 0; for (const a in map || {}) { if (!accounts.some(x => x.id === a)) continue; if (!ECON.antiSpam.selfLikes && a === creator) continue; n += flagged(a) ? ECON.antiSpam.flaggedWeight : 1; } return n; }

// ----- popularity and value -----
const median = l => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
function tradesOf(cardId) { // completed swaps that included this card, without repeat trades between the same two players
  const V = ECON.value, since = econNow() - V.tradeDays * 864e5, out = [], last = {};
  for (const t of lab.tx) {
    if (t.kind !== 'swap') continue;
    const has = [...t.give, ...t.want].some(id => lab.copies[id] && lab.copies[id].card === cardId);
    if (!has) continue;
    const pair = [t.from, t.to].sort().join('|');
    if (last[pair] && t.at - last[pair] < V.washDays * 864e5) continue;
    last[pair] = t.at;
    if (t.at > since) out.push(t);
  }
  return out;
}
function cardStats(d, memo) {
  if (memo && memo[d.id]) return memo[d.id];
  const V = ECON.value, P = V.points, creator = creatorOf(d);
  const supply = supplyOf(d), issued = issuedOf(d.id), left = supply - issued;
  const owners = new Set(Object.values(lab.copies).filter(c => c.card === d.id && c.owner).map(c => c.owner)).size;
  const likes = genuine(lab.likes[d.id], creator), wants = genuine(lab.wants[d.id], null);
  const requesters = new Set(lab.offers.filter(o => o.status === 'open' && o.want.some(id => lab.copies[id] && lab.copies[id].card === d.id)).map(o => o.from)).size; // one per player, however many offers
  const trades = tradesOf(d.id);
  const plays = Math.min(V.playCap, (learned.cards[d.id] || {}).bought || 0);
  const past = (lab.hist[d.id] || []).filter(h => h[0] > econNow() - 14 * 864e5 && h[0] < econNow() - 864e5 / 2).map(h => h[1]);
  const historyAvg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
  const now = P.like * likes + P.want * wants + P.owner * owners + P.request * requesters + P.trade * trades.length + P.play * plays;
  const popularity = now + P.history * historyAvg;
  const scarcity = 0.5 / Math.sqrt(supply) + 0.5 * (issued / supply);
  const pressure = Math.min(V.pressureCap, (wants + requesters) / (left + 1));
  const model = V.base + V.scarcityPoints * scarcity + popularity * V.coinsPerPoint * (1 + V.scarcityBoost * scarcity) * (1 + V.pressureBoost * pressure);
  const prices = trades.map(t => (t.prices || {})[d.id]).filter(x => x > 0).slice(-V.market.maxTrades);
  const market = median(prices);
  const w = market == null ? 0 : Math.min(V.market.maxWeight, V.market.weightPerTrade * prices.length);
  const value = Math.max(0, Math.round((1 - w) * model + w * (market || 0)));
  // Rarity: from the permitted supply, one tier rarer once every copy is out. Unrelated to value.
  const T = ECON.rarityTiers;
  let tier = 'common'; for (const [n, k] of ECON.rarityBySupply) if (supply <= n) { tier = k; break; }
  if (left <= 0 && tier !== 'unique') tier = T[Math.min(T.indexOf('unique') - 1, T.indexOf(tier) + ECON.soldOutStep)];
  const h = lab.hist[d.id] || [], weekAgo = h.filter(x => x[0] <= econNow() - 6 * 864e5).pop() || (h.length && h[0][0] <= econNow() - 864e5 ? h[0] : null);
  const s = { id: d.id, cat: cardCat(d), supply, issued, left, rarity: tier, rarityName: ECON.rarityNames[tier], creator, creatorName: accName(creator),
    likes, wants, owners, requests: requesters, trades: trades.length, plays, popularity: Math.round(popularity), scarcity: +scarcity.toFixed(2),
    value, market: market == null ? null : Math.round(market), price: priceOf(d), move: weekAgo && weekAgo[2] > 0 ? Math.round((value - weekAgo[2]) / weekAgo[2] * 100) : null, moveSince: weekAgo ? weekAgo[0] : null };
  if (memo) memo[d.id] = s;
  return s;
}
function allStats() { const memo = {}; for (const d of Object.values(DEFS)) if (collectable(d)) cardStats(d, memo); return memo; }
function snapshot(stats) { // one popularity/value point per card per day, for history and value movement
  const day = Math.floor(econNow() / 864e5) * 864e5;
  for (const s of Object.values(stats)) { const h = lab.hist[s.id] = lab.hist[s.id] || []; const row = [day, s.popularity, s.value]; if (h.length && h[h.length - 1][0] === day) h[h.length - 1] = row; else h.push(row); if (h.length > 45) h.splice(0, h.length - 45); }
}
// Trade prices: what each card in a finished swap cost, measured by what the other side gave (coins plus the value of their cards).
function tradePrices(o, stats) {
  const val = ids => ids.reduce((t, id) => t + (((stats[lab.copies[id].card] || {}).value) || 0), 0);
  const sides = [[o.give, val(o.want) + (o.wantCoins || 0)], [o.want, val(o.give) + (o.coins || 0)]];
  const out = {};
  for (const [ids, paid] of sides) { const tot = val(ids) || ids.length; for (const id of ids) { const c = lab.copies[id].card, share = (val([id]) || 1) / tot; out[c] = Math.round(paid * share); } }
  return out;
}
function gameStats(id, stats) {
  const G = ECON.gameValue, P = G.points, g = lab.gameStats[id] || { plays: 0, players: {} };
  const players = Object.keys(g.players).filter(a => accounts.some(x => x.id === a)).length;
  const repeat = Object.entries(g.players).filter(([a, n]) => n >= 2 && accounts.some(x => x.id === a)).length;
  const creator = HOUSE, likes = genuine(lab.gameLikes[id], creator), rep = creatorRep(creator, stats);
  const popularity = P.like * likes + P.player * players + P.play * g.plays + P.repeat * repeat + P.creator * rep;
  return { id, likes, players, plays: g.plays, repeat, creator, creatorName: accName(creator), creatorRep: Math.round(rep), popularity: Math.round(popularity), value: Math.round(popularity * G.coinsPerPoint) };
}
function creatorRep(creator, stats) {
  const C = ECON.creatorPoints; let r = 0;
  for (const s of Object.values(stats)) if (s.creator === creator) r += C.like * s.likes + C.want * s.wants + C.trade * s.trades;
  if (creator === HOUSE) for (const g in lab.gameLikes) r += C.gameLike * genuine(lab.gameLikes[g], creator);
  return r;
}
const GAMES = [{ id: 'apes', name: 'Apes Together Strong' }];

// ----- accounts and coins -----
function labAccount(a) {
  const acc = accounts.find(x => x.id === a.account);
  if (!acc || !acc.device || acc.device !== String(a.device || '')) throw new Error('Pick your name on this phone first.');
  labStart(acc.id); return acc;
}
function collectionCounts() { // Collection game: every seated player's main deck cards added together
  const out = {};
  for (const p of game.players) if (p.account) for (const c of copiesOf(p.account)) { const d = DEFS[c.card]; if (d && cardCat(d) === 'standard' && !SPECIAL.has(d.id)) out[c.card] = (out[c.card] || 0) + 1; }
  return out;
}
function labGameCoins(winner) {
  let any = false;
  const g = lab.gameStats.apes = lab.gameStats.apes || { plays: 0, players: {} };
  game.players.forEach((p, i) => {
    if (p.bot || !p.account || !accounts.some(x => x.id === p.account)) return;
    labStart(p.account); lab.coins[p.account] += ECON.gameCoins + (winner && game.scores[i].name === winner ? ECON.winCoins : 0);
    g.players[p.account] = (g.players[p.account] || 0) + 1; any = true;
  });
  if (any) { g.plays++; saveLab(); }
}
const ownCopies = (acc, ids) => { const l = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, 20); for (const id of l) if (!lab.copies[id] || lab.copies[id].owner !== acc) throw new Error("One of those cards isn't yours any more."); return l; };
function canSee(viewer, acc) { return viewer === acc || (lab.privacy[acc] || 'everyone') === 'everyone'; } // 'listed' = others only see the cards you list

function suggestions(me, stats) { // swaps where both sides get something they asked for, or close in value
  const mine = copiesOf(me), out = [];
  const dupes = new Set(mine.filter((c, i) => mine.findIndex(x => x.card === c.card) !== i).map(c => c.id));
  for (const other of accounts) {
    if (other.id === me) continue;
    const theirs = copiesOf(other.id).filter(c => canSee(me, other.id) || lab.listings.some(l => l.status === 'open' && l.copy === c.id));
    for (const t of theirs) {
      const iWant = !!(lab.wants[t.card] || {})[me];
      if (!iWant && !lab.listings.some(l => l.status === 'open' && l.copy === t.id)) continue;
      if (mine.some(c => c.card === t.card)) continue;
      let best = null;
      for (const m of mine) {
        const theyWant = !!(lab.wants[m.card] || {})[other.id];
        if (!theyWant && !dupes.has(m.id)) continue;
        if (copiesOf(other.id).some(c => c.card === m.card) && !theyWant) continue;
        const gap = Math.abs(stats[m.card].value - stats[t.card].value);
        const score = (iWant ? 2 : 0) + (theyWant ? 2 : 0) - gap / 50;
        if (!best || score > best.score) best = { give: m.id, get: t.id, with: other.id, withName: other.name, score, why: theyWant && iWant ? 'You each want the other card' : theyWant ? `${other.name} wants your card` : iWant ? 'You want their card' : 'Your spare copy for a listed card' };
      }
      if (best) out.push(best);
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}

function labView(acc) {
  const me = acc.id, stats = allStats();
  snapshot(stats);
  const copy = c => c && { id: c.id, card: c.card, no: c.no, owner: c.owner, ownerName: c.owner ? accName(c.owner) : null, listed: lab.listings.some(l => l.status === 'open' && l.copy === c.id) };
  const offerOut = o => ({ ...o, give: o.give.map(id => copy(lab.copies[id])), want: o.want.map(id => copy(lab.copies[id])), fromName: accName(o.from), toName: accName(o.to) });
  const wantedBy = {}; for (const [card, m] of Object.entries(lab.wants)) { const l = Object.keys(m).filter(a => a !== me && accounts.some(x => x.id === a)); if (l.length) wantedBy[card] = l.map(accName); }
  const people = accounts.filter(x => x.id !== me).map(x => ({ id: x.id, name: x.name, visible: canSee(me, x.id), copies: canSee(me, x.id) ? copiesOf(x.id).map(copy) : null }));
  const creators = [...new Set(Object.values(stats).map(s => s.creator))].map(c => ({ id: c, name: accName(c), cards: Object.values(stats).filter(s => s.creator === c).length,
    likes: Object.values(stats).filter(s => s.creator === c).reduce((t, s) => t + s.likes, 0), reputation: Math.round(creatorRep(c, stats)),
    top: Object.values(stats).filter(s => s.creator === c).sort((a, b) => b.popularity - a.popularity || b.value - a.value).slice(0, 6).map(s => s.id),
    games: c === HOUSE ? GAMES.map(g => g.id) : [] }));
  const owner = isOwnerDevice(acc.device);
  return {
    me, coins: lab.coins[me], owner, stats, privacy: lab.privacy[me] || 'everyone',
    copies: copiesOf(me).map(copy),
    people,
    listings: lab.listings.filter(l => l.status === 'open').map(l => ({ ...l, copy: copy(lab.copies[l.copy]), ownerName: accName(l.owner) })),
    myLikes: Object.keys(lab.likes).filter(k => lab.likes[k][me]), myWants: Object.keys(lab.wants).filter(k => lab.wants[k][me]), myGameLikes: Object.keys(lab.gameLikes).filter(k => lab.gameLikes[k][me]),
    wantedBy,
    offers: lab.offers.filter(o => o.from === me || o.to === me).slice(-60).map(offerOut),
    history: lab.tx.filter(t => t.to === me || t.from === me).slice(-60),
    legacy: lab.swaps.filter(x => x.from === me || x.to === me).slice(-20),
    suggestions: suggestions(me, stats).map(s => ({ ...s, give: copy(lab.copies[s.give]), get: copy(lab.copies[s.get]) })),
    games: GAMES.map(g => ({ ...g, ...gameStats(g.id, stats) })),
    creators,
    econ: { supply: ECON.supply, shopPrice: ECON.shopPrice, pack: ECON.pack, sellBack: ECON.sellBack, value: ECON.value, rarityBySupply: ECON.rarityBySupply, gameValue: ECON.gameValue },
    flags: owner ? lab.flags.slice(-30).map(f => ({ ...f, name: accName(f.acc) })) : [],
  };
}
function copyHistory(id) { return lab.tx.filter(t => (t.copies || []).includes(id) || (t.give || []).includes(id) || (t.want || []).includes(id)).map(t => ({ kind: t.kind, at: t.at, from: t.from ? accName(t.from) : null, to: t.to ? accName(t.to) : null, toId: t.to, fromId: t.from })); }

function labAction(a) {
  labInit();
  const acc = labAccount(a), me = acc.id;
  const other = id => { const o = accounts.find(x => x.id === id && x.id !== me); if (!o) throw new Error('Pick another player.'); labStart(o.id); return o; };
  const done = () => { saveLab(); return labView(acc); };
  switch (a.type) {
    case 'lab': { const v = labView(acc); saveLab(true); return v; } // looking changes nothing, so phones aren't told to reload
    case 'labCopy': { const c = lab.copies[a.id]; if (!c) throw new Error('Card not found.'); return { history: copyHistory(c.id), owner: c.owner ? accName(c.owner) : 'the bank', verified: ownerFromHistory(c.id) === c.owner }; }
    case 'labBuy': {
      const d = DEFS[a.id]; if (!collectable(d)) throw new Error("That card can't be bought.");
      if (bankLeft(d) <= 0) throw new Error(`Sold out: only ${supplyOf(d)} ${d.name} can exist.`);
      if (lab.coins[me] < priceOf(d)) throw new Error(`You need ${priceOf(d)} coins. Win games to earn more.`);
      mint(d.id, me, 'buy'); lab.coins[me] -= priceOf(d); lab.tx[lab.tx.length - 1].coins = priceOf(d);
      return done();
    }
    case 'labPack': {
      if (lab.coins[me] < ECON.pack.price) throw new Error(`A pack costs ${ECON.pack.price} coins.`);
      const got = openPack(me, 'pack'); if (!got.length) throw new Error('Every card has run out.');
      lab.coins[me] -= ECON.pack.price;
      const v = done(); v.opened = got; return v;
    }
    case 'labSell': { // back to the bank for part of its shop price; the copy keeps its number for the next buyer
      const [id] = ownCopies(me, [a.copy]); const c = lab.copies[id], d = DEFS[c.card];
      c.owner = null; afterMove([id]);
      const coins = Math.floor(priceOf(d) * ECON.sellBack); lab.coins[me] += coins;
      tx('sell', { copies: [id], from: me, coins });
      return done();
    }
    case 'labSend': {
      const o = other(a.to), ids = ownCopies(me, a.copies), coins = Math.max(0, Math.round(Number(a.coins) || 0));
      if (!ids.length && !coins) throw new Error('Pick something to send.');
      if (coins > lab.coins[me]) throw new Error("You don't have that many coins.");
      transfer(ids, me, o.id); afterMove(ids); lab.coins[me] -= coins; lab.coins[o.id] += coins;
      tx('gift', { copies: ids, from: me, to: o.id, coins });
      return done();
    }
    case 'labLike': case 'labWant': engage(me, a.type === 'labLike' ? 'like' : 'want', String(a.id), !!a.on); return done();
    case 'labGameLike': if (!GAMES.some(g => g.id === a.id)) throw new Error('Game not found.'); engage(me, 'gameLike', String(a.id), !!a.on); return done();
    case 'labPrivacy': lab.privacy[me] = a.value === 'listed' ? 'listed' : 'everyone'; return done();
    case 'labList': {
      const [id] = ownCopies(me, [a.copy]);
      if (lab.listings.some(l => l.status === 'open' && l.copy === id)) throw new Error('That card is already listed.');
      const looking = (Array.isArray(a.looking) ? a.looking : []).filter(x => collectable(DEFS[x])).slice(0, 5);
      lab.listings.push({ id: newId('l'), copy: id, owner: me, at: econNow(), note: String(a.note || '').slice(0, 80), looking, status: 'open' });
      return done();
    }
    case 'labUnlist': {
      const l = lab.listings.find(x => x.id === a.id && x.status === 'open'); if (!l) throw new Error('That listing has already closed.');
      if (l.owner !== me) throw new Error('Only the person who listed it can cancel it.');
      l.status = 'cancelled'; l.closedAt = econNow(); return done();
    }
    case 'labOffer': {
      const want = [...new Set((Array.isArray(a.want) ? a.want : []).map(String))].slice(0, 20);
      if (!want.length) throw new Error('Pick a card you want.');
      const owners = new Set(want.map(id => lab.copies[id] && lab.copies[id].owner));
      if (owners.size !== 1 || owners.has(null) || owners.has(undefined) || owners.has(me)) throw new Error('Pick cards from one other player.');
      const o = other([...owners][0]);
      const listed = want.every(id => lab.listings.some(l => l.status === 'open' && l.copy === id));
      if (!listed && !canSee(me, o.id)) throw new Error(`${o.name} only swaps cards they've listed.`);
      const give = ownCopies(me, a.give), coins = Math.max(0, Math.round(Number(a.coins) || 0));
      if (!give.length && !coins) throw new Error('Offer at least one card or some coins.');
      if (coins > lab.coins[me]) throw new Error("You don't have that many coins.");
      if (lab.offers.some(x => x.status === 'open' && x.from === me && x.to === o.id && JSON.stringify([...x.give].sort()) === JSON.stringify([...give].sort()) && JSON.stringify([...x.want].sort()) === JSON.stringify([...want].sort()))) throw new Error('You already made that offer.');
      lab.offers.push({ id: newId('o'), from: me, to: o.id, give, want, coins, at: econNow(), status: 'open', note: String(a.note || '').slice(0, 80) });
      return done();
    }
    case 'labAnswer': case 'labCancel': {
      const o = lab.offers.find(x => x.id === a.offer && x.status === 'open');
      if (!o) throw new Error('That offer has already been answered.');
      if (a.type === 'labCancel') { if (o.from !== me) throw new Error('Only the person who made the offer can cancel it.'); o.status = 'cancelled'; o.closedAt = econNow(); return done(); }
      if (o.to !== me) throw new Error('This offer is for someone else.');
      if (!a.yes) { o.status = 'rejected'; o.closedAt = econNow(); return done(); }
      if (!o.give.every(id => lab.copies[id] && lab.copies[id].owner === o.from) || !o.want.every(id => lab.copies[id] && lab.copies[id].owner === me)) { o.status = 'void'; saveLab(); throw new Error('Some of those cards have changed hands, so this offer has closed.'); }
      if ((lab.coins[o.from] || 0) < (o.coins || 0)) throw new Error(`${accName(o.from)} doesn't have the coins any more.`);
      const prices = tradePrices(o, allStats());
      // The existing copies change owner. No new copy is made.
      transfer(o.give, o.from, me); transfer(o.want, me, o.from);
      lab.coins[o.from] -= o.coins || 0; lab.coins[me] += o.coins || 0;
      o.status = 'accepted'; o.closedAt = econNow();
      tx('swap', { from: o.from, to: me, give: o.give, want: o.want, coins: o.coins || 0, offer: o.id, prices });
      afterMove([...o.give, ...o.want], o);
      return done();
    }
    case 'labEdit': { // the owner changes a card's numbers. The release limit can only go down from the category limit.
      if (!isOwnerDevice(a.device)) throw new Error(`Only ${accName(OWNER_ID)}'s phone can change cards.`);
      const d = DEFS[a.id]; if (!d) throw new Error('Card not found.');
      const tweaks = readJson(TWEAKS_PATH, {});
      if (a.reset) delete tweaks[d.id];
      else {
        const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
        const base = d.orig || d, t = {};
        const set = (k, v) => { if (v !== undefined && v !== base[k]) t[k] = v; };
        set('cost', num(a.cost, 0, 20)); set('power', num(a.power, 0, 20)); set('vp', num(a.vp, -5, 20)); set('draw', num(a.draw, 0, 5));
        if (a.limit !== undefined && a.limit !== null && a.limit !== '') {
          const cap = ECON.supply[cardCat(d)], lim = num(a.limit, 1, cap);
          const highest = Math.max(0, ...Object.values(lab.copies).filter(c => c.card === d.id && c.owner).map(c => c.no));
          if (lim < highest) throw new Error(`Copy #${highest} is already in someone's collection, so the limit can't go below ${highest}.`);
          if (lim < cap) t.limit = lim;
        }
        if (base.power === undefined && t.power === 0) delete t.power;
        if (base.draw === undefined && t.draw === 0) delete t.draw;
        if (base.vp === undefined && t.vp === 0) delete t.vp;
        if (Object.keys(t).length) tweaks[d.id] = t; else delete tweaks[d.id];
      }
      fs.writeFileSync(TWEAKS_PATH, JSON.stringify(tweaks, null, 1));
      DEFS = { ...DEFS, ...loadDefs() }; defsVersion++;
      return done();
    }
    case 'labLimits': { // the owner changes the Weakness, Punch and Vulnerability limits (they must stay in order)
      if (!isOwnerDevice(a.device)) throw new Error(`Only ${accName(OWNER_ID)}'s phone can change the limits.`);
      const s = {}; for (const k of ECON.basicOrder) s[k] = Math.round(Number((a.supply || {})[k]));
      checkBasicOrder(s, ECON.basicOrder);
      for (const k of ECON.basicOrder) for (const d of Object.values(DEFS)) if (collectable(d) && cardCat(d) === k) {
        const highest = Math.max(0, ...Object.values(lab.copies).filter(c => c.card === d.id && c.owner).map(c => c.no));
        if (s[k] < highest) throw new Error(`${d.name} copy #${highest} is already in someone's collection, so its limit can't go below ${highest}.`);
      }
      lab.config = { ...(lab.config || {}), supply: s }; ECON = econ();
      return done();
    }
  }
  throw new Error('Under development');
}
labInit();
{ const p = auditLab(); if (p.length) console.error('Card Lab check:', p.join('; ')); }

// ---------- HTTP ----------
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k) out[k] = decodeURIComponent(v.join('='));
  }
  return out;
}
const authed = req => cookies(req).pin === PIN;
function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', d => { size += d.length; if (size > limit) { reject(new Error('Too big')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { reject(new Error('Bad request')); } });
  });
}
const loginTries = new Map(); // wrong PIN guesses per phone, so nobody can try every PIN
const PAGES = { '/': 'index.html', '/index.html': 'index.html', '/maker': 'maker.html', '/maker.html': 'maker.html', '/phone': 'phone.html', '/phone.html': 'phone.html', '/apes.html': 'apes.html', '/phone-studio.html': 'phone-studio.html' };
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // Apes Together Strong as its own installable app: the same game page with its own name and icon.
    if (req.method === 'GET' && p === '/apes') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8').replace('href="/manifest.webmanifest"', 'href="/apes.webmanifest"').replace('href="/icon.svg"', 'href="/apes-icon.svg"').replace('<title>Deck Builder</title>', '<title>Apes Together Strong</title>'), 'text/html; charset=utf-8');
    if (req.method === 'GET' && p === '/apes.webmanifest') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'apes.webmanifest')), 'application/manifest+json');
    if (req.method === 'GET' && p === '/apes-icon.svg') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'apes-icon.svg')), 'image/svg+xml');
    if (req.method === 'GET' && PAGES[p]) return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', PAGES[p])), 'text/html; charset=utf-8');
    if (req.method === 'POST' && p === '/api/login') {
      const ip = req.socket.remoteAddress || '';
      const tries = loginTries.get(ip) || { n: 0, until: 0 };
      if (tries.until > Date.now()) return send(res, 429, { error: 'Too many wrong PINs. Wait a minute, then try again.' });
      const b = await readBody(req, 4 * 1024);
      if (String(b.pin).trim() !== PIN) {
        tries.n++; if (tries.n >= 8) { tries.n = 0; tries.until = Date.now() + 60 * 1000; }
        loginTries.set(ip, tries);
        return send(res, 401, { error: 'Wrong PIN. It is shown in the black window on the host computer.' });
      }
      loginTries.delete(ip);
      res.setHeader('Set-Cookie', `pin=${PIN}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET' && p === '/manifest.webmanifest') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'manifest.webmanifest')), 'application/manifest+json');
    if (req.method === 'GET' && p === '/phone.webmanifest') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'phone.webmanifest')), 'application/manifest+json');
    if (req.method === 'GET' && p === '/icon.svg') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'icon.svg')), 'image/svg+xml');
    if (req.method === 'GET' && p === '/join') {
      const code = url.searchParams.get('code') || '';
      const t = invites.get(code);
      invites.delete(code); // one use only
      if (!t || t < Date.now()) return send(res, 403, '<meta name="viewport" content="width=device-width"><body style="background:#000;color:#fff;font:18px sans-serif;padding:24px">This invite has expired or was already used. Ask for a new QR code.</body>', 'text/html; charset=utf-8');
      res.writeHead(302, { 'Set-Cookie': `pin=${PIN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`, Location: '/', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (!authed(req)) return send(res, 401, { error: 'PIN needed' });
    if (req.method === 'GET' && p === '/qrcode.js') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'qrcode.js')), 'text/javascript; charset=utf-8');
    if (req.method === 'GET' && (p === '/artkit.js' || p === '/creator.js' || p === '/sound.js' || p === '/sound-studio.js')) return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', p.slice(1))), 'text/javascript; charset=utf-8');

    if (req.method === 'GET' && p.startsWith('/cards/images/')) {
      const file = path.join(IMAGES_DIR, path.basename(p));
      const ext = path.extname(file).toLowerCase();
      if (!MIME[ext] || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
      res.writeHead(200, { 'Content-Type': MIME[ext], 'Cache-Control': 'max-age=86400' });
      return fs.createReadStream(file).pipe(res);
    }
    if (req.method === 'GET' && p.startsWith('/cards/art/')) {
      const file = path.join(CARDS_DIR, 'art', path.basename(p));
      if (path.extname(file) !== '.svg' || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=3600' });
      return fs.createReadStream(file).pipe(res);
    }
    if (req.method === 'GET' && p === '/api/cards') return send(res, 200, { version: defsVersion, cards: DEFS });
    if (req.method === 'GET' && p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      const client = { res, token: url.searchParams.get('token') || '' };
      clients.add(client);
      req.on('close', () => { clients.delete(client); broadcast(); });
      broadcast();
      return;
    }
    if (req.method === 'POST' && p === '/api/action') {
      const b = await readBody(req, 64 * 1024);
      try {
        const out = act(String(b.token || ''), b);
        // An invite link should use the address this phone already reached the laptop on, since that one works.
        if (b.type === 'invite' && !isLocalHost(req.headers.host)) out.base = 'http://' + req.headers.host;
        broadcast();
        return send(res, 200, { ok: true, ...out });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (req.method === 'GET' && p === '/api/effects') return send(res, 200, { effects: EFFECTS });
    if (req.method === 'GET' && p === '/api/photos') {
      if (!isOwnerDevice(url.searchParams.get('device'))) return send(res, 403, { error: 'Only the owner can see uploaded photos.' });
      let files = []; try { files = fs.readdirSync(IMAGES_DIR).filter(f => MIME[path.extname(f).toLowerCase()] && !/-art\./.test(f)); } catch {}
      files = files.map(f => ({ f, t: fs.statSync(path.join(IMAGES_DIR, f)).mtimeMs })).sort((x, y) => y.t - x.t).map(x => x.f);
      return send(res, 200, { photos: files.map(f => '/cards/images/' + encodeURIComponent(f)) });
    }
    if (req.method === 'POST' && p === '/api/cards') {
      const b = await readBody(req);
      if (!isOwnerDevice(b.device)) return send(res, 403, { error: 'Only the owner can make cards.' });
      const card = saveCustomCard(b);
      broadcast();
      return send(res, 200, { ok: true, card });
    }
    if (req.method === 'POST' && p === '/api/cards/delete') {
      const b = await readBody(req, 64 * 1024);
      if (!isOwnerDevice(b.device)) return send(res, 403, { error: 'Only the owner can delete cards.' });
      deleteCustomCard(String(b.id));
      broadcast();
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

// ---------- finding the address phones should use ----------
const isLocalHost = h => /^(localhost|127\.|\[::1\])/i.test(String(h || ''));
// Adapters that phones on your wifi can never reach: VPNs (Tailscale, ZeroTier...), virtual machines, WSL, Docker, Bluetooth.
const VIRTUAL = /tailscale|zerotier|hamachi|wireguard|vpn|vethernet|hyper-v|wsl|virtualbox|vmware|vbox|docker|loopback|bluetooth|npcap|tap-|tun/i;
function ipKind(ip) {
  const [a, b] = ip.split('.').map(Number);
  if (a === 169 && b === 254) return 'none'; // no network yet (Windows makes this up when wifi has no address)
  if (a === 100 && b >= 64 && b <= 127) return 'vpn'; // 100.64.x.x - 100.127.x.x is what Tailscale and phone carriers use
  if (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) return 'lan';
  return 'other';
}
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal) continue;
      const kind = VIRTUAL.test(name) ? 'vpn' : ipKind(a.address);
      if (kind === 'lan' || kind === 'other') out.push({ ip: a.address, name, wifi: /wi-?fi|wlan|wireless/i.test(name), lan: kind === 'lan' });
    }
  // Wi-Fi first, then private home addresses.
  return out.sort((x, y) => (y.wifi - x.wifi) || (y.lan - x.lan));
}
// Ask the computer which address it would use to reach the outside world. Sends nothing, works with no internet
// as long as the wifi or hotspot has a router. Gives the address that is on the same network as the phones.
function routeAddress() {
  return new Promise(ok => {
    const s = dgram.createSocket('udp4');
    const done = ip => { try { s.close(); } catch {} ok(ip); };
    s.on('error', () => done(null));
    try { s.connect(53, '1.1.1.1', () => { try { done(s.address().address); } catch { done(null); } }); } catch { done(null); }
    setTimeout(() => done(null), 500);
  });
}
async function bestAddresses() {
  const list = lanAddresses();
  const r = await routeAddress();
  const i = list.findIndex(x => x.ip === r);
  if (i > 0) list.unshift(list.splice(i, 1)[0]);
  return list.map(x => x.ip);
}
// Draw a QR code in the black window. Light squares are printed, so it scans on a black background.
function terminalQR(text) {
  try {
    const qrcode = require(path.join(ROOT, 'public', 'qrcode.js'));
    const q = qrcode(0, 'L'); q.addData(text); q.make();
    const n = q.getModuleCount(), m = 3;
    const light = (r, c) => r < 0 || c < 0 || r >= n || c >= n || !q.isDark(r, c);
    const rows = [];
    for (let r = -m; r < n + m; r += 2) {
      let line = '      ';
      for (let c = -m; c < n + m; c++) {
        const top = light(r, c), bottom = r + 1 < n + m && light(r + 1, c);
        line += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' ';
      }
      rows.push(line);
    }
    return rows.join('\n');
  } catch { return ''; }
}

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n  The game is already running in another window (port ${PORT} is in use).`);
    console.error('  Look for the other black "Deck Builder" window on the taskbar and use that one,');
    console.error('  or close it and start this one again.\n');
  } else console.error('\n  Could not start the game:', e.message, '\n');
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', async () => {
  const ips = await bestAddresses();
  INVITE_BASE = ips.length ? `http://${ips[0]}:${PORT}` : null;
  console.log('');
  console.log('  ==============================================');
  console.log('   DECK BUILDER is running');
  console.log('  ==============================================');
  console.log('');
  if (INVITE_BASE) {
    console.log('   On both phones (same wifi or hotspot as this laptop), open Chrome and go to:');
    console.log('');
    console.log(`        ${INVITE_BASE}`);
    console.log('');
    console.log('   Or scan this with the phone camera:');
    console.log('');
    console.log(terminalQR(INVITE_BASE));
    console.log('');
    if (ips.length > 1) console.log(`   Only if that address does not load, try: ${ips.slice(1).map(ip => `http://${ip}:${PORT}`).join('  or  ')}`);
  } else {
    console.log('   This laptop is not on a wifi or hotspot yet.');
    console.log('   Connect it to the same wifi (or phone hotspot) as the phones, then close this window and start again.');
  }
  console.log(`   On this laptop itself:  http://localhost:${PORT}`);
  console.log('');
  console.log(`   PIN:  ${PIN}`);
  console.log('');
  console.log('   Keep this window open while you play. Close it to stop the game.');
  console.log('');
});
