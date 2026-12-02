// world_sheet.js — contact sheet of rendered PNGs (side by side, labelled), for looking at the presets together.
//   node scripts/render/dev/harness.mjs dev/tests/world_sheet.js .dev/world/sheet.jpg --w 2750 --h 960 --project .dev/world --arg '{"names":["street_day","street_golden"]}'
import { loadImage } from './world_lib.js';

export default async function ({ W, H, arg }) {
  const names = arg.names, n = names.length, cw = W / n;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const im = await loadImage(`/project/${names[i]}${/\.(png|jpg)$/.test(names[i]) ? '' : '.png'}`), s = Math.min((cw - 8) / im.width, H / im.height);
    g.drawImage(im, i * cw + 4, 0, im.width * s, im.height * s);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(i * cw + 4, 0, 200, 22); g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(names[i], i * cw + 8, 16);
  }
  return out;
}
