// world_unit.js — WORLD unit checks in the renderer page (no picture worth looking at; the info is the result).
//   node scripts/render/dev/harness.mjs dev/tests/world_unit.js .dev/fix/world/unit.png --w 64 --h 64
// Every check prints { ok, ... }; info.allOk = every check passed. Covers the verify findings
// code3 (flag draw cache), code8 (ctex seeds), code10 (unknown preset warning), code6 (moving strand point count),
// api2 (hedge length), code9 (ink RMAX at large output sizes), plus the light variants (golden town / day facades).
import * as THREE from 'three';
import * as ENV from '../../cas/env.js';
import { ctex, paintTex } from '../../cas/paint.js';
import { InkPass } from '../../cas/ink.js';

export default async function ({ out }) {
  const info = {};
  const sc = new THREE.Scene();

  // code3: two closures with the same source text and different captured colours -> two pictures
  const mk = (col) => (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); };
  const f1 = ENV.flag(sc, { draw: mk('#ff0000') }), f2 = ENV.flag(sc, { draw: mk('#0000ff') });
  const shared = mk('#00ff00'), f3 = ENV.flag(sc, { draw: shared }), f4 = ENV.flag(sc, { draw: shared });
  const map = (f) => f.children[2].material.map;
  const px = (t) => { const c = t.image.getContext('2d', { willReadFrequently: true }).getImageData(10, 10, 1, 1).data; return [c[0], c[1], c[2]]; };
  info.code3 = { red: px(map(f1)), blue: px(map(f2)), sameFnShares: map(f3) === map(f4) };
  info.code3.ok = info.code3.red.join() === '255,0,0' && info.code3.blue.join() === '0,0,255' && map(f1) !== map(f2) && info.code3.sameFnShares;

  // code8: keys of equal length and first letter draw different random streams; the same key stays identical
  const r = [];
  ctex('k_one', 4, 4, (g, rnd) => r.push([rnd(), rnd()]));
  ctex('k_two', 4, 4, (g, rnd) => r.push([rnd(), rnd()]));
  ctex('roofHD#aa5533', 4, 4, (g, rnd) => r.push([rnd(), rnd()]));
  ctex('roofHD#bb6644', 4, 4, (g, rnd) => r.push([rnd(), rnd()]));
  const s = r.map((x) => JSON.stringify(x));
  info.code8 = { k_one_vs_k_two_same: s[0] === s[1], roof_pair_same: s[2] === s[3] };
  info.code8.ok = !info.code8.k_one_vs_k_two_same && !info.code8.roof_pair_same;

  // code10: an unknown preset name falls back to day WITH a console warning; known names and aliases stay silent
  const warns = [], cw = console.warn;
  console.warn = (...a) => { warns.push(a.join(' ')); };
  const Ls = ['nigth', 'sunset', 'golden', 'day', 'golden_town', 'day_facades'].map((n) => [n, ENV.makeLight(n).name]);
  console.warn = cw;
  info.code10 = { names: Ls, warnings: warns.map((w) => w.slice(0, 60)) };
  info.code10.ok = warns.length === 1 && /nigth/.test(warns[0]) && Ls[0][1] === 'day';

  // code6: a moving rope whose point list grows after t = 0 reaches its last point
  const rope = ENV.chain(sc, (t) => (t < 2 ? [[-2, 2, 0], [2, 2, 0]] : [[-2, 2, 0], [0, 1.5, 0], [2, 2, 0], [3, 3, 0], [4, 2, 0]]), { c: '#7a5a3c' });
  const extent = () => { const g = rope.mesh.geometry, p = g.attributes.position, n = g.drawRange.count === Infinity ? p.count : Math.max(...Array.from(g.index.array.slice(0, g.drawRange.count))) + 1;
    const b = new THREE.Box3(); for (let i = 0; i < n; i++) b.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i)); return b; };
  rope.update(0); const b0 = extent();
  rope.update(3); const b3 = extent();
  rope.update(1); const b1 = extent();        // back to 2 points: identical to t = 0 (frame-order independent)
  info.code6 = { t0x: [+b0.min.x.toFixed(2), +b0.max.x.toFixed(2)], t3x: [+b3.min.x.toFixed(2), +b3.max.x.toFixed(2)], t3maxY: +b3.max.y.toFixed(2), t1x: [+b1.min.x.toFixed(2), +b1.max.x.toFixed(2)] };
  info.code6.ok = Math.abs(b3.max.x - 4.04) < 0.06 && b3.max.y > 2.9 && Math.abs(b1.max.x - b0.max.x) < 1e-6 && Math.abs(b0.max.x - 2.0) < 0.06;

  // api2: hedge length from len or w; short hedges are as long as asked; 3.4-4.6 m hedges centred
  const size = (o) => { const g = ENV.plant(sc, 'hedge', { p: [0, 0, 0], h: 1.5, ...o }); g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g); return [+(b.max.x - b.min.x).toFixed(2), +((b.max.x + b.min.x) / 2).toFixed(2)]; };
  info.api2 = { w6: size({ w: 6 }), len6: size({ len: 6 }), w1: size({ w: 1 }), w2: size({ w: 2 }), len4: size({ len: 4 }), dflt: size({}) };
  const near = (a, v) => Math.abs(a[0] - v) < 0.06 && Math.abs(a[1]) < 0.06;
  info.api2.ok = near(info.api2.w6, 6) && near(info.api2.len6, 6) && near(info.api2.w1, 1) && near(info.api2.w2, 2) && near(info.api2.len4, 4) && near(info.api2.dflt, 3.3);

  // code9: ink search radius follows the output height (>= 9 at 1080 / 1440, covers 2x / 3x)
  const ink = new InkPass(null, null);
  const rmax = (h) => { ink.setSize(Math.round(h * 9 / 16), h); return ink.maskMat.defines.RMAX; };
  info.code9 = { h1920: rmax(1920), h2560: rmax(2560), h3840: rmax(3840), h5760: rmax(5760) };
  info.code9.ok = info.code9.h1920 === 9 && info.code9.h2560 === 9 && info.code9.h3840 >= Math.ceil(5.1 * 2 + 1) && info.code9.h5760 >= Math.ceil(5.1 * 3 + 1);
  ink.dispose && ink.dispose();

  // light variants: CAS defaults untouched, opt-in variants differ only in the tuned fields
  const g0 = ENV.makeLight('golden'), gt = ENV.makeLight('golden', { town: true }), ga = ENV.makeLight('golden_town');
  const d0 = ENV.makeLight('day'), df = ENV.makeLight('day', { facades: true });
  info.variants = { golden: [g0.az, g0.el, g0.lit.map((v) => +v.toFixed(3))], goldenTown: [gt.az, gt.el, gt.lit.map((v) => +v.toFixed(3)), gt.name, gt.grade], alias: [ga.az, ga.el, ga.name],
    day: [d0.az, d0.el], dayFacades: [df.az, df.el, df.name], townOverride: ENV.makeLight('golden', { town: true, az: 140 }).az };
  info.variants.ok = g0.az === 6 && g0.el === 7 && gt.name === 'golden' && gt.grade === 'golden' && gt.az !== 6 && ga.az === gt.az && d0.az === 75 && df.az !== 75
    && info.variants.townOverride === 140;

  // paint textures still build (seed change must not break any painter)
  for (const k of ['planks', 'stone', 'grass', 'gravel', 'cobble', 'brick', 'roof', 'facade', 'water', 'checker', 'plaster', 'wood', 'dirt', 'sand', 'snow', 'mottle']) paintTex(k);
  paintTex('plaster', '#d8c8a8', null, { chips: true });

  info.allOk = ['code3', 'code8', 'code10', 'code6', 'api2', 'code9', 'variants'].every((k) => info[k].ok);
  out.width = out.height = 8;
  return { canvas: out, info };
}
