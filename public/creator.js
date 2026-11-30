// Card Creator: turns a character and a few look choices into a finished card picture.
// Needs artkit.js first (window.ArtKit: the same drawing code as the built-in cards).
// A card's look is stored as card.design = { art:'creator', character:{...}, present:{...} } and the picture is saved as the card's image.
(function () {
'use strict';
const A = window.ArtKit;
const W = 500, H = 750;

// ---------------- colour helpers ----------------
const hex = h => { h = String(h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
const toHex = rgb => '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const shade = (c, t) => t < 0 ? mix(c, '#0b0d14', -t) : mix(c, '#ffffff', t);
const lum = c => { const [r, g, b] = hex(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
const X = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const f1 = n => (Math.round(n * 10) / 10).toString();
const clone = o => JSON.parse(JSON.stringify(o));
// Anton letter widths (in em), for fitting the big type
const adv = (t, size) => { let w = 0; for (const ch of String(t)) { const i = ch.charCodeAt(0) - 32; w += (i >= 0 && i < 95 ? A.ANTON.adv.charCodeAt(i) - 32 : 50) / 90; } return w * size; };
const CAP = A.ANTON.cap;

// ---------------- libraries (each one can grow over time) ----------------
const STYLES = [
  { id: 'original', name: 'Original', desc: 'Clean digital comic, the look of the built-in cards' },
  { id: 'sketch', name: 'Pencil sketch', desc: 'Hand-drawn lines on paper' },
  { id: 'flat', name: 'Flat cartoon', desc: 'Bold, simple shapes and two light levels' },
  { id: 'comic', name: 'Comic ink', desc: 'Solid blacks and halftone dots' },
  { id: 'anime', name: 'Anime cel', desc: 'Hard cel shading with a coloured rim light' },
  { id: 'painted', name: 'Painted', desc: 'Soft brushwork and warm light, the most realistic' },
];
const LAYOUTS = [
  { id: 'shadow', name: 'Shadow King', desc: 'Giant title behind the figure, data columns down both sides' },
  { id: 'portrait', name: 'Portrait', desc: 'Full-bleed close-up with the name across the bottom' },
  { id: 'editorial', name: 'Editorial', desc: 'Magazine cover: paper, serif title, colour block' },
  { id: 'dossier', name: 'Dossier', desc: 'Case file: photo, stamp, data rows' },
];
// Spec section 6: primary = dominant, secondary = supporting, accent = small bright details
const PALETTES = [
  { id: 'tactical-red', name: 'Tactical red', p: '#0d0d0f', s: '#4b5320', a: '#d7192b', mood: 'Aggressive' },
  { id: 'cyberpunk', name: 'Cyberpunk', p: '#24262d', s: '#1e8bff', a: '#ff2bd6', mood: 'Futuristic' },
  { id: 'street', name: 'Street culture', p: '#0d0d0f', s: '#ffd400', a: '#ffffff', mood: 'Bold' },
  { id: 'industrial', name: 'Industrial', p: '#3a3f47', s: '#8a9099', a: '#ffc21a', mood: 'Mechanical' },
  { id: 'orange-warrior', name: 'Orange warrior', p: '#0d0d0f', s: '#c4561c', a: '#f3e6c8', mood: 'Adventurous' },
  { id: 'dark-fantasy', name: 'Dark fantasy', p: '#0d0d0f', s: '#9a6a32', a: '#a3121e', mood: 'Intimidating' },
  { id: 'anime-energy', name: 'Anime energy', p: '#14204a', s: '#f2f4f8', a: '#1fb6ff', mood: 'Dynamic' },
  { id: 'toxic-neon', name: 'Toxic neon', p: '#0d0d0f', s: '#9dff1f', a: '#ffffff', mood: 'Rebellious' },
  { id: 'royal', name: 'Royal', p: '#3a1466', s: '#0d0d0f', a: '#e0b23a', mood: 'Powerful' },
  { id: 'minimalist', name: 'Minimalist', p: '#f2f0ea', s: '#2b2b30', a: '#ff6a13', mood: 'Editorial' },
  { id: 'arctic', name: 'Arctic', p: '#eef4f8', s: '#8fd3ff', a: '#b8c2cc', mood: 'Cold' },
  { id: 'desert', name: 'Desert', p: '#d8c29a', s: '#6a4a2e', a: '#b4502a', mood: 'Rugged' },
  { id: 'urban-night', name: 'Urban night', p: '#0d0d0f', s: '#5a5e66', a: '#b6ff2b', mood: 'Underground' },
  { id: 'samurai', name: 'Samurai', p: '#0d0d0f', s: '#efe8d8', a: '#e8401c', mood: 'Traditional' },
  { id: 'cosmic', name: 'Cosmic', p: '#141a46', s: '#7a3cff', a: '#2ee6ff', mood: 'Otherworldly' },
];
// Spec section 19: ready-made starting points, every part editable afterwards
const PRESETS = [
  { id: 'urban-ronin', name: 'Urban Ronin', style: 'anime', layout: 'shadow', pal: ['#0d0d0f', '#efe8d8', '#d7192b'], base: 'masked-blade' },
  { id: 'neon-outlaw', name: 'Neon Outlaw', style: 'flat', layout: 'portrait', pal: ['#101018', '#ff2bd6', '#1e8bff'], base: 'future-sentinel' },
  { id: 'tactical-ghost', name: 'Tactical Ghost', style: 'painted', layout: 'dossier', pal: ['#0d0d0f', '#4b5320', '#d7192b'], base: 'midnight-swift' },
  { id: 'underground-king', name: 'Underground King', style: 'comic', layout: 'shadow', pal: ['#0d0d0f', '#ffd400', '#ffffff'], base: 'blackjaw' },
  { id: 'wasteland-drifter', name: 'Wasteland Drifter', style: 'painted', layout: 'portrait', pal: ['#8a3f1e', '#6b6e74', '#ff8a2a'], base: 'calm-wanderer' },
  { id: 'arcane-warrior', name: 'Arcane Warrior', style: 'painted', layout: 'editorial', pal: ['#c9952e', '#0d0d0f', '#a3121e'], base: 'talon-warden' },
  { id: 'cartoon-chaos', name: 'Cartoon Chaos', style: 'flat', layout: 'portrait', pal: ['#2b6bff', '#ffcc00', '#ff3b7a'], base: 'grinner' },
  { id: 'future-skater', name: 'Future Skater', style: 'flat', layout: 'shadow', pal: ['#1e5bff', '#0d0d0f', '#9a4dff'], base: 'quickstep' },
  { id: 'silent-assassin', name: 'Silent Assassin', style: 'anime', layout: 'shadow', pal: ['#0d0d0f', '#9a6a32', '#ff7a1a'], base: 'clockwork-assassin' },
  { id: 'industrial-rebel', name: 'Industrial Rebel', style: 'comic', layout: 'dossier', pal: ['#ffc21a', '#2b2d33', '#ffffff'], base: 'iron-wren' },
  { id: 'cosmic-nomad', name: 'Cosmic Nomad', style: 'painted', layout: 'portrait', pal: ['#7a3cff', '#2ee6ff', '#141a46'], base: 'ringbearer-nova' },
  { id: 'street-legend', name: 'Street Legend', style: 'sketch', layout: 'editorial', pal: ['#0d0d0f', '#efe3c8', '#ff6a13'], base: 'echo-lark' },
];
const SCENES = ['city', 'storm', 'sky', 'fire', 'sea', 'lab', 'temple', 'ruins', 'swamp', 'void'];
const SKINS = ['#f6d3b3', '#e0b494', '#c68b5e', '#a86e48', '#8a5a3c', '#5c3a26', '#7fd1c7', '#9a8cff', '#7a1a1a'];
const HAIRS = ['#0c0a10', '#3a2416', '#7a4a22', '#c89a52', '#efe9dc', '#a8301a', '#e86a1a', '#4a7aff', '#ff5ec8'];

const ACCENT = { Hero: '#38b6ff', Villain: '#ff2e6e', Boss: '#e3192b', Power: '#ff6a13', Gear: '#2ee6c8', Place: '#39ff88', Character: '#39ff88', Starter: '#c4ccd8', Weakness: '#9acd32' };
const TYPE_WORD = { Hero: 'HERO', Villain: 'VILLAIN', Boss: 'SUPER-VILLAIN', Power: 'SUPER POWER', Gear: 'EQUIPMENT', Place: 'LOCATION', Character: 'YOUR CHARACTER', Starter: 'STARTER', Weakness: 'WEAKNESS' };
const EMB = {
  Hero: 'M0,-15 L4,-4 L15,-4 L6,3 L9,14 L0,7 L-9,14 L-6,3 L-15,-4 L-4,-4 Z',
  Villain: 'M-13,-10 L-4,-2 L-6,12 L0,4 L6,12 L4,-2 L13,-10 L0,-4 Z',
  Boss: 'M-12,8 C-14,-4 -8,-12 -4,-14 C-6,-6 -4,0 0,2 C4,0 6,-6 4,-14 C8,-12 14,-4 12,8',
  Power: 'M3,-15 L-8,2 L-1,2 L-4,15 L8,-3 L1,-3 Z',
  Gear: 'M0,-14 L4,-9 L11,-9 L9,-3 L14,2 L8,5 L7,12 L0,9 L-7,12 L-8,5 L-14,2 L-9,-3 L-11,-9 L-4,-9 Z',
  Place: 'M0,14 C-10,2 -11,-3 -11,-6 A11,11 0 0 1 11,-6 C11,-3 10,2 0,14 Z M0,-10 A4,4 0 1 0 0,-2 A4,4 0 1 0 0,-10',
  Character: 'M-12,10 L-9,-10 L-3,-12 L-1,8 Z M-3,10 L0,-13 L6,-12 L6,10 Z M6,10 L9,-11 L14,-9 L12,10 Z',
  Starter: 'M-10,-10 L10,-10 L10,10 L-10,10 Z',
};
const ICON_LABEL = { power: 'POWER', draw: 'DRAW', attack: 'ATTACK', defense: 'DEFENSE', remove: 'REMOVE' };
const ICON_PATH = {
  power: 'M-9,6 L-9,-3 Q-9,-8 -5,-8 L5,-8 Q9,-8 9,-3 L9,4 Q9,9 3,9 L-5,9 Q-9,9 -9,6 Z M-9,-1 L9,-1',
  draw: 'M-8,-9 L4,-9 L4,9 L-8,9 Z M-3,-6 L9,-6 L9,11 L-3,11',
  attack: 'M-8,-1 C-8,-11 8,-11 8,-1 L5,3 L5,8 L-5,8 L-5,3 Z M-4,-2 A2,2 0 1 0 -4,-1.9 M4,-2 A2,2 0 1 0 4,-1.9',
  defense: 'M0,-10 L9,-6 L8,3 Q5,9 0,11 Q-5,9 -8,3 L-9,-6 Z',
  remove: 'M-8,-8 L8,8 M8,-8 L-8,8',
};
const DEFAULT_TEXT = {
  Hero: [['NEVER', 'BACK', 'DOWN'], 'I do not stop until the job is done.'],
  Villain: [['NO RULES', 'NO', 'MERCY'], 'Everyone has a price. Yours is low.'],
  Boss: [['BOW', 'OR', 'BREAK'], 'This city was mine before you were born.'],
  Power: [['PURE', 'RAW', 'FORCE'], 'Feel it rise. Let it out.'],
  Gear: [['BUILT', 'FOR', 'WAR'], 'Good tools win bad fights.'],
  Place: [['HOLD', 'THE', 'LINE'], 'Every fight needs a place to stand.'],
  Character: [['APES', 'TOGETHER', 'STRONG'], 'We rise together or not at all.'],
};
const STRIP = ['shield', 'orbhand', 'fist', 'flames_low', 'sparks', 'lightning', 'aura', 'rings', 'drones'];
const HAND_TUNE = {
  'midnight-swift': { gloved: true, glovec: '#141826' }, 'echo-lark': { nail: '#1a1a1f' },
  'crimson-titan': { nail: '#1a0808', hscale: 1.15, hx: 214, hy: 348 }, 'masked-blade': { gloved: true, glovec: '#1a1a1e' },
  'shrill-vesper': { nail: '#ff7ad8' }, 'warlord-vantor': { gloved: true, glovec: '#3a3e46', hscale: 1.15 },
};

// ---------------- records ----------------
function characters() {
  return Object.keys(A.ROSTER).map(id => ({ id, name: (A.NAMES[id] || [id])[0], type: (A.NAMES[id] || [0, 'Hero'])[1] }));
}
function palette(id) { return PALETTES.find(p => p.id === id); }
// A new look for a card: a starting character that fits its type, its type's colours, Shadow King layout
function defaults(card) {
  const type = (card && card.type) || 'Hero';
  const base = { Hero: 'night-sparrow', Villain: 'rust-widow', Boss: 'warlord-vantor', Power: 'bolt-herald', Gear: 'iron-wren', Place: 'calm-wanderer' }[type] || 'echo-lark';
  const t = DEFAULT_TEXT[type] || DEFAULT_TEXT.Hero;
  const k = ACCENT[type] || '#39ff88';
  return {
    character: { base, name: (A.NAMES[base] || [base])[0], tint: false, scene: '', skin: '', hairc: '' },
    present: { preset: '', style: 'original', layout: 'shadow', paletteId: '', p: '#0d0d0f', s: mix(k, '#000000', .55), a: k, finish: 'matte', duo: true, title: '', tags: t[0].slice(), quote: t[1] },
  };
}
function applyPreset(design, id) {
  const p = PRESETS.find(x => x.id === id); if (!p) return design;
  design.present.preset = id; design.present.style = p.style; design.present.layout = p.layout; design.present.paletteId = '';
  [design.present.p, design.present.s, design.present.a] = p.pal;
  design.present.duo = false;
  design.character.base = p.base; design.character.name = (A.NAMES[p.base] || [p.base])[0]; design.character.tint = true;
  return design;
}

// The character drawing settings: the starting character, recoloured with the palette when "tint" is on
function charCfg(ch, pr) {
  const c = clone(A.ROSTER[ch.base] || A.ROSTER['echo-lark']);
  if (ch.tint && pr) {
    const p = lum(pr.p) < .02 ? '#1b1c22' : pr.p, s = pr.s, a = pr.a;
    c.suit = p;
    for (const k of ['suit2', 'under', 'cape', 'hood', 'wingc', 'furc']) if (c[k]) c[k] = k === 'cape' ? shade(s, -.25) : s;
    for (const k of ['trim', 'emblemc', 'scarfc', 'tie', 'hoodtrim', 'ringc', 'crownc']) if (c[k]) c[k] = a;
    c.glow = a; if (c.bgglow) c.bgglow = a;
    c.bg1 = lum(s) > .05 ? mix(s, '#000000', .55) : mix(a, '#000000', .72);
    c.bg2 = '#050507';
    if (c.maskc && c.mask !== 'helmet') c.maskc = lum(s) > .6 ? shade(p, .1) : s;
  }
  if (ch.skin) c.skin = ch.skin;
  if (ch.hairc) c.hairc = ch.hairc;
  if (ch.scene) c.scene = ch.scene;
  return c;
}
const seedOf = ch => hash(ch.base) % 97 + 1;
function cutoutSvg(ch, pr, type) {
  const c = charCfg(ch, pr);
  const reach = ['Character', 'Hero', 'Boss'].includes(type) || ['grinner', 'mister-mirror', 'the-leech', 'matron-malice', 'doctor-quell', 'mister-whimsy'].includes(ch.base);
  Object.assign(c, HAND_TUNE[ch.base] || {});
  c.props = (c.props || []).filter(p => !STRIP.includes(p)).concat(reach && c.head !== 'void' ? ['reach'] : []);
  c.zoom = (c.zoom || 1.3) * 1.12; c.fy = 205;
  if (c.hx == null) c.hx = 204; if (c.hy == null) c.hy = 352; if (c.hscale == null) c.hscale = 1;
  return A.cutout(c, seedOf(ch));
}
const sceneSvg = (ch, pr) => A.character(charCfg(ch, pr), seedOf(ch));
const inner = svg => svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));

// ---------------- art styles: the same drawing, rendered differently ----------------
// Returns { defs, body } in the art's own 300x400 space. cut = the figure has no background.
function styled(art, style, acc, cut, u) {
  const id = n => u + n;
  if (style === 'sketch') {
    const defs = `<filter id="${id('sk')}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0" result="g"/>`
      + `<feConvolveMatrix in="g" order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" divisor="1" preserveAlpha="true" result="e"/>`
      + `<feComponentTransfer in="e" result="l"><feFuncR type="linear" slope="-5" intercept="1"/><feFuncG type="linear" slope="-5" intercept="1"/><feFuncB type="linear" slope="-5" intercept="1"/></feComponentTransfer>`
      + `<feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="3" result="n"/><feDisplacementMap in="l" in2="n" scale="1" result="d"/>`
      + (cut ? `<feComponentTransfer in="d"><feFuncR type="linear" slope=".94"/><feFuncG type="linear" slope=".91"/><feFuncB type="linear" slope=".85"/></feComponentTransfer>` : `<feBlend in="d" in2="SourceGraphic" mode="normal"/>`) + `</filter>`;
    return cut ? { defs, body: `<g filter="url(#${id('sk')})">${art}</g>` }
      : { defs, body: `<rect width="300" height="400" fill="#efe9dd"/><g filter="url(#${id('sk')})" style="mix-blend-mode:multiply">${art}</g><rect width="300" height="400" fill="${acc}" opacity=".06"/>` };
  }
  const cel = (steps, sat, g) => {
    const tv = steps.map(x => x.toFixed(2)).join(' ');
    return {
      defs: `<filter id="${id(g)}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="discrete" tableValues="${tv}"/><feFuncG type="discrete" tableValues="${tv}"/><feFuncB type="discrete" tableValues="${tv}"/></feComponentTransfer></filter>`
        + `<filter id="${id(g)}s" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="${sat}"/></filter>`,
      body: `<g filter="url(#${id(g)})">${art}</g><g filter="url(#${id(g)}s)" style="mix-blend-mode:color">${art}</g>`,
    };
  };
  if (style === 'flat') { const r = cel([0.14, .5, .82, 1], 1.5, 'fl'); return { defs: r.defs, body: `<g style="isolation:isolate">${r.body}</g>` }; }
  if (style === 'anime') {
    const r = cel([0.1, .32, .56, .8, 1], 1.1, 'an');
    const defs = r.defs + `<linearGradient id="${id('cool')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#1a2a6a" stop-opacity=".3"/></linearGradient>`
      + `<radialGradient id="${id('rim')}" cx=".8" cy=".15" r=".6"><stop offset="0" stop-color="${acc}" stop-opacity=".35"/><stop offset="1" stop-color="${acc}" stop-opacity="0"/></radialGradient>`;
    return { defs, body: `<g style="isolation:isolate">${r.body}</g>` + (cut ? '' : `<rect width="300" height="400" fill="url(#${id('cool')})" style="mix-blend-mode:multiply"/><rect width="300" height="400" fill="url(#${id('rim')})" style="mix-blend-mode:screen"/>`) };
  }
  if (style === 'comic') {
    const tbl = v => `<feComponentTransfer><feFuncR type="discrete" tableValues="${v}"/><feFuncG type="discrete" tableValues="${v}"/><feFuncB type="discrete" tableValues="${v}"/></feComponentTransfer>`;
    const defs = `<pattern id="${id('dots')}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(25)"><circle cx="2.5" cy="2.5" r="1.5" fill="#000"/></pattern>`
      + `<filter id="${id('ink')}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/>${tbl('0 1 1 1 1 1 1')}</filter>`
      + `<filter id="${id('mid')}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/>${tbl('0 1 1 0 0 0 0')}</filter>`
      + `<mask id="${id('mm')}" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="400"><g filter="url(#${id('mid')})">${art}</g></mask>`
      + `<filter id="${id('cs')}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="1.8"/></filter>`;
    return { defs, body: `<g style="isolation:isolate"><g filter="url(#${id('ink')})">${art}</g><rect width="300" height="400" fill="url(#${id('dots')})" mask="url(#${id('mm')})"/><g filter="url(#${id('cs')})" style="mix-blend-mode:color">${art}</g></g>` };
  }
  if (style === 'painted') {
    const defs = `<filter id="${id('pt')}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".045 .09" numOctaves="2" seed="11" result="n"/>`
      + `<feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="1.6" result="b"/><feBlend in="d" in2="b" mode="screen" result="glow"/>`
      + `<feComponentTransfer in="glow"><feFuncR type="gamma" exponent="1.25" amplitude="1.02"/><feFuncG type="gamma" exponent="1.3" amplitude="1"/><feFuncB type="gamma" exponent="1.35" amplitude=".98"/></feComponentTransfer></filter>`
      + `<radialGradient id="${id('key')}" cx=".3" cy=".22" r=".7"><stop offset="0" stop-color="#ffd9a8" stop-opacity=".35"/><stop offset="1" stop-color="#ffd9a8" stop-opacity="0"/></radialGradient>`
      + `<radialGradient id="${id('vig')}" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`
      + `<filter id="${id('gr')}"><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="5"/><feColorMatrix type="matrix" values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .12 0"/></filter>`;
    return { defs, body: `<g filter="url(#${id('pt')})">${art}</g>` + (cut ? '' : `<rect width="300" height="400" fill="url(#${id('key')})" style="mix-blend-mode:soft-light"/><rect width="300" height="400" fill="url(#${id('vig')})"/><rect width="300" height="400" filter="url(#${id('gr')})" style="mix-blend-mode:overlay"/>`) };
  }
  return { defs: '', body: art };
}
// Place a 300x400 drawing in a box on the card
const nest = (body, x, y, w, h, vb, extra, align) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${vb || '0 0 300 400'}" preserveAspectRatio="${align || 'xMidYMax slice'}" overflow="hidden" ${extra || ''}>${body}</svg>`;

// ---------------- small pieces ----------------
function wrap(text, n) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/).filter(Boolean)) { if ((line + ' ' + w).trim().length > n) { if (line.trim()) out.push(line.trim()); line = w; } else line += ' ' + w; }
  if (line.trim()) out.push(line.trim());
  return out;
}
function barcode(x, y, w, h, seed, col) {
  let o = '', cx = x, r = seed * 9301 + 49297;
  while (cx < x + w) { r = (r * 9301 + 49297) % 233280; const bw = 1 + r % 3; o += `<rect x="${cx}" y="${y}" width="${bw}" height="${h}" fill="${col}"/>`; cx += bw + 1 + ((r >> 3) % 2); }
  return o;
}
function splats(seed, col, n, area) {
  let o = '', r = seed;
  for (let i = 0; i < n; i++) {
    r = (r * 9301 + 49297) % 233280; const x = area[0] + r % area[2];
    r = (r * 9301 + 49297) % 233280; const y = area[1] + r % area[3];
    const s = 3 + r % 14;
    o += `<circle cx="${x}" cy="${y}" r="${s / 2}" fill="${col}" opacity="${.5 + (r % 5) / 10}"/>`;
    if (i % 3 === 0) o += `<path d="M${x},${y} l${(r % 40) - 20},${(r % 30) - 6}" stroke="${col}" stroke-width="${1 + r % 3}" opacity=".7"/>`;
  }
  return o;
}
function iconsFor(c) {
  const out = [], has = k => c[k] && c[k] !== '0';
  if (['power', 'typesPower', 'ringPower', 'echoPower', 'heroAllPower'].some(has)) out.push('power');
  if (['draw', 'removeDraw', 'toHand', 'peek2', 'mainPeek2'].some(has)) out.push('draw');
  if (['attack', 'attackKind', 'appear'].some(has)) out.push('attack');
  if (['defense', 'defenseBonus'].some(has)) out.push('defense');
  if (['remove', 'destroyHand', 'destroyLineup', 'destroyForPower', 'onGainRemove'].some(has)) out.push('remove');
  return out.slice(0, 3);
}
function titleLines(name) {
  const words = String(name || 'NEW CARD').replace(/^(The|Lord)\s+/i, '').replace(/-/g, '- ').toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length <= 1 || words.join('').length <= 7) return [words.join(' ').replace(/- /g, '-')];
  let best = null;
  for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), sc = Math.abs(a.length - b.length); if (!best || sc < best[0]) best = [sc, a, b]; }
  return [best[1].replace(/- /g, '-'), best[2].replace(/- /g, '-')];
}
const firstWord = name => (String(name || 'CARD').replace(/^(The|Lord|Mister|Doctor|Professor|Captain)\s+/i, '').split(/\s+/)[0] || 'CARD').toUpperCase().replace(/'S$/, '');
function fontCSS(list) {
  const fam = { anton: 'PA', oswald: 'PO', oswaldBold: 'PB', cinzel: 'PC' };
  return list.map(k => `@font-face{font-family:${fam[k]};src:url(data:font/woff2;base64,${A.FONTS[k]}) format('woff2')}`).join('');
}
const FA = 'font-family="PA"', FO = 'font-family="PO"', FB = 'font-family="PB"', FC = 'font-family="PC"';

// ---------------- the card ----------------
// card: name, type, cost, vp and rule fields. design: { character, present }.
function render(card, design, opt) {
  opt = opt || {};
  const ch = design.character, pr = design.present;
  const type = card.type || 'Hero';
  const key = lum(pr.p) < .04 || lum(pr.p) > .8 ? pr.a : pr.p; // the colour that carries the card
  const hi = key === pr.a ? (lum(pr.s) > .04 ? pr.s : '#f2f2f2') : pr.a;
  const metal = pr.finish === 'metal';
  const code = String(hash(card.name + type) % 10000).padStart(4, '0');
  const seed = +code + 7;
  const title = (pr.title || card.name || 'New card').trim();
  const tags = (pr.tags && pr.tags.length ? pr.tags : (DEFAULT_TEXT[type] || DEFAULT_TEXT.Hero)[0]).map(t => String(t || '').toUpperCase().slice(0, 14));
  const quote = pr.quote != null ? pr.quote : (DEFAULT_TEXT[type] || DEFAULT_TEXT.Hero)[1];
  const typew = TYPE_WORD[type] || type.toUpperCase();
  const hasCost = type !== 'Character';
  const cost = hasCost ? String(+card.cost || 0).padStart(2, '0') : '';
  const vp = +card.vp || 0;
  const style = pr.style || 'original';
  const cut = pr.layout === 'shadow' || pr.layout === 'editorial';
  const art = inner(cut ? cutoutSvg(ch, pr, type) : sceneSvg(ch, pr));
  const st = styled(art, style, pr.a, cut, 's');
  const K = metal ? 'url(#mt)' : key;
  let defs = st.defs + `<linearGradient id="mt" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${shade(key, .55)}"/><stop offset=".45" stop-color="${key}"/><stop offset=".55" stop-color="${shade(key, -.45)}"/><stop offset="1" stop-color="${shade(key, .35)}"/></linearGradient>`
    + `<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07070a" stop-opacity="0"/><stop offset="1" stop-color="#07070a"/></linearGradient>`
    + `<filter id="rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035 .06" numOctaves="3" seed="${seed % 50}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.1" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`;
  const [ar, ag, ab] = hex(key).map(v => v / 255);
  defs += `<filter id="duo" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="table" tableValues="0 ${(ar * .5).toFixed(2)} .66 .92 1"/><feFuncG type="table" tableValues="0 ${(ag * .5).toFixed(2)} .66 .92 1"/><feFuncB type="table" tableValues="0 ${(ab * .5).toFixed(2)} .66 .92 1"/></feComponentTransfer></filter>`;
  const fig = (x, y, w, h, vb, align) => nest(st.body, x, y, w, h, vb, pr.duo && pr.layout === 'shadow' ? 'filter="url(#duo)"' : '', align);
  const sheen = metal ? `<rect width="${W}" height="${H}" fill="url(#mt)" opacity=".12" style="mix-blend-mode:screen"/>` : '';
  let g = '', fonts = ['anton', 'oswald', 'oswaldBold'];
  const INK = '#f2f2f2', DIM = '#9a9aa2', PANEL = '#07070a';
  const small = (lines, x, y, size, col, anchor, lh, fam) => lines.map((s, i) => `<text x="${x}" y="${f1(y + i * size * (lh || 1.25))}" ${fam || FO} font-size="${size}" fill="${col}" text-anchor="${anchor || 'start'}" letter-spacing=".6">${X(s)}</text>`).join('');
  const box = (x, y, w, h, col) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PANEL}" fill-opacity=".82" stroke="${col || K}" stroke-width="1.6"/>`;
  const brand = col => `<text x="250" y="26" ${FB} font-size="15" fill="${col || INK}" text-anchor="middle" letter-spacing="3">APES TOGETHER STRONG</text>`;

  if (pr.layout === 'portrait') {
    g += `<rect width="${W}" height="${H}" fill="#07070a"/>` + fig(0, 0, W, H, '45 28 210 315', 'xMidYMid slice');
    g += `<linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".75"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient><rect width="${W}" height="150" fill="url(#tg)"/>`;
    g += `<rect x="0" y="330" width="${W}" height="420" fill="url(#fade)"/>`;
    const lines = titleLines(title); let size = Math.min(92, ...lines.map(l => 430 / Math.max(.5, adv(l, 1)))); if (lines.length > 1) size = Math.min(size, 78);
    let y = 528 - (lines.length - 1) * size * CAP * 1.08;
    g += `<text x="34" y="${f1(y - size * CAP - 14)}" ${FB} font-size="13" fill="${pr.a}" letter-spacing="4">${X(tags.join(' · '))}</text>`;
    for (const l of lines) { g += `<text x="32" y="${f1(y)}" ${FA} font-size="${f1(size)}" fill="${K}" stroke="#07070a" stroke-opacity=".55" stroke-width="7" paint-order="stroke" stroke-linejoin="round">${X(l)}</text>`; y += size * CAP * 1.08; }
    g += `<rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="none" stroke="${K}" stroke-width="2"/>`;
    g += [[10, 10, 1, 1], [490, 10, -1, 1], [10, 740, 1, -1], [490, 740, -1, -1]].map(([x, y, a, b]) => `<path d="M${x},${y + b * 34} L${x},${y} L${x + a * 34},${y}" fill="none" stroke="${hi}" stroke-width="4"/>`).join('');
    if (hasCost) g += `<g transform="translate(58 62)"><circle r="32" fill="#07070acc" stroke="${K}" stroke-width="3"/><text y="19" ${FA} font-size="33" fill="${INK}" text-anchor="middle">${+card.cost || 0}</text><text y="-15" ${FO} font-size="7.5" fill="${pr.a}" text-anchor="middle" letter-spacing="2">COST</text></g>`;
    if (vp) g += `<g transform="translate(442 62)"><rect x="-30" y="-24" width="60" height="48" fill="#07070acc" stroke="${K}" stroke-width="2"/><text y="18" ${FA} font-size="24" fill="${INK}" text-anchor="middle">${vp > 0 ? '+' : ''}${vp}</text><text y="-12" ${FO} font-size="7.5" fill="${pr.a}" text-anchor="middle" letter-spacing="2">VP</text></g>`;
    g += `<text transform="translate(476 ${vp ? 112 : 40}) rotate(90)" ${FO} font-size="11" fill="${INK}" opacity=".85" letter-spacing="5">${X(typew + ' · UNIT ' + code)}</text>`;
    g += brand();
  } else if (pr.layout === 'editorial') {
    fonts.push('cinzel');
    const paper = lum(pr.p) > .55 ? pr.p : (lum(pr.s) > .55 ? pr.s : '#ece6da');
    const ink = '#121214', block = lum(pr.p) > .55 ? (lum(pr.s) > .55 ? pr.a : pr.s) : pr.p === '#0d0d0f' || lum(pr.p) < .02 ? pr.a : pr.p;
    g += `<rect width="${W}" height="${H}" fill="${paper}"/>`;
    g += `<rect x="168" y="196" width="306" height="370" fill="${metal ? 'url(#mt)' : block}"/>`;
    // title: serif, stacked, left aligned
    const lines = titleLines(title).slice(0, 2);
    let y = 112;
    for (const l of lines) {
      const size = Math.min(84, 440 / Math.max(.5, l.length * .78));
      g += `<text x="28" y="${f1(y)}" ${FC} font-size="${f1(size)}" fill="${ink}" ${l.length * .78 * size > 444 ? 'textLength="444" lengthAdjust="spacingAndGlyphs"' : ''}>${X(l)}</text>`;
      y += size * .92;
    }
    g += `<path d="M28,34 L472,34 M28,${f1(y - 6)} L160,${f1(y - 6)}" stroke="${ink}" stroke-width="1.2"/>`;
    g += `<text x="28" y="26" ${FO} font-size="11" fill="${ink}" letter-spacing="3">VOL. ${code.slice(0, 2)}  ·  APES TOGETHER STRONG</text>`;
    if (hasCost) g += `<text x="472" y="26" ${FB} font-size="11" fill="${ink}" text-anchor="end" letter-spacing="3">No. ${cost}</text>`;
    g += fig(110, 150, 390, 520, null, 'xMidYMax slice');
    g += small(wrap(quote.toUpperCase(), 14).slice(0, 6), 28, Math.max(y + 22, 230), 11, ink, 'start', 1.35);
    g += `<text x="28" y="486" ${FO} font-size="10" fill="${ink}" letter-spacing="4">${X(typew)}</text><path d="M28,494 L96,494" stroke="${ink}" stroke-width="1.2"/>`;
    g += small(tags, 28, 514, 13, ink, 'start', 1.3, FB);
    if (vp) g += `<g transform="translate(436 230)"><circle r="28" fill="${paper}" stroke="${ink}" stroke-width="2"/><text y="10" ${FA} font-size="26" fill="${ink}" text-anchor="middle">${vp > 0 ? '+' : ''}${vp}</text><text y="-12" ${FO} font-size="7" fill="${ink}" text-anchor="middle" letter-spacing="2">VP</text></g>`;
    if (hasCost) g += `<g transform="translate(436 ${vp ? 296 : 230})"><circle r="28" fill="${ink}"/><text y="10" ${FA} font-size="28" fill="${paper}" text-anchor="middle">${+card.cost || 0}</text></g>`;
  } else if (pr.layout === 'dossier') {
    g += `<rect width="${W}" height="${H}" fill="#14161b"/><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20,0 L0,0 L0,20" fill="none" stroke="#ffffff" stroke-opacity=".05"/></pattern><rect width="${W}" height="${H}" fill="url(#grid)"/>`;
    g += `<path d="M0,0 L230,0 L250,22 L500,22 L500,44 L0,44 Z" fill="#1f2229"/><text x="18" y="29" ${FB} font-size="14" fill="${INK}" letter-spacing="4">FILE ${code}</text><text x="484" y="38" ${FO} font-size="10" fill="${DIM}" text-anchor="end" letter-spacing="3">APES TOGETHER STRONG</text>`;
    g += `<g transform="rotate(-2.5 172 250)"><rect x="22" y="58" width="300" height="392" fill="#e9e6df"/>` + fig(30, 66, 284, 376, '0 0 300 400', 'xMidYMid slice') + `</g>`;
    g += `<path d="M140,46 L140,92 Q140,104 152,104 Q164,104 164,92 L164,54 Q164,46 156,46 Q148,46 148,54 L148,88" fill="none" stroke="#b8bcc6" stroke-width="3" stroke-linecap="round"/>`;
    g += `<rect x="262" y="52" width="74" height="22" fill="${pr.a}" opacity=".8" transform="rotate(32 299 63)"/>`;
    const cls = typew.split(/[ -]/).pop();
    const rows = [['NAME', firstWord(title)], ['CLASS', cls], hasCost ? ['COST', cost] : ['STATUS', 'ACTIVE'], ['THREAT', vp ? (vp > 0 ? '+' : '') + vp + ' VP' : 'LOW']];
    rows.forEach(([k, v], i) => {
      const y = 78 + i * 62, size = Math.min(26, 118 / Math.max(.5, adv(v, 1)));
      g += `<text x="352" y="${y}" ${FO} font-size="9" fill="${pr.a}" letter-spacing="3">${k}</text><text x="352" y="${f1(y + 30)}" ${FA} font-size="${f1(size)}" fill="${INK}">${X(v)}</text><path d="M352,${y + 40} L484,${y + 40}" stroke="#ffffff" stroke-opacity=".15"/>`;
    });
    g += small(tags, 352, 340, 11, INK, 'start', 1.35, FB);
    g += barcode(352, 392, 116, 22, seed, INK) + `<text x="352" y="428" ${FO} font-size="9" fill="${DIM}" letter-spacing="2">${code} // ${X(tags[0] || '')}</text>`;
    const ss = Math.min(30, 120 / Math.max(.5, adv(cls, 1)));
    g += `<g transform="rotate(-9 250 410)" opacity=".92"><rect x="${f1(250 - adv(cls, ss) / 2 - 12)}" y="388" width="${f1(adv(cls, ss) + 24)}" height="${f1(ss * CAP + 18)}" fill="#14161b99" stroke="${K}" stroke-width="3"/><text x="250" y="${f1(397 + ss * CAP)}" ${FA} font-size="${f1(ss)}" fill="${K}" text-anchor="middle" letter-spacing="1">${X(cls)}</text></g>`;
    const nm = title.toUpperCase(), ns = Math.min(56, 452 / Math.max(.5, adv(nm, 1)));
    g += `<text x="24" y="500" ${FA} font-size="${f1(ns)}" fill="${INK}">${X(nm)}</text><rect x="24" y="510" width="120" height="5" fill="${K}"/>`;
  } else {
    // Shadow King: giant distressed title behind the figure, data columns down both sides
    g += `<rect width="${W}" height="${H}" fill="#07070a"/>`;
    const lines = titleLines(title), W0 = 360, top = 44, room = 330, slot = room / lines.length;
    let t = '', y = top;
    for (const ln of lines) { const size = Math.min(slot / CAP * .92, W0 / Math.max(.5, adv(ln, 1)) * 1.3); y += size * CAP; t += `<text x="250" y="${f1(y)}" ${FA} font-size="${f1(size)}" fill="${K}" text-anchor="middle" textLength="${W0}" lengthAdjust="spacingAndGlyphs">${X(ln)}</text>`; y += slot * .08; }
    let r = seed, drips = '';
    for (let i = 0; i < 9; i++) { r = (r * 9301 + 49297) % 233280; const x = 80 + r % 340, h = 16 + r % 70; drips += `<rect x="${x}" y="${Math.round(y - 10)}" width="${3 + r % 5}" height="${h}" rx="3" fill="${K}"/><circle cx="${x + 3}" cy="${Math.round(y - 12 + h)}" r="${3 + r % 3}" fill="${K}"/>`; }
    g += splats(seed, key, 22, [40, 60, 420, 600]) + `<g filter="url(#rough)">${t}${drips}</g>` + fig(40, 60, 420, 560);
    g += `<rect x="0" y="430" width="500" height="320" fill="url(#fade)"/>` + brand();
    g += box(14, 40, 64, 78) + `<text x="46" y="58" ${FO} font-size="10" fill="${key}" text-anchor="middle" letter-spacing="2">${hasCost ? 'COST' : 'YOURS'}</text>`;
    g += hasCost ? `<text x="46" y="106" ${FA} font-size="42" fill="${INK}" text-anchor="middle">${cost}</text>` : `<path d="M46,72 L52,86 L67,86 L55,95 L59,109 L46,100 L33,109 L37,95 L25,86 L40,86 Z" fill="${INK}"/>`;
    const tw = typew.split(' ').pop(), tsize = Math.min(30, 140 / Math.max(1, adv(tw, 1)));
    g += box(14, 128, 64, 160) + `<text transform="translate(55 280) rotate(-90)" ${FA} font-size="${f1(tsize)}" fill="${K}" letter-spacing="1">${X(tw)}</text>`;
    g += `<text transform="translate(71 280) rotate(-90)" ${FO} font-size="9" fill="${DIM}" letter-spacing="2">UNIT ${code}</text>`;
    const fw = firstWord(title), fsize = Math.min(34, 150 / Math.max(1, adv(fw, 1)));
    g += `<text transform="translate(40 304) rotate(90)" ${FA} font-size="${f1(fsize)}" fill="${K}" letter-spacing="2">${X(fw)}</text>`;
    g += small(wrap(quote.toUpperCase(), 14).slice(0, 5), 16, 476, 10.5, INK);
    g += barcode(16, 548, 70, 20, seed, INK) + `<text x="16" y="582" ${FO} font-size="10" fill="${INK}" letter-spacing="1.5">${code} // ${X((tags[0] || '').split(' ').pop())}</text>`;
    g += box(422, 40, 64, 100) + small(tags, 454, 62, 10, INK, 'middle', 1.45);
    g += `<path d="M430,114 L478,114" stroke="${K}" stroke-width="2"/><text x="454" y="131" ${FO} font-size="9" fill="${key}" text-anchor="middle" letter-spacing="1">${code}</text>`;
    g += `<g transform="translate(454 178)"><circle r="25" fill="${PANEL}" stroke="${K}" stroke-width="2.4"/><path d="${EMB[type] || EMB.Starter}" fill="${K}" stroke="${key}" stroke-width="1.5" stroke-linejoin="round"/></g>`;
    iconsFor(card).forEach((k, i) => {
      const y0 = 240 + i * 60;
      g += `<g transform="translate(454 ${y0})"><rect x="-20" y="-20" width="40" height="40" fill="${PANEL}" stroke="${K}" stroke-width="2"/><path d="${ICON_PATH[k]}" transform="scale(1.333)" fill="none" stroke="${key}" stroke-width="1.95" stroke-linejoin="round" stroke-linecap="round"/></g>`
        + `<text x="454" y="${y0 + 32}" ${FO} font-size="8.5" fill="${INK}" text-anchor="middle" letter-spacing="1">${ICON_LABEL[k]}</text>`;
    });
    if (vp) g += box(422, 428, 64, 54) + `<text x="454" y="445" ${FO} font-size="9" fill="${key}" text-anchor="middle" letter-spacing="2">VP</text><text x="454" y="474" ${FA} font-size="27" fill="${INK}" text-anchor="middle">${vp > 0 ? '+' : ''}${vp}</text>`;
  }
  g += sheen;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${opt.noFonts ? '' : `<style>${fontCSS(fonts)}</style>`}${defs}</defs>${g}</svg>`;
}

// ---------------- previews for the pickers ----------------
// A head-and-shoulders crop of the character, in one art style
function headThumb(ch, pr, style) {
  const st = styled(inner(sceneSvg(ch, pr)), style || 'original', pr.a, false, 't');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="55 40 190 190" width="190" height="190"><defs>${st.defs}</defs>${st.body}</svg>`;
}
const svgURL = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
// Turn the card picture into a JPEG for saving (the game shows saved cards as plain images)
function toJPEG(svg, scale) {
  scale = scale || 1.2;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
      const x = cv.getContext('2d'); x.fillStyle = '#07070a'; x.fillRect(0, 0, cv.width, cv.height);
      // fonts inside an SVG image can land a moment after it loads: draw on the next frames
      setTimeout(() => { try { x.drawImage(img, 0, 0, cv.width, cv.height); resolve(cv.toDataURL('image/jpeg', .87)); } catch (e) { reject(e); } }, 60);
    };
    img.onerror = () => reject(new Error('Could not draw the card.'));
    img.src = svgURL(svg);
  });
}

