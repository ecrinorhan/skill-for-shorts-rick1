// smoke.js — do the type-stripped CAS modules load in the browser and run? Top: a small 3D set through the full CAS
// post chain (ink -> lens blur -> bloom + Neutral tone map + grade). Bottom: CAS characters drawn with toon.js.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, BlendFunction } from 'postprocessing';
import { Pen, bodyFront, bodySide, RIFLEMAN, OFFICER, KID, PARENT, townsfolk } from '../../cas/toon.js';
import { twoTone, TONE } from '../../cas/shade.js';
import { LIGHTS } from '../../cas/lights.js';
import { InkPass, NOINK } from '../../cas/ink.js';
import { LensBlur } from '../../cas/lensblur.js';
import { GradeEffect, GRADES } from '../../cas/grade.js';

export default async function ({ W, H }) {
  const info = {};
  // ---------- 3D ----------
  const gl = document.createElement('canvas'); gl.width = W; gl.height = Math.round(H / 2);
  const r = new THREE.WebGLRenderer({ canvas: gl, antialias: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  r.setPixelRatio(1); r.setSize(gl.width, gl.height, false);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#9fc2ea'); scene.fog = new THREE.Fog('#b8d0ec', 25, 300);
  const cam = new THREE.PerspectiveCamera(35, gl.width / gl.height, 0.2, 1500); cam.position.set(7, 3.2, 11); cam.lookAt(0, 1.5, 0);
  cam.layers.enable(NOINK);
  const L = LIGHTS.day;
  TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
  const sun = new THREE.DirectionalLight(L.sunCol, L.sunI); sun.position.set(20, 30, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 120 });
  sun.shadow.bias = L.bias; sun.shadow.normalBias = L.normalBias; scene.add(sun, sun.target);
  const mat = (c) => twoTone(new THREE.MeshLambertMaterial({ color: c }));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat('#71b038')); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const cols = ['#c8765a', '#e9d8b4', '#d9a85a', '#b8644a'];
  cols.forEach((c, i) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(3, 3 + i, 3), mat(c)); h.position.set(-6 + i * 4, (3 + i) / 2, -4 - i); h.castShadow = h.receiveShadow = true; scene.add(h);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.6, 4), mat('#8a3b2e')); roof.position.set(-6 + i * 4, 3 + i + 0.8, -4 - i); roof.rotation.y = Math.PI / 4; roof.castShadow = true; scene.add(roof);
  });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3, 1.5) })); lamp.position.set(2, 2, 2); scene.add(lamp);
  const comp = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
  comp.addPass(new RenderPass(scene, cam));
  const ink = new InkPass(scene, cam); comp.addPass(ink);
  const lens = new LensBlur({ maxCoC: 24, nearScale: 1.2 }); lens.focus = 9; lens.cInf = 12;
  comp.addPass(new EffectPass(cam, lens.pre)); comp.addPass(new EffectPass(cam, lens.main));
  const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
  comp.addPass(new EffectPass(cam, bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), new GradeEffect(GRADES.day, 1)));
  comp.setSize(gl.width, gl.height);
  comp.render();
  const ctxgl = r.getContext(); const ext = ctxgl.getExtension('WEBGL_debug_renderer_info');
  info.gpu = ext ? ctxgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?';
  // ---------- 2D characters ----------
  const cc = document.createElement('canvas'); cc.width = W; cc.height = Math.round(H / 2);
  const g = cc.getContext('2d'); g.fillStyle = '#cfd8e6'; g.fillRect(0, 0, cc.width, cc.height);
  const cast = [[RIFLEMAN, 'neutral', 0], [OFFICER, 'stern', 1], [KID, 'grin', -1], [PARENT, 'shock', 0], [townsfolk(1), 'nervous', 1], [townsfolk(2), 'laugh', 0]];
  const k = cc.height / 1000 * 0.9, cw = 600 * k;
  cast.forEach(([o, expr, facing], i) => {
    g.save(); g.translate(i * (cc.width / 6) + (cc.width / 6 - cw) / 2, cc.height * 0.05); g.scale(k, k);
    bodyFront(new Pen(g), o, { mode: 'stand', expr, facing, seed: i + 1 });
    g.restore();
  });
  g.save(); g.translate(cc.width - cw * 0.9, cc.height * 0.05); g.scale(k * 0.9, k * 0.9); bodySide(new Pen(g), RIFLEMAN, { mode: 'march', phase: 0.2, expr: 'whistle', seed: 9 }); g.restore();
  // ---------- compose ----------
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const o = out.getContext('2d'); o.drawImage(gl, 0, 0); o.drawImage(cc, 0, gl.height);
  return { canvas: out, info };
}
