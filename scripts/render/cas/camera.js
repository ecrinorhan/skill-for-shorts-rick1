// camera.js — the CAS camera grammar as small helpers for the RICK storyboard API (stage.js `tk.cam`, `tk.kick`).
// Source: the bridge short's story.ts (references/cas/bridge-src/story.ts) and references/cas/reports/motion.md.
//   - Every move inside a take is a symmetric smootherstep GLIDE (attack = release, ~10 f each on a 23 f move); a reframe
//     bigger than about half a frame width or a 40 % zoom is a hard cut instead (a new shot without `move`).
//   - Every hold creeps in: 0.15-0.35 %/f (4.5-10.5 %/s); about 0.6 %/f for ~35 f on a punch word (8 f soft edges).
//   - Impacts are KICKS: the image offset flips sign every frame (~3 px at 720p per unit) and decays to 0 in 7 f, with a
//     roll of about 0.23 deg per unit. No hand-held float.
//   - Rolls of 4-5 deg over >= 18 f on emphasis beats.
//   - Lens blur (thin lens, cInf = blur-disc radius in px at 1080x1920 for things at infinity): close-ups 12-16, medium
//     shots 10-12, full shots ~7, wides and aerials 0; focus on the eyes of the front row. On for about a third of the
//     runtime.
export const FPS = 30;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** CAS camera ease: symmetric smootherstep */
export const glide = (u) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };

/**
 * Push-in factor after `dt` seconds of a hold: the subject grows by `rate` per second (exponential dolly), and a
 * `punch` rate (per second) replaces it for the first `punchFor` seconds with soft 8-frame edges. Matches CAS pushK.
 * Returns the factor that scales the camera's distance to its look point (1 = no push).
 */
export function pushFactor(dt, rate, punch = 0, punchFor = 35 / FPS) {
  const x = Math.max(0, dt);
  let s = rate * x;
  if (punch > rate) {
    const n = punchFor * FPS, fx = x * FPS, soft = 8;
    // integral over frames of the soft-edged extra rate (closed form of CAS's per-frame sum, continuous in time)
    const edge = (f) => Math.max(0, Math.min(1, f / soft, (n - f) / soft));
    const steps = Math.min(fx, n);
    let acc = 0;
    for (let i = 0; i < Math.floor(steps); i++) acc += edge(i + 0.5);
    acc += (steps - Math.floor(steps)) * edge(Math.floor(steps) + 0.5);
    s += ((punch - rate) / FPS) * acc;
  }
  return Math.exp(-s);
}

/** sum of all kicks at time t: kicks = [{ t, amp }] (amp 1 = a normal impact, 1.6 = the climax) */
export function kickAt(t, kicks) {
  let a = 0;
  for (const k of kicks) {
    const n = Math.floor((t - k.t) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += (k.amp ?? 1) * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
}

/**
 * Apply a kick amount `a` to a camera pose { pos: Vector3, look: Vector3, fov, roll (deg) } in place: the look point
 * slides sideways by ~3 px at 720p per unit (and a little up), plus a roll of 0.23 deg per unit.
 */
export function applyKick(c, a) {
  if (!a) return c;
  const dx = c.look.x - c.pos.x, dy = c.look.y - c.pos.y, dz = c.look.z - c.pos.z;
  const L = Math.hypot(dx, dy, dz), h = Math.hypot(dx, dz) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  c.look.x -= (dz / h) * m; c.look.y += 0.6 * m; c.look.z += (dx / h) * m;
  c.roll += a * 0.004 * (180 / Math.PI);
  return c;
}

/**
 * Automatic lens blur from the framing: frame height at the focus distance -> cInf (px at 1080x1920).
 * CU (<= 1.3 m of frame height) 14, MS (<= 2.6 m) 11, FS (<= 3.6 m) 7, wider 0.
 */
export function autoDof(focusDist, fovDeg) {
  const h = 2 * focusDist * Math.tan((fovDeg * Math.PI) / 360);
  if (h <= 1.3) return 14;
  if (h <= 2.6) return 11;
  if (h <= 3.6) return 7;
  return 0;
}

/** white flash after a hook (CAS FLASH_AT): opacity per frame since the flash started */
export const FLASH = [1, 0.75, 0.45, 0.2];
