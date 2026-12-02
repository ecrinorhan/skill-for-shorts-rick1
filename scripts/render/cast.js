// cast.js — the characters and 2D effects of stage.js.
// LOGIC (fact-story-shorts): the pose vocabulary (POSES: limb angles in degrees, 0 = hanging, +90 = the way the
// character faces, F = the limb nearer the camera), the expression names (EXPR), the gaits (walk, march, shuffle,
// run), blendPose. LOOK (cartoon-3d-short): every character is drawn by cas/toon.js (bean heads, thick-thin plum ink,
// shaded torsos, dot hands) on a lit card from cas/cards.js that yaws to the camera, takes the scene light, gets a
// contact shadow (and a day tail shadow), blinks on the CAS timing and picks its drawing resolution from its size on
// screen. Effects (tk.fx) are the CAS 2D effect drawings on unlit cards.
//
//   POSES, EXPR, gait(name, phase, seed), blendPose(a, b, u), blinkAt(t, seed, swaps?)
//   new ToonActor({ look, height, seed, castShadow, tint, contact }) .object3d .update(st, env) .dispose()
//   new ToonCrowd({ looks, n, variants, height, castShadow, tint, contact }) .object3d .update(stFn, posFn, env)
//   new FxCard(kind, { t, p, size, life, rot, c, seed }) .object3d .update(t, env)
// st: { pose (object | POSES name), exprName | expr, facing 'left'|'right'|'front' (or -1 | 0 | 1), blink 0..1,
//       item, itemK, gaze [x, y] | null, walk null | { gait, phase, step (m), dir [dx, dz] }, roll (deg), stretch,
//       talk, view 'front'|'side' (optional override), mode (CAS body mode), plant (false = legs dangle), lift (m) }
// env: { camera, sunDir (world dir toward the sun) | null, px (render height / 1920), t, light (cas/env.js LightState) }
import * as THREE from 'three';
import { drawToon, toonInfo, outfitOf, colourOr, FACE_NAMES, ITEMS, fxBurst, fxSplash, fxPuff, fxStars, fxCreak, fxRing, fxNote, fxPlank, fxDrum, fxSign, fxCloud } from './cas/toon.js';
import { SU, Pool, Card, FxMesh, TIERS, tierFor, viewOf, blinkAt as casBlinkAt, groundShadows, frameOf, warnOnce, hh, q } from './cas/cards.js';
import { lampHaloMat } from './cas/env.js';
import { NOINK } from './cas/ink.js';

const TAU = Math.PI * 2;
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ------------------------------------------------------------------ vocabulary (fact-story-shorts)
// Limb angles in degrees from "hanging straight down"; +90 points forward (the way the character faces).
// a = [shoulder, elbow bend], l = [hip, knee bend]. F = the limb nearer the camera, B = the far one.
// salute and cower are re-aimed for the cartoon-3d-short body (the hand reaches the brow / the forearms cover the
// face); the rest are the fact-story-shorts values. sit keeps its rein-holding arms; a rider or a swing passes
// st.plant = false so the actor sits at standing hip height instead of on the floor.
const POSE_TABLE = {
  stand: { aF: [12, 8], aB: [-12, 8], lF: [5, 0], lB: [-5, 0], lean: 0, head: 0 },
  hips: { aF: [38, -105], aB: [-38, 105], lF: [8, 0], lB: [-8, 0], lean: 0, head: 0 },
  point: { aF: [86, 0], aB: [-14, 8], lF: [8, 0], lB: [-8, 0], lean: 3, head: 0 },
  pointUp: { aF: [140, 0], aB: [-14, 8], lF: [6, 0], lB: [-6, 0], lean: 0, head: -4 },
  pointDown: { aF: [48, 0], aB: [-14, 8], lF: [8, 0], lB: [-8, 0], lean: 6, head: 6 },
  armsUp: { aF: [158, 10], aB: [-158, -10], lF: [8, 0], lB: [-8, 0], lean: 0, head: -5 },
  shrug: { aF: [62, -75], aB: [-62, 75], lF: [6, 0], lB: [-6, 0], lean: 0, head: 6 },
  hold: { aF: [48, -68], aB: [34, -58], lF: [6, 0], lB: [-6, 0], lean: 2, head: 0 },
  carry: { aF: [62, -22], aB: [-10, 8], lF: [6, 0], lB: [-6, 0], lean: 0, head: 0 },
  push: { aF: [84, -8], aB: [74, -8], lF: [22, 0], lB: [-24, 0], lean: 12, head: 0 },
  windup: { aF: [-150, -30], aB: [40, 20], lF: [18, 0], lB: [-20, 0], lean: -10, head: -4 },
  throwEnd: { aF: [70, 0], aB: [-40, 20], lF: [24, 0], lB: [-22, 0], lean: 14, head: 4 },
  cower: { aF: [130, 90], aB: [-130, -90], lF: [10, 20], lB: [-10, 20], lean: -6, head: 8 },
  salute: { aF: [150, 70], aB: [-8, 4], lF: [3, 0], lB: [-3, 0], lean: 0, head: 0 },
  sit: { aF: [130, -30], aB: [120, -30], lF: [84, 84], lB: [76, 84], lean: -4, head: 0 },
  laugh: { aF: [40, -100], aB: [-40, 100], lF: [8, 0], lB: [-8, 0], lean: -8, head: -12 },
  stop: { aF: [96, 62], aB: [-12, 8], lF: [10, 0], lB: [-10, 0], lean: -2, head: 0 },
  lean: { aF: [20, 30], aB: [-30, 20], lF: [14, 0], lB: [-2, 0], lean: 10, head: 4 },
};
for (const p of Object.values(POSE_TABLE)) Object.freeze(p);
const P0 = POSE_TABLE.stand;
const PROBE_KEYS = new Set(['toJSON', 'then', 'constructor', 'prototype', 'length', 'nodeType', 'tagName', 'asymmetricMatch', '$$typeof', 'inspect']);
/** POSES[name]; an unknown name reads as undefined (stage.js falls back to stand) and warns once */
export const POSES = new Proxy(POSE_TABLE, {
  get(o, k) {
    if (typeof k === 'string' && !(k in o) && !PROBE_KEYS.has(k) && !k.startsWith('@@') && !k.startsWith('__'))
      warnOnce(`cast.js: unknown pose "${k}" - drawing "stand" instead (poses: ${Object.keys(POSE_TABLE).join(', ')})`);
    return o[k];
  },
});

