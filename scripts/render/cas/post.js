// cas/post.js - the CAS post chain of Bridge.tsx as ONE reusable composer in plain three.js (no React / R3F).
//
//   RenderPass -> InkPass (world ink lines, its own Pass) -> LensBlur pre -> LensBlur main (CONVOLUTION effects, so each
//   gets its own EffectPass) -> one merged EffectPass [ Bloom (emissive only, ADD) + ToneMapping NEUTRAL + Grade
//   (+ Grain when enabled) ] -> the renderer's canvas.
//
// Why this order (Bridge.tsx): ink runs before the DOF so lines blur with what they belong to; bloom runs after the DOF
// so glows defocus with their source; the grade is display-referred, so it comes after the tone map. HalfFloat buffers,
// MSAA 4, renderer.toneMapping = NoToneMapping (the ToneMappingEffect does it), sRGB encoding on the last pass.
//
// One composer serves every take: render(scene, camera, ...) swaps scene and camera on every pass
// (EffectComposer.setMainScene / setMainCamera: RenderPass, InkPass and its world-only normal render, the EffectPasses'
// camera near / far for the lens blur's depth). Two takes can alternate inside one frame (dissolves) with no state
// leaking between them; the swap costs nothing when the take does not change.
//
// Pixel sizes: every pixel-sized parameter is given at 1080x1920 and multiplied by H / 1920 inside the effects
// (InkPass widths: pxScale; LensBlur CoC: resolution.y / 1920; Bloom: the MIP chain always starts at 540x960 for 9:16;
// grain cells), so 540x960 stills, 1080x1920 previews and the 1440x2560 final show the same picture.
//
// Deterministic: fixed lens sample pattern, no timer (the composer runs with delta 0), grain seeded by the frame number.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, BlendFunction } from 'postprocessing';
import { InkPass, NOINK, noInkFallback, INK_DEFAULTS } from './ink.js';
import { LensBlur, GrainEffect, CINF_MIN } from './lensblur.js';
import { GradeEffect, GRADES, GRADE_STRENGTH, resolveGrade } from './grade.js';

export { NOINK, noInkFallback, INK_DEFAULTS, GRADES, GRADE_STRENGTH, resolveGrade, CINF_MIN };

/** Bridge.tsx values (CAS SKILL "Final look values": bloom thr 1.0, int .5, 6 levels, radius .6; lens maxCoC 24 px at
 *  1080x1920, near side x1.2; grain 2.5 % / 1.5 px cells, OFF by default: the reference measures no grain). */
