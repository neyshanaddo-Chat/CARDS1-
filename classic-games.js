// Classic card games (public domain rules) played with an ordinary 52-card deck:
// Crazy Eights, Gin Rummy and Blackjack. Each game is pure logic with no screens, so the
// laptop server (server.js) and the phone version (tools/build-phone.js) both run this same file.
// A card is a short code: suit letter + rank number, e.g. 'H1' = ace of hearts, 'S13' = king of spades.
const CLASSIC = (() => {
  const SUITS = ['S', 'H', 'D', 'C'];
  const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
  const SUIT_SIGN = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const RANK_NAME = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
  const suitOf = c => c[0];
  const rankOf = c => Number(c.slice(1));
  const label = c => (RANK_NAME[rankOf(c)] || rankOf(c)) + SUIT_SIGN[suitOf(c)];
  function newDeck() {
    const d = [];
    for (const s of SUITS) for (let r = 1; r <= 13; r++) d.push(s + r);
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }
  const byRank = (a, b) => rankOf(a) - rankOf(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b));
  const bySuit = (a, b) => SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || rankOf(a) - rankOf(b);

  const GAMES = {
    eights: { name: 'Crazy Eights', sub: 'Match the suit or number. Eights are wild.' },
    gin: { name: 'Gin Rummy', sub: 'Make sets and runs, then knock.' },
    blackjack: { name: 'Blackjack', sub: 'Get closer to 21 than the dealer.' },
  };

  // Every move is recorded so phones can animate what the other player did.
  function move(c, m) { c.seq = (c.seq || 0) + 1; c.moves.push({ n: c.seq, ...m }); if (c.moves.length > 12) c.moves.shift(); }
  function say(c, msg) { c.news.push(msg); }
  const nameOf = (c, seat) => c.names[seat] || 'Player';

  // ================= Crazy Eights =================
  const eightPts = c => rankOf(c) === 8 ? 50 : rankOf(c) >= 11 ? 10 : rankOf(c);
  function eightsDeal(c) {
    c.stock = newDeck();
    c.hands = c.names.map(() => c.stock.splice(0, 7).sort(bySuit));
    let top = c.stock.shift();
    while (rankOf(top) === 8) { c.stock.push(top); top = c.stock.shift(); } // an eight can't start the pile
    c.pile = [top]; c.suit = suitOf(top); c.drew = false;
    c.turn = c.first; c.stage = 'play';
    say(c, `New hand. The first card is ${label(top)}.`);
  }
  const eightsCanPlay = (c, card) => rankOf(card) === 8 || suitOf(card) === c.suit || rankOf(card) === rankOf(c.pile[c.pile.length - 1]);
  function eightsRefill(c) {
    if (c.stock.length || c.pile.length < 2) return;
    const top = c.pile.pop(); c.stock = c.pile; c.pile = [top];
    for (let i = c.stock.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c.stock[i], c.stock[j]] = [c.stock[j], c.stock[i]]; }
    say(c, 'The pile is shuffled into a new draw pile.');
  }
  function eightsNext(c) { c.turn = 1 - c.turn; c.drew = false; c.stage = 'play'; }
  function eightsAct(c, seat, a) {
    const hand = c.hands[seat];
    if (a.type === 'c_play') {
      const card = String(a.card);
      if (!hand.includes(card)) throw new Error("That card isn't in your hand.");
      if (!eightsCanPlay(c, card)) throw new Error(`Play a ${SUIT_NAME[c.suit]} card, a ${RANK_NAME[rankOf(c.pile[c.pile.length - 1])] || rankOf(c.pile[c.pile.length - 1])}, or an 8.`);
      if (rankOf(card) === 8 && !SUITS.includes(a.suit)) throw new Error('Pick a suit for your 8.');
      hand.splice(hand.indexOf(card), 1); c.pile.push(card);
      c.suit = rankOf(card) === 8 ? a.suit : suitOf(card);
      move(c, { seat, kind: 'play', card, from: 'hand', to: 'pile', suit: rankOf(card) === 8 ? a.suit : null });
      say(c, `${nameOf(c, seat)} plays ${label(card)}${rankOf(card) === 8 ? ` and picks ${SUIT_NAME[a.suit]} ${SUIT_SIGN[a.suit]}` : ''}.`);
      if (!hand.length) {
        const pts = c.hands[1 - seat].reduce((t, x) => t + eightPts(x), 0);
        c.score[seat] += pts;
        return endHand(c, seat, `${nameOf(c, seat)} is out of cards and scores ${pts} points from ${nameOf(c, 1 - seat)}'s hand.`);
      }
      if (hand.length === 1) say(c, `${nameOf(c, seat)} has one card left!`);
      return eightsNext(c);
    }
    if (a.type === 'c_draw') {
      if (c.drew) throw new Error('You already drew. Play a card or pass.');
      eightsRefill(c);
      if (!c.stock.length) { say(c, `${nameOf(c, seat)} can't draw (no cards left) and passes.`); move(c, { seat, kind: 'pass' }); return eightsNext(c); }
      const card = c.stock.shift(); hand.push(card); hand.sort(bySuit); c.drew = true;
      move(c, { seat, kind: 'draw', card, from: 'stock', to: 'hand' });
      say(c, `${nameOf(c, seat)} draws a card.`);
      return;
    }
    if (a.type === 'c_pass') {
      eightsRefill(c);
      if (!c.drew && c.stock.length) throw new Error('Draw a card first.');
      move(c, { seat, kind: 'pass' }); say(c, `${nameOf(c, seat)} passes.`);
      return eightsNext(c);
    }
    throw new Error('Unknown move.');
  }
  function eightsBot(c, seat) {
    const hand = c.hands[seat];
    const ok = hand.filter(x => eightsCanPlay(c, x));
    const plain = ok.filter(x => rankOf(x) !== 8);
    const count = s => hand.filter(x => suitOf(x) === s && rankOf(x) !== 8).length;
    const bestSuit = () => SUITS.slice().sort((a, b) => count(b) - count(a))[0];
    if (plain.length) {
      plain.sort((a, b) => count(suitOf(b)) - count(suitOf(a)) || eightPts(b) - eightPts(a));
      return { type: 'c_play', card: plain[0] };
    }
    if (ok.length) return { type: 'c_play', card: ok[0], suit: bestSuit() };
    return c.drew || (!c.stock.length && c.pile.length < 2) ? { type: 'c_pass' } : { type: 'c_draw' };
  }

  // ================= Gin Rummy =================
  const ginVal = c => Math.min(10, rankOf(c));
  // Best way to group a hand into sets (3-4 of a rank) and runs (3+ in a row, same suit), lowest deadwood wins.
  function bestMelds(hand) {
    const cards = hand.slice().sort(byRank);
    const options = [];
    for (let r = 1; r <= 13; r++) {
      const same = cards.filter(x => rankOf(x) === r);
      if (same.length >= 3) { options.push(same.slice(0, 3)); if (same.length === 4) { options.push(same); for (let i = 0; i < 4; i++) options.push(same.filter((_, k) => k !== i)); } }
    }
    for (const s of SUITS) {
      const suited = cards.filter(x => suitOf(x) === s).sort(byRank);
      for (let i = 0; i < suited.length; i++) {
        const run = [suited[i]];
        for (let j = i + 1; j < suited.length && rankOf(suited[j]) === rankOf(run[run.length - 1]) + 1; j++) { run.push(suited[j]); if (run.length >= 3) options.push(run.slice()); }
      }
    }
    let best = { melds: [], dead: cards, deadwood: cards.reduce((t, x) => t + ginVal(x), 0) };
    const go = (i, used, melds) => {
      for (let k = i; k < options.length; k++) {
        const m = options[k];
        if (m.some(x => used.has(x))) continue;
        m.forEach(x => used.add(x)); melds.push(m);
        const dead = cards.filter(x => !used.has(x)); const dw = dead.reduce((t, x) => t + ginVal(x), 0);
        if (dw < best.deadwood) best = { melds: melds.map(z => z.slice()), dead, deadwood: dw };
        go(k + 1, used, melds);
        melds.pop(); m.forEach(x => used.delete(x));
      }
    };
    go(0, new Set(), []);
    return best;
  }
  // The defender can add loose cards onto the knocker's melds (not after gin).
  function layOff(melds, dead) {
    melds = melds.map(m => m.slice()); let left = dead.slice(), changed = true; const laid = [];
    while (changed) {
      changed = false;
      for (const card of left.slice()) {
        for (const m of melds) {
          const isSet = m.every(x => rankOf(x) === rankOf(m[0]));
          const fits = isSet ? (m.length < 4 && rankOf(card) === rankOf(m[0]))
            : (suitOf(card) === suitOf(m[0]) && (rankOf(card) === rankOf(m[0]) - 1 || rankOf(card) === rankOf(m[m.length - 1]) + 1));
          if (fits) { m.push(card); m.sort(byRank); left = left.filter(x => x !== card); laid.push(card); changed = true; break; }
        }
      }
    }
    return { left, laid };
  }
  function ginDeal(c) {
    c.stock = newDeck();
    c.hands = c.names.map(() => c.stock.splice(0, 10).sort(bySuit));
    c.pile = [c.stock.shift()]; c.turn = c.first; c.stage = 'draw'; c.took = null; c.reveal = null;
    say(c, `New hand. ${nameOf(c, c.turn)} goes first.`);
  }
  function ginAct(c, seat, a) {
    const hand = c.hands[seat];
    if (a.type === 'c_draw') {
      if (c.stage !== 'draw') throw new Error('Discard a card first.');
      if (a.from === 'pile') {
        if (!c.pile.length) throw new Error('The discard pile is empty.');
        const card = c.pile.pop(); hand.push(card); c.took = card;
        move(c, { seat, kind: 'take', card, from: 'pile', to: 'hand' });
        say(c, `${nameOf(c, seat)} takes ${label(card)} from the discard pile.`);
      } else {
        if (c.stock.length <= 2) { // official rule: the hand is a draw when only two cards remain
          move(c, { seat, kind: 'pass' });
          return endHand(c, -1, 'Only two cards are left in the draw pile, so this hand is a draw. Nobody scores.');
        }
        const card = c.stock.shift(); hand.push(card); c.took = null;
        move(c, { seat, kind: 'draw', card, from: 'stock', to: 'hand' });
        say(c, `${nameOf(c, seat)} draws from the pile.`);
      }
      c.stage = 'discard';
      return;
    }
    if (a.type === 'c_discard' || a.type === 'c_knock') {
      if (c.stage !== 'discard') throw new Error('Take a card first: tap the draw pile or the discard pile.');
      const card = String(a.card);
      if (!hand.includes(card)) throw new Error("That card isn't in your hand.");
      if (card === c.took) throw new Error("You can't throw back the card you just took.");
      const rest = hand.filter(x => x !== card);
      if (a.type === 'c_knock') {
        const b = bestMelds(rest);
        if (b.deadwood > 10) throw new Error(`You need 10 or fewer loose points to knock. You have ${b.deadwood}.`);
        c.hands[seat] = rest; c.pile.push(card);
        move(c, { seat, kind: 'knock', card, from: 'hand', to: 'pile' });
        return ginShowdown(c, seat, b);
      }
      c.hands[seat] = rest; c.pile.push(card); c.took = null;
      move(c, { seat, kind: 'discard', card, from: 'hand', to: 'pile' });
      say(c, `${nameOf(c, seat)} discards ${label(card)}.`);
      c.turn = 1 - seat; c.stage = 'draw';
      return;
    }
    throw new Error('Unknown move.');
  }
  function ginShowdown(c, k, kb) {
    const d = 1 - k, db = bestMelds(c.hands[d]);
    const gin = kb.deadwood === 0;
    const lo = gin ? { left: db.dead, laid: [] } : layOff(kb.melds, db.dead);
    const dDead = lo.left.reduce((t, x) => t + ginVal(x), 0);
    let winner, pts, msg;
    if (gin) { winner = k; pts = dDead + 25; msg = `${nameOf(c, k)} goes GIN! ${pts} points (${dDead} + 25 gin bonus).`; }
    else if (dDead <= kb.deadwood) { winner = d; pts = kb.deadwood - dDead + 25; msg = `${nameOf(c, k)} knocks with ${kb.deadwood}, but ${nameOf(c, d)} has ${dDead}. Undercut! ${nameOf(c, d)} scores ${pts} (25 bonus).`; }
    else { winner = k; pts = dDead - kb.deadwood; msg = `${nameOf(c, k)} knocks with ${kb.deadwood}. ${nameOf(c, d)} has ${dDead}${lo.laid.length ? ` after laying off ${lo.laid.map(label).join(' ')}` : ''}. ${nameOf(c, k)} scores ${pts}.`; }
    c.score[winner] += pts;
    c.reveal = { knocker: k, gin, hands: [0, 1].map(i => { const b = i === k ? kb : db; return { melds: b.melds, dead: i === d ? lo.left : b.dead, laid: i === d ? lo.laid : [], deadwood: i === d ? dDead : b.deadwood }; }) };
    endHand(c, winner, msg);
  }
  function ginBot(c, seat) {
    const hand = c.hands[seat];
    const easy = c.level === 'easy';
    if (c.stage === 'draw') {
      const top = c.pile[c.pile.length - 1];
      if (top && !easy) {
        const before = bestMelds(hand).deadwood;
        const withIt = hand.concat(top);
        const after = Math.min(...withIt.filter(x => x !== top).map(x => bestMelds(withIt.filter(y => y !== x)).deadwood));
        if (after < before - 1) return { type: 'c_draw', from: 'pile' };
      }
      return { type: 'c_draw', from: 'stock' };
    }
    let best = null;
    for (const x of hand) {
      if (x === c.took) continue;
      const dw = bestMelds(hand.filter(y => y !== x)).deadwood;
      if (!best || dw < best.dw || (dw === best.dw && ginVal(x) > ginVal(best.card))) best = { card: x, dw };
    }
    const knockAt = easy ? 0 : c.level === 'hard' ? 10 : 6;
    if (best.dw <= knockAt || best.dw === 0) return { type: 'c_knock', card: best.card };
    return { type: 'c_discard', card: best.card };
  }

  // ================= Blackjack =================
  function bjTotal(cards) {
    let t = 0, aces = 0;
    for (const x of cards) { const r = rankOf(x); t += r === 1 ? 11 : Math.min(10, r); if (r === 1) aces++; }
    while (t > 21 && aces) { t -= 10; aces--; }
    return { total: t, soft: aces > 0 };
  }
  const isBJ = cards => cards.length === 2 && bjTotal(cards).total === 21;
  function bjDraw(c) { if (c.stock.length < 15) { c.stock = newDeck(); say(c, 'The dealer shuffles a fresh deck.'); } return c.stock.shift(); }
  function bjBetting(c) {
    c.stage = 'bet'; c.dealer = []; c.hands = c.names.map(() => []); c.bets = c.names.map(() => 0); c.done = c.names.map(() => false); c.outcome = null;
    c.turn = c.names.findIndex((_, i) => c.chips[i] > 0);
    c.handNo++;
    say(c, `Hand ${c.handNo} of ${c.handsTotal}. Place your bets.`);
  }
  function bjNextPlayer(c, from) {
    for (let i = from; i < c.names.length; i++) if (!c.done[i]) { c.turn = i; return; }
    bjDealerPlays(c);
  }
  function bjDealerPlays(c) {
    c.stage = 'dealer'; c.turn = -1;
    const live = c.hands.some((h, i) => c.bets[i] > 0 && bjTotal(h).total <= 21 && !isBJ(h));
    if (live) while (bjTotal(c.dealer).total < 17) { const card = bjDraw(c); c.dealer.push(card); move(c, { seat: -1, kind: 'deal', card, from: 'stock', to: 'dealer' }); }
    const d = bjTotal(c.dealer).total, dBJ = isBJ(c.dealer);
    say(c, `Dealer has ${dBJ ? 'Blackjack' : d}${d > 21 ? ' and busts' : ''}.`);
    c.outcome = c.hands.map((h, i) => {
      const bet = c.bets[i]; if (!bet) return null;
      const t = bjTotal(h).total, bj = isBJ(h);
      let res, win;
      if (t > 21) { res = 'Bust'; win = -bet; }
      else if (bj && !dBJ) { res = 'Blackjack!'; win = Math.floor(bet * 1.5); }
      else if (dBJ && !bj) { res = 'Dealer Blackjack'; win = -bet; }
      else if (d > 21 || t > d) { res = 'Win'; win = bet; }
      else if (t === d) { res = 'Push'; win = 0; }
      else { res = 'Lose'; win = -bet; }
      c.chips[i] += win;
      say(c, `${nameOf(c, i)}: ${res} (${win > 0 ? '+' : ''}${win} chips).`);
      return { res, win };
    });
    const broke = c.chips.every(x => x <= 0);
    if (c.handNo >= c.handsTotal || broke) {
      const best = Math.max(...c.chips); const top = c.chips.map((x, i) => x === best ? i : -1).filter(i => i >= 0);
      return endGame(c, top.length === 1 ? top[0] : -1, `After ${c.handNo} hands: ${c.names.map((n, i) => `${n} ${c.chips[i]}`).join(', ')} chips.`);
    }
    c.stage = 'result';
  }
  function bjAct(c, seat, a) {
    if (a.type === 'c_bet') {
      if (c.stage !== 'bet') throw new Error('Bets are already in.');
      const n = Math.round(Number(a.amount) || 0);
      if (n < 1 || n > c.chips[seat]) throw new Error(`Bet between 1 and ${c.chips[seat]} chips.`);
      c.bets[seat] = n; move(c, { seat, kind: 'bet', amount: n }); say(c, `${nameOf(c, seat)} bets ${n}.`);
      const next = c.names.findIndex((_, i) => i > seat && c.chips[i] > 0);
      if (next >= 0) { c.turn = next; return; }
      // Deal two cards each, dealer's second card face down.
      c.stage = 'play';
      for (let r = 0; r < 2; r++) {
        c.hands.forEach((h, i) => { if (c.bets[i]) { const card = bjDraw(c); h.push(card); move(c, { seat: i, kind: 'deal', card, from: 'stock', to: 'hand' }); } });
        const card = bjDraw(c); c.dealer.push(card); move(c, { seat: -1, kind: 'deal', card: r ? null : card, from: 'stock', to: 'dealer' });
      }
      c.done = c.hands.map((h, i) => !c.bets[i] || isBJ(h));
      c.hands.forEach((h, i) => { if (c.bets[i] && isBJ(h)) say(c, `${nameOf(c, i)} has Blackjack!`); });
      if (isBJ(c.dealer)) { c.done = c.done.map(() => true); }
      return bjNextPlayer(c, 0);
    }
    if (c.stage !== 'play') throw new Error('Wait for the cards.');
    const h = c.hands[seat];
    if (a.type === 'c_hit' || a.type === 'c_double') {
      if (a.type === 'c_double') {
        if (h.length !== 2) throw new Error('You can only double on your first two cards.');
        if (c.chips[seat] < c.bets[seat] * 2) throw new Error("You don't have enough chips to double.");
        c.bets[seat] *= 2; say(c, `${nameOf(c, seat)} doubles to ${c.bets[seat]}.`);
      }
      const card = bjDraw(c); h.push(card);
      move(c, { seat, kind: 'deal', card, from: 'stock', to: 'hand' });
      const t = bjTotal(h).total;
      say(c, `${nameOf(c, seat)} ${a.type === 'c_double' ? 'gets' : 'hits and gets'} ${label(card)} (${t})${t > 21 ? ' and busts!' : '.'}`);
      if (t >= 21 || a.type === 'c_double') { c.done[seat] = true; return bjNextPlayer(c, seat + 1); }
      return;
    }
    if (a.type === 'c_stand') {
      say(c, `${nameOf(c, seat)} stands on ${bjTotal(h).total}.`); move(c, { seat, kind: 'stand' });
      c.done[seat] = true; return bjNextPlayer(c, seat + 1);
    }
    throw new Error('Unknown move.');
  }
  function bjBot(c, seat) {
    if (c.stage === 'bet') return { type: 'c_bet', amount: Math.max(1, Math.min(c.chips[seat], 10)) };
    const h = c.hands[seat], { total, soft } = bjTotal(h);
    const r0 = rankOf(c.dealer[0]), up = r0 === 1 ? 11 : Math.min(10, r0);
    if (h.length === 2 && !soft && (total === 11 || (total === 10 && up < 10)) && c.chips[seat] >= c.bets[seat] * 2) return { type: 'c_double' };
    if (soft) return total <= 17 || (total === 18 && up >= 9) ? { type: 'c_hit' } : { type: 'c_stand' };
    if (total <= 11) return { type: 'c_hit' };
    if (total >= 17) return { type: 'c_stand' };
    if (total === 12) return up >= 4 && up <= 6 ? { type: 'c_stand' } : { type: 'c_hit' };
    return up >= 7 ? { type: 'c_hit' } : { type: 'c_stand' };
  }

  // ================= shared =================
  function endHand(c, winner, msg) {
    say(c, msg);
    c.lastHand = { winner, msg };
    c.turn = -1; c.stage = 'handover';
    const top = c.score.findIndex(x => x >= c.target);
    if (top >= 0) endGame(c, c.score[0] === c.score[1] ? -1 : (c.score[0] > c.score[1] ? 0 : 1), `${c.names.map((n, i) => `${n} ${c.score[i]}`).join(' · ')} (first to ${c.target}).`);
  }
  function endGame(c, winner, reason) { c.over = { winner, reason }; c.turn = -1; c.stage = 'over'; say(c, reason); }

  function start(kind, names, opts = {}) {
    if (!GAMES[kind]) throw new Error('Unknown game.');
    const c = { kind, names: names.slice(0, 2), moves: [], news: [], seq: 0, first: Math.random() < 0.5 ? 0 : 1, handNo: 0, level: opts.level || 'medium' };
    c.score = c.names.map(() => 0);
    if (kind === 'eights') { c.target = Number(opts.target) || 100; eightsDeal(c); }
    if (kind === 'gin') { c.target = Number(opts.target) || 100; ginDeal(c); }
    if (kind === 'blackjack') { c.chips = c.names.map(() => 100); c.handsTotal = Number(opts.hands) || 10; c.stock = newDeck(); bjBetting(c); }
    return c;
  }
  function act(c, seat, a) {
    if (c.over) throw new Error('This game has finished.');
    if (a.type === 'c_next') { // deal the next hand
      if (c.stage !== 'handover' && c.stage !== 'result') throw new Error('Finish this hand first.');
      c.first = 1 - c.first; c.moves = [];
      if (c.kind === 'eights') eightsDeal(c); else if (c.kind === 'gin') ginDeal(c); else bjBetting(c);
      return;
    }
    if (c.turn !== seat) throw new Error("It's not your turn yet.");
    if (c.kind === 'eights') return eightsAct(c, seat, a);
    if (c.kind === 'gin') return ginAct(c, seat, a);
    return bjAct(c, seat, a);
  }
  function bot(c, seat) {
    if (c.over || c.turn !== seat) return null;
    if (c.kind === 'eights') return eightsBot(c, seat);
    if (c.kind === 'gin') return ginBot(c, seat);
    return bjBot(c, seat);
  }
  // What one seat may see: their own cards, how many the other player holds, and the table.
  function view(c, seat) {
    const showAll = c.stage === 'handover' || c.stage === 'over' || c.stage === 'result' || c.stage === 'dealer';
    const v = {
      kind: c.kind, stage: c.stage, turn: c.turn, names: c.names, score: c.score, target: c.target, handNo: c.handNo,
      moves: c.moves.map(m => ({ ...m, card: m.card && (m.seat === seat || m.kind === 'play' || m.kind === 'discard' || m.kind === 'knock' || m.kind === 'take' || (c.kind === 'blackjack' && !(m.to === 'dealer' && m.card === null))) ? m.card : null })),
      seq: c.seq, over: c.over || null, lastHand: c.stage === 'handover' || c.stage === 'over' ? c.lastHand || null : null,
      handCounts: c.hands.map(h => h.length), stockCount: c.stock.length,
      hand: seat >= 0 ? (c.kind === 'gin' ? ginSorted(c.hands[seat]) : c.hands[seat]) : [],
      others: c.hands.map((h, i) => (i === seat || showAll || c.kind === 'blackjack') ? h : null),
    };
    if (c.kind === 'eights') Object.assign(v, { pileTop: c.pile[c.pile.length - 1], pileCount: c.pile.length, suit: c.suit, drew: c.drew,
      playable: seat >= 0 && c.turn === seat ? c.hands[seat].filter(x => eightsCanPlay(c, x)) : [] });
    if (c.kind === 'gin') {
      Object.assign(v, { pileTop: c.pile[c.pile.length - 1] || null, pileCount: c.pile.length, took: seat === c.turn ? c.took : null, reveal: c.reveal });
      if (seat >= 0) { const b = bestMelds(c.hands[seat]); v.melds = b.melds; v.deadwood = b.deadwood;
        if (c.stage === 'discard' && c.turn === seat) { v.after = {}; for (const x of c.hands[seat]) if (x !== c.took) v.after[x] = bestMelds(c.hands[seat].filter(y => y !== x)).deadwood; } }
    }
    if (c.kind === 'blackjack') {
      const hide = c.stage === 'play' || c.stage === 'bet';
      Object.assign(v, { chips: c.chips, bets: c.bets, handsTotal: c.handsTotal, outcome: c.outcome,
        dealer: hide ? c.dealer.map((x, i) => i === 1 ? null : x) : c.dealer,
        totals: c.hands.map(h => h.length ? bjTotal(h).total : 0), dealerTotal: hide ? (c.dealer[0] ? bjTotal([c.dealer[0]]).total : 0) : bjTotal(c.dealer).total });
    }
    return v;
  }
  // Gin hands are shown with melds grouped together, then loose cards.
  function ginSorted(hand) { const b = bestMelds(hand); return [...b.melds.flat(), ...b.dead.slice().sort(bySuit)]; }
  // Lines for the game log, collected since the last call.
  function takeNews(c) { const n = c.news; c.news = []; return n; }
  return { GAMES, start, act, bot, view, takeNews, label, bestMelds, bjTotal };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = CLASSIC;