// Expression names: the fact-story-shorts set and the cartoon-3d-short faces, all drawn in the CAS face language
// (cas/toon.js FACE). The values keep the fact-story-shorts fields { eyes, brow, mouth } for old code; `name` is what
// the drawing uses.
const RICK_EXPR = {
  neutral: { eyes: 'open', brow: 0, mouth: 'flat' },
  smug: { eyes: 'half', brow: -6, mouth: 'smirk' },
  happy: { eyes: 'open', brow: 6, mouth: 'smile' },
  grin: { eyes: 'arc', brow: 8, mouth: 'grin' },
  angry: { eyes: 'open', brow: -22, mouth: 'frown' },
  shout: { eyes: 'open', brow: -22, mouth: 'open' },
  shock: { eyes: 'wide', brow: 16, mouth: 'o' },
  worried: { eyes: 'open', brow: 18, mouth: 'frown' },
  bored: { eyes: 'half', brow: 0, mouth: 'flat' },
  determined: { eyes: 'open', brow: -14, mouth: 'flat' },
  laugh: { eyes: 'arc', brow: 10, mouth: 'grin' },
  dizzy: { eyes: 'wide', brow: 10, mouth: 'wavy' },
  // cartoon-3d-short faces (nearest fact-story-shorts description)
  stern: { eyes: 'open', brow: -10, mouth: 'frown' },
  whistle: { eyes: 'closed', brow: 6, mouth: 'o' },
  nervous: { eyes: 'open', brow: 14, mouth: 'wavy' },
  relief: { eyes: 'arc', brow: 8, mouth: 'smile' },
  relief_open: { eyes: 'arc', brow: 8, mouth: 'grin' },
  dazed: { eyes: 'wide', brow: 10, mouth: 'wavy' },
  pained: { eyes: 'closed', brow: 14, mouth: 'frown' },
  smile: { eyes: 'open', brow: 4, mouth: 'smile' },
  smile_closed: { eyes: 'arc', brow: 4, mouth: 'smile' },
  lick: { eyes: 'open', brow: 4, mouth: 'open' },
};
export const EXPR = Object.freeze(Object.fromEntries(FACE_NAMES.map((n) => [n, Object.freeze({ name: n, ...(RICK_EXPR[n] || RICK_EXPR.neutral) })])));
const FACES = new Set(FACE_NAMES);

const GAITS = new Set(['walk', 'march', 'shuffle', 'run']);
/** fact-story-shorts gait pose at `ph` cycles (one cycle = two steps; the near leg is furthest forward at .25) */
export function gait(name, ph, seed = 0) {
  if (!GAITS.has(name)) warnOnce(`cast.js: unknown gait "${name}" - using "walk" (gaits: walk, march, shuffle, run)`);
  ph = Number.isFinite(ph) ? ph : 0;
  const s = Math.sin(TAU * ph), c = Math.cos(TAU * ph);
  if (name === 'march') {
    return { aF: [-38 * s, 4], aB: [38 * s, 4], lF: [s > 0 ? 46 * s : 14 * s, s > 0 ? 52 * s : 0], lB: [s < 0 ? -46 * s : -14 * s, s < 0 ? -52 * s : 0], lean: 0, head: 0, bob: 9 * Math.abs(c) };
  }
  if (name === 'shuffle') {
    const w = Math.sin(TAU * (ph * 0.61 + seed)), w2 = Math.sin(TAU * (ph * 1.37 + seed * 3.1));
    return { aF: [24 + 22 * w, 26 + 20 * w2], aB: [-20 + 22 * w2, 30], lF: [12 * s, 14 * Math.max(0, c)], lB: [-12 * s, 14 * Math.max(0, -c)], lean: 7 * w, head: 6 * w2, bob: 4 * Math.abs(c) };
  }
  if (name === 'run') {
    return { aF: [-55 * s, 70], aB: [55 * s, 70], lF: [48 * s, 60 * Math.max(0, -c)], lB: [-48 * s, 60 * Math.max(0, c)], lean: 14, head: 0, bob: 12 * Math.abs(c) };
  }
  return { aF: [-26 * s, 14], aB: [26 * s, 14], lF: [26 * s, 30 * Math.max(0, -c)], lB: [-26 * s, 30 * Math.max(0, c)], lean: 2, head: 0, bob: 6 * Math.abs(c) };
}