export const BLOOM = Object.freeze({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
export const LENS = Object.freeze({ maxCoC: 24, nearScale: 1.2 });
export const GRAIN = Object.freeze({ amount: 0.025, cellPx: 1.5 });

/** Bloom for emissive sources only (depth.md 6.4). Its MIP chain always starts at 540x960 (half of 1080x1920),
 *  whatever the output size, so the glow keeps the same size relative to the frame (e-fold ~30 px at 1080p,
 *  ~1.5 % of the frame height) at 540, 1080 and 1440 widths. ADD blend: HDR-safe (SCREEN darkens values > 1). */
export function makeBloom() {
  const b = new BloomEffect({ ...BLOOM });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  mip.setSize = (w, h) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return b;
}

const _fwd = new THREE.Vector3(), _pos = new THREE.Vector3(), _pt = new THREE.Vector3();
/** focus as metres along the view axis; a world point ([x,y,z] or Vector3) is projected onto the view axis (Bridge.tsx) */
export function focusDistance(focus, camera) {
  let d = 10;
  if (typeof focus === 'number') d = focus;
  else if (focus && (focus.isVector3 || Array.isArray(focus))) {
    camera.getWorldDirection(_fwd); camera.getWorldPosition(_pos);
    if (focus.isVector3) _pt.copy(focus); else _pt.fromArray(focus);
    d = _pt.sub(_pos).dot(_fwd);
  }
  return Math.max(0.3, Number.isFinite(d) ? d : 10);
}

/**
 * createPost(renderer, { width, height, msaa = 4, ink = true, dof = true, bloom = true, grade = true, grain = false })
 *   -> { render(scene, camera, opts), setSize(w, h), dispose(), composer, fx, passes, width, height }
 * The creation flags decide which passes exist (false = the pass is never built: no cost). Sets
 * renderer.toneMapping = NoToneMapping and outputColorSpace = SRGB; the composer also sets renderer.autoClear = false.
 */
export function createPost(renderer, { width, height, msaa = 4, ink = true, dof = true, bloom = true, grade = true, grain = false } = {}) {
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cur = renderer.getSize(new THREE.Vector2());
  const size = { width: width || cur.x, height: height || cur.y };

  // placeholders until the first render() swaps in a real scene / camera
  const scene0 = new THREE.Scene(), cam0 = new THREE.PerspectiveCamera(40, size.width / size.height, 0.2, 1500);
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: msaa });
  const renderPass = new RenderPass(scene0, cam0);
  composer.addPass(renderPass);

  const fx = { ink: null, lens: null, bloom: null, tone: null, grade: null, grain: null };
  const passes = { render: renderPass, ink: null, lensPre: null, lensMain: null, final: null };
  if (ink) { fx.ink = passes.ink = new InkPass(null, null); composer.addPass(fx.ink); }
  if (dof) {
    fx.lens = new LensBlur({ ...LENS });
    passes.lensPre = new EffectPass(cam0, fx.lens.pre); composer.addPass(passes.lensPre);
    passes.lensMain = new EffectPass(cam0, fx.lens.main); composer.addPass(passes.lensMain);
  }
  const merged = [];
  if (bloom) merged.push(fx.bloom = makeBloom());
  merged.push(fx.tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }));
  if (grade) merged.push(fx.grade = new GradeEffect(GRADES.day, GRADE_STRENGTH.day));
  if (grain) merged.push(fx.grain = new GrainEffect({ ...GRAIN }));
  passes.final = new EffectPass(cam0, ...merged);
  composer.addPass(passes.final); // last pass: renders to the canvas (sRGB encoded)
  composer.setSize(size.width, size.height, false);

  let curScene = null, curCam = null, curNear = NaN, curFar = NaN, curPersp = null, gradeKey, inkKey = '';

  /**
   * Render one take through the chain onto the renderer's canvas.
   *   focus       metres along the view axis (or a world point [x,y,z] / Vector3); clamped to >= 0.3. Default 10.
   *   cInf        lens blur-disc radius in px at 1080x1920 for things at infinity; < 0.25 = sharp (lens passes skipped)
   *   grade       preset name ('day' 'golden' 'night' 'overcast' 'interior') | GradeParams | null (no grade) |
   *               [a, b, t] blend of two of those. Default 'day'. Strength = GRADE_STRENGTH[name] (1 for params) x gradeAmount
   *   gradeAmount 0..1 (more extrapolates)
   *   exposure    linear multiplier applied right before the Neutral tone map (to scene + bloom; renderer.toneMappingExposure)
   *   ink         false skips the ink pass for this call; an InkOptions object (cas/ink.js, e.g. { concaveGain: 0 } for
   *               room interiors: the reference never inks wall / floor joins) inks this call with INK_DEFAULTS + it;
   *               { debug: 1 } shows the ink mask, { debug: 2 } the world normals
   *   frame       grain seed (only with grain on): the same frame always renders the same grain
   *   bloom       false = no glow for this call (intensity 0, exact); extra A/B switch, not in the DESIGN contract
   *   inkFallback true runs noInkFallback(scene) first, like Bridge.tsx did every frame (cheap, idempotent)
   */
  function render(scene, camera, { focus = 10, cInf = 0, grade: g = 'day', gradeAmount = 1, exposure = 1, ink: inkOn = true,
    frame = 0, bloom: bloomOn = true, inkFallback = true } = {}) {
    if (scene !== curScene) { composer.setMainScene(scene); curScene = scene; }
    const persp = !!camera.isPerspectiveCamera;
    if (camera !== curCam || camera.near !== curNear || camera.far !== curFar || persp !== curPersp) {
      composer.setMainCamera(camera); // RenderPass + InkPass camera, EffectPass cameraNear / cameraFar / PERSPECTIVE_CAMERA
      curCam = camera; curNear = camera.near; curFar = camera.far; curPersp = persp;
    }
    camera.layers.enable(NOINK); // cards, sky, clouds, smoke are drawn by the main render (and cast their shadows)

    if (fx.ink) {
      fx.ink.enabled = inkOn !== false && inkOn !== null && inkOn !== 0;
      if (fx.ink.enabled) {
        const o = typeof inkOn === 'object' ? inkOn : null;
        const key = o ? JSON.stringify(o) : '';
        if (key !== inkKey) { const { debug, ...rest } = o || {}; fx.ink.set({ ...INK_DEFAULTS, ...rest }); inkKey = key; }
        fx.ink.debug = (o && o.debug) || 0;
        if (inkFallback !== false) noInkFallback(scene);
      }
    }
    if (fx.lens) {
      const on = Number(cInf) >= CINF_MIN; // below that the shader copies its input: skip both passes (same picture)
      passes.lensPre.enabled = passes.lensMain.enabled = on;
      fx.lens.cInf = on ? Number(cInf) : 0;
      if (on) fx.lens.focus = focusDistance(focus, camera);
    }
    if (fx.bloom) fx.bloom.intensity = bloomOn === false ? 0 : BLOOM.intensity;
    if (fx.grade) {
      const r = resolveGrade(g === undefined ? 'day' : g);
      if (r.key !== null && r.key !== gradeKey) { fx.grade.set(r.p, r.q, r.t); gradeKey = r.key; }
      fx.grade.amount = Math.max(0, r.strength * (Number.isFinite(gradeAmount) ? gradeAmount : 1));
    }
    if (fx.grain) fx.grain.seed = frame;

    const exposure0 = renderer.toneMappingExposure;
    renderer.toneMappingExposure = Number.isFinite(exposure) ? exposure : 1;
    try { composer.render(0); } finally { renderer.toneMappingExposure = exposure0; }
  }

  function setSize(w, h) {
    size.width = w; size.height = h;
    composer.setSize(w, h, false);
  }

  function dispose() {
    composer.dispose();
    curScene = curCam = null;
  }

  return {
    render, setSize, dispose, composer, fx, passes,
    get width() { return size.width; },
    get height() { return size.height; },
  };
}
