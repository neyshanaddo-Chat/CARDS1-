// Card Studio > Music & sounds: pick each character's theme tune, each card's sound effects, and each game's music.
// Runs inside maker.html (and phone-studio.html), using its $, esc, DEFS, DEVICE, imgSrc and view().
(function () {
  const SS = { tab: 'chars', q: '', sel: null, draft: null, msg: '' };
  window.SS = SS;
  const T = id => DBSound.THEMES.find(t => t.id === id) || DBSound.THEMES[0];
  const sfxName = id => { const s = DBSound.SFX.find(x => x[0] === id); return s ? s[1] + ' ' + s[2] : id; };
  const TYPE_NAME = { Hero: 'Hero', Villain: 'Villain', Power: 'Super Power', Gear: 'Equipment', Place: 'Location', Boss: 'Super-Villain', Character: 'Character', Starter: 'Starter', Weakness: 'Weakness' };
  const list = () => {
    const all = Object.values(DEFS).filter(c => !c.deleted && !c.placeholder);
    const q = SS.q.trim().toLowerCase();
    const l = SS.tab === 'chars' ? all.filter(c => c.type === 'Character') : all.filter(c => c.type !== 'Character' && (!q || c.name.toLowerCase().includes(q)));
    return l.sort((a, b) => (a.custom === b.custom ? 0 : a.custom ? -1 : 1) || a.name.localeCompare(b.name));
  };
  const thumb = c => c.image ? `<img alt="" src="${esc(imgSrc(c.image))}" style="width:44px;aspect-ratio:2/3;object-fit:cover;border-radius:6px;flex:0 0 auto;background:#111">` : `<div style="width:44px;aspect-ratio:2/3;border-radius:6px;background:var(--panel2);display:grid;place-items:center;flex:0 0 auto">🃏</div>`;
  const playBtn = (spec, label) => { const on = DBSound.playing() === spec.theme + ':' + (spec.seed | 0); return `<button aria-label="${on ? 'Stop' : 'Play'} ${esc(label)}" class="${on ? 'primary' : ''}" style="padding:10px 14px;border-radius:999px" onclick="event.stopPropagation();SSplay('${spec.theme}',${spec.seed | 0})">${on ? '■' : '▶'}</button>`; };
  window.SSplay = (theme, seed) => { if (DBSound.playing() === theme + ':' + seed) DBSound.stop(); else { if (!DBSound.prefs.musicOn) DBSound.set('music', true); DBSound.music({ theme, seed }); } render(); };

  function render() {
    if (SS.sel) return editor();
    const games = DBSound.GAMES.map(g => DBSound.forGame(g.id));
    const rows = SS.tab === 'games'
      ? games.map(g => `<div class="item" style="cursor:pointer" onclick="SSopen('game','${g.id}')"><div style="width:44px;font-size:30px;text-align:center">${g.emoji}</div>
          <div style="flex:1;min-width:0"><b>${esc(g.name)}</b><div class="muted" style="font-size:13px">${T(g.music.theme).emoji} ${esc(T(g.music.theme).name)} · tune ${g.music.seed}${g.custom ? ' · <span style="color:var(--accent)">your pick</span>' : ''}</div></div>${playBtn(g.music, g.name)}</div>`).join('')
      : list().map(c => { const s = DBSound.forCard(c), t = T(s.music.theme);
        return `<div class="item" style="cursor:pointer" onclick="SSopen('card','${esc(c.id)}')">${thumb(c)}<div style="flex:1;min-width:0"><b>${esc(c.name)}</b>
          <div class="muted" style="font-size:13px">${esc(TYPE_NAME[c.type] || c.type)}${c.custom ? ' · yours' : ''} · ${t.emoji} ${esc(t.name)} · ${esc(sfxName(s.sfx[c.type === 'Character' ? 'ability' : 'play']))}${s.custom ? ' · <span style="color:var(--accent)">your pick</span>' : ''}</div></div>${playBtn(s.music, c.name)}</div>`; }).join('');
    $('#app').innerHTML = `
    <div class="row" style="justify-content:space-between"><h1>Music &amp; sounds</h1><button onclick="SSback()">← Back</button></div>
    <p class="muted" style="margin:4px 0 12px">Every character has its own theme tune and every card its own sounds, made on the phone (no internet needed). Tap one to change it. ▶ plays the tune.</p>
    <div class="panel">${DBSound.controls('SSrender()')}</div>
    <div class="row" style="gap:6px;margin:14px 0 10px;flex-wrap:wrap">${[['chars', '🦸 Characters'], ['games', '🎮 Games'], ['cards', '🃏 Cards']].map(([k, n]) => `<button class="${SS.tab === k ? 'primary' : ''}" style="border-radius:999px;flex:1" onclick="SS.tab='${k}';SS.q='';SSrender()">${n}</button>`).join('')}</div>
    ${SS.tab === 'cards' ? `<input id="ssq" placeholder="Search cards" value="${esc(SS.q)}" oninput="SS.q=this.value;SSlist()" style="margin-bottom:10px">` : ''}
    <div class="list" id="sslist">${rows || '<p class="muted">Nothing here yet.</p>'}</div>`;
  }
  window.SSlist = () => { const q = SS.q; render(); const i = $('#ssq'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length); } };
  window.SSrender = render;
  window.SSback = () => { DBSound.stop(); SS.sel = null; view(); scrollTo(0, 0); };
  window.SSopen = (kind, id) => {
    const cur = kind === 'game' ? DBSound.forGame(id) : DBSound.forCard(DEFS[id]);
    SS.sel = { kind, id }; SS.msg = '';
    SS.draft = { music: { ...cur.music }, sfx: { ...cur.sfx }, charMusic: cur.charMusic };
    render(); scrollTo(0, 0);
  };
  function editor() {
    const { kind, id } = SS.sel, d = SS.draft, c = kind === 'card' ? DEFS[id] : null, g = kind === 'game' ? DBSound.forGame(id) : null;
    const events = kind === 'game' ? DBSound.GAME_EVENTS : DBSound.CARD_EVENTS(c);
    const name = c ? c.name : g.name, on = DBSound.playing() === d.music.theme + ':' + (d.music.seed | 0);
    $('#app').innerHTML = `
    <div class="row" style="justify-content:space-between"><h1 style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(name)}</h1><button onclick="SSclose()">← Back</button></div>
    <div class="row" style="gap:12px;margin:6px 0 4px">${c ? thumb(c) : `<div style="font-size:34px">${g.emoji}</div>`}<p class="muted" style="margin:0;flex:1">${c ? (c.type === 'Character' ? 'Their theme plays on their turn, and their sound plays when they use their ability.' : 'These sounds play for both players when this card is used.') : 'This music plays in the lobby and during the game. Sounds play on both phones.'}</p></div>
    <h2>Theme music</h2>
    <div class="panel">
      <div class="cc-grid">${DBSound.THEMES.map(t => `<button class="cc-tile ${d.music.theme === t.id ? 'on' : ''}" style="padding:10px 8px;text-align:center" onclick="SSset('theme','${t.id}')"><div style="font-size:26px">${t.emoji}</div><span style="padding:4px 0 0">${esc(t.name)}</span></button>`).join('')}</div>
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
        <button style="border-radius:999px" aria-label="Previous tune" onclick="SSset('seed',${Math.max(0, (d.music.seed | 0) - 1)})">◀</button>
        <b style="min-width:76px;text-align:center">Tune ${d.music.seed | 0}</b>
        <button style="border-radius:999px" aria-label="Next tune" onclick="SSset('seed',${Math.min(9999, (d.music.seed | 0) + 1)})">▶</button>
        <button style="border-radius:999px" onclick="SSset('seed',Math.floor(Math.random()*10000))">🎲 New tune</button>
        <button class="${on ? 'primary' : ''}" style="border-radius:999px;margin-left:auto" onclick="SSplay('${d.music.theme}',${d.music.seed | 0})">${on ? '■ Stop' : '▶ Play'}</button>
      </div>
      <p class="muted" style="font-size:13px;margin:8px 0 0">Each style has thousands of tunes. Tap 🎲 until you find one that fits.</p>
      ${g && id === 'apes' ? `<label class="check" style="margin-top:12px"><input type="checkbox" ${d.charMusic ? 'checked' : ''} onchange="SS.draft.charMusic=this.checked"> Play each player's character theme on their turn</label>` : ''}
    </div>
    <h2>Sound effects</h2>
    <div class="panel" style="display:flex;flex-direction:column;gap:10px">${events.map(([e, label]) => `<div class="row" style="gap:8px"><span style="flex:0 0 38%;font-size:14px">${esc(label)}</span>
      <select style="flex:1;min-width:0" onchange="SS.draft.sfx['${e}']=this.value;DBSound.sfx(this.value)">${DBSound.SFX.map(([sid, em, n]) => `<option value="${sid}" ${d.sfx[e] === sid ? 'selected' : ''}>${em} ${esc(n)}</option>`).join('')}</select>
      <button aria-label="Test ${esc(label)}" style="border-radius:999px;padding:10px 14px" onclick="DBSound.sfx(SS.draft.sfx['${e}'])">▶</button></div>`).join('')}</div>
    <p></p>
    <div class="row" style="gap:8px"><button class="primary" style="flex:1" onclick="SSsave()">Save</button><button onclick="SSsave(true)">Use automatic</button></div>
    <p class="${/^Saved/.test(SS.msg) ? 'muted' : 'err'}" id="sserr">${esc(SS.msg)}</p>`;
  }
  window.SSset = (k, v) => {
    const d = SS.draft, was = DBSound.playing() === d.music.theme + ':' + (d.music.seed | 0);
    if (k === 'theme') d.music.theme = v; else d.music.seed = v | 0;
    if (was || k === 'theme' || k === 'seed') { if (!DBSound.prefs.musicOn) DBSound.set('music', true); DBSound.music(d.music); }
    render();
  };
  // Only the sounds shown on this page are saved, so the rest keep following the automatic picks.
  function soundToSave() {
    const { kind, id } = SS.sel, d = SS.draft, evs = (kind === 'game' ? DBSound.GAME_EVENTS : DBSound.CARD_EVENTS(DEFS[id])).map(e => e[0]);
    return { music: d.music, sfx: Object.fromEntries(evs.map(e => [e, d.sfx[e]])), ...(kind === 'game' ? { charMusic: !!d.charMusic } : {}) };
  }
  window.SSclose = () => { DBSound.stop(); SS.sel = null; render(); };
  window.SSsave = async auto => {
    const { kind, id } = SS.sel;
    SS.msg = 'Saving…'; render();
    const body = { type: 'soundSet', target: kind, id, device: DEVICE, sound: auto ? null : soundToSave() };
    const j = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ error: 'Could not reach the game.' }));
    if (j.error) { SS.msg = j.error; return render(); }
    if (j.games) DBSound.setSaved({ games: j.games });
    const r = await fetch('/api/cards').then(r => r.json()).catch(() => null);
    if (r && r.cards) DEFS = r.cards;
    if (auto) { SS.sel = null; DBSound.stop(); SSopen(kind, id); }
    SS.msg = auto ? 'Saved. Back to the automatic sounds.' : 'Saved. Both phones use these sounds from now on.'; render();
  };
  // Open the page, or jump straight to one card's sounds.
  window.soundStudio = async focus => {
    const j = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'sounds' }) }).then(r => r.json()).catch(() => ({}));
    if (j.games) DBSound.setSaved(j);
    SS.sel = null; SS.msg = '';
    if (focus && DEFS[focus]) return SSopen('card', focus);
    render(); scrollTo(0, 0);
  };
})();
