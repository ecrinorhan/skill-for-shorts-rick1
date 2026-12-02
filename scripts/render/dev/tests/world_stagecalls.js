// world_stagecalls.js — WORLD test: the cas/env.js calls exactly as scripts/render/stage.js makes them (Take.light /
// legacy tk.sky + tk.sun + tk.hemi -> makeLight, Take.finish -> addSky + addSun, Take.update -> sun.update(camera,
// look, frozenCam) + sky.update(camera) + updaters(t), Stage.drawTake -> applyLight + post.render), without importing
// stage.js (it needs cast.js). legacyLight() is copied from stage.js so the old-storyboard path is checked too.
// Also checks frame-order independence: frame t rendered cold == frame t rendered after other frames.
//
//   node scripts/render/dev/harness.mjs dev/tests/world_stagecalls.js .dev/world/stagecalls.png --w 1080 --h 960
import * as THREE from 'three';
import * as ENV from '../../cas/env.js';
import { makePost } from './world_lib.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ---- copied from stage.js (legacyLight), unchanged
function legacyLight(L) {
  if (!L.sky && !L.sun && !L.hemi) return ['day', {}];
  const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };   // linear
  const top = L.sky ? L.sky.top : '#3e7fd2', bottom = L.sky ? L.sky.bottom : '#b8d0ec';
  const hsl = new THREE.Color(bottom).getHSL({});
  let preset = 'day';
  if (lum(top) < 0.035 && lum(bottom) < 0.25) preset = 'night';
  else if (hsl.h > 0.02 && hsl.h < 0.14 && hsl.s > 0.45 && L.sun && L.sun.dir && L.sun.dir[1] / Math.hypot(...L.sun.dir) < 0.45) preset = 'golden';
  else if (lum(top) < 0.12 || (L.sky && new THREE.Color(top).getHSL({}).s < 0.35)) preset = 'overcast';
  const o = { legacy: true, skyTop: top, skyHorizon: bottom };
  if (L.sun && L.sun.c) { o.sunCol = L.sun.c; if (L.sun.i != null) o.sunI = L.sun.i; }
  if (L.hemi) { o.hemiSky = L.hemi.sky; o.hemiGround = L.hemi.ground; o.hemiI = L.hemi.i; }
  return [preset, o];
}

// the old (RICK) storyboard moods: bridge-keeper MOODS + its sunset take, and a RICK-style night
const CASES = [
  { name: 'tk.light(day)', light: ['day', {}] },
  { name: 'legacy day', legacy: { sky: { top: '#2f7fd8', bottom: '#bfe2ff' }, sun: { c: '#fff0d2', i: 3.3, dir: [-6, 9, 7] }, hemi: { sky: '#d6e9ff', ground: '#8f7a55', i: 1.05 }, fog: { c: '#bfe2ff', near: 70, far: 330 } } },
  { name: 'legacy storm', legacy: { sky: { top: '#3a4668', bottom: '#a3aec8' }, sun: { c: '#e3e9ff', i: 2.5, dir: [-4, 8, 6] }, hemi: { sky: '#b9c6e6', ground: '#55586a', i: 1.3 }, fog: { c: '#a3aec8', near: 45, far: 230 } } },
  { name: 'legacy sunset', legacy: { sky: { top: '#4f4596', bottom: '#ffb070' }, sun: { c: '#ffc98f', i: 3.1, dir: [-9, 4.5, 5] }, hemi: { sky: '#ffd6b0', ground: '#6a4a3a', i: 0.95 }, fog: { c: '#ffb070', near: 50, far: 260 } } },
  { name: 'legacy night', legacy: { sky: { top: '#0b1030', bottom: '#2a3570' }, sun: { c: '#9fb0ff', i: 1.0, dir: [5, 7, -4] }, hemi: { sky: '#5a66b0', ground: '#2a2a4a', i: 0.6 }, fog: { c: '#2a3570', near: 30, far: 220 } } },
  { name: 'tk.light(night)', light: ['night', {}], lamp: true },
];

