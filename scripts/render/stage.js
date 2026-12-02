// stage.js — scene kit for fact-story Shorts: flat 2D characters inside lit 3D sets, rendered with three.js.
// LOGIC (RICK): takes, timing helpers tied to the narration, camera shots, actors with pose / expression keys, crowds,
// cues for the mix, captions, dissolves, timeline.json. LOOK (CAS): toon characters drawn on lit cards, two-tone
// world light with camera-relative sun presets, painted textures, sky / fog / water / clouds, houses and cartoon
// plants, ink outlines, lens blur, bloom, Neutral tone map and colour grade (cas/*.js).
// Everything is a pure function of time, so frames can be rendered in any order and in parallel workers.
import * as THREE from 'three';
import { POSES, EXPR, gait, blendPose, blinkAt, ToonActor, ToonCrowd, FxCard } from './cast.js';
import * as ENV from './cas/env.js';
import { createPost, NOINK } from './cas/post.js';
import { glide, pushFactor, kickAt, applyKick, autoDof, FLASH } from './cas/camera.js';

/** design frame: every pixel size in the style is given at this size and scaled with the output height */
export const W = 1080, H = 1920, FPS = 30;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, u) => a + (b - a) * u;
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
export const EASE = {
  linear: (u) => u,
  inOut: (u) => u * u * (3 - 2 * u),
  inOut3: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  out: (u) => 1 - Math.pow(1 - u, 3),
  in: (u) => u * u * u,
  back: (u) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); },
  glide,                                                // CAS camera ease (symmetric smootherstep), the default for moves
};
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** keys: [[t, value, ease?], ...] with number or array values */
export function track(keys, t, dflt = 'inOut') {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i];
      const u = EASE[e || dflt]((t - t0) / Math.max(t1 - t0, 1e-6));
      return Array.isArray(v0) ? v0.map((a, k) => lerp(a, v1[k], u)) : lerp(v0, v1, u);
    }
  }
  return keys[keys.length - 1][1];
}
/** put an object and everything under it on the NOINK layer (no world ink lines: sprites, particles, overlays) */
const noInk = (o) => { o.traverse((x) => x.layers.set(NOINK)); return o; };

let dotCache = null;
function dotTex() {
  if (dotCache) return dotCache;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  dotCache = new THREE.CanvasTexture(cv); dotCache.colorSpace = THREE.SRGBColorSpace;
  return dotCache;
}

// ------------------------------------------------------------------ actors (RICK logic, CAS drawing in cast.js)
/** key / actor-option fields passed straight to the drawing: view 'front'|'side', CAS body mode, plant (default false:
 *  a seated pose keeps the standing hip height, RICK; true: CAS sit on a 0.45 m seat), itemK (hammer strike 0..1, or
 *  fn(t)), talk (0..1, or fn(t)), contact (false = no contact shadow) */
