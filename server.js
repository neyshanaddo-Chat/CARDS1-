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
const zlib = require('zlib');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;
const CARDS_DIR = path.join(ROOT, 'cards');
const IMAGES_DIR = path.join(CARDS_DIR, 'images');
const BASE_CARDS = path.join(CARDS_DIR, 'cards.json');
const CUSTOM_CARDS = path.join(CARDS_DIR, 'my-cards.json');
const CONFIG_PATH = path.join(ROOT, 'config.json');
const SAVE_PATH = path.join(ROOT, 'saved-game.json');

fs.mkdirSync(IMAGES_DIR, { recursive: true });
// Classic card games (Crazy Eights, Gin Rummy, Blackjack). The phone version gets this file built in instead.
const CLASSIC = require('./classic-games.js');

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
function loadDefs() {
  const base = readJson(BASE_CARDS, []);
  const custom = readJson(CUSTOM_CARDS, []).map(c => ({ ...c, custom: true }));
  const tweaks = readJson(TWEAKS_PATH, {});
  const map = {};
  for (const c of [...base, ...custom]) map[c.id] = c;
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
  game.collection = game.deckMode === 'collection' ? collectionCounts(all) : null;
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

// ---------- classic card games ----------
const isClassic = () => !!(game.kind && CLASSIC.GAMES[game.kind]);
const keepSetup = () => ({ kind: game.kind, classicOpts: game.classicOpts });
function classicSync() {
  const c = game.classic;
  for (const line of CLASSIC.takeNews(c)) log(line);
  if (c.turn !== game.turn) { game.turn = c.turn; game.turnNumber = (game.turnNumber || 1) + 1; }
  if (c.over && game.phase === 'playing') {
    game.phase = 'over';
    const w = c.over.winner;
    game.result = { reason: c.over.reason, winner: w >= 0 ? game.players[w].name : null };
    log(`Game over. ${w >= 0 ? game.players[w].name + ' wins!' : "It's a tie!"}`);
  }
}
function classicStart() {
  game.classic = CLASSIC.start(game.kind, game.players.map(p => p.name), { ...(game.classicOpts || {}), level: (game.classicOpts && game.classicOpts.level) || 'medium' });
  game.phase = 'playing'; game.result = null; game.turn = game.classic.turn; game.turnNumber = 1; game.startedAt = Date.now();
  game.gameId = crypto.randomBytes(6).toString('hex');
  log(`${CLASSIC.GAMES[game.kind].name} starts!`);
  classicSync();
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
    kind: isClassic() ? game.kind : 'apes',
    classicOpts: game.classicOpts || {},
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
  if (isClassic()) {
    if (!game.classic) return v;
    return Object.assign(v, { turn: game.turn, turnNumber: game.turnNumber, gameId: game.kind === 'blackjack' ? null : game.gameId, result: game.result || null, classic: CLASSIC.view(game.classic, seat) });
  }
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
  if (isClassic()) { // classic games: one move at a time, slow enough to watch
    const reveal = game.turnNumber <= 2 && game.startedAt ? Math.max(0, game.startedAt + 4500 - Date.now()) : 0;
    botTimer = setTimeout(() => { botTimer = null; try { const a = CLASSIC.bot(game.classic, game.players.indexOf(b)); if (a) actInner(b.token, a); } catch (e) { console.error('Bot:', e.message); } broadcast(); scheduleBot(); }, Math.max(1100, reveal));
    return;
  }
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
        game.kind = CLASSIC.GAMES[a.kind] ? a.kind : undefined;
        if (a.classicOpts && typeof a.classicOpts === 'object') game.classicOpts = { level: ['easy', 'medium', 'hard'].includes(a.classicOpts.level) ? a.classicOpts.level : 'medium', target: [50, 100, 150].includes(Number(a.classicOpts.target)) ? Number(a.classicOpts.target) : 100, hands: [5, 10, 20].includes(Number(a.classicOpts.hands)) ? Number(a.classicOpts.hands) : 10 };
        else game.classicOpts = undefined;
        if (['pack', 'custom', 'collection'].includes(a.deckMode)) game.deckMode = a.deckMode;
        if (a.botMode === 'agent' || a.botMode === 'simple') game.botMode = a.botMode;
        if (['easy', 'medium', 'hard'].includes(a.botLevel)) game.botLevel = a.botLevel;
      }
      const t = crypto.randomBytes(12).toString('hex');
      game.players.push({ name, token: t, account: acc ? acc.id : null });
      log(`${name} sits down.`);
      if (a.solo) { game.players.push({ name: isClassic() ? 'Computer' : botName(), token: 'bot-' + crypto.randomBytes(8).toString('hex'), bot: true }); log('The computer sits down.'); }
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
      if (a.count && DEFS[a.count.id]) { game.counts = game.counts || {}; game.counts[a.count.id] = Math.min(40, Math.max(0, Math.round(Number(a.count.n) || 0))); }
      if (a.resetCounts) game.counts = {};
      if (['easy', 'medium', 'hard'].includes(a.botLevel)) game.botLevel = a.botLevel;
      if (a.botMode === 'agent' || a.botMode === 'simple') game.botMode = a.botMode;
      if (a.classicOpts && typeof a.classicOpts === 'object') { const o = game.classicOpts = { ...(game.classicOpts || {}) }; const k = a.classicOpts;
        if (['easy', 'medium', 'hard'].includes(k.level)) o.level = k.level; if ([50, 100, 150].includes(Number(k.target))) o.target = Number(k.target); if ([5, 10, 20].includes(Number(k.hands))) o.hands = Number(k.hands); }
      { const b = game.players.find(x => x.bot); if (b) b.name = isClassic() ? 'Computer' : botName(); }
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
      if (isClassic()) { classicStart(); return {}; }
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
      game = { ...freshGame(game.players), ...keepSetup(), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount, deckMode: game.deckMode, counts: game.counts, botMode: game.botMode, botLevel: game.botLevel, solo: game.solo };
      return {};
    case 'leave':
      if (game.phase === 'playing') throw new Error('Quit the game first.');
      if (game.solo) game = { ...freshGame(), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount, deckMode: game.deckMode, counts: game.counts };
      else { game.players.splice(seat, 1); log(`${me.name} leaves.`); }
      return {};
  }
  if (game.phase !== 'playing') throw new Error('The game is not running.');
  if (isClassic()) { CLASSIC.act(game.classic, seat, a); classicSync(); return {}; }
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
    design: c.design && typeof c.design === 'object' ? JSON.parse(JSON.stringify(c.design).slice(0, 2000)) : null,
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

