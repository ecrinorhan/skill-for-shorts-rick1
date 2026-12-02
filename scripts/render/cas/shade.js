// Stylised two-tone lighting for every world material (lighting.md 9.2, world part): albedo x mix(shadeCol, litCol,
// sunTerm), sunTerm = real shadow-map visibility x a soft N.L terminator. The sun visibility is captured inside three's
// own light loop (LFB), so nothing is computed twice. Character cards (cardShade) live in the CHAR agent's file and
// can import LFB / CHAR from here; env.js applyLight() sets every uniform below from the take's LightState.
//
// Merge additions (WORLD owner, cartoon-3d-fact-shorts):
//  - point / spot lights (RICK tk.lamp) are added ON TOP of the two-tone result (LFB_LOCAL captures their Lambert
//    diffuse before the sun loop as `toneLocal`), so lanterns light nearby walls and ground at night. Gain TONE.uLocalK.
//  - no directional light in the scene: everything takes the shade colour (+ lift + lamps) instead of falling back to
//    three's plain Lambert.
//  - twoTone(m, liftK, { windows: true }): emissive x TONE.uWinK (lit house windows, driven per preset).
//  - unlit(m): MeshBasicMaterial x TONE.uUnlit (painted sign faces: readable under any sun, dimmed per preset).
//  - the hemisphere light stays unused by two-tone (indirectDiffuse = 0), as in CAS.
import * as THREE from "three";

export const TONE = {
  uLitCol: { value: new THREE.Vector3(1.5, 1.44, 1.32) }, uShadeCol: { value: new THREE.Vector3(0.6, 0.58, 0.86) },
  uShadeLift: { value: new THREE.Vector3() }, uLambert: { value: 0.35 }, uSideK: { value: 0.84 }, uTerm: { value: 0.2 },
  uBounce: { value: new THREE.Vector3() }, // warm bounce on shaded faces turned to the camera (golden only; day = 0)
  uSat: { value: 1 }, // world albedo saturation around its luminance (characters are not twoTone, so unaffected)
  uLocalK: { value: 1 }, // gain on point / spot light diffuse (lamps) added on top of the two-tone result
  uWinK: { value: 0 }, // lit-window emissive gain (twoTone(..., { windows: true }) materials only)
  uUnlit: { value: new THREE.Vector3(0.79, 0.79, 0.79) }, // linear multiplier of unlit painted faces (unlit())
};
/** character-card uniforms (lighting.md 9.2 cardShade); env.js applyLight keeps them in sync with the LightState */
export const CHAR = {
  uCharTint: { value: new THREE.Vector3(1, 0.94, 0.92) }, uCharShade: { value: 0.86 }, uGrad: { value: 0.07 },
  uBodyGrad: { value: 0.2 }, uSideTint: { value: new THREE.Vector3(0.92, 0.9, 0.96) },
};

// directional light 0 = the sun = the only shadow caster (three sorts shadow-casting lights first). Only the
// UNROLLED index 0 compiles the shadow block, so sunVis is written once.
export const LFB = THREE.ShaderChunk.lights_fragment_begin
  .replace("directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]",
    "sunVis = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]")
  .replace("vDirectionalShadowCoord[ i ] ) : 1.0;", "vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\tdirectLight.color *= sunVis;");
if (!LFB.includes("directLight.color *= sunVis")) throw new Error("shade.ts: three lights_fragment_begin changed");

/** LFB plus `vec3 toneLocal`: the Lambert diffuse of the point and spot lights (three runs them before the
 *  directional loop). Needs `float sunVis` declared before it, like LFB. cardShade may use it to light cards by lamps. */
const DIR_LOOP = "#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )";
export const LFB_LOCAL = LFB.replace(DIR_LOOP, "vec3 toneLocal = reflectedLight.directDiffuse;\n" + DIR_LOOP);
if (!LFB_LOCAL.includes("vec3 toneLocal")) throw new Error("shade.js: three lights_fragment_begin changed (dir loop)");

