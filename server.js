// Home Deck Builder: a private two-player deck building game for your home wifi.
// No installs needed beyond Node.js. Run:  node server.js
const http = require('http');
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
function loadDefs() {
  const base = readJson(BASE_CARDS, []);
  const custom = readJson(CUSTOM_CARDS, []).map(c => ({ ...c, custom: true }));
  const map = {};
  for (const c of [...base, ...custom]) map[c.id] = c;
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
    players: players.map(p => ({ name: p.name, token: p.token, character: p.character || null })),
    usePlaceholders: true,
    bossCount: 8,
    log: [],
  };
}
let game = readJson(SAVE_PATH, null) || freshGame();
function save() {
  try { fs.writeFileSync(SAVE_PATH + '.tmp', JSON.stringify(game)); fs.renameSync(SAVE_PATH + '.tmp', SAVE_PATH); } catch (e) { console.error('Could not save game:', e.message); }
}
function log(msg) {
  game.log.push(msg);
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

function startGame() {
  DEFS = loadDefs();
  const all = Object.values(DEFS).filter(d => !d.deleted);
  const mine = all.filter(d => d.custom);
  let mainDefs = all.filter(d => !NOT_MAIN.has(d.type) && !SPECIAL.has(d.id) && (game.usePlaceholders || d.custom));
  let bossDefs = all.filter(d => d.type === 'Boss' && (game.usePlaceholders || d.custom));

  const mainDeck = [];
  for (const d of mainDefs) for (let i = 0; i < Math.max(1, Number(d.count) || 1); i++) mainDeck.push(inst(d.id));
  if (mainDeck.length < 15) {
    // Not enough of your own cards yet: top up with placeholders.
    for (const d of all.filter(d => !NOT_MAIN.has(d.type) && !SPECIAL.has(d.id) && !d.custom))
      for (let i = 0; i < Math.max(1, Number(d.count) || 1); i++) mainDeck.push(inst(d.id));
    log('Not enough of your own cards for a full deck, so placeholder cards were mixed in.');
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
  game.kickLeft = 16;
  game.woundsLeft = 20;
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
    for (let i = 0; i < 7; i++) deck.push(inst(STARTER_POWER));
    for (let i = 0; i < 3; i++) deck.push(inst(STARTER_BLANK));
    const np = { name: p.name, token: p.token, character: p.character, deck: shuffle(deck), hand: [], discard: [], played: [], power: 0, removals: 0, fx: newFx() };
    draw(np, 5);
    return np;
  });
  game.turn = crypto.randomInt(0, 2);
  game.turnNumber = 1;
  log(`New game! ${game.players[game.turn].name} goes first.`);
  log(`First Super-Villain: ${def(game.bosses[0].id).name}.`);
}

function newFx() { return { villains: [], gear: 0, abilityUsed: false, galeUsed: false, drawOnRemove: 0, offers: [] }; }
const charOf = p => p.character;
const charName = p => (p.character ? def(p.character).name : p.name);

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

function giveWounds(target, n, source) {
  const blocker = target.hand.find(c => def(c.id).defense);
  if (blocker) {
    log(`${target.name} blocks ${source} with ${def(blocker.id).name}.`);
    if (charOf(target) === 'gilded-ace') { draw(target, 1); log(`${target.name}'s Gilded Ace draws a card for dodging the attack.`); }
    return;
  }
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
      const c = p.discard.splice(j, 1)[0]; p.deck.push(c); log(`${p.name} puts ${def(c.id).name} on top of their deck.`);
    }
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
    else if (o.kind === 'destroyHand' && p.hand.length) answerOffer(p, o.id, p.hand[cheapestIdx(p.hand)].uid);
    else if (o.fallback) answerOffer(p, o.id, 'none');
    else p.fx.offers.shift();
  }
}

