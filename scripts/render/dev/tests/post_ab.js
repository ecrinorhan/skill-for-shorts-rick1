// post_ab.js - test (a): A/B of the post chain on the POST toy set (CAS cards on NOINK).
//   default        : sheet of 8 tiles: all on | ink off | dof off | bloom off | grade off | all off | exposure 1.35 |
//                    ink mask (per-call switches)
//                    + info: per-call "all off" vs a composer built with every flag false (must match up to the grade's
//                    amount-0 round trip), and cInf 0 with the lens passes skipped vs forced on (must be identical)
//   {"mode":"cards"}: the NOINK check: a NOINK character card, an effect card (alpha-tested MeshBasicMaterial left on
//                    layer 0: noInkFallback must move it to NOINK) and a control card on layer 0, in front of a plain
//                    wall, ink on vs off; counts pixels the world ink darkened around each card (NOINK must be 0)
//   {"mode":"full","v":k}: tile k of the default sheet at full size
import * as THREE from 'three';
import { createPost, NOINK } from '../../cas/post.js';
import { twoTone } from '../../cas/shade.js';
import { OFFICER, PARENT } from '../../cas/toon.js';
import { makeRenderer, buildSet, applyLook, look, snap, pixels, sheet, gpuName, makeCard, diff, lumaOf, finish } from './post_lib.js';

const VARIANTS = [
  ['all on', {}],
  ['ink off', { ink: false }],
  ['dof off (cInf 0)', { cInf: 0 }],
  ['bloom off', { bloom: false }],
  ['grade off (null)', { grade: null }],
  ['all off', { ink: false, cInf: 0, bloom: false, grade: null }],
  ['exposure 1.35', { exposure: 1.35 }],
  ['ink mask (debug 1, sharp, no grade)', { ink: { debug: 1 }, cInf: 0, grade: null }],
];

export default async function ({ W, H, arg }) {
  const mode = (arg && arg.mode) || 'ab';
  const r = makeRenderer(W, H);
  const info = { gpu: gpuName(r), size: `${W}x${H}` };
  if (mode === 'cards') return cardsCheck(r, W, H, info);

  const set = buildSet({ light: 'day', W, H });
  applyLook(set.look);
  const post = createPost(r, { width: W, height: H });
  const base = { focus: set.focus, cInf: 12, grade: 'day' };
  info.focus = +set.focus.toFixed(2);
  const tiles = [], px = [];
  for (const [label, o] of VARIANTS) {
    const t0 = performance.now();
    post.render(set.scene, set.camera, { ...base, ...o }); finish(r);
    info['ms ' + label] = +(performance.now() - t0).toFixed(1);
    const c = snap(r); tiles.push({ canvas: c, label }); px.push(pixels(c));
  }
  // per-call "everything off" vs a composer that never built those passes
  const bare = createPost(r, { width: W, height: H, ink: false, dof: false, bloom: false, grade: false });
  bare.render(set.scene, set.camera, { focus: set.focus, cInf: 12, grade: 'day' });
  info['all off (per call) vs built without passes'] = diff(px[5], pixels(snap(r)));
  bare.dispose();
  for (let i = 1; i < VARIANTS.length; i++) info['all on vs ' + VARIANTS[i][0]] = diff(px[0], px[i], 2);
  // cInf 0: lens passes skipped (default) vs forced on (the shader copies its input): must be identical
  post.render(set.scene, set.camera, { ...base, cInf: 0 }); const skipped = pixels(snap(r));
  const render0 = post.composer.render;
  post.composer.render = function (d) { post.passes.lensPre.enabled = post.passes.lensMain.enabled = true; return render0.call(this, d); };
  post.render(set.scene, set.camera, { ...base, cInf: 0 }); const forced = pixels(snap(r));
  post.composer.render = render0;
  info['cInf 0: lens skipped vs lens passes forced on'] = diff(skipped, forced);
  post.dispose();
  if (mode === 'full') return { canvas: tiles[(arg && arg.v) || 0].canvas, info };
  return { canvas: sheet(tiles, { cols: 4, tileW: 405, tileH: 720 }), info };
}

