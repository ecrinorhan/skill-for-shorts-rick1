# The bundled renderer: storyboard reference

`scripts/render/render.mjs` turns a project's `storyboard.mjs` into frames with three.js in headless Chromium. A storyboard
is plain JavaScript: a cast, and a list of takes. Every moment is computed from the time alone, so frames can be rendered
in any order and in parallel. A complete, working storyboard is `examples/bridge-keeper/storyboard.mjs`; a minimal one is
`templates/storyboard.mjs`.

The API is the fact-story-shorts one; what it draws is the cartoon-3d-short look: characters drawn by `cas/toon.js` on
lit cards, a two-tone world under a light preset, painted textures, ink lines, lens blur, bloom, a Neutral tone map and a
fitted grade (`look.md`). Old storyboards keep working: their colours are rendered through the same light model.

Units: metres, seconds, degrees. `y` is up. A standing adult is 1.7 m tall. The frame is designed at 1080 × 1920 with a 35°
vertical field of view by default; every pixel size scales with the output size.

## Commands

```
node scripts/render/render.mjs <project> --timeline        # write timeline.json (takes, camera moves, sound cues, kicks, flashes); no frames
node scripts/render/render.mjs <project> --still 0,45,300  # preview frames into <project>/stills/00045.jpg ... (1080 x 1920)
node scripts/render/render.mjs <project> --frames 0:150    # render frames 0-149 and encode <project>/preview.mp4 (1080 x 1920)
node scripts/render/render.mjs <project>                   # render everything at 1440 x 2560 and encode <project>/video.mp4
```

| Option | Meaning | Default |
|---|---|---|
| `--scale k` | output size = 1080 × 1920 × k; 0.5 for quick checks, 1.3333 = 1440 × 2560 | 1.3333 for the full render, 1 otherwise |
| `--workers n` | parallel browser processes for the full render or `--frames` | 3 |
| `--gpu mode` | `auto`, `d3d11`, `vulkan`, `swiftshader`, `default` (also the `RENDER_GPU` variable) | `auto` |
| `--no-captions` | leave the burnt-in captions out (the same as `style.captions: false`) | captions on |
| `--crf n` | x264 quality of the encode | 16 |
| `--quality q` | JPEG quality of the frames | 0.95 (full and `--frames`), 0.92 (stills) |

`--gpu auto` uses Direct3D 11 on the high-performance GPU on Windows (then Vulkan; the browser default elsewhere) and
falls back to software WebGL, which is about 25 times slower. The project folder must already hold `sentences.json`,
`words.json`, `captions.json` and `voice_meta.json` (written by `voice.py`).

`--timeline` prints the counts (takes, camera moves, sound cues, kicks) and a staging warning for every hold whose
creeping push ends below 60 % or above 160 % of its starting distance: add a shot there.

The full render and `--frames` write JPEG frames into `<project>/frames/` and encode them with x264 (`slow`, yuv420p,
limited-range BT.709, tagged as such, `+faststart`). On a 4 GB GTX 1650 a 62-second video renders at 1440 × 2560 in
about 1.5 – 3 minutes with 3 workers (50 – 85 ms a frame, depending on the sets) plus about 4 minutes of encoding.
Each worker keeps only the take it is drawing and its neighbours on the GPU; a worker whose page still crashes (out of
GPU memory) reopens it and goes on from the same frame, up to 3 times. If it keeps failing, use `--workers 2`.

To check one piece on its own (a set, a character sheet, a post-processing A/B) without a project:
`node scripts/render/dev/harness.mjs dev/tests/<module>.js out.png [--w 1080 --h 1920 --gpu auto --arg '<json>']` renders
a test module in the same page, on the same GPU (examples in `scripts/render/dev/tests/`).

## File layout

```js
import * as THREE from 'three';                 // only if you need raw three.js ('/three.module.js' also works)
import { POSES } from '/cast.js';               // only if you tweak poses
const cast = { hero: { skin: '#e9b98c', top: '#c9742e', bottom: '#4a3f38', hat: { type: 'brim', color: '#6a4a2e' } } };
const takes = [];
const T = (id, start, join, build) => takes.push({ id, start, join, build });

T('hook', 0, 'start', (tk) => { tk.light('day'); /* build the place, the cast, the camera and the cues */ });
T('setup', (tk) => tk.s(1), 'cut', (tk) => { /* ... */ });
T('chains', (tk) => tk.s(2, 0.17), 'dissolve', (tk) => { /* ... */ });

export default { cast, takes, style: { push: 0.045 } };   // style is optional
```