const KEY_EXTRA = ['view', 'mode', 'plant', 'itemK', 'talk', 'contact'];
class Actor {
  constructor(take, id, look, o = {}) {
    if (!look) throw new Error(`actor ${id}: the cast has no such look`);
    this.take = take; this.id = id; this.seed = (hash(take.id + id) % 1000) / 1000;
    this.view = new ToonActor({ look, height: o.height || 1.7, seed: hash(take.id + id) % 9973, castShadow: o.cast !== false, contact: o.contact !== false });
    (o.in || take.scene).add(this.view.object3d);
    this.p0 = o.p || [0, 0, 0];
    const k0 = { t: -1e9, pose: o.pose || 'stand', expr: o.expr || 'neutral', face: o.face || 'right', item: o.item ?? null, gaze: o.gaze ?? null };
    for (const f of KEY_EXTRA) if (o[f] !== undefined) k0[f] = o[f];
    this.keys = [k0];
    this.swaps = [];                                       // expression-change times (a CAS blink hides each swap)
    this.walks = []; this.offsets = []; this.says = [];
  }
  /** change pose / expression / facing / held item / gaze (and view, mode, plant, itemK, talk, contact) at time t (s) */
  key(t, k) {
    this.keys.push({ t, ...k }); this.keys.sort((a, b) => a.t - b.t);
    this.swaps = this.keys.filter((x) => x.expr && x.t > -1e8).map((x) => x.t);
    return this;
  }
  /** walk in a straight line; gait: walk | march | shuffle | run */
  walk(t0, t1, to, o = {}) { this.walks.push({ t0, t1, to, gait: o.gait || 'walk', step: o.step || 0.62, sfx: o.sfx }); this.walks.sort((a, b) => a.t0 - b.t0); return this; }
  /** extra offset: fn(t) -> [dx, dy, dz, rollDeg?] (jump, shake, ride a swing ...) */
  offset(fn) { this.offsets.push(fn); return this; }
  /** kept from fact-story-shorts and still a no-op: no lip-sync, as in the reference (an open mouth = key { talk }) */
  say(t0, t1) { this.says.push([t0, t1]); return this; }
  at(t) {
    let p = this.p0.slice(), walking = null, from = this.p0;
    for (const w of this.walks) {
      if (t >= w.t1) { p = [w.to[0], p[1], w.to[1]]; from = p; continue; }
      if (t >= w.t0) { const u = (t - w.t0) / (w.t1 - w.t0); const a = [from[0], from[2]]; p = [lerp(a[0], w.to[0], u), p[1], lerp(a[1], w.to[1], u)]; walking = { w, dist: Math.hypot(w.to[0] - a[0], w.to[1] - a[1]) * u, dir: [w.to[0] - a[0], w.to[1] - a[1]] }; }
      break;
    }
    return { p, walking };
  }
  update(t, env) {
    const cam = env.camera;
    const { p, walking } = this.at(t);
    const st = { exprName: 'neutral', facing: 'right', item: null, gaze: null, walk: null };
    let poseKey = null, prevPose = null;
    for (const k of this.keys) {
      if (k.t > t) break;
      if (k.pose) { prevPose = poseKey; poseKey = k; }
      if (k.expr) st.exprName = k.expr;
      if (k.face) st.facing = k.face;
      if (k.item !== undefined) st.item = k.item;
      if (k.gaze !== undefined) st.gaze = k.gaze;
      for (const f of KEY_EXTRA) if (k[f] !== undefined) st[f] = k[f];
    }
    // RICK semantics: p is where the soles stand and a seated pose keeps the standing hip height (riders, swings; put p
    // lower for a bench). plant: true = CAS sit, the torso drops onto a seat 0.45 m above the soles.
    if (st.plant === undefined) st.plant = false;
    if (typeof st.itemK === 'function') st.itemK = st.itemK(t);   // hammer strike 0..1 can be a function of t
    if (typeof st.talk === 'function') st.talk = st.talk(t);
    let pose, stretch = 1;
    const get = (k) => (typeof k.pose === 'string' ? POSES[k.pose] || POSES.stand : k.pose);
    if (walking) {
      const phase = walking.dist / (2 * walking.w.step);
      pose = gait(walking.w.gait, phase, this.seed);
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const d = walking.dir[0] * right.x + walking.dir[1] * right.z;
      st.facing = d >= 0 ? 'right' : 'left';
      st.walk = { gait: walking.w.gait, phase, step: walking.w.step, dir: walking.dir };
    } else {
      pose = get(poseKey);
      const u = clamp((t - poseKey.t) / (poseKey.blend || 0.2), 0, 1);
      if (prevPose && u < 1) { pose = blendPose(get(prevPose), pose, EASE.back(u)); stretch = 1 + 0.05 * Math.sin(u * Math.PI); }
    }
    st.pose = pose; st.expr = EXPR[st.exprName] || EXPR.neutral;
    st.blink = blinkAt(t, Math.round(this.seed * 997), this.swaps.length ? this.swaps : null);
    if (st.talk == null) st.talk = 0;
    let off = [0, 0, 0, 0];
    for (const fn of this.offsets) { const o = fn(t); if (o) off = [off[0] + o[0], off[1] + o[1], off[2] + o[2], off[3] + (o[3] || 0)]; }
    st.lift = Math.max(0, off[1]);                         // a jump: the contact shadow stays on the ground and fades
    st.roll = off[3] + 0.5 * Math.sin(6.283 * (0.31 * t + this.seed));
    st.stretch = stretch * (1 + 0.012 * Math.sin(6.283 * (0.4 * t + this.seed)));
    this.view.object3d.position.set(p[0] + off[0], p[1] + off[1], p[2] + off[2]);
    this.view.update(st, env);
    this.world = this.view.object3d.position;
  }
}

class Crowd {
  /** n characters sharing `variants` drawings. posFn(i, t) -> [x, y, z]; o.state = object | (t, v) -> { pose, expr, face, item }
   *  or { phase, gait, spread } for a walking crowd. */
  constructor(take, looks, n, posFn, o = {}) {
    this.take = take; this.n = n; this.posFn = posFn; this.o = o;
    this.nv = Math.max(1, o.variants || 1);
    this.view = new ToonCrowd({ looks, n, variants: this.nv, height: o.height || 1.7, castShadow: o.cast !== false });
    (o.in || take.scene).add(this.view.object3d);
  }
  update(t, env) {
    const o = this.o, nv = this.nv;
    const stFn = (v) => {
      const seed = v / nv;
      const s = typeof o.state === 'function' ? o.state(t, seed) : (o.state || {});
      const ph = s.phase;
      const pose = ph == null ? (typeof s.pose === 'object' ? s.pose : POSES[s.pose || 'stand'] || POSES.stand)
        : gait(s.gait || 'march', ph + (s.spread ? seed : 0), seed);
      const exprName = s.expr || 'neutral';
      return { pose, exprName, expr: EXPR[exprName] || EXPR.neutral, facing: s.face || 'right', item: s.item || null, gaze: s.gaze || null,
        view: s.view, mode: s.mode, plant: s.plant ?? false, itemK: s.itemK, contact: s.contact,
        blink: s.blink ?? blinkAt(t, 31 + v * 17), talk: 0, roll: 0, stretch: 1,
        walk: ph == null ? null : { gait: s.gait || 'march', phase: ph + (s.spread ? seed : 0), step: s.step || 0.62, dir: s.dir || [1, 0] } };
    };
    this.view.update(stFn, (i) => this.posFn(i, t), env);
  }
}

