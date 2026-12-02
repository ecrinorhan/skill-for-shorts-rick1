// post_lib.js - shared toy set, CAS character card, light looks, readback and metrics for the POST tests
// (dev/tests/post_*.js). Test-only: the real sets come from cas/env.js + cas/build.js (WORLD) and cards from cast.js
// (CHAR). Everything here is deterministic (no Math.random).
import * as THREE from 'three';
import { Pen, bodyFront, OFFICER, KID, PARENT } from '../../cas/toon.js';
import { twoTone, TONE, CHAR, untone } from '../../cas/shade.js';
import { cardShade, CARD_K } from '../../cas/cardshade.js';
import { LIGHTS, LOOK } from '../../cas/lights.js';
import { NOINK } from '../../cas/post.js';

// ------------------------------------------------------------------ renderer
export function makeRenderer(W, H) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  r.setPixelRatio(1); r.setSize(W, H, false);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}
export function gpuName(r) {
  const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
}

// ------------------------------------------------------------------ light looks (TONE / CHAR uniforms + sky + fog)
// look(name) = cas/lights.js LIGHTS[name] + LOOK[name] (WORLD's presets: day / golden CAS verbatim, night / overcast /
// interior added by WORLD). EXTRA below is only a fallback for a name lights.js does not (yet) define.
const EXTRA = {
  night: {
    az: 120, el: 35, lit: [0.42, 0.5, 0.85], shade: [0.1, 0.11, 0.24], lift: [0.03, 0.035, 0.08], lambert: 0.35, sideK: 0.84, term: 0.2,
    charTint: [0.74, 0.8, 1.0], charShade: 0.86, charGrad: 0.07, bodyGrad: 0.2, sideTint: [0.85, 0.85, 1.0],
    fog: '#27326a', fogNear: 20, fogFar: 260, bias: -0.00025, normalBias: 0.015,
    sky: { c: ['#2e3d7c', '#24306c', '#1b245e', '#141b4e', '#0d133a'], e: [0, 4, 10, 20, 40] }, bounce: [0, 0, 0], sat: 1.0,
  },
  overcast: {
    az: 60, el: 55, lit: [1.05, 1.07, 1.12], shade: [0.55, 0.57, 0.66], lift: [0.04, 0.045, 0.06], lambert: 0.35, sideK: 0.9, term: 0.6,
    charTint: [0.96, 0.97, 1.0], charShade: 0.9, charGrad: 0.04, bodyGrad: 0.12, sideTint: [0.95, 0.95, 0.98],
    fog: '#c3cad5', fogNear: 15, fogFar: 240, bias: -0.00025, normalBias: 0.015,
    sky: { c: ['#cbd2dc', '#c1c9d5', '#b5bfcd', '#a9b4c4', '#9ba8ba'], e: [0, 4, 10, 20, 40] }, bounce: [0, 0, 0], sat: 0.95,
  },
  interior: {
    az: 40, el: 30, lit: [1.45, 1.05, 0.62], shade: [0.28, 0.2, 0.2], lift: [0.06, 0.04, 0.04], lambert: 0.35, sideK: 0.84, term: 0.3,
    charTint: [1.0, 0.86, 0.7], charShade: 0.86, charGrad: 0.08, bodyGrad: 0.2, sideTint: [0.9, 0.85, 0.9],
    fog: '#3a2621', fogNear: 15, fogFar: 120, bias: -0.00025, normalBias: 0.015,
    sky: { c: ['#4a3028', '#3f2822', '#35211d', '#2b1b18', '#221513'], e: [0, 4, 10, 20, 40] }, bounce: [0.03, 0.015, 0], sat: 1.05,
  },
};
export function look(name) {
  if (LIGHTS[name]) {
    const L = LIGHTS[name], K = LOOK[name];
    return { name, ...L, sky: K.sky, bounce: K.bounce, sat: K.sat };
  }
  return { name, ...EXTRA[name] };
}
/** write the TONE / CHAR uniforms of a look (they are global: call right before each take renders, like ENV.applyLight) */
export function applyLook(L) {
  TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
  TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term;
  TONE.uBounce.value.set(...L.bounce); TONE.uSat.value = L.sat;
  CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
  CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
}

// ------------------------------------------------------------------ sky dome (CAS world.ts shader, NOINK)
export function makeSky(L) {
  const u = { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
    c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } };
  L.sky.c.forEach((h, i) => untone(h, u['c' + i].value));
  const e = L.sky.e.map((d) => THREE.MathUtils.degToRad(d)); u.e.value.set(e[1], e[2], e[3], e[4]);
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
      void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
        vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el)); c = mix(c, c2, smoothstep(e.x, e.y, el));
        c = mix(c, c3, smoothstep(e.y, e.z, el)); c = mix(c, c4, smoothstep(e.z, e.w, el));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), mat);
  m.renderOrder = -1; m.frustumCulled = false; m.layers.set(NOINK);
  return m;
}

