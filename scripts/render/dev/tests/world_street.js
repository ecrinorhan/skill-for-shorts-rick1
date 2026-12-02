// world_street.js — WORLD test: a CAS village street built only through cas/env.js (the functions stage.js routes the
// Take builders to), rendered through the post chain copied from smoke.js (dev/tests/world_lib.js), with the look
// numbers measured on the read-back pixels (reports/grade.md definitions).
//
//   node scripts/render/dev/harness.mjs dev/tests/world_street.js .dev/world/street_day.png --w 1080 --h 1920 --arg '{"preset":"day"}'
//   arg: { preset: day|golden|night|overcast|interior, scene: street|room, cam: street|quay|close, lamps (default: night),
//          grade (override), probe: true (sky-only render for the horizon / top numbers) }
import * as THREE from 'three';
import * as ENV from '../../cas/env.js';
import { makePost, measure, patch, lumOf } from './world_lib.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ the street
function street(scene, L, o) {
  const lamps = [];
  // banks: grass both sides of the river (river z -42 .. -90)
  ENV.addGround(scene, { size: 600, z: -42 + 300 });
  ENV.addGround(scene, { size: 600, z: -90 - 300 });
  const water = ENV.addWater(scene, L, { size: 600, depth: 48, z: -66, y: -0.7 });
  // quay walls + coping
  const stone = ENV.toonMat({ tex: 'stone', rep: [150, 1] }), cope = ENV.toonMat({ tex: 'stone', c: '#e6dccd', rep: [300, 1] });
  for (const [z, s] of [[-42, -1], [-90, 1]]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(600, 1.5, 0.6), stone); w.position.set(0, -0.5, z + s * 0.3); w.receiveShadow = true; w.castShadow = true; scene.add(w);
    const c = new THREE.Mesh(new THREE.BoxGeometry(600, 0.18, 0.9), cope); c.position.set(0, 0.3, z + s * 0.35); c.receiveShadow = true; c.castShadow = true; scene.add(c);
  }
  // cobbled market street x -6 .. 6, kerbs, gravel paths, house fronts at |x| = 7.2
  const road = new THREE.Mesh(new THREE.PlaneGeometry(12, 72).rotateX(-Math.PI / 2), ENV.toonMat({ tex: 'cobble', rep: [12 / 4, 72 / 4] }));
  road.position.set(0, 0.02, -6); road.receiveShadow = true; scene.add(road);
  for (const s of [-1, 1]) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 72), ENV.toonMat({ tex: 'stone', c: '#cfc3ad', rep: [1, 36] }));
    k.position.set(s * 6.14, 0.07, -6); k.receiveShadow = k.castShadow = true; scene.add(k);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 72).rotateX(-Math.PI / 2), ENV.toonMat({ tex: 'gravel', rep: [0.45, 36] }));
    path.position.set(s * 6.75, 0.025, -6); path.receiveShadow = true; scene.add(path);
  }
  let z = 27;
  const widths = [7, 9, 7, 7, 9, 7, 9], heights = [7, 8.4, 9.8, 7, 8.4, 9.8, 8.4];
  for (let i = 0; i < 7; i++) {
    const w = widths[i];
    for (const s of [-1, 1]) {
      const zc = z - w / 2 + (s > 0 ? -1.2 : 0);
      ENV.house(scene, { p: [s * (7.2 + 4), 0, zc], yaw: s < 0 ? 90 : -90, w, d: 8, h: heights[(i + (s > 0 ? 3 : 0)) % 7], style: (i * 3 + (s > 0 ? 5 : 0)) % 8, lit: 0.5, seed: i * 2 + (s > 0 ? 1 : 0) });
    }
    z -= w + (i % 3 === 1 ? 1.6 : 0.3);
  }
  // front gardens: hedges and flowers; street trees and bushes on the cobbles
  for (const s of [-1, 1]) {
    ENV.plant(scene, 'hedge', { p: [s * 6.75, 0, 12], len: 6.5, h: 0.9, yaw: 90 });
    ENV.plant(scene, 'hedge', { p: [s * 6.75, 0, -22], len: 5, h: 0.9, yaw: 90 });
    for (const zz of [6.5, 5.2, -14, -15.4]) ENV.plant(scene, 'flowers', { p: [s * 6.7, 0, zz + (s > 0 ? 0.6 : 0)], h: 0.55 });
  }
  ENV.plant(scene, 'tree', { p: [-4.6, 0, 9], h: 7 });
  ENV.plant(scene, 'tall', { p: [4.8, 0, -11], h: 8.6 });
  ENV.plant(scene, 'tree', { p: [-4.8, 0, -30], h: 7.4 });
  ENV.plant(scene, 'bush', { p: [5.3, 0, 3.5], h: 1.2 });
  ENV.plant(scene, 'bush', { p: [-5.4, 0, -21], h: 1.3 });
  // lanterns (lights only when asked: night)
  for (const [x, zz] of [[5.6, 19], [-5.6, 2], [5.6, -4], [-5.6, -17], [5.6, -26]]) {
    const g = ENV.kit(scene, 'lantern', { p: [x, 0, zz], light: o.lamps ? { i: o.lampI ?? 16, dist: o.lampDist ?? 11 } : false });
    if (g && g.userData.light) lamps.push(g.userData.light);
  }
  // sign, banner, flag, quay bollards + chain
  ENV.signBoard(scene, 'MILL\nLANE', { p: [2.4, 1.75, 16.5], w: 1.3, h: 0.95, posts: 1.75, yaw: -18 });
  ENV.banner(scene, { p: [-6.0, 0, -6.5], yaw: 90, h: 3.8 });
  const flag = ENV.flag(scene, { p: [7.5, 0, -39.5], h: 7 });
  const boll = ENV.toonMat({ c: '#3d414c', metal: 0.5 });
  const pts = [];
  for (let x = -6; x <= 6; x += 3) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 12), boll); b.position.set(x, 0.45, -41.3); b.castShadow = b.receiveShadow = true; scene.add(b);
    pts.push([x, 0.8, -41.3]);
  }
  for (let i = 0; i + 1 < pts.length; i++) ENV.chain(scene, [pts[i], pts[i + 1]], { sag: 0.35, n: 14, h: 0.09 });
  // far bank: houses facing the river, trees, hills
  for (let i = 0; i < 12; i++) {
    const x = -46 + i * 8.2 + (i % 3) * 0.8;
    if (Math.abs(x) < 3) continue;
    ENV.house(scene, { p: [x, 0, -100.5], yaw: 0, w: 7.4, d: 8, style: (i * 5 + 1) % 8, lit: 0.5, seed: 40 + i });
  }
  for (let i = 0; i < 16; i++) ENV.plant(scene, ['tree', 'cone', 'fat', 'tall'][i % 4], { p: [-70 + i * 9.5, 0, -112 - (i % 3) * 7], h: 9 + (i % 4) });
  ENV.plant(scene, 'tree', { p: [-12, 0, -94], h: 7.5 });
  ENV.plant(scene, 'cone', { p: [13, 0, -94.5], h: 8.5 });
  const hillM = [ENV.toonMat({ c: '#78b257' }), ENV.toonMat({ c: '#6aa24e' }), ENV.toonMat({ c: '#8bbf63' })];
  const hill = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  [[-160, -330, 160, 46, 110], [40, -420, 230, 60, 120], [230, -300, 150, 40, 110], [-330, -260, 170, 40, 120]].forEach(([x, zz, sx, sy, sz], i) => {
    const m = new THREE.Mesh(hill, hillM[i % 3]); m.position.set(x, -2, zz); m.scale.set(sx, sy, sz); m.receiveShadow = true; scene.add(m);
  });
  for (const [p, s] of [[[-90, 120, -650], 4.5], [[85, 150, -720], 5], [[15, 95, -600], 3.2], [[-210, 125, -560], 4], [[230, 110, -620], 4]]) ENV.addCloud(scene, L, p, s);
  return { water, flag, lamps };
}

