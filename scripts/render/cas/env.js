// cas/env.js — the CAS world (sky, fog, sun, river, clouds, painted materials, houses, cartoon plants, Kenney props,
// banners, flags, chains, signs) as a library for the RICK Take API (stage.js routes tk.mat / tk.ground / tk.water /
// tk.cloud / tk.sign / tk.house / tk.plant / tk.kit / tk.banner / tk.flag / tk.chain and the light rig here).
//
// Light model (CAS lighting.md 9, cas/shade.js): every world material is two-tone Lambert = albedo x mix(shade, lit,
// sunTerm) with sunTerm = shadow-map visibility x a soft N.L terminator of directional light 0 (the sun, the only shadow
// caster). Point / spot lights (tk.lamp) are added on top (TONE.uLocalK). The hemisphere light is created for
// unpatched materials only. A take's look is one plain LightState object (makeLight); applyLight() writes it into the
// shared TONE / CHAR uniforms right before that take renders, so takes with different presets can dissolve.
//
// Sun: camera-relative and frozen per take (CAS lights.ts): az = degrees from the take's first-shot view direction
// (0 = straight ahead = backlight, +90 = screen right, 180 = behind the camera), el = elevation. A world direction
// (tk.sun({ dir }) / makeLight(.., { dir })) overrides it. Shadow frustum fitted around the focus, texel-snapped.
//
// Colours of self-lit things (sky, fog, river, clouds) are ON-SCREEN targets: written as untone(target) so the
// PBR-Neutral tone map of the post chain lands on them (shade.js).
// Deterministic: no Math.random / Date; every random choice is seeded from positions or explicit seeds.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TONE, CHAR, LFB_LOCAL, TONE_LAMP, twoTone, unlit, untone } from "./shade.js";
import { LIGHTS, LOOK, EXTRA } from "./lights.js";
import { paintTex as paintTexRaw, PAINT_TILE, ctex, rep, rng, remap, cloudHD, waterNear, waterFar } from "./paint.js";
import { Batch, Strand, V, lam, chainMat, house as houseB, STYLES, addVeg, VEG, FLOWER, kitClone, bannerPole, BANNER_COL,
  flagTex, setSight, getSight, sightRays, inTheWay } from "./build.js";
import { NOINK } from "./ink.js";

export { PAINT_TILE, STYLES, setSight, getSight, sightRays, inTheWay, untone, NOINK };

const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lumL = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** stable 32-bit hash of anything JSON-able (seeds) */
const hashOf = (v) => { const s = typeof v === "string" ? v : JSON.stringify(v); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const v3 = (p, d = [0, 0, 0]) => (p && p.isVector3 ? p.clone() : new THREE.Vector3(...(p || d)));
const WARNED = new Set();
/** console.warn a message once per page (typos in preset names etc. must not pass silently) */
const warnOnce = (msg) => { if (!WARNED.has(msg)) { WARNED.add(msg); console.warn(msg); } };

// =====================================================================================================================
// presets and the light state
// =====================================================================================================================
/** PRESETS[name] = LIGHTS fields + LOOK fields (LOOK.sky as skyStops) + EXTRA fields (grade = name, disc, localK ...) */
export const PRESETS = Object.fromEntries(Object.keys(LIGHTS).map((n) => {
  const { sky: skyStops, ...look } = LOOK[n];
  return [n, Object.freeze({ name: n, ...LIGHTS[n], skyStops, ...look, ...EXTRA[n] })];
}));
export const PRESET_ALIAS = { noon: "day", sunny: "day", morning: "day", sunset: "golden", sunrise: "golden", dusk: "golden",
  evening: "golden", moon: "night", moonlit: "night", dark: "night", cloudy: "overcast", grey: "overcast", gray: "overcast",
  storm: "overcast", rain: "overcast", indoor: "interior", indoors: "interior", room: "interior", inside: "interior" };
const deep = (v) => (Array.isArray(v) ? v.map(deep) : v && typeof v === "object" && !v.isColor && !v.isVector3 ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v);

// legacy (RICK tk.sky(top, bottom)) sky: CAS stop elevations, colours placed between bottom and top with the CAS day
// profile (fraction of the way from horizon to top colour at each stop, measured in linear RGB on LOOK.day.sky)
const DAY_PROFILE = (() => {
  const c = LOOK.day.sky.c.map(lin), a = c[0], b = c[4], ab = b.map((x, i) => x - a[i]), n2 = ab.reduce((s, x) => s + x * x, 0);
  return c.map((ci) => clamp(ci.reduce((s, x, i) => s + (x - a[i]) * ab[i], 0) / n2, 0, 1));
})();
/** move the chroma of a linear rgb multiplier toward a colour's chroma (luminance kept); k = 0..1 */
const steer = (rgb, hex, k) => {
  const t = lin(hex), lt = Math.max(1e-4, lumL(t)), l = Math.max(1e-4, lumL(rgb));
  return rgb.map((x, i) => l * ((x / l) * (1 - k) + (t[i] / lt) * k));
};

/**
 * makeLight(preset = 'day', overrides = {}) -> LightState (a plain object; arrays are copies)
 * preset: day | golden | night | overcast | interior (or an alias: sunset, moonlit, cloudy, indoor ...).
 * overrides: any preset field (az, el, lit, shade, fog, fogNear, fogFar, sunCol, grade, localK, windowK ...) plus
 *   dir: [x, y, z] world direction TOWARD the sun (replaces the camera-relative az / el)
 *   legacy RICK colours (stage.js legacyLight): skyTop, skyHorizon (sky stops + fog), sunCol (+ lit chroma),
 *   sunI, hemiSky (+ shade chroma), hemiGround, hemiI.
 */
export function makeLight(preset = "day", overrides = {}) {
  const name = PRESETS[preset] ? preset : PRESET_ALIAS[preset] || "day";
  if (!PRESETS[preset] && !PRESET_ALIAS[preset] && preset != null)
    warnOnce(`env.js: unknown light preset "${preset}" - using "day" (presets: ${Object.keys(PRESETS).join(", ")}; aliases: ${Object.keys(PRESET_ALIAS).join(", ")})`);
  const L = deep(PRESETS[name]);
  L.name = name; L.grade = name; L.dir = null;
  const o = overrides || {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || k === "legacy") continue;
    if (k === "sky" && (v === false || v === true)) continue; // tk.light(.., { sky: false }) = no dome (stage.js)
    if (k === "dir") { L.dir = v ? (v.isVector3 ? v.toArray() : v.slice()) : null; continue; }
    if (["skyTop", "skyHorizon", "hemiSky", "hemiGround"].includes(k)) continue;
    L[k] = deep(v);
  }
  if (o.skyTop || o.skyHorizon) {
    const top = lin(o.skyTop || L.top), hor = lin(o.skyHorizon || L.hor);
    L.skyStops = { c: DAY_PROFILE.map((f) => "#" + new THREE.Color().setRGB(...hor.map((h, i) => h + (top[i] - h) * f)).getHexString()), e: LOOK.day.sky.e.slice() };
    if (o.skyTop) L.top = o.skyTop;
    if (o.skyHorizon) { L.hor = o.skyHorizon; if (o.fog === undefined) L.fog = o.skyHorizon; }
  }
  if (o.legacy && o.sunCol) L.lit = steer(L.lit, o.sunCol, 0.4);          // storyboard sun colour steers the lit side a bit
  if (o.hemiSky) { L.sky = o.hemiSky; L.shade = steer(L.shade, o.hemiSky, 0.4); L.lift = steer(L.lift, o.hemiSky, 0.3); }
  if (o.hemiGround) L.ground = o.hemiGround;
  return L;
}

