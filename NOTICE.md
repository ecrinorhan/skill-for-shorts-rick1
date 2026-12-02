# Where this skill comes from, and the licences

`cartoon-3d-fact-shorts` merges two skills:

| Part | Source | Licence |
|---|---|---|
| Workflow, script formula and checker, narration and captions, storyboard API, renderer core (`render.mjs`, `stage.js`), mix logic and targets, measuring tool, analysis pipeline and its data, examples, `references/*.md` (except `references/cas/`) | **fact-story-shorts** (`skill-for-shorts-rick-hoplite-athenai-81a97638`) | The source archive ships no licence file. Treat these parts as provided by their author for your own use; ask the author before redistributing them. |
| Characters (`scripts/render/cas/toon.js`, `cardshade.js`, `cards.js`), world builders and painted textures (`build.js`, `paint.js`), light presets and two-tone shading (`lights.js`, `shade.js`, `env.js`), post chain (`ink.js`, `lensblur.js`, `grade.js`, `post.js`), camera grammar (`camera.js`), sound generators (`scripts/audio/`), QA scripts (`scripts/qa/`), look study (`references/cas/`) | **cartoon-3d-short** (`claude-animated-shorts-main`) | MIT, Copyright (c) 2026 Mr omi (`LICENSE-CAS`). Its reference frames and contact sheets are included for style study only. |

Both sources studied the same kind of reference channel. Its videos, stories, characters, voice, music and frames are not
part of this skill and must never be copied (see `references/originality.md`).

## Bundled third-party files

| Component | Where | Licence |
|---|---|---|
| three.js 0.170.0 | `scripts/render/node_modules/three` | MIT |
| postprocessing 6.39.6 | `scripts/render/node_modules/postprocessing` | Zlib |
| Playwright 1.65.1 | `scripts/render/node_modules/playwright*` | Apache-2.0 |
| Archivo (caption font) | `assets/fonts/` | SIL Open Font License 1.1 (`assets/fonts/OFL.txt`) |

## Downloaded by `scripts/install.py`, not bundled

Kokoro-82M model files (Apache-2.0), kokoro-onnx (MIT), wav2vec2 base 960h through torchaudio (MIT), PyTorch and
torchaudio (BSD), praat-parselmouth (GPL-3.0-or-later), num2words (LGPL), the Playwright Chromium build (BSD-style) and the
Python packages in `requirements.txt`. The full table, with the measuring tool's extra models, is in
`references/assets-and-tools.md`.

## Optional models you add yourself

Kenney game-asset models (CC0, kenney.nl): put the `.glb` files in `assets/kenney/` (see `assets/kenney/README.md`).
Without them the renderer uses its own cartoon trees, bushes, hedges and banners and leaves the other props out.

This is information, not legal advice: check every licence yourself before commercial use.
