// cards.js — the generic parts of the CAS bridge cast (references/cas/bridge-src/cast.ts): character and
// effect cards for the three.js world. Every character is a flat drawing (cas/toon.js) on a yaw-only card lit by
// cardShade() (scene tint, bright floor where a cast shadow falls, side gradient toward the sun); standing ones get a
// tight multiply contact pool and, in daylight, a soft tail stretched away from the sun. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
//
// Exports (used by cast.js):
//   Pool            canvas + texture per distinct drawing (key = size + drawing key), free-list reuse, bounded
//   Card            lit character card (cardShade MeshLambertMaterial, own MeshDepthMaterial = silhouette shadows)
//   FxMesh          unlit effect card: 'hard' cut-out, 'soft' see-through, 'blob' multiply ground blob
//   SU, BODY        metres per design unit, the 600 x 1000 design card geometry (soles at y 975 = origin)
//   TIERS, tierFor  drawing resolution by on-screen size (CAS table, sized for 1440 x 2560)
//   light2D         world sun direction -> canvas light angle in 45-degree steps
//   viewOf          front / side view, mirroring and foreshortening for a walk
//   blinkAt         CAS blink timing (gaps 0.5-2.3 s, 4-frame blink half / shut / shut / half)
//   groundShadows   contact pool + tail shadow pieces for a light preset
//   passOf, frameOf one render pass = one env object (stage.js Take.update); per-pass camera data
// Everything here is a pure function of its inputs: the pool only decides WHICH canvas holds a drawing, never what
// is drawn, so frames render the same in any order.
import * as THREE from "three";
import { Pen, fxShadow, fxContact } from "./toon.js";
import { NOINK } from "./ink.js";
import { cardShade, blobMaterial, CARD_K } from "./cardshade.js";

export const FPS = 30;
/** metres per design unit: 1000 units = 2.16 m (CAS) */
export const SU = 0.00216;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const q = (v, n = 120) => Math.round(v * n) / n;
/** deterministic hash in [0, 1) (CAS hh) */
export const hh = (i, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

const WARNED = new Set();
/** console.warn once per distinct message */
export function warnOnce(msg) { if (!WARNED.has(msg)) { WARNED.add(msg); console.warn(msg); } }

// ---------------- canvas pool ----------------
let BLANK = null;
/** 2 x 2 transparent texture: what a card shows before its first drawing */
export function blankTex() {
  if (BLANK) return BLANK;
  const c = document.createElement("canvas"); c.width = c.height = 2;
  BLANK = new THREE.CanvasTexture(c); BLANK.colorSpace = THREE.SRGBColorSpace;
  return BLANK;
}
const makeEntry = (w, h, noMip) => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  // willReadFrequently: CPU raster. The GPU 2D raster differs by a few bytes between identical redraws, which would
  // make a frame depend on which canvas (fresh or reused) holds the drawing.
  const g = cv.getContext("2d", { willReadFrequently: true });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  // blobs: no mipmaps. At grazing views the mip chain averages the blob with its white surround and it fades out.
  if (noMip) { tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; }
  return { cv, g, tex, w, h, noMip: !!noMip, key: null, pass: -1e9, info: null };
};

/**
 * One canvas + CanvasTexture per distinct drawing. get(key, w, h, k, draw, pass) returns the entry holding the drawing
 * `key` at w x h (design transform scaled by k), drawing it with draw(pen) when no entry holds it yet; draw's return
 * value is kept as entry.info. An entry not used in the last `keep` passes may be redrawn for another key (oldest
 * first); entries idle for `idle` passes are released, big ones (>= bigBytes: the 1440 x 2400 close-up tiers and up,
 * 14-60 MB each) after `bigIdle` passes. So the number of canvases of a size never exceeds the number of distinct
 * drawings of that size used within keep + 1 consecutive passes: no growth over thousands of frames, and a close-up's
 * canvases do not sit in memory for the rest of the video (2K proj_test, 1888 frames: <= 68 canvases; 3000 x 5000
 * close-up canvases freed ~3 s after the close-up instead of 30 s).
 */
