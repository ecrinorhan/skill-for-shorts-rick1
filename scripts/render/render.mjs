#!/usr/bin/env node
// render.mjs — renders a project's storyboard to frames with headless Chromium (WebGL on the GPU when there is one).
//
//   node render.mjs <project_dir> --timeline              write timeline.json (takes, camera moves, SFX cues) and stop
//   node render.mjs <project_dir> --still 0,45,300        preview frames into <project>/stills/ (1080x1920)
//   node render.mjs <project_dir> --frames 0:150          render these frames and encode <project>/preview.mp4 (1080x1920)
//   node render.mjs <project_dir> [--workers 3]           render every frame and encode <project>/video.mp4 (2K 1440x2560)
//   node render.mjs <project_dir> --range 0:300           (used by the workers)
// Options:
//   --scale <k>        output size = 1080x1920 x k (default 1.3333 = 1440x2560 for the full render, 1 for stills and
//                      previews; 0.5 for quick 540x960 checks). Every pixel-sized look parameter follows the size.
//   --gpu <mode>       auto (default) | d3d11 | vulkan | swiftshader | default   (see gpu.mjs; also RENDER_GPU)
//   --no-captions      leave the burnt-in captions out
//   --crf <n>          x264 quality of the encode (default 16)
//   --quality <q>      JPEG quality of the frames (default 0.95 full render, 0.92 stills)
//
// The project folder needs storyboard.mjs, sentences.json, words.json, captions.json, voice_meta.json (from voice.py).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './gpu.mjs';
import { HEAD, serve } from './serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (!args[0] || args[0].startsWith('--')) { console.error('usage: node render.mjs <project_dir> [--timeline | --still 0,45 | --frames 0:150 | --workers 3] [--scale k] [--gpu mode] [--no-captions]'); process.exit(2); }
const proj = path.resolve(args[0]);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const FULL = !opt('timeline') && !opt('still') && !opt('frames') && !opt('range');
const SCALE = Number(opt('scale', opt('timeline') ? 0.25 : (FULL || opt('range')) ? 4 / 3 : 1));
const GPU = opt('gpu', process.env.RENDER_GPU || 'auto');
const NOCAP = !!opt('no-captions');
for (const f of ['storyboard.mjs', 'sentences.json', 'words.json', 'captions.json', 'voice_meta.json'])
  if (!fs.existsSync(path.join(proj, f))) { console.error(`missing ${f} in ${proj} (run voice.py build first, and write storyboard.mjs)`); process.exit(2); }

const KENNEY_DIR = path.join(here, '..', '..', 'assets', 'kenney');
const KIT_FILES = fs.existsSync(KENNEY_DIR) ? fs.readdirSync(KENNEY_DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)) : [];
const HTML = `<!doctype html><html><head>${HEAD}</head><body><canvas id="out"></canvas>
<script type="module">
const j = (n) => fetch('/project/' + n).then((r) => r.json());
try {
  const [{ Stage }, { loadKit }, sb] = await Promise.all([import('/stage.js'), import('/cas/env.js'), import('/project/storyboard.mjs')]);
  const [sentences, words, captions, meta] = await Promise.all([j('sentences.json'), j('words.json'), j('captions.json'), j('voice_meta.json')]);
  await document.fonts.load('800 74px Caption'); await document.fonts.ready;
  await loadKit({ available: ${JSON.stringify(KIT_FILES)} });
  const stage = new Stage({ storyboard: sb.default, sentences, words, captions, duration: meta.duration_s, scale: ${SCALE}${NOCAP ? ", style: { captions: false }" : ''} });
  window.stage = stage;
  window.renderFrame = (f, q) => { stage.render(f); return stage.out.toDataURL('image/jpeg', q); };
  window.ready = true;
} catch (e) { window.failed = String((e && e.stack) || e); }
</script></body></html>`;

async function open() {
  const { browser, renderer } = await launch(GPU, { log: !opt('range') });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || process.env.STAGE_DEBUG) console.log('[page]', m.text().slice(0, 2000)); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await serve(page, { html: HTML, project: proj });
  await page.goto('http://stage.local/index.html');
  await page.waitForFunction('window.ready === true || window.failed', null, { timeout: 300000 });
  const failed = await page.evaluate(() => window.failed);
  if (failed) { await browser.close(); throw new Error('storyboard failed to build:\n' + failed); }
  return { browser, page, renderer };
}