/** write a LightState into the shared two-tone (TONE) and card (CHAR) uniforms. Call right before the take renders. */
const set3 = (v, a, d) => (a ? v.set(a[0], a[1], a[2]) : v.set(d, d, d));
export function applyLight(L) {
  if (!L) return;
  set3(TONE.uLitCol.value, L.lit, 1); set3(TONE.uShadeCol.value, L.shade, 0.5); set3(TONE.uShadeLift.value, L.lift, 0);
  TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term;
  set3(TONE.uBounce.value, L.bounce, 0); TONE.uSat.value = L.sat ?? 1;
  TONE.uLocalK.value = L.localK ?? 1; TONE.uWinK.value = L.windowK ?? 0; set3(TONE.uUnlit.value, L.unlit, 0.79);
  set3(CHAR.uCharTint.value, L.charTint, 1); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
  CHAR.uBodyGrad.value = L.bodyGrad; set3(CHAR.uSideTint.value, L.sideTint, 1);
}

// =====================================================================================================================
// sky dome + fog
// =====================================================================================================================
const SKY_FRAG = /* glsl */ `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; uniform float uStars; varying vec3 vP;
float h31( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
void main() {
  vec3 d = normalize( vP );
  float el = asin( clamp( d.y, -1.0, 1.0 ) );
  vec3 c = mix( c0, c1, smoothstep( 0.0, e.x, el ) );
  c = mix( c, c2, smoothstep( e.x, e.y, el ) );
  c = mix( c, c3, smoothstep( e.y, e.z, el ) );
  c = mix( c, c4, smoothstep( e.z, e.w, el ) );
  if ( uStars > 0.0 ) {                                    // night: sparse fixed star dots (direction-hashed cells)
    vec3 q = d * 230.0, id = floor( q );
    float h = h31( id );
    if ( h < 0.011 * uStars ) {
      vec3 o = ( vec3( h31( id + 7.1 ), h31( id + 3.3 ), h31( id + 5.9 ) ) - 0.5 ) * 0.5;
      float r = length( fract( q ) - 0.5 - o ), b = 0.3 + 0.7 * h31( id + 1.7 );
      c += vec3( 0.62, 0.66, 0.85 ) * b * smoothstep( 0.17, 0.05, r ) * smoothstep( 0.06, 0.35, el );
    }
  }
  gl_FragColor = vec4( c, 1.0 );
}`;
const SKY_VERT = "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const SKY_R = 1100;

/** sky dome (5 colour stops by elevation, stars at night) on NOINK, following the camera; sets scene.fog (colour =
 *  horizon colour, linear fogNear -> fogFar). Returns { object, fog, update(camera) }. */
export function addSky(scene, L) {
  const u = { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
    c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() }, uStars: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24), mat);
  sky.renderOrder = -1; sky.frustumCulled = false; sky.layers.set(NOINK); sky.name = "casSky";
  scene.add(sky);
  const fog = new THREE.Fog("#ffffff", 25, 300);
  scene.fog = fog; scene.background = null;
  // re-sync only when a field changed (compared by value / identity: nothing allocated per frame)
  const N = 15, last = new Array(N).fill(undefined);
  const field = (i) => { const S = L.skyStops; return i === 0 ? S : i < 6 ? S.c[i - 1] : i < 11 ? S.e[i - 6] : i === 11 ? L.fog : i === 12 ? L.fogNear : i === 13 ? L.fogFar : L.stars; };
  const sync = () => {
    let same = true;
    for (let i = 0; i < N && same; i++) same = field(i) === last[i];
    if (same) return;
    for (let i = 0; i < N; i++) last[i] = field(i);
    L.skyStops.c.forEach((h, i) => untone(h, u["c" + i].value));
    const e = L.skyStops.e.map((d) => d * D2R);
    u.e.value.set(e[1], e[2], e[3], e[4]);
    u.uStars.value = L.stars || 0;
    untone(L.fog, fog.color); fog.near = L.fogNear; fog.far = L.fogFar;
  };
  sync();
  const follow = (camera) => { if (camera) { sky.position.copy(camera.position); sky.updateMatrixWorld(); } };
  sky.onBeforeRender = (r, s, camera) => follow(camera);
  return { object: sky, fog, update(camera) { sync(); follow(camera); } };
}