/** pose a -> b at u (limb angles, lean, head, bob); missing limbs read as stand */
export function blendPose(a, b, u) {
  a = a || P0; b = b || P0;
  const o = {};
  for (const k of ['aF', 'aB', 'lF', 'lB']) { const x = a[k] || P0[k], y = b[k] || P0[k]; o[k] = [lerp(x[0], y[0], u), lerp(x[1], y[1], u)]; }
  o.lean = lerp(a.lean || 0, b.lean || 0, u);
  o.head = lerp(a.head || 0, b.head || 0, u);
  o.bob = lerp(a.bob || 0, b.bob || 0, u);
  return o;
}

/** eyelid 0 open .. 1 shut (CAS timing: gaps 0.5-2.3 s, a 4-frame blink half / shut / shut / half). swaps = optional
 *  expression-change times: a blink across each one hides the swap. */
export const blinkAt = (t, seed = 0, swaps = null) => casBlinkAt(t, seed, swaps);

// ------------------------------------------------------------------ shared drawing helpers
/** every card of every take shares one canvas pool (identical drawings share one canvas) */
export const pool = new Pool();
const LOOKKEYS = new WeakMap();
let lookN = 0;
const lookKey = (o) => { let k = LOOKKEYS.get(o); if (!k) { k = `L${++lookN}`; LOOKKEYS.set(o, k); } return k; };
const FIGS = new Map();
/** design units from the soles to the top of the head (hat not counted) of this outfit / head seed, standing */
function figUnits(outfit, okey, seed) {
  const key = `${okey}|${seed}`;
  let u = FIGS.get(key);
  if (u == null) { const inf = toonInfo(outfit, { view: 'front', facing: 0, pose: P0, seed }); u = Math.max(200, 975 - inf.crown); FIGS.set(key, u); }
  return u;
}
/** a cast look -> { outfit, okey, seed, k (card scale: `height` metres from the soles to the top of the head) } */
function lookOf(look, seed, height) {
  const outfit = outfitOf(look), okey = lookKey(outfit), h = Number.isFinite(height) && height > 0 ? height : 1.7;
  return { outfit, okey, seed, height: h, k: h / (figUnits(outfit, okey, seed) * SU) };
}

const poseOf = (p) => {
  if (typeof p === 'string') return POSES[p] || P0;
  return p && typeof p === 'object' ? p : P0;
};
const qa = (a, d) => (Array.isArray(a) && Number.isFinite(a[0]) && Number.isFinite(a[1]) ? [q(a[0], 2), q(a[1], 2)] : d);
const qn = (v, n) => (Number.isFinite(+v) ? q(+v, n) : 0);
/** the pose as drawn: quantised to 0.5 degree (the drawing is a function of its key only) */
const qPose = (p) => ({ aF: qa(p.aF, P0.aF), aB: qa(p.aB, P0.aB), lF: qa(p.lF, P0.lF), lB: qa(p.lB, P0.lB), lean: qn(p.lean, 2), head: qn(p.head, 2), bob: qn(p.bob, 2) });
function faceOf(st) {
  let n = st.exprName ?? (typeof st.expr === 'string' ? st.expr : st.expr && st.expr.name) ?? 'neutral';
  if (!FACES.has(n)) { warnOnce(`cast.js: unknown expression "${n}" - drawing "neutral" (expressions: ${FACE_NAMES.join(', ')})`); n = 'neutral'; }
  return n;
}
function itemOf(it) {
  if (it == null || it === '' || it === false || it === 'none') return null;
  if (ITEMS.includes(it)) return it;
  warnOnce(`cast.js: unknown item "${it}" - drawing none (items: ${ITEMS.join(', ')})`);
  return null;
}
const faceNum = (f) => (f === 'left' ? -1 : f === 'right' ? 1 : f === 'front' ? 0 : Number.isFinite(f) ? Math.sign(f) : 0);
const qPhase = (ph) => { const x = ((((Number(ph) || 0) % 1) + 1) % 1); const r = q(x, 120); return r >= 1 ? 0 : r; };
const GAIT_OF = (g) => (GAITS.has(g) ? g : 'walk');

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** view, facing and walk legs of one figure at world position wp walking along dirW (world, or null) */
function planOf(st, look, wp, dirW, F) {
  const walk = st.walk && st.walk.gait ? st.walk : null;
  const moving = !!(walk && dirW && dirW.lengthSq() > 1e-10);
  let view = 'front', facing = faceNum(st.facing), w = null;
  if (moving) {
    const v = viewOf(F.camPos, F.right, wp.x, wp.z, dirW.x, dirW.z);
    const gname = GAIT_OF(walk.gait), phase = qPhase(walk.phase);
    if (v.side) {
      // the stance foot keeps pace with the ground: `step` metres per step, foreshortened by the view (walking away
      // from the lens keeps a little stride so the legs still read)
      const step = Number.isFinite(walk.step) && walk.step > 0 ? walk.step : 0.62;
      view = 'side'; facing = v.mirror ? -1 : 1;
      w = { gait: gname, phase, stride: Math.round((step / (SU * look.k)) * Math.max(0.4, v.fs) / 2) * 2 };
    } else {
      facing = Math.abs(v.lateral) > 0.35 ? Math.sign(v.lateral) : 0;
      w = { gait: gname, phase };
    }
  }
  if (st.view === 'side' || st.view === 'front') {
    view = st.view;
    if (view === 'side' && facing === 0) facing = 1;
  }
  return { view, facing, walk: w };
}

