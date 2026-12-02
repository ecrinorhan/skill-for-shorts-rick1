# The look: values, targets, traps

The look of this skill comes from *cartoon-3d-short* ("The Bridge That Fell for a Song", 67 s, 2026-10-31). Its values
were reached by measuring a reference channel (`cas/reports/*.md`), then four rounds of side-by-side review of renders
against reference frames. Starting scores (out of 10) and the end of round 4: colour day 5 → 7, golden 3 → 5-6, lighting
4 → 5-6, ink 5 → 6, textures 4 → 5-6, characters 7 → 7, depth 4 → 6-7, composition 6 → 6-7. These values win over any
older description in this folder. The code that holds them: `scripts/render/cas/`.

## 1. Final values (where they live)

- **Light presets** (`cas/lights.js`; the sun is camera-relative and frozen per take):
  - day: az 75 / el 48, lit [1.58, 1.5, 1.33], shade [.30, .29, .36], lift [.05, .06, .11] (cool tint only in shade), sky
    top `#3e7fd2` → horizon `#b8d0ec`, fog = horizon, 25 → 300 m, saturation 1.08, ~15 % blue haze past 60 m.
  - golden: az 6 / el 7 (backlit low sun), key toward `#FFB36B` x1.5, violet-blue shade (facade ≈ `#444380`), sky
    `#ffc47c` → `#8a6f8a`, peach fog only past 50 m, sun disc `#ffcf9e` + bloom, contact blobs + real card shadows.
  - night, overcast, interior: added in this skill in the same model (moonlight with lamps lighting nearby walls; soft
    shadowless daylight; warm practical light). Tuned on renders, not measured.
- **Albedos** (`cas/paint.js`, `cas/build.js`): muted brick / cream / ochre / terracotta houses with plinth, cornice,
  sills, hoods, door step, chimney + pot, heights 7 / 8.4 / 9.8 m; warm grey / beige stone (saturation −35 % from
  "storybook"); ochre wood with near-black seams; iron dark and desaturated. Never lemon, never lavender lit faces.
- **Ink** (`cas/ink.js`): `#030303`, 5.1 px near (6 m) → 3.3 px far (90 m) at 1080 x 1920, creases x0.8 from 35°, depth
  jumps from 1 %, fog tint 0.3 only far; character cards, effect cards, sky, clouds and particles are on layer `NOINK`
  (they carry their own ink or none).
- **Lens** (`cas/lensblur.js`, shot field `dof`): blur-disc radius at 1080: hook / river close-ups 15-16, close-ups 12-14,
  medium shots 10-12, park-like full shots 7, golden sway 5, wides and aerials 0. Focus on the eyes of the front row.
  `dof: 'auto'` (the default) picks 14 / 11 / 7 / 0 from the frame height at the focus distance.
- **Post** (`cas/post.js`): ink → lens pre → lens main → bloom (threshold 1.0, intensity .5, 6 levels, radius .6) →
  Neutral tone map → grade; MSAA 4. Film grain exists but is off (the reference measures no grain and it quadruples the
  file size).
- **Characters** (`cas/toon.js`, `cast.js`, `cas/cardshade.js`): bean heads h/w .94, plum ink `#241726`, eyes .26 of the
  head width apart, no blush; adults 3.5 head-heights; walk bob 5 %, lean 1-7°, planted 0.8 m stride; blinks 0.5-2.3 s;
  tight contact shadow ~.5 under the feet plus a sun-direction tail by day; golden rim light inner only (never an offset
  outer copy).
- **Camera** (`cas/camera.js`, `stage.js`): cuts on big jumps, smootherstep glides of 18-40 frames, every hold creeps (no
  static hold of 4 frames or more), flip kicks decaying over 7 frames on impacts, 4-4.6° rolls, foreground props in about
  a third of the shots.

## 2. Measured targets (from `cas/reports/`)

- **Ink.** World lines about 3 px at 1080 wide, near-black `#0b0a0c`, nearly constant with distance. Silhouettes, depth
  jumps and normal creases only; no line on wall / floor joins or on the horizon. Character cards are never outlined by
  the world ink; character ink is dark plum `#201628`-`#2f1d28`, thicker on the bottom / shadow side.
- **Colour.** Day median luma ~.57; non-ink 5th percentile ~.23 (no crushed blacks); lit chroma C* 90th percentile ~55;
  day sky top ~`#5e93d9`, horizon 1.28x brighter. Golden: peach horizon `#ffd08a`, violet-blue shadows (never brown),
  backlit sun.
