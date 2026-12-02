// storyboard.mjs — a minimal starting point. Copy it into your project folder and replace the places, the cast and the takes.
// It needs a narration with at least three sentences (sentences.json, words.json, captions.json from voice.py).
// Reference: references/renderer.md (API) and references/look.md (the look). A full example: examples/bridge-keeper/storyboard.mjs.

// Your own cast. Keep skin-tone heads (never white): with the plum ink, hands and shaded bodies that keeps the cast original
// (references/originality.md). Both look vocabularies work: RICK fields (top, bottom, hat: {type}) or outfit fields (jacket, pants).
const cast = {
  hero: { skin: '#e9b98c', top: '#2f8f86', bottom: '#3a3f52', boots: '#2a2420', detail: 'scarf', detailColor: '#f0c040', hat: { type: 'cap', color: '#b33f3a' }, hair: { style: 'short', color: '#5a3a22' } },
  doubter: { skin: '#b9825a', jacket: '#7a5aa8', pants: '#3b3f52', boots: '#1d1b22', hat: 'tophat', moustache: '#2a2420', build: 'stout' },
};

// One small place, reused by every take with a different light. Build your own places the same way: a light preset, painted
// textures, set pieces, one sign with an invented name, something in the foreground now and then.
function yard(tk, light = 'day') {
  tk.light(light);                                                   // day | golden | night | overcast | interior
  tk.ground({ tex: 'grass' });
  tk.box(14, 0.01, 3, { p: [0, 0.005, 0.4], tex: 'cobble', cast: false });           // a lane: 1 cm, or it hides the boots
  // facades turned toward screen right: the day sun (az 75) comes from there, so they read lit, not in shade
  tk.house({ p: [-3.4, 0, -4.6], yaw: 30, w: 4.2, d: 4, h: 7, style: 0 });
  tk.house({ p: [1.8, 0, -5.4], yaw: 30, w: 4.6, d: 4, h: 8.4, style: 2 });
  tk.box(1.6, 0.9, 0.9, { p: [1.6, 0.45, -1.6], tex: 'planks' });                    // a crate
  tk.tree(5.4, -3.2, { h: 5.5 }); tk.bush(-6, -2.2, { h: 1.1 }); tk.hedge(-0.6, -2.2, { h: 0.9, w: 2.4 });
  tk.sign('NO\nENTRY', { p: [-1.9, 2.0, -2.15], w: 1.2, h: 0.85 });                 // in-world text
  tk.cloud([-18, 26, -80], 1.2);
  if (light === 'night') { tk.lamp([0.4, 2.4, -1.4], '#ffc56a', 16, 9, { glow: 0.5 }); }
}

const takes = [];
const T = (id, start, join, build) => takes.push({ id, start, join, build });

// 1. Hook: the action is on screen in frame 0, a kick on the hit, a white flash after the hook.
T('hook', 0, 'start', (tk) => {
  yard(tk, 'day');
  const a = tk.s(0), e = tk.e(0), hit = a + (e - a) * 0.5;
  tk.actor('hero', 'hero', { p: [0.2, 0, 0], pose: 'hold', expr: 'determined', face: 'right', item: 'cup' })
    .key(hit, { pose: 'pointDown', expr: 'smug', blend: 0.18 });
  tk.cam([
    { t: 0, pos: [0.4, 1.5, 6.2], look: [0.3, 1.15, 0], dof: 'auto' },                                   // medium shot: soft background
    { t: a + (e - a) * 0.55, move: 0.6, pos: [2.4, 1.55, 3.4], look: [0.45, 1.3, 0], orbit: 3, dof: 'auto' }, // fast move in, 3/4 from the crate side
  ]);
  tk.kick(hit, 1);
  tk.flash(e);
  tk.sfx('pop', 0.05, { gain: -20 });
  tk.sfx('thud', hit, { gain: -16 });
  tk.sfx('whoosh', a + (e - a) * 0.55, { gain: -27 });
  tk.ambience('wind', { gain: -46 });
});

// 2. The doubter. A hard cut on the first word of sentence 2, a punch-in on the line.
T('doubter', (tk) => tk.s(1), 'cut', (tk) => {
  yard(tk, 'golden');
  const a = tk.s(1);
  tk.actor('doubter', 'doubter', { p: [-0.9, 0, 0.3], pose: 'hips', expr: 'bored', face: 'right' }).key(a + 0.8, { pose: 'shrug', expr: 'worried' });
  tk.actor('hero', 'hero', { p: [1.0, 0, 0], pose: 'stand', expr: 'smug', face: 'left' });
  tk.cam([{ t: a - 1, pos: [-3.9, 1.55, 3.9], look: [0.1, 1.25, 0], punch: 0.14, roll: 4 }]);   // 3/4 two-shot: both stay in frame
  tk.sfx('thud', a + 0.05, { gain: -24 });
});

// 3. Later. A 10-frame dissolve that starts on the first word of sentence 3, and a change of light.
T('night', (tk) => tk.s(2, 0.17), 'dissolve', (tk) => {
  yard(tk, 'night');
  const a = tk.s(2);
  tk.actor('hero', 'hero', { p: [0.4, 0, 0.2], pose: 'carry', expr: 'happy', face: 'right', item: 'lantern' }).walk(a + 0.4, a + 2.4, [2.4, 0.4]);
  tk.motes({ x: [-2, 3], y: [0.4, 2.6], z: [-1, 2] }, 40, { c: '#ffe9b0', opacity: 0.6 });
  tk.cam([
    { t: a - 1, pos: [-1.0, 1.9, 7.5], look: [1.0, 1.1, 0] },
    { t: a + 2.6, move: 0.7, pos: [3.4, 1.4, 3.6], look: [2.4, 1.2, 0.4], dof: 11 },
  ]);
  tk.sfx('steps', a + 0.4, { dur: 2.0, every: 0.25, gain: -28 });
  tk.sfx('swish', a + 2.6, { gain: -27 });
  tk.sfx('chime', a + 3.2, { gain: -24 });
});

export default { cast, takes };
