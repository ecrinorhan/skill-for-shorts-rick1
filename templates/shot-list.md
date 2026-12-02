# Shot list: [title]

Runtime about 62 s · 15 – 17 takes · about 38 framings · 15 – 20 fast camera moves · 9 – 12 places · 35 – 40 sound cues.
Targets and their sources: `references/visuals.md` section 6.

## Cast

| Character | Role | Silhouette and job marker | Colours (main, second, accent) | Expressions used |
|---|---|---|---|---|
| | protagonist | | | |
| | authority or rival | | | |
| | doubter | | | |
| | crowd | | | |

## Places

| Place | Light preset (day, golden, night, overcast, interior) | Set pieces (houses, trees, hedges, props) | In-world text (invented names only) |
|---|---|---|---|
| | | | |

## Takes

One row per take. A take starts on the first word of its first sentence (a dissolve is centred 0.17 s after it,
`tk.s(i, 0.17)`, so it begins on the word). "Opening framing" is frame 1 of the take; every hold pushes in (the
renderer's default is 4.5 % per second). A fast move is 0.5 – 0.9 s (`move`); a reframe bigger than about half the frame,
or one that would pass through a set piece, is a hard cut inside the take instead (a new shot without `move`). Lens blur:
close-ups 12 – 16, medium shots 10 – 12, full shots ~7, wides 0 (`dof: 'auto'` picks these); about a third of the
runtime. Reactions land 0 – 3 frames before their word.

| # | Sentences | Join in | Place, light preset | Who: pose, expression | Opening framing (size, blur) | Fast move: on which word, to what | Effect, kick, in-world text | Sound cues |
|---|---|---|---|---|---|---|---|---|
| 1 | 1 | start | | hero doing the hook action | medium-long, hero looks at the camera | | white flash after the hook (optional) | action sound in the first 0.1 s |
| 2 | 2 | cut or dissolve | | | | | | |
| 3 | 3 – 4 | dissolve | | | | | | |

## Counts (fill in, then compare)

| | Planned | Target |
|---|---|---|
| Takes | | 15 – 17 |
| Hard cuts | | 0 – 3 |
| Framings | | about 38 |
| Fast moves | | 15 – 20 |
| Places | | 9 – 12 |
| Places with in-world text | | 5 – 7 |
| Changes of light | | 3 – 6 |
| Visual effects | | 8 – 12 |
| Sound cues | | 35 – 40 |
| Longest stretch without a new picture | | under 7 s |
| Share of runtime with lens blur | | about a third |
| Shots with a foreground prop | | about a third |