// ---------------- random card ----------------
// Original names and numbers that fit the cost, plus a random look. Rules stay simple: at most 3 actions.
const NAME_A = ['Neon', 'Iron', 'Silent', 'Crimson', 'Static', 'Hollow', 'Velvet', 'Rust', 'Ghost', 'Solar', 'Frost', 'Shadow', 'Copper', 'Wild', 'Night', 'Ember', 'Storm', 'Glass', 'Toxic', 'Golden', 'Paper', 'Quiet', 'Feral', 'Lucky'];
const NAME_B = { Hero: ['Ranger', 'Warden', 'Sparrow', 'Knight', 'Runner', 'Guardian', 'Comet', 'Pilot', 'Fox', 'Monk'], Villain: ['Jackal', 'Baron', 'Viper', 'Mauler', 'Wraith', 'Hex', 'Raider', 'Duke', 'Leech', 'Mask'],
  Boss: ['Tyrant', 'Overlord', 'Empress', 'Warlord', 'Sovereign', 'Colossus'], Power: ['Surge', 'Pulse', 'Blast', 'Flare', 'Rush', 'Shock'], Gear: ['Gauntlet', 'Visor', 'Blade', 'Engine', 'Rig', 'Cannon'], Place: ['Tower', 'Docks', 'Vault', 'Arena', 'Alley', 'Foundry'] };
