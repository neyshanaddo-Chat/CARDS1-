// Deck Builder sound: original theme music and sound effects, made live on the phone with Web Audio.
// No sound files and no internet needed. Every tune is generated from a theme (style) and a tune number (seed),
// so each character can have its own tune even when two characters share a style.
// Used by the game page (index.html, phone.html, apes.html) and Card Studio (maker.html, phone-studio.html).
(function () {
  'use strict';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };

  // ---------- music styles ----------
  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], harmonic: [0, 2, 3, 5, 7, 8, 11],
    mixo: [0, 2, 4, 5, 7, 9, 10], blues: [0, 3, 5, 6, 7, 10, 12],
  };
  // drums: 16 steps per bar. x = hit, o = soft hit. Rows: k kick, s snare, h hat, t tom, c clap.
  const D = {
    rock: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    march: { k: 'x...x...x...x...', s: '..o...o...o.xoxo', h: '' },
    drive: { k: 'x...x...x...x...', s: '....x.......x...', h: '.xxx.xxx.xxx.xxx' },
    sneak: { k: 'x.......x.......', s: '', h: '..x...x...x..xx.', t: '......x.......x.' },
    float: { k: 'x...........x...', s: '........x.......', h: '....x.......x...' },
    jungle: { k: 'x..x..x...x..x..', s: '', h: 'x.x.x.x.x.x.x.x.', t: '..x.x..xx...x.xx' },
    pulse: { k: 'x...x...x...x...', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx' },
    heavy: { k: 'x.x...x.x.x...x.', s: '....x.......x..o', h: 'x...x...x...x...' },
    swing: { k: 'x.......x.......', s: '....o.......o...', h: 'x..xx..xx..xx..x' },
    pop: { k: 'x.....x.x.......', s: '....x.......x...', h: '..x...x...x...x.', c: '....x.......x...' },
    none: { k: '', s: '', h: '' },
  };
  const THEMES = [
    { id: 'hero', name: 'Hero Anthem', emoji: '🦸', bpm: 128, scale: 'major', root: 60, progs: [[0, 4, 5, 3], [0, 3, 4, 4], [5, 3, 0, 4]], lead: 'square', bass: 'pulse', drums: 'rock', density: .55, pad: true },
    { id: 'villain', name: 'Villain March', emoji: '😈', bpm: 92, scale: 'harmonic', root: 50, progs: [[0, 5, 4, 0], [0, 3, 4, 0], [0, 1, 0, 4]], lead: 'sawtooth', bass: 'sparse', drums: 'march', density: .4, pad: true },
    { id: 'speed', name: 'Speed Rush', emoji: '⚡', bpm: 172, scale: 'mixo', root: 62, progs: [[0, 6, 3, 4], [0, 3, 6, 4]], lead: 'square', bass: 'drive', drums: 'drive', density: .7, arp: true },
    { id: 'stealth', name: 'Night Prowl', emoji: '🌙', bpm: 84, scale: 'phrygian', root: 52, progs: [[0, 1, 0, 6], [0, 5, 1, 0]], lead: 'sine', bass: 'sparse', drums: 'sneak', density: .3 },
    { id: 'cosmic', name: 'Cosmic Glow', emoji: '🌌', bpm: 100, scale: 'lydian', root: 60, progs: [[0, 1, 0, 4], [0, 1, 5, 4]], lead: 'triangle', bass: 'sparse', drums: 'float', density: .4, arp: true, pad: true },
    { id: 'storm', name: 'Storm Surge', emoji: '🌩', bpm: 140, scale: 'dorian', root: 57, progs: [[0, 3, 0, 6], [0, 6, 3, 4]], lead: 'sawtooth', bass: 'drive', drums: 'heavy', density: .6 },
    { id: 'ocean', name: 'Deep Tide', emoji: '🌊', bpm: 76, scale: 'minor', root: 55, progs: [[0, 5, 2, 6], [0, 3, 5, 4]], lead: 'sine', bass: 'sparse', drums: 'float', density: .35, arp: true, pad: true },
    { id: 'jungle', name: 'Jungle Drums', emoji: '🦍', bpm: 112, scale: 'blues', root: 53, progs: [[0, 0, 3, 4], [0, 3, 0, 4]], lead: 'triangle', bass: 'pulse', drums: 'jungle', density: .45 },
    { id: 'arcane', name: 'Arcane Spell', emoji: '🔮', bpm: 96, scale: 'harmonic', root: 57, progs: [[0, 5, 3, 4], [0, 6, 5, 4]], lead: 'triangle', bass: 'sparse', drums: 'float', density: .45, arp: true, pad: true },
    { id: 'tech', name: 'Tech Pulse', emoji: '🤖', bpm: 124, scale: 'minor', root: 57, progs: [[0, 5, 6, 4], [0, 0, 5, 6]], lead: 'square', bass: 'drive', drums: 'pulse', density: .5, arp: true },
    { id: 'fire', name: 'Fire Forge', emoji: '🔥', bpm: 150, scale: 'phrygian', root: 52, progs: [[0, 1, 0, 6], [0, 6, 5, 1]], lead: 'sawtooth', bass: 'drive', drums: 'heavy', density: .6 },
    { id: 'royal', name: 'Royal Fanfare', emoji: '👑', bpm: 104, scale: 'major', root: 58, progs: [[0, 3, 4, 0], [0, 5, 3, 4]], lead: 'triangle', bass: 'pulse', drums: 'march', density: .5, pad: true },
    { id: 'spooky', name: 'Spooky Night', emoji: '👻', bpm: 88, scale: 'harmonic', root: 53, progs: [[0, 1, 5, 4], [0, 5, 1, 0]], lead: 'sine', bass: 'sparse', drums: 'sneak', density: .35, pad: true },
    { id: 'boss', name: 'Boss Battle', emoji: '💀', bpm: 156, scale: 'harmonic', root: 50, progs: [[0, 5, 6, 4], [0, 1, 0, 4]], lead: 'sawtooth', bass: 'drive', drums: 'heavy', density: .65 },
    { id: 'lounge', name: 'Card Table Lounge', emoji: '🃏', bpm: 96, scale: 'dorian', root: 57, progs: [[0, 3, 0, 4], [1, 4, 0, 0]], lead: 'triangle', bass: 'walk', drums: 'swing', density: .45, swing: .18, pad: true },
    { id: 'casino', name: 'Casino Swing', emoji: '🎰', bpm: 120, scale: 'mixo', root: 55, progs: [[0, 3, 0, 4], [0, 5, 1, 4]], lead: 'square', bass: 'walk', drums: 'swing', density: .55, swing: .2 },
    { id: 'comic', name: 'Comic Pop', emoji: '💬', bpm: 132, scale: 'major', root: 62, progs: [[0, 5, 3, 4], [0, 4, 5, 3]], lead: 'square', bass: 'pulse', drums: 'pop', density: .6, arp: true },
    { id: 'calm', name: 'Calm Breeze', emoji: '🍃', bpm: 80, scale: 'major', root: 60, progs: [[0, 3, 5, 4], [0, 5, 3, 4]], lead: 'sine', bass: 'sparse', drums: 'none', density: .35, arp: true, pad: true },
  ];
  const theme = id => THEMES.find(t => t.id === id) || THEMES[0];

  // ---------- sound effects ----------
  const SFX = [
    ['punch', '👊', 'Punch'], ['zap', '⚡', 'Zap'], ['laser', '🔫', 'Laser'], ['whoosh', '💨', 'Whoosh'], ['coin', '🪙', 'Coin'],
    ['chime', '🔔', 'Chime'], ['boom', '💥', 'Boom'], ['roar', '🦁', 'Roar'], ['magic', '✨', 'Magic'], ['splash', '🌊', 'Splash'],
    ['clang', '🛡', 'Clang'], ['thunder', '🌩', 'Thunder'], ['powerup', '⬆️', 'Power up'], ['flip', '🃏', 'Card flip'], ['heal', '💚', 'Heal'],
    ['evil', '😈', 'Evil laugh'], ['sting', '🎺', 'Dramatic sting'], ['fanfare', '🏆', 'Victory'], ['sad', '🎻', 'Sad trombone'], ['bell', '🛎', 'Your turn'],
    ['claw', '🐾', 'Claw'], ['robot', '🤖', 'Robot'], ['freeze', '❄️', 'Freeze'], ['fire', '🔥', 'Fireball'], ['drumroll', '🥁', 'Drum roll'],
    ['shuffle', '🔀', 'Shuffle'], ['pop', '🫧', 'Pop'], ['none', '🔇', 'No sound'],
  ];
  const SFX_IDS = SFX.map(s => s[0]);

  // ---------- engine ----------
  let ctx = null, out = null, musicBus = null, sfxBus = null, noise = null;
  const prefs = {
    get sfxOn() { return get('hdb-sound') !== '0'; }, get musicOn() { return get('hdb-music') !== '0'; },
    get musicVol() { const v = Number(get('hdb-music-vol')); return get('hdb-music-vol') == null || isNaN(v) ? 45 : v; },
    get sfxVol() { const v = Number(get('hdb-sfx-vol')); return get('hdb-sfx-vol') == null || isNaN(v) ? 80 : v; },
  };
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    out = ctx.createGain(); out.gain.value = .9; out.connect(comp); comp.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.connect(out);
    sfxBus = ctx.createGain(); sfxBus.connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolume();
    return ctx;
  }
  function applyVolume() {
    if (!ctx) return;
    const t = ctx.currentTime;
    musicBus.gain.setTargetAtTime(prefs.musicOn ? Math.pow(prefs.musicVol / 100, 1.6) * .55 : 0, t, .05);
    sfxBus.gain.setTargetAtTime(prefs.sfxOn ? Math.pow(prefs.sfxVol / 100, 1.4) : 0, t, .02);
  }
  // Phones only allow sound after a tap, so the first tap anywhere wakes the sound up.
  const wake = () => { if (!ensure()) return; if (ctx.state === 'suspended') ctx.resume().catch(() => {}); if (want && !cur) startMusic(want); };
  ['pointerdown', 'touchend', 'keydown'].forEach(e => document.addEventListener(e, wake, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); });

  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  function tone(bus, f, t, dur, o = {}) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.wave || 'triangle'; osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.glide || dur));
    if (o.detune) osc.detune.value = o.detune;
    const v = o.vol == null ? .2 : o.vol, a = o.attack || .005, r = Math.max(.02, dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a);
    if (o.hold) g.gain.setValueAtTime(v, t + a + o.hold);
    g.gain.exponentialRampToValueAtTime(.0001, t + a + (o.hold || 0) + r);
    let node = osc;
    if (o.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibDepth || 12; l.connect(lg).connect(osc.detune); l.start(t); l.stop(t + a + (o.hold || 0) + r + .05); }
    if (o.lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.setValueAtTime(o.lp, t); if (o.lpTo) f2.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur); f2.Q.value = o.q || 1; node.connect(f2); node = f2; }
    node.connect(g).connect(bus);
    osc.start(t); osc.stop(t + a + (o.hold || 0) + r + .05);
  }
  function hiss(bus, t, dur, o = {}) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    s.buffer = noise; s.loop = true;
    f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 2000, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur); f.Q.value = o.q || 1;
    const v = o.vol == null ? .25 : o.vol;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.attack || .003)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * .5); s.stop(t + dur + .05);
  }
  const drum = {
    k: (b, t, v) => tone(b, 150, t, .28, { wave: 'sine', to: 42, glide: .12, vol: .7 * v }),
    s: (b, t, v) => { hiss(b, t, .14, { f: 1800, q: .7, vol: .3 * v }); tone(b, 190, t, .08, { wave: 'triangle', to: 120, vol: .18 * v }); },
    h: (b, t, v) => hiss(b, t, .04, { type: 'highpass', f: 7500, vol: .09 * v }),
    t: (b, t, v) => tone(b, 210, t, .22, { wave: 'sine', to: 95, glide: .2, vol: .4 * v }),
    c: (b, t, v) => { for (let i = 0; i < 3; i++) hiss(b, t + i * .011, .06, { f: 1400, q: 1.5, vol: .2 * v }); },
  };

  // ---------- sound effects ----------
  function playSfx(id, o = {}) {
    if (!id || id === 'none' || !prefs.sfxOn || !ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime + .01 + (o.delay || 0), b = sfxBus, p = Math.pow(2, (o.pitch || 0) / 12);
    const T = (f, at, d, x) => tone(b, f * p, t + at, d, x);
    switch (id) {
      case 'punch': hiss(b, t, .12, { type: 'lowpass', f: 900, to: 200, vol: .6 }); T(120, 0, .15, { wave: 'sine', to: 50, vol: .7 }); break;
      case 'zap': T(1400, 0, .18, { wave: 'square', to: 180, vol: .16 }); T(1900, .02, .14, { wave: 'sawtooth', to: 260, vol: .08 }); break;
      case 'laser': T(2200, 0, .25, { wave: 'sawtooth', to: 240, vol: .13, lp: 5000 }); T(2210, .05, .2, { wave: 'square', to: 300, vol: .06 }); break;
      case 'whoosh': hiss(b, t, .38, { f: 400, to: 3500, q: 2.5, vol: .35, attack: .12 }); break;
      case 'coin': T(988, 0, .08, { wave: 'square', vol: .12 }); T(1319, .07, .25, { wave: 'square', vol: .12 }); break;
      case 'chime': [0, 4, 7, 12].forEach((n, i) => T(midi(84 + n), i * .06, .5, { wave: 'sine', vol: .14 })); break;
      case 'boom': hiss(b, t, .9, { type: 'lowpass', f: 1200, to: 80, vol: .7 }); T(90, 0, .7, { wave: 'sine', to: 30, vol: .8 }); break;
      case 'roar': T(110, 0, .6, { wave: 'sawtooth', to: 70, vol: .25, vib: 28, vibDepth: 60, lp: 900, attack: .05 }); hiss(b, t, .55, { f: 600, q: .8, vol: .22, attack: .05 }); break;
      case 'magic': [0, 4, 7, 11, 14, 19].forEach((n, i) => T(midi(76 + n), i * .045, .45, { wave: 'sine', vol: .1, vib: 7, vibDepth: 18 })); hiss(b, t, .5, { type: 'highpass', f: 8000, vol: .05, attack: .1 }); break;
      case 'splash': hiss(b, t, .6, { type: 'lowpass', f: 4000, to: 300, vol: .45 }); T(500, 0, .2, { wave: 'sine', to: 1500, vol: .08 }); break;
      case 'clang': [1, 2.76, 5.4, 8.9].forEach((m, i) => T(320 * m, 0, .9 - i * .15, { wave: 'sine', vol: .12 / (i + 1) })); hiss(b, t, .05, { type: 'highpass', f: 3000, vol: .2 }); break;
      case 'thunder': hiss(b, t, 1.6, { type: 'lowpass', f: 600, to: 60, vol: .8, attack: .02 }); hiss(b, t + .05, .25, { f: 2500, q: .5, vol: .25 }); break;
      case 'powerup': T(220, 0, .5, { wave: 'square', to: 1760, glide: .45, vol: .1 }); T(330, .02, .5, { wave: 'triangle', to: 2640, glide: .45, vol: .07 }); break;
      case 'flip': hiss(b, t, .05, { f: 3500, q: 2, vol: .3 }); hiss(b, t + .06, .04, { f: 2500, q: 2, vol: .2 }); break;
      case 'heal': [0, 4, 7, 12].forEach((n, i) => T(midi(72 + n), i * .08, .6, { wave: 'triangle', vol: .11, attack: .03 })); break;
      case 'evil': [0, -1, -3, -5, -7].forEach((n, i) => T(midi(57 + n), i * .12, .2, { wave: 'sawtooth', vol: .12, vib: 9, vibDepth: 40, lp: 1600 })); break;
      case 'sting': [0, 3, 6, 12].forEach(n => T(midi(50 + n), 0, .9, { wave: 'sawtooth', vol: .09, lp: 2500, lpTo: 500, attack: .01 })); drum.k(b, t, 1); break;
      case 'fanfare': [[0, 0], [4, .12], [7, .24], [12, .36]].forEach(([n, at]) => T(midi(67 + n), at, at === .36 ? .8 : .12, { wave: 'square', vol: .1, lp: 3000 })); [0, 4, 7].forEach(n => T(midi(55 + n), .36, .8, { wave: 'triangle', vol: .08 })); break;
      case 'sad': [[0, 0], [-1, .3], [-2, .6]].forEach(([n, at]) => T(midi(58 + n), at, .28, { wave: 'sawtooth', vol: .1, lp: 1200 })); T(midi(55), .9, .9, { wave: 'sawtooth', vol: .1, lp: 1200, vib: 6, vibDepth: 30 }); break;
      case 'bell': T(midi(84), 0, .7, { wave: 'sine', vol: .18 }); T(midi(84) * 2.4, 0, .4, { wave: 'sine', vol: .05 }); T(midi(79), .14, .7, { wave: 'sine', vol: .14 }); break;
      case 'claw': hiss(b, t, .09, { f: 3000, to: 900, q: 3, vol: .4 }); hiss(b, t + .1, .09, { f: 3300, to: 1000, q: 3, vol: .35 }); break;
      case 'robot': for (let i = 0; i < 4; i++) T([440, 660, 330, 880][i], i * .07, .06, { wave: 'square', vol: .09 }); break;
      case 'freeze': for (let i = 0; i < 8; i++) T(midi(96 + (i * 5) % 12), i * .04, .3, { wave: 'sine', vol: .06 }); hiss(b, t, .5, { type: 'highpass', f: 6000, vol: .08 }); break;
      case 'fire': hiss(b, t, .7, { f: 800, to: 300, q: .6, vol: .5, attack: .05 }); T(200, 0, .5, { wave: 'sawtooth', to: 80, vol: .12, lp: 800 }); break;
      case 'drumroll': for (let i = 0; i < 14; i++) drum.s(b, t + i * .045, .4 + i * .04); drum.k(b, t + .65, 1); hiss(b, t + .65, .6, { type: 'highpass', f: 5000, vol: .15 }); break;
      case 'shuffle': for (let i = 0; i < 7; i++) hiss(b, t + i * .035, .03, { f: 3000 + i * 200, q: 2, vol: .2 }); break;
      case 'pop': T(600, 0, .08, { wave: 'sine', to: 1200, vol: .25 }); break;
    }
  }

  // ---------- music: a generated 4 bar loop ----------
  function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function compose(spec) {
    const th = theme(spec.theme), r = rng(1 + (spec.seed | 0) * 7919 + th.id.length * 31), sc = SCALES[th.scale];
    const deg = (d, oct = 0) => { const n = sc.length, i = ((d % n) + n) % n, o = Math.floor(d / n); return th.root + sc[i] + 12 * (o + oct); };
    const prog = th.progs[Math.floor(r() * th.progs.length)];
    const shift = Math.floor(r() * 3) - 1; // tunes in the same style sit a little higher or lower
    const bars = [];
    // A melody rhythm for bar 1, reused (with changes) so the tune is catchy.
    const rhythm = () => { const s = []; for (let i = 0; i < 16; i++) s.push(r() < (i % 4 === 0 ? th.density + .3 : i % 2 === 0 ? th.density : th.density * .45)); s[0] = true; return s; };
    let rh = rhythm(), pos = Math.floor(r() * 5) + 2, motif = null;
    for (let b = 0; b < 4; b++) {
      const ch = prog[b], tones = [ch, ch + 2, ch + 4];
      if (b === 2) rh = rhythm();
      const mel = [];
      if (b === 1 && motif) { motif.forEach((m, i) => mel.push(i < 8 ? m : null)); }
      for (let i = 0; i < 16; i++) {
        if (mel[i] !== undefined && mel[i] !== null) continue;
        if (!rh[i]) { mel[i] = null; continue; }
        const strong = i % 4 === 0;
        if (strong) { const near = tones.map(x => x + 7 * Math.round((pos - x) / 7)); pos = near.reduce((a, c) => Math.abs(c - pos) < Math.abs(a - pos) ? c : a); }
        else pos += [-2, -1, -1, 1, 1, 2, 0][Math.floor(r() * 7)];
        pos = Math.max(-1, Math.min(10, pos));
        let len = 1; while (i + len < 16 && !rh[i + len] && len < 4) len++;
        mel[i] = { n: deg(pos + shift, 1), len };
      }
      if (b === 3) { for (let i = 12; i < 16; i++) mel[i] = null; mel[12] = { n: deg(Math.round(pos / 7) * 7 + shift, 1), len: 4 }; }
      if (b === 0) motif = mel.slice();
      bars.push({ ch, mel, tones: tones.map(x => deg(x + shift)) });
    }
    return { th, bars, bass: deg(0) };
  }
  let cur = null, want = null, timer = null;
  function startMusic(spec) {
    if (!ensure()) return;
    stopMusic(.6);
    const song = compose(spec), g = ctx.createGain();
    g.gain.setValueAtTime(.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(1, ctx.currentTime + .8); g.connect(musicBus);
    const th = song.th, step = 60 / th.bpm / 4, dr = D[th.drums] || D.none;
    const st = { song, g, next: ctx.currentTime + .1, i: 0, key: key(spec) };
    cur = st;
    const tick = () => {
      if (cur !== st) return;
      while (st.next < ctx.currentTime + .25) {
        const bar = song.bars[Math.floor(st.i / 16) % 4], s = st.i % 16, t = st.next + (s % 2 ? (th.swing || 0) * step * 2 : 0);
        const m = bar.mel[s];
        if (m) tone(g, midi(m.n), t, m.len * step * .9, { wave: th.lead, vol: th.lead === 'sine' ? .16 : th.lead === 'triangle' ? .14 : .06, lp: th.lead === 'sawtooth' ? 2400 : th.lead === 'square' ? 3200 : 0, attack: .01, vib: m.len > 2 ? 5 : 0, vibDepth: 10 });
        const root = bar.tones[0] - 12;
        if (th.bass === 'pulse' && s % 2 === 0) tone(g, midi(root), t, step * 1.6, { wave: 'sawtooth', vol: .1, lp: 600 });
        if (th.bass === 'drive') tone(g, midi(root + (s % 4 === 2 ? 12 : 0)), t, step * .9, { wave: 'sawtooth', vol: .08, lp: 700 });
        if (th.bass === 'sparse' && s % 8 === 0) tone(g, midi(root), t, step * 7, { wave: 'triangle', vol: .2, attack: .02 });
        if (th.bass === 'walk' && s % 4 === 0) tone(g, midi(bar.tones[s / 4 % 3] - 12 + (s === 12 ? 2 : 0)), t, step * 3.4, { wave: 'triangle', vol: .22 });
        if (th.arp && s % 2 === 0) tone(g, midi(bar.tones[(s / 2) % 3] + 12 + (s >= 8 ? 12 : 0)), t, step * 1.5, { wave: 'triangle', vol: .04 });
        if (th.pad && s === 0) bar.tones.forEach(n => tone(g, midi(n), t, step * 15, { wave: 'sine', vol: .045, attack: .3, detune: 6 }));
        for (const k of 'kshtc') { const row = dr[k] || '', c = row[s]; if (c === 'x' || c === 'o') drum[k](g, t, c === 'x' ? 1 : .5); }
        if (s === 15 && Math.floor(st.i / 16) % 4 === 3 && dr.s) drum.s(g, t, .6);
        st.next += step; st.i++;
      }
    };
    tick(); clearInterval(timer); timer = setInterval(tick, 50);
  }
  function stopMusic(fade = .5) {
    if (!cur) return;
    const g = cur.g; cur = null;
    try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(g.gain.value || .5, ctx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + fade); setTimeout(() => { try { g.disconnect(); } catch {} }, fade * 1000 + 400); } catch {}
  }
  const key = s => s ? s.theme + ':' + (s.seed | 0) : '';
  // Ask for a tune. The same tune again does nothing, so this is safe to call on every screen update.
  function music(spec) {
    if (!spec || !spec.theme || spec.theme === 'none') { want = null; clearInterval(timer); return stopMusic(); }
    if (want && key(want) === key(spec) && cur) return;
    want = { theme: spec.theme, seed: spec.seed | 0 };
    if (!prefs.musicOn) { stopMusic(); return; }
    if (ctx && ctx.state !== 'suspended' || (ensure() && ctx.state === 'running')) startMusic(want);
  }

  // ---------- who sounds like what ----------
  const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const WORDS = [[/storm|bolt|thunder|static|shock|lightning/, 'storm'], [/night|midnight|dusk|shadow|ghost|mask|sparrow|hollow/, 'stealth'], [/tide|sea|deep|water|ocean|harbor|sunken|swamp/, 'ocean'],
    [/fire|ember|cinder|flame|scarlet|crimson|blood/, 'fire'], [/gold|gilded|royal|crown|baron|viceroy|sovereign|king|queen|matron/, 'royal'], [/swift|quick|speed|blink|cyclone|gale|whirl/, 'speed'],
    [/ring|star|cosmic|nova|future|sky|sun|dawn|lantern/, 'cosmic'], [/clock|iron|steel|robot|engine|drone|bot|scrap|gauntlet|tech/, 'tech'], [/echo|lark|siren|oracle|seer|scholar|monk|word|spell|mirror/, 'arcane'],
    [/ape|jungle|wild|claw|talon|horn|jaw|brute/, 'jungle'], [/grin|whimsy|puppet|leech|widow|gloam|spook/, 'spooky']];
  function defaultMusic(c) {
    if (!c) return { theme: 'hero', seed: 0 };
    const n = String(c.name || c.id || '').toLowerCase(), w = WORDS.find(x => x[0].test(n));
    const evil = c.type === 'Boss' || c.type === 'Villain';
    const pool = evil ? ['villain', 'spooky', 'boss', 'fire', 'stealth'] : ['hero', 'speed', 'cosmic', 'storm', 'arcane', 'tech', 'royal', 'ocean'];
    return { theme: c.type === 'Boss' && !w ? 'boss' : w ? w[1] : pool[hash(c.id || n) % pool.length], seed: hash(c.id || n) % 1000 };
  }
  const TYPE_SFX = { Hero: ['punch', 'zap', 'whoosh', 'powerup'], Villain: ['evil', 'claw', 'roar'], Power: ['zap', 'boom', 'fire', 'magic', 'thunder', 'freeze'], Gear: ['clang', 'robot', 'laser'], Place: ['whoosh', 'chime', 'splash'], Boss: ['sting'], Character: ['powerup', 'magic', 'roar', 'zap'], Starter: ['punch'], Weakness: ['sad'] };
  const SFX_WORDS = [[/storm|bolt|thunder|static|shock/, 'thunder'], [/fire|ember|cinder|flame/, 'fire'], [/frost|ice|freeze/, 'freeze'], [/tide|sea|water|splash|swamp/, 'splash'], [/robot|bot|drone|clock|engine/, 'robot'], [/claw|talon|jaw|widow/, 'claw'], [/shield|barrier|field|cell/, 'clang'], [/ring|star|magic|spell|oracle/, 'magic'], [/punch|fist|jab/, 'punch'], [/kick/, 'punch'], [/laser|sight|ray/, 'laser']];
  function defaults(c) {
    const n = String((c && (c.name || c.id)) || '').toLowerCase(), type = (c && c.type) || 'Hero';
    const w = SFX_WORDS.find(x => x[0].test(n)), pool = TYPE_SFX[type] || TYPE_SFX.Hero;
    const play = w ? w[1] : pool[hash(c && c.id || n) % pool.length];
    return { music: defaultMusic(c), sfx: { play, attack: type === 'Villain' ? 'claw' : 'boom', buy: 'coin', ability: type === 'Character' ? play : 'magic', defeat: type === 'Boss' ? 'boom' : 'pop' } };
  }
  // A card's sounds: the Card Studio choices (card.sound) on top of the automatic ones.
  function forCard(c) {
    const d = defaults(c), s = (c && c.sound) || {};
    return { music: s.music && s.music.theme ? s.music : d.music, sfx: { ...d.sfx, ...(s.sfx || {}) }, custom: !!(c && c.sound) };
  }
  const GAMES = [
    { id: 'apes', name: 'Apes Together Strong', emoji: '🦍', music: { theme: 'jungle', seed: 7 }, sfx: { turn: 'bell', play: 'flip', buy: 'coin', boss: 'sting', win: 'fanfare', lose: 'sad', shuffle: 'shuffle' }, charMusic: true },
    { id: 'eights', name: 'Crazy Eights', emoji: '8️⃣', music: { theme: 'lounge', seed: 8 }, sfx: { turn: 'bell', play: 'flip', buy: 'flip', boss: 'magic', win: 'fanfare', lose: 'sad', shuffle: 'shuffle' } },
    { id: 'gin', name: 'Gin Rummy', emoji: '🍸', music: { theme: 'lounge', seed: 21 }, sfx: { turn: 'chime', play: 'flip', buy: 'flip', boss: 'chime', win: 'fanfare', lose: 'sad', shuffle: 'shuffle' } },
    { id: 'blackjack', name: 'Blackjack', emoji: '🂡', music: { theme: 'casino', seed: 3 }, sfx: { turn: 'chime', play: 'flip', buy: 'coin', boss: 'drumroll', win: 'fanfare', lose: 'sad', shuffle: 'shuffle' } },
    { id: 'comics', name: 'Comics & Episodes', emoji: '💬', music: { theme: 'comic', seed: 4 }, sfx: { turn: 'pop', play: 'whoosh', buy: 'coin', boss: 'boom', win: 'fanfare', lose: 'sad', shuffle: 'flip' } },
  ];
  const GAME_EVENTS = [['turn', 'Your turn'], ['play', 'Card played'], ['buy', 'Card bought'], ['boss', 'Big moment (villain beaten, Blackjack, 8 played)'], ['shuffle', 'Shuffle'], ['win', 'You win'], ['lose', 'You lose']];
  const CARD_EVENTS = c => c && c.type === 'Character' ? [['ability', 'Uses their ability']] : c && c.type === 'Boss' ? [['play', 'Appears'], ['attack', 'Attacks'], ['defeat', 'Defeated']] : [['play', 'Played'], ['attack', 'Attacks'], ['buy', 'Bought']];
  let saved = { games: {} };
  function forGame(id) {
    const g = GAMES.find(x => x.id === id) || GAMES[0], s = (saved.games || {})[id] || {};
    return { ...g, music: s.music && s.music.theme ? s.music : g.music, sfx: { ...g.sfx, ...(s.sfx || {}) }, charMusic: s.charMusic == null ? !!g.charMusic : !!s.charMusic, custom: !!saved.games[id] };
  }

  window.DBSound = {
    THEMES, SFX, SFX_IDS, GAMES, GAME_EVENTS, CARD_EVENTS, prefs,
    sfx: playSfx, music, stop: () => music(null), playing: () => want ? key(want) : '',
    forCard, forGame, defaults,
    setSaved(s) { saved = { games: (s && s.games) || {} }; },
    card(c, ev, o) { if (c) playSfx(forCard(c).sfx[ev], o); },
    game(id, ev, o) { playSfx(forGame(id).sfx[ev], o); },
    set(k, v) { put({ music: 'hdb-music', sfx: 'hdb-sound', musicVol: 'hdb-music-vol', sfxVol: 'hdb-sfx-vol' }[k], typeof v === 'boolean' ? (v ? '1' : '0') : v); applyVolume(); if (k === 'music') { if (v && want && !cur) startMusic(want); if (!v) stopMusic(); } },
    // Volume and mute controls for any settings screen. onchange is called after each change.
    controls(cb = 'DBSound._cb()') {
      const p = prefs;
      return `<div class="snd-ctl" style="display:flex;flex-direction:column;gap:10px">
        <div class="row" style="display:flex;gap:8px;align-items:center"><button style="min-width:120px" class="${p.musicOn ? 'primary' : ''}" onclick="DBSound.set('music',${!p.musicOn});${cb}">🎵 Music ${p.musicOn ? 'on' : 'off'}</button>
          <input type="range" min="0" max="100" value="${p.musicVol}" aria-label="Music volume" style="flex:1;accent-color:var(--accent,#2bff88)" oninput="DBSound.set('musicVol',this.value)"></div>
        <div class="row" style="display:flex;gap:8px;align-items:center"><button style="min-width:120px" class="${p.sfxOn ? 'primary' : ''}" onclick="DBSound.set('sfx',${!p.sfxOn});${cb}">🔊 Effects ${p.sfxOn ? 'on' : 'off'}</button>
          <input type="range" min="0" max="100" value="${p.sfxVol}" aria-label="Sound effects volume" style="flex:1;accent-color:var(--accent,#2bff88)" onchange="DBSound.set('sfxVol',this.value);DBSound.sfx('coin')"></div></div>`;
    },
    _cb() {},
  };
})();