export class Pool {
  constructor({ keep = 2, idle = 300, bigIdle = 90, bigBytes = 12 << 20, gpuIdle = 30, sweepEvery = 30 } = {}) {
    this.live = new Map(); this.buckets = new Map();
    this.keep = keep; this.idle = idle; this.bigIdle = bigIdle; this.bigBytes = bigBytes; this.gpuIdle = gpuIdle; this.sweepEvery = sweepEvery; this.lastSweep = 0;
    this.draws = 0; this.created = 0; this.released = 0;
  }
  get(key, w, h, k, draw, pass, o = {}) {
    const full = `${w}x${h}|${key}`;
    let e = this.live.get(full);
    if (e) { if (pass > e.pass) e.pass = pass; return e; }
    this.sweep(pass);
    const bk = `${w}x${h}${o.noMip ? "n" : ""}`;
    let b = this.buckets.get(bk);
    if (!b) this.buckets.set(bk, (b = []));
    let best = null;
    for (const x of b) if (x.pass < pass - this.keep && (!best || x.pass < best.pass)) best = x;
    if (best) { if (best.key) this.live.delete(best.key); e = best; }
    else { e = makeEntry(w, h, o.noMip); b.push(e); this.created++; }
    e.key = full; e.pass = pass;
    const g = e.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(k, 0, 0, k, 0, 0);
    let info = null;
    try { info = draw(new Pen(g)) ?? null; }
    finally { g.setTransform(1, 0, 0, 1, 0, 0); }
    e.info = info;
    e.tex.needsUpdate = true;
    this.draws++;
    this.live.set(full, e);
    return e;
  }
  /** release entries idle for more than `idle` passes (texture disposed, canvas emptied); entries idle for more than
   *  `gpuIdle` passes keep their canvas but give back the GPU copy (three.js uploads it again if the drawing returns).
   *  Without the GPU release a 2K bridge-keeper worker held ~130 card textures (~600 MB of VRAM with mipmaps). */
  sweep(pass) {
    if (pass - this.lastSweep < this.sweepEvery) return;
    this.lastSweep = pass;
    for (const [bk, b] of this.buckets) {
      const keepList = [];
      for (const e of b) {
        if (e.pass < pass - (e.w * e.h * 4 >= this.bigBytes ? this.bigIdle : this.idle)) {
          if (e.key && this.live.get(e.key) === e) this.live.delete(e.key);
          e.tex.dispose(); e.cv.width = e.cv.height = 0; this.released++;
        } else {
          if (e.pass < pass - this.gpuIdle) e.tex.dispose();
          keepList.push(e);
        }
      }
      if (keepList.length) this.buckets.set(bk, keepList); else this.buckets.delete(bk);
    }
  }
  stats() {
    let entries = 0, bytes = 0;
    for (const b of this.buckets.values()) for (const e of b) { entries++; bytes += e.w * e.h * 4; }
    return { entries, live: this.live.size, mb: +(bytes / 1048576).toFixed(1), draws: this.draws, created: this.created, released: this.released };
  }
}

// ---------------- render passes ----------------
const PASSES = new WeakMap();
let passN = 0;
/** one render pass = one env object (stage.js builds a fresh env per Take.update); a missing env is its own pass */
export function passOf(env) {
  if (!env || typeof env !== "object") return ++passN;
  let p = PASSES.get(env);
  if (!p) { p = ++passN; PASSES.set(env, p); }
  return p;
}
/** the default sun when a take has none (CAS SUN): high, upper right of a camera looking down -z */
export const FALLBACK_SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const FRAMES = new WeakMap();
/** per-pass camera data shared by every card of the pass: camera position / axes / quaternion, frustum, fov, px,
 *  light preset name, sun direction (or null), canvas light angle */
