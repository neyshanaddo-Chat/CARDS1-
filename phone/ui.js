// ---- Phone version screens: host / join a friend's phone, and pass-the-phone. Runs after the main app script. ----
(function () {
  const H = window.HOT = { tokens: null, shown: null };
  try { H.tokens = JSON.parse(localStorage.getItem('hdb-pass') || 'null'); } catch {} // keep pass-the-phone going after a reload
  const scanSupported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  let stream = null, scanning = false;
  function stopCam() { scanning = false; if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
  async function getCam() { if (!stream) stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); return stream; }
  // Read a QR code from the camera (BarcodeDetector where Chrome has it, jsQR otherwise).
  async function scanInto(box, onCode) {
    box.innerHTML = `<video playsinline muted style="width:100%;max-height:52vh;border-radius:14px;border:2px solid #000;background:#000"></video><canvas hidden></canvas>`;
    const video = box.querySelector('video'), cv = box.querySelector('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    try { video.srcObject = await getCam(); await video.play(); } catch { return photoInto(box, onCode); }
    const det = ('BarcodeDetector' in window) ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
    scanning = true;
    const tick = async () => {
      if (!scanning) return;
      try {
        let txt = null;
        if (det) { const r = await det.detect(video); if (r && r[0]) txt = r[0].rawValue; }
        else if (video.videoWidth) { cv.width = video.videoWidth; cv.height = video.videoHeight; cx.drawImage(video, 0, 0); const img = cx.getImageData(0, 0, cv.width, cv.height); const r = jsQR(img.data, img.width, img.height); if (r) txt = r.data; }
        txt = txt && fromText(txt); if (txt && txt.startsWith('DB1|')) { scanning = false; return onCode(txt); }
      } catch {}
      setTimeout(tick, 180);
    };
    tick();
  }
  // Codes travel as links, so a normal camera app opens the game: ...phone.html#j=<code> (join) or #r=<code> (reply).
  const appURL = () => location.href.split('#')[0].split('?')[0];
  const asLink = (kind, code) => appURL() + '#' + kind + '=' + code.split('|').join('~');
  const fromText = t => { t = String(t || '').trim(); const m = t.match(/#[jr]=([^\s]+)/); if (m) t = decodeURIComponent(m[1]); return t.split('~').join('|'); };
  window.__fromText = fromText;
  // Without a live camera (e.g. an http address), take a photo of the code instead and read it from the picture.
  function photoInto(box, onCode) {
    box.innerHTML = `<label class="primary big" style="display:block;width:100%;box-sizing:border-box;padding:16px;border-radius:14px;background:var(--ok,#2bff88);color:#000;font-weight:700;cursor:pointer">📷 Take a photo of the code<input type="file" accept="image/*" capture="environment" hidden></label><p class="muted" id="photomsg" style="margin:6px 0 0;font-size:13px">Hold the phone so the code fills most of the photo.</p>`;
    box.querySelector('input').onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      const msg = box.querySelector('#photomsg'); msg.textContent = 'Reading the code…';
      const txt = await readQRFromFile(f).catch(() => null);
      const code = txt && fromText(txt);
      if (code && code.startsWith('DB1|')) return onCode(code);
      msg.textContent = "Couldn't find the code in that photo. Try again a little closer."; e.target.value = '';
    };
  }
  async function readQRFromFile(f) {
    const img = await createImageBitmap(f);
    if ('BarcodeDetector' in window) { try { const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(img); if (r && r[0]) return r[0].rawValue; } catch {} }
    for (const max of [1000, 1600, 700]) {
      const k = Math.min(1, max / Math.max(img.width, img.height)); const w = Math.round(img.width * k), h = Math.round(img.height * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, w, h);
      const r = jsQR(cx.getImageData(0, 0, w, h).data, w, h); if (r) return r.data;
    }
    return null;
  }
  const qrSVG = text => { const q = qrcode(0, 'L'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 5, margin: 2 }); };
  const pasteBox = (label, fn) => `<details style="width:100%"><summary class="muted" style="font-size:13px">${label}</summary>
    <textarea id="pastecode" rows="3" style="margin-top:6px" placeholder="Paste the code here"></textarea><button style="width:100%;margin-top:6px" onclick="${fn}(document.getElementById('pastecode').value)">Use this code</button></details>`;
  const panel = inner => openSheet(`<div class="panel" style="width:min(94vw,440px);max-height:90vh;overflow:auto;display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center">${inner}</div>`);
  const closeAll = () => { stopCam(); closeSheet(); };
  window.phoneClose = closeAll;

  // Host: show my code, then scan my friend's reply.
  window.hostSheet = async () => {
    panel('<b style="font-size:18px">Host game</b><p class="muted">Getting ready… allow the camera so you can scan your friend\'s reply.</p>');
    try { if (scanSupported()) await getCam(); } catch {}
    let code; try { code = await NET.hostOffer(); } catch (e) { return panel(`<b>Could not start hosting</b><p class="err">${esc(e.message)}</p><button onclick="phoneClose()">Close</button>`); }
    window.__hostCode = code; try { localStorage.removeItem('hdb-reply'); } catch {}
    NET.onStatus = s => { if (s === 'connected') { closeAll(); toast('Your friend is connected! Pick a game and they can join.', true); render(); } if (s === 'closed') toast("Your friend's phone disconnected"); };
    panel(`<b style="font-size:18px">1. Your friend scans this</b>
      <p class="muted" style="margin:0;font-size:14px">Both phones on the same hotspot or wifi. On their phone: Play, 2 Players, then <b>Join game</b>.</p>
      <div style="background:#fff;padding:10px;border-radius:12px;width:min(78vw,320px)">${qrSVG(asLink('j', code)).replace('<svg ', '<svg style="width:100%;height:auto" ')}</div>
      <p class="muted" style="margin:0;font-size:13px">They can use their normal camera: it opens the game and joins.</p>
      <button class="primary" style="width:100%" onclick="hostScan()">2. Scan your friend's reply code</button>
      <p class="muted" style="margin:0;font-size:13px">Or scan their reply with your normal camera, then come back to this tab.</p>
      <button style="width:100%" onclick="phoneClose()">Cancel</button>`);
  };
  window.hostScan = () => {
    panel(`<b style="font-size:18px">Scan your friend's reply</b><div id="scanbox" style="width:100%"></div>${pasteBox("Can't scan? Paste a code", 'hostUse')}<button style="width:100%" onclick="phoneClose()">Cancel</button>`);
    scanInto(document.getElementById('scanbox'), hostUse);
  };
  window.hostUse = async code => { code = fromText(code); if (!NET.pc || NET.pc.signalingState !== 'have-local-offer') return; stopCam(); panel('<b style="font-size:18px">Connecting…</b><p class="muted">This takes a few seconds.</p>');
    try { await NET.hostAccept(code); } catch (e) { panel(`<b>That code didn't work</b><p class="err">${esc(e.message)}</p><button class="primary" onclick="hostScan()">Try again</button><button onclick="phoneClose()">Cancel</button>`); return; }
    setTimeout(() => { if (!NET.dc || NET.dc.readyState !== 'open') panel(`<b>Still connecting…</b><p class="muted">Check both phones are on the same hotspot or wifi, and both allowed the camera. If one phone is sharing the hotspot, try letting the other phone tap <b>Host a game</b> instead.</p><button class="primary" onclick="hostSheet()">Start again</button><button onclick="phoneClose()">Cancel</button>`); }, 9000); };

  // Join: scan the host's code, then show my reply code.
  window.joinSheet = () => {
    panel(`<b style="font-size:18px">Join game</b><p class="muted" style="margin:0;font-size:14px">On your friend's phone: Play, 2 Players, <b>Host game</b>. Then scan their code.</p><div id="scanbox" style="width:100%"></div>${pasteBox("Can't scan? Paste a code", 'joinUse')}<button style="width:100%" onclick="phoneClose()">Cancel</button>`);
    scanInto(document.getElementById('scanbox'), joinUse);
  };
  window.joinUse = async code => {
    code = fromText(code); stopCam();
    let reply; try { reply = await NET.guestAnswer(code); } catch (e) { return panel(`<b>That code didn't work</b><p class="err">${esc(e.message)}</p><button class="primary" onclick="joinSheet()">Try again</button><button onclick="phoneClose()">Cancel</button>`); }
    NET.onStatus = s => {
      if (s === 'connected') { closeAll(); NET.send({ t: 'hello', name: myAccount() ? myAccount().name : '' }); token = ''; S = null; view = 'home'; connect(); soloPick = false; setTimeout(() => { if (S) { view = myAccount() ? 'library' : 'who'; render(); } }, 400); toast("Connected to your friend's phone!", true); }
      if (s === 'closed') { toast('Disconnected from your friend\'s phone'); token = ''; S = null; view = 'home'; connect(); }
    };
    panel(`<b style="font-size:18px">Show this to your friend</b><p class="muted" style="margin:0;font-size:14px">They scan this with their normal camera (or <b>Scan your friend's reply code</b> in the game).</p>
      <div style="background:#fff;padding:10px;border-radius:12px;width:min(78vw,320px)">${qrSVG(asLink('r', reply)).replace('<svg ', '<svg style="width:100%;height:auto" ')}</div>
      <details style="width:100%"><summary class="muted" style="font-size:13px">Copy the code instead</summary><textarea rows="3" readonly onclick="this.select()">${esc(reply)}</textarea></details>
      <button style="width:100%" onclick="phoneClose()">Cancel</button>`);
  };
  window.disconnectFriend = () => { NET.reset(); NET.mode = 'local'; token = ''; S = null; view = 'home'; connect(); };

  // Pass the phone: two players share this phone and take turns.
  window.passSheet = setup => { // setup: which game to start, e.g. { kind: 'gin' } for a classic card game
    window.PASS_SETUP = setup && setup.kind ? setup : null;
    const me = myAccount(); const others = (S.accounts || []).filter(a => !me || a.id !== me.id);
    panel(`<b style="font-size:18px">Pass &amp; Play</b><p class="muted" style="margin:0;font-size:14px">You both play on this phone. When it's their turn, hand it over. Your cards stay hidden until they tap.</p>
      <b style="align-self:flex-start">Who is playing with you?</b>
      ${others.map(a => `<button class="big" style="width:100%" onclick="passStart('${esc(a.id)}')">${esc(a.name)}</button>`).join('')}
      <button style="width:100%" onclick="phoneClose()">Cancel</button>`);
  };
  window.passStart = async friendId => {
    closeAll();
    if (S.seat >= 0 || S.players.length) { try { await api('/api/action', { type: 'clearSeats', token }); } catch {} }
    try {
      const a = await api('/api/action', { type: 'join', account, device: deviceId, solo: false, deckMode: 'pack', token: '', ...(window.PASS_SETUP || {}) });
      const b = await api('/api/action', { type: 'join', account: friendId, device: deviceId + '-p2', solo: false, token: '' });
      H.tokens = [a.token, b.token]; H.shown = a.token; try { localStorage.setItem('hdb-pass', JSON.stringify(H.tokens)); } catch {} token = a.token; view = 'game'; connect();
    } catch {}
  };
  // In pass-the-phone games, show the player whose turn it is, behind a "pass the phone" cover.
  const baseRender = window.render;
  window.render = render = function () {
    if (H.tokens && S && S.phase === 'playing') {
      const g = ENGINE.game(); const want = g.players[g.turn] && g.players[g.turn].token;
      if (want && H.tokens.includes(want) && token !== want) { token = want; connect(); return passCover(g.players[g.turn].name); }
    }
    if (H.tokens && S && S.phase === 'over') { /* both see the result */ }
    return baseRender();
  };
  function passCover(name) {
    const d = document.createElement('div'); d.id = 'passcover';
    d.style.cssText = 'position:fixed;inset:0;z-index:99;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center';
    d.innerHTML = `<div style="font-size:54px">🤝</div><h1>Pass the phone to ${esc(name)}</h1><p class="muted">No peeking!</p><button class="primary big" style="width:min(80vw,320px)">I'm ${esc(name)}, show my cards</button>`;
    d.querySelector('button').onclick = () => d.remove();
    const old = document.getElementById('passcover'); if (old) old.remove(); document.body.appendChild(d);
  }

  // Library: add the phone-to-phone choices; hide the laptop-only Connect button.
  const baseLibrary = window.renderLibrary;
  window.renderLibrary = renderLibrary = function () {
    baseLibrary();
    const box = document.querySelector('#app .home'); if (!box) return;
    box.querySelectorAll('button').forEach(b => { if (b.textContent.includes('Connect')) b.remove(); });
    const add = html => box.insertAdjacentHTML('beforeend', html);
    if (NET.mode === 'guest') {
      add(`<div class="panel" style="text-align:center">📶 Playing on ${esc(NET.peerName || "your friend")}'s phone</div><button class="big sub" onclick="disconnectFriend()">Disconnect<small>Go back to playing on your own phone</small></button>`);
    } else if (!soloPick) {
      add(`<h2 style="margin:10px 0 0">Play with someone next to you</h2>
        <button class="big sub" onclick="hostSheet()">📡 Host game<small>Your phone runs the game. Your friend scans your code.</small></button>
        <button class="big sub" onclick="joinSheet()">📷 Join game<small>Scan the code on your friend's Host screen</small></button>
        <button class="big sub" onclick="passSheet()">🤝 Pass &amp; Play<small>Two players take turns on this one phone</small></button>
        <p class="muted" style="margin:0;font-size:13px">Host and Join work on a phone hotspot or the same wifi, no internet needed.${NET.dc && NET.dc.readyState === 'open' ? ' <b>Friend connected ✓</b>' : ''}</p>`);
    }
  };
  // A reply scanned with the normal camera opens in a new tab: hand it to the tab that is hosting.
  const takeReply = () => { let v = null; try { v = localStorage.getItem('hdb-reply'); } catch {} if (v && NET.pc && NET.pc.signalingState === 'have-local-offer') { try { localStorage.removeItem('hdb-reply'); } catch {} hostUse(v); } };
  window.addEventListener('storage', e => { if (e.key === 'hdb-reply' && e.newValue) takeReply(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) takeReply(); });
  window.addEventListener('focus', takeReply);
  const hash = location.hash.match(/^#([jr])=(.+)$/);
  if (hash) {
    history.replaceState(null, '', appURL());
    const code = fromText(hash[2]);
    if (hash[1] === 'r') {
      try { localStorage.setItem('hdb-reply', code); } catch {}
      window.__replyRelay = true;
      setTimeout(() => panel(`<div style="font-size:48px">✅</div><b style="font-size:18px">Got your friend's reply</b><p class="muted" style="margin:0">Go back to the Chrome tab where you tapped <b>Host game</b>. It connects by itself.</p><p class="muted" style="margin:0;font-size:13px">You can close this tab.</p><button style="width:100%" onclick="window.close();phoneClose()">Close</button>`), 1500);
    } else setTimeout(() => joinUse(code), 1500);
  }
  // Card Studio: the phone version has its own copy of the card maker.
  window.goCreate = goCreate = () => { location.href = 'phone-studio.html'; };
  if (location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
