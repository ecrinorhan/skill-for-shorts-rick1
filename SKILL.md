---
name: cartoon-3d-fact-shorts
description: Write, storyboard, voice, caption, render, mix and check an original ~60-second vertical (9:16) Short that tells one true fact as a fast narrated cartoon story, in the "flat 2D cartoon characters standing in a painted, lit 3D world" style - bean-head characters with dark-plum ink outlines, ink-lined 3D sets with painted textures, two-tone sun light, lens blur, bloom and a colour grade, rendered with three.js in headless Chromium (GPU when there is one), final export 1440x2560. The logic (numbers measured on 20 reference Shorts, beat sheet and script checker, Kokoro narration with word-timed captions, the storyboard API, a mix to -14 LUFS, a measuring tool) comes from fact-story-shorts; the characters, sets, light, post chain, sound generators and look study come from cartoon-3d-short. Use for "Why X did Y" fact stories, a history or science story short with cartoon characters in 3D, "like the bridge video", "2D characters in a 3D world", or whenever a script, shot list, caption track or finished video has to match the measured style. Stories, characters and wording are always original.
---

# Cartoon 3D fact-story Shorts

A fact-story Short is about 62 seconds of non-stop narration over a cartoon story. Someone does something odd in the first
frame, it is doubted or goes wrong, and near the end one true fact explains it. The picture: flat, ink-outlined cartoon
characters on lit cards inside a painted 3D world, a camera that never stops moving, and one or two words of caption at a
time.

This skill merges two skills. **All of the logic** (workflow, formula, numbers, checker, narration, captions, storyboard
API, renderer core, timeline, mix targets, measuring, checklists) comes from *fact-story-shorts*. **The models and the
look** (characters, sets, textures, light presets, ink, lens blur, grade, sound generators, look study) come from
*cartoon-3d-short*. Where both said something about the same thing, the cartoon-3d-short version won; the table in section
3 lists every such case. Provenance and licences: `NOTICE.md`.

## 1. Formula, never material

Measurements and common craft are free to reuse: lengths, pace, caption geometry, camera rhythm, loudness, story shape.
The reference channel's stories, titles, sentences, characters, drawings, voice, music and frames are not.

- Write your own story about a fact you researched yourself. `scripts/check_script.py` fails a script that shares any
  6-word sequence with the reference narration and warns at 5 words. It compares hashes
  (`references/reference_shingles.json`); the reference text is not in this folder and must not be added to it.
- Use or design your own cast. The bundled cast differs from the reference cast on four of the six traits in
  `references/originality.md` (skin-tone heads, dark-plum thick-thin ink, coloured limbs with hands and boots, shaded
  bodies with buttons and belts). Keep it that way: white heads or black even outlines would make it match the reference.
- Never put a reference frame, audio clip or transcript into an image generator, a voice cloner or a style-transfer tool.
  The frames in `references/cas/` are for comparing the LOOK of your stills, never for copying content.
- Never name the reference channel in a voice-over, title or description.
- State what is real and what is invented in the script's `fact` field, with at least one source you actually read.

Read `references/originality.md` before you start and again before you publish.

## 2. The format in numbers

Means over the 20 reference videos. Spread, ranges and the confidence of every number are in `references/style-bible.md`.

| | |
|---|---|
| Frame | designed at 1080 x 1920 (9:16), 30 fps; final export 1440 x 2560 (2K); stereo audio at 44.1 kHz |
| Length | 62 s (58 – 66), 231 words, 222 words per minute, no pause of 250 ms anywhere |
| Script | 20 sentences of 12 words; the first is 14 words and ends at 3.8 s; 1 question; no call to action |
| Captions | always on; 1.26 words each, 2.9 per second; white with a black outline and a hard shadow; centred at 70 % of the height; each one appears a few frames before its word |
| Picture | 13 takes joined mostly by 10-frame dissolves; 17 fast camera moves; something changes every 1.6 s; the camera pushes in slowly the rest of the time; almost no static holds |
| Colour | brightness 109 of 255, contrast 53, saturation 114 of 255 over whole videos; warm and cool hues in balance |
| Sound | −14.1 LUFS, true peak −2.1 dBTP; voice on 98 % of the time; music 19 LU under the voice, never ducked; 6 short effects per 10 s |