export function frameOf(env) {
  const pass = passOf(env);
  let F = env && typeof env === "object" ? FRAMES.get(env) : null;
  if (F && F.pass === pass) return F;
  const cam = env && env.camera;
  if (!cam) throw new Error("cast: update(st, env) needs env.camera (stage.js passes { camera, sunDir, px, t, light })");
  cam.updateMatrixWorld();
  const camPos = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
  const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).normalize().negate();
  const camQ = new THREE.Quaternion(); cam.getWorldQuaternion(camQ);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const L = env.light || null;
  const sun = env.sunDir && env.sunDir.lengthSq && env.sunDir.lengthSq() > 1e-8 ? env.sunDir.clone().normalize() : null;
  F = {
    pass, cam, camPos, right, fwd, camQ, frustum, fov: cam.fov || 35, px: env.px || 1, t: env.t ?? 0,
    lightName: (L && L.name) || "day", actorShadow: !!(L && L.actorShadow), windowK: (L && L.windowK) || 0,
    sun, light: light2D(sun || FALLBACK_SUN, right),
  };
  if (env && typeof env === "object") FRAMES.set(env, F);
  return F;
}

// ---------------- card meshes ----------------
/** the 600 x 1000 design card, soles (design y 975) at the origin: design y maps to (975 - y) * SU */
export const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const QUAD = new THREE.PlaneGeometry(1, 1);
const setPx = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };

/** lit flat character card: cardShade() material, receives shadows (dims to the bright floor only), casts its
 *  silhouette when castShadow is set (golden). Drawn after the contact blobs (renderOrder 1), NOINK layer. */
export class Card {
  constructor(geo = BODY) {
    const blank = blankTex();
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (CAS POST)
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    // rim width is in output pixels: tell the card shader the render height (1920 = the 1080 x 1920 frame)
    this.mesh.onBeforeRender = setPx;
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    this.mesh.name = "toonCard";
  }
  bind(tex) { if (this.mat.map !== tex) { this.mat.map = tex; this.dmat.map = tex; } }
  dispose() { this.mat.dispose(); this.dmat.dispose(); if (this.mesh.parent) this.mesh.parent.remove(this.mesh); }
}

/** ground blobs are pulled BLOB_PULL metres toward the camera along the view ray: same place on screen, but they still
 *  pass the depth test when the feet stand a few cm inside a path slab, a kerb or a rug (storyboards put actors at
 *  y 0 on 6 cm cobble boxes); a multiply blob hidden by them left the characters floating. */
export const BLOB_PULL = { value: 0.25 };
function pulled(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPull = BLOB_PULL;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uPull;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n{ float l = length( mvPosition.xyz ); mvPosition.xyz *= max( 0.0, 1.0 - uPull / max( l, 1e-3 ) ); gl_Position = projectionMatrix * mvPosition; }");
  };
  m.customProgramCacheKey = () => "blobPull1";
  return m;
}

/** unlit effect card (1 x 1 quad, scale = size): 'hard' cut-out (ink drawings), 'soft' see-through (dust, mist) or
 *  'blob' (multiplies what is already drawn: ground shadows; drawn after the ground, before the cards) */
export class FxMesh {
  constructor() {
    const blank = blankTex();
    this.hard = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.hard.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = pulled(blobMaterial(blank));
    this.mesh = new THREE.Mesh(QUAD, this.hard);
    this.mesh.visible = false; this.mesh.layers.set(NOINK); this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.name = "toonFx";
    this.mode = "hard";
  }
  use(mode, tex) {
    const m = mode === "blob" ? this.blob : mode === "soft" ? this.soft : this.hard;
    if (m.map !== tex) m.map = tex;
    if (this.mesh.material !== m) this.mesh.material = m;
    this.mesh.renderOrder = mode === "blob" ? 0.5 : mode === "soft" ? 3 : 0;
    this.mode = mode;
  }
  dispose() { this.hard.dispose(); this.soft.dispose(); this.blob.dispose(); if (this.mesh.parent) this.mesh.parent.remove(this.mesh); }
}