// =====================================================================================================================
// sun (directional light 0) + disc / halo, hemisphere light for unpatched materials
// =====================================================================================================================
const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const q = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((q / 0.25) ** 2)) + 0.35 * Math.exp(-((q / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (q - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});

/** world direction toward the sun for a camera looking from pos to look: az from the view direction toward screen
 *  right, el above the horizon (CAS world.ts shotSun) */
export function sunDirFor(az, el, pos, look, out = new THREE.Vector3()) {
  let fx = look.x - pos.x, fz = look.z - pos.z, n = Math.hypot(fx, fz);
  if (n < 1e-6) { fx = 0; fz = -1; n = 1; }
  fx /= n; fz /= n;
  const a = az * D2R, e = el * D2R;
  const hx = fx * Math.cos(a) - fz * Math.sin(a), hz = fz * Math.cos(a) + fx * Math.sin(a); // screen right = (-fz, fx)
  return out.set(hx * Math.cos(e), Math.sin(e), hz * Math.cos(e)).normalize();
}

/**
 * addSun(scene, L, { area, mapSize = 2048, dir, focus }) -> { light, hemi, dirToSun, disc, halo, update(camera, focus, frozenCam) }
 * area: fixed shadow half-size in metres (RICK tk.sun area); default = CAS fit clamp(dist x 1.15 + 7, 12, 95),
 * at least L.shadowMinR. dir: world direction toward the sun (overrides L.az / L.el; L.dir is used too).
 * update(): frozenCam = { pos, look } (Vector3s) of the take's first shot: the camera-relative sun is computed once
 * from it and kept (recomputed only when az / el change); focus = shadow centre (default: 12 m in front of the camera).
 */
export function addSun(scene, L, o = {}) {
  const light = new THREE.DirectionalLight(L.sunCol, L.sunI);
  light.name = "casSun";
  light.castShadow = true;
  const ms = o.mapSize || 2048;
  light.shadow.mapSize.set(ms, ms);
  scene.add(light, light.target);
  const hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemiI); // unpatched materials only (two-tone ignores it)
  scene.add(hemi);
  const worldDir = o.dir || L.dir;
  const dirToSun = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
  if (worldDir) dirToSun.copy(v3(worldDir)).normalize();
  else sunDirFor(L.az, L.el, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1), dirToSun);
  let disc = null, halo = null;
  if (L.disc) {
    disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(...L.disc.col), fog: false, depthWrite: false }));
    halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(L.sunDisc).multiplyScalar(L.disc.haloK ?? 1.3),
      fog: false, depthWrite: false, depthTest: true, transparent: true, blending: THREE.AdditiveBlending }));
    disc.renderOrder = -0.5; halo.renderOrder = 5;
    for (const m of [disc, halo]) { m.frustumCulled = false; m.layers.set(NOINK); scene.add(m); }
  }
  // frozen camera of the camera-relative sun: [az, el, pos.x, pos.z, look.x, look.z] it was computed from
  const frz = [NaN, NaN, NaN, NaN, NaN, NaN];
  let haveFrozen = false, colKey = null, hemiKey = null, hemiKey2 = null, haloKey = null, lastR = 0, lastBias = NaN, lastNB = NaN;
  const fw = new THREE.Vector3(), f = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(), look0 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const freeze = (pos, look) => {
    if (haveFrozen && frz[0] === L.az && frz[1] === L.el && frz[2] === pos.x && frz[3] === pos.z && frz[4] === look.x && frz[5] === look.z) return;
    sunDirFor(L.az, L.el, pos, look, dirToSun);
    frz[0] = L.az; frz[1] = L.el; frz[2] = pos.x; frz[3] = pos.z; frz[4] = look.x; frz[5] = look.z; haveFrozen = true;
  };
  const ctl = {
    light, hemi, dirToSun, disc, halo,
    update(camera, focus, frozenCam) {
      // ---- direction: world dir, or camera-relative frozen per take (recomputed only when az / el or the frozen
      //      camera change; without a frozenCam the first camera seen is frozen)
      if (!worldDir) {
        if (frozenCam) freeze(frozenCam.pos, frozenCam.look);
        else if (camera && (!haveFrozen || frz[0] !== L.az || frz[1] !== L.el)) {
          haveFrozen = false;
          freeze(camera.position, look0.copy(camera.position).add(camera.getWorldDirection(fw)));
        }
      }
      if (colKey !== L.sunCol) { light.color.set(L.sunCol); colKey = L.sunCol; }
      light.intensity = L.sunI;
      if (hemiKey !== L.sky || hemiKey2 !== L.ground) { hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemiKey = L.sky; hemiKey2 = L.ground; }
      hemi.intensity = L.hemiI;
      // ---- shadow frustum around the focus, snapped to whole shadow texels (no shimmer while the camera moves).
      //      The half-size R is quantised to 8 steps per octave (texel size constant through pushes and drifts; it
      //      changes by 9 % at most when the focus distance crosses a step).
      if (focus) { if (focus.isVector3) f.copy(focus); else f.set(focus[0], focus[1], focus[2]); }
      else if (camera) f.copy(camera.position).add(camera.getWorldDirection(fw).multiplyScalar(12));
      else f.set(0, 0, 0);
      const dist = camera ? camera.position.distanceTo(f) : 20;
      let R = o.area;
      if (!R) {
        const r0 = clamp(dist * 1.15 + 7, 12, 95);
        R = Math.max(Math.min(95, Math.pow(2, Math.ceil(Math.log2(r0) * 8 - 1e-9) / 8)), L.shadowMinR || 12);
      }
      const texel = (2 * R) / ms;
      bx.crossVectors(UP, dirToSun); if (bx.lengthSq() < 1e-8) bx.set(1, 0, 0); bx.normalize();
      by.crossVectors(dirToSun, bx).normalize();
      const sx = Math.round(f.dot(bx) / texel) * texel, sy = Math.round(f.dot(by) / texel) * texel, sz = f.dot(dirToSun);
      f.copy(bx).multiplyScalar(sx).addScaledVector(by, sy).addScaledVector(dirToSun, sz);
      light.target.position.copy(f); light.position.copy(f).addScaledVector(dirToSun, 220);
      light.target.updateMatrixWorld(); light.updateMatrixWorld();
      if (R !== lastR) {
        const sc = light.shadow.camera;
        sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
        lastR = R;
      }
      if (lastBias !== L.bias || lastNB !== L.normalBias * R) { light.shadow.bias = L.bias; light.shadow.normalBias = L.normalBias * (R / 12); lastBias = L.bias; lastNB = L.normalBias * R; }
      // ---- sun / moon disc + halo
      if (disc && camera) {
        disc.position.copy(camera.position).addScaledVector(dirToSun, 900);
        disc.scale.setScalar(2 * 900 * Math.tan(L.disc.size * D2R));
        halo.position.copy(disc.position); halo.scale.setScalar(2 * 900 * Math.tan(L.disc.halo * D2R));
        disc.material.color.setRGB(L.disc.col[0], L.disc.col[1], L.disc.col[2]);
        if (haloKey !== L.sunDisc) { halo.material.color.set(L.sunDisc); haloKey = L.sunDisc; halo.userData.base = halo.material.color.clone(); }
        halo.material.color.copy(halo.userData.base).multiplyScalar(L.disc.haloK ?? 1.3);
      }
    },
  };
  return ctl;
}

// =====================================================================================================================
// materials and textures
// =====================================================================================================================
/** RICK texture kind -> CAS painted texture (cached, RepeatWrapping, sRGB). See paint.js paintTex / PAINT_TILE. */
export const paintTex = (kind, c, c2) => paintTexRaw(kind, c, c2);

/**
 * toonMat(o) -> two-tone material (CAS shading for every world surface).
 *  c colour (default #888888; with tex it steers the painted palette), c2 second colour (joints / gaps / mortar),
 *  tex RICK kind (planks stone grass gravel cobble brick roof facade water mottle checker plaster wood dirt sand snow),
 *  rep [u, v] repeats of the painted tile, map a THREE.Texture of your own, emissive colour + glowI (HDR: > 1 blooms),
 *  opacity, double (both sides), unlit (MeshBasic x TONE.uUnlit: painted faces that must stay readable), liftK (cool
 *  lift in shadow, CAS iron .15), flat (flat shading), metal >= .3 or shiny (Phong with a soft specular, CAS iron),
 *  windows (emissive x TONE.uWinK: glows only at night / golden), fog (false = ignore fog).
 */
