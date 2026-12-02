// post_scale.js - test (d): the same calibration frame at 1080x1920, 540x960, 1440x2560 (and 1080 again after the
// resizes) through ONE composer resized with post.setSize(). Every pixel-sized parameter must scale with H / 1920:
//   ink EW near  - equivalent full-ink width of a silhouette at 6 m (ink on vs off), expected 5.1 px @1080
//   ink EW far   - the same at 90 m, expected 3.3 x farOpacity .95 = 3.1 px @1080
//   CoC ESF      - 10-90 % width of the 90 m edge (against the sky) blurred with focus 6 m, cInf 12 (CoC 11.2 px @1080)
//   bloom        - glow of an HDR sphere against a flat sky: excess luma at +4 / +10 / +20 / +40 px @1080 outside its
//                  rim, and the distance (px @1080) from +10 px to where the excess falls to 1/e of its +10 px value
// All lengths are reported in px at the output size and divided by H / 1920 ("@1080"): the @1080 columns must agree.
import * as THREE from 'three';
import { createPost, NOINK } from '../../cas/post.js';
import { makeRenderer, snap, pixels, sheet, gpuName, lumaOf, diff } from './post_lib.js';

const SIZES = [[1080, 1920], [540, 960], [1440, 2560], [1080, 1920]];

function calibScene() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#9fc2ea');
  const cam = new THREE.PerspectiveCamera(38, 9 / 16, 0.2, 1500); cam.position.set(0, 0, 0); cam.lookAt(0, 0, -1); cam.layers.enable(NOINK);
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 19.7), new THREE.MeshBasicMaterial({ color: '#e9d8b4' }));
  p1.position.set(-0.6, -0.3 - 19.7 / 2, -6); scene.add(p1);                          // x -1.0 .. -0.2, top at y -0.3 (6 m)
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(38.5, 200), new THREE.MeshBasicMaterial({ color: '#c8765a' }));
  p2.position.set(1.5 + 38.5 / 2, 0, -90); scene.add(p2);                             // left edge x 1.5 (90 m)
  const sun = new THREE.Mesh(new THREE.SphereGeometry(1.0, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5, 3) }));
  sun.position.set(-4, 15, -80); scene.add(sun);                                       // HDR emissive against the sky
  return { scene, cam, p1, p2, sun };
}
const toPx = (v, cam, W, H) => { const p = v.clone().project(cam); return [(p.x * 0.5 + 0.5) * W, (0.5 - p.y * 0.5) * H]; };

export default async function () {
  const r = makeRenderer(1080, 1920);
  const info = { gpu: gpuName(r) };
  const S = calibScene();
  const post = createPost(r, { width: 1080, height: 1920 });
  const rows = [], tiles = [], crops = [];
  let first1080 = null;
  for (const [W, H] of SIZES) {
    post.setSize(W, H); S.cam.aspect = W / H; S.cam.updateProjectionMatrix();
    const s = H / 1920;
    const shot = (o) => { post.render(S.scene, S.cam, { grade: null, ...o }); return pixels(snap(r)); };
    const inkOn = shot({ cInf: 0 }), inkOff = shot({ cInf: 0, ink: false }), dof = shot({ cInf: 12, focus: 6, ink: false });
    const full = shot({ cInf: 12, focus: 6 });
    // one screen row through both plates: y = -1.2 m at 6 m is the same view ray as y = -18 m at 90 m
    const yRow = Math.round(toPx(new THREE.Vector3(0, -1.2, -6), S.cam, W, H)[1]);
    const xNear = toPx(new THREE.Vector3(-1.0, -1.2, -6), S.cam, W, H)[0];               // p1 left silhouette (sky left of it)
    const xFar = toPx(new THREE.Vector3(1.5, -18, -90), S.cam, W, H)[0];                 // p2 left silhouette (sky left of it)
    const at = (p, x) => lumaOf(p.d, (yRow * W + x) * 4);
    // EW: sum of ink coverage a = (off - on) / (off - ink) over a window across the edge (ink luma ~0 after the chain)
    const ew = (x0) => {
      let a = 0; const k = Math.ceil(9 * s) + 3;
      for (let x = Math.floor(x0) - k; x <= Math.ceil(x0) + k; x++) {
        const off = at(inkOff, x), on = at(inkOn, x);
        a += Math.max(0, Math.min(1, (off - on) / Math.max(off - 0.004, 1e-3)));
      }
      return a;
    };
    // ESF 10-90 % width across the far edge in the DOF render (sky | red plate)
    const esf = (x0) => {
      const k = Math.ceil(45 * s), xs = [], L = [];
      for (let x = Math.floor(x0) - k; x <= Math.ceil(x0) + k; x++) { xs.push(x); L.push(at(dof, x)); }
      const a = L.slice(0, 4).reduce((p, q) => p + q) / 4, b = L.slice(-4).reduce((p, q) => p + q) / 4;
      const n = L.map((v) => (v - a) / (b - a));
      const cross = (t) => { for (let i = 1; i < n.length; i++) if (n[i - 1] < t && n[i] >= t) return xs[i - 1] + (t - n[i - 1]) / (n[i] - n[i - 1]); return NaN; };
      return cross(0.9) - cross(0.1);
    };
    // bloom: horizontal profile to the LEFT of the sphere (flat sky there), excess over the sky far away
    const [cx, cy] = toPx(S.sun.position, S.cam, W, H);
    const rim = cx - toPx(S.sun.position.clone().add(new THREE.Vector3(-1.0, 0, 0)), S.cam, W, H)[0];
    const glow = (d1080) => lumaOf(inkOff.d, (Math.round(cy) * W + Math.round(cx - rim - d1080 * s)) * 4);
    const bg = glow(300);
    const ex = (d1080) => glow(d1080) - bg;
    let efold = NaN; const e10 = ex(10);
    for (let d = 10; d < 290; d += 0.25) if (ex(d) < e10 / Math.E) { efold = d - 10; break; }
    const eN = ew(xNear), eF = ew(xFar), es = esf(xFar);
    rows.push({
      size: `${W}x${H}`, s: +s.toFixed(4),
      ewNear_px: +eN.toFixed(2), ewNear_at1080: +(eN / s).toFixed(2),
      ewFar_px: +eF.toFixed(2), ewFar_at1080: +(eF / s).toFixed(2),
      cocEsf_px: +es.toFixed(2), cocEsf_at1080: +(es / s).toFixed(2),
      sunRim_at1080: +(rim / s).toFixed(1),
      bloomExcess_4_10_20_40_at1080: [4, 10, 20, 40].map((d) => +ex(d).toFixed(3)),
      bloomEfold_at1080: +efold.toFixed(1),
    });
    const c = snap(r); tiles.push({ canvas: c, label: `${W}x${H} (cInf 12, ink, bloom)` });
    // the same frame-relative crop (near plate corner + far blurred edge), shown at one display size
    const sw = Math.round(0.3 * W), sh = Math.round(0.3 * W * 16 / 9);
    crops.push({ canvas: c, sx: Math.round(0.48 * W - sw / 2), sy: Math.round(0.57 * H - sh / 2), sw, sh, label: `${W}x${H} crop (same frame region)` });
    if (W === 1080 && !first1080) first1080 = full; else if (W === 1080) info['1080 before vs after resizing to 540 / 1440 and back'] = diff(first1080, full);
  }
  info.rows = rows;
  post.dispose();
  return { canvas: sheet([...tiles.slice(0, 3), ...crops.slice(0, 3)], { cols: 3, tileW: 540, tileH: 960 }), info };
}
