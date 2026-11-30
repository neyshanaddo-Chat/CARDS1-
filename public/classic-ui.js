// ---- Classic card games: the screens for Crazy Eights, Gin Rummy and Blackjack. ----
// The rules live in classic-games.js. This file runs after the main game page script and uses its helpers
// (S, act, api, render, topbar, openSheet, toast, beep, buzz...). The phone build copies it into phone.html.
const CL = { kind: 'eights', sel: null, lastSeq: 0, gameId: null, bet: 10, level: 'medium', target: 100, hands: 10 };
try { Object.assign(CL, JSON.parse(localStorage.getItem('hdb-classic') || '{}'), { sel: null, lastSeq: 0 }); } catch {}
const clSave = () => { try { localStorage.setItem('hdb-classic', JSON.stringify({ kind: CL.kind, bet: CL.bet, level: CL.level, target: CL.target, hands: CL.hands })); } catch {} };

// ---------- the cards themselves: an original four-colour deck ----------
const PC_SIGN = { S: '♠', H: '♥', D: '♦', C: '♣' };
const PC_COL = { S: '#111', H: '#ff2d55', D: '#1e7bff', C: '#0fae55' };
const PC_RANK = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const PIPS = { 2: [[50, 18], [50, 82]], 3: [[50, 18], [50, 50], [50, 82]], 4: [[28, 18], [72, 18], [28, 82], [72, 82]],
  5: [[28, 18], [72, 18], [50, 50], [28, 82], [72, 82]], 6: [[28, 18], [72, 18], [28, 50], [72, 50], [28, 82], [72, 82]],
  7: [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [28, 82], [72, 82]], 8: [[28, 18], [72, 18], [50, 34], [28, 50], [72, 50], [50, 66], [28, 82], [72, 82]],
  9: [[28, 16], [72, 16], [28, 39], [72, 39], [50, 50], [28, 61], [72, 61], [28, 84], [72, 84]],
  10: [[28, 16], [72, 16], [50, 28], [28, 39], [72, 39], [28, 61], [72, 61], [50, 72], [28, 84], [72, 84]] };