// ---------- Card Lab: coins, a card collection, rarity limits, sending and swapping ----------
// Rarity sets the price and how many copies may exist across everyone's collections (0 = no limit).
const RARITY = { common: { limit: 0, price: 10 }, rare: { limit: 10, price: 30 }, epic: { limit: 4, price: 60 }, legendary: { limit: 1, price: 120 } };
const LAB_PATH = path.join(path.dirname(SAVE_PATH), 'lab.json');
const START_COINS = 100, GAME_COINS = 15, WIN_COINS = 10;
let lab = readJson(LAB_PATH, null) || { coins: {}, owned: {}, swaps: [], n: 0 };
function saveLab() { lab.n = (lab.n || 0) + 1; try { fs.writeFileSync(LAB_PATH, JSON.stringify(lab)); } catch (e) { console.error('Could not save Card Lab:', e.message); } }
const rarityOf = d => RARITY[d.rarity] ? d.rarity : 'common';
const limitOf = d => d.limit !== undefined && d.limit !== null && d.limit !== '' ? Math.max(0, Number(d.limit) || 0) : RARITY[rarityOf(d)].limit;
const priceOf = d => RARITY[rarityOf(d)].price;
const collectable = d => d && !d.deleted && !d.placeholder && !NOT_MAIN.has(d.type) && !SPECIAL.has(d.id) && !['Starter', 'Weakness'].includes(d.type);
function labStart(id) { // first visit: 100 coins and one copy of every common card
  if (lab.coins[id] !== undefined) return;
  lab.coins[id] = START_COINS; lab.owned[id] = {};
  for (const d of Object.values(DEFS)) if (collectable(d) && rarityOf(d) === 'common') lab.owned[id][d.id] = 1;
}
function inStock(id) { let n = 0; for (const a in lab.owned) n += lab.owned[a][id] || 0; return n; }
function labAccount(a) {
  const acc = accounts.find(x => x.id === a.account);
  if (!acc || !acc.device || acc.device !== String(a.device || '')) throw new Error('Pick your name on this phone first.');
  labStart(acc.id); return acc;
}
function cardList(x) { // {cardId: n} from the client, checked
  const out = {};
  for (const [id, n] of Object.entries(x && typeof x === 'object' ? x : {}).slice(0, 30)) { const k = Math.min(99, Math.max(0, Math.round(Number(n) || 0))); if (k && collectable(DEFS[id])) out[id] = k; }
  return out;
}
const hasAll = (acc, list) => Object.entries(list).every(([id, n]) => (lab.owned[acc][id] || 0) >= n);
function moveCards(from, to, list) { for (const [id, n] of Object.entries(list)) { lab.owned[from][id] -= n; if (!lab.owned[from][id]) delete lab.owned[from][id]; lab.owned[to][id] = (lab.owned[to][id] || 0) + n; } }
const listText = l => Object.entries(l).map(([id, n]) => `${n} × ${def(id).name}`).join(', ') || 'nothing';
function collectionCounts(all) { // Collection game: every seated player's cards added together
  const out = {};
  for (const p of game.players) if (p.account && lab.owned[p.account]) for (const [id, n] of Object.entries(lab.owned[p.account])) out[id] = (out[id] || 0) + n;
  return out;
}
function labGameCoins(winner) {
  let any = false;
  game.players.forEach((p, i) => { if (p.bot || !p.account || !accounts.some(x => x.id === p.account)) return; labStart(p.account); lab.coins[p.account] += GAME_COINS + (winner && game.scores[i].name === winner ? WIN_COINS : 0); any = true; });
  if (any) saveLab();
}
function labView(acc) {
  const mine = x => x.from === acc.id || x.to === acc.id;
  const stock = {}; for (const d of Object.values(DEFS)) if (collectable(d)) stock[d.id] = inStock(d.id);
  return {
    me: acc.id, coins: lab.coins[acc.id], owned: lab.owned[acc.id], stock, rarity: RARITY,
    people: accounts.filter(x => x.id !== acc.id).map(x => ({ id: x.id, name: x.name, owned: lab.owned[x.id] || null })),
    swaps: lab.swaps.filter(mine).slice(-30), owner: isOwnerDevice(acc.device),
  };
}
function labAction(a) {
  const acc = labAccount(a);
  const me = acc.id;
  const other = () => { const o = accounts.find(x => x.id === a.to && x.id !== me); if (!o) throw new Error('Pick who to send to.'); labStart(o.id); return o; };
  switch (a.type) {
    case 'lab': return labView(acc);
    case 'labBuy': {
      const d = DEFS[a.id]; if (!collectable(d)) throw new Error("That card can't be bought.");
      const lim = limitOf(d); if (lim && inStock(d.id) >= lim) throw new Error(`Sold out: only ${lim} ${d.name} can exist.`);
      if (lab.coins[me] < priceOf(d)) throw new Error(`You need ${priceOf(d)} coins. Win games to earn more.`);
      lab.coins[me] -= priceOf(d); lab.owned[me][d.id] = (lab.owned[me][d.id] || 0) + 1; saveLab(); return labView(acc);
    }
    case 'labSell': { // sell back for half price, which frees a copy for limited cards
      const d = DEFS[a.id]; if (!collectable(d) || !(lab.owned[me][d.id] > 0)) throw new Error("You don't have that card.");
      lab.owned[me][d.id]--; if (!lab.owned[me][d.id]) delete lab.owned[me][d.id]; lab.coins[me] += Math.floor(priceOf(d) / 2); saveLab(); return labView(acc);
    }
    case 'labSend': {
      const o = other(), list = cardList(a.cards), coins = Math.max(0, Math.round(Number(a.coins) || 0));
      if (!Object.keys(list).length && !coins) throw new Error('Pick something to send.');
      if (!hasAll(me, list)) throw new Error("You don't have all of those cards.");
      if (coins > lab.coins[me]) throw new Error("You don't have that many coins.");
      moveCards(me, o.id, list); lab.coins[me] -= coins; lab.coins[o.id] += coins;
      lab.swaps.push({ id: crypto.randomBytes(4).toString('hex'), kind: 'gift', from: me, to: o.id, give: list, coins, at: Date.now(), status: 'done' });
      saveLab(); return labView(acc);
    }
    case 'labOffer': {
      const o = other(), give = cardList(a.give), want = cardList(a.want);
      if (!Object.keys(give).length || !Object.keys(want).length) throw new Error('Pick a card to give and a card you want.');
      if (!hasAll(me, give)) throw new Error("You don't have all the cards you're offering.");
      if (!hasAll(o.id, want)) throw new Error(`${o.name} doesn't have all the cards you asked for.`);
      lab.swaps.push({ id: crypto.randomBytes(4).toString('hex'), kind: 'swap', from: me, to: o.id, give, want, at: Date.now(), status: 'open' });
      if (lab.swaps.length > 200) lab.swaps.splice(0, lab.swaps.length - 200);
      saveLab(); return labView(acc);
    }
    case 'labAnswer': case 'labCancel': {
      const w = lab.swaps.find(x => x.id === a.swap && x.status === 'open');
      if (!w) throw new Error('That swap has already been answered.');
      if (a.type === 'labCancel') { if (w.from !== me) throw new Error('Only the person who offered it can cancel.'); w.status = 'cancelled'; saveLab(); return labView(acc); }
      if (w.to !== me) throw new Error('This swap is for someone else.');
      if (a.yes) {
        if (!hasAll(w.from, w.give)) throw new Error(`${accounts.find(x => x.id === w.from)?.name || 'They'} no longer has those cards.`);
        if (!hasAll(me, w.want)) throw new Error("You no longer have the cards they asked for.");
        moveCards(w.from, me, w.give); moveCards(me, w.from, w.want); w.status = 'done';
      } else w.status = 'declined';
      saveLab(); return labView(acc);
    }
    case 'labEdit': { // change a card's numbers (owner's phone only)
      if (!isOwnerDevice(a.device)) throw new Error(`Only ${accounts.find(x => x.id === OWNER_ID)?.name || 'the owner'}'s phone can change cards.`);
      const d = DEFS[a.id]; if (!d) throw new Error('Card not found.');
      const tweaks = readJson(TWEAKS_PATH, {});
      if (a.reset) delete tweaks[d.id];
      else {
        const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));
        const base = d.orig || d, t = {};
        const set = (k, v) => { if (v !== undefined && v !== base[k]) t[k] = v; };
        set('cost', num(a.cost, 0, 20)); set('power', num(a.power, 0, 20)); set('vp', num(a.vp, -5, 20)); set('draw', num(a.draw, 0, 5));
        if (RARITY[a.rarity] && a.rarity !== (base.rarity || 'common')) t.rarity = a.rarity;
        if (a.limit !== undefined && a.limit !== null && a.limit !== '') t.limit = num(a.limit, 0, 99);
        if (base.power === undefined && t.power === 0) delete t.power;
        if (base.draw === undefined && t.draw === 0) delete t.draw;
        if (base.vp === undefined && t.vp === 0) delete t.vp;
        if (Object.keys(t).length) tweaks[d.id] = t; else delete tweaks[d.id];
      }
      fs.writeFileSync(TWEAKS_PATH, JSON.stringify(tweaks, null, 1));
      DEFS = { ...DEFS, ...loadDefs() }; defsVersion++; saveLab();
      return labView(acc);
    }
  }
  throw new Error('Under development');
}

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
// Pages are big (the phone version is several MB), so send them gzipped: phones load them much faster over wifi.
const gzCache = new Map();
function gzip(buf) {
  const key = crypto.createHash('md5').update(buf).digest('hex');
  let z = gzCache.get(key);
  if (!z) { z = zlib.gzipSync(buf, { level: 6 }); gzCache.set(key, z); if (gzCache.size > 24) gzCache.delete(gzCache.keys().next().value); }
  return z;
}
function send(res, code, body, type = 'application/json') {
  let out = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-store' };
  const accepts = res.req && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '');
  if (accepts && out.length > 2048) { out = gzip(Buffer.isBuffer(out) ? out : Buffer.from(out)); headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; }
  res.writeHead(code, headers);
  res.end(out);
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
    if (req.method === 'GET' && p === '/classic-ui.js') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'classic-ui.js')), 'text/javascript; charset=utf-8'); // screens only, no secrets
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
