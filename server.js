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
    bossCount: 6,
    log: [],
  };
}
let game = readJson(SAVE_PATH, null) || freshGame();
function save() {
  try { fs.writeFileSync(SAVE_PATH, JSON.stringify(game)); } catch (e) { console.error('Could not save game:', e.message); }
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
  bosses.sort((a, b) => (def(a.id).cost || 0) - (def(b.id).cost || 0));
  const first = bosses.shift();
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
  log(`First boss: ${def(game.bosses[0].id).name}.`);
}

function newFx() { return { villains: [], gear: 0, abilityUsed: false, galeUsed: false }; }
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
    if (i < 0) throw new Error('You need a Jab in your hand.');
    p.fx.abilityUsed = true;
    p.discard.push(p.hand.splice(i, 1)[0]);
    draw(p, 1);
    log(`${p.name}'s Duskglider discards a Jab and draws a card.`);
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
  if (got) log(`${target.name} gains ${got} Wound${got > 1 ? 's' : ''} from ${source}.`);
}

function playCard(p, uid) {
  const i = p.hand.findIndex(c => c.uid === uid);
  if (i < 0) throw new Error('That card is not in your hand.');
  const c = p.hand.splice(i, 1)[0];
  const d = def(c.id);
  p.played.push(c);
  p.power += Number(d.power) || 0;
  const bits = [];
  if (d.power) bits.push(`+${d.power} power`);
  if (d.draw) { draw(p, Number(d.draw)); bits.push(`draws ${d.draw}`); }
  if (d.remove) { p.removals += Number(d.remove); bits.push(`may remove ${d.remove} card${d.remove > 1 ? 's' : ''}`); }
  log(`${p.name} plays ${d.name}${bits.length ? ' (' + bits.join(', ') + ')' : ''}.`);
  // Character abilities that trigger on playing cards
  const ch = charOf(p);
  if (ch === 'talon-warden' && d.type === 'Hero') { p.power += 1; log(`Talon Warden: +1 power for a Hero.`); }
  if (ch === 'echo-lark' && d.type === 'Villain' && !p.fx.villains.includes(c.id)) { p.fx.villains.push(c.id); p.power += 1; log(`Echo Lark: +1 power for a new Villain.`); }
  if (ch === 'midnight-swift' && d.type === 'Gear') {
    p.fx.gear++;
    if (p.fx.gear === 1) { p.power += 1; log(`Midnight Swift: first Gear, +1 power.`); }
    if (p.fx.gear === 2) { draw(p, 1); log(`Midnight Swift: second Gear, draws a card.`); }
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
    if (!game.bosses.length) throw new Error('No boss left.');
    card = game.bosses[0]; cost = Number(def(card.id).cost) || 0;
    if (p.power < cost) throw new Error(`You need ${cost} power to defeat this boss.`);
    game.bosses.shift();
  } else throw new Error('Unknown pile.');
  p.power -= cost;
  p.discard.push(card);
  log(from === 'boss' ? `${p.name} DEFEATS ${def(card.id).name}!` : `${p.name} buys ${def(card.id).name}.`);
  if (from === 'boss') {
    if (game.bosses.length) {
      const nb = def(game.bosses[0].id);
      log(`A new boss appears: ${nb.name}!`);
      if (nb.attack) for (const pl of game.players) giveWounds(pl, Number(nb.attack), nb.name);
    } else {
      game.endPending = true;
      log('That was the last boss. The game ends after this turn.');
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
      return;
    }
  }
  throw new Error('You can only remove a card from your hand or discard pile.');
}

function endTurn(p) {
  p.discard.push(...p.played, ...p.hand);
  p.played = []; p.hand = []; p.power = 0; p.removals = 0; p.fx = newFx();
  draw(p, 5);
  while (game.lineup.length < 5 && game.mainDeck.length) game.lineup.push(game.mainDeck.pop());
  log(`${p.name} ends their turn.`);
  if (game.endPending || game.lineup.length < 5) return finishGame(game.lineup.length < 5 ? 'The main deck ran out.' : 'All bosses are defeated.');
  game.turn = 1 - game.turn;
  game.turnNumber++;
}

function ownedCards(p) { return [...p.deck, ...p.hand, ...p.discard, ...p.played]; }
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