const pcLabel = c => c ? (PC_RANK[+c.slice(1)] || c.slice(1)) + PC_SIGN[c[0]] : '';
// A face-up card ('H12' = queen of hearts) or, with no code, a face-down card.
function pcard(c, cls = '', attrs = '') {
  if (!c) return `<div class="pc down ${cls}" ${attrs}><i></i></div>`;
  const s = c[0], r = +c.slice(1), col = PC_COL[s], R = PC_RANK[r] || r, sign = PC_SIGN[s];
  let mid;
  if (r === 1) mid = `<span class="ace" style="color:${col}">${sign}</span>`;
  else if (r > 10) mid = `<span class="face" style="--fc:${col}"><b>${R}</b><em>${sign}</em></span>`;
  else mid = PIPS[r].map(([x, y]) => `<span class="pip" style="left:${x}%;top:${y}%;color:${col};${y > 55 ? 'transform:translate(-50%,-50%) rotate(180deg)' : ''}">${sign}</span>`).join('');
  return `<div class="pc ${cls}" data-c="${c}" ${attrs}><span class="ix" style="color:${col}">${R}<br>${sign}</span><span class="ix br" style="color:${col}">${R}<br>${sign}</span>${mid}</div>`;
}
// Cards spread like the three-card logo: overlapping, tilted, on a gentle curve.
function fan(cards, { w = 70, max = 340, cls = '', down = false, click = null, sel = null, glow = [], groups = null, hide = 0 } = {}) {
  const n = cards.length; if (!n) return `<div class="fan empty" style="height:${w * 1.5}px"><span class="muted">No cards</span></div>`;
  const step = n > 1 ? Math.min(w * 0.72, (max - w) / (n - 1)) : 0;
  const width = w + step * (n - 1), tilt = Math.min(4, 26 / n);
  return `<div class="fan ${cls}" style="width:${width}px;height:${w * 1.5 + 26}px">${cards.map((c, i) => {
    const off = i - (n - 1) / 2, rot = (down ? -1 : 1) * off * tilt, y = Math.abs(off) * Math.abs(off) * (down ? -0.6 : 0.6);
    const g = groups && groups[c] != null ? ` g${groups[c] % 4}` : '';
    const extra = `${c && c === sel ? ' sel' : ''}${glow.includes(c) ? ' glow' : ''}${g}${i >= n - hide ? ' arriving' : ''}`;
    return pcard(down ? null : c, cls + extra, `style="--w:${w}px;left:${i * step}px;--rot:${rot}deg;--y:${y + (down ? 0 : 10)}px;z-index:${i + 1}" ${click && c ? `onclick="${click}('${c}')"` : ''}`);
  }).join('')}</div>`;
}
const CL_ICONS = {
  eights: `<svg viewBox="0 0 64 64" class="clicon"><rect x="14" y="6" width="36" height="52" rx="6" fill="#fff" stroke="#000" stroke-width="2.5" transform="rotate(-12 32 32)"/><rect x="14" y="6" width="36" height="52" rx="6" fill="#fff" stroke="#000" stroke-width="2.5" transform="rotate(10 32 32)"/><text x="32" y="45" text-anchor="middle" font-size="34" font-weight="900" font-family="Georgia,serif" fill="#0fae55" transform="rotate(10 32 32)">8</text></svg>`,
  gin: `<svg viewBox="0 0 64 64" class="clicon">${[-22, -8, 6, 20].map((a, i) => `<g transform="rotate(${a} 32 60)"><rect x="20" y="8" width="24" height="36" rx="4" fill="#fff" stroke="#000" stroke-width="2"/><text x="24" y="20" font-size="10" font-weight="900" font-family="Georgia,serif" fill="#1e7bff">${5 + i}</text><text x="32" y="34" text-anchor="middle" font-size="12" fill="#1e7bff">♦</text></g>`).join('')}</svg>`,
  blackjack: `<svg viewBox="0 0 64 64" class="clicon"><g transform="rotate(-14 32 40)"><rect x="8" y="10" width="30" height="44" rx="5" fill="#fff" stroke="#000" stroke-width="2.5"/><text x="23" y="40" text-anchor="middle" font-size="22" font-weight="900" font-family="Georgia,serif" fill="#111">A</text></g><g transform="rotate(12 32 40)"><rect x="26" y="10" width="30" height="44" rx="5" fill="#fff" stroke="#000" stroke-width="2.5"/><text x="41" y="40" text-anchor="middle" font-size="22" font-weight="900" font-family="Georgia,serif" fill="#ff2d55">K</text></g><circle cx="50" cy="52" r="11" fill="#2bff88" stroke="#000" stroke-width="2.5"/><text x="50" y="56.5" text-anchor="middle" font-size="12" font-weight="900" fill="#000">21</text></svg>`,
};
const CL_INFO = {
  eights: { name: 'Crazy Eights', sub: 'Match the suit or number. Eights are wild.', rules: ['You each get 7 cards. Play a card that matches the top card by <b>suit</b> or <b>number</b>.', 'An <b>8</b> can go on anything. You then pick the next suit.', "Can't play? <b>Draw</b> a card. If it still doesn't fit, <b>Pass</b>.", 'First to run out of cards scores the points left in the other hand (8s = 50, J Q K = 10, aces = 1). First to the target wins.'] },
  gin: { name: 'Gin Rummy', sub: 'Make sets and runs, then knock.', rules: ['You each get 10 cards. Each turn, take a card from the <b>draw pile</b> or the <b>discard pile</b>, then <b>discard</b> one.', 'Group cards into <b>sets</b> (3 or 4 of a number) and <b>runs</b> (3 or more in a row, same suit). The game groups them for you.', 'Loose cards count against you (J Q K = 10, aces = 1). With 10 or less loose points you can <b>Knock</b>. With none at all, it\'s <b>Gin</b> (+25).', 'The other player can add their loose cards onto your groups. If they end up with the same or fewer loose points, they <b>undercut</b> you (+25).'] },
  blackjack: { name: 'Blackjack', sub: 'Get closer to 21 than the dealer.', rules: ['You both start with 100 chips and play against the <b>dealer</b>. Place a bet, then get two cards.', '<b>Hit</b> for another card, <b>Stand</b> to stop, or <b>Double</b> your bet on your first two cards for exactly one more card.', 'Number cards count their number, J Q K count 10, aces count 1 or 11. Over 21 is <b>bust</b>.', 'The dealer draws to 17. Beat the dealer to win your bet. Blackjack (21 with two cards) pays 3 to 2. Most chips at the end wins.'] },
};
// Add the classic games to the Games page.
if (typeof LIBRARY !== 'undefined' && !LIBRARY.some(s => s.section === 'Classic card games'))
  LIBRARY.push({ section: 'Classic card games', games: Object.keys(CL_INFO).map(id => ({ id, name: CL_INFO[id].name, sub: CL_INFO[id].sub, players: [1, 2], ready: true, icon: () => CL_ICONS[id], go: `clPick('${id}')` })) });
function clPick(kind) { CL.kind = kind; clSave(); view = 'cmode'; render(); scrollTo(0, 0); }
function clRules(kind) {
  const k = CL_INFO[kind || CL.kind];
  openSheet(`<div class="panel" style="width:min(92vw,480px);max-height:85vh;overflow:auto;font-size:15px"><div class="row spread"><b style="font-size:18px">${k.name}</b><button onclick="closeSheet()">Close</button></div><ol style="padding-left:20px;margin:10px 0 0;display:flex;flex-direction:column;gap:8px">${k.rules.map(r => `<li>${r}</li>`).join('')}</ol></div>`);
}