### The look (cartoon-3d-short values; they win over any older description)

| | |
|---|---|
| Characters | bean heads (h/w ~.94, pointier crown, narrower chin) in skin tones, dark-plum ink `#241726` that is thicker on the side away from the light, stick limbs ~0.055 of the head width with ink-dot hands, adults ~3.5 head-heights (legs 1.4), no blush, no eye highlights, faces at ~.93 brightness; lit cards (scene tint, soft side gradient toward the sun, bright floor in shadow) with a tight contact shadow; blinks every 0.5 – 2.3 s, 4 frames long |
| World | painted HD textures (brick, plaster, stone, cobbles, planks, roof tiles, grass), gabled houses with plinth, cornice, sills and chimneys, rounded cartoon trees and hedges; two-tone light (lit colour x shade colour, never brown or lavender lit faces, never lemon walls) |
| Ink | world lines near-black, 5.1 px near (6 m) to 3.3 px far (90 m) at 1080 x 1920, silhouettes, depth jumps and creases only; the cards carry their own ink |
| Light | day: sun 75° / 48° camera-relative, median luma ~.57, sky top ~`#5e93d9`, horizon 1.28x brighter, fog = horizon colour; golden: low backlight, peach horizon `#ffd08a`, violet-blue shadows; also night (moonlight + lamps), overcast, interior |
| Depth | lens blur on about a third of the runtime: close-ups 12 – 16 px, medium shots 10 – 12, full shots ~7, wides 0, focus on the eyes; bloom only on glowing things |
| Post | ink → lens blur → bloom → Neutral tone map → colour grade, MSAA 4; no film grain |
| Camera | moves are smootherstep glides of 18 – 40 frames; every hold creeps in (default 4.5 %/s, 0.6 %/f on a punch word); impact kicks that flip every frame and settle in 7 frames; rolls of 4 – 5°; a foreground prop in about a third of the shots |

Confidence labels used throughout: **measured** = read directly from the video files; **estimate** = from separated audio
stems, a heuristic classifier, or a property that YouTube's compression changes; **by eye** = one AI reviewer per video
looking at extracted frames. Tool routes are marked **tested here** or **not tested here**.

## 3. Where the two sources disagreed

| Topic | fact-story-shorts | cartoon-3d-short | This skill |
|---|---|---|---|
| Captions | always on | none | on, as measured (`--no-captions` leaves them out) |
| Renderer | headless three.js | Remotion + React Three Fiber | headless three.js with the cartoon-3d-short models and post chain; no Remotion |
| Characters | loaf heads, mitten hands | bean heads, plum ink, ink-dot hands | cartoon-3d-short, driven by the fact-story-shorts poses, expressions, items and gaits |
| Light and colour | physical sun + fill, ACES tone map | two-tone presets, Neutral tone map, fitted grade | cartoon-3d-short |
| World outlines | "the sets have no outline" (by eye) | thin near-black lines, measured | inked |
| Blinks | "no regular blink" (by eye) | 0.5 – 2.3 s gaps, measured | blinks |
| Camera ease | smoothstep | smootherstep glide, kicks | glide by default, kicks available |
| Hold push | 3.5 %/s default (measured mean 4.1, range 1.4 – 11.8) | 0.15 – 0.35 %/frame | 4.5 %/s default (inside both) |
| Sound levels | −14.1 LUFS, music 19 – 20 LU under, never ducked | music +3 dB, effects −6 dB, ducked | fact-story-shorts levels |
| Sounds | synthesized in mix.py | synthesized effects and score generators | cartoon-3d-short generators behind mix.py |
| Final size | 1080 x 1920 | 1440 x 2560 | 1440 x 2560; previews 1080 x 1920 |
| Script | 20-sentence beat sheet | hook / setting / action / snap / deadpan / explanation / consequence / callback | the fact-story-shorts beat sheet |