/** the drawn state and its key (pure function of the quantised fields) */
function specOf(st, look, plan, F) {
  const pose = qPose(poseOf(st.pose));
  const item = itemOf(st.item);
  const blink = st.blink === true ? 1 : Number.isFinite(+st.blink) ? q(clamp(+st.blink, 0, 1), 4) : 0;
  const gz = Array.isArray(st.gaze) && Number.isFinite(st.gaze[0]) ? [q(clamp(st.gaze[0], -1.5, 1.5), 20), q(clamp(+st.gaze[1] || 0, -1.5, 1.5), 20)] : null;
  const dst = { view: plan.view, facing: plan.facing, pose, expr: faceOf(st), blink, light: q(F.light, 1000), seed: look.seed, item };
  if (item === 'hammer') dst.itemK = q(clamp(+st.itemK || 0, 0, 1), 30);
  if (gz) dst.gaze = gz;
  if (plan.walk) dst.walk = plan.walk;
  if (st.mode) dst.mode = String(st.mode);
  if (st.talk) dst.talk = q(clamp(+st.talk || 0, 0, 1), 10);
  if (st.plant === false) dst.plant = false;
  return { key: `${look.okey}|${JSON.stringify(dst)}`, dst };
}

/** draw (or reuse) the drawing at tier `ti`; a drawing that throws falls back to a plain standing figure */
function drawingFor(look, spec, ti, F) {
  const [w, h, k] = TIERS[ti];
  try {
    return pool.get(spec.key, w, h, k, (pen) => drawToon(pen, look.outfit, spec.dst), F.pass);
  } catch (err) {
    warnOnce(`cast.js: drawing failed (${err && err.message}) for ${JSON.stringify(spec.dst).slice(0, 300)} - drawing a standing figure`);
    const safe = { view: 'front', facing: spec.dst.facing === 0 ? 0 : spec.dst.facing, pose: P0, expr: 'neutral', blink: 0, light: spec.dst.light, seed: spec.dst.seed, item: null };
    return pool.get(`${look.okey}|safe|${JSON.stringify(safe)}`, w, h, k, (pen) => drawToon(pen, look.outfit, safe), F.pass);
  }
}

/** one drawn figure: card + ground blobs (+ lantern glow) as children of `parent` */
class Figure {
  constructor(parent, { castShadow = true, contact = true } = {}) {
    this.parent = parent; this.castShadow = castShadow !== false; this.contact = contact !== false;
    this.card = new Card(); parent.add(this.card.mesh);
    this.blobs = []; this.glow = null; this.lamp = null; this.info = null; this.key = null;
  }
  hide() {
    this.card.mesh.visible = false;
    for (const b of this.blobs) b.mesh.visible = false;
    if (this.glow) this.glow.visible = false;
    if (this.lamp) this.lamp.intensity = 0;
  }
  dispose() {
    this.card.dispose();
    for (const b of this.blobs) b.dispose();
    if (this.glow && this.glow.parent) this.glow.parent.remove(this.glow);
    if (this.lamp) { if (this.lamp.parent) this.lamp.parent.remove(this.lamp); this.lamp.dispose(); }
  }
}

/** tier of a card that is off screen and only casts its shadow (the shadow map needs no more) */
const OFF_TIER = TIERS.length - 1;
const _box = new THREE.Box3(), _c = new THREE.Vector3();
/**
 * depth along the view axis of the figure's middle, and whether its card can be on screen: the camera-facing quad
 * (0.6 H x H, x1.3 for roll, stretch and bob) must reach past the near plane and touch the frustum. A bounding sphere
 * let cards just behind the camera or beside it count as visible, and their tier (from a depth near 0) was the
 * 3000 x 5000 close-up canvas: 60 MB each, for nothing on screen.
 */
function sight(look, wp, F) {
  const H = 1000 * SU * look.k;
  _c.copy(wp).addScaledVector(UP, 0.5 * H);
  const depth = _v2.copy(_c).sub(F.camPos).dot(F.fwd);
  const dx = F.camPos.x - _c.x, dz = F.camPos.z - _c.z, l = Math.hypot(dx, dz);
  const hw = 0.39 * H, hy = 0.65 * H;
  const rx = l > 1e-4 ? (dz / l) * hw : F.right.x * hw, rz = l > 1e-4 ? (-dx / l) * hw : F.right.z * hw;
  const near = (F.cam && F.cam.near) || 0.05;
  _box.makeEmpty();
  let front = false;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    _v.set(_c.x + sx * rx, _c.y + sy * hy, _c.z + sx * rz);
    _box.expandByPoint(_v);
    if (_v.sub(F.camPos).dot(F.fwd) > near) front = true;
  }
  return { depth, visible: front && F.frustum.intersectsBox(_box) };
}

