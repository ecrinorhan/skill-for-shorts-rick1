// char_cards.js — CHAR tests for cast.js + cas/cards.js through the real Stage (stage.js).
//   node scripts/render/dev/harness.mjs dev/tests/char_cards.js .dev/char/<out>.png --arg '{"section":"edge"}'
//   sections:
//     project  --project <dir>: the project's storyboard, frames arg.frames (default: middle of take 1), arg.scale
//     edge     inline storyboard: every preset, crowd variants > looks, zero-length walk, unknown pose / expr / item,
//              an actor riding a rotated moving group, a lantern at night, every fx kind, no-sun take
//     det      frame-order determinism: frames rendered in two orders, pixel diff (arg.frames, arg.scale)
//     pool     pool stays bounded over arg.n passes (walking actor + crowd + fx)
//     tiers    the drawing tier chosen at several distances / scales
// arg.patch (default true): load stage.js with Take's light state renamed (stage.js:163 `this.light = null` shadows the
// tk.light() method; LEAD fix pending). Set false to test the file as it is.
import * as THREE from 'three';

async function loadStage(patch = true) {
  if (!patch) return import('/stage.js');
  let src = await fetch('/stage.js').then((r) => r.text());
  src = src.replace(/\b(this|tk|t)\.light\b(?!\s*\()/g, '$1.lightState')
    .replace(/from '\.\/(.*?)'/g, (m, f) => `from '${location.origin}/${f}'`);
  return import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
}
const fakeVoice = (n = 24, dur = 2.5) => {
  const sentences = [...Array(n).keys()].map((i) => ({ start: i * dur, end: i * dur + dur - 0.3, text: `s${i}` }));
  const words = sentences.map((s, i) => ({ text: `w${i}`, start: s.start, end: s.end }));
  return { sentences, words, captions: [], duration: n * dur };
};
const warnings = [];
const origWarn = console.warn.bind(console);
console.warn = (...a) => { warnings.push(a.join(' ')); origWarn(...a); };

/** contact sheet of canvases, each scaled to width cw */
function sheet(cvs, cw, cols, labels = []) {
  const ch = Math.round(cw * cvs[0].height / cvs[0].width), rows = Math.ceil(cvs.length / cols);
  const out = document.createElement('canvas'); out.width = cols * cw; out.height = rows * ch;
  const g = out.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, out.width, out.height);
  cvs.forEach((c, i) => {
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
    g.drawImage(c, x, y, cw, ch);
    if (labels[i]) { g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y, cw, 22); g.fillStyle = '#fff'; g.font = '15px sans-serif'; g.fillText(labels[i], x + 6, y + 16); }
  });
  return out;
}
const snap = (cv) => { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); return c; };
const pixels = (cv) => cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data;
function diff(a, b) {
  const A = pixels(a), B = pixels(b); let n = 0, mx = 0;
  for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d) { n++; if (d > mx) mx = d; } }
  return { px: n, max: mx };
}

