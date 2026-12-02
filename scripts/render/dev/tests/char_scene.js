// char_scene.js — CHAR look test: the cast in a small CAS street built only from cas/env.js, rendered through the
// production post chain (cas/post.js createPost) exactly the way stage.js drives a take (camera -> sun / sky update ->
// matrices -> actors / crowd -> applyLight -> post.render). Measures what the look rules ask of the characters.
//
//   node scripts/render/dev/harness.mjs dev/tests/char_scene.js .dev/char/t3/scene_day.png --arg '{"preset":"day"}'
//   arg: preset day | golden | night | overcast | interior (street only)
//        cam    street (default: down the lane, 6 actors + crowd) | door (keeper beside a door: scale) |
//               close (hero face close-up: the drawing tier) | far (wide: crowd + small figures)
//        t      seconds (default 2.0: walker mid-street, crowd marching)
//        cInf   lens blur px at infinity (1080x1920 units); default 0 (sharp: measurements), 'auto' = CAS-like 6
//        focus  metres along the view axis (default: the hero / the subject of the cam)
//        out    frame (default) | inkmask (ink on/off difference x4) | ids (card id buffer)
//        noShadowCards / noBlobs   switch card shadows / ground blobs off (A/B)
//        inkTol [k, m]  A/B of the ink occlusion test (cas/ink.js: card nearer than zc * 0.985 - 0.03 hides world ink)
// info: per actor face luma (Rec.709 Y' of the median skin pixel, ref .93), crown height (m), card px on screen,
//       canvas px per screen px (>= ~1 = sharp), world-ink pixels inside the card (eroded 2 px; must be 0), ink on
//       the frame elsewhere (sanity: > 0), timing.
import * as THREE from 'three';
import * as ENV from '../../cas/env.js';
import { createPost } from '../../cas/post.js';
import { NOINK } from '../../cas/ink.js';
import { POSES, gait, blinkAt, ToonActor, ToonCrowd, FxCard, pool } from '../../cast.js';
import { SU, TIERS } from '../../cas/cards.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

// both look vocabularies: RICK fields (skin/top/bottom/hat{}/hair{}/detail) and CAS Outfit fields (jacket/pants/hat string)
export const LOOKS = {
  hero: { skin: '#f2c9a0', top: '#3f6fb5', bottom: '#3b3f52', boots: '#4a3426', hat: { type: 'cap', color: '#e2453c' }, hair: { style: 'short', color: '#5a3a22' } },
  lady: { jacket: '#5a8fc2', pants: '#3b3f52', boots: '#4a3426', hat: 'bonnet', dress: '#c25a7a', skin: '#ecd0b6' },
  keeper: { skin: '#e9b98c', top: '#c9742e', bottom: '#4a3f38', boots: '#2a2420', detail: 'scarf', detailColor: '#2f8f86', hat: { type: 'brim', color: '#6a4a2e' }, moustache: '#dcd7cf', hair: { style: 'grey', color: '#dcd7cf' }, build: 1.08 },
  soldier: { jacket: '#357650', pants: '#3d4440', boots: '#241726', hat: 'shako', belt: '#f1efe6', buttons: '#d9dde0', rifle: true },
  baker: { jacket: '#b5653f', pants: '#3b3f52', boots: '#4a3426', hat: 'tophat', skin: '#f5c9a0', moustache: '#4a3020' },
  kid: { skin: '#e8b98a', top: '#f08a2c', bottom: '#3b5b9a', boots: '#f4f1ea', hat: { type: 'beanie', color: '#d94f3d', band: '#f4f0e6' }, hair: { style: 'bald' }, build: 0.9 },
  towns1: { jacket: '#8a4f7d', pants: '#3b3f52', boots: '#3a2a22', hat: 'hair', skin: '#d9a77c' },
  towns2: { skin: '#f0c8a4', top: '#d8b43c', bottom: '#4a5a6a', boots: '#3a2a22', hair: { style: 'short', color: '#2a2020' } },
};