## 4. What is in this folder

| Path | Use |
|---|---|
| `references/style-bible.md` | every measured number with mean, spread and confidence; what is fixed and what varies |
| `references/story-and-script.md` | choosing a fact, the four structures, beat sheet and word budget, first sentence, wording, ending, title, `script.json` |
| `references/visuals.md` | the look, characters, sets and light, camera grammar, effects, planning numbers, shot list |
| `references/captions.md` | caption spec, how words are grouped, timing |
| `references/sound.md` | voice, music, effects, mix targets, the sound generators |
| `references/renderer.md` | the storyboard API: takes, timing, camera, characters, set pieces, light presets, effects, cues |
| `references/look.md` | the cartoon-3d-short look: final values, measured targets, readability traps, the look-match loop |
| `references/originality.md` | what may and may not be reused; cast and fact rules |
| `references/assets-and-tools.md` | tools and assets with confidence labels, licences |
| `references/cas/` | the look study: `STYLE_BIBLE.md`, seven measured reports, 38 reference frames, 20 contact sheets, the original bridge-short source |
| `references/style_targets.json`, `references/reference_shingles.json` | targets and hashes the scripts read |
| `templates/` | `script.json`, `shot-list.md` and `storyboard.mjs` to copy into a project |
| `examples/bridge-keeper/` | a worked project: script, timed sheet, storyboard, narration timings, timeline |
| `examples/rat-tails/`, `examples/smoky-room/` | two more original scripts with timed sheets (no storyboard) |
| `scripts/` | `install.py`, `check_script.py`, `voice.py`, `render/render.mjs`, `mix.py`, `qa/short_qa.py`, `qa/sbs_sheet.py`, `measure/measure.py` |
| `scripts/render/` | the renderer: `stage.js` (storyboard API), `cast.js` (characters), `cas/` (models, light, post), `dev/harness.mjs` (render one test module) |
| `scripts/audio/` | the sound generators behind `mix.py` |
| `assets/fonts/` | Archivo (SIL Open Font License), the caption font |
| `assets/kenney/` | optional Kenney CC0 models (not bundled, see its README) |
| `analysis/` | the pipeline that measured the 20 reference videos, and its data |

## 5. Setup

```
python scripts/install.py              # script checker, narration, captions, renderer, mixer
python scripts/install.py --measure    # also what scripts/measure/measure.py needs
```

Needs Node 20+, ffmpeg on the PATH (with the `rubberband` filter, or the `rubberband` command), and Python 3.10 – 3.12 for
the tools (the installer uses `uv` to fetch Python 3.12 when the system Python is newer; torch 2.5.1 has no wheels for
3.13+). `tesseract` too for `--measure`. The installer creates `.venv/`, downloads the speech model (about 350 MB) into
`models/kokoro/` and the word-timing model (about 360 MB) into the torch cache, and checks `scripts/render/node_modules`
(three.js 0.170, postprocessing 6.39, Playwright) and the Playwright Chromium. Below, `PY` means `.venv\Scripts\python.exe`
on Windows and `.venv/bin/python` on Linux and macOS.

Rendering uses the GPU when Chromium can reach one (`--gpu auto`: Direct3D 11 on the high-performance GPU on Windows, the
browser default elsewhere) and falls back to software WebGL. On a GTX 1650 laptop a 1440 x 2560 frame with the full post
chain takes about 50 ms of GPU time; software rendering takes about 1.2 s.

## 6. Workflow

A project is any folder that holds `script.json` and, later, `storyboard.mjs`. Below, `P` is that folder. Run the
commands from this skill folder.

1. **Fact.** Pick one fact with a visible, physical consequence and fill in the fact card
   (`references/story-and-script.md` sections 2 and 3). Read the source yourself.
2. **Script.** Copy `templates/script.json` to `P/script.json` and write to the beat sheet (sections 4 to 10 of the same
   file). Then:
   ```
   PY scripts/check_script.py P/script.json --md P/script.md
   ```
   Fix every FAIL (exit code 1) and every WARN you did not intend. `--md` writes the timed beat sheet.
