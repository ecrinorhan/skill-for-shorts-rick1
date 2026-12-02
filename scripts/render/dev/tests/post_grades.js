// post_grades.js - test (f): every grade preset (day golden night overcast interior) on the same POST toy set.
//   row 1: the set lit with the matching light preset (cas/lights.js LIGHTS + LOOK) and graded with the matching grade
//   row 2: the same light, grade null (what the grade starts from)
//   row 3: the day-lit set through each grade (isolates what each grade does on its own)
//   row 4: the POST toy room (post_lib buildRoom: warm walls, table lamp, one card) under the interior light with the
//          interior grade, without a grade, with the day grade, and the street under the night light with a night
//          grade at gradeAmount 0.5 (the strength dial)
// info: grade.md-style stats per tile (Y' percentiles, darkest-0.5 % RGB, zone a*/b* means, vignette corner/centre)
// to compare with the reference clusters in references/cas/reports/grade.md section 2 (day p50 .571, golden .516,
// night .243 / black point 9,10,38 / shadows -33 b*, interior .448 / black point 23,12,20).
// {"only":"night"} renders one preset's three tiles at full size side by side.
import { createPost, GRADES } from '../../cas/post.js';
import { makeRenderer, buildSet, buildRoom, applyLook, snap, pixels, sheet, gpuName, frameStats } from './post_lib.js';

const NAMES = ['day', 'golden', 'night', 'overcast', 'interior'];

export default async function ({ W, H, arg }) {
  const r = makeRenderer(W, H);
  const info = { gpu: gpuName(r), size: `${W}x${H}`, presets: Object.keys(GRADES) };
  const post = createPost(r, { width: W, height: H });
  const names = arg && arg.only ? [arg.only] : NAMES;
  const rows = [[], [], []];
  const day = buildSet({ light: 'day', W, H });
  for (const n of names) {
    const S = buildSet({ light: n, W, H });
    const o = { focus: S.focus, cInf: 12, frame: 0 };
    applyLook(S.look);
    post.render(S.scene, S.camera, { ...o, grade: n }); const g = snap(r);
    post.render(S.scene, S.camera, { ...o, grade: null }); const u = snap(r);
    applyLook(day.look);
    post.render(day.scene, day.camera, { ...o, focus: day.focus, grade: n }); const d = snap(r);
    rows[0].push({ canvas: g, label: `${n} light + ${n} grade` });
    rows[1].push({ canvas: u, label: `${n} light, no grade` });
    rows[2].push({ canvas: d, label: `day light + ${n} grade` });
    info[n] = { graded: frameStats(pixels(g)), ungraded: frameStats(pixels(u)), dayLitGraded: frameStats(pixels(d)) };
  }
  const extra = [];
  if (!(arg && arg.only)) {
    const R = buildRoom({ light: 'interior', W, H });
    applyLook(R.look);
    for (const [g, label] of [['interior', 'room: interior light + grade'], [null, 'room: interior light, no grade'], ['day', 'room: interior light + day grade']]) {
      post.render(R.scene, R.camera, { focus: R.focus, cInf: 14, grade: g }); const c = snap(r);
      extra.push({ canvas: c, label }); info['room ' + (g || 'none')] = frameStats(pixels(c));
    }
    const N = buildSet({ light: 'night', W, H }); applyLook(N.look);
    post.render(N.scene, N.camera, { focus: N.focus, cInf: 12, grade: 'night', gradeAmount: 0.5 }); const c = snap(r);
    extra.push({ canvas: c, label: 'night light + night grade x0.5' }); info['night gradeAmount .5'] = frameStats(pixels(c));
  }
  post.dispose();
  if (arg && arg.only) return { canvas: sheet([rows[0][0], rows[1][0], rows[2][0]], { cols: 3, tileW: 540, tileH: 960 }), info };
  return { canvas: sheet([...rows[0], ...rows[1], ...rows[2], ...extra], { cols: names.length, tileW: 360, tileH: 640, label: 26 }), info };
}