/**
 * Place one figure for this pass: bind the drawing, yaw the card to the camera in world space (roll + stretch on top),
 * lay the ground blobs, light a lantern. pw = { inv, q, s } of the parent's world matrix, lp = position in the parent,
 * wp = world position of the soles.
 */
function placeFigure(fig, look, entry, st, plan, lp, wp, pw, F) {
  const card = fig.card, mesh = card.mesh, k = look.k;
  card.bind(entry.tex);
  fig.info = entry.info; fig.key = entry.key;
  mesh.visible = true;
  const castsReal = fig.castShadow && F.actorShadow;
  mesh.castShadow = castsReal;
  // world rotation: yaw toward the camera about world up, then roll about the card normal
  const yaw = Math.atan2(F.camPos.x - wp.x, F.camPos.z - wp.z);
  const roll = THREE.MathUtils.degToRad(Number.isFinite(+st.roll) ? +st.roll : 0);
  _e.set(0, yaw, roll, 'YXZ');
  const wq = new THREE.Quaternion().setFromEuler(_e);
  mesh.position.copy(lp);
  mesh.quaternion.copy(pw.qi).multiply(wq);
  const s = Number.isFinite(+st.stretch) && +st.stretch > 0 ? +st.stretch : 1, ps = pw.s;
  const kx = k / Math.sqrt(s), ky = k * s;
  mesh.scale.set(kx / ps, ky / ps, k / ps);
  // ---- ground: contact pool (+ day tail) under feet that touch the soles line
  const info = entry.info || {};
  const feet = Array.isArray(info.feet) ? info.feet.filter(Boolean) : [];
  const low = feet.length ? Math.max(...feet.map((f) => f[1])) : 975;
  const seated = (info.sitK || 0) > 0.5;
  const drawnLift = Math.max(0, 975 - low - 6) * SU * ky;       // a pose that leaves the ground (jump, dangling legs)
  const lift = Math.max(0, Number.isFinite(+st.lift) ? +st.lift : 0) + drawnLift;
  let strength = fig.contact && st.mode !== 'fall' && st.contact !== false ? 1 - 0.75 * clamp(lift / 0.45, 0, 1) : 0;
  if (lift > 0.9) strength = 0;
  const sc = (look.height / 1.7) * (seated ? 1.05 : 1);
  const pieces = strength > 0.01 ? groundShadows(F.lightName, F.sun, { sc, k: strength * (seated ? 0.85 : 1), castsReal, rot0: yaw }) : [];
  while (fig.blobs.length < pieces.length) { const b = new FxMesh(); fig.parent.add(b.mesh); fig.blobs.push(b); }
  for (let i = 0; i < fig.blobs.length; i++) {
    const b = fig.blobs[i], pc = pieces[i];
    if (!pc) { b.mesh.visible = false; continue; }
    const e = pool.get(pc.key, pc.cw, pc.ch, 1, pc.draw, F.pass, { noMip: true });
    b.use('blob', e.tex);
    b.mesh.visible = true;
    _v.set(wp.x + pc.dx, wp.y - lift + pc.dy, wp.z + pc.dz).applyMatrix4(pw.inv);
    b.mesh.position.copy(_v);
    _e.set(-Math.PI / 2, 0, pc.rot, 'XYZ');
    b.mesh.quaternion.copy(pw.qi).multiply(_q.setFromEuler(_e));
    b.mesh.scale.set(pc.w / ps, pc.h / ps, 1);
  }
  // ---- a carried lantern glows: a warm halo on the glass (x the preset's window glow: off by day, blooms at night)
  //      and a small warm light that lights the ground around the bearer
  const gl = info.glow;
  if (gl) {
    if (!fig.glow) {
      fig.glow = new THREE.Sprite(lampHaloMat()); fig.glow.layers.set(NOINK); fig.glow.renderOrder = 5; fig.glow.name = 'toonLanternHalo';
      fig.parent.add(fig.glow);
    }
    _v.set((gl[0] - 300) * SU * kx, (975 - gl[1]) * SU * ky, 0).applyQuaternion(wq).add(wp);
    _v2.copy(F.camPos).sub(_v).normalize();
    const gp = _v.clone().addScaledVector(_v2, 0.04);
    fig.glow.position.copy(gp).applyMatrix4(pw.inv);
    const d = 0.75 * k / ps;
    fig.glow.scale.set(d, d, 1);
    fig.glow.visible = true;
    const li = 6 * F.windowK * k;
    if (!fig.lamp && li > 0) {
      fig.lamp = new THREE.PointLight('#ffc46a', 0, 6, 2); fig.lamp.castShadow = false; fig.lamp.name = 'toonLanternLight';
      fig.parent.add(fig.lamp);
    }
    if (fig.lamp) {
      fig.lamp.position.copy(gp.addScaledVector(_v2, 0.25)).applyMatrix4(pw.inv);
      fig.lamp.intensity = li; fig.lamp.distance = 6 * k;
    }
  } else {
    if (fig.glow) fig.glow.visible = false;
    if (fig.lamp) fig.lamp.intensity = 0;
  }
}