export function toonMat(o = {}) {
  let map = null;
  if (o.tex) { const t = paintTex(o.tex, o.c ?? null, o.c2 ?? null), r = o.rep || [1, 1]; map = rep(t, r[0], r[1] ?? r[0]); }
  else if (o.map) { map = o.map; if (o.rep) { map = rep(map, o.rep[0], o.rep[1] ?? o.rep[0]); } }
  const color = map ? new THREE.Color("#ffffff") : new THREE.Color(o.c || "#888888");
  if (map && o.tint) color.set(o.tint);
  const side = o.double ? THREE.DoubleSide : THREE.FrontSide;
  let m;
  if (o.unlit) {
    m = unlit(new THREE.MeshBasicMaterial({ color, map, side }));
  } else {
    const shiny = o.shiny || (o.metal ?? 0) >= 0.3;
    const P = { color, map, side, flatShading: !!o.flat };
    m = shiny ? new THREE.MeshPhongMaterial({ ...P, specular: new THREE.Color(o.specular || "#8a8a8a"), shininess: o.shininess ?? Math.round(70 * (1 - (o.rough ?? 0.3)) + 10) })
      : new THREE.MeshLambertMaterial(P);
    if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.glowI ?? 1; }
    if (o.emissiveMap) m.emissiveMap = o.emissiveMap;
    twoTone(m, o.liftK ?? (shiny ? 0.15 : 1), { windows: !!o.windows });
  }
  if (o.opacity != null && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = false; }
  if (o.alphaTest) m.alphaTest = o.alphaTest;
  if (o.fog === false) m.fog = false;
  return m;
}

// =====================================================================================================================
// ground, river, clouds
// =====================================================================================================================
/** RICK tk.ground: o = { size = 500, c, c2, tex, tile, x, y, z }. tex default: 'grass' (CAS painted lawn) unless the
 *  colour is not green ('mottle'). tile = metres per painted tile (default PAINT_TILE[tex]). Returns the mesh. */
export function addGround(scene, o = {}) {
  const size = o.size || 500;
  let kind = o.tex;
  if (!kind) { const hsl = o.c ? new THREE.Color(o.c).getHSL({}) : null; kind = !hsl || (hsl.h > 0.17 && hsl.h < 0.45 && hsl.s > 0.15) ? "grass" : "mottle"; }
  const pt = PAINT_TILE[kind], tile = o.tile || (Array.isArray(pt) ? pt[0] : pt) || 4;
  const geo = new THREE.PlaneGeometry(size, size); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, toonMat({ c: o.c ?? null, c2: o.c2 ?? null, tex: kind, rep: [size / tile, size / tile] }));
  mesh.position.set(o.x || 0, o.y || 0, o.z || 0);
  mesh.castShadow = false; mesh.receiveShadow = true; mesh.name = "casGround";
  scene.add(mesh);
  return mesh;
}

const WATER_DECL = `#include <common>
varying vec3 vWP;
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime, uLocalK; uniform vec2 wFlow;
` + TONE_LAMP;
const WATER_COL = `
  vec3 wV = vWP - cameraPosition;
  float wd = length( wV );
  float wDep = asin( clamp( -wV.y / wd, 0.0, 1.0 ) );     // depression angle of the view ray
  float wf = 1.0 - smoothstep( 0.0, 0.42, wDep );          // 1 at the horizon .. 0 at 24 deg down
  vec3 wc = mix( mix( wNearC, wMidC, smoothstep( 0.0, 0.55, wf ) ), wFarC, smoothstep( 0.55, 1.0, wf ) );
  vec2 wp = vWP.xz - wFlow * wTime;                        // marks drift with the current
  vec4 mk = mix( texture2D( wNearTex, wp / 8.0 ), texture2D( wFarTex, wp / 40.0 + 0.37 ), smoothstep( 25.0, 90.0, wd ) );
  wc = mix( wc, wTrough, mk.g * 0.6 );
  wc = mix( wc, wCrest, mk.r * 0.7 );
  wc = mix( wc, wGlint, mk.b * ( 0.3 + 0.5 * wf ) );
  diffuseColor.rgb = wc;`;

/**
 * CAS river shader (depression-angle colour ramp near -> mid -> far, sparse crest / trough arcs thinning toward the
 * lens, glints, darker where the sun is shadowed, lamps add on top). RICK options: { size = 500, depth = size, x,
 * y = -0.4, z, rot (deg about y), flow = [u, v] (RICK uv/s at 10 m per uv; default the CAS drift 0.35 m/s), c (steers
 * the preset palette to this colour), c2 (crest colour), palette (an object like LOOK.day.water) }.
 * Returns { mesh, uniforms, update(t) }.
 */
export function addWater(scene, L, o = {}) {
  const size = o.size || 500, depth = o.depth || size;
  const wNear = waterNear(), wFar = waterFar();
  for (const t of [wNear, wFar]) if (t.colorSpace !== THREE.NoColorSpace) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.needsUpdate = true; }
  const pal = { ...(o.palette || (L && L.water) || LOOK.day.water) };
  if (o.c) {
    const keys = ["near", "mid", "far", "crest", "trough"], cols = remap(keys.map((k) => pal[k]), pal.mid, "#" + new THREE.Color(o.c).getHexString());
    keys.forEach((k, i) => { pal[k] = cols[i]; });
  }
  if (o.c2) pal.crest = "#" + new THREE.Color(o.c2).getHexString();
  const rot = (o.rot || 0) * D2R, fl = o.flow ? [-o.flow[0] * 10, o.flow[1] * 10] : [-0.35, 0];
  const flow = new THREE.Vector2(fl[0] * Math.cos(rot) + fl[1] * Math.sin(rot), -fl[0] * Math.sin(rot) + fl[1] * Math.cos(rot));
  const U = {
    wNearC: { value: untone(pal.near) }, wMidC: { value: untone(pal.mid) }, wFarC: { value: untone(pal.far) },
    wCrest: { value: untone(pal.crest) }, wTrough: { value: untone(pal.trough) }, wGlint: { value: untone(pal.glint) },
    wShade: { value: new THREE.Vector3(...pal.shade) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
    wFlow: { value: flow }, uLocalK: TONE.uLocalK,
  };
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", WATER_DECL)
      .replace("#include <map_fragment>", WATER_COL)
      .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB_LOCAL)
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis) + toneLamp(toneLocal * uLocalK);\n  reflectedLight.indirectDiffuse = vec3(0.0);");
  };
  m.customProgramCacheKey = () => "casRiver3";
  const geo = new THREE.PlaneGeometry(size, depth); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(o.x || 0, o.y ?? -0.4, o.z || 0); mesh.rotation.y = rot;
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = "casRiver";
  scene.add(mesh);
  return { mesh, uniforms: U, update(t) { U.wTime.value = t; } };
}

