# Cartoon 3D fact-story Shorts

A Claude skill that makes ~60-second vertical story Shorts about one true fact: flat bean-head cartoon characters with
dark-plum ink outlines standing in a painted, lit 3D world, with ink lines, lens blur, bloom and a colour grade, word-timed
captions, a synthesized score and effects, mixed to −14 LUFS. Everything runs on your own computer: three.js in headless
Chromium (on the GPU when there is one), Python for the voice and the mix. No AI video generator, no Remotion.

It merges two skills:

- **fact-story-shorts** gives the logic: the formula and numbers measured on 20 reference Shorts, the beat sheet and the
  script checker, Kokoro narration with word timings and captions, the storyboard API, the renderer core, the mix targets,
  the measuring tool and the checklists.
- **cartoon-3d-short** gives the models and the look: the characters, houses, cartoon plants, painted textures, sky,
  water, light presets, two-tone shading, ink outlines, lens blur, grade, the sound generators and the look study.

Where they disagreed, the cartoon-3d-short version won, except that captions stay on and the sound follows the measured
levels (`SKILL.md`, section 3).

## Install

1. Copy this folder to `~/.claude/skills/cartoon-3d-fact-shorts/`.
2. Have Node 20+, ffmpeg and Python 3.10+ (or `uv`) on the PATH, then run `python scripts/install.py`.
3. In Claude Code, say: *"Use the cartoon 3D fact shorts skill and make a short about …"*.

Claude then follows `SKILL.md`: fact, script and check, narration and captions, shot list, storyboard, stills against the
look, the 2K render, the mix, the checks.

## What's inside

| Path | What it is |
|---|---|
| `SKILL.md` | the workflow, the numbers, the look, the checklist |
| `references/` | the measured style (`style-bible.md`), script, visuals, captions, sound, renderer API, look values (`look.md`), originality rules, the look study (`cas/`) |
| `scripts/` | installer, script checker, narration, renderer, mixer, QA and measuring tools |
| `templates/`, `examples/` | project templates and a worked example |
| `analysis/` | how the 20 reference Shorts were measured |

Provenance and licences: `NOTICE.md`. Stories, characters and voice must always be your own (`references/originality.md`).
