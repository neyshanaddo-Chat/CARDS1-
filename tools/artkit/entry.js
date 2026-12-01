import * as rt from './src/__target__/org.transcrypt.__runtime__.js';
import {draw_character, draw_cutout} from './src/__target__/artkit.js';
const deep = v => Array.isArray(v) ? v.map(deep) : (v && typeof v === 'object') ? rt.dict(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)]))) : v;
const wrap = f => (cfg, seed) => { try { return f(deep(cfg), seed || 1); } catch (e) { throw new Error('ArtKit: ' + ((e && e.__args__ && e.__args__[0]) || e)); } };
window.ArtKit = { character: wrap(draw_character), cutout: wrap(draw_cutout) };
