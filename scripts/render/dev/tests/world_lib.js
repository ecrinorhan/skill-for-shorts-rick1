// world_lib.js — shared helpers for the WORLD tests: the CAS post chain (copied from smoke.js: ink -> lens pre ->
// lens main -> bloom + Neutral tone map + grade, HalfFloat, MSAA 4) and frame measurements with the same definitions
// as references/cas/reports/grade.md (540x960 grid, Y' = Rec.709 luma on sRGB values, ink = black top-hat 7x7 > .12
// and Y' < .30, lit chroma = C*ab over L* 40-85 non-ink pixels).
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, BlendFunction } from 'postprocessing';
import { InkPass, NOINK } from '../../cas/ink.js';
import { LensBlur } from '../../cas/lensblur.js';
import { GradeEffect, GRADES } from '../../cas/grade.js';
import { createPost } from '../../cas/post.js';

/** grades for the presets the POST owner has not added yet (proposals; identity curve = ungraded) */
export const GRADE_PROPOSALS = {
  night: { ky: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1], sat: [1.0, 1.0, 1.0], tintS: [0.0, 0.0], tintM: [0, 0], tintH: [0, 0], vig: [0.3, 0.3] },
  overcast: { ky: [0, 0.1, 0.27, 0.56, 0.8, 0.93, 1], sat: [1.0, 1.05, 1.0], tintS: [0.006, 0.004], tintM: [0, 0], tintH: [0, 0], vig: [0.12, 0.45] },
  interior: { ky: [0, 0.1, 0.26, 0.53, 0.78, 0.92, 1], sat: [1.0, 1.04, 1.0], tintS: [0.0, 0.012], tintM: [0, 0], tintH: [0, 0], vig: [0.22, 0.4] },
};
export const gradeParams = (name) => (typeof name === 'object' && name ? name : GRADES[name] || GRADE_PROPOSALS[name] || GRADES.day);

/** renderer + the production post chain (cas/post.js createPost, as stage.js builds it) for one canvas of W x H.
 *  render(scene, camera, { focus, cInf, grade, gradeAmount, ink }) -> canvas. o.local = true: the old local copy. */
export function makePost(W, H, o = {}) {
  if (o.local) return makePostLocal(W, H, o);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const post = createPost(renderer, { width: W, height: H, msaa: o.msaa ?? 4 });
  return {
    renderer, canvas, post,
    render(scene, camera, r = {}) {
      post.render(scene, camera, { focus: r.focus ?? 10, cInf: r.cInf ?? 0, grade: r.grade === undefined ? 'day' : r.grade, gradeAmount: r.gradeAmount ?? 1, ink: r.ink ?? true, exposure: r.exposure ?? 1, bloom: r.bloom ?? true });
      return canvas;
    },
    gpu() { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; },
  };
}

function makePostLocal(W, H, o = {}) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  let comp = null, ink = null, lens = null, grade = null, rp = null, curScene = null, curCam = null;
  const build = (scene, camera) => {
    comp = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: o.msaa ?? 4 });
    rp = new RenderPass(scene, camera); comp.addPass(rp);
    ink = new InkPass(scene, camera); comp.addPass(ink);
    lens = new LensBlur({ maxCoC: 24, nearScale: 1.2 });
    comp.addPass(new EffectPass(camera, lens.pre)); comp.addPass(new EffectPass(camera, lens.main));
    const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
    grade = new GradeEffect(GRADES.day, 1);
    comp.addPass(new EffectPass(camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), grade));
    comp.setSize(W, H);
    curScene = scene; curCam = camera;
  };
  return {
    renderer, canvas,
    render(scene, camera, r = {}) {
      if (!comp || scene !== curScene || camera !== curCam) { if (comp) comp.dispose(); build(scene, camera); }
      camera.layers.enable(NOINK);
      lens.focus = r.focus ?? 10; lens.cInf = r.cInf ?? 0;
      grade.set(gradeParams(r.grade || 'day')); grade.amount = r.gradeAmount ?? 1;
      comp.render();
      return canvas;
    },
    gpu() { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; },
  };
}

// ------------------------------------------------------------------ measurement (grade.md definitions)
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const LUT = new Float32Array(256); for (let i = 0; i < 256; i++) LUT[i] = s2l(i / 255);
const fLab = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
export function lab(r8, g8, b8) {
  const r = LUT[r8], g = LUT[g8], b = LUT[b8];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const fx = fLab(X), fy = fLab(Y), fz = fLab(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const pct = (arr, p) => { if (!arr.length) return NaN; const a = Float32Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.max(0, Math.round(p / 100 * (a.length - 1))))]; };
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function boxFilter(src, w, h, k, fn) {           // separable max / min over a k x k window
  const r = k >> 1, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = src[y * w + x]; for (let d = -r; d <= r; d++) { const xx = Math.min(w - 1, Math.max(0, x + d)); m = fn(m, src[y * w + xx]); } tmp[y * w + x] = m; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = tmp[y * w + x]; for (let d = -r; d <= r; d++) { const yy = Math.min(h - 1, Math.max(0, y + d)); m = fn(m, tmp[yy * w + x]); } out[y * w + x] = m; }
  return out;
}

