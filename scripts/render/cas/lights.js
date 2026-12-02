// Light presets per time of day. The sun is CAMERA-RELATIVE and frozen per shot (world.ts update()):
// az = degrees from the shot camera's forward axis (0 = sun straight ahead = backlight, +90 = screen right,
// 180 = behind camera), el = elevation. lit/shade/lift are LINEAR RGB multipliers for shade.ts (may exceed 1).
// Field names follow lighting.md 9.1 exactly (the CHAR and POST agents read them); values are tuned on renders.
//
// Merge (WORLD owner): day and golden are CAS verbatim. night / overcast / interior are new, CAS-style, tuned on the
// world_* test renders (dev/tests/world_street.js) against the reference cluster numbers in reports/grade.md
// (night: Y' p50 .24, navy black point, blue shadows/mids, warm windows and lamps; interior: Y' p50 .45, warm mids,
// rose-plum shadows). EXTRA holds the fields the merge added (disc, lamps, windows, unlit faces, grade name);
// env.js PRESETS = LIGHTS[name] + LOOK[name] (LOOK.sky renamed skyStops) + EXTRA[name].










export const LIGHTS                                        = {
  day: {
    az: 75, el: 48,
    lit: [1.58, 1.5, 1.33], shade: [0.3, 0.29, 0.36], lift: [0.05, 0.06, 0.11], lambert: 0.35, sideK: 0.84, term: 0.2,
    charTint: [1.0, 0.94, 0.92], charShade: 0.86, charGrad: 0.07, bodyGrad: 0.2, sideTint: [0.92, 0.90, 0.96],
    blob: [0.62, 0.58, 0.58], actorShadow: false,
    top: "#3e7fd2", hor: "#b8d0ec", skyCurve: [0.0, 0.5, 0.6], fog: "#b8d0ec", fogNear: 25, fogFar: 300, sunDisc: "#000000",
    sunCol: "#fff3e0", sunI: 2.8, sky: "#dcecff", ground: "#b49a78", hemiI: 0.55,
    bias: -0.00025, normalBias: 0.015,
  },
  // golden: CAS verbatim except lit + lambert (merge fix, WORLD 2026-11-28). CAS had lit [1.5, .68, .24], lambert .35:
  // at el 7 the cosine term took 31 % off the ground and the blue channel fell into the Neutral toe, so sunlit pale
  // stone / sand rendered #bf6c0f (L* 54, C* 65, B 15) where the reference sunlit sand is #db9044 / #df9545 (L* 66,
  // C* 55; reports/lighting.md M01/R07/R08). CAS only ever lit its orange deck planks this way, which hid it.
  golden: {
    az: 6, el: 7,
    lit: [1.6, 0.86, 0.38], shade: [0.15, 0.15, 0.3], lift: [0.04, 0.06, 0.17], lambert: 0.2, sideK: 0.82, term: 0.07,
    charTint: [1.0, 0.78, 0.56], charShade: 0.88, charGrad: 0.1, bodyGrad: 0.25, sideTint: [0.85, 0.80, 0.95],
    blob: [0.75, 0.74, 0.9], actorShadow: true,
    top: "#6a4f8c", hor: "#ffd08a", skyCurve: [0.05, 0.6, 1.0], fog: "#efb489", fogNear: 50, fogFar: 380, sunDisc: "#ffcf9e",
    sunCol: "#ffab5e", sunI: 5.5, sky: "#d8b0b8", ground: "#8a6a60", hemiI: 0.5,
    bias: -0.0006, normalBias: 0.03,
  },
  // moonlight from the side-back: lavender-blue lit faces, navy shade (never black: the lift is the blue ambient),
  // warm accents come from lit windows (EXTRA.windowK) and lamps (point lights, shade.js uLocalK)
  night: {
    az: 60, el: 34,
    lit: [0.58, 0.64, 1.2], shade: [0.075, 0.082, 0.19], lift: [0.022, 0.026, 0.07], lambert: 0.35, sideK: 0.84, term: 0.2,
    charTint: [0.8, 0.84, 1.0], charShade: 0.9, charGrad: 0.1, bodyGrad: 0.24, sideTint: [0.84, 0.84, 1.0],
    blob: [0.6, 0.62, 0.8], actorShadow: false,
    top: "#0b1a58", hor: "#5058c0", skyCurve: [0.0, 0.5, 0.6], fog: "#5058c0", fogNear: 30, fogFar: 320, sunDisc: "#a9b8ee",
    sunCol: "#9fb0ff", sunI: 1.0, sky: "#5a66b0", ground: "#2a2a4a", hemiI: 0.5,
    bias: -0.0004, normalBias: 0.02,
  },
  // soft grey day: shade close to lit (ratio ~.6), wide terminator, high sun, pale grey-blue sky, more haze
  overcast: {
    az: 40, el: 62,
    lit: [0.82, 0.82, 0.85], shade: [0.46, 0.47, 0.56], lift: [0.03, 0.035, 0.06], lambert: 0.2, sideK: 0.8, term: 0.45,
    charTint: [0.97, 0.98, 1.0], charShade: 0.92, charGrad: 0.05, bodyGrad: 0.15, sideTint: [0.94, 0.94, 0.98],
    blob: [0.68, 0.68, 0.72], actorShadow: false,
    top: "#98a7bd", hor: "#d4d9e1", skyCurve: [0.0, 0.5, 0.6], fog: "#d4d9e1", fogNear: 20, fogFar: 260, sunDisc: "#000000",
    sunCol: "#f2f4f8", sunI: 1.6, sky: "#dfe6f0", ground: "#8a8478", hemiI: 0.9,
    bias: -0.0003, normalBias: 0.02,
  },
  // indoors: the "sun" is the window light (warm white patches where it gets in), the shade colour is the warm room
  // ambient (most of the room), rose-plum lift in the darks; practicals (lamps) add warm pools on top
  interior: {
    az: 100, el: 32,
    // shade/lift 2026-11-28: G lift .02 -> .035 keeps dark woods out of the Neutral toe (G crushed -> crimson beams /
    // wainscot); shadow C* 30 -> 24 (ref interior 15), Y' p50 .49 -> .50, p5 .125 -> .146 (ref .121)
    lit: [1.5, 1.36, 1.12], shade: [0.3, 0.27, 0.34], lift: [0.04, 0.035, 0.06], lambert: 0.35, sideK: 0.72, term: 0.15,
    charTint: [1.0, 0.92, 0.84], charShade: 0.9, charGrad: 0.1, bodyGrad: 0.22, sideTint: [0.9, 0.84, 0.92],
    blob: [0.6, 0.55, 0.56], actorShadow: false,
    top: "#4f8cdb", hor: "#cfe0f2", skyCurve: [0.0, 0.5, 0.6], fog: "#cfe0f2", fogNear: 60, fogFar: 600, sunDisc: "#000000",
    sunCol: "#ffe6c4", sunI: 2.0, sky: "#ffe2c0", ground: "#6a4a3a", hemiI: 0.6,
    bias: -0.00002, normalBias: 0.02,   // small depth bias: rooms have thin walls (-0.0003 = 14 cm leaked light at every wall join)
  },
};