/** world transform data of a parent object (its matrixWorld must be current) */
function parentWorld(obj) {
  const p = new THREE.Vector3(), qq = new THREE.Quaternion(), s = new THREE.Vector3();
  obj.matrixWorld.decompose(p, qq, s);
  return { inv: obj.matrixWorld.clone().invert(), q: qq, qi: qq.clone().invert(), s: Math.abs(s.x) > 1e-9 ? Math.abs(s.x) : 1 };
}
/** a walk direction [dx, dz] given in `space`'s coordinates -> world (unit, or null) */
function dirWorld(walk, space) {
  if (!walk || !Array.isArray(walk.dir)) return null;
  const v = new THREE.Vector3(+walk.dir[0] || 0, 0, +walk.dir[1] || 0);
  if (v.lengthSq() < 1e-12) return v;
  if (space) v.transformDirection(space.matrixWorld);
  v.y = 0;
  return v.lengthSq() > 1e-12 ? v.normalize() : v.set(0, 0, 0);
}

// ------------------------------------------------------------------ one character
export class ToonActor {
  constructor({ look, height = 1.7, seed = 0, castShadow = true, tint = null, contact = true } = {}) {
    if (!look) throw new Error('ToonActor: no look (the storyboard cast has no entry of that name)');
    this.look = lookOf(look, Number.isFinite(seed) ? seed : 0, height);
    this.tint = tint;                                   // accepted for old storyboards; cards take the scene light
    this.object3d = new THREE.Group(); this.object3d.name = 'toonActor';
    this.fig = new Figure(this.object3d, { castShadow, contact });
    this.info = null;
  }
  /** design-unit geometry of the last drawing (cas/toon.js drawToon info) */
  get drawing() { return this.fig.info; }
  update(st = {}, env = {}) {
    st = st || {};
    const F = frameOf(env), g = this.object3d;
    g.updateWorldMatrix(true, false);
    const pw = parentWorld(g);
    const wp = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld);
    const look = this.look;
    const { depth, visible } = sight(look, wp, F);
    if (!visible && !(this.fig.castShadow && F.actorShadow)) { this.fig.hide(); return; }
    const plan = planOf(st, look, wp, dirWorld(st.walk, g.parent), F);
    const spec = specOf(st, look, plan, F);
    const entry = drawingFor(look, spec, visible ? tierFor(depth, look.k, F.fov, F.px) : OFF_TIER, F);
    placeFigure(this.fig, look, entry, st, plan, new THREE.Vector3(), wp, pw, F);
    this.info = this.fig.info;
  }
  dispose() { this.fig.dispose(); if (this.object3d.parent) this.object3d.parent.remove(this.object3d); }
}

// ------------------------------------------------------------------ many characters sharing a few drawings
export class ToonCrowd {
  constructor({ looks, n, variants = 1, height = 1.7, castShadow = true, tint = null, contact = true } = {}) {
    if (!Array.isArray(looks) || !looks.length) throw new Error('ToonCrowd: looks must be a non-empty list of cast looks');
    looks.forEach((l, i) => { if (!l) throw new Error(`ToonCrowd: look #${i} is not in the storyboard cast`); });
    this.n = Math.max(0, Math.floor(Number(n) || 0));
    this.nv = Math.max(1, Math.floor(Number(variants) || 1));
    this.tint = tint;
    // variant v: look v % looks.length, head shape seed 1..7 (CAS seedOf: marching figures in step share canvases)
    this.looks = [...Array(this.nv).keys()].map((v) => lookOf(looks[v % looks.length], ((v * 5 + 3) % 7) + 1, height));
    this.object3d = new THREE.Group(); this.object3d.name = 'toonCrowd';
    this.figs = [...Array(this.n)].map(() => new Figure(this.object3d, { castShadow, contact }));
  }
  /** stFn(v) -> st of variant v (or an st object for all), posFn(i) -> [x, y, z] in the crowd's parent space */
  update(stFn, posFn, env = {}) {
    const F = frameOf(env), g = this.object3d;
    g.updateWorldMatrix(true, false);
    const pw = parentWorld(g);
    const sts = this.looks.map((_, v) => (typeof stFn === 'function' ? stFn(v) : stFn) || {});
    const specs = new Map(), jobs = [];
    for (let i = 0; i < this.n; i++) {
      const fig = this.figs[i], v = i % this.nv, look = this.looks[v], st = sts[v];
      const p = typeof posFn === 'function' ? posFn(i) : null;
      if (!Array.isArray(p) || !p.slice(0, 3).every(Number.isFinite)) { fig.hide(); continue; }
      const lp = new THREE.Vector3(p[0], p[1], p[2]), wp = lp.clone().applyMatrix4(g.matrixWorld);
      const { depth, visible } = sight(look, wp, F);
      if (!visible && !(fig.castShadow && F.actorShadow)) { fig.hide(); continue; }
      const plan = planOf(st, look, wp, dirWorld(st.walk, g), F);
      const sk = `${v}|${plan.view}|${plan.facing}|${plan.walk ? JSON.stringify(plan.walk) : ''}`;
      let sp = specs.get(sk);
      if (!sp) { sp = { look, spec: specOf(st, look, plan, F), ti: TIERS.length - 1, entry: null }; specs.set(sk, sp); }
      if (visible) sp.ti = Math.min(sp.ti, tierFor(depth, look.k, F.fov, F.px));   // the nearest member sets the size
      jobs.push({ fig, look, st, plan, lp, wp, sp });
    }
    for (const sp of specs.values()) sp.entry = drawingFor(sp.look, sp.spec, sp.ti, F);
    for (const j of jobs) placeFigure(j.fig, j.look, j.sp.entry, j.st, j.plan, j.lp, j.wp, pw, F);
  }
  dispose() { for (const f of this.figs) f.dispose(); if (this.object3d.parent) this.object3d.parent.remove(this.object3d); }
}