// ---------------- drawing resolution ----------------
/** [canvas w, h, scale from the 600 x 1000 design]. The CAS rows (1800 x 3000, 1080 x 1800, 480 x 800, 240 x 400:
 *  cast.ts tier(), distance < 3.2 m, < 6.5, < 16, beyond at 1440 x 2560, fov ~40) plus merge rows: 3000 x 5000 for
 *  face close-ups nearer than CAS ever shot, and 1440 x 2400 / 720 x 1200 between the CAS steps. */
export const TIERS = [[3000, 5000, 5.0], [1800, 3000, 3.0], [1440, 2400, 2.4], [1080, 1800, 1.8], [720, 1200, 1.2], [480, 800, 0.8], [240, 400, 0.4]];
const CAS_ROW = [1, 3, 5, 6];            // TIERS index of the CAS rows, nearest first
const TIER_D = [3.2, 6.5, 16];
const TAN_REF = Math.tan((38 * Math.PI) / 360), PX_REF = 2560 / 1920;
/** canvas texels per screen pixel a card gets at least (1 = the drawing is never magnified on screen) */
export const TEX_MIN = 1.0;
/** tier index for a card `depth` metres in front of the camera, k = card scale (1 = the CAS 2.16 m design card),
 *  fov in degrees, px = render height / 1920. Two rules, the larger canvas wins:
 *   - CAS: the CAS distance step, with the distance scaled to the CAS reference (1440 x 2560, fov 38, k 1);
 *   - sharpness: the canvas height is at least TEX_MIN x the card's height on screen. The CAS steps magnified a
 *     card up to 1.5x just past each step (a 2.16 m card at 6.6 m is 1230 px tall at 1440 x 2560 on an 800 px
 *     canvas): soft ink lines on mid-distance characters, which the merge's 1080 previews made worse. */
export function tierFor(depth, k = 1, fov = 38, px = PX_REF) {
  const d = Math.max(0.05, depth), kk = Math.max(1e-3, k), tn = Math.tan((Math.min(170, Math.max(1, fov)) * Math.PI) / 360), p = Math.max(0.05, px);
  const dEq = (d / kk) * (tn / TAN_REF) * (PX_REF / p);
  let c = 0;
  while (c < TIER_D.length && dEq >= TIER_D[c]) c++;
  let i = dEq < 1.6 ? 0 : CAS_ROW[c];
  const cardPx = (1000 * SU * kk * 1920 * p) / (2 * d * tn);           // the card's height on screen
  let n = TIERS.length - 1;
  while (n > 0 && TIERS[n][1] < TEX_MIN * cardPx) n--;
  return Math.min(i, n);
}

// ---------------- light ----------------
/** canvas angle the sun comes FROM on an upright card facing the camera (y down), in 45-degree steps (small
 *  texture cache). sun = world direction TOWARD the sun, right = camera right axis; mirror flips it (CAS light2D). */
export function light2D(sun, right, mirror = false) {
  const s = sun || FALLBACK_SUN;
  const sx = (s.x * right.x + s.y * right.y + s.z * right.z) * (mirror ? -1 : 1), sy = -s.y;
  const a = Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
  return a <= -Math.PI + 1e-9 ? Math.PI : a;   // -180 and 180 are the same angle: one key
}

/** front / side view and mirroring for someone at (x, z) walking along (dx, dz) (world), camera at camPos with right
 *  axis `right` (CAS viewOf). side = not walking toward the camera; mirror = walking toward screen left;
 *  fs = foreshortening of the walk on screen (0.05 steps). */
export function viewOf(camPos, right, x, z, dx, dz) {
  const tx = camPos.x - x, tz = camPos.z - z, tl = Math.hypot(tx, tz) || 1, dl = Math.hypot(dx, dz) || 1;
  const c = (tx * dx + tz * dz) / (tl * dl);
  return { side: c < 0.57, mirror: dx * right.x + dz * right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20, c,
    lateral: (dx * right.x + dz * right.z) / dl };
}

// ---------------- blinks ----------------
/** reference expression and action changes land 0-3 f before the word onset */
export const LEAD = 2 / FPS;
/** eyelid per frame of a blink: half, shut, shut, half */
export const LID = [0.5, 1, 1, 0.5];
/** the first frame f whose time f / FPS has reached ts: the frame on which a key at ts becomes visible (stage.js
 *  applies a key when k.t <= t, t = f / FPS). Exact against that comparison, not just ceil(ts * FPS). */
