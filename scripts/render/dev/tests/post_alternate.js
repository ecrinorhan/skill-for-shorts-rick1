// post_alternate.js - test (b): two different takes (street: day light, fog, fov 38, near .2 / far 1500, DOF 12 px;
// room: interior light, no fog, fov 50, near .05 / far 120, DOF 14 px, exposure 1.1, interior ink { concaveGain: 0 })
// rendered ALTERNATELY through ONE composer, against references rendered by a fresh composer per take.
// Every alternate render must equal its reference pixel for pixel (scene / camera / fog / near-far / grade / ink state
// swapped correctly on every pass, including InkPass's own world-only normal render).
import { createPost } from '../../cas/post.js';
import { makeRenderer, buildSet, buildRoom, applyLook, snap, pixels, sheet, gpuName, diff } from './post_lib.js';

export default async function ({ W, H }) {
  const r = makeRenderer(W, H);
  const info = { gpu: gpuName(r), size: `${W}x${H}` };
  const A = buildSet({ light: 'day', W, H }), B = buildRoom({ light: 'interior', W, H });
  const oA = { focus: A.focus, cInf: 12, grade: 'day', frame: 3 };
  const oB = { focus: B.focus, cInf: 14, grade: 'interior', exposure: 1.1, frame: 4, ink: { concaveGain: 0 } };
  info.focus = { A: +A.focus.toFixed(2), B: +B.focus.toFixed(2) };
  const take = (post, S, o) => { applyLook(S.look); post.render(S.scene, S.camera, o); return snap(r); };

  // one composer, alternating A B A B A (like a dissolve renders both takes in one frame)
  const post = createPost(r, { width: W, height: H });
  const seq = [['A', A, oA], ['B', B, oB], ['A', A, oA], ['B', B, oB], ['A', A, oA]].map(([n, S, o]) => ({ n, c: take(post, S, o) }));
  post.dispose();
  // references: a fresh composer per take, rendered once
  const pA = createPost(r, { width: W, height: H }); const refA = take(pA, A, oA); pA.dispose();
  const pB = createPost(r, { width: W, height: H }); const refB = take(pB, B, oB); pB.dispose();
  const RA = pixels(refA), RB = pixels(refB);
  seq.forEach((s, i) => { info[`alt #${i + 1} (${s.n}) vs fresh ${s.n}`] = diff(pixels(s.c), s.n === 'A' ? RA : RB); });
  info['A vs B (sanity: must differ)'] = diff(RA, RB, 8);
  return { canvas: sheet([{ canvas: seq[0].c, label: 'alt #1 street' }, { canvas: seq[1].c, label: 'alt #2 room' },
    { canvas: refA, label: 'fresh composer: street' }, { canvas: refB, label: 'fresh composer: room' }], { cols: 4, tileW: 540, tileH: 960 }), info };
}