// ------------------------------------------------------------------ the set (cas/env.js only)
// A lane down -z: cobbles x -3..3, kerbs, gravel paths, house fronts at |x| = 3.8 (doors mid-front, 2.3 m door
// hood), a cross street at z -12 where the crowd marches, a bench, a hand cart, lanterns, trees.
function street(scene, L, o) {
  ENV.addGround(scene, { size: 500 });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(6, 70).rotateX(-Math.PI / 2), ENV.toonMat({ tex: 'cobble', rep: [6 / 4, 70 / 4] }));
  road.position.set(0, 0.02, -15); road.receiveShadow = true; scene.add(road);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(60, 7).rotateX(-Math.PI / 2), ENV.toonMat({ tex: 'cobble', rep: [15, 7 / 4] }));
  cross.position.set(0, 0.021, -12); cross.receiveShadow = true; scene.add(cross);
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[20, -8.5], [-15.5, -50]]) {
      const len = z0 - z1, zc = (z0 + z1) / 2;
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, len), ENV.toonMat({ tex: 'stone', c: '#cfc3ad', rep: [1, len / 2] }));
      k.position.set(s * 3.11, 0.06, zc); k.receiveShadow = k.castShadow = true; scene.add(k);
      const path = new THREE.Mesh(new THREE.PlaneGeometry(0.58, len).rotateX(-Math.PI / 2), ENV.toonMat({ tex: 'gravel', rep: [0.3, len / 2] }));
      path.position.set(s * 3.5, 0.025, zc); path.receiveShadow = true; scene.add(path);
    }
  }
  // house rows (fronts at |x| = 3.8, centres |x| = 7.8): [z centre, width, height]
  const left = [[4.6, 7, 7], [-3.0, 7, 8.4], [-19.5, 7, 9.8], [-27, 8, 7]], right = [[5.6, 7, 8.4], [-2.2, 8, 7], [-19.8, 7, 7], [-27.6, 8, 9.8]];
  left.forEach(([zc, w, h], i) => ENV.house(scene, { p: [-7.8, 0, zc], yaw: 90, w, d: 8, h, style: (i * 3) % 8, lit: 0.5, seed: i * 2 }));
  right.forEach(([zc, w, h], i) => ENV.house(scene, { p: [7.8, 0, zc], yaw: -90, w, d: 8, h, style: (i * 3 + 5) % 8, lit: 0.5, seed: i * 2 + 1 }));
  for (let i = 0; i < 5; i++) ENV.house(scene, { p: [-14.4 + i * 7.2, 0, -38], yaw: 0, w: 7, d: 8, style: (i * 5 + 2) % 8, lit: 0.5, seed: 20 + i });
  ENV.plant(scene, 'tree', { p: [-2.6, 0, -7.6], h: 6.2 });
  ENV.plant(scene, 'tall', { p: [2.7, 0, -17], h: 8 });
  ENV.plant(scene, 'bush', { p: [3.3, 0, 2.2], h: 1.0 });
  ENV.plant(scene, 'hedge', { p: [-3.45, 0, 9.5], len: 3.3, h: 0.9, yaw: 90 });
  for (const zz of [6.6, -5.6]) ENV.plant(scene, 'flowers', { p: [3.45, 0, zz], h: 0.5 });
  for (let i = 0; i < 8; i++) ENV.plant(scene, ['tree', 'cone', 'fat', 'tall'][i % 4], { p: [-24 + i * 7, 0, -50 - (i % 3) * 4], h: 9 + (i % 3) });
  // lanterns (lights at night)
  const lamps = [];
  for (const [x, zz] of [[-3.45, 6.8], [3.45, 0.9], [-3.45, -6.6], [3.45, -18]]) {
    const g = ENV.kit(scene, 'lantern', { p: [x, 0, zz], light: o.lamps ? { i: 14, dist: 10 } : false });
    if (g && g.userData.light) lamps.push(g.userData.light);
  }
  // bench (seat top 0.45 m) on the cobbles, facing the lens
  const wood = ENV.toonMat({ tex: 'wood', c: '#9a6a3e' }), dark = ENV.toonMat({ c: '#3d3440' });
  const box = (parent, w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; parent.add(b); return b; };
  const bench = new THREE.Group(); bench.position.set(-1.9, 0.02, 4.0); bench.rotation.y = 18 * D2R; scene.add(bench);
  box(bench, 1.7, 0.07, 0.45, wood, 0, 0.415, 0); box(bench, 1.7, 0.36, 0.06, wood, 0, 0.75, -0.22);
  for (const x of [-0.72, 0.72]) { box(bench, 0.07, 0.4, 0.07, dark, x, 0.2, 0.17); box(bench, 0.07, 0.95, 0.07, dark, x, 0.47, -0.2); }
  // hand cart, yawed and turning (the kid rides it: a ToonActor inside a rotated, moving group)
  const cart = new THREE.Group(); cart.name = 'cart'; scene.add(cart);
  box(cart, 1.5, 0.1, 1.0, wood, 0, 0.6, 0);
  for (const s of [-1, 1]) box(cart, 1.5, 0.26, 0.06, wood, 0, 0.78, s * 0.5);
  const wheel = ENV.toonMat({ c: '#5a3e2a' });
  for (const s of [-1, 1]) { const wm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 20).rotateX(Math.PI / 2), wheel); wm.position.set(0.15, 0.34, s * 0.56); wm.castShadow = true; cart.add(wm); }
  box(cart, 0.06, 0.06, 1.3, dark, -1.15, 0.62, 0);
  // clouds by day / golden
  if (L.name !== 'night') for (const [p, s] of [[[-60, 70, -330], 3.5], [[50, 85, -380], 4], [[5, 60, -300], 2.6]]) ENV.addCloud(scene, L, p, s);
  return { lamps, cart };
}

