// world_refsheet.js — contact sheet + measurements of the CAS reference study frames (study material only).
//   node scripts/render/dev/harness.mjs dev/tests/world_refsheet.js .dev/world/refsheet.png --w 1620 --h 1152 --project references/cas/frames --arg '{"names":[...]}'
import { measure, loadImage } from './world_lib.js';

const ALL = ['01_0060', '01_0180', '02_0060', '02_0180', '03_0060', '03_0180', '04_0060', '04_0180', '05_0060', '05_0180', '06_0060', '06_0180',
  '07_0060', '07_0180', '08_0060', '08_0180', '09_0060', '09_0180', '10_0060', '10_0180', '11_0060', '11_0180', '12_0060', '12_0180',
  '13_0060', '13_0180', '14_0060', '14_0180', '15_0060', '16_0060', '16_0180', '17_0060', '18_0060', '18_0180', '19_0060', '19_0180', '20_0060', '20_0180'];

export default async function ({ W, H, arg }) {
  const names = (arg && arg.names) || ALL, cols = (arg && arg.cols) || 10;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, W, H);
  const rows = Math.ceil(names.length / cols), cw = W / cols, ch = H / rows;
  const info = {};
  for (let i = 0; i < names.length; i++) {
    const im = await loadImage(`/project/short${names[i]}.jpg`);
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, s = Math.min(cw / im.width, ch / im.height);
    g.drawImage(im, x, y, im.width * s, im.height * s);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y, 70, 18); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(names[i], x + 3, y + 14);
    if (!arg || arg.measure !== false) { const m = measure(im, { skip: [487, 531] }); info[names[i]] = `Y50 ${m.Yp50} p5ni ${m.nonInkP5} C90 ${m.litCp90} ink ${m.inkFrac} top ${m.top10}`; }
  }
  return { canvas: out, info };
}
