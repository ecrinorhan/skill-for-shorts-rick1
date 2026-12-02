// gpu.mjs — headless Chromium launch flags for WebGL, shared by render.mjs and dev/harness.mjs.
//
// Modes: auto (default) | d3d11 | vulkan | swiftshader | default
//   auto on Windows  -> d3d11 on the high-performance GPU (a laptop's discrete card instead of the integrated one),
//                       falling back to swiftshader when no WebGL2 context comes up.
//   auto elsewhere   -> the browser default first, then swiftshader (Linux servers without a GPU).
// Measured on a GTX 1650 laptop at 1440x2560 with HalfFloat MSAA 4 + bloom + tone map: d3d11 ~50 ms/frame,
// swiftshader ~1200 ms/frame. Pick a mode with --gpu <mode> or the RENDER_GPU environment variable.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, 'package.json'));

export const FLAGS = {
  d3d11: ['--use-angle=d3d11', '--force-high-performance-gpu', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'],
  vulkan: ['--use-angle=vulkan', '--enable-features=Vulkan', '--force-high-performance-gpu', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'],
  swiftshader: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
  default: ['--ignore-gpu-blocklist', '--enable-webgl'],
};

/** the order in which modes are tried for a requested mode */
export function modeChain(mode = process.env.RENDER_GPU || 'auto') {
  if (mode !== 'auto') return [mode];
  return process.platform === 'win32' ? ['d3d11', 'vulkan', 'swiftshader'] : ['default', 'swiftshader'];
}

export function playwright() {
  try { return require('playwright'); } catch { /* fall through */ }
  try { return require('playwright-core'); } catch { /* fall through */ }
  throw new Error('playwright is not installed: run `npm install` in scripts/render (or python scripts/install.py)');
}

/** probe page: does this mode give a working WebGL2 context, and on which device? */
const PROBE = `<!doctype html><canvas id=c></canvas><script>
const gl = document.getElementById('c').getContext('webgl2');
let r = null;
if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); r = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }
window.probe = { ok: !!gl, renderer: r };
</script>`;

/**
 * Launch Chromium with the first mode in the chain that yields WebGL2.
 * Returns { browser, mode, renderer }.
 */
export async function launch(mode, { log = true } = {}) {
  const { chromium } = playwright();
  let lastErr = null;
  for (const m of modeChain(mode)) {
    let browser = null;
    try {
      browser = await chromium.launch({ args: [...(FLAGS[m] || FLAGS.default), '--no-sandbox'] });
      const page = await browser.newPage();
      await page.setContent(PROBE);
      const probe = await page.evaluate(() => window.probe);
      await page.close();
      if (probe && probe.ok) {
        if (log) console.log(`[gpu] ${m}: ${probe.renderer}`);
        return { browser, mode: m, renderer: probe.renderer };
      }
      lastErr = new Error(`no WebGL2 in mode ${m}`);
    } catch (e) { lastErr = e; }
    if (browser) await browser.close().catch(() => {});
  }
  throw lastErr || new Error('could not start Chromium with WebGL2');
}