/** stats of a canvas / image resampled to 540x960. o.skip: [y0, y1) rows (in 960 rows) to leave out (captions) */
export function measure(src, o = {}) {
  const w = 540, h = 960, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, n = w * h, Y = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  const close = boxFilter(boxFilter(Y, w, h, 7, Math.max), w, h, 7, Math.min);
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (close[i] - Y[i] > 0.12 && Y[i] < 0.3) ink[i] = 1;
  const inkD = new Uint8Array(n);                // ink dilated by 1 px
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0; for (let dy = -1; dy <= 1 && !v; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && ink[yy * w + xx]) { v = 1; break; } }
    inkD[y * w + x] = v;
  }
  const skip = o.skip || [-1, -1];
  const all = [], non = [], litC = [], hues = []; let inkN = 0, cnt = 0, shA = 0, shB = 0, shN = 0, mA = 0, mB = 0, mN = 0, hA = 0, hB = 0, hN = 0;
  let vC = 0, vCn = 0, vK = 0, vKn = 0;
  for (let y = 0; y < h; y++) {
    if (y >= skip[0] && y < skip[1]) continue;
    for (let x = 0; x < w; x++) {
      const i = y * w + x; cnt++; all.push(Y[i]); if (ink[i]) inkN++;
      const rr = Math.hypot((x / w) * 2 - 1, (y / h) * 2 - 1) * Math.SQRT1_2;   // 1 at the corners (grade.md)
      if (rr < 0.3) { vC += Y[i]; vCn++; } else if (rr >= 0.9) { vK += Y[i]; vKn++; }
      if (inkD[i]) continue;
      non.push(Y[i]);
      const [L, a, b] = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      if (L >= 40 && L <= 85) litC.push(Math.hypot(a, b));
      if (Y[i] < 0.3) { shA += a; shB += b; shN++; } else if (Y[i] > 0.7) { hA += a; hB += b; hN++; } else { mA += a; mB += b; mN++; }
    }
  }
  // black / white point: mean RGB of the darkest / brightest 0.5 % (all pixels, grade.md)
  const order = Array.from(Y.keys()).sort((p, q) => Y[p] - Y[q]), k5 = Math.max(1, Math.round(n * 0.005));
  const meanRGB = (ids) => { let r = 0, gg = 0, b = 0; for (const i of ids) { r += d[i * 4]; gg += d[i * 4 + 1]; b += d[i * 4 + 2]; } return [r, gg, b].map((v) => Math.round(v / ids.length)); };
  const ab = (A, B, N) => (N ? [+(A / N).toFixed(1), +(B / N).toFixed(1)] : null);
  const rowMed = (y0, y1) => {               // median colour of rows y0..y1 (fractions of the height)
    const R = [], G = [], B = [];
    for (let y = Math.floor(y0 * h); y < Math.floor(y1 * h); y++) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]); }
    return hex(pct(R, 50), pct(G, 50), pct(B, 50));
  };
  const f3 = (v) => +v.toFixed(3);
  return {
    Yp1: f3(pct(all, 1)), Yp5: f3(pct(all, 5)), Yp25: f3(pct(all, 25)), Yp50: f3(pct(all, 50)), Yp75: f3(pct(all, 75)), Yp95: f3(pct(all, 95)), Yp99: f3(pct(all, 99)),
    nonInkP5: f3(pct(non, 5)), nonInkP50: f3(pct(non, 50)),
    litCp50: +pct(litC, 50).toFixed(1), litCp90: +pct(litC, 90).toFixed(1),
    inkFrac: f3(inkN / cnt), shadowAB: ab(shA, shB, shN), midAB: ab(mA, mB, mN), hiAB: ab(hA, hB, hN),
    shShare: f3(shN / Math.max(1, non.length)), hiShare: f3(hN / Math.max(1, non.length)),
    blackPt: meanRGB(order.slice(0, k5)), whitePt: meanRGB(order.slice(n - k5)),
    vignette: +((vK / Math.max(1, vKn)) / Math.max(1e-6, vC / Math.max(1, vCn))).toFixed(3),
    top10: rowMed(0, 0.1), rows10_20: rowMed(0.1, 0.2), rows20_30: rowMed(0.2, 0.3),
  };
}

/** median sRGB colour + Lab of a rectangle (fractions of the frame) */
export function patch(src, x0, y0, x1, y1) {
  const W = src.width, H = src.height, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
  const px = Math.floor(x0 * W), py = Math.floor(y0 * H), pw = Math.max(1, Math.floor((x1 - x0) * W)), ph = Math.max(1, Math.floor((y1 - y0) * H));
  const d = g.getImageData(px, py, pw, ph).data, R = [], G = [], B = [];
  for (let i = 0; i < d.length; i += 4) { R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]); }
  const r = pct(R, 50), gg = pct(G, 50), b = pct(B, 50), [L, a, bb] = lab(r, gg, b);
  return { hex: hex(r, gg, b), L: +L.toFixed(1), C: +Math.hypot(a, bb).toFixed(1), h: +((Math.atan2(bb, a) * 180 / Math.PI + 360) % 360).toFixed(0), Y: +((0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255).toFixed(3) };
}

/** relative luminance of an sRGB hex (for sky horizon / top ratios) */
export const lumOf = (hx) => { const c = new THREE.Color(hx); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

/** load an image from a URL */
export const loadImage = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('load ' + url)); im.src = url; });