3. **Narration and captions.**
   ```
   PY scripts/voice.py build P                    # bundled text-to-speech voice
   PY scripts/voice.py build P --clips P/voice_in  # your own recording: 01.wav, 02.wav ... one per sentence
   PY scripts/voice.py probe out_dir               # compare the stock voices: pace, pitch, pitch range
   ```
   `build` removes pauses, sets the pace, times every word and writes `voice_dry.wav`, `words.json`, `sentences.json`,
   `captions.json` and `voice_meta.json`. Check the line it prints: about 222 words per minute, `pauses_ge_250ms` 0,
   about 1.26 words per caption. Everything after this step takes its timing from these files.
4. **Shot list.** Fill in `templates/shot-list.md`: cast, places, light per place, one row per take, with the planning
   numbers from `references/visuals.md` section 6.
5. **Pictures.** Copy `templates/storyboard.mjs` to `P/storyboard.mjs` and write one `T(...)` block per row
   (`references/renderer.md`; full example in `examples/bridge-keeper/storyboard.mjs`). Give every take a light preset
   (`tk.light('day' | 'golden' | 'night' | 'overcast' | 'interior')`) and build places from the set pieces (`tk.house`,
   `tk.tree`, `tk.hedge`, `tk.sign`, textured shapes).
   ```
   node scripts/render/render.mjs P --timeline          # timeline.json and the counts: takes, camera moves, sound cues
   node scripts/render/render.mjs P --still 0,45,300    # single frames into P/stills/ (1080 x 1920) to check framing and light
   node scripts/render/render.mjs P --frames 0:150      # a 5-second motion preview, P/preview.mp4
   node scripts/render/render.mjs P                     # every frame at 1440 x 2560, P/video.mp4
   ```
   Check stills against the look (step 7) before the full render.
6. **Sound.**
   ```
   PY scripts/mix.py P                        # voice chain, music bed, effects, loudness -> P/final.mp4
   PY scripts/mix.py P --video preview.mp4    # sound for the preview -> P/preview_sound.mp4
   ```
   The music and the effects are synthesized from the script's beats and the storyboard's cues by the generators in
   `scripts/audio/`, so there is nothing to license. `--seed`, `--bpm` and `--style` give a different bed. Read
   `P/mix_report.json` against `references/sound.md`.
7. **Look and quality checks.**
   ```
   PY scripts/qa/sbs_sheet.py P/look.jpg --ours P/stills/00045.jpg P/stills/00300.jpg --ref references/cas/frames/short01_0060.jpg
   PY scripts/qa/short_qa.py P                # black, white, frozen and popping frames, loudness, contact sheets
   ```
   Compare side by side with `references/look.md` (values, targets and the readability traps). Fix every frame
   `short_qa.py` flags.
8. **Measure (optional).**
   ```
   PY scripts/measure/measure.py P/final.mp4 work_dir --title "Your title" --as-youtube
   ```
   Runs the same measurements that were run on the reference videos and writes `work_dir/comparison.md`: **ok** (within
   15 % of the reference mean), **in range** (inside what the 20 videos span) or **OFF** for each metric. It downloads
   several large models on first use and is slow without a GPU.
9. **Check and publish.** Go through section 7, then title and description as in `references/story-and-script.md`
   section 11.

## 7. Finished-video checklist

Originality and facts
- [ ] The story, title, names, characters and wording are yours. `check_script.py` reports 0 failures and every 5-word
      warning was reworded.
- [ ] The title is not one the reference channel used and the story is not one it told.
- [ ] The cast differs from the reference cast on at least four of the six traits in `references/originality.md`.
- [ ] No reference frame, audio or text went into any tool. The voice is yours or licensed, not a clone or an imitation.
- [ ] The `fact` field says what is real and what is invented. Every claim in the explanation is in a source you read.
      No invented words or deeds are attached to a real, named person.