// A page that crashes (out of GPU or system memory) is opened again and goes on from the frame it was rendering:
// every frame is a pure function of its number, so the restart changes nothing in the picture.
async function frames(list, dir, quality, retries = 3) {
  fs.mkdirSync(dir, { recursive: true });
  let i = 0;
  for (let attempt = 0; ; attempt++) {
    const { browser, page } = await open();
    try {
      for (; i < list.length; i++) {
        const url = await page.evaluate(([n, q]) => window.renderFrame(n, q), [list[i], quality]);
        fs.writeFileSync(path.join(dir, String(list[i]).padStart(5, '0') + '.jpg'), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
      }
      return;
    } catch (e) {
      if (attempt >= retries || !/crash|closed|Target/i.test(String(e && e.message))) throw e;
      console.log(`[render] page lost at frame ${list[i]} (${String(e.message).split('\n')[0]}); reopening (${attempt + 1}/${retries})`);
    } finally { await browser.close().catch(() => {}); }
  }
}

const run = (cmd, a) => new Promise((res, rej) => { const p = spawn(cmd, a, { stdio: 'inherit' }); p.on('error', rej); p.on('exit', (c) => (c === 0 ? res() : rej(new Error(`${cmd} exited ${c}`)))); });

if (opt('timeline')) {
  const { browser, page } = await open();
  const tl = await page.evaluate(() => window.stage.timeline());
  fs.writeFileSync(path.join(proj, 'timeline.json'), JSON.stringify(tl, null, 1));
  console.log(`timeline: ${tl.frames} frames, ${tl.takes.length} takes, ${tl.moves.length} camera moves, ${tl.sfx.length} sfx cues, ${tl.kicks.length} kicks`);
  for (const w of tl.warnings || []) console.log('warning:', w);
  await browser.close();
} else if (opt('still')) {
  const list = String(opt('still')).split(',').map(Number);
  const t0 = Date.now();
  await frames(list, path.join(proj, 'stills'), Number(opt('quality', 0.92)));
  console.log(`stills: ${list.join(',')} at ${Math.round(1080 * SCALE)}x${Math.round(1920 * SCALE)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else if (opt('range')) {
  const [a, b] = String(opt('range')).split(':').map(Number);
  await frames([...Array(b - a).keys()].map((i) => i + a), path.join(proj, 'frames'), Number(opt('quality', 0.95)));
} else {
  const meta = JSON.parse(fs.readFileSync(path.join(proj, 'voice_meta.json'), 'utf8'));
  const part = opt('frames') ? String(opt('frames')).split(':').map(Number) : null;
  const f0 = part ? part[0] : 0, f1 = part ? Math.min(part[1], meta.frames) : meta.frames;
  const total = f1 - f0, n = Math.max(1, Math.min(Number(opt('workers', 3)), total)), per = Math.ceil(total / n);
  const out = path.join(proj, part ? 'preview.mp4' : 'video.mp4');
  fs.rmSync(path.join(proj, 'frames'), { recursive: true, force: true });
  const t0 = Date.now();
  const pass = ['--scale', String(SCALE), '--gpu', String(GPU), ...(NOCAP ? ['--no-captions'] : []), ...(opt('quality') ? ['--quality', String(opt('quality'))] : [])];
  await Promise.all([...Array(n).keys()].map((k) => run(process.execPath, [fileURLToPath(import.meta.url), proj, '--range', `${f0 + k * per}:${Math.min(f1, f0 + (k + 1) * per)}`, ...pass])));
  const secs = (Date.now() - t0) / 1000;
  console.log(`rendered ${total} frames at ${Math.round(1080 * SCALE)}x${Math.round(1920 * SCALE)} in ${secs.toFixed(0)} s (${(1000 * secs / total).toFixed(0)} ms/frame with ${n} workers)`);
  // The JPEG frames are full range: without the scale filter ffmpeg 7+ keeps that range and the file is tagged
  // yuvj420p / pc, which players and re-encoding sites that ignore the flag show with crushed shadows and clipped
  // highlights. Limited (tv) range BT.709 like any delivery file; accurate_rnd + full_chroma_int keep the mean
  // shift under 1 code value (plain swscale rounding darkened every channel by ~2.5).
  await run('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-start_number', String(f0), '-i', path.join(proj, 'frames', '%05d.jpg'),
    '-vf', 'scale=out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(opt('crf', 16)),
    '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart', out]);
  console.log('wrote', out);
}
