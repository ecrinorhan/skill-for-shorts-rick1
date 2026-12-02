// post_perf.js - test (e): ms per frame through cas/post.js on the GPU (run at --w 1440 --h 2560 for the final size).
// The POST toy set (street, 6 houses, fences, lamp, 3 CAS cards, 2048 shadow map) with a slow camera move, so every
// frame re-renders the shadow map and the scene. Each frame = post.render() + a 1-pixel readPixels (GPU sync), i.e.
// the full GPU cost of the frame, not just command submission. 5 warm-up frames (shader compile), then N frames.
//   scene only        renderer.render(scene, camera) straight to the canvas (no composer, no MSAA): the floor
//   all on            ink + lens (cInf 12) + bloom + Neutral + grade, MSAA 4, HalfFloat  <- the production setting
//   all on, cInf 0    lens passes skipped (wides / establishing shots)
//   ink off / bloom off / grade null      per-call switches
//   dissolve          two takes through the same composer in one frame (A all on + B all on), like stage.js
// Reports mean / median / p95 ms per variant and the cost of each pass by subtraction.
import * as THREE from 'three';
import { createPost } from '../../cas/post.js';
import { makeRenderer, buildSet, buildRoom, applyLook, snap, gpuName, finish } from './post_lib.js';

export default async function ({ W, H, arg }) {
  const N = (arg && arg.n) || 40;
  const r = makeRenderer(W, H);
  const info = { gpu: gpuName(r), size: `${W}x${H}`, frames: N };
  const A = buildSet({ light: 'day', W, H }), B = buildRoom({ light: 'interior', W, H });
  const post = createPost(r, { width: W, height: H });
  const p0 = A.camera.position.clone();
  const pose = (f) => { A.camera.position.copy(p0).add(new THREE.Vector3(0.01 * f, 0, -0.02 * f)); A.camera.updateMatrixWorld(); A.refresh(A.camera); };
  const oA = (f) => ({ focus: A.focus, cInf: 12, grade: 'day', frame: f });
  const variants = {
    'scene only (no post)': (f) => { r.setRenderTarget(null); r.render(A.scene, A.camera); },
    'all on': (f) => post.render(A.scene, A.camera, oA(f)),
    'all on, cInf 0 (lens skipped)': (f) => post.render(A.scene, A.camera, { ...oA(f), cInf: 0 }),
    'ink off': (f) => post.render(A.scene, A.camera, { ...oA(f), ink: false }),
    'bloom off': (f) => post.render(A.scene, A.camera, { ...oA(f), bloom: false }),
    'grade null': (f) => post.render(A.scene, A.camera, { ...oA(f), grade: null }),
    'dissolve (2 takes, all on)': (f) => {
      applyLook(A.look); post.render(A.scene, A.camera, oA(f));
      applyLook(B.look); post.render(B.scene, B.camera, { focus: B.focus, cInf: 14, grade: 'interior', frame: f });
      applyLook(A.look);
    },
  };
  applyLook(A.look);
  const stats = {};
  for (const [name, fn] of Object.entries(variants)) {
    for (let f = 0; f < 5; f++) { pose(f); fn(f); finish(r); }        // warm-up (compiles shaders)
    const ms = [];
    for (let f = 0; f < N; f++) {
      pose(f);
      const t0 = performance.now(); fn(f); finish(r); ms.push(performance.now() - t0);
    }
    ms.sort((a, b) => a - b);
    stats[name] = { mean: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1), median: +ms[ms.length >> 1].toFixed(1), p95: +ms[Math.floor(ms.length * 0.95)].toFixed(1) };
  }
  info.ms = stats;
  const m = (k) => stats[k].median;
  info.passCost_ms_median = {
    'composer (MSAA HalfFloat scene + bloom + tone map + grade) over scene-only': +(m('all on, cInf 0 (lens skipped)') - (m('all on') - m('ink off')) - m('scene only (no post)')).toFixed(1),
    'ink pass': +(m('all on') - m('ink off')).toFixed(1),
    'lens pre + main (cInf 12)': +(m('all on') - m('all on, cInf 0 (lens skipped)')).toFixed(1),
    'bloom intensity 0 saves (mip chain still runs)': +(m('all on') - m('bloom off')).toFixed(1),
  };
  info.fps_all_on = +(1000 / stats['all on'].mean).toFixed(1);
  pose(0); post.render(A.scene, A.camera, oA(0)); finish(r);
  const c = snap(r, Math.round(W / 2), Math.round(H / 2));
  post.dispose();
  return { canvas: c, info };
}