const TWO_TONE = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  vec3 sunV = directionalLights[ 0 ].direction;                               // view space, towards the sun
  vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  float ndl = max( dot( geometryNormal, sunV ), 0.0 );
  float sunTerm = sunVis * smoothstep( 0.0, uTerm, ndl );                     // 0 = cast/form shadow, 1 = lit
  float skyK = mix( uSideK, 1.0, 0.5 + 0.5 * dot( geometryNormal, upV ) );    // up-facing a bit brighter
  vec3 lit = uLitCol * mix( 1.0, ndl, uLambert );                             // keep some cosine modelling
  float facing = max( dot( geometryNormal, geometryViewDir ), 0.0 );        // 1 = faces the lens
  vec3 alb = max( mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, uSat ), 0.0 );
  reflectedLight.directDiffuse = alb * ( mix( uShadeCol, lit, sunTerm ) * skyK + uBounce * facing * clamp( 1.0 - dot( geometryNormal, upV ), 0.0, 1.0 ) * ( 1.0 - sunTerm ) )
    + uShadeLift * LIFT_K * ( 1.0 - sunTerm ) + toneLamp( toneLocal * uLocalK );
  reflectedLight.indirectDiffuse = vec3( 0.0 );                               // hemisphere/fill no longer used here
}
#else
{
  vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  float skyK = mix( uSideK, 1.0, 0.5 + 0.5 * dot( geometryNormal, upV ) );
  vec3 alb = max( mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, uSat ), 0.0 );
  reflectedLight.directDiffuse = alb * uShadeCol * skyK + uShadeLift * LIFT_K + toneLamp( toneLocal * uLocalK );
  reflectedLight.indirectDiffuse = vec3( 0.0 );
}
#endif
#ifdef TONE_WINDOWS
  totalEmissiveRadiance *= uWinK;
#endif
`;
/** soft knee on lamp-lit diffuse (luminance above .55 rolls off toward .85, hue kept): a wall next to a lamp stays a
 *  bright warm patch under the bloom threshold, so only emissives (glass, windows, halos) glow. Also used by env.js. */
export const TONE_LAMP = `vec3 toneLamp( vec3 c ) {
  float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  return y > 0.55 ? c * ( ( 0.55 + 0.3 * ( 1.0 - exp( -( y - 0.55 ) / 0.3 ) ) ) / y ) : c;
}`;
const DECL = "#include <common>\nuniform vec3 uLitCol; uniform vec3 uShadeCol; uniform vec3 uShadeLift; uniform float uLambert; uniform float uSideK; uniform float uTerm; uniform vec3 uBounce; uniform float uSat; uniform float uLocalK; uniform float uWinK;\n" + TONE_LAMP;

/** Lambert (or Phong: its specular term is kept, masked by the shadow) -> two-tone. Call once per material.
 *  o.windows: the emissive (map) is a lit-window mask scaled by TONE.uWinK (0 by day). */
export function twoTone(m, liftK = 1, o = {}) {
  const win = !!o.windows;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, TONE);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", DECL + `\n#define LIFT_K ${liftK.toFixed(3)}` + (win ? "\n#define TONE_WINDOWS" : ""))
      .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB_LOCAL)
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + TWO_TONE);
  };
  m.customProgramCacheKey = () => "twoTone7_" + liftK.toFixed(3) + (win ? "w" : "");
  return m;
}

/** MeshBasicMaterial whose colour is multiplied by TONE.uUnlit (painted faces that must stay readable: signs). */
export function unlit(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uUnlit = TONE.uUnlit;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uUnlit;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n\tdiffuseColor.rgb *= uUnlit;");
  };
  m.customProgramCacheKey = () => "unlit1";
  return m;
}

// ---------------- tone-map inversion ----------------
// The composer ends in PBR-Neutral tone mapping, so a colour written to the scene buffer is NOT what lands on screen
// (toe: -0.04 linear offset, shoulder above 0.76). Self-lit things whose on-screen colour is a measured target (sky,
// fog, river) are written as untone(target): the linear value that the Neutral curve maps onto the target.
const neutral = (c          ) => {
  const x = Math.min(c[0], c[1], c[2]), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  const v = c.map((k) => k - off), peak = Math.max(v[0], v[1], v[2]), S = 0.76;
  if (peak < S) return v;
  const d = 1 - S, np = 1 - (d * d) / (peak + d - S), g = 1 - 1 / (0.15 * (peak - np) + 1);
  return v.map((k) => (k * np) / peak * (1 - g) + np * g);
};
/** linear input that the Neutral tone map turns into the given on-screen colour (hex or THREE.Color, sRGB target) */
export const untone = (target                           , out = new THREE.Color()) => {
  const t = new THREE.Color(target); // linear working space
  const tt = [t.r, t.g, t.b].map((k) => Math.min(k, 0.985));
  let c = tt.slice();
  for (let i = 0; i < 60; i++) { const y = neutral(c); c = c.map((k, j) => Math.max(0, k + (tt[j] - y[j]))); }
  return out.setRGB(c[0], c[1], c[2]);
};
/** forward PBR-Neutral tone map of a linear [r, g, b] (what the composer does), for checks and tests */
export const neutralTone = (rgb) => neutral(rgb);