const cloudGeo = new THREE.PlaneGeometry(1, 1), _cloudP = new THREE.Vector3();
/** CAS painted cloud sprite (three tones, flat soft bottom, preset palette) at p, about 20 x s m wide on screen like
 *  RICK's sphere cloud; yaws to face the camera every render; NOINK, no fog. Returns the mesh. */
export function addCloud(scene, L, p = [0, 40, -150], s = 1) {
  const pal = (L && L.cloud) || LOOK.day.cloud, pp = v3(p), seed = hashOf([Math.round(pp.x), Math.round(pp.y), Math.round(pp.z)]) % 8;
  const mat = new THREE.MeshBasicMaterial({ map: cloudHD(seed, pal), color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false });
  const m = new THREE.Mesh(cloudGeo, mat), w = 28 * s;
  m.position.copy(pp); m.scale.set(w, w / 2, 1);
  m.layers.set(NOINK); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.name = "casCloud";
  m.onBeforeRender = (r, sc, camera) => {
    const wp = m.getWorldPosition(_cloudP);
    m.lookAt(camera.position.x, wp.y, camera.position.z); m.updateMatrixWorld();
  };
  scene.add(m);
  return m;
}

// =====================================================================================================================
// houses, plants, Kenney kit, banners, flags, chains, signs
// =====================================================================================================================
const STYLE_NAMES = { cream: 0, ochre: 1, brick: 2, red: 2, timber: 3, straw: 4, terracotta: 5, sand: 5, sandstone: 6, redbrick: 7, bricks: 7 };
const deg = (a) => (a || 0) * D2R;
/** gabled CAS house with painted facade (windows, shutters, door), plinth, cornice, sills, hoods, door step, chimney +
 *  pot. o: p [x, y, z] (centre of the footprint at ground level), yaw (deg; the front faces local +z), w = 7 (front
 *  width), d = 8, h (wall height; default 7 / 8.4 / 9.8 by seed), style (0-7 or cream | ochre | brick | timber |
 *  straw | terracotta | sandstone | redbrick), wall / shutter / roof colours, timber, brick, door = true, chimney =
 *  true, lit = .45 (fraction of windows with a warm glow; the glow is x TONE.uWinK: 0 by day, on at night), seed,
 *  cull = false (true: left out when it blocks a setSight() line), cast = true. Returns the Group (null if culled). */
export function house(parent, o = {}) {
  const p = o.p || [0, 0, 0], seed = o.seed ?? hashOf([Math.round(p[0] * 10), Math.round(p[2] * 10)]);
  const w = o.w ?? 7, d = o.d ?? 8, h = o.h ?? [7, 8.4, 9.8][seed % 3];
  let si = typeof o.style === "number" ? o.style : typeof o.style === "string" ? STYLE_NAMES[o.style] ?? 0 : seed % STYLES.length;
  si = ((si % STYLES.length) + STYLES.length) % STYLES.length;
  const opts = { lit: o.lit ?? 0.45, seed: o.windowSeed ?? seed % 4, cull: false, door: o.door, chimney: o.chimney };
  for (const k of ["wall", "shutter", "roof", "timber", "brick"]) if (o[k] !== undefined) opts[k] = o[k];
  const g = new THREE.Group(); g.name = "casHouse";
  g.position.set(p[0], p[1] || 0, p[2]); g.rotation.y = deg(o.yaw);
  if (o.cull) {
    g.updateMatrixWorld(true);
    const across = Math.abs(Math.sin(g.rotation.y)) > 0.5, hx = (across ? d : w) / 2 + 0.6, hz = (across ? w : d) / 2 + 0.6;
    if (inTheWay(p[0] - hx, p[0] + hx, p[1] || 0, (p[1] || 0) + h + d * 0.42 + 1.2, p[2] - hz, p[2] + hz)) return null;
  }
  const b = new Batch();
  houseB(b, 0, 0, 0, w, d, h, si, 0, opts);
  b.build(g, o.cast !== false);
  parent.add(g);
  return g;
}

const PLANT_KIND = { tree: "round", oak: "round", round: "round", default: "round", fat: "fat", wide: "fat", tall: "tall", poplar: "tall",
  cone: "cone", pine: "cone", fir: "cone", conifer: "cone", bush: "bush", shrub: "bush", hedge: "hedge", flower: "flower", flowers: "flower" };
const PLANT_H = { round: 7.5, fat: 7, tall: 8.5, cone: 9, bush: 1.3, hedge: 1.5, flower: 0.5 };
const FLOWER_COLS = ["#d9463c", "#f2c53d", "#9a63c8", "#f3a9bb", "#f7f3e8"];
/** cartoon plant (CAS MAT pass: clustered smooth lobes, tapered trunk, rounded hedges, flower clumps).
 *  kind: tree | oak | round | fat | tall | poplar | cone | pine | bush | hedge | flowers (or a Kenney name: tree_oak,
 *  plant_bush ...). o: p, h (height), yaw (deg), seed, len or w (hedge length in m, default 3.3: one segment of that
 *  length up to 3.4 m, overlapping 3.3 m segments beyond; minimum 0.3 m), c (flower colour),
 *  q (lobe detail 0 near .. 2 far), cast = true. Returns the Group. */
export function plant(parent, kind = "tree", o = {}) {
  const k = PLANT_KIND[kind] || VEG[kind] || (FLOWER[kind] ? "flower" : "round");
  const p = o.p || [0, 0, 0], seed = o.seed ?? hashOf([kind, Math.round(p[0] * 10), Math.round(p[2] * 10)]);
  const h = o.h ?? PLANT_H[k] * (k === "hedge" || k === "flower" ? 1 : 0.9 + ((seed % 100) / 100) * 0.25);
  const g = new THREE.Group(); g.name = "casPlant_" + k;
  g.position.set(p[0], p[1] || 0, p[2]); g.rotation.y = deg(o.yaw);
  const b = new Batch();
  // hedge length: o.len, else o.w (tk.plant('hedge', { w }) as documented for tk.hedge), else one 3.3 m segment.
  // Up to 3.4 m: ONE segment of exactly that length (shorter hedges used to stay 3.3 m, verify api2); longer: n >= 2
  // overlapping 3.3 m segments spanning exactly len (n = 1 used to leave a 3.3 m hedge off-centre for 3.4-4.6 m).
  const len = k === "hedge" ? Math.max(0.3, o.len ?? o.w ?? 3.3) : 0;
  if (k === "hedge" && len > 3.4) {
    const n = Math.max(2, Math.round(len / 3.1)), step = (len - 3.3) / (n - 1);
    for (let i = 0; i < n; i++) addVeg(b, "hedge", -len / 2 + 1.65 + i * step, 0, 0, h, seed + i * 31, o.q ?? 0);
  } else if (k === "hedge") {
    addVeg(b, "hedge", 0, 0, 0, h, seed % 200000, o.q ?? 0, undefined, len);
  } else {
    const col = o.c || FLOWER[kind] || FLOWER_COLS[seed % FLOWER_COLS.length];
    addVeg(b, k, 0, 0, 0, h, seed % 200000, o.q ?? 0, col);
  }
  b.build(g, o.cast !== false);
  parent.add(g);
  return g;
}