/** world-only look per light (sky stops by elevation in degrees, river colours, cloud palette). All colours are
 *  ON-SCREEN targets under the current PBR-Neutral tone map; world.ts pre-inverts the tone map (shade.ts untone). */







export const LOOK                                      = {
  day: {
    // depth.md 2.2: horizon #9fb6e6 just above the skyline, upper sky #5e93d9 at ~20 deg (grade: frame top #5997e2)
    sky: { c: ["#b8d0ec", "#9cbfea", "#6a9fe0", "#4f8cdb", "#3373cc"], e: [0, 3, 8, 16, 40] },
    water: { near: "#22a7b6", mid: "#167fb2", far: "#1a5596", crest: "#7ddfe8", trough: "#0e4a80", glint: "#ffffff", shade: [0.5, 0.56, 0.72] },
    cloud: { lit: "#fbf8f1", mid: "#e1e5f3", shade: "#c3cbe9" },
    bounce: [0, 0, 0],
    sat: 1.08,
  },
  golden: {
    // sunset, not dusk: #ffd08a horizon, peach/orange through ~10 deg, warm rose at 20, muted warm mauve only near the top
    // (the golden grade adds ~+11/255 blue to shadows/mids, so these lean warm)
    sky: { c: ["#ffc47c", "#f7ae78", "#e8967c", "#c4848e", "#8a6f8a"], e: [0, 4, 10, 20, 40] },
    water: { near: "#1e3a6e", mid: "#355f96", far: "#d4a48e", crest: "#d9a088", trough: "#16294f", glint: "#ffe2b0", shade: [0.42, 0.46, 0.72] },
    cloud: { lit: "#ffd2a8", mid: "#f2a08f", shade: "#a98fc4" },
    bounce: [0.04, 0.02, 0.0],
    sat: 1.1,
  },
  // reference night skies are saturated blues (#1849b4-#1857c8, C* 66-69), violet glow at the horizon; night water
  // #1c6ec8 -> #083a7c (crest #3494a1, trough #0f5e74); dusk cloud puffs #9e96ab / #7b88af
  // night: deep navy zenith -> saturated blue -> a violet glow on the horizon (ref night fog #877aea); clouds dim,
  // barely above the sky (the reference night frames show stars, rarely clouds). sat .55: albedo hues are pulled to
  // grey so the moonlight colours them (no bright green trees by moonlight); lamps / windows keep the full albedo.
  night: {
    sky: { c: ["#5058c0", "#3e52bc", "#2a44ac", "#182f88", "#0b1a58"], e: [0, 4, 10, 20, 40] },
    water: { near: "#0b357a", mid: "#13519e", far: "#3a5cae", crest: "#4f86d4", trough: "#08295c", glint: "#c4d4ff", shade: [0.55, 0.6, 0.82] },
    cloud: { lit: "#5d66ac", mid: "#48509a", shade: "#343c7e" },
    bounce: [0, 0, 0],
    sat: 0.4,
  },
  overcast: {
    sky: { c: ["#d4d9e1", "#c8ced9", "#b7c0ce", "#a9b5c6", "#98a7bd"], e: [0, 3, 8, 16, 40] },
    water: { near: "#3c6e86", mid: "#4d8299", far: "#90a8ba", crest: "#a9c8d6", trough: "#2c556a", glint: "#eef6fa", shade: [0.72, 0.74, 0.8] },
    cloud: { lit: "#eef0f4", mid: "#d4d9e3", shade: "#aeb7c8" },
    bounce: [0, 0, 0],
    sat: 1.25,
  },
  interior: {
    sky: { c: ["#cfe0f2", "#b4d0ee", "#8ab4e6", "#6a9fe0", "#4f8cdb"], e: [0, 3, 8, 16, 40] },
    water: { near: "#22a7b6", mid: "#167fb2", far: "#1a5596", crest: "#7ddfe8", trough: "#0e4a80", glint: "#ffffff", shade: [0.5, 0.56, 0.72] },
    cloud: { lit: "#fbf8f1", mid: "#e1e5f3", shade: "#c3cbe9" },
    bounce: [0.03, 0.015, 0.01],
    sat: 0.85,
  },
};