// ---------- choosing players and options ----------
const clWaiting = () => S && S.players.length && !S.solo && S.phase === 'lobby' && S.seat < 0;
function renderClassicMode() {
  const k = CL_INFO[CL.kind], a = myAccount();
  const waiting = clWaiting(), wk = waiting ? (CL_INFO[S.kind] ? S.kind : null) : null;
  const opt = (label, key, vals, fmt = x => x) => `<div class="panel" style="width:100%"><b>${label}</b><div class="seg" style="margin-top:8px">${vals.map(x => `<button class="${CL[key] === x ? 'primary' : ''}" onclick="CL.${key}=${JSON.stringify(x)};clSave();renderClassicMode()">${fmt(x)}</button>`).join('')}</div></div>`;
  const opts = CL.kind === 'blackjack' ? opt('Hands to play', 'hands', [5, 10, 20]) : opt('Points to win', 'target', [50, 100, 150]);
  const phone = typeof passSheet === 'function' && !(window.NET && NET.mode === 'guest');
  const friendOn = window.NET && NET.dc && NET.dc.readyState === 'open';
  $('#app').innerHTML = `${topbar("view='library';render()", '')}<div class="home">
    <div class="clhero">${CL_ICONS[CL.kind]}</div><h1 style="margin:0;text-align:center">${k.name}</h1><p style="margin:0;color:var(--accent);font-weight:800">${k.sub}</p>
    <p class="muted" style="margin:0">Playing as <b>${esc(a ? a.name : '?')}</b></p>
    <div class="seg"><button class="${soloPick ? 'primary' : ''}" onclick="soloPick=true;renderClassicMode()">1 Player</button><button class="${soloPick ? '' : 'primary'}" onclick="soloPick=false;renderClassicMode()">2 Players</button></div>
    ${soloPick ? `${CL.kind === 'blackjack' ? `<p class="muted" style="margin:0;font-size:14px">The computer sits at the table with you. You both play against the dealer, and whoever has more chips at the end wins.</p>` : opt('Computer', 'level', ['easy', 'medium', 'hard'], x => x[0].toUpperCase() + x.slice(1))}${opts}
      <button class="primary big" onclick="clJoin(true)">▶ Play against the computer</button>`
    : waiting ? `<div class="panel" style="width:100%"><b>${esc(S.players[0].name)}</b> has set up <b>${wk ? CL_INFO[wk].name : 'Apes Together Strong'}</b>.</div>
      ${wk ? `<button class="primary big" onclick="CL.kind='${wk}';clJoin(false)">Join ${esc(S.players[0].name)}'s game</button>` : `<button class="primary big" onclick="view='mode';render()">Go to Apes Together Strong</button>`}`
    : `${opts}<button class="primary big" onclick="clJoin(false)">${friendOn ? '▶ Set up the game for you both' : '▶ Set up a 2 player game'}<small style="display:block;font-weight:400;font-size:13px;opacity:.8">${phone ? (friendOn ? 'Your friend then taps Join on their phone' : 'For two phones, connect first with Host game / Join game on the Games page') : 'Your friend opens the game on their phone and joins'}</small></button>
      ${phone ? `<button class="big sub" onclick="passSheet({kind:'${CL.kind}',classicOpts:clOpts()})">🤝 Pass &amp; Play<small>Two players take turns on this one phone</small></button>` : ''}`}
    <button class="big sub" onclick="clRules()">📖 How to play<small>The rules in four steps</small></button>
  </div>`;
}
const clOpts = () => ({ level: CL.level, target: CL.target, hands: CL.hands });
async function clJoin(solo) {
  try {
    const r = await api('/api/action', { type: 'join', account, device: deviceId, solo, token, kind: CL.kind, classicOpts: clOpts() });
    token = r.token; try { localStorage.setItem('hdb-token', token); } catch {}
    view = 'game'; connect();
    if (solo) await api('/api/action', { type: 'start', token });
  } catch {}
}