// ---------------- Kenney kit ----------------
/** the CC0 Kenney models CAS uses (assets/kenney/README.md says where each comes from) */
export const KENNEY = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree_cone", "tree-high-round", "tree", "plant_bushLarge", "plant_bushDetailed",
  "plant_bush", "hedge", "flower_redA", "flower_yellowA", "flower_purpleA", "grass_large", "grass", "lily_large", "lantern", "cart", "stall-red",
  "stall-green", "stall-bench", "banner-red", "banner-green", "windmill", "canoe"];
/** CAS placement heights (m) per model; kit() uses them when o.h is not given */
export const KIT_H = { tree_oak: 9, tree_default: 8.5, tree_detailed: 9, tree_fat: 8, tree_cone: 12, "tree-high-round": 9, tree: 8,
  plant_bushLarge: 1.3, plant_bushDetailed: 1.3, plant_bush: 1.1, hedge: 1.5, flower_redA: 0.5, flower_yellowA: 0.5, flower_purpleA: 0.5,
  grass_large: 0.5, grass: 0.35, lily_large: 0.08, lantern: 2.8, cart: 2.2, "stall-red": 3.2, "stall-green": 3.2, "stall-bench": 1.0,
  "banner-red": 3.6, "banner-green": 3.6, windmill: 16, canoe: 0.7 };
let KIT = {}, kitP = null;
/** load the Kenney GLBs found in /assets/kenney/<name>.glb (missing files are skipped quietly). o.names: models to try
 *  (default KENNEY); o.available: names known to exist (e.g. a directory listing made in Node) = only those are fetched,
 *  so no 404s. Resolves to the kit { name: THREE.Object3D }; kit() uses it once loaded. */
export function loadKit(o = {}) {
  if (kitP && !o.reload) return kitP;
  const names = (o.names || KENNEY).filter((n) => !o.available || o.available.includes(n) || o.available.includes(n + ".glb"));
  const loader = new GLTFLoader(), base = o.base || "/assets/kenney/";
  kitP = Promise.all(names.map((n) => loader.loadAsync(base + n + ".glb").then((g) => [n, g.scene], () => [n, null])))
    .then((list) => { KIT = Object.fromEntries(list.filter((e) => e[1])); return KIT; });
  return kitP;
}
export const getKit = () => KIT;