// ------------------------------------------------------------------ the room (interior preset)
const TXo = 1.4;
function room(scene, L, o) {
  const lamps = [];
  ENV.addGround(scene, { size: 400, y: -0.25 });            // outside, below the floor slab (no z-fight with the floor)
  const plaster = ENV.toonMat({ tex: 'plaster', c: '#b9cbb4', rep: [2.5, 1] }), floor = ENV.toonMat({ tex: 'planks', rep: [4.5, 3.5] });
  const wood = ENV.toonMat({ tex: 'wood', c: '#9a6a3e', rep: [1, 1] }), dark = ENV.toonMat({ tex: 'wood', c: '#6e4a30' });
  const panel = ENV.toonMat({ tex: 'wood', c: '#7a4a32', rep: [6, 1] });
  const box = (w, h, d, m, x, y, z, cast = true) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = cast; b.receiveShadow = true; scene.add(b); return b; };
  // room x -4.5..4.5, z -7..1, y 0..3.6; window in the right wall (x = 4.5) at z -5..-3, y 1..2.6
  box(9.4, 0.2, 8.4, floor, 0, -0.1, -3);
  box(9.0, 1.0, 0.05, panel, 0, 0.5, -6.97, false);            // wainscot on the back wall
  box(0.05, 1.0, 8.0, panel, -4.47, 0.5, -3, false);           // and the left wall
  box(9.4, 0.2, 8.4, plaster, 0, 3.7, -3);
  box(9.4, 3.6, 0.2, plaster, 0, 1.8, -7.1);                 // back wall
  box(9.4, 3.6, 0.2, plaster, 0, 1.8, 1.1);                  // front wall (behind the lens)
  box(0.2, 3.6, 8.4, plaster, -4.6, 1.8, -3);                // left wall
  // right wall with a window hole (z -5.2 .. -2.8, y 1 .. 2.7)
  box(0.2, 1.0, 8.4, plaster, 4.6, 0.5, -3);
  box(0.2, 0.9, 8.4, plaster, 4.6, 3.15, -3);
  box(0.2, 1.7, 2.0, plaster, 4.6, 1.85, -6.2);                // overlaps the back wall (no corner light leak)
  box(0.2, 1.7, 3.8, plaster, 4.6, 1.85, -0.9);
  for (const [w, h, d, y, z] of [[0.26, 0.1, 2.6, 0.97, -4], [0.26, 0.1, 2.6, 2.73, -4], [0.26, 1.8, 0.1, 1.85, -5.25], [0.26, 1.8, 0.1, 1.85, -2.75], [0.26, 1.8, 0.07, 1.85, -4]]) box(w, h, d, dark, 4.6, y, z);
  // skirting, beams
  box(9.0, 0.16, 0.06, dark, 0, 0.08, -6.98, false);
  for (const x of [-3, -1, 1, 3]) box(0.24, 0.28, 8.2, dark, x, 3.46, -3);
  // rug, table, chairs, shelf, picture
  const TX = TXo;                                               // table centre x (in frame next to the window)
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4).rotateX(-Math.PI / 2), ENV.toonMat({ tex: 'checker', c: '#c8a36a', c2: '#a8463a', rep: [3.6, 2.4] }));
  rug.position.set(TX, 0.012, -4.2); rug.receiveShadow = true; scene.add(rug);
  box(2.2, 0.1, 1.2, wood, TX, 0.78, -4.2);
  for (const [x, z] of [[-1, -4.7], [1, -4.7], [-1, -3.7], [1, -3.7]]) box(0.09, 0.74, 0.09, wood, TX + x, 0.37, z);
  for (const [x, z, r] of [[TX - 1.55, -4.2, 0], [TX + 1.55, -4.2, Math.PI]]) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r; scene.add(g);
    const add = (w, h, d, px, py, pz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); b.position.set(px, py, pz); b.castShadow = b.receiveShadow = true; g.add(b); };
    add(0.5, 0.07, 0.5, 0, 0.46, 0); add(0.07, 0.6, 0.5, -0.22, 0.79, 0);
    for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) add(0.05, 0.44, 0.05, a, 0.22, b);
  }
  box(2.4, 0.06, 0.4, wood, -2.6, 1.9, -6.8); box(2.4, 0.06, 0.4, wood, -2.6, 1.3, -6.8);
  const jar = [ENV.toonMat({ c: '#4f7f98' }), ENV.toonMat({ c: '#c8643f' }), ENV.toonMat({ c: '#d9b45a' })];
  for (let i = 0; i < 6; i++) { const j = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.26 + (i % 3) * 0.06, 14), jar[i % 3]); j.position.set(-3.5 + i * 0.36, 2.06 + (i % 3) * 0.03, -6.75); j.castShadow = true; scene.add(j); }
  ENV.signBoard(scene, 'HOME\nSWEET\nHOME', { p: [1.6, 2.2, -6.97], w: 1.1, h: 0.9, bg: '#efe2c2', c: '#5a2a2a' });
  // lamp on the table: emissive shade + warm practical (what tk.lamp makes)
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.24, 16, 1, true), ENV.toonMat({ c: '#f2d9a0', emissive: '#ffcf80', glowI: 1.6, double: true }));
  shade.position.set(TX + 0.5, 1.22, -4.4); scene.add(shade);
  box(0.04, 0.32, 0.04, dark, TX + 0.5, 0.98, -4.4, false);
  const pl = new THREE.PointLight('#ffc56a', 16, 9, 2); pl.position.set(TX + 0.5, 1.2, -4.4); scene.add(pl); lamps.push(pl);
  // a lantern in the far corner (kit stand-in, glows x windowK)
  ENV.kit(scene, 'lantern', { p: [-3.8, 0, -6.4], h: 1.6 });
  // outside the window: a bush, a tree and a house inside the view cone of the on-screen pane (z -4..-5.2) from the
  // room camera (-3.2, 1.7, 0.6): it sees z -6.6..-8.5 at x 9, -9.5..-12.2 at x 14, -24.9..-31.5 at x 40
  ENV.plant(scene, 'bush', { p: [9, 0, -7.6], h: 1.3 });
  ENV.plant(scene, 'tree', { p: [14, 0, -10.2], h: 7 });
  ENV.house(scene, { p: [44, 0, -30.5], yaw: -90, w: 7.4, d: 8, style: 1, lit: 0, seed: 3 });   // daylight outside: no lit windows
  ENV.plant(scene, 'cone', { p: [52, 0, -40], h: 9 });
  return { lamps };
}