- **Depth.** Lens blur on about a third of the screen time (close-ups, medium shots, inserts), 10-16 px at 1080, focus on
  the eyes; establishing and wide shots stay sharp. Fog = horizon colour, 25 → 420 m by day, 20 → 360 m golden. Bloom only
  on HDR emissives (threshold 1.0).
- **Camera.** Hard cuts on big jumps; everything else a smootherstep glide of 18-40 frames, peak ≤ 25 px/frame at 720p.
  Every hold pushes in 0.15-0.35 %/frame, 0.6 %/frame on punch words. Rolls of 4-5°. No hand-held float; impact shakes
  flip sign every frame and decay over 7 frames.
- **Characters.** About 3.5 head-heights, legs 1.4; stick limbs about 0.055 of the head width, ink-dot hands; bean head
  (h/w ~0.93, narrower chin, pointier crown); no blush or eye highlights; faces at brightness ~.93; walk bob 3-7 %, lean
  1-7°, planted feet; blinks every 0.5-2.3 s, 4 frames long.

## 3. Readability traps (check every new prop and shot)

- A swing drawn as one rope that disappears behind the kid reads as a hanging. Two ropes to a wide plank with the kid
  between them, and a frame whose legs clear the arc.
- Props closer than ~2 m to the lens become huge cut-off blobs at the frame edge. When a camera moves, re-check every prop
  near its new position.
- A foreground bush cut by the frame edge reads as a "green ball"; a foreground prop must be recognisable or gone.
- Flags: red + yellow star or diamond reads as Vietnam's. Use a period-correct flag, or an invented one that is not a real
  country's.
- Painted signs lit by a side sun go grey-blue and unreadable: sign faces are unlit (`tk.sign` does this).
- Golden rim light done as an offset outer copy turns every hat into a picture frame: inner rim only, head and torso only.
- Balcony or railing rails at chest height through characters: put the lens ~2.5 m up so rails cross legs, not torsos.
- Flat holds read as freezes in QA (12 frozen frames or more): every hold needs a creeping push-in.
- Keep heads in the upper 60 % of the frame: the caption crosses the picture at 70 %.

## 4. Gotchas of the renderer

- Kenney nature-kit materials are teal: `cas/build.js` recolours them by material name. Without the GLB files the
  renderer uses its own cartoon trees, bushes, hedges and banners.
- Cameras end up inside houses: keep the lens out of buildings (the CAS sight-line helpers in `cas/build.js` can leave out
  anything that blocks a camera ray).
- Ink in the same merged effect pass as the lens blur gets overwritten: ink is its own pass before the blur.
- Pixel-sized post parameters scale with the output height: stills at `--scale 0.5`, previews at 1, the final at 1.3333
  show the same picture.
- Interiors: the reference never inks wall / floor joins; `tk.light('interior')` turns the concave creases down.

## 5. The look-match loop (for any "make it look like X" pass)

1. **Measure the reference first**, one topic per pass (motion, depth, textures, characters, lighting, outlines, grade),
   numbers not adjectives, into a report like those in `cas/reports/`. Reports are the source of truth afterwards.
2. **Render the piece on its own**: `node scripts/render/dev/harness.mjs dev/tests/<test>.js out.png` renders one test
   module (a set, a character sheet, a post A/B) in the same page and on the same GPU as the real render. One owner per
   file: characters (`cast.js`, `cas/toon.js`, `cas/cardshade.js`), world (`cas/lights.js`, `cas/shade.js`,
   `cas/paint.js`, `cas/build.js`, `cas/env.js`), post (`cas/ink.js`, `cas/lensblur.js`, `cas/grade.js`, `cas/post.js`),
   camera and staging (`stage.js`, `cas/camera.js`, the storyboard).
3. **Compare side by side**: `PY scripts/qa/sbs_sheet.py out.jpg --ours a.jpg b.jpg --ref references/cas/frames/x.jpg`.
   Score each area out of 10 (colour day / golden, lighting, ink, textures, characters, depth, composition) with a numbered
   fix list that names frames; give each fix to the owner of the file.
4. Contracts between owners live in exported constants (`NOINK` from `cas/ink.js`, `TONE` / `CHAR` from `cas/shade.js`,
   `LIGHTS` / `LOOK` / `EXTRA` from `cas/lights.js`). Changing one means telling every owner that reads it.