// ------------------------------------------------------------------ 2D effects (tk.fx)
// CAS drawings that live in the bridge story file (references/cas/bridge-src/cast.ts): a lost shako floating, a puddle
const shakoAlone = (p) => {
  p.poly([[42, 160], [158, 160], [166, 50], [34, 50]], '#3a3d47', 8);
  p.ell(100, 158, 60, 10, '#16171b', 7, 0, 180);
  p.ell(100, 96, 14, 12, '#c9ccd2', 6);
  p.ell(100, 36, 14, 14, '#2b7a4b', 6);
};
const puddle = (p) => { p.ell(150, 75, 140, 58, '#6f97c6', 0); p.ell(120, 62, 60, 16, '#a9c9ea', 0); };
const bob = (f, tt) => ({ up: 0.03 * Math.sin(tt * 1.9 + f.seed * 6.3), rot: f.rot + 0.08 * Math.sin(tt * 1.3 + f.seed * 4.1) });

/**
 * Effect kinds: canvas size, default size (m, card width), life (s), mode (hard cut-out | soft see-through), flat
 * (lies on the ground, drawn top-down) and at(tt, life, f) -> { key, draw, w, h, up?, side?, rot? } for the time
 * tt since o.t. Animation phases are quantised to 1/30 so the canvas pool keeps a small set of drawings.
 */
const FX = {
  /** impact / spark star, grows out and thins (CAS hammer hits: 0.9 m for 5 frames; the snap: 1.5 m, .45 s) */
  burst: { cw: 500, ch: 500, size: 0.9, life: 0.3, at: (tt, L, f) => { const u = q(clamp(tt / L, 0, 1), 30); return { key: `burst|${u}|${f.c}`, draw: (p) => fxBurst(p, u, f.c || '#fff3b0'), w: f.size, h: f.size }; } },
  /** water splash crown; p = the water point (the drawing's base sits on it) */
  splash: { cw: 800, ch: 800, size: 2.4, life: 1.1, at: (tt, L, f) => { const u = q(clamp(tt / L, 0, 1), 30); return { key: `splash|${u}`, draw: (p) => fxSplash(p, u), w: f.size, h: f.size, up: 0.3875 * f.size }; } },
  /** dust puff, fades */
  puff: { cw: 300, ch: 300, size: 0.8, life: 0.6, mode: 'soft', at: (tt, L, f) => { const u = q(clamp(tt / L, 0, 1), 30); return { key: `puff|${u}`, draw: (p) => fxPuff(p, u), w: f.size, h: f.size }; } },
  /** stars circling a dazed head (loops for the whole life; pops in and out) */
  stars: { cw: 420, ch: 210, size: 0.75, life: 3, at: (tt, L, f) => {
    const u = q((tt * 0.9 + f.seed) % 1, 30), pop = Math.min(1, tt / 0.12, (L - tt) / 0.12);
    return { key: `stars|${u}`, draw: (p) => fxStars(p, u), w: f.size * pop, h: 0.5 * f.size * pop };
  } },
  /** three jittering strain ticks (something about to give way) */
  creak: { cw: 300, ch: 300, size: 0.8, life: 1.2, at: (tt, L, f) => { const u = q((tt * 1.3 + f.seed * 0.37) % 1, 30); return { key: `creak|${u}`, draw: (p) => fxCreak(p, u), w: f.size, h: f.size, rot: f.rot }; } },
  /** expanding water rings, flat on the surface */
  ring: { cw: 600, ch: 600, size: 2.0, life: 2.2, flat: true, at: (tt, L, f) => { const u = q(clamp(tt / L, 0, 1), 30); return { key: `ring|${u}`, draw: (p) => fxRing(p, u), w: f.size, h: f.size, up: 0.03, rot: f.rot }; } },
  /** a music note drifting up and aside (whistling); f.variant 0 = single, 1 = beamed pair */
  note: { cw: 220, ch: 260, size: 0.17, life: 1.68, at: (tt, L, f) => {
    const age = clamp(tt / L, 0, 1), pop = Math.min(1, age * 7) * (age > 0.82 ? (1 - age) / 0.18 : 1), kind = f.variant % 2;
    return { key: `note|${kind}|${f.c}`, draw: (p) => fxNote(p, kind, f.c || '#1f2a44'), w: f.size * pop, h: f.size * (260 / 220) * pop,
      up: 5 * f.size * age, side: f.size * (1.9 * age + 0.3 * Math.sin(age * 9 + f.seed * 6)), rot: f.rot + 0.3 * Math.sin(age * 6 + f.seed * 5) };
  } },
  /** floating wooden plank (bobs) */
  plank: { cw: 320, ch: 110, size: 1.0, life: Infinity, at: (tt, L, f) => ({ key: 'plank', draw: fxPlank, w: f.size, h: f.size * (110 / 320), ...bob(f, tt) }) },
  /** floating marching drum (bobs) */
  drum: { cw: 260, ch: 240, size: 0.5, life: Infinity, at: (tt, L, f) => ({ key: 'drum', draw: fxDrum, w: f.size, h: f.size * (240 / 260), ...bob(f, tt) }) },
  /** a lost shako floating (bobs) */
  shako: { cw: 200, ch: 200, size: 0.42, life: Infinity, at: (tt, L, f) => ({ key: 'shako', draw: shakoAlone, w: f.size, h: f.size, ...bob(f, tt) }) },
  /** the CAS text-free "no marching in step" pictogram sign */
  sign: { cw: 700, ch: 520, size: 1.4, life: Infinity, at: (tt, L, f) => ({ key: 'sign', draw: fxSign, w: f.size, h: f.size * (520 / 700), rot: f.rot }) },
  /** soft white cartoon cloud */
  cloud: { cw: 600, ch: 300, size: 6, life: Infinity, mode: 'soft', at: (tt, L, f) => { const s = Math.floor(f.seed * 20); return { key: `cloud|${s}`, draw: (p) => fxCloud(p, s), w: f.size, h: f.size / 2 }; } },
  /** puddle, flat on the ground */
  puddle: { cw: 300, ch: 150, size: 1.5, life: Infinity, flat: true, at: (tt, L, f) => ({ key: 'puddle', draw: puddle, w: f.size, h: f.size / 2, up: 0.02, rot: f.rot }) },
};
export const FX_KINDS = Object.keys(FX);