const TAGS = [['NEVER', 'BACK', 'DOWN'], ['NO RULES', 'NO', 'MERCY'], ['RUN', 'THE', 'NIGHT'], ['BORN', 'TO', 'RISE'], ['STAY', 'ON', 'TOP'], ['HIT', 'FIRST', 'HIT HARD'], ['ALL', 'OR', 'NOTHING'], ['KEEP', 'IT', 'MOVING'], ['FEAR', 'NO', 'ONE'], ['ONE', 'MORE', 'ROUND']];
const QUOTES = ['I do not stop until the job is done.', 'Everyone has a price. Yours is low.', 'Loud is easy. Quiet takes skill.', 'You blinked. That was your mistake.', 'The city sleeps. I do not.', 'Luck is a skill if you practise.', 'Stand with me or stand aside.', 'I was here before the lights came on.'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
function randomCard(type) {
  type = type || pick(['Hero', 'Hero', 'Villain', 'Villain', 'Power', 'Gear', 'Place', 'Boss']);
  const boss = type === 'Boss';
  const cost = boss ? rint(8, 12) : rint(2, 7);
  const card = { name: pick(NAME_A) + ' ' + pick(NAME_B[type] || NAME_B.Hero), type, cost, power: 0, draw: 0, attack: 0, defense: false, remove: 0, vp: boss ? rint(4, 6) : Math.max(1, Math.round(cost / 3)), count: boss ? 1 : rint(1, 3), note: '', fullArt: false };
  let budget = cost + (boss ? 2 : 0); // stronger cards cost more
  const acts = [];
  const add = k => { if (acts.length < 3 && !acts.includes(k)) acts.push(k); };
  if (type !== 'Place') add('power');
  while (acts.length < (cost >= 5 ? 3 : 2) && Math.random() < .8) add(pick(['draw', 'attack', 'remove', type === 'Gear' ? 'defense' : 'power']));
  if (!acts.length) add(pick(['draw', 'remove']));
  for (const k of acts) {
    if (k === 'power') card.power = Math.max(1, Math.min(5, Math.round(budget / 2.2)));
    if (k === 'draw') { card.draw = cost >= 6 ? 2 : 1; budget -= 2 * card.draw; }
    if (k === 'attack') card.attack = boss ? 2 : 1;
    if (k === 'remove') card.remove = cost >= 6 ? 2 : 1;
    if (k === 'defense') card.defense = true;
  }
  if (card.draw && card.power > 1) card.power -= 1;
  return card;
}
function randomLook(card, design) {
  const d = design && design.character ? design : defaults(card);
  const pal = Math.random() < .5 ? pick(PALETTES) : null;
  const pre = pal ? null : pick(PRESETS);
  const chars = Object.keys(A.ROSTER);
  d.character = { base: pick(chars), name: '', tint: Math.random() < .7, scene: Math.random() < .4 ? pick(SCENES) : '', skin: '', hairc: Math.random() < .3 ? pick(HAIRS) : '' };
  d.character.name = (A.NAMES[d.character.base] || [d.character.base])[0];
  const colours = pal ? [pal.p, pal.s, pal.a] : pre.pal;
  Object.assign(d.present, { preset: '', paletteId: pal ? pal.id : '', style: pick(STYLES).id, layout: pick(LAYOUTS).id, p: colours[0], s: colours[1], a: colours[2],
    finish: Math.random() < .25 ? 'metal' : 'matte', duo: Math.random() < .35, title: '', tags: pick(TAGS).slice(), quote: pick(QUOTES) });
  return d;
}

window.CardCreator = { randomCard, randomLook, STYLES, LAYOUTS, PALETTES, PRESETS, SCENES, SKINS, HAIRS, characters, palette, defaults, applyPreset, render, headThumb, svgURL, toJPEG, charCfg, mix, lum };
})();