// ------------------------------------------------------------------ cameras
const CAMS = {
  street: { pos: [1.2, 2.1, 13.5], look: [-0.6, 1.0, 0], fov: 42, subject: 'hero' },
  door: { pos: [-0.9, 1.45, 1.5], look: [-3.4, 1.2, -2.7], fov: 38, subject: 'keeper' },
  close: { pos: [0.24, 1.56, 7.25], look: [0.2, 1.5, 6.0], fov: 38, subject: 'hero' },
  far: { pos: [0.6, 2.4, 22], look: [-0.6, 1.3, -4], fov: 40, subject: 'walker' },
};

// ------------------------------------------------------------------ the cast and what they do at time t
function castOf() {
  return [
    { id: 'hero', look: 'hero', p: [0.2, 0.02, 6.0], st: () => ({ pose: POSES.point, exprName: 'determined', facing: 'left' }) },
    { id: 'lady', look: 'lady', p: [1.25, 0.02, 4.6], st: () => ({ pose: POSES.hips, exprName: 'happy', facing: 'left' }) },
    { id: 'keeper', look: 'keeper', p: [-3.5, 0.2, -2.3], st: () => ({ pose: POSES.carry, exprName: 'worried', facing: 'front', item: 'lantern' }) },
    { id: 'walker', look: 'soldier', walk: { from: [-2.8, 3.3], to: [2.8, 3.3], t0: 0, t1: 6, gait: 'march', step: 0.7 }, st: () => ({ exprName: 'stern' }) },
    { id: 'sitter', look: 'baker', p: [-1.8, 0.02, 4.3], st: () => ({ pose: POSES.sit, exprName: 'smug', facing: 'right', item: 'cup' }) },
    { id: 'rider', look: 'kid', inCart: true, p: [0.1, 0.65, 0], height: 1.2, st: () => ({ pose: POSES.armsUp, exprName: 'laugh', facing: 'right', item: 'icecream' }) },
  ];
}

// ------------------------------------------------------------------ measuring helpers
const lumaOf = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
function readCanvas(cv) {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0);
  return { c, data: g.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
}
/** screen px of a design point (x, y) on a card mesh */
function screenOf(mesh, camera, x, y, W, H) {
  const v = new THREE.Vector3((x - 300) * SU, (975 - y) * SU, 0);
  mesh.localToWorld(v);
  const w = v.clone();
  v.project(camera);
  return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, world: w };
}