// ---------- the table ----------
function clBack() {
  if (S.phase === 'playing') { if (!confirm('Leave this game? It ends for both players.')) return; return act('toLobby'); }
  const wasSolo = !!S.solo; act('leave').then(() => { soloPick = wasSolo; view = 'cmode'; render(); });
}
const clName = (v, i) => i === S.seat ? 'You' : esc(v.names[i] || '?');
function clCaption(v) {
  const lines = (S.log || []).slice(-2);
  return `<div class="clcap">${lines.map((l, i) => `<div class="${i === lines.length - 1 ? 'new' : ''}">${esc(l)}</div>`).join('')}</div>`;
}
function clTurnBar(v, text) {
  const mine = v.turn === S.seat && v.turn >= 0;
  const who = v.turn >= 0 ? (mine ? 'Your turn' : `${esc(v.names[v.turn])}'s turn`) : '';
  const bot = v.turn >= 0 && S.players[v.turn] && S.players[v.turn].bot;
  if (!who && !text) return '';
  return `<div class="clturn ${mine ? 'mine' : ''}">${who}${bot ? '<span class="dots"><i></i><i></i><i></i></span>' : ''}${text ? `<small>${text}</small>` : ''}</div>`;
}
function clScores(v) {
  const vals = v.kind === 'blackjack' ? v.chips : v.score;
  const unit = v.kind === 'blackjack' ? 'chips' : `of ${v.target}`;
  return `<div class="clscores">${v.names.map((n, i) => `<div class="${v.turn === i ? 'on' : ''}"><b>${clName(v, i)}</b><span><em>${vals[i]}</em> ${unit}</span></div>`).join('')}</div>`;
}
function renderClassic() {
  const v = S.classic;
  if (S.phase === 'lobby' || !v) return renderClassicLobby();
  const W = Math.min(innerWidth, 560) - 24;
  let body;
  if (v.kind === 'blackjack') body = clBlackjack(v, W);
  else body = clDuel(v, W);
  const over = S.phase === 'over';
  $('#app').innerHTML = `<div class="topbar"><button onclick="clBack()" aria-label="Back">← Back</button><b>${CL_INFO[v.kind].name}</b><span class="row" style="gap:6px"><button onclick="clRules('${v.kind}')" aria-label="Rules">?</button><button onclick="settingsSheet()" aria-label="Settings">⚙</button></span></div>
    <div class="cltable">${clScores(v)}${body}</div>${over ? clOver(v) : (v.stage === 'handover' || v.stage === 'result') ? clHandOver(v) : ''}`;
}
// Crazy Eights and Gin Rummy: the other player's hand at the top, the piles in the middle, yours at the bottom.
function clDuel(v, W) {
  const me = S.seat, op = 1 - me, myTurn = v.turn === me && S.phase === 'playing';
  const reveal = v.stage === 'handover' || v.stage === 'over';
  const oppCards = reveal && v.others[op] ? v.others[op] : Array(v.handCounts[op]).fill(null);
  let hint = '', dock = '', glowStock = false, glowPile = false, glow = [], groups = null, click = 'clTap';
  if (v.kind === 'eights') {
    glow = myTurn ? v.playable : [];
    if (myTurn) {
      hint = v.playable.length ? 'Tap a glowing card, then tap it again to play it.' : v.drew ? 'Nothing fits. Tap Pass.' : 'Nothing fits. Draw a card.';
      glowStock = !v.drew && !v.playable.length;
      const sel = CL.sel && v.hand.includes(CL.sel) ? CL.sel : null;
      dock = `<button ${v.drew ? 'disabled' : ''} onclick="act('c_draw')">Draw</button><button ${v.drew || !v.stockCount ? '' : 'disabled'} onclick="act('c_pass')">Pass</button><button class="primary" ${sel && v.playable.includes(sel) ? '' : 'disabled'} onclick="clPlay('${sel || ''}')">Play ${sel ? pcLabel(sel) : ''}</button>`;
    }
  } else {
    groups = {}; (v.melds || []).forEach((m, gi) => m.forEach(c => groups[c] = gi));
    if (myTurn && v.stage === 'draw') { hint = 'Take a card: tap the draw pile or the discard pile.'; glowStock = glowPile = true; }
    if (myTurn && v.stage === 'discard') {
      const sel = CL.sel && v.after && v.after[CL.sel] != null ? CL.sel : null;
      const dw = sel ? v.after[sel] : null;
      hint = sel ? `Without ${pcLabel(sel)} you'd have ${dw} loose point${dw === 1 ? '' : 's'}.${dw <= 10 ? (dw === 0 ? ' That\'s GIN!' : ' You can knock!') : ''}` : 'Tap the card you want to throw away.';
      dock = `<button class="primary" ${sel ? '' : 'disabled'} onclick="clDo('c_discard')">Discard ${sel ? pcLabel(sel) : ''}</button><button class="${dw === 0 ? 'primary' : ''}" ${sel && dw <= 10 ? '' : 'disabled'} onclick="clDo('c_knock')">${dw === 0 ? 'Gin!' : 'Knock'}</button>`;
    }
  }
  const top = v.pileTop;
  const pileClick = v.kind === 'gin' && myTurn && v.stage === 'draw' ? `onclick="act('c_draw',{from:'pile'})"` : '';
  const stockClick = myTurn && (v.kind === 'gin' ? v.stage === 'draw' : !v.drew) ? `onclick="act('c_draw',{from:'stock'})"` : '';
  const suitBadge = v.kind === 'eights' ? `<div class="clsuit" style="color:${v.suit === 'S' ? '#fff' : PC_COL[v.suit]}">${PC_SIGN[v.suit]}<small>play ${({ S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' })[v.suit]}</small></div>` : `<div class="clsuit"><b style="font-size:22px;color:var(--accent)">${v.deadwood != null ? v.deadwood : ''}</b><small>your loose points</small></div>`;
  return `<div class="clopp"><div class="row" style="justify-content:center;gap:8px"><b>${esc(v.names[op])}</b><span class="pill">${v.handCounts[op]} card${v.handCounts[op] === 1 ? '' : 's'}</span></div>
      <div data-zone="opp" class="clzone">${fan(oppCards, { w: 46, max: W * 0.8, down: !reveal, cls: 'opp' })}</div></div>
    <div class="clmid">
      <div class="clpile ${glowStock ? 'glow' : ''}" data-zone="stock" ${stockClick}>${v.stockCount ? pcard(null, 'stackd', 'style="--w:74px"') : '<div class="pcempty">empty</div>'}<span>${v.stockCount} left</span></div>
      <div class="clpile ${glowPile ? 'glow' : ''}" data-zone="pile" ${pileClick}>${v.pileCount > 1 ? pcard(null, 'under', 'style="--w:74px"') : ''}${top ? pcard(top, '', 'style="--w:74px"') : '<div class="pcempty">discard</div>'}<span>${v.kind === 'gin' ? 'discard' : 'pile'}</span></div>
      ${suitBadge}
    </div>
    ${clCaption(v)}
    ${clTurnBar(v, hint)}
    <div data-zone="me" class="clzone clme">${fan(v.hand, { w: Math.min(80, W / 4.4), max: W - 36, click, sel: CL.sel, glow, groups })}</div>
    ${dock ? `<div class="dock"><div class="row">${dock}</div></div>` : ''}`;
}
function clTap(c) {
  const v = S.classic;
  if (CL.sel === c && v.kind === 'eights' && v.turn === S.seat && v.playable.includes(c)) return clPlay(c);
  CL.sel = CL.sel === c ? null : c; buzz && buzz(10); render();
}
function clPlay(c) {
  if (!c) return;
  if (+c.slice(1) === 8) return openSheet(`<div class="panel" style="width:min(92vw,380px);text-align:center;display:flex;flex-direction:column;gap:12px"><b style="font-size:18px">Pick the next suit</b>
    <div class="clsuits">${['S', 'H', 'D', 'C'].map(s => `<button style="color:${PC_COL[s]}" onclick="closeSheet();CL.sel=null;act('c_play',{card:'${c}',suit:'${s}'})">${PC_SIGN[s]}</button>`).join('')}</div><button onclick="closeSheet()">Cancel</button></div>`);
  CL.sel = null; act('c_play', { card: c });
}
function clDo(type) { const c = CL.sel; if (!c) return; CL.sel = null; act(type, { card: c }); }