// ------------------------------------------------------------------ one continuous take
export class Take {
  constructor(stage, spec, start, end) {
    this.stage = stage; this.id = spec.id; this.start = start; this.end = end;
    this.join = spec.join || 'dissolve'; this.joinFrames = spec.joinFrames ?? stage.style.dissolveFrames;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 1500);
    this.camera.layers.enable(NOINK);
    this.tint = new THREE.Color(spec.tint || '#ffffff');   // accepted for old storyboards; CAS cards take the scene light
    this.updaters = []; this.actors = []; this.crowds = []; this.fxs = []; this.shots = []; this.kicks = [];
    this.exposure = spec.exposure || 1;
    this.r = rng(hash(spec.id));
    this.lightState = null;                                // LightState (cas/env.js), set by tk.light() or built from tk.sky/sun/hemi
    this.legacy = {};                                      // tk.sky / tk.sun / tk.hemi / tk.fog arguments
    this.lightOpts = {}; this.sunCtl = null; this.skyCtl = null; this.frozenCam = null;
    this.lightDeps = [];                                   // rivers / clouds re-coloured from the final light in finish()
    this.lamps = [];                                       // tk.lamp lights whose intensity / reach default per preset
    this.look = new THREE.Vector3();
  }
  // ---- time helpers
  s(i, off = 0) { return this.stage.sentences[i].start + off; }
  e(i, off = 0) { return this.stage.sentences[i].end + off; }
  word(re, nth = 1, off = 0) { let k = 0; for (const w of this.stage.words) if (re.test(w.text) && ++k === nth) return w.start + off; throw new Error(`word ${re} #${nth} not found`); }
  // ---- generic helpers
  /** CAS two-tone material (painted texture when `tex` is set). o: c c2 tex rep emissive glowI opacity double flat unlit */
  mat(o = {}) { return ENV.toonMat(o); }
  add(geom, o = {}) {
    const mesh = new THREE.Mesh(geom, o.material || this.mat(o));
    if (o.p) mesh.position.set(...o.p);
    if (o.r) mesh.rotation.set(...o.r.map(THREE.MathUtils.degToRad));
    if (o.s) mesh.scale.set(...(Array.isArray(o.s) ? o.s : [o.s, o.s, o.s]));
    mesh.castShadow = o.cast !== false; mesh.receiveShadow = o.receive !== false;
    (o.in || this.scene).add(mesh);
    return mesh;
  }
  group(o = {}) { const g = new THREE.Group(); if (o.p) g.position.set(...o.p); if (o.r) g.rotation.set(...o.r.map(THREE.MathUtils.degToRad)); (o.in || this.scene).add(g); return g; }
  /** a painted texture without `rep` keeps its real-world size (CAS PAINT_TILE metres per tile, never below one tile per
   *  face, as RICK's rep [1, 1]): a 40 m cobbled road is no longer one stretched tile */
  autoRep(o, a, b) {
    if (!o || !o.tex || o.rep || o.map || o.material) return o;
    const pt = ENV.PAINT_TILE[o.tex], tile = (Array.isArray(pt) ? pt[0] : pt) || 2;
    return { ...o, rep: [Math.max(1, a / tile), Math.max(1, b / tile)] };
  }
  box(w, h, d, o) {
    const m = Math.min(w, h, d);                          // the largest face sets the repeat (BoxGeometry uv per face)
    return this.add(new THREE.BoxGeometry(w, h, d), this.autoRep(o, m === d ? w : m === h ? w : d, m === h ? d : h));
  }
  cyl(r1, r2, h, o, seg = 20) { return this.add(new THREE.CylinderGeometry(r1, r2, h, seg), o); }
  sphere(r, o, seg = 20) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.7 | 0)), o); }
  cone(r, h, o, seg = 16) { return this.add(new THREE.ConeGeometry(r, h, seg), o); }
  plane(w, h, o) { return this.add(new THREE.PlaneGeometry(w, h), this.autoRep({ double: true, ...o }, w, h)); }
  tube(points, radius, o, seg = 40) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(V)), seg, radius, 8, false), o); }
  // ---- light and environment (CAS presets; the RICK calls below still work and are folded into the light state)
  /** CAS light preset for this take: 'day' | 'golden' | 'night' | 'overcast' | 'interior', with overrides
   *  (az / el of the camera-relative sun, fogNear / fogFar, ...). Builds the CAS sky, fog and sun at the end of the take. */
  light(preset = 'day', o = {}) { this.lightState = ENV.makeLight(preset, o); this.lightPreset = preset; this.lightOpts = o; if (o.dir) this.legacy.sunDir = o.dir; return this.lightState; }
  /** RICK sky + its fog (the last of tk.sky / tk.fog wins). With tk.light() the sky colours and this implied fog are
   *  ignored (the preset's sky and fog stay); an explicit tk.fog() still applies. `mid` is accepted and ignored. */
  sky(top, bottom, o = {}) { this.legacy.sky = { top, bottom, ...o }; if (o.fog !== false) this.legacy.fog = { c: o.fogColor || bottom, near: o.near ?? 40, far: o.far ?? 260, fromSky: true }; return this.scene; }
  fog(c, near, far) { this.legacy.fog = { c, near, far }; }
  sun(o = {}) { this.legacy.sun = o; if (o.dir) this.legacy.sunDir = o.dir; return this.scene; }
  hemi(sky = '#cfe3ff', ground = '#8a6a4a', i = 1) { this.legacy.hemi = { sky, ground, i }; return this.scene; }
  lamp(p, c = '#ffd27a', i = 40, dist = 14, o = {}) {
    const l = new THREE.PointLight(c, i, dist, 2); l.position.set(...p); (o.in || this.scene).add(l);
    if (o.glow) l.add(this.glow([0, 0, 0], o.glow, c, o.glowOpacity ?? 0.7, { in: l }));
    return l;
  }
  glow(p, radius, c = '#ffe9a8', opacity = 0.7, o = {}) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex(), color: c, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity, transparent: true }));
    s.scale.set(radius * 2, radius * 2, 1); s.position.set(...p); s.renderOrder = 5; noInk(s); (o.in || this.scene).add(s); return s;
  }
  beam(p, r, length, radius, c = '#fff2c4', opacity = 0.16) {
    const g = new THREE.ConeGeometry(radius, length, 24, 1, true); g.translate(0, -length / 2, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.set(...p); m.rotation.set(...r.map(THREE.MathUtils.degToRad)); m.renderOrder = 4; noInk(m); this.scene.add(m); return m;
  }
  ground(o = {}) { return ENV.addGround(o.in || this.scene, o); }
  /** river / cloud colours come from the take's light, which is only final after the build function (tk.light,
   *  tk.sky / tk.sun / tk.hemi may come later): they are built with the light known so far and re-coloured in finish() */
  water(o = {}) {
    const w = ENV.addWater(o.in || this.scene, this.provisionalLight(), o);
    if (w && w.update) this.updaters.push((t) => w.update(t));
    if (w && w.uniforms) this.lightDeps.push({ kind: 'water', w, o });
    return w && w.mesh ? w.mesh : w;
  }
  cloud(p, s = 1) {
    const m = ENV.addCloud(this.scene, this.provisionalLight(), p, s);
    if (m && m.material) this.lightDeps.push({ kind: 'cloud', m, p, s });
    return m;
  }
  /** scatter small instanced pieces: kind = pebble | blade | block */
  scatter(kind, count, area, o = {}) {
    const geom = kind === 'blade' ? new THREE.ConeGeometry(0.035, 0.42, 4) : kind === 'block' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.IcosahedronGeometry(0.5, 0);
    if (kind === 'blade') geom.translate(0, 0.21, 0);
    const mesh = new THREE.InstancedMesh(geom, this.mat({ c: '#ffffff', flat: kind !== 'blade' }), count);
    const r = rng(hash(this.id + kind + count + JSON.stringify(area))), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    const pal = o.c || ['#8a8f96', '#a39a8c', '#6f6a66'], [s0, s1] = o.s || [0.08, 0.2];
    let k = 0, guard = 0;
    while (k < count && guard++ < count * 20) {
      const x = lerp(area.x[0], area.x[1], r()), z = lerp(area.z[0], area.z[1], r());
      if (o.skip && o.skip(x, z)) continue;
      const s = lerp(s0, s1, r());
      e.set(kind === 'blade' ? (r() - 0.5) * 0.5 : r() * 3, r() * 6.28, kind === 'blade' ? (r() - 0.5) * 0.5 : r() * 3);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, (area.y || 0) + (kind === 'blade' ? 0 : s * 0.25), z), q, new THREE.Vector3(s * (kind === 'blade' ? 4 : 1.3), s * (kind === 'blade' ? 4 * (0.6 + r()) : 0.75), s * (kind === 'blade' ? 4 : 1)));
      mesh.setMatrixAt(k, m4);
      mesh.setColorAt(k, col.set(pal[(r() * pal.length) | 0]).offsetHSL(0, 0, (r() - 0.5) * 0.08));
      k++;
    }
    mesh.count = k; mesh.castShadow = !!o.cast; mesh.receiveShadow = true; mesh.frustumCulled = false;
    (o.in || this.scene).add(mesh); return mesh;
  }
  /** an in-world sign: text painted on a board (CAS: the face is unlit so a side sun never greys it out) */
  sign(str, o = {}) { return ENV.signBoard(o.in || this.scene, str, o); }
  // ---- CAS set pieces
  /** gabled house with painted facade, plinth, cornice, sills, door step, chimney. o: p, yaw (deg), w, d, h, style, roof ... */
  house(o = {}) { return ENV.house(o.in || this.scene, o); }
  /** cartoon plant: kind = tree | oak | round | fat | tall | poplar | cone | pine | bush | hedge | flowers; o: p, h, yaw, len (hedge) */
  plant(kind, o = {}) { return ENV.plant(o.in || this.scene, kind, o); }
  tree(x, z, o = {}) { return this.plant(o.kind || 'tree', { ...o, p: [x, o.y ?? 0, z] }); }
  bush(x, z, o = {}) { return this.plant(o.kind || 'bush', { ...o, p: [x, o.y ?? 0, z] }); }
  hedge(x, z, o = {}) { return this.plant('hedge', { ...o, len: o.len ?? o.w, p: [x, o.y ?? 0, z] }); }
  /** a Kenney CC0 model from assets/kenney/<name>.glb (cartoon stand-in or nothing when the file is missing) */
  kit(name, o = {}) { return ENV.kit(o.in || this.scene, name, o); }
  banner(o = {}) { return ENV.banner(o.in || this.scene, o); }
  flag(o = {}) { const f = ENV.flag(o.in || this.scene, o); if (f && f.update) this.updaters.push((t) => f.update(t)); return f; }
  chain(points, o = {}) { const c = ENV.chain(o.in || this.scene, points, o); if (c && c.update) this.updaters.push((t) => c.update(t)); return c; }
  // ---- particles and overlays (all closed-form in t)
  puff(o) {
    const n = o.n || 14, r = rng(hash(this.id + 'puff' + o.t + (o.seed || 0))), geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: o.size || 0.35, color: o.c || '#e9dcc3', map: dotTex(), transparent: true, depthWrite: false, sizeAttenuation: true }));
    pts.frustumCulled = false; pts.renderOrder = 3; noInk(pts); this.scene.add(pts);
    const vel = [...Array(n)].map(() => { const a = r() * 6.283, sp = (o.speed || 1.4) * (0.4 + r()); return [Math.cos(a) * sp * (o.flat ?? 1), (o.up ?? 1.2) * (0.4 + r()), Math.sin(a) * sp * (o.flat ?? 1)]; });
    const life = o.life || 0.7, g = o.g ?? -2.5;
    this.updaters.push((t) => {
      const tt = t - o.t; pts.visible = tt >= 0 && tt < life; if (!pts.visible) return;
      for (let i = 0; i < n; i++) { pos[i * 3] = o.p[0] + vel[i][0] * tt; pos[i * 3 + 1] = Math.max(o.floor ?? -99, o.p[1] + vel[i][1] * tt + 0.5 * g * tt * tt); pos[i * 3 + 2] = o.p[2] + vel[i][2] * tt; }
      geo.attributes.position.needsUpdate = true; pts.material.opacity = (o.opacity ?? 0.9) * (1 - tt / life);
    });
    return pts;
  }
  motes(area, n = 60, o = {}) {
    const r = rng(hash(this.id + 'motes')), geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), base = [...Array(n)].map(() => [lerp(area.x[0], area.x[1], r()), lerp(area.y[0], area.y[1], r()), lerp(area.z[0], area.z[1], r()), r() * 6.28]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: o.size || 0.07, color: o.c || '#fff3cf', map: dotTex(), transparent: true, opacity: o.opacity ?? 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; noInk(pts); this.scene.add(pts);
    this.updaters.push((t) => { base.forEach((b, i) => { pos[i * 3] = b[0] + 0.3 * Math.sin(0.4 * t + b[3]); pos[i * 3 + 1] = b[1] + 0.25 * Math.sin(0.31 * t + 2 * b[3]); pos[i * 3 + 2] = b[2] + 0.3 * Math.cos(0.27 * t + b[3]); }); geo.attributes.position.needsUpdate = true; });
    return pts;
  }
  /** expanding flat ring on the ground (explainer "pulse") */
  ring(o) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), new THREE.MeshBasicMaterial({ color: o.c || '#ffe07a', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    if (!o.upright) m.rotation.x = -Math.PI / 2;
    m.position.set(...o.p); m.renderOrder = 4; noInk(m); this.scene.add(m);
    const life = o.life || 0.6;
    this.updaters.push((t) => { const tt = t - o.t; m.visible = tt >= 0 && tt < life; if (m.visible) { const u = tt / life, s = lerp(o.r0 ?? 0.2, o.r1 ?? 2, EASE.out(u)); m.scale.set(s, s, s); m.material.opacity = (o.opacity ?? 0.9) * (1 - u); } });
    return m;
  }
  /** CAS 2D effect card: kind = burst | splash | puff | stars | creak | ring | note | plank | drum | shako | sign | cloud |
   *  puddle; o: t, p, size (m), life (s), rot (degrees, like every angle of this API; FxCard itself takes radians), c,
   *  seed, variant, in */
  fx(kind, o = {}) {
    const f = new FxCard(kind, Number.isFinite(+o.rot) ? { ...o, rot: THREE.MathUtils.degToRad(+o.rot) } : o);
    (o.in || this.scene).add(f.object3d); this.fxs.push(f); return f;
  }
  // ---- cast
  actor(id, lookName, o = {}) { const a = new Actor(this, id, this.stage.cast[lookName], o); this.actors.push(a); return a; }
  crowd(lookNames, n, posFn, o = {}) { const c = new Crowd(this, lookNames.map((k) => this.stage.cast[k]), n, posFn, o); this.crowds.push(c); return c; }
  // ---- animation
  every(fn) { this.updaters.push(fn); }
  /** animate obj[prop] along keys [[t, value, ease?], ...]: 'position' | 'rotation' (degrees) | 'scale' take [x, y, z],
   *  and 'scale' (any Vector3 property) also a single number (uniform); any other property gets the number assigned */
  tween(obj, prop, keys, dflt) {
    const target = obj[prop];
    if (target && target.isEuler && keys.some((k) => !Array.isArray(k[1]))) throw new Error(`tk.tween(.., '${prop}'): rotation keys need [x, y, z] degrees`);
    this.updaters.push((t) => {
      const v = track(keys, t, dflt), o = obj[prop];
      if (Array.isArray(v)) o.set(...(prop === 'rotation' ? v.map(THREE.MathUtils.degToRad) : v));
      else if (o && o.isVector3) o.setScalar(v);               // tk.tween(mesh, 'scale', [[t, k]]): Object3D.scale is read-only
      else obj[prop] = v;
    });
  }
  sfx(type, t, o = {}) { this.stage.sfx.push({ type, t: +t.toFixed(3), ...o }); }
  ambience(type, o = {}) { this.stage.sfx.push({ type, t: +this.start.toFixed(3), dur: +(this.end - this.start).toFixed(3), loop: true, ...o }); }
  /** CAS impact kick: the frame jolts and settles over 7 frames (amp 1 = a normal hit, 1.6 = the climax) */
  kick(t, amp = 1) { this.kicks.push({ t, amp }); this.stage.kicks.push({ t: +t.toFixed(3), amp }); }
  /** CAS white flash (4 frames: 1, .75, .45, .2), e.g. right after the hook */
  flash(t) { this.stage.flashes.push(Math.round(t * FPS)); }
  /** camera shots. {t, pos, look, fov, push (zoom-in rate /s, negative = pull out), punch (rate /s for ~1.2 s), orbit
   *  (deg/s around look), drift [x,y,z]/s, move (s to arrive from the previous shot), ease, roll (deg), shake, kick [t...],
   *  dof (blur px @1080 or 'auto'), focus ([x,y,z] | metres) } */
  cam(shots) {
    this.shots = shots.map((s) => ({ fov: 35, push: this.stage.style.push, orbit: 0, move: 0, ease: 'glide', ...s })).sort((a, b) => a.t - b.t);
    shots.forEach((s) => { if (s.move) this.stage.moves.push({ t: +s.t.toFixed(3), dur: s.move }); (s.kick || []).forEach((k) => this.kick(typeof k === 'number' ? k : k.t, typeof k === 'number' ? 1 : k.amp)); });
  }
  shotAt(i, t) {
    const s = this.shots[i], dt = t - s.t, look = V(s.look), rel = V(s.pos).sub(look);
    if (s.orbit) rel.applyAxisAngle(THREE.Object3D.DEFAULT_UP, THREE.MathUtils.degToRad(s.orbit * dt));
    rel.multiplyScalar(s.push >= 0 ? pushFactor(dt, s.push, s.punch || 0, s.punchFor ?? 35 / FPS) : Math.exp(-s.push * dt));
    if (s.drift) look.add(V(s.drift).multiplyScalar(dt));
    return { pos: look.clone().add(rel), look, fov: s.fov, roll: s.roll || 0 };
  }
  /** camera state at time t (the shot, the move into it, shake, kicks) */
  camAt(t) {
    let i = 0;
    while (i + 1 < this.shots.length && this.shots[i + 1].t <= t) i++;
    let c = this.shotAt(i, t), u = 1;
    const s = this.shots[i];
    if (i > 0 && s.move > 0 && t < s.t + s.move) {
      const a = this.shotAt(i - 1, t); u = (EASE[s.ease] || glide)((t - s.t) / s.move);
      c = { pos: a.pos.lerp(c.pos, u), look: a.look.lerp(c.look, u), fov: lerp(a.fov, c.fov, u), roll: lerp(a.roll, c.roll, u) };
    }
    if (s.shake && t >= s.shake.from && t <= s.shake.to) { const a = s.shake.amp || 0.05, f = s.shake.freq || 17; c.pos.x += a * Math.sin(f * t * 1.3); c.pos.y += a * Math.sin(f * t * 1.7 + 1); c.look.y += a * Math.sin(f * t * 2.1 + 2); }
    applyKick(c, kickAt(t, this.kicks));
    return { ...c, i, u };
  }
  /** lens blur at time t: cInf in px at 1080x1920 and the focus distance along the view axis */
  dofAt(t, c = this.camAt(t)) {
    const style = this.stage.style.dof;
    const fwd = c.look.clone().sub(c.pos).normalize();
    const focusOf = (s) => {
      if (Array.isArray(s.focus)) return Math.max(0.3, V(s.focus).sub(c.pos).dot(fwd));
      if (typeof s.focus === 'number') return s.focus;
      return Math.max(0.3, c.look.clone().sub(c.pos).dot(fwd));
    };
    const blurOf = (s, focus) => {
      const d = s.dof ?? style;
      if (d === false || d == null) return 0;
      if (d === 'auto') return autoDof(focus, c.fov);
      return Number(d) || 0;
    };
    const s = this.shots[c.i], focus = focusOf(s);
    let cInf = blurOf(s, focus);
    if (c.i > 0 && c.u < 1) { const p = this.shots[c.i - 1]; cInf = lerp(blurOf(p, focusOf(p)), cInf, c.u); }
    return { cInf, focus };
  }
  /** the take's light state: tk.light(), else folded together from tk.sky / tk.sun / tk.hemi / tk.fog */
  ensureLight() {
    if (this.lightState) return this.lightState;
    this.lightState = ENV.makeLight(...legacyLight(this.legacy));
    return this.lightState;
  }
  /** called once after the take's build function: sky, fog and the camera-relative sun from the final light state */
  finish() {
    const L = this.ensureLight();
    const f = this.legacy.fog;
    if (f && !(f.fromSky && this.lightPreset)) { L.fog = f.c ?? L.fog; L.fogNear = f.near ?? L.fogNear; L.fogFar = f.far ?? L.fogFar; }
    if (this.lightOpts.sky !== false) this.skyCtl = ENV.addSky(this.scene, L);
    const s0 = this.shots[0];
    this.frozenCam = { pos: V(s0.pos), look: V(s0.look) };
    const so = this.legacy.sun || {};
    this.sunCtl = ENV.addSun(this.scene, L, { area: so.area, mapSize: so.map, dir: this.legacy.sunDir, focus: so.focus ? V(so.focus) : null });
  }
  update(t) {
    const c = this.camAt(t);
    this.look.copy(c.look); this.cam = c;
    // roll about the view axis after the look-at (CAS world.ts: up = +y, lookAt, rotateZ(roll)): the same tilt whatever
    // way the camera faces (RICK set camera.up in the world XY plane, so a camera looking along x never rolled)
    this.camera.fov = c.fov; this.camera.position.copy(c.pos); this.camera.up.set(0, 1, 0);
    this.camera.lookAt(c.look); if (c.roll) this.camera.rotateZ(THREE.MathUtils.degToRad(c.roll));
    this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
    if (this.sunCtl) this.sunCtl.update(this.camera, this.legacy.sun && this.legacy.sun.focus ? V(this.legacy.sun.focus) : this.look, this.frozenCam);
    if (this.skyCtl && this.skyCtl.update) this.skyCtl.update(this.camera);
    for (const fn of this.updaters) fn(t);
    this.scene.updateMatrixWorld();
    const env = { camera: this.camera, sunDir: this.sunCtl ? this.sunCtl.dirToSun : null, px: this.stage.px, t, light: this.lightState };
    for (const a of this.actors) a.update(t, env);
    for (const cr of this.crowds) cr.update(t, env);
    for (const f of this.fxs) f.update(t, env);
  }
}