const lanternMats = () => ({
  iron: lam("lanternIron", () => ({ color: "#3d414c" })),
  glass: lam("lanternGlass", () => ({ color: "#f3dfa6", emissive: "#ffc46a", emissiveIntensity: 1.7 }), { windows: true }),
  cap: lam("lanternCap", () => ({ color: "#2f333d" })),
});
// soft round halo around lit lamps (reports/lighting.md 6: street lamps core 4-8 px, r50 12, r10 18-42 px @720,
// #ffeac8 / #e1baac). Additive, NOINK, no fog; its brightness is x TONE.uWinK, so it is off by day (uWinK 0) and on at
// night, like the lit windows. The bloom pass adds the rest from the HDR glass.
const lampHaloTex = () => ctex("lampHalo", 128, 128, (g) => {
  const im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const q = Math.hypot(x - 63.5, y - 63.5) / 64;
    const a = (0.7 * Math.exp(-((q / 0.2) ** 2)) + 0.3 * Math.exp(-((q / 0.5) ** 2))) * (1 - Math.min(1, Math.max(0, (q - 0.85) / 0.15)));
    const i = (y * 128 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
let _lampHaloMat = null;
/** the shared lamp-halo sprite material (colour #ffd9a0, x TONE.uWinK x 0.5) */
export function lampHaloMat() {
  if (_lampHaloMat) return _lampHaloMat;
  const m = new THREE.SpriteMaterial({ map: lampHaloTex(), color: new THREE.Color("#ffd9a0"), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWinK = TONE.uWinK;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uWinK;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n\tdiffuseColor.rgb *= uWinK * 0.5;");
  };
  m.customProgramCacheKey = () => "lampHalo1";
  return (_lampHaloMat = m);
}
/** add a lamp halo sprite of diameter d (m) at p to parent (NOINK, glows only when TONE.uWinK > 0). Returns the sprite. */
export function lampHalo(parent, p = [0, 0, 0], d = 1.1) {
  const s = new THREE.Sprite(lampHaloMat());
  s.scale.set(d, d, 1); setV(s.position, p); s.renderOrder = 5; s.layers.set(NOINK); s.name = "casLampHalo";
  parent.add(s);
  return s;
}

/** procedural street lantern (stand-in for Kenney 'lantern'): iron post, lantern box with warm glass (glows x TONE.uWinK:
 *  dark by day, HDR at night so it blooms), cap, and a halo sprite (x TONE.uWinK). Base at 0, height h.
 *  Returns { group, head } (head = glass centre). */
export function lanternProp(h = 2.8) {
  const M = lanternMats(), b = new Batch(), k = h / 2.8;
  b.add(new THREE.CylinderGeometry(0.18 * k, 0.24 * k, 0.3 * k, 10).translate(0, 0.15 * k, 0), M.iron);
  b.add(new THREE.CylinderGeometry(0.055 * k, 0.07 * k, 2.2 * k, 10).translate(0, 1.25 * k, 0), M.iron);
  b.add(new THREE.CylinderGeometry(0.13 * k, 0.1 * k, 0.08 * k, 4).rotateY(Math.PI / 4).translate(0, 2.36 * k, 0), M.iron);
  b.add(new THREE.CylinderGeometry(0.15 * k, 0.11 * k, 0.34 * k, 4, 1).rotateY(Math.PI / 4).translate(0, 2.57 * k, 0), M.glass);
  b.add(new THREE.ConeGeometry(0.22 * k, 0.2 * k, 4).rotateY(Math.PI / 4).translate(0, 2.84 * k, 0), M.cap);
  b.add(new THREE.SphereGeometry(0.04 * k, 8, 6).translate(0, 2.96 * k, 0), M.cap);
  const g = new THREE.Group(); b.build(g, true);
  const head = new THREE.Vector3(0, 2.57 * k, 0);
  lampHalo(g, head, 1.1 * k);
  return { group: g, head };
}

/** a Kenney model (when loadKit() found its GLB), else a CAS stand-in: trees / bushes / hedges = cartoon plants (always,
 *  CAS MAT pass), flowers = flower clumps, lantern = procedural lantern, banner-* = painted gonfalon; else null.
 *  o: p, h (height, default KIT_H), yaw (deg), cast = true, light (lantern only: true or { c, i, dist } adds a warm
 *  PointLight at the glass). Returns the Group or null. */
export function kit(parent, name, o = {}) {
  const h = o.h ?? KIT_H[name] ?? 1, p = o.p || [0, 0, 0];
  let g = null;
  if (name.startsWith("banner")) return banner(parent, { ...o, h, c: o.c || BANNER_COL[name] });
  if (VEG[name] || (FLOWER[name] && !KIT[name])) return plant(parent, name, { ...o, h });
  let head = null;
  if (KIT[name]) {
    g = kitClone(KIT, name, h);
    if (name === "lantern") { head = new THREE.Vector3(0, 0.88 * h, 0); lampHalo(g, head, 1.1 * h / 2.8); } // Kenney lantern: lamp near the top
  } else if (name === "lantern") { const L = lanternProp(h); g = L.group; head = L.head; }
  if (g && head && o.light) {
    const lo = o.light === true ? {} : o.light, pl = new THREE.PointLight(lo.c || "#ffc56a", lo.i ?? 14, lo.dist ?? 10, 2);
    pl.position.copy(head); g.add(pl); g.userData.light = pl;
  }
  if (!g) return null;
  g.position.set(p[0], p[1] || 0, p[2]); g.rotation.y = deg(o.yaw);
  g.traverse((x) => { if (x.isMesh) { x.castShadow = o.cast !== false; x.receiveShadow = true; } });
  parent.add(g);
  return g;
}

/** painted cloth gonfalon on a pole (CAS MAT round 3: folds, swallow-tail hem, ochre border, diamond emblem).
 *  o: p, h = 3.6 (pole height), yaw (deg; the cloth faces local +z), c (cloth colour, default warm red #b4524b). */
export function banner(parent, o = {}) {
  const p = o.p || [0, 0, 0], b = new Batch(), g = new THREE.Group(); g.name = "casBanner";
  bannerPole(b, 0, 0, 0, o.h ?? 3.6, 0, o.c ? "#" + new THREE.Color(o.c).getHexString() : "#b4524b");
  b.build(g, o.cast !== false);
  g.position.set(p[0], p[1] || 0, p[2]); g.rotation.y = deg(o.yaw);
  parent.add(g);
  return g;
}

/** neutral pennant cloth (solid colour, cream border band); not a national flag */
const pennantTex = (c) => ctex("flagPen" + c, 256, 160, (g) => {
  g.fillStyle = c; g.fillRect(0, 0, 256, 160);
  g.strokeStyle = "#efe2c2"; g.lineWidth = 12; g.strokeRect(14, 14, 228, 132);
  g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(0, 0, 256, 40);
  g.fillStyle = "rgba(60,20,20,0.10)"; g.fillRect(0, 140, 256, 20);
});
/** cloth picture of tk.flag({ draw }): one canvas per draw FUNCTION (identity), so two closures with the same source
 *  text but different captured values (mk('#f00') / mk('#00f')) get their own pictures (verify code3: the cache was
 *  keyed by String(draw)). The same function object reused by several flags shares one texture. */
const _drawnFlags = new WeakMap();
const drawnFlagTex = (draw) => {
  let t = _drawnFlags.get(draw);
  if (!t) {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 160;
    draw(cv.getContext("2d"), 256, 160);
    t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    _drawnFlags.set(draw, t);
  }
  return t;
};
/** waving flag on a pole. o: p, h = 5 (pole), w = 1.7, fh = 1.0 (cloth size), c (pennant colour, default #3f6fb5),
 *  tex (a THREE.Texture) | draw (fn(ctx2d, 256, 160)) | kind: 'stgeorge' (CAS St George's cross, England), yaw (deg),
 *  wave = 1. The cloth moves only when update(t) is called (stage: push group.update like chain). Returns the Group
 *  (group.update(t)). */
export function flag(parent, o = {}) {
  const p = o.p || [0, 0, 0], h = o.h ?? 5, w = o.w ?? 1.7, fh = o.fh ?? 1.0, wave = o.wave ?? 1;
  const g = new THREE.Group(); g.name = "casFlag";
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, h, 10).translate(0, h / 2, 0), lam("flagPole", () => ({ color: "#6e4b33" })));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8).translate(0, h + 0.05, 0), lam("bannerGold", () => ({ color: "#c9a24e" })));
  const map = o.tex || (o.draw ? drawnFlagTex(o.draw) : o.kind === "stgeorge" ? flagTex() : pennantTex("#" + new THREE.Color(o.c || "#3f6fb5").getHexString()));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(w, fh, 12, 1), toonMat({ map, double: true }));
  cloth.position.set(0, h - fh / 2 - 0.08, 0); cloth.frustumCulled = false;
  for (const m of [pole, knob, cloth]) { m.castShadow = o.cast !== false; m.receiveShadow = true; g.add(m); }
  const pos = cloth.geometry.attributes.position, nor = cloth.geometry.attributes.normal, P = pos.array, NA = nor.array, n = 13, ph = hashOf(p) % 628 / 100;
  // closed form in t (frame-order independent); normals from the grid tangents in place (nothing allocated per frame)
  const update = (t) => {
    for (let i = 0; i < pos.count; i++) {
      const u = (i % n) / (n - 1), y = i < n ? fh / 2 : -fh / 2;
      pos.setXYZ(i, u * w, y + 0.05 * wave * u * Math.sin(t * 4 - u * 3 + ph), 0.24 * wave * u * Math.sin(t * 5.5 - u * 5 + ph));
    }
    for (let i = 0; i < pos.count; i++) {
      const c = i % n, i0 = (i - c) + Math.max(0, c - 1), i1 = (i - c) + Math.min(n - 1, c + 1);   // row neighbours
      const ux = P[i1 * 3] - P[i0 * 3], uy = P[i1 * 3 + 1] - P[i0 * 3 + 1], uz = P[i1 * 3 + 2] - P[i0 * 3 + 2];
      const vt = c, vb = c + n;                                     // column c: top row vertex, bottom row vertex
      const vx = P[vt * 3] - P[vb * 3], vy = P[vt * 3 + 1] - P[vb * 3 + 1], vz = P[vt * 3 + 2] - P[vb * 3 + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      NA[i * 3] = nx; NA[i * 3 + 1] = ny; NA[i * 3 + 2] = nz;
    }
    pos.needsUpdate = true; nor.needsUpdate = true;
  };
  update(0);
  g.position.set(p[0], p[1] || 0, p[2]); g.rotation.y = deg(o.yaw);
  g.update = update; g.userData.update = update;
  parent.add(g);
  return g;
}