// Blackjack: the dealer at the top, both players below.
function clBlackjack(v, W) {
  const me = S.seat, myTurn = v.turn === me && S.phase === 'playing';
  let dock = '', hint = '';
  if (myTurn && v.stage === 'bet') {
    const max = v.chips[me]; CL.bet = Math.max(1, Math.min(CL.bet || 10, max));
    hint = 'How many chips do you want to bet?';
    dock = `<div style="width:100%;display:flex;flex-direction:column;gap:8px"><div class="chips-row" style="justify-content:center">${[5, 10, 25, 50].filter(x => x <= max).map(x => `<button class="${CL.bet === x ? 'primary' : ''}" onclick="CL.bet=${x};clSave();render()">${x}</button>`).join('')}<button class="${CL.bet === max ? 'primary' : ''}" onclick="CL.bet=${max};render()">All ${max}</button></div><button class="primary" style="width:100%" onclick="act('c_bet',{amount:${CL.bet}})">Bet ${CL.bet} and deal</button></div>`;
  }
  if (myTurn && v.stage === 'play') {
    const h = v.others[me] || [];
    hint = `You have ${v.totals[me]}. Hit or stand?`;
    dock = `<button class="primary" onclick="act('c_hit')">Hit</button><button onclick="act('c_stand')">Stand</button><button ${h.length === 2 && v.chips[me] >= v.bets[me] * 2 ? '' : 'disabled'} onclick="act('c_double')">Double</button>`;
  }
  const seatBox = i => {
    const h = v.others[i] || [], o = v.outcome && v.outcome[i];
    return `<div class="clbj ${v.turn === i ? 'on' : ''}"><div class="row spread"><b>${clName(v, i)}</b><span class="pill">${v.bets[i] ? 'bet ' + v.bets[i] : 'no bet yet'}</span></div>
      <div data-zone="bj${i}" class="clzone">${h.length ? fan(h, { w: Math.min(62, W / 6), max: W / 2 - 24 }) : `<div class="fan empty" style="height:${Math.min(62, W / 6) * 1.5 + 26}px"></div>`}</div>
      <div class="row spread"><span class="bjt ${v.totals[i] > 21 ? 'bust' : ''}">${h.length ? v.totals[i] : ''}</span>${o ? `<span class="bjo ${o.win > 0 ? 'win' : o.win < 0 ? 'lose' : ''}">${esc(o.res)} ${o.win > 0 ? '+' : ''}${o.win}</span>` : ''}</div></div>`;
  };
  return `<div class="clopp"><div class="row" style="justify-content:center;gap:8px"><b>Dealer</b>${v.dealer.length ? `<span class="pill">${v.dealerTotal}${v.dealer.includes(null) ? ' showing' : ''}</span>` : ''}<span class="pill">Hand ${v.handNo} of ${v.handsTotal}</span></div>
      <div class="clmid" style="margin:4px 0"><div class="clpile" data-zone="stock">${pcard(null, 'stackd', 'style="--w:52px"')}</div><div data-zone="dealer" class="clzone">${v.dealer.length ? fan(v.dealer, { w: Math.min(70, W / 5), max: W * 0.7 }) : `<div class="fan empty" style="height:${Math.min(70, W / 5) * 1.5 + 26}px"><span class="muted">Dealer</span></div>`}</div></div></div>
    ${clCaption(v)}${clTurnBar(v, hint)}
    <div class="clbjrow">${[0, 1].map(seatBox).join('')}</div>
    ${dock ? `<div class="dock"><div class="row">${dock}</div></div>` : ''}`;
}