const CAMS = {
  street: { pos: [0.6, 4.4, 30], look: [0, 3.4, -40], fov: 40 },
  quay: { pos: [3.5, 1.9, -36], look: [-1, 2.2, -100], fov: 38 },
  close: { pos: [-1.2, 1.7, 19], look: [-4.2, 2.4, 8.5], fov: 35 },
  room: { pos: [-3.2, 1.7, 0.6], look: [3.0, 1.2, -4.8], fov: 42 },
};

export default async function ({ W, H, arg }) {
  const a = arg || {}, preset = a.preset || 'day', sceneKind = a.scene || (preset === 'interior' ? 'room' : 'street');
  const L = ENV.makeLight(preset, a.light || {});
  const scene = new THREE.Scene();
  const lampsOn = a.lamps ?? (preset === 'night');
  const built = sceneKind === 'room' ? room(scene, L, { lamps: lampsOn }) : street(scene, L, { lamps: lampsOn, lampI: a.lampI, lampDist: a.lampDist });
  const c = CAMS[a.cam || (sceneKind === 'room' ? 'room' : 'street')];
  const camera = new THREE.PerspectiveCamera(c.fov, W / H, 0.1, 1500);
  camera.position.set(...c.pos); camera.lookAt(...c.look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const sky = ENV.addSky(scene, L);
  const sun = ENV.addSun(scene, L, { focus: null });
  const frozen = { pos: V(...c.pos), look: V(...c.look) };
  const t = a.t ?? 1.5;
  sun.update(camera, V(...c.look), frozen); sky.update(camera);
  if (built.water) built.water.update(t);
  if (built.flag) built.flag.update(t);
  scene.updateMatrixWorld();
  ENV.applyLight(L);
  const post = makePost(W, H);
  const focus = camera.position.distanceTo(V(...c.look));
  const R = { focus, cInf: a.cInf ?? 0, grade: a.grade || L.grade, ink: L.ink ?? true };   // as stage.js should call it
  const out = post.render(scene, camera, R);
  const info = { preset, scene: sceneKind, gpu: post.gpu(), ...measure(out) };
  // patches: project world points, median colour of a small square (null when the point is outside the frame)
  const P = (x, y, z, r = 0.012) => { const v = V(x, y, z).project(camera); const u = (v.x + 1) / 2, w = (1 - v.y) / 2; return u < r || u > 1 - r || w < r || w > 1 - r || v.z > 1 ? null : patch(out, u - r, w - r * 0.56, u + r, w + r * 0.56); };
  const fmt = (p) => (p ? `${p.hex} L${p.L} C${p.C} h${p.h}` : 'off-frame');
  if (sceneKind === 'street') {
    info.roadLit = fmt(P(-2.6, 0.02, 2, 0.015));             // by day / moon: sunlit cobbles (left half, z 2)
    info.roadShade = [[1.0, 0.02, 9], [2.6, 0.02, -6]].map((q) => fmt(P(...q, 0.01)));   // right half of the road (row shadow by day)
    info.shadeWall = fmt(P(7.18, 6.1, -16.5, 0.004));        // right row front (faces -x: away from the sun)
    info.lampPool = fmt(P(4.6, 0.02, -4, 0.008));            // ground under the lamp at (5.6, -4)
    info.lampGap = fmt(P(4.6, 0.02, -15, 0.008));            // ground between two lamps (11 m from both)
    info.lampHead = fmt(P(5.6, 2.57, -4, 0.0025));
    info.water = fmt(P(0, -0.7, -60, 0.03));
  } else {
    info.wallBack = fmt(P(2.6, 2.4, -6.95));
    info.floor = fmt(P(0.2, 0.0, -2.0));
    info.lampPool = fmt(P(TXo + 0.2, 0.84, -4.05, 0.008));
    info.windowWall = fmt(P(4.48, 2.0, -1.4, 0.006));
  }
  info.skyTop = fmt(patch(out, 0.3, 0.0, 0.7, 0.03));
  // sky probe: everything but the sky hidden, rows at the horizon (+1 deg) and the frame top
  if (a.probe !== false && sceneKind === 'street') {
    const hidden = [];
    scene.traverse((o) => { if ((o.isMesh || o.isSprite) && o !== sky.object && o.visible) { hidden.push(o); o.visible = false; } });
    const pc = post.render(scene, camera, { ...R, cInf: 0 });
    const fwd = V(c.look[0] - c.pos[0], 0, c.look[2] - c.pos[2]).normalize();
    const elRow = (deg) => { const d = fwd.clone().multiplyScalar(Math.cos(deg * Math.PI / 180)).add(V(0, Math.sin(deg * Math.PI / 180), 0)); const v = camera.position.clone().add(d.multiplyScalar(500)).project(camera); return (1 - v.y) / 2; };
    const yh = elRow(1.0), top = patch(pc, 0.3, 0.0, 0.7, 0.02), hor = patch(pc, 0.3, yh - 0.004, 0.7, yh + 0.004);
    const h3 = patch(pc, 0.3, elRow(3) - 0.004, 0.7, elRow(3) + 0.004);
    info.skyProbe = { top: top.hex, horizon1deg: hor.hex, horizon3deg: h3.hex, lumaRatio1deg: +(hor.Y / top.Y).toFixed(2), lumaRatio3deg: +(h3.Y / top.Y).toFixed(2), linRatio1deg: +(lumOf(hor.hex) / lumOf(top.hex)).toFixed(2), topElev: +(Math.atan2(Math.tan(c.fov * Math.PI / 360), 1) * 180 / Math.PI + Math.atan2(c.look[1] - c.pos[1], Math.hypot(c.look[0] - c.pos[0], c.look[2] - c.pos[2])) * 180 / Math.PI).toFixed(1) };
    hidden.forEach((o) => { o.visible = true; });
    post.render(scene, camera, R);
  }
  // bloom map: |bloom on - bloom off| x 8 (where the glow comes from: should be lit windows, lamps, the sun only)
  if (a.bloomMap) {
    const grab = () => { const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; c2.getContext('2d').drawImage(out, 0, 0); return c2.getContext('2d').getImageData(0, 0, W, H); };
    const on = grab(); post.render(scene, camera, { ...R, bloom: false }); const off = grab();
    const dm = document.createElement('canvas'); dm.width = W; dm.height = H; const dg = dm.getContext('2d'), im = dg.createImageData(W, H);
    let n3 = 0;
    for (let i = 0; i < on.data.length; i += 4) {
      const d = Math.max(Math.abs(on.data[i] - off.data[i]), Math.abs(on.data[i + 1] - off.data[i + 1]), Math.abs(on.data[i + 2] - off.data[i + 2]));
      if (d > 3) n3++;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.min(255, d * 8); im.data[i + 3] = 255;
    }
    dg.putImageData(im, 0, 0);
    info.bloomPx3 = +(n3 / (W * H)).toFixed(4);
    return { canvas: dm, info };
  }
  return { canvas: out, info };
}