/** a CAS 2D effect card at o.p, shown from o.t for o.life seconds (default per kind), o.size metres wide */
export class FxCard {
  constructor(kind, o = {}) {
    const spec = FX[kind];
    if (!spec) throw new Error(`tk.fx: unknown effect kind "${kind}" (kinds: ${FX_KINDS.join(', ')})`);
    o = o || {};
    const p = Array.isArray(o.p) ? o.p.map((x) => +x || 0) : [0, 0, 0];
    this.kind = kind; this.spec = spec;
    this.t0 = Number.isFinite(+o.t) ? +o.t : 0;
    this.life = Number.isFinite(+o.life) && +o.life > 0 ? +o.life : o.life === Infinity ? Infinity : spec.life;
    this.f = {
      size: Number.isFinite(+o.size) && +o.size > 0 ? +o.size : spec.size,
      seed: Number.isFinite(+o.seed) ? hh(+o.seed, 5) : hh(p[0] * 13.1 + p[1] * 3.7 + p[2] * 7.7, 3),
      variant: Number.isFinite(+o.variant) ? Math.floor(+o.variant) : 0,
      rot: Number.isFinite(+o.rot) ? +o.rot : 0, c: o.c == null ? null : colourOr(o.c, null, `tk.fx('${kind}') c`),
    };
    this.object3d = new THREE.Group(); this.object3d.name = `toonFx_${kind}`;
    this.object3d.position.set(p[0], p[1], p[2]);
    this.fx = new FxMesh(); this.object3d.add(this.fx.mesh);
  }
  update(t, env = {}) {
    const tt = t - this.t0, mesh = this.fx.mesh;
    if (!(tt >= 0 && tt < this.life)) { mesh.visible = false; return; }
    const s = this.spec.at(tt, this.life, this.f);
    if (!s || !(s.w > 1e-4) || !(s.h > 1e-4)) { mesh.visible = false; return; }
    const F = frameOf(env), g = this.object3d;
    g.updateWorldMatrix(true, false);
    const pw = parentWorld(g);
    const e = pool.get(`fx|${s.key}`, this.spec.cw, this.spec.ch, 1, s.draw, F.pass);
    this.fx.use(this.spec.mode || 'hard', e.tex);
    // offsets: up = world up, side = camera right (metres)
    _v.setFromMatrixPosition(g.matrixWorld).addScaledVector(UP, s.up || 0).addScaledVector(F.right, s.side || 0).applyMatrix4(pw.inv);
    mesh.position.copy(_v);
    if (this.spec.flat) { _e.set(-Math.PI / 2, 0, s.rot || 0, 'XYZ'); _q.setFromEuler(_e); }
    else { _q.copy(F.camQ).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), s.rot || 0)); }
    mesh.quaternion.copy(pw.qi).multiply(_q);
    mesh.scale.set(s.w / pw.s, s.h / pw.s, 1);
    mesh.visible = true;
  }
  dispose() { this.fx.dispose(); if (this.object3d.parent) this.object3d.parent.remove(this.object3d); }
}
