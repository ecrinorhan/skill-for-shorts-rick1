// serve.mjs — how the renderer's page gets its files: one import map for bare imports and a Playwright route that
// serves the repo. Shared by render.mjs and dev/harness.mjs.
//   '/'               -> scripts/render (stage.js, cast.js, cas/*.js, dev/*)
//   '/three/...'      -> scripts/render/node_modules/three
//   '/postprocessing/'-> scripts/render/node_modules/postprocessing
//   '/assets/...'     -> the skill's assets folder (fonts, optional Kenney GLB models)
//   '/project/...'    -> the project folder being rendered
//   '/font.ttf'       -> the caption font
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RENDER = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(RENDER, '..', '..');
const NM = path.join(RENDER, 'node_modules');

export const IMPORTS = {
  three: '/three/build/three.module.js',
  '/three.module.js': '/three/build/three.module.js',     // older storyboards import three from here: same instance

  'three/addons/': '/three/examples/jsm/',
  'three/examples/jsm/': '/three/examples/jsm/',
  postprocessing: '/postprocessing/build/index.js',
};

export const TYPES = {
  '.js': 'application/javascript', '.mjs': 'application/javascript', '.json': 'application/json', '.ttf': 'font/ttf',
  '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.txt': 'text/plain',
};

/** <head> part every page needs: the import map and the caption font */
export const HEAD = `<meta charset="utf-8"><script type="importmap">${JSON.stringify({ imports: IMPORTS })}</script>
<style>@font-face { font-family: Caption; src: url(/font.ttf); font-weight: 100 900; } body { margin: 0; background: #000; }</style>`;

/** map a request path to a file on disk (null = not served) */
export function resolveFile(p, project = null) {
  if (p === '/font.ttf') return path.join(ROOT, 'assets', 'fonts', 'Archivo-VariableFont.ttf');
  let f = null;
  if (p.startsWith('/three/')) f = path.join(NM, 'three', p.slice(7));
  else if (p.startsWith('/postprocessing/')) f = path.join(NM, 'postprocessing', p.slice(16));
  else if (p.startsWith('/assets/')) f = path.join(ROOT, 'assets', p.slice(8));
  else if (p.startsWith('/project/')) f = project ? path.join(project, p.slice(9)) : null;
  else f = path.join(RENDER, p.slice(1));
  if (!f) return null;
  const roots = [NM, path.join(ROOT, 'assets'), RENDER, project].filter(Boolean).map((r) => path.resolve(r));
  return roots.some((r) => path.resolve(f).startsWith(r)) ? f : null;
}

/** install the route on a Playwright page; `html` is the page served at '/' */
export async function serve(page, { html, project = null }) {
  await page.route('**/*', (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    if (p === '/' || p === '/index.html') return route.fulfill({ contentType: 'text/html', body: html });
    const f = resolveFile(p, project);
    if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found: ' + p });
    return route.fulfill({ contentType: TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
}
