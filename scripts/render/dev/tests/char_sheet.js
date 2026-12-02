// char_sheet.js — the CAS drawing driven by the RICK pose vocabulary, on a 2D canvas (no WebGL needed).
// One section per run (labelled cells); every cell is also bounds-checked: pixels outside the 600 x 1000 design card and
// the lowest drawn pixel (soles must sit at y ~975 unless the pose leaves the ground).
//   node scripts/render/dev/harness.mjs dev/tests/char_sheet.js .dev/char/sheet_poses.png --arg '{"section":"poses"}'
// sections: poses | gaits | faces | items | hats | details | builds | regress | zoom ({"section":"zoom","look":{..},"st":{..},"k":1})
import { Pen, drawToon, toonInfo, outfitOf, FACE_NAMES, ITEMS, bodyFront, bodySide, RIFLEMAN, OFFICER, KID, PARENT, townsfolk, soldier } from '../../cas/toon.js';
import { POSES, gait } from '../../cast.js';

const BG = '#cfd8e6';
const LOOKS = {
  rick: { skin: '#f2c9a0', top: '#3f6fb5', bottom: '#3b3f52', boots: '#3a2a20', hair: { style: 'short', color: '#5a3a22' } },
  keeper: { skin: '#e9b98f', top: '#7a3b2e', bottom: '#2f3a4a', boots: '#2a2420', build: 1.12, hair: { style: 'grey', color: '#d8d2c8' }, moustache: '#d8d2c8',
    hat: { type: 'brim', color: '#4a3a2a' }, detail: 'coat', detailColor: '#e0b54a' },
  soldier: { skin: '#f5c9a0', top: '#b33a3a', bottom: '#f1efe6', boots: '#241726', hat: { type: 'shako', color: '#2a2f45', band: '#f0c75e', plume: '#f4f0e6' }, detail: 'uniform', sash: '#f4f0e6', epaulettes: true },
  baker: { skin: '#ffe2c2', top: '#c25a7a', bottom: '#3b3f52', boots: '#5a3b2a', build: 0.9, hair: { style: 'side', color: '#a0522d' }, detail: 'apron' },
  kid: { ...KID },
};
const LIGHT = -120 * Math.PI / 180;
// suggested values for part 2 (RICK's salute / cower do not read: the forearm hangs down instead of reaching the brow / face)
const SUGGEST = { 'salute*': { ...POSES.salute, aF: [150, 70] }, 'cower*': { ...POSES.cower, aF: [130, 90], aB: [-130, -90] } };

/** draw one character cell; returns the bounds report */
function cell(g, x, y, cw, ch, look, st, label, opt = {}) {
  const k = opt.k ?? Math.min(cw / 600, (ch - 18) / 1000);
  g.save();
  g.beginPath(); g.rect(x, y, cw, ch); g.clip();
  if (opt.zoom) { const [zx, zy, zs] = opt.zoom; g.translate(x, y + 16); g.scale(k * zs, k * zs); g.translate(-zx, -zy); }
  else {
    g.translate(x + (cw - 600 * k) / 2, y + 16 + (ch - 18 - 1000 * k) / 2);
    g.scale(k, k);
    g.strokeStyle = 'rgba(40,40,80,.18)'; g.lineWidth = 2 / k; g.strokeRect(0, 0, 600, 1000);
    g.beginPath(); g.moveTo(0, 975); g.lineTo(600, 975); g.strokeStyle = 'rgba(40,40,80,.35)'; g.stroke();
  }
  const info = drawToon(new Pen(g), look, { light: LIGHT, ...st });
  g.restore();
  g.fillStyle = '#1c1c2a'; g.font = '13px sans-serif'; g.fillText(label, x + 4, y + 13);
  return { info, chk: opt.zoom ? null : bounds(look, st) };
}

/** pixels outside the 600 x 1000 card and the lowest drawn y (design units), at 0.25 px / unit with a 160-unit margin */
function bounds(look, st) {
  const kc = 0.25, m = 160, cv = document.createElement('canvas');
  cv.width = Math.round((600 + 2 * m) * kc); cv.height = Math.round((1000 + 2 * m) * kc);
  const g = cv.getContext('2d'); g.setTransform(kc, 0, 0, kc, m * kc, m * kc);
  drawToon(new Pen(g), look, { light: LIGHT, ...st });
  const d = g.getImageData(0, 0, cv.width, cv.height).data;
  let out = 0, maxY = -1e9, minY = 1e9;
  for (let j = 0; j < cv.height; j++) for (let i = 0; i < cv.width; i++) {
    if (d[(j * cv.width + i) * 4 + 3] < 40) continue;
    const X = i / kc - m, Y = j / kc - m;
    if (X < -2 || X > 602 || Y < -2 || Y > 1002) out++;
    if (Y > maxY) maxY = Y; if (Y < minY) minY = Y;
  }
  return { out, maxY: Math.round(maxY), minY: Math.round(minY) };
}