// ---------- Super-Villain first appearance attacks ----------
function appearAttack(b) {
  const kind = b.appear || (b.attack ? 'weakness' : null);
  if (!kind) return;
  const victims = game.players.filter(pl => {
    const blocker = pl.hand.find(c => def(c.id).defense);
    if (blocker) {
      log(`${pl.name} blocks ${b.name}'s attack with ${def(blocker.id).name}.`);
      if (charOf(pl) === 'gilded-ace') { draw(pl, 1); log(`${pl.name}'s Gilded Ace draws a card for dodging the attack.`); }
      return false;
    }
    return true;
  });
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
  if (d.destroyHand && p.hand.length) offer(p, { kind: 'destroyHand', source: d.name });
  if (d.ongoing) { p.played.pop(); (p.ongoing = p.ongoing || []).push(c); log(`${d.name} stays in front of ${p.name} for the rest of the game.`); }
  if (d.fromDiscard) offer(p, { kind: 'fromDiscard', source: d.name, max: d.fromDiscard, fallback: 3 });
  if (d.typeSweep) offer(p, { kind: 'typeSweep', source: d.name, fallback: 3 });
  if (d.replay) offer(p, { kind: 'replay', source: d.name, fallback: 3, self: c.uid });
  if (d.lineupGear) offer(p, { kind: 'lineupGear', source: d.name, fallback: 3 });
  if (d.discardToTop && p.discard.length) offer(p, { kind: 'discardToTop', source: d.name });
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
  const ch = charOf(p);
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

function buy(p, from, uid) {
  let card, cost;
  if (from === 'lineup') {
    const i = game.lineup.findIndex(c => c.uid === uid);
    if (i < 0) throw new Error('That card is no longer in the line-up.');
    card = game.lineup[i]; cost = Number(def(card.id).cost) || 0;
    if (p.power < cost) throw new Error(`You need ${cost} power.`);
    game.lineup.splice(i, 1);
  } else if (from === 'kick') {
    if (game.kickLeft <= 0) throw new Error('No Haymakers left.');
    cost = Number(def(KICK).cost) || 3;
    if (p.power < cost) throw new Error(`You need ${cost} power.`);
    game.kickLeft--; card = inst(KICK);
  } else if (from === 'boss') {
    if (!game.bosses.length) throw new Error('No Super-Villain left.');
    card = game.bosses[0]; cost = Number(def(card.id).cost) || 0;
    if (p.power < cost) throw new Error(`You need ${cost} power to defeat this Super-Villain.`);
    game.bosses.shift();
  } else throw new Error('Unknown pile.');
  p.power -= cost;
  p.discard.push(card);
  log(from === 'boss' ? `${p.name} DEFEATS ${def(card.id).name}!` : `${p.name} buys ${def(card.id).name}.`);
  if (from === 'boss') {
    if (game.bosses.length) {
      const nb = def(game.bosses[0].id);
      log(`A new Super-Villain appears: ${nb.name}!`);
      appearAttack(nb);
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
  p.discard.push(...p.played, ...p.hand);
  p.played = []; p.hand = []; p.power = 0; p.removals = 0; p.fx = newFx();
  draw(p, 5);
  while (game.lineup.length < 5 && game.mainDeck.length) game.lineup.push(game.mainDeck.pop());
  log(`${p.name} ends their turn.`);
  if (game.endPending || game.lineup.length < 5) return finishGame(game.lineup.length < 5 ? 'The main deck ran out.' : 'All Super-Villains are defeated.');
  game.turn = 1 - game.turn;
  game.turnNumber++;
  startOfTurn(game.players[game.turn]);
}

function startOfTurn(p) {
  const n = (p.ongoing || []).reduce((s, c) => s + (Number(def(c.id).power) || 0), 0);
  if (n) { p.power += n; log(`${p.name} starts with +${n} power from cards in front of them.`); }
}
function ownedCards(p) { return [...p.deck, ...p.hand, ...p.discard, ...p.played, ...(p.ongoing || [])]; }
function finishGame(reason) {
  game.phase = 'over';
  game.scores = game.players.map(p => {
    const cards = ownedCards(p);
    const vp = cards.reduce((s, c) => s + (Number(def(c.id).vp) || 0), 0);
    const bosses = cards.filter(c => def(c.id).type === 'Boss').length;
    return { name: p.name, vp, bosses, cards: cards.length };
  });
  const [a, b] = game.scores;
  const winner = a.vp === b.vp ? null : (a.vp > b.vp ? a.name : b.name);
  game.result = { reason, winner };
  log(`Game over. ${reason} ${winner ? winner + ' wins!' : "It's a tie!"}`);
}

// ---------- what each player is allowed to see ----------
function viewFor(token) {
  const seat = game.players.findIndex(p => p.token === token);
  const v = {
    phase: game.phase,
    seat,
    usePlaceholders: game.usePlaceholders,
    bossCount: game.bossCount,
    log: game.log.slice(-40),
    defsVersion: defsVersion,
    players: game.players.map((p, i) => ({
      name: p.name,
      online: [...clients].some(c => c.token === p.token),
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
    lineup: game.lineup,
    boss: game.bosses[0] || null,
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

// ---------- actions ----------
function act(token, a) {
  const seat = game.players.findIndex(p => p.token === token);
  const me = game.players[seat];
  switch (a.type) {
    case 'join': {
      if (me) return { token };
      const name = String(a.name || '').trim().slice(0, 20) || 'Player';
      if (game.players.length >= 2) throw new Error('Two players are already seated. Ask the host to open the menu and choose "Clear seats".');
      const t = crypto.randomBytes(12).toString('hex');
      game.players.push({ name, token: t });
      log(`${name} sits down.`);
      return { token: t };
    }
    case 'settings':
      if (game.phase !== 'lobby') throw new Error('Change settings before starting.');
      if (typeof a.usePlaceholders === 'boolean') game.usePlaceholders = a.usePlaceholders;
      if (a.bossCount) game.bossCount = Math.min(12, Math.max(2, Number(a.bossCount)));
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
      game = { ...freshGame(game.players), usePlaceholders: game.usePlaceholders, bossCount: game.bossCount };
      return {};
  }
  if (game.phase !== 'playing') throw new Error('The game is not running.');
  if (a.type === 'remove') { if (game.turn !== seat) throw new Error('Not your turn.'); removeCard(me, a.uid); checkGale(me); return {}; }
  if (game.turn !== seat) throw new Error("It's not your turn yet.");
  switch (a.type) {
    case 'play': playCard(me, a.uid); break;
    case 'playAll': { let guard = 0; while (me.hand.length && guard++ < 50) playCard(me, me.hand[0].uid); break; }
    case 'buy': buy(me, a.from, a.uid); break;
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
    fullArt: !!c.fullArt,
    image: existing ? existing.image : null,
  };
  if (body.imageData) {
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(body.imageData);
    if (!m) throw new Error('Photo must be a JPEG, PNG or WebP image.');
    const file = `${id}-${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(IMAGES_DIR, file), Buffer.from(m[2], 'base64'));
    card.image = 'cards/images/' + file;
  }
  if (existing) Object.assign(existing, card); else list.push(card);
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
const PAGES = { '/': 'index.html', '/index.html': 'index.html', '/maker': 'maker.html', '/maker.html': 'maker.html' };
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (req.method === 'GET' && PAGES[p]) return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', PAGES[p])), 'text/html; charset=utf-8');
    if (req.method === 'POST' && p === '/api/login') {
      const b = await readBody(req);
      if (String(b.pin).trim() !== PIN) return send(res, 401, { error: 'Wrong PIN. It is shown in the black window on the host computer.' });
      res.setHeader('Set-Cookie', `pin=${PIN}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
      return send(res, 200, { ok: true });
    }
    if (!authed(req)) return send(res, 401, { error: 'PIN needed' });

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
        broadcast();
        return send(res, 200, { ok: true, ...out });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (req.method === 'POST' && p === '/api/cards') {
      const b = await readBody(req);
      const card = saveCustomCard(b);
      broadcast();
      return send(res, 200, { ok: true, card });
    }
    if (req.method === 'POST' && p === '/api/cards/delete') {
      const b = await readBody(req, 64 * 1024);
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

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  // Home routers usually hand out 192.168.x.x or 10.x.x.x; show those first.
  return out.sort((a, b) => (/^(192\.168|10\.)/.test(b) ? 1 : 0) - (/^(192\.168|10\.)/.test(a) ? 1 : 0));
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanAddresses();
  console.log('');
  console.log('  ==============================================');
  console.log('   HOME DECK BUILDER is running');
  console.log('  ==============================================');
  console.log('');
  console.log('   On both phones (same wifi), open Chrome and go to:');
  for (const ip of ips) console.log(`      http://${ip}:${PORT}`);
  if (!ips.length) console.log('      (no wifi address found - is this computer on wifi?)');
  console.log('');
  console.log(`   PIN:  ${PIN}`);
  console.log('');
  console.log('   Keep this window open while you play.');
  console.log('   Close it to stop the game server.');
  console.log('');
});