export function swapFrame(ts) {
  let f = Math.ceil(ts * FPS - 1e-6);
  if (!Number.isFinite(f)) return NaN;
  while (f / FPS < ts) f++;
  while ((f - 1) / FPS >= ts) f--;
  return f;
}
/** eyelid 0 open .. 1 shut at time t for a character seed (integer-ish). CAS: gaps 0.5-2.3 s, 4-frame blinks; an
 *  optional list of expression-swap times adds a blink across each swap: half / shut on the two frames before the
 *  swap frame, shut / half from it, so the old face's last frame and the new face's first frame are both shut.
 *  (CAS lidAt keyed the blink on ts - LEAD because its faces changed LEAD early; stage.js changes them at the key
 *  time, so the blink is keyed on the frame where the change becomes visible.) */
export function blinkAt(t, seed = 0, swaps = null) {
  const f = Math.round(t * FPS), i = Number(seed) || 0;
  if (swaps) for (const ts of swaps) { const k = f - swapFrame(ts) + 2; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 20000; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13)); // next blink 0.5-2.3 s later
  }
  return 0;
}

// ---------------- ground shadows ----------------
/** contact pool colour (linear multiplier) per light preset. day / golden = CAS; night navy, overcast grey-blue (wider,
 *  the only shadow under a soft sky), interior rose-plum (the room's shade colour). */
export const CONTACT = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33], night: [0.3, 0.32, 0.52], overcast: [0.27, 0.28, 0.37], interior: [0.27, 0.23, 0.29] };
/** contact pool size factor per preset */
export const CONTACT_SIZE = { day: 1, golden: 1, night: 1.05, overcast: 1.3, interior: 1.15 };
/** tail shadow colour: only where the cards cast no real shadow and the light is a hard sun / moon. day = CAS; night =
 *  a fainter moon shadow. golden has real card shadows; overcast and interior light is too soft for a tail. */
export const TAIL = { day: [0.42, 0.44, 0.62], night: [0.6, 0.63, 0.82] };
const toSrgb = (v) => { const c = clamp(v, 0, 1); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
/** linear multiplier c at strength k (0 = no change) -> sRGB hex for the blob canvases */
export const hexOf = (c, k = 1) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");

/**
 * The ground pieces under one standing character (CAS blob(), review rounds 2-4): a TIGHT contact pool right under
 * the feet so nobody floats, plus (no real card shadow + a hard sun) a lighter soft tail stretched AWAY from the sun,
 * length ~1.6 m / tan(sun elevation), capped. sc = size (1 = adult), k = strength 0..1, rot0 = yaw used when there is
 * no sun. Returns [{ key, cw, ch, draw, dx, dz, dy, w, h, rot }] with offsets from the feet in world metres.
 */
export function groundShadows(name, sun, { sc = 1, k = 1, castsReal = false, rot0 = 0 } = {}) {
  const out = [];
  if (k <= 0.01) return out;
  let ox = 0, oz = 0, rot = rot0;
  const hl = sun ? Math.hypot(sun.x, sun.z) : 0;
  if (sun && hl > 1e-4) { ox = -sun.x / hl; oz = -sun.z / hl; rot = Math.atan2(-ox, -oz); }
  const tail = TAIL[name];
  if (tail && sun && sun.y > 0.02 && !castsReal) {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, sun.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h; // feet at v = .2
    const tc = hexOf(tail, k);
    out.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), dx: ox * c, dz: oz * c, dy: 0.018, w: 0.72 * sc, h, rot });
  }
  const cc = hexOf(CONTACT[name] || CONTACT.day, k), cs = CONTACT_SIZE[name] ?? 1;
  out.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), dx: ox * 0.03 * sc, dz: oz * 0.03 * sc, dy: 0.022,
    w: 0.52 * sc * cs, h: 0.4 * sc * cs, rot });
  return out;
}