// ------------------------------------------------------------------ inline storyboard (edge cases)
const CAST = {
  hero: { skin: '#f2c9a0', top: '#3f6fb5', bottom: '#3b3f52', boots: '#4a3426', hat: { type: 'cap', color: '#e2453c' }, hair: { style: 'short', color: '#5a3a22' } },
  baker: { jacket: '#b5653f', pants: '#3b3f52', boots: '#4a3426', hat: 'tophat', skin: '#f5c9a0', moustache: '#4a3020' },
  lady: { jacket: '#5a8fc2', pants: '#3b3f52', boots: '#4a3426', hat: 'bonnet', dress: '#c25a7a', skin: '#ecd0b6' },
  kid: { skin: '#e8b98a', top: '#f08a2c', bottom: '#3b5b9a', boots: '#f4f1ea', hat: { type: 'beanie', color: '#d94f3d', band: '#f4f0e6' }, hair: { style: 'bald' }, build: 0.9 },
  soldier: { jacket: '#357650', pants: '#3d4440', boots: '#241726', hat: 'shako', belt: '#f1efe6', buttons: '#d9dde0', rifle: true },
  keeper: { skin: '#e9b98c', top: '#c9742e', bottom: '#4a3f38', boots: '#2a2420', detail: 'scarf', detailColor: '#2f8f86', hat: { type: 'brim', color: '#6a4a2e' }, moustache: '#dcd7cf', hair: { style: 'grey', color: '#dcd7cf' }, build: 1.08 },
};
function set(tk, o = {}) {
  tk.ground({ tex: o.tex || 'grass' });
  tk.box(40, 0.06, 5, { p: [0, 0.03, 0.5], tex: 'cobble', cast: false });
  [-10, -5, 0, 5, 10].forEach((x, i) => tk.house({ p: [x, 0, -7], yaw: 0, w: 4.4, d: 4, h: [7, 8.4, 9.8][i % 3], style: i }));
  tk.tree(-9, -2.5, { h: 5 }); tk.bush(6, -2.6, { h: 1.0 });
}
function edgeBoard(POSES) {
  const takes = [];
  const T = (id, start, join, build) => takes.push({ id, start, join, build });
  // A: day, everything at once
  T('day', 0, 'start', (tk) => {
    tk.light('day');
    set(tk);
    tk.actor('hero', 'hero', { p: [-2.2, 0, 1.2], pose: 'point', expr: 'determined', face: 'right', item: 'lantern' })
      .key(1.0, { pose: 'salute', expr: 'smug' });
    tk.actor('lady', 'lady', { p: [-0.9, 0, 0.6], pose: 'hips', expr: 'happy', face: 'front' });
    tk.actor('ghost', 'baker', { p: [0.3, 0, 1.0], pose: 'moonwalk', expr: 'perplexed', face: 'left', item: 'banana' });   // unknown names
    tk.actor('still', 'kid', { p: [1.4, 0, 1.6], pose: 'stand', expr: 'grin', face: 'left', height: 1.2 }).walk(0.5, 2.5, [1.4, 1.6]);  // zero-length walk
    tk.actor('walker', 'soldier', { p: [-4, 0, 2.6], pose: 'stand', expr: 'stern' }).walk(0, 6, [4, 2.6], { gait: 'march', step: 0.7 });
    tk.actor('toward', 'keeper', { p: [2.6, 0, -3], pose: 'stand', expr: 'worried' }).walk(0, 6, [2.4, 4], { gait: 'walk' });
    // a rider on a rotated, moving cart: still faces the camera, sits at standing hip height
    const cart = tk.group({ p: [-1.5, 0, -1.8], r: [0, 35, 0] });
    tk.box(1.4, 0.5, 0.9, { in: cart, p: [0, 0.45, 0], tex: 'planks' });
    tk.tween(cart, 'position', [[0, [-1.5, 0, -1.8]], [6, [0, 0, -1.8]]], 'linear');
    tk.every((t) => { cart.rotation.y = THREE.MathUtils.degToRad(35 + 20 * t); });
    tk.actor('rider', 'kid', { in: cart, p: [0, 0.7, 0], pose: POSES.sit, expr: 'laugh', face: 'right', height: 1.2 });
    // crowd: 3 variants of 2 looks (variants > looks), marching
    tk.crowd(['soldier', 'baker'], 6, (i, t) => [-3.5 + (i % 3) * 0.9 + 0.5 * t, 0, 4.2 + Math.floor(i / 3) * 0.9], { variants: 3, state: (t) => ({ phase: t * 1.0, gait: 'march', expr: 'grin', face: 'right', dir: [1, 0] }) });
    tk.fx('burst', { t: 0.9, p: [-1.8, 1.7, 1.2], size: 0.8, life: 1.5 });
    tk.fx('stars', { t: 0, p: [0.3, 2.15, 1.0], size: 0.7, life: 10 });
    tk.fx('note', { t: 0.4, p: [-0.9, 2.0, 0.6], life: 3 });
    tk.fx('puff', { t: 0.8, p: [2.0, 0.3, 2], size: 0.9, life: 2 });
    tk.fx('ring', { t: 0, p: [1.5, 0.04, 3.2], life: 4 });
    tk.fx('creak', { t: 0, p: [-2.8, 1.0, -0.5], size: 0.6, life: 8 });
    tk.fx('plank', { t: 0, p: [2.6, 0.2, 3.0] });
    tk.cam([{ t: -1, pos: [0, 3.0, 13.5], look: [0, 1.0, 0.6], fov: 45, dof: 0, push: 0 }]);
  });
  // B: golden (real card shadows), crowd near and far
  T('golden', 8, 'cut', (tk) => {
    tk.light('golden', { az: 130, el: 14 });            // sun behind the camera's right: the cards' real shadows fall on the lit street
    set(tk);
    tk.actor('keeper', 'keeper', { p: [1.5, 0, 1.5], pose: 'stop', expr: 'angry', face: 'left' });
    tk.actor('baker', 'baker', { p: [-0.5, 0, 0.2], pose: 'shrug', expr: 'bored', face: 'right' });
    tk.crowd(['soldier'], 8, (i) => [-3 + (i % 4) * 1.0, 0, -1.5 - Math.floor(i / 4) * 1.4], { variants: 2, state: { pose: 'salute', expr: 'stern', face: 'front' } });
    tk.fx('splash', { t: 8, p: [3.5, 0, -1], size: 2.0, life: 3 });
    tk.cam([{ t: 7, pos: [4.5, 1.9, 7.5], look: [0, 1.1, 0.5], fov: 38, dof: 0, push: 0 }]);
  });
  // C: night, lantern
  T('night', 16, 'cut', (tk) => {
    tk.light('night');
    set(tk);
    tk.lamp([-2.2, 2.6, 1.2], '#ffc56a', 18, 10, { glow: 0.5 });
    tk.actor('hero', 'hero', { p: [0.3, 0, 1.6], pose: 'carry', expr: 'worried', face: 'front', item: 'lantern' });
    tk.actor('kid', 'kid', { p: [-0.9, 0, 0.8], pose: 'cower', expr: 'shock', face: 'right', height: 1.2 });
    tk.cam([{ t: 15, pos: [0.2, 1.8, 7.5], look: [-0.2, 1.1, 1.0], fov: 38, dof: 0, push: 0 }]);
  });
  // D: overcast + interior side by side in time; E: no sun at all
  T('overcast', 24, 'cut', (tk) => {
    tk.light('overcast'); set(tk);
    tk.actor('lady', 'lady', { p: [0, 0, 1], pose: 'sit', expr: 'smile', face: 'right' });
    tk.actor('hero', 'hero', { p: [1.3, 0, 1.4], pose: 'armsUp', expr: 'shout', face: 'left' });
    tk.cam([{ t: 23, pos: [0.6, 1.6, 7.5], look: [0.6, 0.9, 1], fov: 38, dof: 0, push: 0 }]);
  });
  T('interior', 32, 'cut', (tk) => {
    tk.light('interior');
    tk.box(8, 0.1, 8, { p: [0, -0.05, 0], tex: 'planks' });
    tk.box(8, 4, 0.2, { p: [0, 2, -4], tex: 'plaster', c: '#e8d2b0' });
    tk.box(0.2, 4, 8, { p: [-4, 2, 0], tex: 'plaster', c: '#d9c39f' });
    tk.lamp([0.5, 2.6, -1], '#ffcf88', 22, 9, { glow: 0.3 });
    tk.actor('baker', 'baker', { p: [-0.6, 0, -1.2], pose: 'laugh', expr: 'laugh', face: 'right', item: 'cup' });
    tk.actor('keeper', 'keeper', { p: [1.2, 0, -0.6], pose: 'hold', expr: 'bored', face: 'left', item: 'sword' });
    tk.cam([{ t: 31, pos: [0.3, 1.6, 5.6], look: [0.3, 1.1, -1.0], fov: 38, dof: 0, push: 0 }]);
  });
  T('nosun', 40, 'cut', (tk) => {
    tk.light('day'); set(tk);
    tk.actor('hero', 'hero', { p: [0, 0, 1], pose: 'pointUp', expr: 'happy', face: 'right' });
    tk.fx('burst', { t: 40, p: [0.8, 2.2, 1], life: 9 });
    tk.cam([{ t: 39, pos: [0.3, 1.5, 5], look: [0, 1.1, 0.8], fov: 38, dof: 0, push: 0 }]);
  });
  // F: face close-up (largest canvas tier), golden, slow push
  T('close', 48, 'cut', (tk) => {
    tk.light('golden'); set(tk);
    tk.actor('hero', 'hero', { p: [0, 0, 1], pose: 'stand', expr: 'neutral', face: 'right' }).key(49.5, { expr: 'shock' });
    tk.cam([{ t: 47, pos: [0.25, 1.62, 2.1], look: [0.02, 1.5, 1], fov: 38, dof: 0, push: 0.02 }]);
  });
  return { cast: CAST, takes, style: { captions: false } };
}