// ------------------------------------------------------------------ CAS character card (cast.ts Actor, simplified)
const SU = 0.00216; // m per design unit (1000 units = 2.16 m), soles at y = 975
export function makeCard(outfit, { expr = 'neutral', seed = 1, noink = true, depthMat = true, res = 2 } = {}) {
  const cv = document.createElement('canvas'); cv.width = 600 * res; cv.height = 1000 * res;
  const g = cv.getContext('2d'); g.scale(res, res);
  bodyFront(new Pen(g), outfit, { mode: 'stand', expr, facing: 0, seed });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = cardShade(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }));
  const geo = new THREE.PlaneGeometry(600 * SU, 1000 * SU);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = (975 - 500) * SU; // plane centre = design y 500, soles at design y 975 -> soles on the group origin
  mesh.castShadow = true; mesh.renderOrder = 1;
  if (depthMat) mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  if (noink) mesh.layers.set(NOINK);
  const grp = new THREE.Group(); grp.add(mesh);
  grp.userData.face = (camera) => { const p = new THREE.Vector3(); grp.getWorldPosition(p); grp.rotation.y = Math.atan2(camera.position.x - p.x, camera.position.z - p.z); };
  grp.userData.mesh = mesh;
  grp.userData.eyes = () => grp.localToWorld(new THREE.Vector3(0, (975 - 300) * SU, 0)); // head centre ~ eye height
  return grp;
}

// ------------------------------------------------------------------ toy set (CAS albedos, two-tone shading, ink-able edges)
const mat = (c) => twoTone(new THREE.MeshLambertMaterial({ color: c }));
function house(scene, x, z, w, h, d, c, roof = '#8a3b2e') {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true; scene.add(b);
  const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.32, 4), mat(roof));
  r.position.set(x, h + h * 0.16, z); r.rotation.y = Math.PI / 4; r.castShadow = r.receiveShadow = true; scene.add(r);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.5, d + 0.16), mat('#8d857a')); plinth.position.set(x, 0.25, z); plinth.castShadow = plinth.receiveShadow = true; scene.add(plinth);
  return b;
}
/**
 * The POST toy set: a street of houses at 8-34 m, fence posts (thin lines), a far tower at ~90 m, a lamp with an HDR
 * emissive bulb (bloom), sky dome on NOINK, fog = horizon, sun with shadows, two CAS character cards on NOINK.
 * Returns { scene, camera, look, cards, sun, focus (view-axis m to the hero's eyes), refresh(camera) }.
 */
