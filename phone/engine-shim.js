// ---- Phone version: the whole game runs inside this page, so no laptop is needed. ----
// This file is wrapped around the game logic from server.js by tools/build-phone.js.
// NET.mode is 'local' (this phone runs the game) or 'guest' (this phone plays on a friend's phone over WebRTC).
const BASE_CARDS = 'base', CUSTOM_CARDS = 'custom', SAVE_PATH = 'save';
const fs = {
  readFileSync(p) { if (p === BASE_CARDS) return CARDS_JSON; if (/effects\.json$/.test(p)) return EFFECTS_JSON; const v = (() => { try { return localStorage.getItem('hdb-fs:' + p); } catch { return null; } })(); if (v == null) throw new Error('none'); return v; },
  writeFileSync(p, d) { if (d && d.b64) { const e = (path.extname(p).slice(1) || 'jpg'); IMGS[path.basename(p)] = 'data:image/' + (e === 'jpg' ? 'jpeg' : e) + ';base64,' + d.b64; return; } if (/(save|accounts\.json|learned\.json|lab\.json|tweaks\.json|custom)(\.tmp)?$/.test(p)) try { localStorage.setItem('hdb-fs:' + p, d); } catch {} },
  renameSync(a, b) { try { const v = localStorage.getItem('hdb-fs:' + a); if (v != null) { localStorage.setItem('hdb-fs:' + b, v); localStorage.removeItem('hdb-fs:' + a); } } catch {} },
  existsSync() { return false; }, mkdirSync() {}, readdirSync() { return []; },
};
const path = { join: (...a) => a.join('/'), dirname: p => { const i = String(p).lastIndexOf('/'); return i < 0 ? '.' : String(p).slice(0, i); }, basename: p => String(p).split('/').pop(), extname: p => (String(p).match(/\.[^.]*$/) || [''])[0] };
const crypto = { randomInt: (a, b) => a + Math.floor(Math.random() * (b - a)), randomBytes: n => { const h = Array.from({ length: n }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join(''); return { toString: e => e === 'base64url' ? btoa(h).replace(/[+/=]/g, '').slice(0, Math.ceil(n * 4 / 3)) : h }; } };
const IMAGES_DIR = '', CARDS_DIR = '';
// Card images made in Card Studio are kept inside the card itself (data: links), since there's no laptop to store files.
const IMGS = {};
const Buffer = { from: (s, enc) => ({ b64: String(s) }), isBuffer: () => false };
/*LOGIC*/
function phoneSaveCard(body) {
  const card = saveCustomCard(body);
  const list = readJson(CUSTOM_CARDS, []);
  const fix = u => (typeof u === 'string' && u.startsWith('cards/images/') && IMGS[u.slice(13)]) || u;
  for (const c of list) { c.image = fix(c.image); if (c.design && c.design.rawImage) c.design.rawImage = fix(c.design.rawImage); }
  try { localStorage.setItem('hdb-fs:' + CUSTOM_CARDS, JSON.stringify(list)); } catch (e) { throw new Error('The phone is out of space for card pictures. Delete a card or use a smaller photo.'); }
  for (const k in IMGS) delete IMGS[k];
  DEFS = { ...DEFS, ...loadDefs() };
  return list.find(c => c.id === card.id) || card;
}
function phonePhotos() {
  const out = [];
  for (const c of readJson(CUSTOM_CARDS, []).slice().reverse()) { if (c.deleted) continue; if (c.design && c.design.rawImage) out.push(c.design.rawImage); else if (!c.design && c.image) out.push(c.image); }
  return [...new Set(out)];
}
window.ENGINE = { classic: CLASSIC, act: (t, a) => act(t, a), broadcast: () => broadcast(), clients, viewFor: t => viewFor(t), game: () => game, defs: () => DEFS, defsVersion: () => defsVersion };

window.NET = { mode: 'local', pc: null, dc: null, seq: 0, pending: new Map(), sub: null, hostDefsVersion: null, remote: null, peerName: '' };
const realFetch = window.fetch ? window.fetch.bind(window) : null;
window.fetch = async (url, opt = {}) => {
  const body = opt.body ? JSON.parse(opt.body) : {};
  const res = (code, j) => ({ ok: code < 300, status: code, json: async () => j });
  const own = () => { if (!isOwnerDevice(body.device)) throw new Error('Only the owner can make cards.'); };
  const local = f => { try { const j = f(); broadcast(); return res(200, { ok: true, ...j }); } catch (e) { return res(400, { error: e.message }); } };
  if (NET.mode !== 'guest' && opt.method === 'POST' && url === '/api/cards') return local(() => { own(); return { card: phoneSaveCard(body) }; });
  if (NET.mode !== 'guest' && url === '/api/cards/delete') return local(() => { own(); deleteCustomCard(String(body.id)); return {}; });
  if (url === '/api/effects') return res(200, { effects: EFFECTS });
  if (String(url).startsWith('/api/photos')) { const dev = decodeURIComponent((String(url).split('device=')[1] || '')); return isOwnerDevice(dev) ? res(200, { photos: phonePhotos() }) : res(403, { error: 'Only the owner can see uploaded photos.' }); }
  if (String(url).startsWith('/api/cards')) return res(200, { version: NET.mode === 'guest' && NET.hostDefsVersion != null ? NET.hostDefsVersion : defsVersion, cards: DEFS });
  if (url === '/api/action') {
    if (NET.mode === 'guest') return NET.request(body).then(r => res(r.ok ? 200 : 400, r.j));
    try { const out = act(String(body.token || ''), body); broadcast(); return res(200, { ok: true, ...out }); } catch (e) { return res(400, { error: e.message }); }
  }
  if (realFetch && !String(url).startsWith('/api/')) return realFetch(url, opt);
  return res(404, { error: 'Not available on the phone version.' });
};
window.EventSource = class {
  constructor(u) {
    this.token = decodeURIComponent((String(u).split('token=')[1] || ''));
    if (NET.mode === 'guest') { NET.sub = this; NET.send({ t: 'sub', token: this.token }); return; }
    this.c = { token: this.token, res: { write: s => { if (s.startsWith('data: ')) setTimeout(() => this.onmessage && this.onmessage({ data: s.slice(6) }), 0); } } };
    clients.add(this.c); setTimeout(broadcast, 0);
  }
  close() { if (this.c) clients.delete(this.c); if (NET.sub === this) NET.sub = null; }
};

// ---------- WebRTC: phone to phone, signalled by QR codes (no internet needed) ----------
NET.send = m => { try { if (NET.dc && NET.dc.readyState === 'open') NET.dc.send(JSON.stringify(m)); } catch {} };
NET.request = body => new Promise(ok => {
  const id = ++NET.seq; NET.pending.set(id, ok); NET.send({ t: 'req', id, body });
  setTimeout(() => { if (NET.pending.has(id)) { NET.pending.delete(id); ok({ ok: false, j: { error: "Lost touch with your friend's phone." } }); } }, 8000);
});
function iceDone(pc) { return new Promise(ok => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 3000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); }); }
// Shrink an SDP to the few parts that matter so it fits in a QR code that a phone camera reads easily.
function packSDP(sdp, kind) {
  const g = re => (sdp.match(re) || [])[1] || '';
  const cands = [...sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ (host|srflx)/gi)].map(m => (m[3] === 'host' ? 'h' : 's') + m[1] + ':' + m[2]);
  return ['DB1', kind, g(/a=ice-ufrag:(\S+)/), g(/a=ice-pwd:(\S+)/), g(/a=fingerprint:sha-256 (\S+)/).replace(/:/g, ''), [...new Set(cands)].slice(0, 8).join(',')].join('|');
}
function unpackSDP(code) {
  const [tag, kind, ufrag, pwd, fp, cands] = String(code).trim().split('|');
  if (tag !== 'DB1' || !ufrag || !pwd || !fp) throw new Error("That isn't a Deck Builder code.");
  const fpc = fp.match(/../g).join(':').toUpperCase();
  const lines = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    'a=ice-ufrag:' + ufrag, 'a=ice-pwd:' + pwd, 'a=ice-options:trickle', 'a=fingerprint:sha-256 ' + fpc, 'a=setup:' + (kind === 'O' ? 'actpass' : 'active'), 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144'];
  (cands || '').split(',').filter(Boolean).forEach((c, i) => { const t = c[0] === 's' ? 'srflx' : 'host'; const k = c.slice(1).lastIndexOf(':'); const ip = c.slice(1, k + 1), port = c.slice(k + 2);
    lines.push(`a=candidate:${i + 1} 1 udp ${t === 'host' ? 2122260223 - i : 1686052607 - i} ${ip} ${port} typ ${t}` + (t === 'srflx' ? ' raddr 0.0.0.0 rport 0' : '') + ' generation 0'); });
  lines.push('a=end-of-candidates');
  return { kind, sdp: lines.join('\r\n') + '\r\n' };
}
NET.reset = () => { try { NET.dc && NET.dc.close(); } catch {} try { NET.pc && NET.pc.close(); } catch {} NET.pc = NET.dc = null; };
// Host side: this phone runs the game; the friend's phone sends actions and gets its own view back.
NET.hostOffer = async () => {
  NET.reset();
  const pc = NET.pc = new RTCPeerConnection({ iceServers: [] });
  const dc = NET.dc = pc.createDataChannel('game', { ordered: true });
  dc.onopen = () => { NET.onStatus && NET.onStatus('connected'); };
  dc.onclose = () => { if (NET.remote) { clients.delete(NET.remote); NET.remote = null; broadcast(); } NET.onStatus && NET.onStatus('closed'); };
  dc.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'req') { let r; try { const out = act(String(m.body.token || ''), m.body); broadcast(); r = { ok: true, j: { ok: true, ...out } }; } catch (err) { r = { ok: false, j: { error: err.message } }; } NET.send({ t: 'res', id: m.id, ...r }); }
    if (m.t === 'sub') { if (NET.remote) clients.delete(NET.remote); NET.remote = { token: String(m.token || ''), res: { write: s => { if (s.startsWith('data: ')) NET.send({ t: 'view', v: s.slice(6) }); } } }; clients.add(NET.remote); broadcast(); }
    if (m.t === 'hello') { NET.peerName = String(m.name || '').slice(0, 20); NET.onStatus && NET.onStatus('hello'); }
  };
  await pc.setLocalDescription(await pc.createOffer()); await iceDone(pc);
  return packSDP(pc.localDescription.sdp, 'O');
};
NET.hostAccept = async code => { const d = unpackSDP(code); if (d.kind !== 'A') throw new Error("Scan your friend's reply code (it appears after they scan yours)."); await NET.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }); };
// Guest side: scan the host's code, show a reply code, then play on the host's phone.
NET.guestAnswer = async code => {
  const d = unpackSDP(code); if (d.kind !== 'O') throw new Error("Scan the code on your friend's Host screen.");
  NET.reset();
  const pc = NET.pc = new RTCPeerConnection({ iceServers: [] });
  pc.ondatachannel = e => {
    const dc = NET.dc = e.channel;
    dc.onopen = () => { NET.mode = 'guest'; NET.onStatus && NET.onStatus('connected'); };
    dc.onclose = () => { NET.mode = 'local'; NET.onStatus && NET.onStatus('closed'); };
    dc.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'res') { const f = NET.pending.get(m.id); if (f) { NET.pending.delete(m.id); f({ ok: m.ok, j: m.j }); } }
      if (m.t === 'view') { try { NET.hostDefsVersion = JSON.parse(m.v).defsVersion; } catch {} NET.sub && NET.sub.onmessage && NET.sub.onmessage({ data: m.v }); } };
  };
  await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
  await pc.setLocalDescription(await pc.createAnswer()); await iceDone(pc);
  return packSDP(pc.localDescription.sdp, 'A');
};
window.confirm = window.confirm || (() => true);