/** NOINK contract: a card on NOINK gets no world ink at all; a control card on layer 0 shows what the ink would do */
function cardsCheck(r, W, H, info) {
  const L = look('day'); applyLook(L);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#9fc2ea');
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.2, 1500); cam.position.set(0, 1.25, 0); cam.lookAt(0, 1.15, -9.5);
  cam.layers.enable(NOINK);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(60, 40, 1), twoTone(new THREE.MeshLambertMaterial({ color: '#e9d8b4' })));
  wall.position.set(0, 0, -14); scene.add(wall);
  const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(30, 40, 30); scene.add(sun, sun.target);
  const a = makeCard(OFFICER, { expr: 'stern', seed: 3 }); a.position.set(-0.66, 0, -9.5); scene.add(a);                      // NOINK (default)
  const b = makeCard(PARENT, { expr: 'neutral', seed: 7, noink: false, depthMat: false }); b.position.set(0.66, 0, -9.5); scene.add(b); // control: layer 0
  // effect card (like a CAS 'burst' FxCard): alpha-tested MeshBasicMaterial, deliberately left on layer 0
  const fxc = document.createElement('canvas'); fxc.width = fxc.height = 256; const fg = fxc.getContext('2d');
  fg.fillStyle = '#ffd23a'; fg.strokeStyle = '#241726'; fg.lineWidth = 10; fg.beginPath();
  for (let i = 0; i < 16; i++) { const a2 = (i / 16) * Math.PI * 2, rr = i % 2 ? 60 : 118; fg.lineTo(128 + Math.cos(a2) * rr, 128 + Math.sin(a2) * rr); }
  fg.closePath(); fg.fill(); fg.stroke();
  const fxTex = new THREE.CanvasTexture(fxc); fxTex.colorSpace = THREE.SRGBColorSpace;
  const fx = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: fxTex, alphaTest: 0.5, side: THREE.DoubleSide }));
  fx.position.set(0, 2.55, -9.5); scene.add(fx);
  const fxLayersBefore = fx.layers.mask;
  for (const c of [a, b]) { c.userData.face(cam); c.userData.mesh.castShadow = false; }
  const post = createPost(r, { width: W, height: H });
  const opts = { cInf: 0, grade: null, inkFallback: true };
  post.render(scene, cam, { ...opts, ink: true }); const on = snap(r);
  post.render(scene, cam, { ...opts, ink: false }); const off = snap(r);
  const pOn = pixels(on), pOff = pixels(off);
  // screen box of each card quad (+ 12 px margin at 1080 scale)
  const box = (g) => {
    const m = g.userData.mesh; m.updateWorldMatrix(true, false);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3(x * 0.648, y * 1.08, 0).applyMatrix4(m.matrixWorld).project(cam));
    const xs = pts.map((p) => (p.x * 0.5 + 0.5) * W), ys = pts.map((p) => (0.5 - p.y * 0.5) * H), k = 12 * H / 1920;
    return [Math.floor(Math.min(...xs) - k), Math.floor(Math.min(...ys) - k), Math.ceil(Math.max(...xs) + k), Math.ceil(Math.max(...ys) + k)];
  };
  const count = ([x0, y0, x1, y1]) => {
    let n = 0, dmax = 0;
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      const i = (y * W + x) * 4, d = lumaOf(pOff.d, i) - lumaOf(pOn.d, i);
      if (d > 0.03) n++; if (d > dmax) dmax = d;
    }
    return { box: [x0, y0, x1, y1], inkedPixels: n, maxDarkening: +dmax.toFixed(3) };
  };
  info.noinkCard = count(box(a)); info.controlCardLayer0 = count(box(b));
  const fb = (() => { fx.updateWorldMatrix(true, false); const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3(x * 0.45, y * 0.45, 0).applyMatrix4(fx.matrixWorld).project(cam));
    const xs = pts.map((p) => (p.x * 0.5 + 0.5) * W), ys = pts.map((p) => (0.5 - p.y * 0.5) * H), k = 12 * H / 1920;
    return [Math.floor(Math.min(...xs) - k), Math.floor(Math.min(...ys) - k), Math.ceil(Math.max(...xs) + k), Math.ceil(Math.max(...ys) + k)]; })();
  info.effectCard = { ...count(fb), layersBefore: fxLayersBefore, layersAfterFallback: fx.layers.mask };
  info.noinkCardLayers = a.userData.mesh.layers.mask; info.controlLayers = b.userData.mesh.layers.mask;
  info.wholeFrameDiff = diff(pOn, pOff, 8);
  // visual: diff map (white = world ink darkened this pixel)
  const dm = document.createElement('canvas'); dm.width = W; dm.height = H; const g = dm.getContext('2d'); const id = g.createImageData(W, H);
  for (let i = 0; i < pOn.d.length; i += 4) { const d = Math.max(0, lumaOf(pOff.d, i) - lumaOf(pOn.d, i)); const v = d > 0.03 ? 255 : Math.round(d * 2000); id.data[i] = v; id.data[i + 1] = v; id.data[i + 2] = v; id.data[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  post.dispose();
  return { canvas: sheet([{ canvas: on, label: 'ink on: NOINK card (L), fx card, layer-0 control (R)' }, { canvas: off, label: 'ink off' }, { canvas: dm, label: 'darkened by world ink (white)' }], { cols: 3, tileW: 540, tileH: 960 }), info };
}