Script
- [ ] 215 – 245 words and 58 – 66 seconds.
- [ ] About 20 sentences averaging 12 words. The first sentence is about 14 words, describes an action that is on screen
      in the first frame, and ends by about 3.8 s.
- [ ] One question at the turn, the explanation late, the last line a consequence. No call to action, and the last line
      does not repeat the first.
- [ ] The title is 4 – 8 words in a pattern such as "Why …", "The X …" or "How …". No hashtags in the title or
      description.

Voice
- [ ] 200 – 246 words per minute (aim for 222), the same pace from start to finish.
- [ ] No pause of 250 ms or more. The voice sounds for about 98 % of the runtime.
- [ ] The first word starts about 0.1 s in. The file ends about 0.2 s after the last word, with no fade-out.
- [ ] The pitch moves over about 16 semitones. Spoken lines and questions sit 3 semitones or more away from the
      narrator's normal pitch. The bundled text-to-speech voice reaches about 14.

Captions
- [ ] A caption is on screen in every frame: one line, one or two words, about 2.9 per second.
- [ ] White with a near-black outline and a hard shadow, centred, at 70 % of the frame height, sentence case with
      punctuation.
- [ ] No coloured words, emoji, boxes or animation. Each caption is replaced by a hard switch.
- [ ] Heads and important props stay clear of the caption band.

Picture
- [ ] 1440 x 2560 at 30 frames per second for the upload (designed at 1080 x 1920).
- [ ] 13 – 17 takes, each starting on the first word of a sentence, joined mostly by 10-frame dissolves. Hard cuts are
      the exception.
- [ ] 15 – 20 fast camera moves of 0.5 – 0.9 s, and a new framing about every 1.6 s.
- [ ] A slow push-in on every hold. No stretch longer than about 7 s without a new picture, and no hold that reads as a
      freeze (`short_qa.py` flags 12 frozen frames or more).
- [ ] 9 – 12 places, in-world text with invented names on 5 – 7 of them, 3 – 6 changes of light, 8 – 12 visual effects.
- [ ] Every visual reaction lands 0 – 3 frames before its word.
- [ ] Every character is lit and readable; faces never lavender, walls never lemon, golden shadows violet-blue, not brown.
- [ ] The readability traps in `references/look.md` are checked on every new prop and shot (props closer than ~2 m to the
      lens, cut-off foreground blobs, flags, signs lit grey by a side sun, rails across torsos, a swing on one rope).

Sound
- [ ] −14.1 LUFS integrated, true peak at or under −2.1 dBTP, loudness range about 2 LU.
- [ ] One continuous music bed from the first frame to the last, 19 – 20 LU under the voice, never ducked.
- [ ] 5 – 7 short effects per 10 s, tied to things that happen in the picture. Most peak about 21 dB under the voice;
      at most about six are within 10 dB of it.

Publishing
- [ ] `mix_report.json` is on target and, if you ran `measure.py`, every OFF is understood.
- [ ] Synthetic voice and generated or altered pictures are disclosed as the platform currently requires.

## 8. Limits of what is known

- The numbers describe 20 Shorts from one channel over about five weeks. They say what that channel does, not why a
  video gets views.
- The narration was machine-transcribed and corrected against the on-screen captions. Nobody listened to the audio.
  Anything split into voice, music and effects comes from software-separated stems.
- "By eye" means an AI reviewer working from extracted frames. The look values in `references/look.md` were reached by
  four rounds of side-by-side review of renders against reference frames, also by an AI reviewer.
- How the reference videos are produced (software, voice, music, font) is not known; see `references/assets-and-tools.md`.
- What was run for this merged skill is listed in `references/assets-and-tools.md` ("Tested here").

## 9. Licences

See `NOTICE.md`. The cartoon-3d-short parts are MIT; the fact-story-shorts source archive carries no licence file. Some
installed tools are GPL (Praat through `praat-parselmouth`, eSpeak NG, Rubber Band), which concerns redistributing that
software rather than the videos made with it. This is information, not legal advice.