/** fields added by the merge (env.js reads them):
 *  grade      name of the POST grade preset (= preset name)
 *  disc       sun / moon disc + halo: { col: linear HDR rgb, size: disc radius deg, halo: halo radius deg, haloK:
 *             halo colour = sunDisc x haloK } or null (CAS golden: (6.0, 4.4, 2.4), 1.7 deg, 24 deg, x1.3)
 *  shadowMinR minimum half-size (m) of the sun's shadow frustum (low suns throw long shadows; CAS golden 30)
 *  localK     gain on lamp (point / spot light) diffuse, shade.js uLocalK
 *  windowK    lit-window glow gain, shade.js uWinK (0 = windows dark)
 *  unlit      linear multiplier for unlit painted faces (signs), shade.js uUnlit (#e6e6e6 = .79 by day, CAS)
 *  stars      star field density on the sky dome (0 = none)
 *  ink        InkOptions for cas/post.js render({ ink }) (null = the CAS defaults). Interior: concaveGain 0 (the reference
 *             never inks wall / floor joins: reports/outlines.md). stage.js passes it as `ink: tk.light.ink ?? true`.
 *  windowK also lights the lamp halos (env.js lampHalo) and lantern glass: night 1.8 puts window panes at HDR ~1.45 (warm
 *  cream core #f9d597 after the Neutral tone map, ref lit window core #f2d7a4) so they bloom; golden .25 = faint. */
export const EXTRA = {
  day: { grade: "day", disc: null, shadowMinR: 12, localK: 1, windowK: 0, unlit: [0.79, 0.79, 0.79], stars: 0, ink: null },
  golden: { grade: "golden", disc: { col: [6.0, 4.4, 2.4], size: 1.7, halo: 24, haloK: 1.3 }, shadowMinR: 30, localK: 1, windowK: 0.25, unlit: [0.86, 0.68, 0.52], stars: 0, ink: null },
  night: { grade: "night", disc: { col: [2.2, 2.4, 2.9], size: 1.5, halo: 7, haloK: 0.45 }, shadowMinR: 12, localK: 1.5, windowK: 1.8, unlit: [0.3, 0.33, 0.52], stars: 0.6, ink: null },
  overcast: { grade: "overcast", disc: null, shadowMinR: 12, localK: 1, windowK: 0, unlit: [0.72, 0.72, 0.75], stars: 0, ink: null },
  interior: { grade: "interior", disc: null, shadowMinR: 12, localK: 1, windowK: 1.2, unlit: [0.68, 0.6, 0.5], stars: 0, ink: { concaveGain: 0 } },
};