// End of a hand, and end of the game.
function clHandOver(v) {
  let detail = '';
  if (v.kind === 'gin' && v.reveal) detail = v.reveal.hands.map((h, i) => `<div style="text-align:left"><b>${clName(v, i)}</b> <span class="muted">· ${h.deadwood} loose</span>
    <div class="clmelds">${h.melds.map(m => `<span class="grp">${m.map(c => pcard(c, 'mini')).join('')}</span>`).join('')}${h.laid && h.laid.length ? `<span class="grp laid">${h.laid.map(c => pcard(c, 'mini')).join('')}</span>` : ''}${h.dead.length ? `<span class="grp dead">${h.dead.map(c => pcard(c, 'mini')).join('')}</span>` : ''}</div></div>`).join('');
  if (v.kind === 'eights') detail = v.names.map((n, i) => `<div style="text-align:left"><b>${clName(v, i)}</b><div class="clmelds"><span class="grp">${(v.others[i] || []).map(c => pcard(c, 'mini')).join('') || '<span class="muted">out of cards!</span>'}</span></div></div>`).join('');
  const msg = v.kind === 'blackjack' ? (v.outcome || []).map((o, i) => o ? `${clName(v, i)}: ${esc(o.res)} ${o.win > 0 ? '+' : ''}${o.win}` : '').filter(Boolean).join(' · ') : esc(v.lastHand ? v.lastHand.msg : '');
  return `<div class="clover ${v.kind === 'blackjack' ? 'low' : ''}"><div class="panel">
    <b style="font-size:18px">${v.kind === 'blackjack' ? `Hand ${v.handNo} done` : 'Hand over'}</b><p style="margin:6px 0">${msg}</p>${detail}
    ${S.seat >= 0 ? `<button class="primary big" style="width:100%;margin-top:10px" onclick="CL.sel=null;act('c_next')">Next hand</button>` : ''}</div></div>`;
}
function clOver(v) {
  const vals = v.kind === 'blackjack' ? v.chips : v.score;
  const won = S.result && S.result.winner && S.players[S.seat] && S.result.winner === S.players[S.seat].name;
  return `<div class="clover"><div class="panel" style="text-align:center">
    <div style="font-size:46px">${S.result && S.result.winner ? (won ? '🏆' : '🎴') : '🤝'}</div>
    <h1 style="margin:0">${S.result && S.result.winner ? esc(S.result.winner) + ' wins!' : "It's a tie!"}</h1>
    ${v.lastHand ? `<p class="muted" style="margin:6px 0">${esc(v.lastHand.msg)}</p>` : ''}
    <div class="clscores" style="margin:10px 0">${v.names.map((n, i) => `<div><b>${clName(v, i)}</b><span><em>${vals[i]}</em> ${v.kind === 'blackjack' ? 'chips' : 'points'}</span></div>`).join('')}</div>
    ${S.seat >= 0 ? `<button class="primary big" style="width:100%" onclick="act('start')">Play again</button><button style="width:100%;margin-top:8px" onclick="act('toLobby')">Back to lobby</button>` : ''}
    <button style="width:100%;margin-top:8px" onclick="goHome()">🏠 Home</button></div></div>`;
}
function renderClassicLobby() {
  const k = CL_INFO[S.kind], full = S.players.length >= 2, o = S.classicOpts || {};
  const setting = S.kind === 'blackjack' ? `${o.hands || 10} hands` : `first to ${o.target || 100} points`;
  $('#app').innerHTML = `<div class="center">
    <div class="row spread"><button onclick="clBack()" aria-label="Back">← Back</button><h1 style="font-size:20px;margin:0">${k.name}</h1><button onclick="settingsSheet()" aria-label="Settings">⚙</button></div>
    <div class="clhero" style="align-self:center">${CL_ICONS[S.kind]}</div>
    <div class="panel"><h2 style="margin-top:0">Players</h2>
      ${[0, 1].map(i => { const p = S.players[i]; return `<div style="padding:6px 0">${p ? `<span class="dot ${p.online ? 'on' : ''}"></span><b>${esc(p.name)}</b>${i === S.seat ? ' (you)' : ''}${p.bot ? ' (computer)' : ''}` : '<span class="muted">Waiting for your friend…</span>'}</div>`; }).join('')}</div>
    <p class="muted" style="margin:0;text-align:center">${S.solo && S.kind !== 'blackjack' ? `Computer: ${o.level || 'medium'} · ` : ''}${setting}</p>
    ${!full ? `<p class="muted" style="margin:0">Your friend taps Play, 2 Players, ${k.name}, then Join.</p>` : ''}
    <button class="primary big" ${full ? '' : 'disabled'} onclick="act('start')">Start game</button>
    <button onclick="clRules('${S.kind}')">📖 How to play</button></div>`;
}