export default async function ({ W, H, arg }) {
  const a = arg || {}, preset = a.preset || 'day', camName = a.cam || 'street', t = a.t ?? 2.0;
  const C = CAMS[camName];
  const L = ENV.makeLight(preset, a.light || {});
  const scene = new THREE.Scene();
  const set = street(scene, L, { lamps: a.lamps ?? (preset === 'night') });
  const camera = new THREE.PerspectiveCamera(C.fov, W / H, 0.1, 1500);
  const sky = ENV.addSky(scene, L);
  const sun = ENV.addSun(scene, L, { focus: null });
  const frozen = { pos: V(...C.pos), look: V(...C.look) };

  // ---- cast
  const actors = castOf().map((c, i) => {
    const view = new ToonActor({ look: LOOKS[c.look], height: c.height || 1.7, seed: 101 + i * 37 });
    (c.inCart ? set.cart : scene).add(view.object3d);
    return { ...c, view, seed: 101 + i * 37 };
  });
  const crowd = new ToonCrowd({ looks: [LOOKS.soldier, LOOKS.towns1, LOOKS.towns2], n: 10, variants: 3 });
  scene.add(crowd.object3d);
  const fx = [new FxCard('note', { t: 0, p: [-1.45, 1.35, 4.3], life: 30, size: 0.2 }), new FxCard('stars', { t: 0, p: [0.3, 2.1, 0.45], life: 30, size: 0.5 })];
  if (a.fx !== false) for (const f of fx) scene.add(f.object3d);

  // ---- one frame, the stage.js way
  camera.position.set(...C.pos); camera.up.set(0, 1, 0); camera.lookAt(...C.look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  sun.update(camera, V(...C.look), frozen); sky.update(camera);
  // cart: yawed 30 deg + 8 deg/s, drifting toward -x
  set.cart.position.set(0.05 + 0.12 * t, 0, 0.6 - 0.05 * t); set.cart.rotation.y = (35 + 8 * t) * D2R;
  scene.updateMatrixWorld();
  const env = { camera, sunDir: sun.dirToSun, px: H / 1920, t, light: L };
  const T0 = performance.now();
  for (const c of actors) {
    const st = { blink: blinkAt(t, c.seed), roll: 0.5 * Math.sin(6.283 * (0.31 * t + c.seed * 0.01)), stretch: 1, ...c.st(t) };
    if (c.walk) {
      const w = c.walk, u = Math.min(1, Math.max(0, (t - w.t0) / (w.t1 - w.t0)));
      const dx = w.to[0] - w.from[0], dz = w.to[1] - w.from[1], dist = Math.hypot(dx, dz) * u;
      c.view.object3d.position.set(w.from[0] + dx * u, 0.02, w.from[1] + dz * u);
      const phase = dist / (2 * w.step);
      st.pose = gait(w.gait, phase, c.seed); st.facing = 'right';
      st.walk = { gait: w.gait, phase, step: w.step, dir: [dx, dz] };
    } else c.view.object3d.position.set(...c.p);
    if (a.noShadowCards) c.view.fig.castShadow = false;
    if (a.noBlobs) c.view.fig.contact = false;
    c.view.update(st, env);
  }
  const cph = t * 1.1 / (2 * 0.7);
  crowd.update((v) => ({ pose: gait('march', cph + (v === 1 ? 0.5 : 0), 0), exprName: ['stern', 'grin', 'bored'][v], blink: blinkAt(t, 7 + v),
    walk: { gait: 'march', phase: cph + (v === 1 ? 0.5 : 0), step: 0.7, dir: [1, 0] } }),
  (i) => [-7.5 + 1.1 * t + (i % 5) * 1.25 + (Math.floor(i / 5) ? 0.55 : 0), 0.025, -11.2 - Math.floor(i / 5) * 1.5], env);
  for (const f of fx) f.update(t, env);
  const castMs = performance.now() - T0;

  // ---- render
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const post = createPost(renderer, { width: W, height: H, msaa: 4 });
  // A/B for POST (cas/ink.js owner): arg inkTol [k, m] replaces the "card in front of the world" test
  // zm < zc * 0.985 - 0.03 by zm < zc * k - m (test-only shader patch; the production chain is untouched)
  if (Array.isArray(a.inkTol) && post.fx.ink && post.fx.ink.maskMat) {
    const mm = post.fx.ink.maskMat, [k, m] = a.inkTol.map(Number);
    mm.fragmentShader = mm.fragmentShader.replace('zm < zc * 0.985 - 0.03', `zm < zc * ${k.toFixed(5)} - ${m.toFixed(5)}`);
    mm.needsUpdate = true;
  }
  const subj = actors.find((c) => c.id === C.subject);
  const focusPt = subj ? new THREE.Vector3().setFromMatrixPosition(subj.view.object3d.matrixWorld).add(V(0, 1.2, 0)) : V(...C.look);
  const focus = a.focus ?? focusPt.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));
  const cInf = a.cInf === 'auto' ? 6 : (a.cInf ?? 0);
  const R = { focus, cInf, grade: L.grade, frame: 0 };
  ENV.applyLight(L);
  const T1 = performance.now();
  post.render(scene, camera, R);
  const frameMs = performance.now() - T1;
  const frame = readCanvas(canvas);

  // ---- card id buffer: world drawn black (depth), then each card in its own colour, depth-tested
  const cards = [];
  const mark = (fig, name) => { if (fig.card.mesh.visible) cards.push({ name, mesh: fig.card.mesh }); };
  actors.forEach((c) => mark(c.view.fig, c.id));
  crowd.figs.forEach((f, i) => mark(f, `crowd${i}`));
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, samples: 0 });
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const saved = [];
  scene.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints || o.isLine) saved.push([o, o.visible, o.material]); });
  const cardSet = new Set(cards.map((c) => c.mesh));
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
  // world pass: opaque world only (cards, fx cards, blobs, halos, sky, clouds = the NOINK layer are left out)
  for (const [o] of saved) if (cardSet.has(o) || o.layers.mask === 1 << NOINK) o.visible = false;
  const fog = scene.fog; scene.fog = null;                        // fog would tint the black world and the id colours
  scene.overrideMaterial = black; renderer.render(scene, camera); scene.overrideMaterial = null;
  for (const [o, vis] of saved) o.visible = cardSet.has(o) ? vis : false;
  // id material: the card's alpha cut-out (same 0.5 test as the lit card), flat id colour (no map colour, no colour
  // space / tone mapping: a ShaderMaterial writes the value as is)
  const idMat = (map, id) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: map }, uId: { value: ((id * 4) + 0.5) / 255 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float uId; varying vec2 vUv; void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(uId, 0.0, 0.0, 1.0); }' });
  cards.forEach((c, i) => { c.mesh.material = idMat(c.mesh.material.map, i + 1); });
  const ac = renderer.autoClear; renderer.autoClear = false; renderer.render(scene, camera); renderer.autoClear = ac;
  const ids = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, ids);
  for (const c of cards) c.mesh.material.dispose();
  for (const [o, vis, m] of saved) { o.visible = vis; o.material = m; }
  scene.fog = fog;
  renderer.setRenderTarget(null); rt.dispose();
  const idAt = (x, y) => { const k = ((H - 1 - y) * W + x) * 4; return ids[k + 3] > 0 ? Math.round(ids[k] / 4) : 0; };   // GL rows bottom-up

  // ---- ink: ink on vs off
  post.render(scene, camera, { ...R, ink: false });
  const noInk = readCanvas(canvas);
  post.render(scene, camera, R);
  const inkPx = new Uint8Array(W * H);
  let inkAll = 0;
  for (let i = 0, j = 0; j < W * H; i += 4, j++) {
    const d = Math.max(Math.abs(frame.data[i] - noInk.data[i]), Math.abs(frame.data[i + 1] - noInk.data[i + 1]), Math.abs(frame.data[i + 2] - noInk.data[i + 2]));
    if (d > 8) { inkPx[j] = Math.min(255, d * 4); inkAll++; }
  }
  // ink pixels inside each card, card mask eroded by 2 px
  const inside = (x, y, id) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H || idAt(xx, yy) !== id) return false; } return true; };
  const perCard = new Map();
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const id = idAt(x, y); if (!id) continue;
    const r = perCard.get(id) || { px: 0, ink: 0 }; r.px++;
    if (inkPx[y * W + x] && inside(x, y, id)) r.ink++;
    perCard.set(id, r);
  }

  // ---- per actor numbers
  const res = {};
  const P = (mesh, x, y) => screenOf(mesh, camera, x, y, W, H);
  for (const c of actors) {
    const fig = c.view.fig, info = fig.info, mesh = fig.card.mesh;
    if (!mesh.visible || !info) { res[c.id] = 'hidden'; continue; }
    const id = cards.findIndex((k) => k.mesh === mesh) + 1;
    const top = P(mesh, 300, -25), bot = P(mesh, 300, 975), crown = P(mesh, info.headX, info.crown), sole = P(mesh, 300, 975);
    const cardPx = Math.hypot(top.x - bot.x, top.y - bot.y);
    const tex = mesh.material.map && mesh.material.map.image;
    // face: skin pixels (light, not ink) in a disc around the lower face; median luma
    const Wd = 100 * (info.u || 1), fc = P(mesh, info.headX, info.hc + 0.12 * (info.HH || Wd)), rr = Math.max(2, 0.24 * Wd * cardPx / 1000);
    const lum = [];
    for (let y = Math.floor(fc.y - rr); y <= fc.y + rr; y++) for (let x = Math.floor(fc.x - rr); x <= fc.x + rr; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || (x - fc.x) ** 2 + (y - fc.y) ** 2 > rr * rr || idAt(x, y) !== id) continue;
      const k = (y * W + x) * 4, Y = lumaOf(frame.data[k], frame.data[k + 1], frame.data[k + 2]);
      if (Y > 0.35) lum.push([Y, Math.max(frame.data[k], frame.data[k + 1], frame.data[k + 2]) / 255, k]);
    }
    lum.sort((p, q) => p[0] - q[0]);
    const k0 = lum.length ? lum[lum.length >> 1][2] : -1;
    const pc = perCard.get(id) || { px: 0, ink: 0 };
    res[c.id] = {
      faceY: lum.length ? +lum[lum.length >> 1][0].toFixed(3) : null, faceV: lum.length ? +lum[lum.length >> 1][1].toFixed(3) : null, faceN: lum.length,
      faceHex: k0 < 0 ? null : '#' + [0, 1, 2].map((j) => frame.data[k0 + j].toString(16).padStart(2, '0')).join(''),
      crownM: +(crown.world.y - sole.world.y).toFixed(3), cardPx: Math.round(cardPx), canvas: tex ? `${tex.width}x${tex.height}` : null,
      texPerPx: tex ? +(tex.height / cardPx).toFixed(2) : null, cardPxCount: pc.px, inkInCard: pc.ink, at: [Math.round(fc.x), Math.round(fc.y)],
    };
  }
  let crowdInk = 0, crowdPx = 0;
  cards.forEach((c, i) => { if (c.name.startsWith('crowd')) { const r = perCard.get(i + 1); if (r) { crowdInk += r.ink; crowdPx += r.px; } } });
  const info = { preset, cam: camName, t, focus: +focus.toFixed(2), cInf, frameMs: Math.round(frameMs), castMs: Math.round(castMs), inkAll, crowd: { px: crowdPx, ink: crowdInk },
    pool: pool.stats(), actors: res, sunDir: sun.dirToSun.toArray().map((v) => +v.toFixed(3)) };

  if (a.out === 'inkmask' || a.out === 'ids') {
    const o = document.createElement('canvas'); o.width = W; o.height = H; const g = o.getContext('2d'); const im = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = y * W + x, k = j * 4, id = idAt(x, y);
      const v = a.out === 'inkmask' ? 255 - inkPx[j] : (id ? 60 + (id * 37) % 190 : 0);
      im.data[k] = v; im.data[k + 1] = a.out === 'inkmask' && id ? Math.max(0, v - 60) : v; im.data[k + 2] = v; im.data[k + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { canvas: o, info };
  }
  return { canvas: frame.c, info };
}