/** one take: the stage call sequence (build -> finish -> update(t) -> drawTake) */
function take(c) {
  const scene = new THREE.Scene();
  const legacy = c.legacy || {};
  let L = c.light ? ENV.makeLight(...c.light) : null;                          // Take.light()
  const ensure = () => (L = L || ENV.makeLight(...legacyLight(legacy)));        // Take.ensureLight()
  ENV.addGround(scene, { tex: 'grass' });
  const lane = new THREE.Mesh(new THREE.BoxGeometry(16, 0.05, 3), ENV.toonMat({ tex: 'cobble', rep: [4, 0.75] })); lane.position.set(0, 0.025, 0.4); lane.receiveShadow = true; scene.add(lane);
  ENV.house(scene, { p: [-3.2, 0, -4.4], w: 4.2, d: 4, h: 7, style: 0 });
  ENV.house(scene, { p: [1.8, 0, -4.8], w: 4.6, d: 4, h: 8.4, style: 2 });
  ENV.plant(scene, 'tree', { p: [5.6, 0, -3.2], h: 5.5 }); ENV.plant(scene, 'bush', { p: [-6, 0, -2.2], h: 1.1 });
  ENV.signBoard(scene, 'NO\nENTRY', { p: [-1.9, 2.0, -2.15], w: 1.2, h: 0.85 });
  const updaters = [];
  const w = ENV.addWater(scene, ensure(), { y: -0.3, z: -40, size: 200, depth: 40 }); updaters.push((t) => w.update(t));
  ENV.addCloud(scene, ensure(), [-18, 26, -80], 1.2);
  const fl = ENV.flag(scene, { p: [4.0, 0, -1.6], h: 4.2 }); updaters.push((t) => fl.update(t));   // what stage.js should do
  const ch = ENV.chain(scene, (t) => [[-6, 1.2, 1.6], [-2, 1.2 + 0.2 * Math.sin(t * 3), 1.6]], { sag: 0.3, n: 12 }); if (ch.update) updaters.push((t) => ch.update(t));
  const ln = ENV.kit(scene, 'lantern', { p: [-4.4, 0, -0.6], light: c.lamp ? { i: 16, dist: 9 } : false });
  // Take.finish()
  ensure();
  const f = legacy.fog;
  if (f) { L.fog = f.c ?? L.fog; L.fogNear = f.near ?? L.fogNear; L.fogFar = f.far ?? L.fogFar; }
  const sky = ENV.addSky(scene, L);
  const shots = [{ pos: [-0.6, 2.6, 17], look: [-0.4, 1.9, -1.5] }];
  const frozenCam = { pos: V(shots[0].pos), look: V(shots[0].look) };
  const so = legacy.sun || {};
  const sun = ENV.addSun(scene, L, { area: so.area, mapSize: so.map, dir: legacy.sun ? legacy.sun.dir : undefined, focus: null });
  const camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.1, 1500); camera.layers.enable(ENV.NOINK);
  const look = new THREE.Vector3();
  // Take.update(t): a slow push + orbit so every frame has a different camera
  const update = (t) => {
    const p = V(shots[0].pos), lk = V(shots[0].look), rel = p.sub(lk).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(4 * t)).multiplyScalar(1 - 0.045 * t);
    look.copy(lk); camera.position.copy(lk).add(rel); camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    sun.update(camera, look, frozenCam); sky.update(camera);
    for (const fn of updaters) fn(t);
    scene.updateMatrixWorld();
  };
  return { scene, camera, L, update, sun, preset: L.name };
}

export default async function ({ W, H }) {
  const n = CASES.length, tw = Math.floor(W / n) & ~1, th = Math.round(tw * 16 / 9) & ~1;
  const post = makePost(tw, th);
  const out = document.createElement('canvas'); out.width = tw * n; out.height = th + 60;
  const g = out.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, out.width, out.height);
  const info = { tiles: [] };
  const grab = () => { const c = document.createElement('canvas'); c.width = tw; c.height = th; c.getContext('2d').drawImage(post.canvas, 0, 0); return c; };
  const same = (a, b) => { const x = a.getContext('2d').getImageData(0, 0, tw, th).data, y = b.getContext('2d').getImageData(0, 0, tw, th).data; let d = 0; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) d++; return d; };
  for (let i = 0; i < n; i++) {
    const tk = take(CASES[i]);
    const draw = (t) => { tk.update(t); ENV.applyLight(tk.L); post.render(tk.scene, tk.camera, { focus: 11, cInf: 0, grade: tk.L.grade ?? 'day', ink: tk.L.ink ?? true }); return grab(); };
    const cold = draw(2.0);                       // frame t = 2 s first
    draw(0); draw(0.5); draw(3.7);                 // other frames in between
    const warm = draw(2.0);                       // frame t = 2 s again
    g.drawImage(warm, i * tw, 0);
    g.fillStyle = '#fff'; g.font = '15px sans-serif'; g.fillText(`${CASES[i].name} -> ${tk.preset}`, i * tw + 6, th + 22);
    const d = tk.sun.dirToSun;
    info.tiles.push({ case: CASES[i].name, preset: tk.preset, grade: tk.L.grade, sunDir: [d.x, d.y, d.z].map((v) => +v.toFixed(3)), skyTop: tk.L.top, fog: tk.L.fog,
      lit: tk.L.lit.map((v) => +v.toFixed(3)), shade: tk.L.shade.map((v) => +v.toFixed(3)), orderDiffPx: same(cold, warm) });
  }
  return { canvas: out, info };
}
