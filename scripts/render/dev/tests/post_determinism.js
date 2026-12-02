// post_determinism.js - test (c): the same frame rendered twice gives identical pixels.
//   1. street take, everything on (ink, lens cInf 12, bloom, tone map, day grade) rendered, then a different take
//      (room: other camera / grade / ink options / exposure) in between, then the street frame again -> 0 px differ
//   2. a fresh composer renders the same frame -> 0 px differ (no hidden state in the first composer)
//   3. a 5-frame camera move rendered twice in a row (frames 0..4, then 0..4 again) -> every frame identical
//   4. grain ON (composer built with grain: true): frame 5, frame 6, frame 5 -> 5 == 5, 5 != 6 (seeded by `frame`)
// The sheet shows the street frame, the room frame, the |A1 - A2| difference x64 (must be black) and grain crops.
import * as THREE from 'three';
import { createPost } from '../../cas/post.js';
import { makeRenderer, buildSet, buildRoom, applyLook, snap, pixels, sheet, gpuName, diff } from './post_lib.js';

export default async function ({ W, H }) {
  const r = makeRenderer(W, H);
  const info = { gpu: gpuName(r), size: `${W}x${H}` };
  const A = buildSet({ light: 'day', W, H }), B = buildRoom({ light: 'interior', W, H });
  const oA = { focus: A.focus, cInf: 12, grade: 'day', frame: 3 };
  const oB = { focus: B.focus, cInf: 14, grade: 'interior', exposure: 1.1, frame: 4, ink: { concaveGain: 0 } };
  const take = (post, S, o) => { applyLook(S.look); post.render(S.scene, S.camera, o); return snap(r); };

  // 1. A, B, A through one composer
  const post = createPost(r, { width: W, height: H });
  const a1 = take(post, A, oA), b1 = take(post, B, oB), a2 = take(post, A, oA);
  const pa1 = pixels(a1), pa2 = pixels(a2);
  info['1. street, room in between, street again'] = diff(pa1, pa2);
  // 2. fresh composer
  const post2 = createPost(r, { width: W, height: H });
  info['2. fresh composer vs first'] = diff(pa1, pixels(take(post2, A, oA)));
  post2.dispose();
  // 3. a short camera move rendered twice
  const p0 = A.camera.position.clone(), q0 = A.camera.quaternion.clone();
  const pose = (f) => { A.camera.position.copy(p0).add(new THREE.Vector3(0.04 * f, 0.01 * f, -0.06 * f)); A.camera.quaternion.copy(q0); A.camera.rotateY(-0.004 * f); A.camera.updateMatrixWorld(); A.refresh(A.camera); };
  const run = () => [0, 1, 2, 3, 4].map((f) => { pose(f); return pixels(take(post, A, { ...oA, focus: A.focus, frame: f })); });
  const r1 = run(), r2 = run();
  info['3. frames 0..4 twice: max differing px over the 5 frames'] = Math.max(...r1.map((p, i) => diff(p, r2[i]).differing));
  info['3. sanity: frame 0 vs frame 4 differ'] = diff(r1[0], r1[4], 8).differing;
  pose(0);
  post.dispose();
  // 4. grain seeded by frame
  const pg = createPost(r, { width: W, height: H, grain: true });
  const g5 = take(pg, A, { ...oA, frame: 5 }), g6 = take(pg, A, { ...oA, frame: 6 }), g5b = take(pg, A, { ...oA, frame: 5 });
  info['4. grain frame 5 vs frame 5 again'] = diff(pixels(g5), pixels(g5b));
  info['4. grain frame 5 vs frame 6 (must differ)'] = diff(pixels(g5), pixels(g6));
  pg.dispose();

  // difference map x64
  const dm = document.createElement('canvas'); dm.width = W; dm.height = H;
  const g = dm.getContext('2d'), id = g.createImageData(W, H);
  for (let i = 0; i < pa1.d.length; i += 4) {
    for (let c = 0; c < 3; c++) id.data[i + c] = Math.min(255, Math.abs(pa1.d[i + c] - pa2.d[i + c]) * 64);
    id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const cw = Math.round(W * 0.18), ch = Math.round(cw * 16 / 9), cx = Math.round(W * 0.4), cy = Math.round(H * 0.35);
  return {
    canvas: sheet([
      { canvas: a1, label: 'street (1st render)' }, { canvas: b1, label: 'room (in between)' },
      { canvas: dm, label: '|1st - 3rd render| x64 (black = equal)' },
      { canvas: g5, sx: cx, sy: cy, sw: cw, sh: ch, label: 'grain on, frame 5 (crop)' },
      { canvas: g6, sx: cx, sy: cy, sw: cw, sh: ch, label: 'grain on, frame 6 (crop)' },
    ], { cols: 5, tileW: 360, tileH: 640 }),
    info,
  };
}