A take runs from its `start` to the next take's `start` (the first take always starts at 0). Give `start` as a number of
seconds or as a function of `tk`. For a dissolve, start the take about 0.17 s after its sentence begins
(`tk.s(i, 0.17)`): the dissolve is centred on the start, so it then begins on the first word, which is what the
reference does. Every take needs a `tk.cam([...])`.

| Take field | Meaning | Default |
|---|---|---|
| `id` | name, used for random seeds and in `timeline.json` | required |
| `start` | seconds, or `(tk) => seconds` | required |
| `join` | `'dissolve'`, `'cut'`; the first take is `'start'` | `'dissolve'` |
| `joinFrames` | dissolve length in frames | `style.dissolveFrames` (10) |
| `exposure` | scene exposure, a multiplier before the tone map (also `tk.exposure = k` in the build) | 1 |
| `tint` | accepted for old storyboards (also `tk.tint.set(c)`) and ignored: the characters take the scene's light | |

Inside a build, `tk.start` and `tk.end` are the take's times, `tk.r()` is a random number generator seeded by the take's
id (use it instead of `Math.random()`, which would make every frame different), and `tk.scene` / `tk.camera` are the raw
three.js objects. `/stage.js` also exports `rng(seed)`, `hash(string)`, `track(keys, t, ease)` and `EASE`.

## Timing helpers

| Call | Returns |
|---|---|
| `tk.s(i, offset = 0)` | start of sentence `i` (0-based, as in `script.json`) plus `offset` seconds |
| `tk.e(i, offset = 0)` | end of sentence `i` |
| `tk.word(/^regex/i, nth = 1, offset = 0)` | start of the `nth` spoken word matching the regex. Throws if the word is not in the narration |

Always time things to sentences and words, never to hard-coded seconds. If you change the script and rebuild the voice,
the storyboard follows. Visual reactions land 0 – 3 frames before their word: `tk.word(/^snap/i, 1, -0.05)`.

## Light

Every take gets one light. Prefer a preset:

`tk.light(preset, o)` builds the take's sky, fog, sun and grade from `cas/lights.js`. The sun is camera-relative and
frozen per take (it is placed from the take's first camera shot), as in the reference: `o.az` (degrees from the
camera's forward axis: 0 = straight ahead = backlight, 90 = screen right, 180 = behind the camera) and `o.el`
(elevation) move it; `o.dir` = `[x, y, z]` (toward the sun) pins it in the world instead. `o.fogNear`, `o.fogFar` and the
other preset fields can be overridden; `o.sky: false` leaves the sky dome and all fog out (rooms); `o.ink: false` leaves
the world ink lines out of the take. Names such as `sunset`, `dusk`, `moonlit`, `cloudy` or `indoor` map to the nearest
preset.

| Preset | Sun (az / el) | Fog (m) | Character |
|---|---|---|---|
| `day` | 75° / 48° | 25 – 300 | blue sky, warm lit side, cool shade, a sun-direction tail on the contact shadows |
| `golden` | 6° / 7° (backlit) | 50 – 380 | peach horizon, violet-blue shadows, a sun disc that blooms, real card shadows; windows glow a little |
| `night` | 60° / 34° (moon) | 30 – 320 | navy, stars, lit windows; lamps light the walls near them |
| `overcast` | 40° / 62° | 20 – 260 | soft shadowless daylight, grey-blue contact shadows |
| `interior` | 100° / 32° (window light) | 60 – 600 | warm room light, rose-plum shadows, glowing practicals; no ink on wall / floor joins |

Older calls still work and are folded into the same light model: `tk.sky(top, bottom, { near, far, fog, fogColor })`,
`tk.fog(c, near, far)`, `tk.sun({ c, i, dir, area, map, focus })`, `tk.hemi(sky, ground, i)`. Their colours steer the
sky, the fog and the lit / shade colours; the nearest preset gives the rest (terminator, lift, card light, grade).
`tk.sun`'s `dir` is the world direction toward the sun, `area` a fixed shadow half-size in metres (default: fitted to the
shot), `map` the shadow-map size (2048), `focus` the point the shadow area follows (default: the camera's look point).
RICK's `mid` (sky) and `soft` (sun) are accepted and ignored. A take with `tk.light()` keeps its preset: the colours of
`tk.sky`, `tk.sun` and `tk.hemi` and the fog `tk.sky` implies are ignored; `tk.fog()` and `tk.sun`'s `dir`, `area`,
`map` and `focus` still apply.

| Light-related | |
|---|---|
| `tk.lamp([x, y, z], c = '#ffd27a', intensity = 40, distance = 14, { glow, glowOpacity, in })` | a practical light; it lights nearby surfaces on top of the two-tone light (lanterns, windows at night); `glow` = radius of a halo on it |
| `tk.glow([x, y, z], radius, c = '#ffe9a8', opacity = 0.7, { in })` | a soft additive halo (no ink) |
| `tk.beam(p, r, length, radius, c = '#fff2c4', opacity = 0.16)` | a light shaft: a cone hanging down from `p`, rotated by `r` (degrees) |
| `emissive` / `glowI` on any shape | a glowing surface; values above 1 bloom |

## Camera

`tk.cam([...])` takes a list of shots. A shot holds from its `t` until the next shot's `t`.

| Shot field | Meaning | Default |
|---|---|---|
| `t` | when the shot begins | required |
| `pos`, `look` | camera position and the point it looks at, `[x, y, z]` | required |
| `fov` | vertical field of view in degrees | 35 |
| `push` | slow zoom toward `look`, as a rate per second (0.045 = 4.5 % per second). Negative pulls out | `style.push` (0.045) |
| `punch` | a faster push rate per second for the first `punchFor` seconds (soft 8-frame edges), for a punch word: 0.18 = 0.6 %/frame | none |
| `punchFor` | length of the punch in seconds | 1.17 (35 frames) |
| `orbit` | slow rotation around `look`, degrees per second | 0 |
| `drift` | `[x, y, z]` metres per second added to `look`; the camera keeps its offset, so it trucks along (a slow truck or follow) | none |
| `move` | seconds taken to travel here from the previous shot: a fast camera move inside the take | 0 (the first shot of a take needs none) |
| `ease` | `'glide'` (symmetric smootherstep), `'inOut'`, `'inOut3'`, `'out'`, `'in'`, `'linear'`, `'back'` | `'glide'` |
| `roll` | degrees of roll (4 – 5 on emphasis beats) | 0 |
| `shake` | `{ from, to, amp, freq }`: a shake between two times | `amp` 0.05 m, `freq` 17 |
| `kick` | impact times `[t, ...]` or `[{ t, amp }]` | none |
| `dof` | lens blur: blur-disc radius in px at 1080 × 1920 for things at infinity (0 or `false` = sharp), or `'auto'` | `style.dof` (`'auto'`) |
| `focus` | what the lens focuses on: `[x, y, z]` or a distance in metres | the `look` point |

`'auto'` blur reads the framing: 14 px for a close-up (under 1.3 m of frame height at the focus), 11 for a medium shot (2.6 m),
7 for a full shot (3.6 m), 0 for anything wider. During a `move` the blur follows the move. Aim for blur on about a third
of the runtime, never on establishing and wide shots, and focus on the eyes.

`tk.kick(t, amp = 1)` jolts the frame at `t`: the image flips sideways every frame and settles in 7 frames (amp 1.6 for the
climax). `tk.flash(t)` puts a 4-frame white flash at `t` (the reference style after the hook).

Give the first shot of a take a `t` about one second before the take starts (`a - 1`), so a dissolve into the take
already shows it drifting. Every shot with a `move` is written to `timeline.json` as a camera move; kicks and flashes
(as frame numbers) are written too. A new shot without `move` is a hard cut inside the take: use one for a reframe
bigger than about half the frame width, or one that would pass through a set piece.

## Characters

A cast entry is a look. Both vocabularies work, and can be mixed:

| fact-story-shorts look | cartoon-3d-short outfit |
|---|---|
| `skin`, `top`, `bottom`, `boots`, `build` (number: 1 regular, below 1 slimmer, 1.06 and above stockier), `hair: { style, color }`, `hat: { type, color, band, plume }`, `detail` (`coat`, `uniform`, `apron`, `scarf`), `detailColor`, `belt`, `sash`, `epaulettes`, `moustache` | `jacket`, `pants`, `boots`, `skin`, `hat` (string), `cap`, `hair` (string colour), `belt`, `buttons`, `sash`, `moustache`, `dress`, `rifle`, `sword`, `build` (`'adult'`, `'stout'`, `'kid'`) |

| Field | Values |
|---|---|
| `hair.style` | `short`, `side`, `grey`, `bald` |
| `hat.type` / `hat` | `cap`, `shako`, `shako_tall`, `bicorne`, `brim`, `beanie`, `tophat`, `bonnet`, `hair`, `none` |

`const a = tk.actor(id, lookName, { p: [x, y, z], pose, expr, face, item, height, gaze, in })` places a character. `p`
is where the soles stand, `face` is `'right'` by default. More options: `cast: false` (no real shadow), `contact: false`
(no contact shadow), and the drawing fields `a.key()` also takes.

| Method | Use |
|---|---|
| `a.key(t, { pose, expr, face, item, gaze, blend })` | change pose, expression, facing (`'left'`, `'right'`, `'front'`), held item or eye direction (`[x, y]`, x +1 = toward the facing side, y +1 = down; `null` = ahead) at time `t`. `blend` is the pose change time in seconds (0.2) |
| `a.walk(t0, t1, [x, z], { gait, step })` | walk in a straight line at the same height. `gait`: `walk`, `march`, `shuffle`, `run`; `step` = stride in metres (0.62). The character faces the way it walks, in profile when it crosses the frame |
| `a.offset((t) => [dx, dy, dz, rollDeg])` | add any motion: a jump, a ride, a shake. A positive `dy` lifts the character off its contact shadow, which stays on the ground and fades |
| `a.say(t0, t1)` | accepted and ignored: there is no lip-sync, in line with the reference |

`a.key()` (and the actor options) also take: `talk` (0 – 1 open mouth, or a function of `t`), `plant` (`true` = sit on
a seat 0.45 m above `p`; the default `false` keeps a seated pose at standing hip height, for riders and swings), `itemK`
(the hammer's strike 0 – 1, or a function of `t`), `view` (`'front'` or `'side'` to force a profile), `mode` (a
cartoon-3d-short body: `'march'`, `'stroll'`, `'stand'`, `'sit'`, `'fall'` from the front; `'march'`, `'stand'`,
`'swing'`, `'push'` in profile) and `contact`.

Poses: `stand`, `hips`, `point`, `pointUp`, `pointDown`, `armsUp`, `shrug`, `hold`, `carry`, `push`, `windup`, `throwEnd`,
`cower`, `salute`, `sit`, `laugh`, `stop`, `lean`. A pose can also be an object, for example
`{ ...POSES.sit, aF: [150, 10] }` (arm and leg angles in degrees, 0 = hanging straight down, +90 = pointing the way the
character faces; `aF` / `lF` = the arm / leg nearer the camera, `aB` / `lB` = the far one, each `[shoulder or hip, elbow or
knee bend]`, plus `lean` and `head`). An unknown pose, expression or item draws `stand`, `neutral` or nothing and prints
one warning.

Expressions: `neutral`, `smug`, `happy`, `grin`, `angry`, `shout`, `shock`, `worried`, `bored`, `determined`, `laugh`,
`dizzy`, and the cartoon-3d-short faces `stern`, `whistle`, `nervous`, `relief`, `relief_open`, `dazed`, `pained`,
`smile`, `smile_closed`, `lick`.

Held items: `lantern` (glows and lights the ground at night), `cup`, `sword`, `staff`, `sticks`, `drum`, `icecream`,
`shako`, `hammer`, `rifle`.

Characters are drawn on cards that always face the camera, lit by the take's light (tint, a soft side gradient toward the
sun, a bright floor where a shadow falls on them), with a tight contact shadow under the feet. They blink every 0.5 – 2.3 s
(4 frames), an expression change happens behind a blink, and they sway slightly. Mouths change with the expression only;
there is no lip-sync, in line with the reference. A character placed `in` a moving group rides along and still faces the
camera. Cards are depth-tested like everything else: stand a character on top of what it stands on (`p: [x, top, z]`),
and keep floor slabs that characters stand on at `y` 0 no more than 1 cm high, or the slab hides the boots while the
shadow still shows.