// ---------- seeing what the other player did: cards fly between hands and piles ----------
function clZone(m) {
  const mine = m.seat === S.seat;
  const side = z => z === 'hand' ? (S.classic.kind === 'blackjack' ? 'bj' + m.seat : mine ? 'me' : 'opp') : z;
  return [side(m.from), side(m.to)];
}
function clAnimate(prev, v) {
  const c = v.classic; if (!c) return;
  if (!prev || !prev.classic || prev.gameId !== v.gameId || c.seq < CL.lastSeq) { CL.lastSeq = c.seq; return; }
  const fresh = c.moves.filter(m => m.n > CL.lastSeq && m.from && m.to); CL.lastSeq = c.seq;
  if (!fresh.length) return;
  // Find the card each move lands on and hide it until the flying copy arrives.
  const claimed = new Set();
  const targets = fresh.map(m => {
    const z = document.querySelector(`[data-zone="${clZone(m)[1]}"]`); if (!z) return null;
    let x = m.card && z.querySelector(`.pc[data-c="${m.card}"]`);
    if (!x || claimed.has(x)) x = [...z.querySelectorAll('.pc:not(.under):not(.stackd)')].reverse().find(e => !claimed.has(e) && (!m.card || !e.dataset.c || e.dataset.c === m.card));
    if (x) { claimed.add(x); x.style.visibility = 'hidden'; }
    return x || null;
  });
  fresh.forEach((m, i) => {
    const [from, to] = clZone(m);
    const a = document.querySelector(`[data-zone="${from}"]`), b = document.querySelector(`[data-zone="${to}"]`), tx = targets[i];
    const land = () => { if (tx) { tx.style.visibility = ''; tx.animate([{ filter: 'brightness(1.6)' }, { filter: 'none' }], { duration: 300 }); } };
    if (!a || !b) return land();
    const ra = a.getBoundingClientRect(), rb = (tx || b).getBoundingClientRect();
    const showFace = m.card && !(m.kind === 'draw' && m.seat !== S.seat);
    const fly = document.createElement('div'); fly.className = 'clfly';
    fly.innerHTML = pcard(showFace ? m.card : null, '', 'style="--w:66px;position:static"');
    document.body.appendChild(fly);
    const sx = ra.left + ra.width / 2 - 33, sy = ra.top + ra.height / 2 - 50, ex = rb.left + rb.width / 2 - 33, ey = rb.top + rb.height / 2 - 50;
    fly.style.transform = `translate(${sx}px,${sy}px)`; fly.style.opacity = '0';
    setTimeout(() => {
      fly.style.opacity = '1';
      if (i === 0 || m.kind !== 'deal') beep && beep('buy');
      const an = fly.animate([{ transform: `translate(${sx}px,${sy}px) rotate(-8deg) scale(.9)` }, { transform: `translate(${(sx + ex) / 2}px,${Math.min(sy, ey) - 40}px) rotate(6deg) scale(1.12)`, offset: .55 }, { transform: `translate(${ex}px,${ey}px) rotate(0) scale(1)` }], { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)' });
      an.onfinish = () => { fly.remove(); land(); };
    }, i * 260);
  });
}
function classicUpdate(prev, v) {
  try { clAnimate(prev, v); } catch {}
  if (!prev || v.seat < 0) return;
  if (prev.phase !== 'over' && v.phase === 'over') { const won = v.result && v.result.winner && v.players[v.seat] && v.result.winner === v.players[v.seat].name; beep(won ? 'win' : 'lose'); buzz(won ? [60, 40, 60, 40, 120] : 200); return; }
  if (v.phase === 'playing' && v.turn === v.seat && prev.turn !== v.turn) { setTimeout(() => { beep('turn'); buzz(40); }, 500); }
}
// Keep the fans the right size when the phone turns.
let clResize = null;
addEventListener('resize', () => { clearTimeout(clResize); clResize = setTimeout(() => { if (S && S.kind && S.kind !== 'apes' && S.seat >= 0 && S.phase !== 'lobby') render(); }, 150); });

// When a friend has set up a game, show it at the top of the Games page.
(function () {
  if (typeof renderLibrary !== 'function') return;
  const base = renderLibrary;
  renderLibrary = function () {
    base();
    const box = document.querySelector('#app .home'); if (!box) return;
    if (!soloPick && clWaiting()) {
      const k = CL_INFO[S.kind] ? S.kind : null;
      box.insertAdjacentHTML('afterbegin', `<button class="big sub primary" onclick="${k ? `CL.kind='${k}';clJoin(false)` : "view='mode';render()"}">🔔 Join ${esc(S.players[0].name)}'s game<small>${k ? CL_INFO[k].name : 'Apes Together Strong'} is set up and waiting for you</small></button>`);
    }
  };
})();

(function () { // styles for the classic games
  const st = document.createElement('style');
  st.textContent = `
.clicon{width:56px;height:56px;flex:0 0 56px}.clhero .clicon{width:110px;height:110px}
.pc{--w:70px;position:absolute;bottom:0;width:var(--w);height:calc(var(--w)*1.42);border-radius:calc(var(--w)*.1);background:#fbfbf6;border:2px solid #000;box-shadow:0 3px 0 #000,0 6px 14px #0008;
  transform:translateY(var(--y,0)) rotate(var(--rot,0deg));transform-origin:50% 120%;transition:transform .18s ease,box-shadow .18s;font-family:Georgia,'Times New Roman',serif;overflow:hidden;color:#111;cursor:pointer;user-select:none}
.pc .ix{position:absolute;left:5%;top:3%;font-weight:900;font-size:calc(var(--w)*.2);line-height:.95;text-align:center}
.pc .ix.br{left:auto;top:auto;right:5%;bottom:3%;transform:rotate(180deg)}
.pc .pip{position:absolute;transform:translate(-50%,-50%);font-size:calc(var(--w)*.2);line-height:1}
.pc .ace{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:calc(var(--w)*.62);line-height:1}
.pc .face{position:absolute;inset:16% 18%;border-radius:calc(var(--w)*.06);background:linear-gradient(160deg,color-mix(in srgb,var(--fc) 22%,#fff),color-mix(in srgb,var(--fc) 8%,#fff));border:2px solid var(--fc);display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--fc)}
.pc .face b{font-size:calc(var(--w)*.42);line-height:.9}.pc .face em{font-style:normal;font-size:calc(var(--w)*.24);line-height:1}
.pc.down{background:#050505;border-color:#000}.pc.down.under{background:#e9e9e1}.pc.down.under i{display:none}
.pc.down i{position:absolute;inset:6%;border-radius:calc(var(--w)*.07);border:2px solid #2bff88;background:repeating-linear-gradient(45deg,#0b0b0b 0 5px,#123d25 5px 6px),repeating-linear-gradient(-45deg,transparent 0 5px,#123d25 5px 6px)}
.pc.down i::after{content:'';position:absolute;left:50%;top:50%;width:46%;height:46%;transform:translate(-50%,-50%);background:no-repeat center/contain url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 110'%3E%3Cg fill='%23fff' stroke='%23000' stroke-width='3'%3E%3Crect x='38' y='22' width='44' height='64' rx='6' transform='rotate(-24 60 100)'/%3E%3Crect x='38' y='22' width='44' height='64' rx='6'/%3E%3Crect x='38' y='22' width='44' height='64' rx='6' transform='rotate(24 60 100)'/%3E%3C/g%3E%3C/svg%3E")}
.fan{position:relative;margin:0 auto}.fan.empty{display:grid;place-items:center}
.fan .pc.sel{transform:translateY(calc(var(--y,0px) - 34px)) rotate(0deg) scale(1.32);z-index:60!important;box-shadow:0 0 0 3px var(--accent),0 10px 24px #000c}
.fan .pc.glow{box-shadow:0 0 0 3px var(--accent),0 3px 0 #000}
.fan .pc.g0{border-bottom:5px solid #2bff88}.fan .pc.g1{border-bottom:5px solid #2f8cff}.fan .pc.g2{border-bottom:5px solid #ff4fd8}.fan .pc.g3{border-bottom:5px solid #ffb020}
.fan.opp .pc{transform-origin:50% -20%}
.cltable{position:relative;z-index:0;max-width:560px;margin:0 auto;padding:6px 12px 120px;display:flex;flex-direction:column;gap:6px}
.clscores{display:flex;gap:8px}.clscores>div{flex:1;background:var(--panel2);border:2px solid #000;border-radius:14px;padding:6px 10px;display:flex;justify-content:space-between;align-items:center;box-shadow:0 3px 0 #000}
.clscores>div.on{border-color:var(--accent)}.clscores em{font-style:normal;font-weight:900;color:var(--accent);font-size:18px}
.clopp{background:var(--panel);border-radius:16px;padding:8px}
.clzone{display:flex;justify-content:center;min-height:40px}
.clmid{display:flex;gap:16px;justify-content:center;align-items:center;margin:6px 0}
.clpile{position:relative;width:78px;height:${78 * 1.42 + 22}px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;border-radius:12px;font-size:12px;color:var(--muted)}
.clpile .pc{left:2px;bottom:20px}.clpile .pc.under{transform:translate(3px,3px) rotate(4deg);opacity:.9}.clpile .pc.stackd{box-shadow:2px 2px 0 #000,4px 4px 0 #222,6px 6px 0 #000}
.clpile.glow .pc{box-shadow:0 0 0 3px var(--accent),0 0 18px var(--accent)}.clpile.glow{animation:clpulse 1.2s ease-in-out infinite}
.pcempty{width:74px;height:105px;border:2px dashed #444;border-radius:8px;display:grid;place-items:center;margin-bottom:20px}
@keyframes clpulse{50%{transform:scale(1.05)}}
.clsuit{display:flex;flex-direction:column;align-items:center;font-size:44px;line-height:1;min-width:74px;background:var(--panel2);border:2px solid #000;border-radius:16px;padding:8px 6px;box-shadow:0 3px 0 #000}
.clsuit small{font-size:11px;color:var(--muted);margin-top:4px;text-align:center}
.clsuits{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.clsuits button{font-size:40px;padding:12px 0;background:#fbfbf6}
.clcap{font-size:13px;color:var(--muted);text-align:center;min-height:36px}.clcap .new{color:var(--text);font-weight:700;font-size:15px;animation:clin .4s ease}
@keyframes clin{from{opacity:0;transform:translateY(6px)}}
.clturn{text-align:center;font-weight:900;font-size:17px;padding:6px;border-radius:14px;background:var(--panel2);border:2px solid #000}
.clturn.mine{background:var(--accent);color:#04140b}.clturn small{display:block;font-weight:600;font-size:13px;opacity:.85}
.dots{display:inline-flex;gap:3px;margin-left:6px}.dots i{width:6px;height:6px;border-radius:50%;background:currentColor;animation:cldot 1s infinite}.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}
@keyframes cldot{50%{opacity:.2}}
.clme{padding-top:30px}
.clbjrow{display:grid;grid-template-columns:1fr 1fr;gap:8px}.clbj .fan,[data-zone=dealer] .fan{margin-bottom:12px}.clbj{background:var(--panel);border-radius:16px;padding:8px;border:2px solid transparent}.clbj.on{border-color:var(--accent)}
.bjt{font-weight:900;font-size:22px;color:var(--accent)}.bjt.bust{color:var(--danger)}
.bjo{font-weight:900;border-radius:999px;padding:2px 8px;background:var(--panel2)}.bjo.win{background:var(--accent);color:#000}.bjo.lose{background:var(--danger)}
.clover{position:fixed;inset:0;z-index:8;background:#000a;animation:clin .35s 1s both;display:flex;align-items:center;justify-content:center;padding:16px}.clover.low{align-items:flex-end;background:transparent;pointer-events:none;padding-bottom:calc(16px + env(safe-area-inset-bottom))}.clover.low .panel{pointer-events:auto;box-shadow:0 -6px 30px #000}
.clover .panel{width:min(94vw,460px);max-height:88vh;overflow:auto;border:2px solid var(--accent)}
.clmelds{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 8px}.clmelds .grp{display:flex;padding:3px;border-radius:8px;background:#1e3a2a}.clmelds .grp.dead{background:#3a1e24}.clmelds .grp.laid{background:#1e2a3a}
.pc.mini{--w:34px;position:relative;bottom:auto;transform:none;margin-right:-12px;box-shadow:0 2px 0 #000}.grp .pc.mini:last-child{margin-right:0}
.clfly{position:fixed;left:0;top:0;z-index:30;pointer-events:none;width:66px;transition:opacity .1s}.clfly .pc{position:relative!important;transform:none}
`;
  document.head.appendChild(st);
})();
