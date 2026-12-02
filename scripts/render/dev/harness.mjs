#!/usr/bin/env node
// dev/harness.mjs — render one test module in headless Chromium and save what it returns as a PNG.
// For developing and checking the renderer's parts on their own (characters, sets, post), the way the look-match
// loop renders stills of a sandbox.
//
//   node scripts/render/dev/harness.mjs <module> <out.png> [--w 1080] [--h 1920] [--gpu auto] [--arg '<json>']
//                                       [--project <dir>] [--timeout 180]
//
// <module> is a path relative to scripts/render (for example dev/tests/char_sheet.js). It must export
//   default async function ({ W, H, arg, out }) -> HTMLCanvasElement | dataURL string | { canvas | url, info }
// `out` is an empty <canvas> the module may draw into. Bare imports resolve through the renderer's import map:
// 'three', 'three/examples/jsm/...', 'three/addons/...', 'postprocessing'. Files: '/' = scripts/render,
// '/assets/' = the skill's assets, '/project/' = --project, '/font.ttf' = the caption font (family "Caption").
// The harness prints the GPU it got, every console error / warning of the page, and the module's `info`.
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../gpu.mjs';
import { HEAD, serve } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const [modArg, outArg] = pos;
if (!modArg || !outArg) { console.error('usage: harness.mjs <module> <out.png> [--w 1080] [--h 1920] [--gpu auto] [--arg json] [--project dir]'); process.exit(2); }
const W = Number(opt('w', 1080)), H = Number(opt('h', 1920));
const arg = opt('arg', 'null');
const project = opt('project', null) ? path.resolve(opt('project')) : null;
const timeout = Number(opt('timeout', 180)) * 1000;
const modUrl = '/' + modArg.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/^scripts\/render\//, '');

const HTML = `<!doctype html><html><head>${HEAD}</head><body><canvas id="out"></canvas>
<script type="module">
try {
  await document.fonts.load('800 74px Caption'); await document.fonts.ready;
  const mod = await import(${JSON.stringify(modUrl)});
  const res = await mod.default({ W: ${W}, H: ${H}, arg: ${arg}, out: document.getElementById('out') });
  const cv = res && res.toDataURL ? res : res && res.canvas;
  const url = typeof res === 'string' ? res : cv ? cv.toDataURL('image/png') : res && res.url;
  window.result = { url, info: (res && res.info) || null };
} catch (e) { window.failed = String((e && e.stack) || e); }
</script></body></html>`;

const t0 = Date.now();
const { browser } = await launch(opt('gpu'));
try {
  const page = await browser.newPage({ viewport: { width: Math.min(W, 1440), height: Math.min(H, 2560) }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[page ${m.type()}]`, m.text().slice(0, 3000)); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await serve(page, { html: HTML, project });
  await page.goto('http://stage.local/index.html');
  await page.waitForFunction('window.result || window.failed', null, { timeout });
  const failed = await page.evaluate(() => window.failed);
  if (failed) { console.error('[harness] module failed:\n' + failed); process.exitCode = 1; }
  else {
    const { url, info } = await page.evaluate(() => window.result);
    if (!url) { console.error('[harness] module returned nothing to save'); process.exitCode = 1; }
    else {
      fs.mkdirSync(path.dirname(path.resolve(outArg)), { recursive: true });
      fs.writeFileSync(path.resolve(outArg), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
      console.log(`[harness] wrote ${path.resolve(outArg)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    if (info) console.log('[harness] info:', typeof info === 'string' ? info : JSON.stringify(info));
  }
} finally { await browser.close(); }