/**
 * Old-style storyboards set the mood with tk.sky / tk.sun / tk.hemi colours. They render through the CAS light model:
 * the nearest CAS preset gives everything the colours do not say (terminator, lift, saturation, card light, grade),
 * and the storyboard's colours steer the sky stops, the fog, the sun's colour and the shade colour.
 * Returns the arguments for ENV.makeLight(preset, overrides).
 */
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

// ------------------------------------------------------------------ the whole film
export class Stage {
  constructor({ storyboard, sentences, words, captions, duration, style, scale = 1, post = {} }) {
    this.style = { push: 0.045, dissolveFrames: 10, vignette: 0, captions: true, captionFont: 74, captionY: 1378, captionStroke: 5.5, captionShadow: [4, 5], dof: 'auto', ...(storyboard.style || {}), ...(style || {}) };
    this.sentences = sentences; this.words = words; this.captions = captions; this.cast = storyboard.cast; this.sfx = []; this.moves = []; this.kicks = []; this.flashes = [];
    this.duration = duration; this.frames = Math.round(duration * FPS);
    this.scale = scale; this.W = 2 * Math.round((W * scale) / 2); this.H = 2 * Math.round((H * scale) / 2); this.px = this.H / H;
    this.gl = document.createElement('canvas'); this.gl.width = this.W; this.gl.height = this.H;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.gl, antialias: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1); this.renderer.setSize(this.W, this.H, false);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.post = createPost(this.renderer, { width: this.W, height: this.H, msaa: 4, ...post });
    this.out = document.getElementById('out') || document.createElement('canvas'); this.out.width = this.W; this.out.height = this.H; this.ctx = this.out.getContext('2d');
    const probe = new Take(this, { id: 'probe' }, 0, 0);
    const starts = storyboard.takes.map((sp) => (typeof sp.start === 'function' ? sp.start(probe) : sp.start));
    this.takes = storyboard.takes.map((sp, i) => {
      const tk = new Take(this, sp, i === 0 ? 0 : starts[i], i + 1 < starts.length ? starts[i + 1] : duration);
      if (i === 0) tk.join = 'start';
      sp.build(tk);
      if (!tk.shots.length) throw new Error(`take ${sp.id} has no camera`);
      tk.finish();
      return tk;
    });
    this.vig = this.style.vignette > 0 ? this.makeVignette(this.style.vignette) : null;
    this.resident = new Set();
  }
  /**
   * Frees the GPU side (textures, vertex buffers, shadow maps) of every take drawn before that is not take i or a
   * neighbour. three.js uploads them again if the take is drawn later, so a frame looks the same whatever was rendered
   * before it. Without this a render worker keeps every take it passed on the GPU: 3 workers at 1440x2560 filled the
   * GTX 1650's 4 GB and the page crashed ("Target crashed") 1600 frames into the bridge-keeper render.
   */
  evictFar(i) {
    const keep = new Set([i - 1, i, i + 1].map((k) => this.takes[k]).filter(Boolean));
    const far = [...this.resident].filter((tk) => !keep.has(tk));
    if (!far.length) return;
    const used = new Set(), each = (tk, fn) => tk.scene.traverse((o) => {
      if (o.geometry) fn(o.geometry);
      for (const m of o.material ? [].concat(o.material) : []) {
        for (const v of Object.values(m)) if (v && v.isTexture) fn(v);
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) fn(u.value);
      }
      if (o.isLight && o.shadow && o.shadow.map) fn(o);
    });
    for (const tk of keep) each(tk, (x) => used.add(x));
    for (const tk of far) {
      each(tk, (x) => {
        if (used.has(x) || x.isRenderTargetTexture) return;            // a target's texture goes with its target
        if (x.isLight) { x.shadow.map.dispose(); x.shadow.map = null; return; }   // the shadow pass makes a new map when it is null
        x.dispose();
      });
      this.resident.delete(tk);
    }
  }
  makeVignette(a) {
    const cv = document.createElement('canvas'); cv.width = this.W / 4; cv.height = this.H / 4;
    const w = cv.width, h = cv.height, g = cv.getContext('2d'), gr = g.createRadialGradient(w / 2, h / 2, h / 2 * 0.55, w / 2, h / 2, h / 2 * 1.15);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${a})`); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    return cv;
  }
  drawTake(tk, t, alpha, f) {
    this.resident.add(tk);
    tk.update(t);
    ENV.applyLight(tk.lightState);
    const d = tk.dofAt(t, tk.cam);
    // ink: the preset's InkOptions (interior: no ink on concave wall / floor joins, as in the reference), or
    // tk.light(.., { ink: false }) for a take without world lines
    this.post.render(tk.scene, tk.camera, { focus: d.focus, cInf: d.cInf, grade: tk.lightState.grade ?? tk.lightPreset ?? 'day', exposure: tk.exposure, ink: tk.lightState.ink ?? true, frame: f });
    this.ctx.globalAlpha = alpha; this.ctx.drawImage(this.gl, 0, 0);
  }
  render(f) {
    const t = f / FPS, ctx = this.ctx;
    let i = 0;
    while (i + 1 < this.takes.length && this.takes[i + 1].start <= t) i++;
    let done = false;
    for (const j of [i, i + 1]) {                      // inside a dissolve window around the start of take j?
      const b = this.takes[j];
      if (!b || j === 0 || b.join !== 'dissolve') continue;
      const half = b.joinFrames / 2 / FPS, u = (t - (b.start - half)) / (2 * half);
      if (u > 0 && u < 1) { this.drawTake(this.takes[j - 1], t, 1, f); this.drawTake(b, t, u, f); done = true; break; }
    }
    if (!done) this.drawTake(this.takes[i], t, 1, f);
    this.evictFar(i);
    ctx.globalAlpha = 1;
    if (this.vig) ctx.drawImage(this.vig, 0, 0, this.W, this.H);
    for (const f0 of this.flashes) if (f >= f0 && f < f0 + FLASH.length) { ctx.globalAlpha = FLASH[f - f0]; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, this.W, this.H); ctx.globalAlpha = 1; }
    if (this.style.captions !== false) {
      const cap = this.captions.find((c) => f >= c.on_f && f < c.off_f);
      if (cap) this.drawCaption(cap.text);
    }
  }
  drawCaption(text) {
    const ctx = this.ctx, st = this.style, k = this.px, x = this.W / 2, y = st.captionY * k;
    ctx.font = `800 ${st.captionFont * k}px Caption, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    ctx.strokeStyle = '#0d0d0d'; ctx.fillStyle = '#0d0d0d'; ctx.lineWidth = st.captionStroke * 2 * k;
    const sx = st.captionShadow[0] * k, sy = st.captionShadow[1] * k;
    ctx.strokeText(text, x + sx, y + sy);      // hard drop shadow of the outlined text
    ctx.fillText(text, x + sx, y + sy);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fdfdfd'; ctx.fillText(text, x, y);
  }
  timeline() {
    return { duration: this.duration, frames: this.frames, fps: FPS,
      takes: this.takes.map((t) => ({ id: t.id, start: +t.start.toFixed(3), end: +t.end.toFixed(3), join: t.join, joinFrames: t.joinFrames, light: t.lightPreset || (t.lightState && t.lightState.name) || null,
        shots: t.shots.map((s) => ({ t: +s.t.toFixed(3), move: s.move, push: s.push, orbit: s.orbit, dof: s.dof ?? this.style.dof })) })),
      moves: this.moves.sort((a, b) => a.t - b.t), sfx: this.sfx.sort((a, b) => a.t - b.t),
      kicks: this.kicks.sort((a, b) => a.t - b.t), flashes: this.flashes.slice().sort((a, b) => a - b), warnings: this.warnings() };
  }
  /** staging warnings: a hold so long that its creeping push ends in a giant close-up (the push is exponential: 0.045/s
   *  over 12 s = 42 % of the distance left). Re-anchor with a new shot every few seconds instead. */
  warnings() {
    const w = [];
    for (const tk of this.takes) tk.shots.forEach((s, i) => {
      const a = Math.max(s.t, tk.start), b = Math.min(i + 1 < tk.shots.length ? tk.shots[i + 1].t : tk.end, tk.end), hold = b - a;
      // the same distance factor shotAt() applies (a negative push = pull-out: the distance grows by exp(-push * dt))
      const k = s.push >= 0 ? pushFactor(b - s.t, s.push, s.punch || 0, s.punchFor ?? 35 / FPS) : Math.exp(-s.push * (b - s.t));
      if (hold > 0 && (k < 0.6 || k > 1.6)) w.push(`take ${tk.id} shot ${i}: holds ${hold.toFixed(1)} s and ends at ${Math.round(k * 100)} % of its distance - add a shot`);
    });
    return w;
  }
}