/** points -> Vector3 polyline written into buf (reused: nothing allocated per frame once its length is stable);
 *  two points + o.sag (m) -> a sagging curve of o.n samples */
const setV = (out, q) => (q.isVector3 ? out.copy(q) : out.set(q[0], q[1], q[2]));
const polyline = (pts, o, buf = []) => {
  const sag = pts.length === 2 && (o.sag || 0) > 0, n = sag ? o.n || 24 : pts.length;
  while (buf.length < n) buf.push(new THREE.Vector3());
  buf.length = n;
  if (sag) {
    const ax = pts[0].isVector3 ? pts[0].x : pts[0][0], ay = pts[0].isVector3 ? pts[0].y : pts[0][1], az = pts[0].isVector3 ? pts[0].z : pts[0][2];
    setV(buf[n - 1], pts[1]);
    const bx = buf[n - 1].x, by = buf[n - 1].y, bz = buf[n - 1].z;
    for (let i = 0; i < n; i++) { const u = i / (n - 1); buf[i].set(ax + (bx - ax) * u, ay + (by - ay) * u - o.sag * 4 * u * (1 - u), az + (bz - az) * u); }
  } else for (let i = 0; i < n; i++) setV(buf[i], pts[i]);
  return buf;
};
/** chain / rope / rail along points ([[x,y,z], ...] or fn(t) -> points for a moving one). Iron chain links by default
 *  (CAS MAT pass: real interlocking links, slate-blue iron); o.c or o.tex -> a box-section strand in that material
 *  (rope, rail, beam). o: w = .06 (strand width; links: link height h), h = .12, sag (m, for two points), n (samples),
 *  tile = 1 (m per texture tile along), links (false = strand), cast = true.
 *  Returns { object, mesh, strand, update(t) | null }. */
export function chain(parent, points, o = {}) {
  const fn = typeof points === "function" ? points : null, buf = [];
  const sample = (t) => polyline(fn ? fn(t) : points, o, buf);
  const links = o.links ?? !(o.c || o.tex || o.material);
  const mat = o.material || (links ? chainMat() : toonMat({ c: o.c || "#7a5a3c", tex: o.tex, c2: o.c2, rep: o.rep }));
  const p0 = sample(0);
  const s = new Strand(p0.length, o.w ?? (links ? 0.06 : 0.08), o.h ?? (links ? 0.12 : 0.08), mat, o.tile ?? 1, o.cast !== false);
  s.set(p0);
  s.mesh.name = "casChain";
  parent.add(s.mesh);
  return { object: s.mesh, mesh: s.mesh, strand: s, update: fn ? (t) => s.set(sample(t)) : null };
}

/** painted sign board: text in the 'Caption' font on a painted board whose face is UNLIT (x TONE.uUnlit: a side sun
 *  cannot grey it out, CAS gotcha) with a wooden back board (inked) behind it. RICK options: p (board centre), r
 *  [deg x3] or yaw (deg), w = 2, h = 0.8, bg = '#f1e6cf', c = '#2a2420' (text + border), size (px on a 1024 px wide
 *  canvas), in; plus back = true (wooden board), posts (true or height of the board centre above the ground: two
 *  wooden posts), double (text on both sides). Returns the Group (group.face = the text mesh). */
export function signBoard(parent, text = "", o = {}) {
  const w = o.w || 2, h = o.h || 0.8, bg = o.bg || "#f1e6cf", ink = o.c || "#2a2420";
  const CW = w >= h ? 1024 : Math.round(1024 * w / h), CH = w >= h ? Math.round(1024 * h / w) : 1024;
  const key = "sign_" + hashOf([text, w, h, bg, ink, o.size || 0]);
  const map = ctex(key, CW, CH, (g, r) => {
    g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
    for (let i = 0; i < 10; i++) { // soft painted variation
      const x = r() * CW, y = r() * CH, rad = (0.15 + r() * 0.3) * CH, gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, r() < 0.5 ? "rgba(255,255,255,0.10)" : "rgba(120,90,60,0.08)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
    }
    const bw = Math.max(10, Math.round(CH * 0.045));
    g.strokeStyle = ink; g.lineWidth = bw; g.strokeRect(bw * 1.2, bw * 1.2, CW - bw * 2.4, CH - bw * 2.4);
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    const lines = String(text).split("\n");
    let size = o.size ? o.size * (CW / 512) : Math.min((CH * 0.66) / lines.length, 300);
    g.font = `800 ${size}px Caption, sans-serif`;
    while (Math.max(...lines.map((l) => g.measureText(l).width)) > CW * 0.84 && size > 8) { size *= 0.93; g.font = `800 ${size}px Caption, sans-serif`; }
    lines.forEach((l, i) => g.fillText(l, CW / 2, CH / 2 + (i - (lines.length - 1) / 2) * size * 1.08 + size * 0.04));
  });
  map.anisotropy = 8;
  const g = new THREE.Group(); g.name = "casSign";
  const faceMat = toonMat({ map, unlit: true });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
  face.layers.set(NOINK); face.position.z = 0.004; face.castShadow = false; face.receiveShadow = false;
  g.add(face); g.face = face;
  if (o.double) { const f2 = new THREE.Mesh(face.geometry, faceMat); f2.rotation.y = Math.PI; f2.position.z = -0.068; f2.layers.set(NOINK); g.add(f2); }
  if (o.back !== false) {
    const wood = toonMat({ tex: "wood", c: o.wood || "#8a5a36", rep: [Math.max(1, w), Math.max(1, h)] });
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.06), wood);
    back.position.z = -0.032; back.castShadow = true; back.receiveShadow = true; g.add(back);
    if (o.posts) {
      const up = typeof o.posts === "number" ? o.posts : (o.p ? o.p[1] : 1.6), len = up + h / 2 + 0.1;
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, len, 0.11), wood);
        post.position.set(s * (w / 2 - 0.12), h / 2 + 0.1 - len / 2, -0.1); post.castShadow = true; post.receiveShadow = true; g.add(post);
      }
    }
  }
  if (o.p) g.position.set(...o.p);
  if (o.r) g.rotation.set(...o.r.map((a) => a * D2R)); else if (o.yaw) g.rotation.y = deg(o.yaw);
  (o.in || parent).add(g);
  return g;
}

/** a whole CAS town (the bridge town of build.js, banks at 6 m) — a worked example, not used by stage.js */
export { buildTown } from "./build.js";