async function makeStage(arg, board, voice) {
  const { Stage } = await loadStage(arg.patch !== false);
  return new Stage({ storyboard: board, ...voice, scale: arg.scale ?? 0.5 });
}

export default async function ({ arg }) {
  arg = arg || {};
  const sec = arg.section || 'edge';
  const { POSES } = await import('/cast.js');
  if (sec === 'edge' || sec === 'det' || sec === 'pool') {
    const voice = fakeVoice();
    const board = edgeBoard(POSES);
    const stage = await makeStage(arg, board, voice);
    // the no-sun take: drop its sun so env.sunDir is null
    const ns = stage.takes.find((t) => t.id === 'nosun');
    if (ns) ns.sunCtl = null;
    if (arg.noCardShadow) for (const tk of stage.takes) { for (const a of tk.actors) a.view.fig.castShadow = false; for (const c of tk.crowds) for (const f of c.view.figs) f.castShadow = false; }
    if (arg.hideCards) for (const tk of stage.takes) tk.scene.traverse((o) => { if (o.name === 'toonActor' || o.name === 'toonCrowd') o.visible = false; });
    const t0 = performance.now();
    if (sec === 'edge') {
      const frames = arg.frames || [15, 45, 150, 250, 485, 725, 965, 1205, 1470];
      const cvs = [];
      for (const f of frames) { stage.render(f); cvs.push(snap(stage.out)); }
      const { pool } = await import('/cast.js');
      return { canvas: sheet(cvs, arg.cw || 540, arg.cols || 4, frames.map((f) => `f${f} ${stage.takes.find((t) => f / 30 >= t.start && f / 30 < t.end)?.id}`)),
        info: { ms: Math.round(performance.now() - t0), pool: pool.stats(), warnings: [...new Set(warnings)] } };
    }
    if (sec === 'det') {
      const frames = arg.frames || [15, 45, 150, 485, 725];
      const A = {}, B = {};
      for (const f of frames) { stage.render(f); A[f] = snap(stage.out); }
      for (const f of frames.slice().reverse()) { stage.render(f); B[f] = snap(stage.out); }
      stage.render(frames[0]); stage.render(frames[0]); const C = snap(stage.out);
      const res = Object.fromEntries(frames.map((f) => [f, diff(A[f], B[f])]));
      res.twice = diff(A[frames[0]], C);
      return { canvas: sheet(frames.map((f) => A[f]), 360, frames.length), info: { diff: res, warnings: [...new Set(warnings)] } };
    }
    if (sec === 'pool') {
      const { pool } = await import('/cast.js');
      const n = arg.n || 1500, marks = [];
      for (let f = 0; f < n; f++) {
        const tk = stage.takes[0];
        tk.update((f % 180) / 30);                         // walking actors, crowd, fx: new drawings every frame
        if (f % 250 === 0 || f === n - 1) marks.push({ f, ...pool.stats() });
      }
      stage.render(150);
      return { canvas: snap(stage.out), info: { marks, ms: Math.round(performance.now() - t0) } };
    }
  }
  if (sec === 'project') {
    const j = (n) => fetch('/project/' + n).then((r) => r.json());
    const [sb, sentences, words, captions, meta] = await Promise.all([import('/project/storyboard.mjs'), j('sentences.json'), j('words.json'), j('captions.json'), j('voice_meta.json')]);
    const stage = await makeStage(arg, sb.default, { sentences, words, captions, duration: meta.duration_s });
    const tl = stage.timeline();
    const frames = arg.frames || [Math.round(((tl.takes[0].start + tl.takes[0].end) / 2) * 30)];
    const t0 = performance.now(), cvs = [];
    for (const f of frames) { stage.render(f); cvs.push(snap(stage.out)); }
    const { pool } = await import('/cast.js');
    return { canvas: cvs.length === 1 ? cvs[0] : sheet(cvs, arg.cw || 540, arg.cols || 4, frames.map((f) => `f${f}`)),
      info: { frames, ms: Math.round(performance.now() - t0), takes: tl.takes.map((t) => [t.id, t.start, t.end]), pool: pool.stats(), warnings: [...new Set(warnings)] } };
  }
  if (sec === 'tiers') {
    const { tierFor, TIERS } = await import('/cas/cards.js');
    const rows = [];
    for (const px of [1, 4 / 3]) for (const d of [1.2, 2, 3, 5, 8, 12, 20, 40]) rows.push({ px: +px.toFixed(3), d, k1: TIERS[tierFor(d, 1, 38, px)][1], kid: TIERS[tierFor(d, 0.7, 38, px)][1], fov60: TIERS[tierFor(d, 1, 60, px)][1] });
    const c = document.createElement('canvas'); c.width = c.height = 8;
    return { canvas: c, info: rows };
  }
  throw new Error('unknown section ' + sec);
}