function sheet(cols, rows, cw, ch) {
  const out = document.createElement('canvas'); out.width = cols * cw; out.height = rows * ch;
  const g = out.getContext('2d'); g.fillStyle = BG; g.fillRect(0, 0, out.width, out.height);
  for (let i = 0; i <= cols; i++) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(i * cw, 0, 1, out.height); }
  return { out, g };
}

const VIEWS = [['F-1', { view: 'front', facing: -1 }], ['F0', { view: 'front', facing: 0 }], ['F+1', { view: 'front', facing: 1 }], ['S+1', { view: 'side', facing: 1 }], ['S-1', { view: 'side', facing: -1 }]];

export default async function ({ arg }) {
  const sec = (arg && arg.section) || 'poses', report = {}, warn = [];
  const note = (label, r) => {
    if (!r.chk) return;
    report[label] = `out ${r.chk.out} y ${r.chk.minY}..${r.chk.maxY}`;
    if (r.chk.out > 0) warn.push(`${label}: ${r.chk.out} px outside the card`);
    if (r.chk.maxY > 990) warn.push(`${label}: drawn below the soles (maxY ${r.chk.maxY})`);
  };
  if (sec === 'poses') {
    const P = { ...POSES, ...SUGGEST }, names = Object.keys(P), looks = [LOOKS.rick, LOOKS.keeper, LOOKS.soldier, LOOKS.baker];
    const cw = 150, ch = 270, { out, g } = sheet(VIEWS.length * 4, Math.ceil(names.length / 4), cw, ch);
    names.forEach((n, i) => VIEWS.forEach(([vn, v], j) => {
      const x = ((i % 4) * VIEWS.length + j) * cw, y = Math.floor(i / 4) * ch, look = looks[i % 4];
      const r = cell(g, x, y, cw, ch, look, { ...v, pose: P[n], expr: 'neutral', seed: i + 1 }, `${n} ${vn}`);
      note(`${n} ${vn}`, r);
      if (j === 3 && n === 'sit') report.sitSeat = `torsoBot ${r.info.torsoBot.toFixed(0)} = ${(975 - r.info.torsoBot).toFixed(0)} units above the soles`;
    }));
    return { canvas: out, info: { warn, ...(arg.verbose ? report : { sitSeat: report.sitSeat }) } };
  }
  if (sec === 'gaits') {
    const gaits = ['walk', 'march', 'shuffle', 'run'], phases = [0, 0.25, 0.5, 0.75], cw = 150, ch = 270;
    const { out, g } = sheet(16, 4, cw, ch);
    gaits.forEach((gn, i) => phases.forEach((ph, j) => [['S', { view: 'side', facing: 1 }], ['F0', { view: 'front', facing: 0 }], ['F+1', { view: 'front', facing: 1 }], ['S-1', { view: 'side', facing: -1 }]].forEach(([vn, v], m) => {
      const x = (j * 4 + m) * cw, y = i * ch, look = [LOOKS.rick, LOOKS.soldier, LOOKS.keeper, LOOKS.baker][i];
      const r = cell(g, x, y, cw, ch, look, { ...v, pose: gait(gn, ph, 0.3), walk: { gait: gn, phase: ph }, expr: gn === 'run' ? 'determined' : 'neutral', seed: 3 + i }, `${gn} ${ph} ${vn}`);
      note(`${gn} ${ph} ${vn}`, r);
    })));
    return { canvas: out, info: { warn } };
  }
  if (sec === 'faces') {
    const names = FACE_NAMES, cw = 170, ch = 190, cols = 8, rows = Math.ceil(names.length * 3 / cols);
    const { out, g } = sheet(cols, rows, cw, ch);
    let idx = 0;
    names.forEach((n, i) => [[0, 'F0'], [1, 'F+1'], ['s', 'S']].forEach(([f, vn]) => {
      const st = f === 's' ? { view: 'side', facing: 1 } : { view: 'front', facing: f };
      const look = i % 3 === 2 ? LOOKS.keeper : i % 3 === 1 ? LOOKS.baker : LOOKS.rick;
      const full = { ...st, pose: POSES.stand, expr: n, seed: 2 + i, gaze: n === 'neutral' && vn === 'F0' ? [1, 0] : null };
      const inf = toonInfo(look, full);
      const x = (idx % cols) * cw, y = Math.floor(idx / cols) * ch; idx++;
      cell(g, x, y, cw, ch, look, full, `${n} ${vn}`, { k: cw / 600, zoom: [inf.headX - 190, inf.hc - 170, 600 / 380 * 0.95] });
    }));
    return { canvas: out, info: { faces: names.length } };
  }
  if (sec === 'items') {
    const items = ITEMS, cw = 170, ch = 300, poseFor = { lantern: 'carry', cup: 'hold', sword: 'point', staff: 'stand', sticks: 'hold', drum: 'hold', icecream: 'carry', shako: 'stand', hammer: 'carry', rifle: 'stand' };
    const { out, g } = sheet(items.length, 4, cw, ch);
    items.forEach((it, i) => [['F+1', { view: 'front', facing: 1 }], ['F0', { view: 'front', facing: 0 }], ['S', { view: 'side', facing: 1 }], ['F-1 stand', { view: 'front', facing: -1, standPose: true }]].forEach(([vn, v], j) => {
      const pose = v.standPose ? POSES.stand : POSES[poseFor[it]];
      const r = cell(g, i * cw, j * ch, cw, ch, LOOKS.rick, { ...v, pose, item: it, itemK: 0.5, expr: 'smug', seed: 5 + i }, `${it} ${vn}`);
      note(`${it} ${vn}`, r);
      if (it === 'lantern' && j === 0) report.lanternGlow = r.info.glow && r.info.glow.map((q) => q.toFixed(0)).join(',');
    }));
    return { canvas: out, info: { warn, lanternGlow: report.lanternGlow } };
  }
  if (sec === 'hats') {
    const hats = ['cap', 'shako', 'shako_tall', 'bicorne', 'brim', 'beanie', 'tophat', 'bonnet', 'hair', 'none'], hairs = ['short', 'side', 'grey', 'bald'];
    const cw = 160, ch = 290, cols = 14;
    const { out, g } = sheet(cols, 3, cw, ch);
    const cells = [...hats.map((h) => ({ label: h, look: { skin: '#f5c9a0', top: '#5d7a3a', bottom: '#3b3f52', hat: { type: h, color: h === 'cap' ? '#e2453c' : undefined, band: h === 'shako' ? '#f0c75e' : undefined, plume: h === 'bicorne' ? '#c0353a' : undefined }, hair: { style: 'short', color: '#5a3b2a' } } })),
      ...hairs.map((s) => ({ label: 'hair ' + s, look: { skin: '#ffe2c2', top: '#2f5f6a', bottom: '#3b3f52', hair: { style: s, color: s === 'grey' ? '#d3cdc4' : '#3a2a1e' } } }))];
    cells.forEach((c, i) => [['F0', { view: 'front', facing: 0 }], ['F-1', { view: 'front', facing: -1 }], ['S', { view: 'side', facing: 1 }]].forEach(([vn, v], j) => {
      const r = cell(g, i * cw, j * ch, cw, ch, c.look, { ...v, pose: POSES.stand, expr: 'neutral', seed: 7 + i }, `${c.label} ${vn}`);
      note(`${c.label} ${vn}`, r);
    }));
    return { canvas: out, info: { warn } };
  }
  if (sec === 'details') {
    const base = { skin: '#f5c9a0', top: '#3f6fb5', bottom: '#3b3f52', boots: '#2a2420', hair: { style: 'short', color: '#5a3a22' } };
    const cells = [['coat', { ...base, detail: 'coat' }], ['coat gold', { ...base, top: '#7a3b2e', detail: 'coat', detailColor: '#f0c75e', belt: '#1c1c22' }],
      ['uniform', { ...base, top: '#b33a3a', bottom: '#f1efe6', detail: 'uniform', sash: '#f4f0e6' }], ['uniform+epaul', { ...base, top: '#1f2a4a', detail: 'uniform', sash: '#c0353a', epaulettes: true, hat: { type: 'bicorne', band: '#f0c75e' } }],
      ['apron', { ...base, top: '#c25a7a', detail: 'apron' }], ['apron blue', { ...base, top: '#e9e2d0', detail: 'apron', detailColor: '#5a8fc2' }],
      ['scarf', { ...base, top: '#5d7a3a', detail: 'scarf' }], ['scarf yel', { ...base, top: '#2f2f3a', detail: 'scarf', detailColor: '#f0c75e', hat: { type: 'beanie', color: '#3f6fb5' } }],
      ['CAS rifleman', RIFLEMAN], ['CAS officer', OFFICER], ['CAS dress', townsfolk(1)], ['CAS tophat', townsfolk(2)]];
    const cw = 160, ch = 290;
    const { out, g } = sheet(cells.length, 3, cw, ch);
    cells.forEach(([label, look], i) => [['F0', { view: 'front', facing: 0 }], ['F+1', { view: 'front', facing: 1 }], ['S', { view: 'side', facing: 1 }]].forEach(([vn, v], j) => {
      const r = cell(g, i * cw, j * ch, cw, ch, look, { ...v, pose: POSES.stand, expr: 'neutral', seed: 11 + i }, `${label} ${vn}`);
      note(`${label} ${vn}`, r);
    }));
    return { canvas: out, info: { warn } };
  }
  if (sec === 'builds') {
    const base = { skin: '#f5c9a0', top: '#b5653f', bottom: '#3b3f52', hair: { style: 'short', color: '#5a3a22' } };
    const cells = [['kid', { ...base, build: 'kid' }], ['adult', { ...base, build: 'adult' }], ['stout', { ...base, build: 'stout' }],
      ['rick 0.85', { ...base, build: 0.85 }], ['rick 1.0', { ...base, build: 1 }], ['rick 1.12', { ...base, build: 1.12 }], ['rick 1.3', { ...base, build: 1.3 }], ['CAS KID', KID], ['CAS PARENT', PARENT]];
    const cw = 160, ch = 290;
    const { out, g } = sheet(cells.length, 3, cw, ch);
    const tw = {};
    cells.forEach(([label, look], i) => [['F0', { view: 'front', facing: 0, pose: POSES.stand }], ['F+1 point', { view: 'front', facing: 1, pose: POSES.point }], ['S walk', { view: 'side', facing: 1, pose: gait('walk', 0.1), walk: { gait: 'walk', phase: 0.1 } }]].forEach(([vn, v], j) => {
      const r = cell(g, i * cw, j * ch, cw, ch, look, { ...v, expr: 'neutral', seed: 13 + i }, `${label} ${vn}`);
      note(`${label} ${vn}`, r);
      if (j === 0) tw[label] = `crown ${r.info.crown.toFixed(0)} chin ${r.info.chin.toFixed(0)} tw ${outfitOf(look).tw ?? '-'} build ${outfitOf(look).build ?? 'adult'}`;
    }));
    return { canvas: out, info: { warn, tw } };
  }
  if (sec === 'regress') {   // the CAS bodies, unchanged API (bodyFront / bodySide), next to drawToon mode passthrough
    const cw = 150, ch = 270, { out, g } = sheet(10, 2, cw, ch);
    const casCells = [[RIFLEMAN, 'stand', 'neutral', 0], [OFFICER, 'march', 'stern', 1], [KID, 'stroll', 'grin', -1], [PARENT, 'sit', 'shock', 0], [townsfolk(1), 'fall', 'nervous', 1]];
    casCells.forEach(([o, mode, expr, facing], i) => {
      for (const [j, viaToon] of [[0, false], [1, true]]) {
        const x = (i * 2 + j) * cw;
        g.save(); g.translate(x + (cw - 600 * 0.25) / 2, 16); g.scale(0.25, 0.25);
        if (viaToon) drawToon(new Pen(g), o, { view: 'front', mode, expr, facing, seed: i + 1, walk: { gait: 'march', phase: 0.45 } });
        else bodyFront(new Pen(g), o, { mode, expr, facing, seed: i + 1, phase: 0.2 });
        g.restore(); g.fillStyle = '#111'; g.font = '13px sans-serif'; g.fillText(`${mode} ${viaToon ? 'drawToon' : 'bodyFront'}`, x + 4, 13);
      }
    });
    const sideCells = [[soldier(1), 'march', 'whistle'], [OFFICER, 'stand', 'stern'], [KID, 'push', 'grin'], [RIFLEMAN, 'march', 'neutral'], [townsfolk(0), 'stand', 'smile']];
    sideCells.forEach(([o, mode, expr], i) => {
      for (const [j, viaToon] of [[0, false], [1, true]]) {
        const x = (i * 2 + j) * cw;
        g.save(); g.translate(x + (cw - 600 * 0.25) / 2, ch + 16); g.scale(0.25, 0.25);
        if (viaToon) drawToon(new Pen(g), o, { view: 'side', facing: i === 3 ? -1 : 1, mode, expr, seed: 9 + i, modePose: 0.6, walk: { gait: 'march', phase: 0.45 } });
        else bodySide(new Pen(g), o, { mode, expr, seed: 9 + i, phase: 0.2, pose: 0.6 });
        g.restore(); g.fillStyle = '#111'; g.font = '13px sans-serif'; g.fillText(`${mode} ${viaToon ? (i === 3 ? 'drawToon S-1' : 'drawToon') : 'bodySide'}`, x + 4, ch + 13);
      }
    });
    // determinism: the same cell twice, and toonInfo == drawToon's return
    const a = document.createElement('canvas'), b = document.createElement('canvas');
    for (const c of [a, b]) { c.width = 300; c.height = 500; const gg = c.getContext('2d', { willReadFrequently: true }); gg.scale(0.5, 0.5); drawToon(new Pen(gg), LOOKS.keeper, { view: 'front', facing: 1, pose: POSES.hips, expr: 'smug', item: 'lantern', seed: 4, light: LIGHT }); }
    const da = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 300, 500).data, db = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 300, 500).data;
    let diff = 0; for (let i = 0; i < da.length; i++) if (da[i] !== db[i]) diff++;
    const i1 = JSON.stringify(toonInfo(LOOKS.keeper, { view: 'front', facing: 1, pose: POSES.hips, item: 'lantern', seed: 4, light: LIGHT }));
    const c2 = document.createElement('canvas').getContext('2d');
    const i2 = JSON.stringify(drawToon(new Pen(c2), LOOKS.keeper, { view: 'front', facing: 1, pose: POSES.hips, item: 'lantern', seed: 4, light: LIGHT }));
    return { canvas: out, info: { determinismDiffBytes: diff, infoMatches: i1 === i2, outfitCached: outfitOf(LOOKS.keeper) === outfitOf(JSON.parse(JSON.stringify(LOOKS.keeper))) } };
  }
  if (sec === 'grid') {   // ad-hoc rows: {"section":"grid","look":"soldier","head":0|1,"views":["F0",..],"poses":{"a":{"base":"salute","aF":[150,50],"look":{..},"st":{..}},"b":"sit"},"st":{..}}
    const P = arg.poses || { stand: 'stand' }, names = Object.keys(P), look = typeof arg.look === 'string' ? LOOKS[arg.look] : arg.look || LOOKS.soldier;
    const views = arg.views ? VIEWS.filter(([vn]) => arg.views.includes(vn)) : VIEWS;
    const cw = arg.cw ?? 200, ch = arg.ch ?? 350, { out, g } = sheet(views.length, names.length, cw, ch);
    names.forEach((n, i) => views.forEach(([vn, v], j) => {
      const q = P[n], pose = typeof q === 'string' ? POSES[q] : { ...(POSES[q.base] || {}), ...q }, rowSt = (typeof q === 'object' && q.st) || {};
      const lk = typeof q === 'object' && q.look ? (typeof q.look === 'string' ? LOOKS[q.look] : q.look) : look;
      const full = { ...v, pose, expr: 'neutral', seed: 3 + i, ...(arg.st || {}), ...rowSt };
      // arg.head: crop to the head (hats, faces, hands by the head), like the faces section
      const zi = arg.head ? toonInfo(lk, full) : null, opt = zi ? { k: cw / 600, zoom: [zi.headX - 200, zi.crown - 150, (600 / 400) * 0.95] } : {};
      const r = cell(g, j * cw, i * ch, cw, ch, lk, full, `${n} ${vn}`, opt);
      note(`${n} ${vn}`, r);
      if (r.info.hand) report[`${n} ${vn}`] = `seat ${(975 - r.info.torsoBot).toFixed(0)} sitK ${(r.info.sitK ?? 0).toFixed(2)} hand ${r.info.hand.map((x) => x.toFixed(0))}`;
    }));
    return { canvas: out, info: { warn, ...(arg.verbose ? report : {}) } };
  }
  if (sec === 'zoom') {
    const k = arg.k ?? 1, out = document.createElement('canvas'); out.width = 600 * k; out.height = 1000 * k;
    const g = out.getContext('2d'); g.fillStyle = BG; g.fillRect(0, 0, out.width, out.height); g.scale(k, k);
    if (arg.crop) { const [cx, cy, cs] = arg.crop; g.scale(cs, cs); g.translate(-cx, -cy); }
    const look = typeof arg.look === 'string' ? LOOKS[arg.look] : arg.look || LOOKS.rick;
    const st = { light: LIGHT, ...(arg.st || {}) };
    if (typeof st.pose === 'string') st.pose = POSES[st.pose];
    if (st.walk && !st.pose) st.pose = gait(st.walk.gait, st.walk.phase);
    const info = drawToon(new Pen(g), look, st);
    return { canvas: out, info };
  }
  throw new Error('unknown section ' + sec);
}