export function buildSet({ light = 'day', W = 1080, H = 1920, cards = true, fov = 38 } = {}) {
  const L = look(light);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(untone(L.fog), L.fogNear, L.fogFar);
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.2, 1500);
  camera.position.set(0.6, 1.62, 0); camera.lookAt(0.1, 1.45, -10);
  camera.layers.enable(NOINK);
  const sky = makeSky(L); scene.add(sky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 96), mat('#71b038')); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(5, 120), mat('#c9b48e')); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, -50); road.receiveShadow = true; scene.add(road);
  const cols = ['#c8765a', '#e9d8b4', '#d9a85a', '#b8644a', '#e9d8b4', '#c8765a'];
  [[-6.2, -9, 4, 7.0, 5], [6.4, -12, 4.5, 8.4, 5], [-6.6, -17, 4, 9.8, 5], [6.6, -21, 4, 7.0, 5], [-6.4, -26, 4.4, 8.4, 5], [6.2, -33, 4, 9.8, 5]]
    .forEach(([x, z, w, h, d], i) => house(scene, x, z, w, h, d, cols[i]));
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), mat('#6b4a32')); p.position.set(s * 2.9, 0.55, -3 - i * 2.2); p.castShadow = p.receiveShadow = true; scene.add(p);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 18), mat('#6b4a32')); rail.position.set(2.9, 0.95, -11.8); rail.castShadow = true; scene.add(rail);
  const rail2 = rail.clone(); rail2.position.x = -2.9; scene.add(rail2);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 22, 5), mat('#d8c8a8')); tower.position.set(-3, 11, -92); tower.castShadow = tower.receiveShadow = true; scene.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.2, 8, 4), mat('#5b6f8a')); spire.position.set(-3, 26, -92); spire.rotation.y = Math.PI / 4; scene.add(spire);
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat('#5f9a3a')); hill.position.set(70, -20, -220); hill.scale.set(2.2, 1, 1); hill.receiveShadow = true; scene.add(hill);
  // lamp: post + HDR bulb (only emissive sources bloom: threshold 1.0)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10), mat('#2e3440')); post.position.set(1.45, 1.3, -8.6); post.castShadow = true; scene.add(post);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3, 1.5) })); bulb.position.set(1.45, 2.75, -8.6); scene.add(bulb);
  // sun: camera-relative az / el like CAS lights.ts
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  const az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(L.el);
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const dir = fwd.clone().multiplyScalar(Math.cos(az) * Math.cos(el)).addScaledVector(right, Math.sin(az) * Math.cos(el)).add(new THREE.Vector3(0, Math.sin(el), 0)).normalize();
  const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.copy(dir).multiplyScalar(80).add(new THREE.Vector3(0, 0, -12)); sun.target.position.set(0, 0, -12);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 220 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = L.bias; sun.shadow.normalBias = L.normalBias; scene.add(sun, sun.target);
  const out = { scene, camera, look: L, sun, sky, cards: [], bulb, focus: 10 };
  if (cards) {
    const hero = makeCard(OFFICER, { expr: 'stern', seed: 3 }); hero.position.set(0.35, 0, -6.2); scene.add(hero);
    const kid = makeCard(KID, { expr: 'grin', seed: 5 }); kid.position.set(-1.7, 0, -10.5); scene.add(kid);
    const mum = makeCard(PARENT, { expr: 'neutral', seed: 7 }); mum.position.set(1.9, 0, -15.5); scene.add(mum);
    out.cards = [hero, kid, mum];
  }
  out.refresh = (cam = camera) => {
    sky.position.copy(cam.position);
    for (const c of out.cards) c.userData.face(cam);
    if (out.cards[0]) {
      const f = new THREE.Vector3(); cam.getWorldDirection(f);
      out.focus = out.cards[0].userData.eyes().sub(cam.position).dot(f);
    }
    CARD_K.uPx.value = H / 1920;
  };
  out.refresh(camera);
  return out;
}

/**
 * A second, different take for the composer-sharing tests: a room (inside of a box, no sky, no fog) with a table,
 * shelf, window light, an HDR table lamp and one card; its camera has another fov / near / far than the street.
 */
export function buildRoom({ light = 'interior', W = 1080, H = 1920 } = {}) {
  const L = look(light);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#2a1d18');
  const camera = new THREE.PerspectiveCamera(50, W / H, 0.05, 120);
  camera.position.set(0.5, 1.45, 3.6); camera.lookAt(-0.1, 1.25, -2); camera.layers.enable(NOINK);
  const room = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 10), [mat('#c98f6a'), mat('#c98f6a'), mat('#efe3cf'), mat('#8a5a3c'), mat('#d9a07a'), mat('#d9a07a')]);
  room.geometry.translate(0, 1.6, 0); room.material.forEach((m) => { m.side = THREE.BackSide; }); room.receiveShadow = true; scene.add(room);
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.9), mat('#7a4a2a')); table.position.set(-1.2, 0.78, -1.2); table.castShadow = table.receiveShadow = true; scene.add(table);
  for (const [x, z] of [[-2.0, -1.55], [-0.4, -1.55], [-2.0, -0.85], [-0.4, -0.85]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.74, 0.07), mat('#5e3820')); l.position.set(x, 0.37, z); l.castShadow = true; scene.add(l); }
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 0.4), mat('#6d8a5a')); shelf.position.set(1.9, 0.9, -4.7); shelf.castShadow = shelf.receiveShadow = true; scene.add(shelf);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.06), mat('#3b5b9a')); frame.position.set(-1.6, 2.0, -4.95); scene.add(frame);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 1.6) })); bulb.position.set(-1.5, 1.25, -1.3); scene.add(bulb);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.09, 0.42, 10), mat('#2e3440')); stem.position.set(-1.5, 1.03, -1.3); scene.add(stem);
  const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(6, 7, 4); sun.target.position.set(0, 0, -1.5);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 30 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = L.bias; sun.shadow.normalBias = L.normalBias; scene.add(sun, sun.target);
  const card = makeCard(PARENT, { expr: 'shock', seed: 11 }); card.position.set(0.25, 0, -0.6); scene.add(card); card.userData.face(camera);
  const f = new THREE.Vector3(); camera.getWorldDirection(f);
  return { scene, camera, look: L, sun, cards: [card], bulb, focus: card.userData.eyes().sub(camera.position).dot(f), refresh() {} };
}