`tk.crowd([lookNames], n, (i, t) => [x, y, z], { variants, state, height, cast, in })` draws `n` characters cheaply:
character `i` uses variant `i % variants`, and every variant is one drawing. `state` is an object or
`(t, v) => ({ pose, expr, face, item, gaze })` (`v` = the variant's seed, 0 ≤ v < 1), or `{ phase, gait, spread, step,
dir }` for a walking crowd (`phase` in gait cycles, one cycle = two steps, for example `t * 0.9`; `spread: true` puts the variants out of step). A state also takes
`view`, `mode`, `plant`, `itemK`, `contact` and `blink` (0 open – 1 shut; default: each variant blinks on its own).

## Building a set

Every builder takes an options object: `p` position, `r` rotation in degrees, `s` scale, `c` colour, `c2` second colour,
`tex` painted texture, `rep` texture repeats `[u, v]`, `emissive`, `glowI`, `opacity`, `cast`, `receive`, `in` (a parent
group). Materials are the two-tone ones of the look (`tk.mat(o)` returns one). More material options: `double` (both
sides), `unlit` (a painted face no light can grey out), `flat` (faceted shading), `metal` of 0.3 or more or `shiny: true`
(the soft specular of the cartoon-3d-short iron; `rough` spreads it), `liftK` (cool lift in shadow), `map` (a texture of
your own), `fog: false`, `material` (a ready three.js material).

Painted textures (`tex`): `planks`, `stone`, `grass`, `gravel`, `cobble`, `brick`, `roof` (`c2: 'slate'` for slate),
`facade`, `plaster`, `wood`, `dirt`, `sand`, `snow`, `water`, `mottle`, `checker`; common names such as `deck`, `paving`,
`road` or `bricks` map to these. `c` / `c2` steer their palette; without them they keep the cartoon-3d-short colours.
Without `rep`, `tk.box` and `tk.plane` repeat the texture to keep its real size (a 40 m cobbled road is not one stretched
tile); give `rep` on the other shapes.

| Shapes | |
|---|---|
| `tk.box(w, h, d, o)`, `tk.cyl(rTop, rBottom, h, o, segments = 20)`, `tk.sphere(r, o, segments = 20)`, `tk.cone(r, h, o, segments = 16)`, `tk.plane(w, h, o)` (two-sided), `tk.tube(points, radius, o, segments = 40)` | basic solids |
| `tk.group({ p, r, in })` | an empty parent, to move or rotate several parts together |
| `tk.add(geometry, o)` | any three.js geometry |

| Set pieces | |
|---|---|
| `tk.house({ p, yaw, w, d, h, style })` | a gabled house with a painted facade, plinth, cornice, sills, door step and chimney. `p` = the centre of the footprint, the front faces local +z; `w` 7, `d` 8, `h` 7 / 8.4 / 9.8 by seed; `style` 0 – 7 or `cream`, `ochre`, `brick`, `timber`, `straw`, `terracotta`, `sandstone`, `redbrick`. Also `wall`, `roof`, `shutter` colours, `door`, `chimney`, `lit` (share of windows that glow at night, 0.45), `seed` |
| `tk.tree(x, z, { h, kind, y })`, `tk.bush(x, z, { h })`, `tk.hedge(x, z, { h, w })`, `tk.plant(kind, o)` | rounded cartoon plants. Kinds: `tree` / `oak` / `round`, `fat`, `tall` / `poplar`, `cone` / `pine`, `bush`, `hedge` (`w` long), `flowers` (`c` colour) |
| `tk.kit(name, { p, h, yaw })` | a Kenney CC0 model from `assets/kenney/` (none is bundled). Without the file, trees, bushes and hedges are the cartoon plants, `lantern` is a drawn street lantern (`light: true` adds its light), `banner-red` / `banner-green` the painted banner; anything else is left out |
| `tk.banner({ p, h, yaw, c })` | a painted cloth banner on a pole (3.6 m) |
| `tk.flag({ p, h, w, fh, c, yaw, wave })` | a waving flag on a pole: by default an invented pennant in colour `c`; `draw: (ctx, 256, 160) => {}` paints your own, `tex` takes a texture. Never a real country's flag unless the story needs that one |
| `tk.chain(points, o)` | an iron chain of real links along a path. Two points and `sag` (m) hang it; `points` can be `(t) => [...]` for a moving chain; `c` or `tex` makes a rope, rail or beam instead (`w`, `h` its section) |
| `tk.sign('TEXT\nLINE 2', { p, r, yaw, w, h, bg, c, posts, double })` | in-world text on a board with a wooden back; its face is unlit, so a side sun never greys it out. `posts` stands it on two posts, `double` writes both sides |

A house can be left out where it would block the camera: `import { setSight, sightRays } from '/cas/env.js'`, call
`setSight(sightRays([{ pos, look }]))` before `tk.house({ ..., cull: true })` and `setSight(null)` after.

| Environment | |
|---|---|
| `tk.ground({ c, c2, tex, size, tile, x, y, z })` | a large plane (500 m): painted grass, or `mottle` when `c` is not green; `tile` = metres per texture tile |
| `tk.water({ y, size, depth, flow, c, c2, x, z, rot })` | the cartoon river shader (colour by viewing angle, drifting crest marks, glints); `y` −0.4, `flow` `[u, v]` (the default drifts 0.35 m/s), `c` steers its colours |
| `tk.cloud([x, y, z], scale)` | a painted cloud about 28 m × `scale` wide, always facing the camera |
| `tk.scatter('pebble' | 'blade' | 'block', count, { x: [a, b], z: [a, b], y }, { c: [colours], s: [min, max], skip, cast, in })` | hundreds of small pieces; `skip(x, z)` returns true to leave a spot empty |

| Effects | |
|---|---|
| `tk.fx(kind, { t, p, size, life, rot, c })` | a drawn effect card: `burst`, `splash`, `puff`, `stars`, `creak`, `ring` (flat on water), `note`, `plank`, `drum`, `shako` (floating), `sign` (a picture sign), `cloud`, `puddle` (flat). `size` in metres, `life` in seconds (each kind has its own), `rot` in degrees |
| `tk.puff({ t, p, n, size, c, up, speed, life, g, flat, floor })` | a burst of dust, sparks or spray at time `t` (14 points, 0.7 s, gravity −2.5) |
| `tk.motes({ x: [a, b], y: [a, b], z: [a, b] }, n, { c, opacity, size })` | floating dust in light |
| `tk.ring({ t, p, r0, r1, life, c, opacity, upright })` | an expanding ring, for a pulse or an impact |

| Animation | |
|---|---|
| `tk.tween(object, 'position' | 'rotation' | 'scale', [[t, value, ease], ...])` | keyframes on any object; rotations in degrees, `ease` per key (default `'inOut'`) |
| `tk.every((t) => { ... })` | run code every frame. Must depend on `t` only |

## Sound cues

Cues are written into `timeline.json`, and `mix.py` synthesizes them with the generators in `scripts/audio/`.

`tk.sfx(type, t, { gain, pan, f, dur, down, every })`, with `gain` in dB (default −26; typical quiet cue −28, a key hit −12 to −18).
Optional: `pan` −1 – 1, `f` pitch in Hz, `send` (reverb), `dist` (metres from the camera: quieter, duller, wetter), `lpf`
(Hz).

| Kind | Types |
|---|---|
| One-shots | `thud`, `stomp` (`boots`: how many), `step`, `pop`, `blip`, `ding`, `chime`, `chain`, `squeak`, `whoosh` (`down: true` for a falling one), `swish`, `riser` (`dur`), `boom`, `rumble` (`dur`), `creak`, `drum`, `snap`, `splash`, `crash`, `neigh`, `sip`, and `cheer`, `murmur`, `oof`, `groan`, `whoa`, `hammer`, `applause`, `cymbal` |
| Repeating | `march`, `steps`, `drums` with `dur` and `every` (seconds between hits) |
| Background | `tk.ambience('river' | 'wind' | 'birds' | 'golden' | 'valley', { gain })` for the length of the take |

Aim for 35 – 40 cues in a minute: one on each fast camera move (`whoosh`, `swish`), one on each action, a `riser` into the
turn, one loud hit at the climax (with a `tk.kick` on the same frame). `mix.py` thins the busiest stretches to the measured
5 – 7 effects per 10 s and never moves a cue off its picture.

## Style defaults

`export default { cast, takes, style: { ... } }` can override: `push` 0.045, `dissolveFrames` 10, `dof` `'auto'`,
`captions` true, `vignette` 0 (the grade has its own), `captionFont` 74, `captionY` 1378, `captionStroke` 5.5,
`captionShadow` [4, 5]. The caption values are the measured ones at 1080 × 1920 and scale with the output; change them
only if you change the font (`assets/fonts/`).

## Working method

1. Write `timeline.json` (`--timeline`) and read the counts and warnings it prints: takes, camera moves, sound cues.
   Compare with `visuals.md` section 6.
2. Render one still from the middle of every take (`--still`). Check framing, that heads clear the caption line, that every
   character is lit and its boots show, and the readability traps in `look.md`. Compare with the reference frames side by
   side (`scripts/qa/sbs_sheet.py`).
3. Render a short stretch (`--frames 0:150`) to judge motion.
4. Render everything (2K), then mix and run `scripts/qa/short_qa.py`.