// ------------------------------------------------------------------ readback, sheets, metrics
/** copy of the renderer's canvas right now (2D canvas) */
export function snap(renderer, w, h) {
  const src = renderer.domElement, c = document.createElement('canvas');
  c.width = w || src.width; c.height = h || src.height;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
export function pixels(canvas) {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  return { w: canvas.width, h: canvas.height, d: g.getImageData(0, 0, canvas.width, canvas.height).data };
}
export const lumaOf = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
export function diff(a, b, thr = 0) {
  let n = 0, max = 0, sum = 0;
  for (let i = 0; i < a.d.length; i += 4) {
    const m = Math.max(Math.abs(a.d[i] - b.d[i]), Math.abs(a.d[i + 1] - b.d[i + 1]), Math.abs(a.d[i + 2] - b.d[i + 2]));
    if (m > thr) n++; if (m > max) max = m; sum += m;
  }
  return { differing: n, maxAbs: max, meanAbs: +(sum / (a.d.length / 4)).toFixed(4) };
}
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function lab(r, g, b) {
  const R = lin(r / 255), G = lin(g / 255), B = lin(b / 255);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
// grade.md-style frame stats: Y' percentiles, zone a* and b* means, darkest 0.5 % RGB, vignette corner / centre
export function frameStats(p) {
  const n = p.w * p.h, Y = new Float32Array(n);
  const zone = { sh: [0, 0, 0], mid: [0, 0, 0], hi: [0, 0, 0] };
  let cIn = 0, nIn = 0, cOut = 0, nOut = 0;
  for (let k = 0, i = 0; k < n; k++, i += 4) {
    const y = lumaOf(p.d, i); Y[k] = y;
    const z = y < 0.3 ? zone.sh : y > 0.7 ? zone.hi : zone.mid;
    if ((k & 3) === 0) { const L = lab(p.d[i], p.d[i + 1], p.d[i + 2]); z[0] += L[1]; z[1] += L[2]; z[2]++; }
    const x = (k % p.w) / p.w * 2 - 1, yy = Math.floor(k / p.w) / p.h * 2 - 1, r = Math.hypot(x, yy) / Math.SQRT2;
    if (r < 0.3) { cIn += y; nIn++; } else if (r >= 0.9) { cOut += y; nOut++; }
  }
  const s = Float32Array.from(Y).sort(), q = (f) => +s[Math.min(n - 1, Math.floor(f * n))].toFixed(3);
  // darkest 0.5 %: mean RGB
  const thr = s[Math.floor(0.005 * n)]; let bp = [0, 0, 0], nb = 0;
  for (let k = 0, i = 0; k < n; k++, i += 4) if (Y[k] <= thr) { bp[0] += p.d[i]; bp[1] += p.d[i + 1]; bp[2] += p.d[i + 2]; nb++; }
  bp = bp.map((v) => Math.round(v / Math.max(nb, 1)));
  const z = (o) => (o[2] ? `${(o[0] / o[2]).toFixed(1)}/${(o[1] / o[2]).toFixed(1)}` : '-');
  return { p1: q(0.01), p5: q(0.05), p50: q(0.5), p95: q(0.95), p99: q(0.99), blackPt: bp.join(','), shAB: z(zone.sh), midAB: z(zone.mid), hiAB: z(zone.hi), vig: +((cOut / Math.max(nOut, 1)) / (cIn / Math.max(nIn, 1))).toFixed(3) };
}
/** labelled grid of canvases */
export function sheet(items, { cols = items.length, tileW = 540, tileH = 960, pad = 6, label = 30, bg = '#202020' } = {}) {
  const rows = Math.ceil(items.length / cols);
  const c = document.createElement('canvas'); c.width = cols * tileW + (cols + 1) * pad; c.height = rows * (tileH + label) + (rows + 1) * pad;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  items.forEach((it, i) => {
    const x = pad + (i % cols) * (tileW + pad), y = pad + Math.floor(i / cols) * (tileH + label + pad);
    if (it.canvas) { g.imageSmoothingQuality = 'high'; g.drawImage(it.canvas, it.sx || 0, it.sy || 0, it.sw || it.canvas.width, it.sh || it.canvas.height, x, y + label, tileW, tileH); }
    g.fillStyle = '#ffffff'; g.font = `600 ${Math.round(label * 0.62)}px sans-serif`; g.textBaseline = 'middle'; g.fillText(it.label || '', x + 4, y + label / 2);
  });
  return c;
}
/** GPU sync (blocks until every queued command has finished) */
export function finish(renderer) { const gl = renderer.getContext(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
