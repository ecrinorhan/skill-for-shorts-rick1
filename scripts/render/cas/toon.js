// Our own flat 2D cartoon cast (riflemen, officer, townsfolk, kid, parent) + 2D effects, drawn on a canvas.
// Construction v2 (characters.md, our own cast): superellipse heads (pointed crown 1.75 / full jaw 2.3, chin taper,
// seeded side bulge + tilt), bean torsos, single-stroke limbs with ink-dot hands, a thick-thin plum outline weighted
// away from the light, soft painted crescents, deadpan lidded eyes, no blush, no catchlights.
// Design space 600 x 1000 units (soles at y = 975); the canvas transform scales it.
export const INK = "#241726";
export const SKIN = "#ffe2c2";
const WHITE = "#ffffff";
const MOUTH = "#5a1e28";
const TONGUE = "#e86e78";
                                   
const SH_SKIN     = [0.96, 0.86, 0.84]; // measured shadow/lit ratio on skin heads
const SH_CLOTH     = [0.64, 0.66, 0.74]; // torsos: lit side -> far side ~0.65
const SH_FELT     = [0.62, 0.62, 0.7];

                                              
                      
                                                                                                                             
                                                                                                                                
                
  
                           

const rad = (d        ) => (d * Math.PI) / 180;
const clamp = (x        , a        , b        ) => Math.max(a, Math.min(b, x));
// ---------------- colours ----------------
// RICK set cast colours as plain canvas fillStyle, so any CSS colour worked there; the CAS shading below (mul / mix)
// does arithmetic on "#rrggbb". outfitOf() turns every colour field into "#rrggbb" once with hexColor(); a value that
// is not a colour warns once and falls back to that field's default.
const WARNED = new Set();
const warnOnce = (msg        ) => { if (!WARNED.has(msg)) { WARNED.add(msg); console.warn(msg); } };
const HEX6 = /^#[0-9a-f]{6}$/;
let CCTX = undefined;
/** a 1 x 1 2D context: the browser's own CSS colour parser (null outside a page) */
const cssCtx = () => {
  if (CCTX !== undefined) return CCTX;
  try {
    CCTX = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
      : typeof document !== "undefined" ? document.createElement("canvas").getContext("2d", { willReadFrequently: true }) : null;
  } catch (e) { CCTX = null; }
  return CCTX;
};
const h2 = (v        ) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
const HEXES = new Map();
/** any CSS colour (name, #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), hsl(), ...), "0xRRGGBB" or a number 0xRRGGBB ->
 *  "#rrggbb" (lower case; alpha is dropped: the drawings are opaque cut-outs), or null when it is not a colour */
export function hexColor(v) {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 && v <= 0xffffff ? "#" + v.toString(16).padStart(6, "0") : null;
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (HEX6.test(s)) return s;
  if (HEXES.has(s)) return HEXES.get(s);
  let m, out = null;
  if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(s))) out = `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`;
  else if ((m = /^#([0-9a-f]{6})[0-9a-f]{2}$/.exec(s)) || (m = /^0x([0-9a-f]{6})$/.exec(s))) out = "#" + m[1];
  else if (s) {
    const g = cssCtx();
    if (g) {
      // an unparsable value leaves fillStyle unchanged: two different sentinels tell "kept" from "set"
      g.fillStyle = "#010203"; g.fillStyle = s; const a = g.fillStyle;
      g.fillStyle = "#fdfcfb"; g.fillStyle = s; const b = g.fillStyle;
      if (a === b && typeof a === "string") {
        if (HEX6.test(a)) out = a;
        else if ((m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(a))) out = "#" + h2(+m[1]) + h2(+m[2]) + h2(+m[3]);
        else { // a modern colour function the getter keeps as written: read the pixel back
          g.clearRect(0, 0, 1, 1); g.fillStyle = s; g.fillRect(0, 0, 1, 1);
          const d = g.getImageData(0, 0, 1, 1).data;
          out = "#" + h2(d[0]) + h2(d[1]) + h2(d[2]);
        }
      }
    } else if ((m = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)/.exec(s))) out = "#" + h2(+m[1]) + h2(+m[2]) + h2(+m[3]);
  }
  HEXES.set(s, out);
  return out;
}
/** hexColor(v), or `dflt` with a one-time warning naming `what` when v is not a colour */
export function colourOr(v, dflt, what = "colour") {
  const h = hexColor(v);
  if (h) return h;
  warnOnce(`toon: ${what} ${JSON.stringify(v)} is not a CSS colour - using ${dflt == null ? "the default" : dflt}`);
  return dflt;
}
const hx = (c) => (typeof c === "string" && HEX6.test(c) ? c : hexColor(c) ?? "#808080");
export const mul = (c        , m    ) => {
  const n = parseInt(hx(c).slice(1), 16);
  const ch = (v        , k        ) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255, m[0])}${ch((n >> 8) & 255, m[1])}${ch(n & 255, m[2])}`;
};
export const shade = (c        , k        ) => mul(c, [k, k, k]);
export const mix = (a        , b        , t        ) => {
  const A = parseInt(hx(a).slice(1), 16), B = parseInt(hx(b).slice(1), 16);
  const ch = (s        ) => Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};
/** deterministic per-character random in [0, 1) */
const rnd = (seed        , k        ) => { const x = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const rotPts = (pts      , a        , cx        , cy        )       =>
  pts.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
const rotAbout = (q    , a        , c    )     => rotPts([q], a, c[0], c[1])[0];
const lerp2 = (a    , b    , t        )     => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** smooth curve from a through (near) k to b, as a polyline */
const curve = (a    , k    , b    , n = 10)       => {
  const c     = [2 * k[0] - (a[0] + b[0]) / 2, 2 * k[1] - (a[1] + b[1]) / 2], out       = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t;
    out.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]);
  }
  return out;
};

export const RIFLEMAN         = { jacket: "#357650", pants: "#3d4440", boots: INK, hat: "shako", belt: "#f1efe6", buttons: "#d9dde0", rifle: true };
export const OFFICER         = { ...RIFLEMAN, hat: "shako_tall", buttons: "#e8c45a", sash: "#c0353a", sword: true, moustache: "#4a3020", rifle: false, belt: null, build: "stout" };
export const KID         = { jacket: "#f08a2c", pants: "#3b5b9a", boots: "#f4f1ea", hat: "cap", cap: "#e2453c", build: "kid" };
export const PARENT         = { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#5a3b2a", hat: "hair", hair: "#5a3b2a" };
export const SKINS = [SKIN, "#f5c9a0", "#ecd0b6", "#c99067"];

export const soldier = (v = 0, extra                  = {})         => {
  const o         = { ...RIFLEMAN, skin: SKINS[v % 4] };
  if (v % 4 === 1) o.moustache = "#4a3426";
  if (v % 4 === 3) o.moustache = "#2a201a";
  return { ...o, ...extra };
};

export const townsfolk = (v = 0)         => {
  const coats = ["#3f6fb5", "#8c3b4a", "#5d7a3a", "#b5653f", "#2f5f6a", "#7b5ac9"];
  const o         = { jacket: coats[v % 6], pants: "#3b3f52", boots: "#4a3426", skin: SKINS[v % 4] };
  return v % 2 ? { ...o, hat: "bonnet", dress: ["#d9a441", "#c25a7a", "#5a8fc2"][v % 3] } : { ...o, hat: "tophat" };
};

export class Pen {
  g                          ;
  ol = 12;
  /** [angle, cx, cy] rotation about (cx, cy), optional post-translation [.., dx, dy] */
  rot                  = null;
  constructor(g                          ) { this.g = g; }
  P(x        , y        )     {
    if (!this.rot) return [x, y];
    const r = this.rot, a = r[0], cx = r[1], cy = r[2], dx = r.length > 3 ? r[3] : 0, dy = r.length > 4 ? r[4] : 0, c = Math.cos(a), s = Math.sin(a);
    return [cx + (x - cx) * c - (y - cy) * s + dx, cy + (x - cx) * s + (y - cy) * c + dy];
  }
  path(pts      , close         ) {
    const g = this.g;
    g.beginPath();
    pts.forEach((p, i) => { const [x, y] = this.P(p[0], p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    if (close) g.closePath();
  }
  /** filled shape with an ink outline; fill=null draws the outline only */
  poly(pts      , fill               , ol         ) {
    const g = this.g, w = ol ?? this.ol;
    this.path(pts, true);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (w) { g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke(); }
  }
  ell(cx        , cy        , rx        , ry        , fill               , ol         , a0 = 0, a1 = 360, rot = 0) {
    this.poly(ellPts(cx, cy, rx, ry, a0, a1, rot), fill, ol);
  }
  /** thick round-capped limb with an ink rim (effects, rope) */
  line(pts      , fill        , w        , ink = true) {
    const g = this.g;
    g.lineCap = "round"; g.lineJoin = "round";
    if (ink) { this.path(pts, false); g.strokeStyle = INK; g.lineWidth = w + 2 * this.ol * 0.9; g.stroke(); }
    this.path(pts, false); g.strokeStyle = fill; g.lineWidth = w; g.stroke();
  }
  stroke(pts      , w        , fill = INK) {
    const g = this.g;
    g.lineCap = "round"; g.lineJoin = "round";
    this.path(pts, false); g.strokeStyle = fill; g.lineWidth = w; g.stroke();
  }
  arc(cx        , cy        , rx        , ry        , a0        , a1        , w        , fill = INK) {
    const pts       = [];
    for (let i = 0; i <= 24; i++) pts.push([cx + rx * Math.cos(rad(a0 + ((a1 - a0) * i) / 24)), cy + ry * Math.sin(rad(a0 + ((a1 - a0) * i) / 24))]);
    this.stroke(pts, w, fill);
  }
  dot(cx        , cy        , r        , fill = INK) {
    const [x, y] = this.P(cx, cy);
    this.g.beginPath(); this.g.arc(x, y, r, 0, Math.PI * 2); this.g.fillStyle = fill; this.g.fill();
  }
  /** draw with a closed shape as clip */
  clip(pts      , fn            ) { const g = this.g; g.save(); this.path(pts, true); g.clip(); fn(); g.restore(); }
  /** flat fill + soft crescent on the side away from the light (light = canvas angle the light comes FROM).
   *  Radial ramp centred `shift` R toward the light: flat out to ~0.6 R on the far side, full shadow by ~0.8 R. */
  shadedFill(pts      , base        , shadow        , light        , R        , shift = 0.45, r0 = 1.05, r1 = 1.25) {
    const g = this.g, n = pts.length;
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / n; cy += y / n; }
    const [gx, gy] = this.P(cx + Math.cos(light) * shift * R, cy + Math.sin(light) * shift * R);
    const gr = g.createRadialGradient(gx, gy, 0, gx, gy, r1 * R);
    gr.addColorStop(0, base); gr.addColorStop(r0 / r1, base); gr.addColorStop(1, shadow);
    this.path(pts, true); g.fillStyle = gr; g.fill();
  }
  /** broad gradient across a shape along the light: lit edge = base, far edge = shadow (torsos, coats) */
  gradFill(pts      , base        , shadow        , light        , flat = 0.22) {
    const g = this.g, dx = Math.cos(light), dy = Math.sin(light), n = pts.length;
    let cx = 0, cy = 0, lo = Infinity, hi = -Infinity;
    for (const [x, y] of pts) { cx += x / n; cy += y / n; const d = x * dx + y * dy; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    const dc = cx * dx + cy * dy;
    const [ax, ay] = this.P(cx + dx * (hi - dc), cy + dy * (hi - dc)), [bx, by] = this.P(cx + dx * (lo - dc), cy + dy * (lo - dc));
    const gr = g.createLinearGradient(ax, ay, bx, by);
    gr.addColorStop(0, base); gr.addColorStop(flat, base); gr.addColorStop(1, shadow);
    this.path(pts, true); g.fillStyle = gr; g.fill();
  }
  /** thick-thin ink ring: w(θ) = w0 (1 + k cos(θ − thick)), θ from the contour centroid (canvas angles) */
  inkRing(pts      , w0        , thick        , k = 0.45, col = INK) {
    const n = pts.length;
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / n; cy += y / n; }
    const out       = [], inn       = [];
    pts.forEach((q, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      let nx = b[1] - a[1], ny = a[0] - b[0]; // outward normal for clockwise-on-screen contours
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const h = 0.5 * w0 * (1 + k * Math.cos(Math.atan2(q[1] - cy, q[0] - cx) - thick));
      out.push([q[0] + nx * h, q[1] + ny * h]); inn.push([q[0] - nx * h, q[1] - ny * h]);
    });
    const g = this.g;
    const trace = (r      ) => { r.forEach(([x0, y0], i) => { const [x, y] = this.P(x0, y0); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    g.beginPath(); trace(out); trace(inn.reverse());
    g.fillStyle = col; g.fill("evenodd");
  }
  /** flat strap with a thin ink rim (cross belts, sash, rifle, handles) */
  band(pts      , fill        , w        , rim        , cap                = "butt") {
    const g = this.g; g.lineCap = cap; g.lineJoin = "round";
    this.path(pts, false); g.strokeStyle = INK; g.lineWidth = w + 2 * rim; g.stroke();
    this.path(pts, false); g.strokeStyle = fill; g.lineWidth = w; g.stroke();
    g.lineCap = "round";
  }
}

const ellPts = (cx        , cy        , rx        , ry        , a0 = 0, a1 = 360, rot = 0, n = 48)       => {
  const r = rad(rot), pts       = [];
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n), x = rx * Math.cos(a), y = ry * Math.sin(a);
    pts.push([cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]);
  }
  return pts;
};

const rrect = (x0        , y0        , x1        , y1        , r        , n = 8)       => {
  const pts       = [];
  for (const [cx, cy, a] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]])
    for (let i = 0; i <= n; i++) pts.push([cx + r * Math.cos(rad(a + (90 * i) / n)), cy + r * Math.sin(rad(a + (90 * i) / n))]);
  return pts;
};

/** tapered stroke, thick end at a: brows, moustache halves */
const taper = (p     , a    , b    , wa        , wb        , col = INK) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  p.poly([[a[0] + nx * wa / 2, a[1] + ny * wa / 2], [b[0] + nx * wb / 2, b[1] + ny * wb / 2],
    [b[0] - nx * wb / 2, b[1] - ny * wb / 2], [a[0] - nx * wa / 2, a[1] - ny * wa / 2]], col, 0);
  p.dot(a[0], a[1], wa / 2, col); p.dot(b[0], b[1], wb / 2, col);
};

// ---------------- contours ----------------
                                                                                                                                             

/** superellipse "bean": separate crown / jaw exponents, egg taper (neg = narrower chin), one-side bulge, soft noise.
 *  Points run right -> down -> left -> up (clockwise on screen). */
export const blobPts = (cx        , cy        , B      , n = 72)       => {
  const ph = [rnd(B.seed, 11), rnd(B.seed, 12), rnd(B.seed, 13)].map((v) => v * Math.PI * 2);
  const pts       = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / (s < 0 ? B.nTop : B.nBot);
    let X = Math.sign(c) * Math.abs(c) ** e;
    const Y = Math.sign(s) * Math.abs(s) ** e;
    X *= (1 + B.egg * Y) * (1 + B.asym * Math.sign(X));
    const r = 1 + B.noise * (Math.cos(2 * t + ph[0]) + 0.7 * Math.cos(3 * t + ph[1]) + 0.5 * Math.cos(4 * t + ph[2]));
    const x = B.a * X * r, y = B.b * Y * r;
    pts.push([cx + x * Math.cos(B.rot) - y * Math.sin(B.rot), cy + x * Math.sin(B.rot) + y * Math.cos(B.rot)]);
  }
  return pts;
};

/** measured head: H/W 0.94, slightly pointed crown (1.75), fuller jaw (2.3), chin taper -0.12, 8 % bulge to the facing side */
export const headBlob = (seed        , a = 118, facing = 0)       => ({
  a, b: a * (0.94 + 0.08 * (rnd(seed, 1) - 0.5)),
  nTop: 1.75 + 0.3 * (rnd(seed, 2) - 0.5), nBot: 2.3 + 0.3 * (rnd(seed, 3) - 0.5),
  egg: -0.12 + 0.06 * (rnd(seed, 4) - 0.5),
  asym: (0.06 + 0.04 * rnd(seed, 5)) * (facing || (rnd(seed, 6) < 0.5 ? -1 : 1)),
  rot: rad(8 * (rnd(seed, 7) - 0.5)), noise: 0.008, seed,
});

/** thickest outline direction: away from the light, pulled toward the ground (64 deg measured for upper-left light) */
export const thickAngle = (light        ) => Math.atan2(-Math.sin(light) + 0.8, -Math.cos(light));
const DEF_LIGHT = rad(-120);

// ---------------- faces ----------------
                                                                                                                                
                                                 
                                                                                                               
                                                                                                                            
/** eyes [back, front], brows [inner, outer] offsets in u (+ = down), mouth kind */
const FACE                                                                             = {
  neutral: { eye: ["lid", "lid"], brow: [0, -1], mouth: "dash" },
  stern: { eye: ["lid", "lid"], brow: [3, -2], mouth: "frown" },
  grin: { eye: ["happy", "happy"], brow: [-3, -3], mouth: "grin" },
  laugh: { eye: ["squeeze", "squeeze"], brow: [-4, -4], mouth: "laugh" },
  whistle: { eye: ["dash", "dash"], brow: [-2, -4], mouth: "o" },
  nervous: { eye: ["small", "small"], brow: [-3, 2], mouth: "wave" },
  shock: { eye: ["shock", "shock"], brow: [-7, -6], mouth: "O" },
  relief: { eye: ["happy", "happy"], brow: [-2, 1], mouth: "smileWide" },
  relief_open: { eye: ["happy", "happy"], brow: [-2, 1], mouth: "grin" },
  dazed: { eye: ["spiral", "spiral"], brow: [-3, 2], mouth: "wave" },
  pained: { eye: ["squeeze", "lid"], brow: [-3, 2], mouth: "teeth" },
  smile: { eye: ["dot", "dot"], brow: [0, -1], mouth: "smirk" },
  smile_closed: { eye: ["happy", "happy"], brow: [0, -1], mouth: "smile" },
  lick: { eye: ["dot", "dot"], brow: [0, -1], mouth: "lick" },
  // merge (CHAR): RICK's expression names drawn in the CAS face language (CAS names above keep working)
  smug: { eye: ["slit", "slit"], brow: [2, -3], mouth: "smirk" },
  happy: { eye: ["dot", "dot"], brow: [-3, -3], mouth: "smileWide" },
  angry: { eye: ["glare", "glare"], brow: [7, -3], mouth: "frown" },
  shout: { eye: ["glare", "glare"], brow: [7, -3], mouth: "shout" },
  worried: { eye: ["small", "small"], brow: [-5, 3], mouth: "frown" },
  bored: { eye: ["slit", "slit"], brow: [1, 1], mouth: "dash" },
  determined: { eye: ["lid", "lid"], brow: [5, -2], mouth: "flat" },
  dizzy: { eye: ["spiral", "spiral"], brow: [-3, 2], mouth: "wave" },
};
/** every face name drawToon / bodyPose accept (CAS 14 + RICK 8 new) */
export const FACE_NAMES = Object.keys(FACE);
const halfLid = (k      )       => (k === "dot" || k === "small" ? "lid" : k === "lid" || k === "glare" ? "slit" : k === "shock" ? "shockHalf" : k);
const eyeKind = (k      , lid        )       =>
  lid >= 1 && k !== "happy" && k !== "squeeze" && k !== "spiral" ? "dash" : lid > 0 ? halfLid(k) : k;
const lidOf = (b                              ) => (b === true ? 1 : Number(b) || 0);

const eye = (p     , kind      , x        , ey        , u        , side        , look        , skin        ) => {
  const lx = x + look * 3 * u, lw = 3.8 * u;
  switch (kind) {
    case "dot": p.ell(lx, ey, 3.8 * u, 5.5 * u, INK, 0); break;
    case "small": p.ell(lx, ey, 3 * u, 4.4 * u, INK, 0); break;
    case "lid": p.ell(lx, ey - u, 7 * u, 6 * u, INK, 0, 0, 180); p.stroke([[x - 9 * u, ey - u], [x + 9 * u, ey - u]], lw); break;
    case "slit": p.ell(lx, ey, 7 * u, 2.6 * u, INK, 0, 0, 180); p.stroke([[x - 9 * u, ey], [x + 9 * u, ey]], lw); break;
    case "glare": // angry lidded eye: the lid slopes down toward the nose, pupil half-disc tucked under it
      p.clip([[x - 10 * u, ey - 1.2 * u + side * 2.2 * u], [x + 10 * u, ey - 1.2 * u - side * 2.2 * u], [x + 10 * u, ey + 9 * u], [x - 10 * u, ey + 9 * u]],
        () => p.ell(lx, ey - 1.5 * u, 7 * u, 6.5 * u, INK, 0));
      p.stroke([[x + side * 9 * u, ey - 3.4 * u], [x - side * 9 * u, ey + 1 * u]], lw); break;
    case "happy": p.arc(x, ey + 3 * u, 8 * u, 6 * u, 200, 340, lw); break;
    case "dash": p.stroke([[x - 8.5 * u, ey], [x + 8.5 * u, ey]], lw); break;
    case "squeeze": p.stroke([[x + 6 * u * side, ey - 5 * u], [x - 6 * u * side, ey], [x + 6 * u * side, ey + 5 * u]], lw); break;
    case "shock": case "shockHalf":
      p.ell(x, ey, 11 * u, 11 * u, WHITE, 2.6 * u); p.dot(lx - side * 1.5 * u, ey + 1.5 * u, 3 * u);
      if (kind === "shockHalf") { p.ell(x, ey, 11 * u, 11 * u, skin, 0, 180, 360); p.stroke([[x - 11 * u, ey], [x + 11 * u, ey]], 2.6 * u); }
      break;
    default: {
      const s       = [];
      for (let t = 1; t < 15; t++) s.push([x + Math.cos(t * 0.9) * t * 0.55 * u, ey + Math.sin(t * 0.9) * t * 0.55 * u]);
      p.stroke(s, 2.4 * u);
    }
  }
};

/** open "D" mouth with a white teeth band (+ tongue) */
const dmouth = (p     , mx        , y        , rx        , ry        , u        , tongue = false) => {
  p.ell(mx, y, rx, ry, MOUTH, 0, 0, 180);
  p.clip([[mx - rx, y], [mx + rx, y], [mx + rx, y + 3 * u], [mx - rx, y + 3 * u]], () => p.ell(mx, y, rx, ry, WHITE, 0, 0, 180));
  if (tongue) p.ell(mx + 2 * u, y + 0.62 * ry, 0.4 * rx, 0.28 * ry, TONGUE, 0);
  p.ell(mx, y, rx, ry, null, 3 * u, 0, 180);
};

const mouth = (p     , kind        , mx        , my        , u        , k = 1, open = 0) => {
  const mw = 4 * u;
  switch (kind) {
    case "dash": p.stroke([[mx - 5.5 * u * k, my], [mx + 5.5 * u * k, my - 0.8 * u]], mw); break;
    case "flat": p.stroke([[mx - 8 * u * k, my], [mx + 8 * u * k, my]], mw); break;
    case "shout": { // wide open yell: dark oval, white upper teeth band, tongue
      const rx = 12 * u * k, ry = 10 * u, y = my + 3 * u;
      p.ell(mx, y, rx, ry, MOUTH, 0);
      p.clip(ellPts(mx, y, rx, ry), () => { p.poly([[mx - rx, y - ry], [mx + rx, y - ry], [mx + rx, y - ry + 4 * u], [mx - rx, y - ry + 4 * u]], WHITE, 0); p.ell(mx + u, y + 0.7 * ry, 0.55 * rx, 0.38 * ry, TONGUE, 0); });
      p.ell(mx, y, rx, ry, null, 3.2 * u);
      break;
    }
    case "talk": dmouth(p, mx, my - u, 9 * u * k, (2.5 + 8 * clamp(open, 0, 1)) * u, u, open > 0.6); break;
    case "frown": p.arc(mx, my + 3 * u, 6.5 * u * k, 3.5 * u, 200, 340, mw); break;
    case "smirk": p.arc(mx + u, my - 3 * u, 7 * u * k, 4 * u, 10, 150, mw); break;
    case "smile": p.arc(mx, my - 3 * u, 8 * u * k, 4.5 * u, 20, 160, mw); break;
    case "smileWide": p.arc(mx, my - 4 * u, 11 * u * k, 6 * u, 15, 165, mw); break;
    case "grin": dmouth(p, mx, my - u, 12 * u * k, 8 * u, u); break;
    case "laugh": dmouth(p, mx, my, 16 * u * k, 11 * u, u, true); break;
    case "o": p.ell(mx + 4 * u, my, 3.5 * u, 4 * u, MOUTH, 2.8 * u); break;
    case "O": p.ell(mx, my + 2 * u, 9 * u * k, 11 * u, MOUTH, 3.2 * u); break;
    case "wave": { const s       = []; for (let i = 0; i <= 12; i++) s.push([mx - 9 * u * k + i * 1.5 * u * k, my + 1.5 * u * Math.sin(i * 1.3)]); p.stroke(s, 3 * u); break; }
    case "teeth":
      p.poly([[mx - 12 * u * k, my - 4 * u], [mx + 12 * u * k, my - 4 * u], [mx + 11 * u * k, my + 4 * u], [mx - 11 * u * k, my + 4 * u]], WHITE, 3 * u);
      for (const j of [-1, 0, 1]) p.stroke([[mx + j * 6 * u * k, my - 4 * u], [mx + j * 6 * u * k, my + 4 * u]], 1.5 * u);
      break;
    case "lick": p.arc(mx, my - 3 * u, 8 * u * k, 4.5 * u, 20, 160, mw); p.ell(mx + 6 * u * k, my + 3 * u, 3.6 * u, 4.6 * u, TONGUE, 2.4 * u); break;
  }
};

/** face v2 (front / 3-4). u = 1 % of the head path width W. Eyes 26u apart on the centre line, brows 20u up, mouth 20u
 *  down, everything slid toward the facing side. No blush, no catchlights. */
const faceFront = (p     , cx        , cy        , W        , expr      , facing        , look        , lid        , brim         ,
  skin        , moustache         , stout = false, lookY = 0, talk = 0) => {
  const u = W / 100, F = FACE[expr] || FACE.neutral, fx = cx + 7 * u * facing;
  const ex = (F.eye[0] === "shock" ? 12 : 13) * u, ey = cy;
  for (const side of [-1, 1]) {
    const x = fx + side * ex;
    const kind = eyeKind(F.eye[(facing ? side === facing : side > 0) ? 1 : 0], lid);
    eye(p, kind, x, ey + clamp(lookY, -1, 1) * 2 * u, u, side, look, skin);
    // brim: true = a hat brim (brows 17u up), a number = the brow line under a cap visor (flatter, thinner brows)
    const cap = typeof brim === "number", bk = cap ? 0.45 : 1;
    const [dI, dO] = F.brow, by = cap ? brim : ey - (brim ? 17 : 20) * u;
    if (kind === "shock" || kind === "shockHalf") { if (!cap) p.arc(x, by - 6 * u, 9 * u, 3 * u, 200, 340, 4 * u); }
    else taper(p, [x - side * 8.5 * u, by + bk * dI * u], [x + side * 8.5 * u, by + bk * dO * u], (cap ? 4 : 5) * u, (cap ? 2 : 2.5) * u);
  }
  const mx = cx + 8 * u * facing, my = cy + 20 * u;
  mouth(p, talk > 0.05 ? "talk" : F.mouth, mx, my, u, 1, talk);
  if (moustache) for (const s of [-1, 1])
    taper(p, [mx + s * 1.5 * u, cy + 12.5 * u], [mx + s * (stout ? 19 : 15) * u, cy + (stout ? 10.5 : 15) * u], stout ? 5.5 * u : 4.5 * u, 1.6 * u, moustache);
  if (expr === "nervous") p.ell(cx + 40 * u * (facing || 1), cy - 22 * u, 3 * u, 5 * u, "#9fd4ff", 2 * u);
};

/** profile face (facing screen-right): one eye, brow, nose tick, mouth near the front edge; no skin bump nose, no ear */
const faceSide = (p     , hx        , hy        , W        , expr      , lid        , brim         , skin        , moustache         , stout = false, lookY = 0, talk = 0, look = 0.6) => {
  const u = W / 100, F = FACE[expr] || FACE.neutral, ex = hx + 27 * u, ey = hy;
  const kind = eyeKind(F.eye[1], lid);
  eye(p, kind, ex, ey + clamp(lookY, -1, 1) * 2 * u, u, 1, look, skin);
  const cap = typeof brim === "number", bk = cap ? 0.45 : 1;
  const by = cap ? brim : ey - (brim ? 17 : 20) * u, [dI, dO] = F.brow;
  if (kind === "shock" || kind === "shockHalf") { if (!cap) p.arc(ex, by - 6 * u, 9 * u, 3 * u, 200, 340, 4 * u); }
  else taper(p, [ex + 8 * u, by + bk * dI * u], [ex - 7 * u, by - u + bk * dO * u], (cap ? 4 : 5) * u, (cap ? 2 : 2.5) * u);
  p.stroke([[hx + 44 * u, hy + 4 * u], [hx + 47.5 * u, hy + 9 * u], [hx + 43 * u, hy + 10 * u]], 3 * u);
  mouth(p, talk > 0.05 ? "talk" : F.mouth, hx + 33 * u, hy + 21 * u, u, 0.62, talk);
  if (moustache) taper(p, [hx + 41 * u, hy + 13.5 * u], [hx + 25 * u, hy + (stout ? 11.5 : 16) * u], stout ? 5.5 * u : 4.5 * u, 1.6 * u, moustache);
  if (expr === "nervous") p.ell(hx - 30 * u, hy - 24 * u, 3 * u, 5 * u, "#9fd4ff", 2 * u);
};

// ---------------- hats ----------------
const BONNET = "#e9cf8f", BONNET_BRIM = "#d6b46a", FELT = "#3a3d47";
/** parts of a hat that sit behind the head (bonnet) */
const hatBehind = (p     , o        , H      , cx        , hc        , light        , thick        , ow        , side         ) => {
  if (o.hat !== "bonnet") return;
  const col = o.hatCol ?? BONNET;
  const bb = blobPts(cx - (side ? 12 : 0) * (H.a / 50), hc - 0.07 * 2 * H.b, { ...H, a: H.a * 1.17, b: H.b * 1.13, asym: 0, egg: 0.04, seed: H.seed + 3 });
  p.shadedFill(bb, col, mul(col, SH_CLOTH), light, H.a * 1.17);
  p.inkRing(bb, ow * 0.85, thick);
};

/** the head contour's points that `keep`, as one contiguous run (it starts after a dropped point, so the cut closes it),
 *  pushed out from the head centre by k */
const crownArc = (hp      , cx        , hc        , keep, k = 1.03)       => {
  const n = hp.length, startIdx = Math.max(0, hp.findIndex(([x, y], i) => keep(x, y) && !keep(hp[(i + n - 1) % n][0], hp[(i + n - 1) % n][1])));
  return [...hp.slice(startIdx), ...hp.slice(0, startIdx)].filter(([x, y]) => keep(x, y)).map(([x, y]) => [cx + (x - cx) * k, hc + (y - hc) * k]);
};

/** hair in the CAS hair language (merge: RICK styles short | side | grey | bald; the CAS hat "hair" is style short).
 *  Drawn after the head ink ring and before the hat, so a low hat leaves hair showing below it. */
export const hairOn = (p     , o        , hp      , H      , cx        , hc        , light        , seed        , facing        , side         ) => {
  const style = o.hat === "hair" ? "short" : o.hairStyle;
  if (!style || style === "bald" || style === "none") return;
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, crown = hc - H.b, ow = 0.85 * 5 * u;
  const col = (o.hat === "hair" ? o.hair : o.hairCol) ?? (style === "grey" ? "#d3cdc4" : "#5a3b2a");
  if (style === "grey") {
    // receding: a scalloped fringe hugging each side of the skull (only the back one in profile), bald dome on top.
    // The tuft is the head's own contour band between two heights, pushed out 4 %, with a wavy inner edge.
    const sides = side ? [-1] : [-1, 1];
    for (const sd of sides) {
      const xIn = cx + sd * (side ? 0.2 : 0.62) * H.a - (side ? 0 : facing * 4 * u);
      const arc = crownArc(hp, cx, hc, (x, y) => (x - xIn) * sd > 0 && y > hc - 0.36 * HH && y < hc + 0.12 * HH, 1.04);
      if (arc.length < 3) continue;
      const [x0, y0] = arc[arc.length - 1], [x1, y1] = arc[0];
      for (let i = 1; i < 8; i++) { const t = i / 8; arc.push([x0 + (x1 - x0) * t - sd * 3.5 * u * Math.abs(Math.sin(Math.PI * 2.5 * t)), y0 + (y1 - y0) * t]); }
      p.shadedFill(arc, col, mul(col, SH_FELT), light, 0.3 * H.a, 0.35);
      p.poly(arc, null, ow * 0.8);
      const mx = cx + sd * 0.86 * H.a;
      p.stroke([[mx - sd * 4 * u, hc - 0.18 * HH], [mx + sd * 2 * u, hc - 0.08 * HH]], 1.2 * u);
    }
    return;
  }
  // short / side: the crown above the cut, pushed out 3 %, a scalloped (short) or swept (side) lower edge, 1-2 strands
  const s = side ? -1 : facing || (rnd(seed, 22) < 0.5 ? -1 : 1);   // parting side
  // profile: the hairline rises toward the face (forehead shows), the back stays low
  const front = (x        ) => (side ? 0.12 * smooth(clamp((x - cx + 10 * u) / (40 * u), 0, 1)) : 0);
  // under a cap (front view) the hair shows only as side tufts: across the visor (cx +-32u) the cut rises behind it,
  // so no brown band runs between the visor and the brows (RICK short hair + cap read as a scribble there)
  const capped = !side && o.hat === "cap";
  const capDip = (x        ) => (capped ? 0.12 * (1 - smooth(clamp((Math.abs(x - cx) - 31 * u) / (12 * u), 0, 1))) : 0);
  const cutAt = (x        ) => crown + (style === "side" ? 0.4 + 0.13 * s * clamp((x - cx) / H.a, -1, 1) - front(x) : 0.42 - front(x)) * HH - capDip(x) * HH;
  const arc = crownArc(hp, cx, hc, (x, y) => y < cutAt(x) || (side && x < cx - 6 * u && y < hc + 0.42 * H.b));
  if (arc.length < 3) return;
  const [x0, y0] = arc[arc.length - 1], [x1, y1] = arc[0];
  if (capped) for (let i = 1; i < 16; i++) { const x = x0 + ((x1 - x0) * i) / 16; arc.push([x, cutAt(x) + (style === "short" && i % 2 ? 2.5 * u : 0)]); }
  else if (style === "short") for (let i = 1; i < 6; i++) arc.push([x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6 + (i % 2 ? 4 * u : 0)]);
  else for (let i = 1; i < 10; i++) { const t = i / 10; arc.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 6 * u * Math.sin(Math.PI * t) ** 1.5]); }
  p.shadedFill(arc, col, mul(col, SH_FELT), light, H.a, 0.35);
  p.poly(arc, null, ow);
  if (capped) return;                                  // the parting strand would sit under the cap
  const cut = crown + 0.42 * HH;
  if (style === "side") p.stroke(curve([cx + s * 22 * u, crown + 0.05 * HH], [cx - s * 2 * u, crown + 0.2 * HH], [cx - s * 24 * u, cutAt(cx - s * 24 * u) - 6 * u]), 1.4 * u);
  else p.stroke([[cx + s * 10 * u, cut - 30 * u], [cx + s * 2 * u, cut - 12 * u]], 1.2 * u);
};

/** hats. CAS: shako, shako_tall, cap, hair, tophat, bonnet; merge (RICK types in the CAS hat language): bicorne, brim,
 *  beanie (+ RICK cap / shako colours: o.hatCol, o.hatBand, o.hatPlume). Hats sit low, follow the skull with a shallow
 *  sag, tilt with the head and carry a 0.85 x outline. */
const hatOn = (p     , o        , hp      , H      , cx        , hc        , light        , seed        , facing        , side         ) => {
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, crown = hc - H.b, ow = 0.85 * 5 * u;
  const a = H.rot + rad(4 * (rnd(seed, 20) - 0.5)); // tilt with the head, +-2 deg extra
  const R = (pts      ) => rotPts(pts, a, cx, hc), deg = (a * 180) / Math.PI;
  const sag = (yb        , wb        , x0 = cx)       => {
    const base       = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; base.push([x0 + wb * (2 * t - 1), yb + 3 * u * (1 - (2 * t - 1) ** 2)]); }
    return base;
  };
  const hat = o.hat;
  if (!hat || hat === "none") return;
  if (hat === "hair") { hairOn(p, o, hp, H, cx, hc, light, seed, facing, side); return; }
  if (hat === "shako" || hat === "shako_tall") {
    const tall = hat === "shako_tall", yb = crown + 0.25 * HH, ht = (tall ? 0.66 : 0.56) * HH, wb = 46 * u, wt = 52 * u;
    const col = o.hatCol ?? FELT, dk = o.hatCol ? mul(col, SH_FELT) : "#24262d";
    const body = R([...sag(yb, wb).reverse(), [cx - wt, yb - ht], [cx + wt, yb - ht]]);
    p.shadedFill(body, col, dk, light, wt, 0.4);
    if (tall) p.clip(body, () => p.band(R([[cx - wt - 5 * u, yb - ht + 0.07 * HH], [cx + wt + 5 * u, yb - ht + 0.07 * HH]]), o.hatBand ?? "#e8c45a", 0.06 * HH, 1.5 * u));
    else if (o.hatBand) p.clip(body, () => p.band(R([[cx - wt - 5 * u, yb - 0.1 * HH], [cx + wt + 5 * u, yb - 0.1 * HH]]), o.hatBand, 0.07 * HH, 1.5 * u));
    p.poly(body, null, ow);
    const top = (x        , y        ) => {
      if (o.hatPlume) { const [tx, ty] = R([[x, y - 9 * u]])[0]; p.ell(tx, ty, 7.5 * u, 15 * u, o.hatPlume, 2.5 * u, 0, 360, deg); }
      else { const [tx, ty] = R([[x, y]])[0]; p.ell(tx, ty, 7 * u, 7 * u, "#2b7a4b", 2.5 * u); } // green tuft
    };
    if (side) {
      p.poly(R([[cx + 36 * u, yb - 1 * u], [cx + 60 * u, yb + 8 * u], [cx + 34 * u, yb + 6 * u]]), "#16171b", 2.5 * u);
      top(cx + 24 * u, yb - ht - 6 * u);
    } else {
      const [px, py] = R([[cx + 3 * u * facing, yb + 3 * u]])[0];
      p.ell(px, py, 34 * u, 0.045 * HH, "#16171b", 2.5 * u, 0, 180, deg); // peak
      const [bx, by] = R([[cx + 4 * u * facing, yb - 0.45 * ht]])[0];
      p.ell(bx, by, 7 * u, 6 * u, o.hatBand ?? (tall ? "#e8c45a" : "#c9ccd2"), 2 * u, 0, 360, deg); // badge plate
      p.arc(bx, by, 3.5 * u, 2.8 * u, 200, 500, 1.6 * u);
      top(cx + 3 * u * facing, yb - ht - 6 * u);
    }
  } else if (hat === "cap") {
    const col = o.cap ?? o.hatCol ?? "#e2453c", cut = crown + CAP_CUT * HH;
    const arc = crownArc(hp, cx, hc, (x, y) => y < cut);
    if (arc.length < 3) return;
    p.shadedFill(arc, col, mul(col, SH_FELT), light, H.a, 0.35);
    p.poly(arc, null, ow);
    if (o.hatBand) { const [bx, by] = R([[cx, crown - 1 * u]])[0]; p.ell(bx, by, 5 * u, 4 * u, o.hatBand, 1.8 * u); }
    if (side) p.poly(R([[cx + 40 * u, cut - 2 * u], [cx + 74 * u, cut + 4 * u], [cx + 40 * u, cut + 6 * u]]), shade(col, 0.8), ow);
    else {
      // merge: a slimmer visor with a 0.55 x rim (CAS 0.06 HH at the full rim was almost all ink: with the brows on it
      // the band read as a scribble in close-ups); the brows sit just under it (capBrowY)
      const s = facing || (rnd(seed, 21) < 0.5 ? -1 : 1), [px, py] = R([[cx + s * 4 * u, cut + 1.5 * u]])[0];
      p.ell(px, py, 32 * u, CAP_VISOR * HH, shade(col, 0.8), CAP_RIM * ow, 0, 180, deg);
    }
  } else if (hat === "beanie") {
    const col = o.hatCol ?? "#d94f3d", cut = crown + 0.36 * HH, rib = mul(col, [0.74, 0.7, 0.78]);
    const dome = crownArc(hp, cx, hc, (x, y) => y < cut, 1.05);
    if (dome.length < 3) return;
    p.shadedFill(dome, col, mul(col, SH_FELT), light, H.a, 0.35);
    p.clip(dome, () => { for (let i = -5; i <= 5; i++) p.stroke([[cx + i * 0.035 * W, crown - 0.06 * HH], [cx + i * 0.1 * W, cut + 2 * u]], 1.3 * u, rib); });
    p.poly(dome, null, ow);
    let xl = Infinity, xr = -Infinity;
    for (const [x, y] of dome) if (y > cut - 0.16 * HH) { xl = Math.min(xl, x); xr = Math.max(xr, x); }
    const cc = shade(col, 0.92), cuff = R(rrect(xl - 2 * u, cut - 0.12 * HH, xr + 2 * u, cut + 2.5 * u, 5 * u));
    p.shadedFill(cuff, cc, mul(cc, SH_FELT), light, (xr - xl) / 2, 0.35);
    p.clip(cuff, () => { for (let x = xl + 3 * u; x < xr; x += 5 * u) p.stroke(R([[x, cut - 0.12 * HH], [x, cut + 3 * u]]), 1.2 * u, rib); });
    p.poly(cuff, null, ow);
    const [qx, qy] = R([[cx + (side ? -6 : 2 * facing) * u, crown - 0.05 * HH]])[0];
    p.ell(qx, qy, 9.5 * u, 9 * u, o.hatBand ?? "#f4f0e6", ow * 0.8); // pom-pom
  } else if (hat === "tophat") {
    const yb = crown + 0.22 * HH, ht = 0.8 * HH, wb = 0.31 * W, wt = 0.33 * W, col = o.hatCol ?? "#2e2a36";
    const body = R([...sag(yb, wb).reverse(), [cx - wt, yb - ht], [cx + wt, yb - ht]]);
    p.shadedFill(body, col, mul(col, SH_FELT), light, wt, 0.4);
    p.clip(body, () => p.band(R([[cx - wt - 4 * u, yb - 0.13 * HH], [cx + wt + 4 * u, yb - 0.13 * HH]]), o.hatBand ?? shade(o.jacket, 0.9), 0.14 * HH, 0.8 * u));
    p.poly(body, null, ow);
    const [bx, by] = R([[cx, yb + 1 * u]])[0];
    p.ell(bx, by, 0.45 * W, 0.05 * HH, o.hatCol ? shade(col, 0.75) : "#1d1b22", ow, 0, 360, deg);
  } else if (hat === "bonnet") {
    const bc = o.hatBand ?? BONNET_BRIM;
    const [bx, by] = R([[cx + (side ? 6 * u : 0), crown + 0.16 * HH]])[0];
    p.arc(bx, by, 0.5 * W, 0.2 * HH, 200, 340, 7 * u, bc);
    p.arc(bx, by, 0.5 * W + 3.5 * u, 0.2 * HH + 3.5 * u, 200, 340, 1.2 * u);
    const cy = hc + H.b * 0.98;
    p.stroke([[cx - 14 * u, cy - 4 * u], [cx, cy + 2 * u], [cx + 14 * u, cy - 4 * u]], 2 * u, bc);
  } else if (hat === "bicorne") {
    // a felt half-moon worn crosswise, low on the skull; gold edging (band) along the arch, cockade on the facing side
    const col = o.hatCol ?? "#1f2a4a", yb = crown + 0.24 * HH, wb = (side ? 46 : 64) * u, ht = 0.5 * HH, x0 = cx + (side ? 4 : 3 * facing) * u;
    const arch       = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20; arch.push([x0 + wb * (2 * t - 1), yb + 6 * u - (ht + 6 * u) * Math.sin(Math.PI * t) ** 0.75]); }
    const body = R([...arch, ...sag(yb + 2 * u, 0.93 * wb, x0).reverse()]);
    p.shadedFill(body, col, mul(col, SH_FELT), light, wb, 0.4);
    if (o.hatBand) p.clip(body, () => p.stroke(R(arch.map(([x, y]) => [x, y + 3 * u])), 3.4 * u, o.hatBand));
    p.poly(body, null, ow);
    const [kx, ky] = R([[x0 + (side ? 14 : 18 * facing) * u, yb - 0.2 * HH]])[0];
    p.ell(kx, ky, 7.5 * u, 7.5 * u, o.hatBand ?? "#f0c75e", 2 * u);
    p.ell(kx, ky, 3.2 * u, 3.2 * u, o.hatPlume ?? "#c0353a", 0);
  } else if (hat === "brim") {
    // crown with a pinched top and a band, wide flat brim pushed toward the facing side
    const col = o.hatCol ?? "#6a4a2e", yb = crown + 0.19 * HH, ht = 0.4 * HH, wb = 37 * u, wt = 31 * u, x0 = cx + (side ? 4 : 3 * facing) * u;
    const body = R([...sag(yb, wb, x0).reverse(), [x0 - wt, yb - ht * 0.78], [x0 - wt * 0.72, yb - ht], [x0, yb - ht + 0.07 * HH], [x0 + wt * 0.72, yb - ht], [x0 + wt, yb - ht * 0.78]]);
    p.shadedFill(body, col, mul(col, SH_FELT), light, wb, 0.4);
    p.clip(body, () => p.band(R([[x0 - wb - 4 * u, yb - 0.07 * HH], [x0 + wb + 4 * u, yb - 0.07 * HH]]), o.hatBand ?? shade(col, 0.6), 0.085 * HH, 0.8 * u));
    p.poly(body, null, ow);
    const rb = (side ? 58 : 68) * u, [bx, by] = R([[x0 + (side ? 10 : 4 * facing) * u, yb + 1.5 * u]])[0], bc = shade(col, 0.94);
    const brim = ellPts(bx, by, rb, 0.065 * HH, 0, 360, deg);
    p.shadedFill(brim, bc, mul(bc, SH_FELT), light, rb, 0.4);
    p.poly(brim, null, ow);
  }
};

// ---------------- bodies ----------------
                                
/** held prop; for the hammer the number is the strike 0 (raised) .. 1 (struck) */
                                                                    

const BUILD                                                                        = {
  adult: { a: 118, torso: 1.1, legs: 1.4, tw: 0.8 },
  stout: { a: 118, torso: 1.15, legs: 1.32, tw: 0.92 },
  kid: { a: 112, torso: 0.85, legs: 1.0, tw: 0.72 },
};

                         
                                                                                                                                            
                                                               
                                                                                      
                                                     
  

const footStroke = (p     , a    , b    , w        , col        ) => {
  if (col !== INK) p.stroke([a, b], w + 3, INK);
  p.stroke([a, b], w, col);
};

export const bodyFront = (p     , o        , opts           ) => {
  const { phase = 0, expr = "neutral", mode = "march", look = 0, blink = false, lift = 60, prop = null, tilt = 0, headTilt = 0, wave,
    light = DEF_LIGHT, facing = 0, seed = 1 } = opts;
  const Bd = buildOf(o), skin = o.skin ?? SKIN, two = Math.PI * 2, lid = lidOf(blink);
  const H = headBlob(seed, Bd.a, facing), W = 2 * H.a, HH = 2 * H.b, u = W / 100;
  const tall = (1 + Bd.torso + Bd.legs) * HH, sole = 975;
  // body bob 5 % (march) / 3 % (stroll) of the height, lowest at contact (phase 0 and 0.5)
  const bob = mode === "march" ? 0.025 * tall * Math.cos(2 * two * phase) : mode === "stroll" ? 0.015 * tall * Math.cos(2 * two * phase) : 0;
  const torsoBot = mode === "sit" ? sole - 0.2 * HH : sole - Bd.legs * HH + bob;
  const chin = torsoBot - Bd.torso * HH, hc = chin - H.b, crown = hc - H.b, hipY = torsoBot - 0.12 * HH;
  const thick = thickAngle(light), ow = 5 * u;
  const legCol = mix(o.pants, INK, 0.55), armCol = mix(o.jacket, INK, 0.5), footCol = o.boots;
  const legW = 5.8 * u, footW = 7.5 * u;
  // ---- legs + feet (not rotated) ----
  p.rot = null;
  if (mode === "sit") {
    for (const side of [-1, 1]) {
      const h     = [300 + side * 15 * u, hipY], k     = [300 + side * 36 * u, hipY + 0.2 * HH], f     = [300 + side * 44 * u, sole - 8 * u];
      p.stroke(curve(h, k, f), legW, legCol);
      footStroke(p, [f[0] - side * 2 * u, f[1]], [f[0] + side * 12 * u, f[1] - 5 * u], footW, footCol);
    }
  } else if (mode === "fall") {
    const legs                 = [
      [[300 - 15 * u, hipY], [300 - 46 * u, hipY + 0.5 * HH], [300 - 70 * u, hipY + 0.72 * HH]],
      [[300 + 15 * u, hipY], [300 + 50 * u, hipY + 0.45 * HH], [300 + 76 * u, hipY + 0.22 * HH]],
    ];
    legs.forEach(([h, k, f], i) => {
      p.stroke(curve(h, k, f), legW, legCol);
      footStroke(p, f, [f[0] + (i ? 14 : -14) * u, f[1] + (i ? -6 : 4) * u], footW, footCol);
    });
  } else if (o.dress) {
    for (const side of [-1, 1]) {
      const fx = 300 + side * 12 * u, fy = sole - 4 * u;
      p.stroke([[fx, sole - 0.4 * HH], [fx + side * u, fy]], legW, legCol);
      footStroke(p, [fx - side * 3 * u, fy], [fx + side * 12 * u, fy + u], footW, footCol);
    }
  } else {
    const L = mode === "march" ? lift * 1.25 : mode === "stroll" ? lift * 0.55 : 0;
    for (const [side, ph] of [[-1, 0], [1, 0.5]]         ) {
      const up = Math.max(0, Math.sin(two * (phase + ph))) * L;
      const hx = 300 + side * 15 * u, fx = 300 + side * 22 * u, fy = sole - 4 * u - up;
      const k     = [(hx + fx) / 2 + side * (1.5 * u + up * 0.16), (hipY + fy) / 2 - up * 0.08];
      p.stroke(curve([hx, hipY], k, [fx, fy]), legW, legCol);
      footStroke(p, [fx - side * 3 * u, fy], [fx + side * 13 * u, fy + 0.5 * u], footW, footCol);
    }
  }
  // ---- upper body: rotates about the hips (tilt + a small weight-shift sway on every step) ----
  const sway = mode === "march" ? 1.6 * Math.sin(two * phase) : mode === "stroll" ? 1.0 * Math.sin(two * phase) : 0;
  const A = tilt + sway;
  p.rot = A ? [rad(A), 300, hipY] : null;
  const dress = !!o.dress && mode !== "sit" && mode !== "fall";
  const T       = { a: ((Bd.tw / 2) * W) / 1.06, b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.6, egg: o.build === "stout" ? 0.17 : 0.12,
    asym: 0.04 * facing, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 3 * u * facing, tcy = torsoBot - T.b, tp = blobPts(tcx, tcy, T);
  const sh = (side        )     => [tcx + side * 0.85 * T.a, chin + 0.12 * HH];
  const hang = (side        , fwd        )               => {
    const S = sh(side), ex = tcx + side * (1.12 * T.a + 4 * u);
    const hx = ex + side * 3 * u - side * 6 * u * Math.max(0, fwd) + side * 4 * u * Math.max(0, -fwd);
    return [S, [ex, S[1] + 0.48 * HH], [hx, chin + 1.04 * HH - Math.abs(fwd) * 9 * u]];
  };
  const sw = mode === "march" || mode === "stroll" ? Math.sin(two * phase) : 0;
  // rifle at the order: butt by the right hip, held by the hanging right hand, muzzle past the crown
  const R0     = [300 + 47 * u, torsoBot + 0.12 * HH], R1     = [300 + 64 * u, crown - 0.32 * HH];
  const rifle = !!o.rifle && (mode === "march" || mode === "stand" || mode === "stroll");
                                                   
  const arms        = [];
  if (mode === "sit") for (const side of [-1, 1]) arms.push({ pts: [sh(side), [tcx + side * (1.1 * T.a + 6 * u), sh(side)[1] + 0.4 * HH], [tcx + side * (1.2 * T.a + 10 * u), torsoBot + 0.04 * HH]], front: false });
  else if (mode === "fall") for (const side of [-1, 1]) arms.push({ pts: [sh(side), [tcx + side * (1.15 * T.a + 12 * u), sh(side)[1] - 0.25 * HH], [tcx + side * (1.3 * T.a + 24 * u), sh(side)[1] - 0.68 * HH]], front: false });
  else {
    arms.push({ pts: prop === "shako" ? hang(-1, 0) : hang(-1, -sw), front: false });
    if (rifle) {
      const G = lerp2(R0, R1, 0.1);
      arms.push({ pts: [sh(1), [tcx + 1.12 * T.a + 5 * u, sh(1)[1] + 0.45 * HH], G], front: false });
    } else if (wave !== undefined) {
      const S = sh(1);
      arms.push({ pts: [S, [tcx + 1.1 * T.a + 10 * u + 3 * u * wave, S[1] - 0.22 * HH], [tcx + 1.18 * T.a + 16 * u + 12 * u * wave, S[1] - 0.6 * HH]], front: false });
    } else if (prop === "icecream") {
      const S = sh(1);
      arms.push({ pts: [S, [tcx + 1.05 * T.a + 4 * u, S[1] + 0.45 * HH], [tcx + 0.5 * T.a, S[1] + 0.4 * HH]], front: true });
    } else if (Array.isArray(prop)) {
      const S = sh(1), k = clamp(prop[1], 0, 1);
      const E = lerp2([tcx + 1.1 * T.a + 10 * u, S[1] - 0.15 * HH], [tcx + 1.2 * T.a + 10 * u, S[1] + 0.3 * HH], k);
      const Hd = lerp2([tcx + 1.15 * T.a + 14 * u, S[1] - 0.55 * HH], [tcx + 1.45 * T.a + 22 * u, S[1] + 0.35 * HH], k);
      arms.push({ pts: [S, E, Hd], front: true });
    } else arms.push({ pts: hang(1, sw), front: false });
  }
  const drawArm = (a     ) => { p.stroke(curve(a.pts[0], a.pts[1], a.pts[2]), 5.2 * u, armCol); p.dot(a.pts[2][0], a.pts[2][1], 5.5 * u); };
  // behind the body: rifle, sword, arms
  if (rifle) {
    p.band([R0, R1], "#7a4b2a", 5 * u, 1.5 * u, "round");
    p.band([lerp2(R0, R1, 0.6), R1], "#8d949c", 2.4 * u, 1.2 * u, "round");
  }
  if (o.sword && mode !== "sit") {
    const s0     = [tcx - 0.75 * T.a, torsoBot - 0.2 * HH];
    p.band([s0, [s0[0] - Math.sin(rad(25)) * 0.8 * HH, s0[1] + Math.cos(rad(25)) * 0.8 * HH]], "#c9ccd2", 3 * u, 1.2 * u, "round");
  }
  for (const a of arms) if (!a.front) drawArm(a);
  // torso / dress: shaded fill -> clothing clipped to it -> thick-thin ink ring
  if (dress) {
    const D       = { a: 0.5 * W * 0.98, b: 0.5 * ((sole - 0.35 * HH) - (chin - 0.2 * HH)), nTop: 2.0, nBot: 3.0, egg: 0.35, asym: 0.03 * facing, rot: 0, noise: 0.006, seed: seed + 9 };
    const dp = blobPts(300, sole - 0.35 * HH - D.b, D);
    p.gradFill(dp, o.dress , mul(o.dress , SH_CLOTH), light);
    p.inkRing(dp, ow, thick);
    const Sw       = { a: 0.37 * W, b: 0.3 * HH, nTop: 2.2, nBot: 2.4, egg: 0.1, asym: 0, rot: 0, noise: 0.006, seed: seed + 8 };
    const sp = blobPts(300, chin + 0.12 * HH, Sw);
    p.gradFill(sp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.inkRing(sp, ow * 0.9, thick);
  } else {
    p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.clip(tp, () => {
      if (o.belt) {
        for (const s of [-1, 1]) p.band([[tcx - s * 0.75 * T.a, chin - 0.05 * HH], [tcx + s * 0.8 * T.a, torsoBot - 0.1 * HH]], o.belt , 5.5 * u, 1.8 * u);
        const xc = tcx + 0.025 * T.a, yc = chin - 0.05 * HH + (torsoBot - 0.1 * HH - (chin - 0.05 * HH)) * (0.75 / 1.55);
        p.poly([[xc - 3.5 * u, yc - 3.5 * u], [xc + 3.5 * u, yc - 3.5 * u], [xc + 3.5 * u, yc + 3.5 * u], [xc - 3.5 * u, yc + 3.5 * u]], "#d9dde0", 1.5 * u);
      }
      if (o.sash) p.band([[tcx - 1.3 * T.a, torsoBot - 0.32 * HH], [tcx + 1.3 * T.a, torsoBot - 0.32 * HH]], o.sash, 0.13 * HH, 1.8 * u);
      for (let i = 0; i < 4; i++) {
        const y = chin + 0.12 * HH + i * 0.2 * HH;
        if (o.sash && Math.abs(y - (torsoBot - 0.32 * HH)) < 0.08 * HH) continue;
        p.dot(tcx + 2 * u * facing, y, 2.2 * u + 0.8 * u, INK); p.dot(tcx + 2 * u * facing, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7));
      }
      clothesFront(p, o, tcx, T, chin, torsoBot, HH, u, facing, light); // merge: RICK details (no-op for CAS outfits)
    });
    if (o.sash) { const s = facing || 1; p.poly([[tcx + s * 0.55 * T.a, torsoBot - 0.3 * HH], [tcx + s * 0.75 * T.a, torsoBot + 0.05 * HH], [tcx + s * 0.45 * T.a, torsoBot + 0.02 * HH]], o.sash, 1.6 * u); }
    p.inkRing(tp, ow, thick);
  }
  clothesFrontOver(p, o, tcx, T, chin, HH, u, facing, light);
  // in front of the body: hands holding props
  for (const a of arms) if (a.front) {
    drawArm(a);
    const [hx, hy] = a.pts[2];
    if (prop === "icecream") {
      p.poly([[hx - 8 * u, hy - 12 * u], [hx + 8 * u, hy - 12 * u], [hx, hy + 7 * u]], "#e0a35a", 1.8 * u);
      p.ell(hx, hy - 19 * u, 11 * u, 10 * u, "#f7c6d9", 2.2 * u);
      p.dot(hx, hy, 5.5 * u);
    } else if (Array.isArray(prop)) {
      const ang = rad(-70 + 105 * clamp(prop[1], 0, 1));
      const Rh = (pts      ) => rotPts(pts, ang, hx, hy);
      p.band(Rh([[hx, hy + 12 * u], [hx, hy - 44 * u]]), "#8a5a34", 5 * u, 1.5 * u, "round");
      p.poly(Rh([[hx - 12 * u, hy - 58 * u], [hx + 20 * u, hy - 58 * u], [hx + 20 * u, hy - 42 * u], [hx - 12 * u, hy - 42 * u]]), "#7d848c", 2.2 * u);
      p.dot(hx, hy, 5.5 * u);
    }
  }
  if (prop === "shako") { // carried by the left hand
    const [hx, hy] = arms[0].pts[2];
    p.poly([[hx - 14 * u, hy + 3 * u], [hx + 14 * u, hy + 3 * u], [hx + 16 * u, hy + 30 * u], [hx - 16 * u, hy + 30 * u]], "#3a3d47", 2.2 * u);
    p.ell(hx, hy + 31 * u, 3.5 * u, 3.5 * u, "#2b7a4b", 1.5 * u);
    p.dot(hx, hy, 5.5 * u);
  }
  // ---- head: rotates with the body, plus its own tilt about the chin ----
  const Ah = A + headTilt, [cpx, cpy] = rotAbout([300, chin], rad(A), [300, hipY]);
  p.rot = Ah ? [rad(Ah), 300, chin, cpx - 300, cpy - chin] : null;
  headDraw(p, o, H, 300, hc, light, thick, ow, seed, facing, false, { expr, look, lid });
  p.rot = null;
};

                        
                                                                                                                                    
                                                                                                                         
                                                 
                                                                                                     
                          
  

/** two-bone leg, knee bending forward (+x) */
const ik = (hip    , ank    , l1        , l2        )     => {
  const dx = ank[0] - hip[0], dy = ank[1] - hip[1], d = clamp(Math.hypot(dx, dy), 1, l1 + l2 - 0.01);
  const A = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), k = Math.atan2(dy, dx) - A;
  return [hip[0] + l1 * Math.cos(k), hip[1] + l1 * Math.sin(k)];
};

/** hip height of the seated kid in `swing` mode (design units); swingKid seats the torso bottom on the plank */
const SWING_HIP = 733;

/** side view facing screen-right; march footfalls land at phase 0 (near foot) and 0.5 (far foot), like the front view.
 *  The stance foot is planted: it slides back at exactly the walking speed while the hip rises and falls over it. */
export const bodySide = (p     , o        , opts          ) => {
  const { phase = 0, expr = "neutral", mode = "march", blink = false, stomp = 1, pose = 0, stride = 1, light = DEF_LIGHT, seed = 1 } = opts;
  const Bd = buildOf(o), skin = o.skin ?? SKIN, two = Math.PI * 2, lid = lidOf(blink);
  const H       = { ...headBlob(seed, Bd.a, 1), asym: 0.12, rot: rad(3 + 3 * (rnd(seed, 7) - 0.5)) };
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, sole = 975, ankY = sole - 4 * u;
  const thick = thickAngle(light), ow = 5 * u;
  const legLen = (Bd.legs + 0.12) * HH - 4 * u, l1 = legLen / 2, l2 = legLen / 2;
  const nearCol = mix(o.pants, INK, 0.55), farCol = mix(o.pants, INK, 0.75), footCol = o.boots;
                                                        
  const legs         = [];
  let hipY = ankY - legLen * 0.995, lean = 0, nearFwd = 0;
  if (mode === "march") {
    const S = 370 * stride, liftH = Math.max(22, 40 + 70 * (stomp - 1));
    const st = (ph        ) => {
      const c = (((phase + ph) % 1) + 1) % 1;
      if (c < 0.5) { const s = c / 0.5; return { x: S / 2 - S * s, h: 0, stance: true, s }; }
      const s = (c - 0.5) / 0.5; // swing: cycloid in world space, so the foot leaves and lands at zero ground speed
      return { x: -S / 2 + S * s - (S / Math.PI) * Math.sin(2 * Math.PI * s), h: liftH * Math.sin(Math.PI * s), stance: false, s };
    };
    const nL = st(0), fL = st(0.5), stance = nL.stance ? nL : fL;
    const Leff = legLen * (1 - 0.035 * Math.sin(Math.PI * stance.s));
    hipY = ankY - Math.sqrt(Math.max(1, Leff * Leff - stance.x * stance.x));
    for (const [L, near] of [[fL, false], [nL, true]]         )
      legs.push({ ank: [300 + L.x, ankY - L.h], pitch: L.stance ? 0 : rad(35 * Math.sin(Math.PI * L.s) * (1 - 1.6 * L.s)), near });
    lean = 4 + 3 * Math.cos(2 * two * phase); // 7 deg at contact, 1 deg at passing
    nearFwd = nL.x / (S / 2);
  } else if (mode === "push") {
    hipY = ankY - 0.87 * legLen;
    legs.push({ ank: [300 - 0.5 * legLen, ankY], pitch: rad(-8), near: false }, { ank: [300 + 0.32 * legLen, ankY], pitch: 0, near: true });
    lean = 14 * pose;
  } else if (mode === "swing") {
    hipY = SWING_HIP;
    const a = rad(60 * pose);
    for (const [dx, near] of [[-6, false], [0, true]]         ) {
      const knee     = [300 + l1 * 0.98 + dx * u, hipY + 6 * u];
      legs.push({ ank: [knee[0] + l2 * Math.sin(a), knee[1] + l2 * Math.cos(a)], pitch: -a * 0.5, near });
    }
  } else {
    legs.push({ ank: [300 - 4 * u, ankY], pitch: 0, near: false }, { ank: [300 + 4 * u, ankY], pitch: 0, near: true });
  }
  const torsoBot = hipY + 0.12 * HH, chin = torsoBot - Bd.torso * HH, hc = chin - H.b, crown = hc - H.b, hip     = [300, hipY];
  p.rot = null;
  for (const L of legs) {
    const knee = mode === "swing" ? ([300 + l1 * 0.98 + (L.near ? 0 : -6 * u), hipY + 6 * u]      ) : ik(hip, L.ank, l1, l2);
    const hp0     = [300 + (L.near ? 0 : -5 * u), hipY];
    p.stroke([hp0, knee, L.ank], 5.8 * u, L.near ? nearCol : farCol);
    const c = Math.cos(L.pitch), s = Math.sin(L.pitch);
    footStroke(p, [L.ank[0] - 3 * u * c, L.ank[1] - 3 * u * s], [L.ank[0] + 13 * u * c, L.ank[1] + 13 * u * s + 0.5 * u],
      7.5 * u, L.near ? footCol : footCol === INK ? INK : shade(footCol, 0.82));
  }
  // ---- upper body leans about the hip ----
  p.rot = lean ? [rad(lean), 300, hipY] : null;
  const T       = { a: sideTorsoA(o, W), b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.5, egg: 0.1, asym: 0.06,
    rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 2 * u, tcy = torsoBot - T.b, tp = blobPts(tcx, tcy, T);
  const armCol = mix(o.jacket, INK, 0.5), farArm = mix(o.jacket, INK, 0.68);
  const S     = [tcx + 0.05 * T.a, chin + 0.14 * HH], aLen = 0.95 * HH;
  const swingArm = (ang        )               => {
    const e     = [S[0] + Math.sin(ang) * aLen * 0.5, S[1] + Math.cos(ang) * aLen * 0.5], a2 = ang + rad(16) * Math.sign(ang || 1);
    return [S, e, [e[0] + Math.sin(a2) * aLen * 0.5, e[1] + Math.cos(a2) * aLen * 0.5]];
  };
  const rifle = !!o.rifle && (mode === "march" || mode === "stand");
  const B0     = [tcx + 0.72 * T.a, chin + 0.58 * HH], B1     = [tcx - 0.95 * T.a - 22 * u, crown - 0.4 * HH];
  let near              , far                     ;
  if (mode === "swing") { near = [S, [S[0] + 12 * u, S[1] - 0.16 * HH], [300 + 6 * u, chin - 0.3 * HH]]; far = [S, [S[0] + 8 * u, S[1] - 0.18 * HH], [300 + 2 * u, chin - 0.36 * HH]]; }
  else if (mode === "push") {
    const reach = 0.55 * HH + 0.45 * HH * pose;
    let hN     = [S[0] + reach, S[1] + 0.06 * HH];
    if (opts.hand) {
      // target is in final canvas units; the arm is drawn inside the lean rotation, so undo it
      const th = -rad(lean), dx = opts.hand[0] - 300, dy = opts.hand[1] - hipY;
      const tg     = [300 + dx * Math.cos(th) - dy * Math.sin(th), hipY + dx * Math.sin(th) + dy * Math.cos(th)];
      hN = [hN[0] + (tg[0] - hN[0]) * pose, hN[1] + (tg[1] - hN[1]) * pose];
    }
    near = [S, [(S[0] + hN[0]) / 2, (S[1] + hN[1]) / 2 + 0.06 * HH], hN];
    far = [S, [(S[0] + hN[0]) / 2 - 4 * u, (S[1] + hN[1]) / 2 - 0.02 * HH], [hN[0] - 6 * u, hN[1] - 0.08 * HH]];
  } else if (rifle) { near = [S, [S[0] - 4 * u, S[1] + 0.42 * HH], B0]; far = mode === "march" ? swingArm(rad(30) * nearFwd) : swingArm(0); }
  else { near = swingArm(rad(-30) * nearFwd); far = mode === "march" ? swingArm(rad(30) * nearFwd) : null; }
  if (far) { p.stroke(curve(far[0], far[1], far[2]), 5.2 * u, farArm); p.dot(far[2][0], far[2][1], 5.5 * u); }
  p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
  p.clip(tp, () => {
    if (o.belt) p.band([[tcx - 0.65 * T.a, chin - 0.05 * HH], [tcx + 0.75 * T.a, torsoBot - 0.1 * HH]], o.belt , 5.5 * u, 1.8 * u);
    if (o.sash) p.band([[tcx - 1.3 * T.a, torsoBot - 0.32 * HH], [tcx + 1.3 * T.a, torsoBot - 0.32 * HH]], o.sash, 0.13 * HH, 1.8 * u);
    if (!o.dress) for (let i = 0; i < 3; i++) { const y = chin + 0.16 * HH + i * 0.24 * HH; p.dot(tcx + 0.8 * T.a, y, 3 * u, INK); p.dot(tcx + 0.8 * T.a, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7)); }
    clothesSide(p, o, tcx, T, chin, torsoBot, HH, u, light); // merge: RICK details (no-op for CAS outfits)
  });
  p.inkRing(tp, ow, thick);
  clothesSideOver(p, o, tcx, T, chin, S, HH, u, light, thick);
  if (rifle) {
    p.band([B0, B1], "#7a4b2a", 5 * u, 1.5 * u, "round");
    p.band([lerp2(B0, B1, 0.6), B1], "#8d949c", 2.4 * u, 1.2 * u, "round");
  }
  p.stroke(curve(near[0], near[1], near[2]), 5.2 * u, armCol); p.dot(near[2][0], near[2][1], 5.5 * u);
  // ---- head ----
  headDraw(p, o, H, 300 + 4 * u, hc, light, thick, ow, seed, 1, true, { expr, lid });
  p.rot = null;
};

/** rope + seat + seated kid on a 700 x 2300 canvas; the pivot is design (350, 20); kid drawn at 0.92 scale */
export const swingKid = (p     , o        , kick        , expr      , light = DEF_LIGHT, blink         = 0) => {
  const rope = 1830, k = 1.1, HH = 2 * headBlob(5, BUILD[o.build ?? "adult"].a, 1).b;
  // two ropes from the pivot to the ends of a wide plank, the kid framed between them: a single rope behind the kid
  // ended at the cap and read as a hanging. Far rope behind the kid, near rope drawn over (clear of the face).
  const seat = rope + 18, x0 = 150, x1 = 550;
  p.line([[350, 20], [x0 + 16, seat + 4]], "#a07a4c", 10);
  p.poly(rrect(x0, seat, x1, seat + 36, 10), "#b5653f", 9);
  const g = p.g;
  g.save();
  g.translate(350 - 300 * k, rope + 18 - (SWING_HIP + 0.12 * HH) * k);
  g.scale(k, k);
  bodySide(new Pen(g), o, { expr, mode: "swing", pose: kick, light, seed: 5, blink });
  g.restore();
  p.line([[350, 20], [x1 - 16, seat + 4]], "#a07a4c", 10);
};

// =====================================================================================================================
// merge (CHAR, part 1 - the drawing): RICK's look vocabulary and ONE generic, pose-driven entry (drawToon), drawn in
// the CAS construction above (bean heads, thick-thin plum ink weighted away from the light, single-stroke limbs in
// clothing colours with ink-dot hands, painted crescents, deadpan faces, no blush, no catchlights).
// Limb angles follow RICK (fact-story-shorts cast.js): degrees from hanging straight down, +90 = pointing the way the
// character faces, F = the limb nearer the camera, [shoulder | hip, elbow | knee bend]; elbow = a0 + a1, knee = a0 - a1.
// =====================================================================================================================
const K_R = 1.1;                     // RICK puppet px -> design units (RICK figure ~707 px tall, CAS adult 777 units)
const P0 = { aF: [12, 8], aB: [-12, 8], lF: [5, 0], lB: [-5, 0], lean: 0, head: 0, bob: 0 };
const normPose = (q) => {
  q = q || P0;
  return { aF: q.aF ?? P0.aF, aB: q.aB ?? P0.aB, lF: q.lF ?? P0.lF, lB: q.lB ?? P0.lB, lean: q.lean ?? 0, head: q.head ?? 0, bob: q.bob ?? 0 };
};
const sn = (d) => Math.sin(rad(d)), cs = (d) => Math.cos(rad(d));
const norm2 = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const smooth = (t) => t * t * (3 - 2 * t);

function brimOf(o) { return !!o.hat && o.hat !== "hair" && o.hat !== "bonnet" && o.hat !== "cap" && o.hat !== "none"; }
/** cap geometry shared by hatOn and the face: cut line (x HH below the crown), visor half height (x HH), visor rim (x ow) */
const CAP_CUT = 0.3, CAP_VISOR = 0.05, CAP_RIM = 0.55;
/** under a cap the brow line moves just below the visor (front) / the cut line (profile), so the brows read instead of
 *  merging into the visor band; null when no cap */
function capBrowY(o, H, hc, side) {
  if (o.hat !== "cap") return null;
  const u = (2 * H.a) / 100, HH = 2 * H.b, cut = hc - H.b + CAP_CUT * HH;
  return side ? cut + 6 * u : cut + 1.5 * u + CAP_VISOR * HH + 0.5 * CAP_RIM * 5 * 0.85 * u + 3 * u;
}
/** CAS build table entry, with the torso-width override a numeric RICK build sets */
function buildOf(o) { const B = BUILD[o.build ?? "adult"] ?? BUILD.adult; return o.tw ? { ...B, tw: o.tw } : B; }
/** side-view torso half width (CAS: adult .31 W, stout .36 W), scaled by a numeric build */
function sideTorsoA(o, W) {
  const base = o.build === "stout" ? 0.36 : 0.31;
  return o.tw ? base * W * (o.tw / (BUILD[o.build ?? "adult"] ?? BUILD.adult).tw) : base * W;
}

// ---------------- looks ----------------
const OUTFIT = Symbol("toonOutfit"), OUTFITS = new Map();
/** outfit colour fields and the colour a bad value falls back to (null = drop it: the drawing default applies) */
const COLOUR_FIELDS = [["skin", SKIN], ["jacket", "#c9742e"], ["pants", "#3a3f52"], ["boots", "#2a2420"], ["buttons", null],
  ["moustache", "#4a3020"], ["dress", "#c25a7a"], ["cap", null], ["hair", "#5a3b2a"], ["hairCol", null], ["hatCol", null],
  ["hatBand", null], ["hatPlume", null], ["belt", "#f1efe6"], ["sash", "#c0353a"], ["waist", "#2a2420"], ["bandolier", "#f4f0e6"],
  ["detailCol", null], ["epaulettes", "#f0c75e"]];
/** the look field a warning names (RICK names where outfitOf renamed them) */
const COLOUR_NAME = { jacket: "top / jacket", pants: "bottom / pants", hatCol: "hat.color", hatBand: "hat.band", hatPlume: "hat.plume",
  hairCol: "hair.color", detailCol: "detailColor", waist: "belt", bandolier: "sash" };
/** Either vocabulary -> a CAS Outfit (cached by JSON key; the result is marked so it passes through unchanged).
 *  RICK: skin, top -> jacket, bottom -> pants, boots, build number (< 1 slimmer, >= 1.06 stout: torso-width factor),
 *  hair {style: short|side|grey|bald, color}, hat {type, color, band, plume}, detail coat|uniform|apron|scarf,
 *  detailColor, belt (waist belt), sash (uniform's diagonal sash), epaulettes, moustache.
 *  CAS: jacket, pants, boots, skin, hat string, cap, hair (colour, with hat "hair"), belt (white cross belts),
 *  buttons, sash (waist sash), moustache, dress, rifle, sword, build adult|stout|kid. Unknown fields are ignored. */
export function outfitOf(look) {
  look = look || {};
  if (look[OUTFIT]) return look;
  const key = JSON.stringify(look), hit = OUTFITS.get(key);
  if (hit) return hit;
  const L = look, obj = (v) => v !== null && typeof v === "object";
  const rick = L.top !== undefined || L.bottom !== undefined || obj(L.hat) || obj(L.hair) || typeof L.build === "number"
    || L.detail !== undefined || L.detailColor !== undefined || L.epaulettes !== undefined;
  const o = {};
  for (const k of ["skin", "buttons", "moustache", "dress", "rifle", "sword", "hatCol", "hatBand", "hatPlume", "hairStyle", "hairCol", "tw"])
    if (L[k] !== undefined && L[k] !== null) o[k] = L[k];
  o.jacket = L.jacket ?? L.top ?? "#c9742e";
  o.pants = L.pants ?? L.bottom ?? "#3a3f52";
  o.boots = L.boots ?? "#2a2420";
  if (typeof L.build === "number") {
    const k = clamp(L.build, 0.7, 1.4), stout = k >= 1.06;
    o.build = stout ? "stout" : "adult";
    const tw = clamp(stout ? (0.92 * k) / 1.12 : 0.8 * k, 0.6, 1.1);
    if (Math.abs(tw - BUILD[o.build].tw) > 1e-3) o.tw = tw;
  } else if (L.build && BUILD[L.build]) o.build = L.build;
  const h = L.hat;
  if (obj(h)) {
    if (h.type && h.type !== "none") {
      o.hat = h.type;
      if (h.color) { o.hatCol = h.color; if (h.type === "cap") o.cap = h.color; }
      if (h.band) o.hatBand = h.band;
      if (h.plume) o.hatPlume = h.plume;
    }
  } else if (typeof h === "string" && h !== "none") o.hat = h;
  if (L.cap) o.cap = L.cap;
  const hr = L.hair;
  if (obj(hr)) { o.hairStyle = hr.style || "short"; if (hr.color) o.hairCol = hr.color; }
  else if (typeof hr === "string") {
    if (!o.hat || o.hat === "hair") { o.hat = "hair"; o.hair = hr; }
    else { o.hairStyle = "short"; o.hairCol = hr; }
  } else if (rick && !o.hairStyle) { o.hairStyle = "short"; o.hairCol = "#5a3a22"; }   // RICK's default head of hair
  if (o.hat === "hair" && !o.hair) o.hair = "#5a3b2a";
  if (o.hat === "cap" && !o.cap) o.cap = o.hatCol ?? "#e2453c";
  if (rick) { if (L.belt) o.waist = L.belt; if (L.sash) o.bandolier = L.sash; }
  else { if (L.belt !== undefined) o.belt = L.belt; if (L.sash) o.sash = L.sash; }
  if (L.detail) o.detail = L.detail;
  if (L.detailColor) o.detailCol = L.detailColor;
  if (L.detail === "coat" || L.detail === "uniform") { o.buttons = L.buttons ?? L.detailColor ?? "#f0c75e"; o.waist = L.belt || "#2a2420"; }
  if (L.detail === "uniform") o.bandolier = L.sash || "#f4f0e6";
  if (L.epaulettes) o.epaulettes = typeof L.epaulettes === "string" || typeof L.epaulettes === "number" ? L.epaulettes : "#f0c75e";
  // every colour -> "#rrggbb" once (any CSS colour or a 0xRRGGBB number); a bad value warns once and takes the
  // field's default (null = drop the field: the drawing's own default applies)
  for (const [k, d] of COLOUR_FIELDS) {
    if (o[k] === undefined || o[k] === null || o[k] === false) continue;
    const v = o[k] === true ? d : colourOr(o[k], d, `look.${COLOUR_NAME[k] || k}`);   // true = "yes, the default colour"
    if (v == null) delete o[k]; else o[k] = v;
  }
  if (o.hat === "cap") o.cap = o.cap ?? o.hatCol ?? "#e2453c";
  Object.defineProperty(o, OUTFIT, { value: true });
  OUTFITS.set(key, o);
  return o;
}

// ---------------- clothing details (RICK vocabulary in the CAS clothing language: flat fills, thin inner lines) ----
/** inside the front torso clip, after the CAS belts / sash / buttons: waist belt, uniform sash, coat split, apron */
function clothesFront(p, o, tcx, T, chin, torsoBot, HH, u, facing, light) {
  if (!o.detail && !o.waist && !o.bandolier) return;
  const s = facing || 1, fx = tcx + 2 * u * facing;
  if (o.detail === "coat") p.stroke([[fx, torsoBot - 0.27 * HH], [fx, torsoBot + 0.1 * HH]], 1.5 * u);   // coat opening below the belt
  if (o.waist) {
    const y = torsoBot - 0.3 * HH;
    p.band([[tcx - 1.3 * T.a, y], [tcx + 1.3 * T.a, y]], o.waist, 0.085 * HH, 1.6 * u);
    p.poly(rrect(fx - 5.5 * u, y - 4.6 * u, fx + 5.5 * u, y + 4.6 * u, 1.5 * u), "#e8c45a", 1.5 * u);
    p.poly(rrect(fx - 2.2 * u, y - 2 * u, fx + 2.2 * u, y + 2 * u, 0.8 * u), o.waist, 0);
  }
  if (o.bandolier) p.band([[tcx - s * 0.85 * T.a, chin - 0.1 * HH], [tcx + s * 0.9 * T.a, torsoBot - 0.08 * HH]], o.bandolier, 0.1 * HH, 1.8 * u);
  if (o.detail === "apron") {
    const ac = o.detailCol ?? "#f4f0e6", y0 = chin + 0.3 * HH, ym = chin + 0.58 * HH, y1 = torsoBot + 0.1 * HH;
    const ap = [[fx - 0.36 * T.a, y0], [fx + 0.36 * T.a, y0], [fx + 0.4 * T.a, ym], [fx + 0.8 * T.a, ym + 0.04 * HH], [fx + 0.86 * T.a, y1],
      [fx - 0.86 * T.a, y1], [fx - 0.8 * T.a, ym + 0.04 * HH], [fx - 0.4 * T.a, ym]];
    for (const k of [-1, 1]) p.stroke([[fx + k * 0.3 * T.a, y0 + 2 * u], [fx + k * 0.52 * T.a, chin - 0.05 * HH]], 2 * u);   // neck strap
    p.gradFill(ap, ac, mul(ac, SH_CLOTH), light);
    p.poly(ap, null, 1.6 * u);
    p.band([[tcx - 1.3 * T.a, ym + 0.02 * HH], [tcx + 1.3 * T.a, ym + 0.02 * HH]], ac, 2.4 * u, 1 * u);                    // waist tie
    p.poly(rrect(fx - 0.24 * T.a, chin + 0.74 * HH, fx + 0.24 * T.a, chin + 0.88 * HH, 2 * u), null, 1.3 * u);           // pocket
  }
}

/** on top of the front torso (after its ink ring, under the head): scarf, epaulettes */
function clothesFrontOver(p, o, tcx, T, chin, HH, u, facing, light) {
  if (o.detail === "scarf") {
    const c = o.detailCol ?? "#d94f3d", dk = mul(c, SH_CLOTH), s = facing || 1, ol = 2.2 * u, tx = tcx - s * 0.32 * T.a;
    const tail = [[tx - 0.05 * HH, chin], [tx + 0.05 * HH, chin], [tx + 0.065 * HH, chin + 0.4 * HH], [tx - 0.045 * HH, chin + 0.38 * HH]];
    p.gradFill(tail, c, dk, light); p.poly(tail, null, ol);
    for (let i = 0; i < 3; i++) { const x = tx - 0.03 * HH + i * 0.035 * HH; p.stroke([[x, chin + 0.395 * HH], [x + 0.004 * HH, chin + 0.45 * HH]], 1.6 * u, c); }
    const band = rrect(tcx - 0.72 * T.a, chin - 0.12 * HH, tcx + 0.72 * T.a, chin + 0.1 * HH, 0.1 * HH);
    p.shadedFill(band, c, dk, light, 0.72 * T.a, 0.4); p.poly(band, null, ol);
    p.stroke([[tcx - 0.4 * T.a, chin + 0.02 * HH], [tcx + 0.4 * T.a, chin + 0.02 * HH]], 1.1 * u, dk);
  }
  if (o.epaulettes) for (const side of [-1, 1]) {
    const ex = tcx + side * 0.8 * T.a, ey = chin + 0.04 * HH, c = o.epaulettes;
    for (let i = -2; i <= 2; i++) p.stroke([[ex + i * 3.2 * u, ey + 0.02 * HH], [ex + i * 3.7 * u, ey + 0.085 * HH]], 1.7 * u, mul(c, [0.78, 0.7, 0.55]));
    const pts = ellPts(ex, ey, 0.115 * HH, 0.045 * HH, 0, 360, side * 8);
    p.shadedFill(pts, c, mul(c, SH_FELT), light, 0.115 * HH, 0.4); p.poly(pts, null, 2 * u);
  }
}

/** inside the side torso clip (facing screen right): waist belt, uniform sash, apron front */
function clothesSide(p, o, tcx, T, chin, torsoBot, HH, u, light) {
  if (!o.detail && !o.waist && !o.bandolier) return;
  if (o.waist) {
    const y = torsoBot - 0.3 * HH, bx = tcx + 0.92 * T.a;
    p.band([[tcx - 1.3 * T.a, y], [tcx + 1.3 * T.a, y]], o.waist, 0.085 * HH, 1.6 * u);
    p.poly(rrect(bx - 5 * u, y - 4.6 * u, bx + 3 * u, y + 4.6 * u, 1.4 * u), "#e8c45a", 1.5 * u);
  }
  if (o.bandolier) p.band([[tcx - 0.75 * T.a, chin - 0.1 * HH], [tcx + 0.95 * T.a, torsoBot - 0.1 * HH]], o.bandolier, 0.1 * HH, 1.8 * u);
  if (o.detail === "apron") {
    const ac = o.detailCol ?? "#f4f0e6", y0 = chin + 0.3 * HH, ym = chin + 0.58 * HH, y1 = torsoBot + 0.1 * HH, x0 = tcx + 0.2 * T.a;
    p.stroke([[x0 + 0.3 * T.a, y0 + 2 * u], [tcx - 0.1 * T.a, chin - 0.05 * HH]], 2 * u);
    const ap = [[x0 + 0.25 * T.a, y0], [tcx + 1.4 * T.a, y0], [tcx + 1.4 * T.a, y1], [x0 - 0.35 * T.a, y1], [x0 - 0.3 * T.a, ym + 0.04 * HH], [x0 + 0.2 * T.a, ym]];
    p.gradFill(ap, ac, mul(ac, SH_CLOTH), light);
    p.poly(ap, null, 1.6 * u);
    p.band([[tcx - 1.3 * T.a, ym + 0.02 * HH], [tcx + 1.3 * T.a, ym + 0.02 * HH]], ac, 2.4 * u, 1 * u);
  }
}

/** on top of the side torso: scarf (band + tail blowing back), epaulette on the near shoulder */
function clothesSideOver(p, o, tcx, T, chin, S, HH, u, light) {
  if (o.detail === "scarf") {
    const c = o.detailCol ?? "#d94f3d", dk = mul(c, SH_CLOTH), ol = 2.2 * u;
    const tail = [[tcx - 0.55 * T.a, chin - 0.04 * HH], [tcx - 0.2 * T.a, chin], [tcx - 0.6 * T.a, chin + 0.42 * HH], [tcx - 0.98 * T.a, chin + 0.36 * HH]];
    p.gradFill(tail, c, dk, light); p.poly(tail, null, ol);
    const band = rrect(tcx - 0.62 * T.a, chin - 0.12 * HH, tcx + 0.85 * T.a, chin + 0.1 * HH, 0.1 * HH);
    p.shadedFill(band, c, dk, light, 0.75 * T.a, 0.4); p.poly(band, null, ol);
  }
  if (o.epaulettes) {
    const c = o.epaulettes, ex = S[0] - 0.15 * T.a, ey = S[1] - 0.03 * HH;
    for (let i = -2; i <= 2; i++) p.stroke([[ex + i * 3 * u, ey + 0.02 * HH], [ex + i * 3.4 * u, ey + 0.08 * HH]], 1.7 * u, mul(c, [0.78, 0.7, 0.55]));
    const pts = ellPts(ex, ey, 0.1 * HH, 0.042 * HH, 0, 360, 6);
    p.shadedFill(pts, c, mul(c, SH_FELT), light, 0.1 * HH, 0.4); p.poly(pts, null, 2 * u);
  }
}

/** head in draw order: bonnet back -> skull (crescent + thick-thin ink) -> hair -> hat -> face (brows may overlap a brim) */
function headDraw(p, o, H, cx, hc, light, thick, ow, seed, facing, side, f) {
  const skin = o.skin ?? SKIN, W = 2 * H.a;
  hatBehind(p, o, H, cx, hc, light, thick, ow, side);
  const hp = blobPts(cx, hc, H);
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  if (o.hairStyle && o.hat !== "hair") hairOn(p, o, hp, H, cx, hc, light, seed, facing, side);
  hatOn(p, o, hp, H, cx, hc, light, seed, facing, side);
  const brim = capBrowY(o, H, hc, side) ?? brimOf(o), stout = o.build === "stout";
  if (side) faceSide(p, cx, hc, W, f.expr, f.lid, brim, skin, o.moustache, stout, f.lookY, f.talk, f.look ?? 0.6);
  else faceFront(p, cx, hc, W, f.expr, facing, f.look ?? 0, f.lid, brim, skin, o.moustache, stout, f.lookY, f.talk);
  return hp;
}

// ---------------- held items (CAS prop style: thin ink rim ~2.2u, two-tone fill, held by the dot hand) ----------------
export const ITEMS = ["lantern", "cup", "sword", "staff", "sticks", "drum", "icecream", "shako", "hammer", "rifle"];
/** a held thing's long axis: along the forearm when it points out or up, raised upright-forward when the arm hangs */
const raise = (fore, dir, k) => { const w = smooth(clamp((fore[1] - 0.1) / 0.6, 0, 1)); return norm2([fore[0] + dir * 0.3 * w, fore[1] - k * w]); };

/** a long thing held at hd along unit d: turned toward upright (shortest way) until its tip, len away, stays inside the
 *  600 x 1000 card by margin m (tested in canvas units of the current p.rot frame) */
const onCard = (p, hd, d, len, m) => {
  let a = Math.atan2(d[1], d[0]);
  for (let i = 0; i < 45; i++) {
    const [tx, ty] = p.P(hd[0] + Math.cos(a) * len, hd[1] + Math.sin(a) * len);
    if (tx > m && tx < 600 - m && ty > m) break;
    const da = Math.atan2(Math.sin(-Math.PI / 2 - a), Math.cos(-Math.PI / 2 - a));
    if (Math.abs(da) < 1e-3) break;
    a += Math.sign(da) * Math.min(Math.abs(da), rad(4));
  }
  return [Math.cos(a), Math.sin(a)];
};

/** draw `item` in the hand hd (design units, current p.rot frame); fore = unit forearm direction;
 *  c = { u, HH, light, dir: +1 if forward is screen right, sole, k: hammer strike 0 (raised) .. 1 (struck) }.
 *  Returns the lantern glass centre (for a glow) or null. The hand dot is drawn by the caller, after the item. */
function itemOn(p, item, hd, fore, c) {
  const { u, HH, light, dir } = c, [hx, hy] = hd, ol = 2.2 * u;
  const two = (pts, col, R, sh = SH_CLOTH) => { p.shadedFill(pts, col, mul(col, sh), light, R, 0.4); p.poly(pts, null, ol); };
  const L = [Math.cos(light), Math.sin(light)];
  switch (item) {
    case "lantern": {   // hangs plumb from the hand on its bail: dark cap and base, warm glass with a bright core
      const w = 0.075 * HH, top = hy + 0.1 * HH, bot = top + 0.22 * HH, dk = "#4a4038";
      p.arc(hx, top, w * 0.75, top - hy, 180, 360, 1.8 * u);
      const glass = rrect(hx - w, top + 0.02 * HH, hx + w, bot - 0.02 * HH, 2.5 * u);
      const g = p.g, [gx, gy] = p.P(hx, (top + bot) / 2), gr = g.createRadialGradient(gx, gy, 0, gx, gy, w * 1.5);
      gr.addColorStop(0, "#fff8d8"); gr.addColorStop(0.42, "#ffd35a"); gr.addColorStop(1, "#ee9f36");
      p.path(glass, true); g.fillStyle = gr; g.fill();
      p.ell(hx, (top + bot) / 2 + 0.02 * HH, 0.022 * HH, 0.045 * HH, "#fffbe8", 0);
      p.poly(glass, null, ol);
      for (const s of [-0.5, 0.5]) p.stroke([[hx + s * w, top + 0.035 * HH], [hx + s * w, bot - 0.035 * HH]], 1.3 * u);
      two([[hx - w * 1.2, top + 0.035 * HH], [hx + w * 1.2, top + 0.035 * HH], [hx + w * 0.55, top - 0.02 * HH], [hx - w * 0.55, top - 0.02 * HH]], dk, w);
      two(rrect(hx - w * 1.2, bot - 0.035 * HH, hx + w * 1.2, bot + 0.012 * HH, 1.5 * u), dk, w);
      return [hx, (top + bot) / 2];
    }
    case "cup": {       // tin mug held upright by its handle
      const w = 0.072 * HH, x0 = hx + dir * 0.068 * HH, y0 = hy - 0.11 * HH, y1 = hy + 0.07 * HH, col = "#b9c2cc";   // RICK size: ~14 % of the head
      p.ell(x0 - dir * w, (y0 + y1) / 2, 0.045 * HH, 0.052 * HH, null, 2.8 * u);
      two(rrect(x0 - w, y0, x0 + w, y1, 2 * u), col, w);
      p.ell(x0, y0 + 2 * u, w - 2 * u, 2.2 * u, "#6a4630", 0);
      return null;
    }
    case "sword": case "sticks": {
      const stick = item === "sticks", d = onCard(p, hd, raise(fore, dir, stick ? 0.9 : 1.4), (stick ? 0.36 : 0.78) * HH, 8 * u), n = [-d[1], d[0]];
      const at = (t, s = 0) => [hx + d[0] * t * HH + n[0] * s, hy + d[1] * t * HH + n[1] * s];
      if (stick) {   // drumstick: light wood, bead tip
        p.band([at(-0.05), at(0.34)], "#e9d2a6", 3 * u, 1.2 * u, "round");
        const [bx, by] = at(0.35); p.ell(bx, by, 2.9 * u, 2.9 * u, "#e9d2a6", 1.2 * u);
        return null;
      }
      const sg = n[0] * L[0] + n[1] * L[1] > 0 ? -1 : 1, bw = 1.9 * u;
      const blade = [at(0.08, -bw), at(0.68, -bw), at(0.76), at(0.68, bw), at(0.08, bw)];
      p.poly(blade, "#dfe4ea", 0);
      p.poly([at(0.08), at(0.68), at(0.76), at(0.68, sg * bw), at(0.08, sg * bw)], "#a9b1bc", 0);
      p.poly(blade, null, 2 * u);
      p.band([at(-0.065), at(0.06)], "#5a3b2a", 4.4 * u, 1.3 * u, "round");                    // grip
      p.band([at(0.07, -0.075 * HH), at(0.07, 0.075 * HH)], "#d9a441", 3.6 * u, 1.3 * u, "round"); // guard
      const [px, py] = at(-0.075); p.ell(px, py, 3.2 * u, 3.2 * u, "#d9a441", 1.3 * u);            // pommel
      return null;
    }
    case "staff": {     // held upright, top leaning a little forward, foot on the ground when the hand is low
      const top = Math.max(14, hy - 0.95 * HH), bot = Math.min(c.sole - 3 * u, hy + 1.3 * HH), X = (y) => hx - (y - hy) * dir * 0.06;
      p.band([[X(bot), bot], [X(top), top]], "#8a5a34", 4.8 * u, 1.5 * u, "round");
      p.ell(X(top), top, 4.6 * u, 4.6 * u, "#7a4b2a", 1.5 * u);
      return null;
    }
    case "rifle": {     // CAS rifle at the order: wood band with a steel top, butt low, muzzle up past the head
      const d = norm2([dir * 0.1, -1]), b0 = [hx - d[0] * 0.28 * HH, Math.min(c.sole - 3 * u, hy - d[1] * 0.28 * HH)];
      const len = Math.min(2.3 * HH, (b0[1] - 8 * u) / -d[1]), b1 = [clamp(b0[0] + d[0] * len, 10 * u, 600 - 10 * u), b0[1] + d[1] * len];
      p.band([b0, b1], "#7a4b2a", 5 * u, 1.5 * u, "round");
      p.band([lerp2(b0, b1, 0.6), b1], "#8d949c", 2.4 * u, 1.2 * u, "round");
      return null;
    }
    case "icecream":    // CAS: cone with a pink scoop, upright in the fist
      p.poly([[hx - 8 * u, hy - 12 * u], [hx + 8 * u, hy - 12 * u], [hx, hy + 7 * u]], "#e0a35a", 1.8 * u);
      p.ell(hx, hy - 19 * u, 11 * u, 10 * u, "#f7c6d9", 2.2 * u);
      return null;
    case "shako":       // CAS: the shako carried upside down by its rim
      p.poly([[hx - 14 * u, hy + 3 * u], [hx + 14 * u, hy + 3 * u], [hx + 16 * u, hy + 30 * u], [hx - 16 * u, hy + 30 * u]], "#3a3d47", 2.2 * u);
      p.ell(hx, hy + 31 * u, 3.5 * u, 3.5 * u, "#2b7a4b", 1.5 * u);
      return null;
    case "hammer": {    // CAS mallet; c.k = strike 0 (raised) .. 1 (struck)
      const ang = dir * rad(-70 + 105 * clamp(c.k ?? 0, 0, 1));
      const Rh = (pts) => rotPts(pts.map(([x, y]) => [hx + dir * (x - hx), y]), ang, hx, hy);
      p.band(Rh([[hx, hy + 12 * u], [hx, hy - 44 * u]]), "#8a5a34", 5 * u, 1.5 * u, "round");
      p.poly(Rh([[hx - 12 * u, hy - 58 * u], [hx + 20 * u, hy - 58 * u], [hx + 20 * u, hy - 42 * u], [hx - 12 * u, hy - 42 * u]]), "#7d848c", 2.2 * u);
      return null;
    }
  }
  return null;
}

/** marching drum worn at the hip (CAS fxDrum look): white shell, red hoops, ink zig-zag cord, pale head */
function drumOn(p, x, y, HH, u, light) {
  const w = 0.19 * HH, h = 0.28 * HH, ol = 2.2 * u, shell = "#f1ece0", hoop = "#c9373a", y0 = y - h / 2, y1 = y + h / 2;
  const body = rrect(x - w, y0, x + w, y1, 2 * u);
  p.gradFill(body, shell, mul(shell, SH_CLOTH), light); p.poly(body, null, ol);
  const zz = [];
  for (let i = 0; i <= 6; i++) zz.push([x - w + (2 * w * i) / 6, i % 2 ? y1 - 0.05 * HH : y0 + 0.05 * HH]);
  p.stroke(zz, 1.5 * u);
  for (const yy of [y0, y1]) { const b = rrect(x - w - 1.5 * u, yy - 0.032 * HH, x + w + 1.5 * u, yy + 0.032 * HH, 1.5 * u); p.gradFill(b, hoop, mul(hoop, SH_CLOTH), light); p.poly(b, null, ol); }
  p.ell(x, y0 - 0.03 * HH, w + 1 * u, 0.042 * HH, "#f7f3ea", ol);
}

// ---------------- gaits ----------------
/** CAS planted-foot gaits (bodySide march, generalised). S = step length (design units the stance foot slides back per
 *  step), lift = swing-foot height, duty = stance share of a cycle per foot (< .5 = flight: run), comp = leg compression
 *  at mid-stance, fly = hip rise in flight (x leg length), lean = forward lean +- leanK at the step rhythm, pitch = toe
 *  swing (deg); flift / fbob / sway = front view (feet lifting in place, CAS bodyFront march / stroll). */
export const GAIT = {
  walk: { S: 300, lift: 26, duty: 0.5, comp: 0.035, fly: 0, lean: 3, leanK: 1.5, pitch: 30, flift: 0.5, fbob: 0.015, sway: 1.0 },
  march: { S: 370, lift: 40, duty: 0.5, comp: 0.035, fly: 0, lean: 4, leanK: 3, pitch: 35, flift: 1.25, fbob: 0.025, sway: 1.6 },
  shuffle: { S: 140, lift: 9, duty: 0.5, comp: 0.02, fly: 0, lean: 6, leanK: 1, pitch: 12, flift: 0.18, fbob: 0.006, sway: 2.2 },
  run: { S: 430, lift: 80, duty: 0.36, comp: 0.08, fly: 0.05, lean: 13, leanK: 2, pitch: 50, flift: 1.6, fbob: 0.03, sway: 1.2 },
};
/** RICK gait phase (cycles; its near leg is furthest forward at .25) -> CAS phase (near foot lands, forward, at 0) */
const casPhase = (ph) => ((((ph ?? 0) - 0.25) % 1) + 1) % 1;

/** side-view feet + hip for a planted-foot gait (facing screen right, hips at x 300) */
function sideGait(G, c, legLen, ankY, stride) {
  const D = stride || G.S, d = G.duty, T = 2 * D * d, L = legLen;
  const foot = (off) => {
    const cc = (((c + off) % 1) + 1) % 1;
    if (cc < d) { const s = cc / d; return { x: T / 2 - T * s, h: 0, stance: true, s }; }
    const s = (cc - d) / (1 - d);   // swing: cycloid in world space, so the foot leaves and lands at zero ground speed
    return { x: -T / 2 + T * s - (D / Math.PI) * Math.sin(2 * Math.PI * s), h: G.lift * Math.sin(Math.PI * s), stance: false, s };
  };
  const nL = foot(0), fL = foot(0.5);
  const hipOver = (f) => ankY - Math.sqrt(Math.max(1, (L * (1 - G.comp * Math.sin(Math.PI * f.s))) ** 2 - f.x * f.x));
  let hipY;
  if (nL.stance || fL.stance) hipY = Math.min(nL.stance ? hipOver(nL) : Infinity, fL.stance ? hipOver(fL) : Infinity);
  else {
    const t0 = c < 0.5 ? d : 0.5 + d, tau = clamp((c - t0) / (0.5 - d), 0, 1);
    hipY = ankY - Math.sqrt(Math.max(1, L * L - (T * T) / 4)) - G.fly * L * Math.sin(Math.PI * tau);
  }
  const pitch = (f) => (f.stance ? 0 : rad(G.pitch * Math.sin(Math.PI * f.s) * (1 - 1.6 * f.s)));
  return { hipY, near: { x: nL.x, h: nL.h, pitch: pitch(nL), stance: nL.stance }, far: { x: fL.x, h: fL.h, pitch: pitch(fL), stance: fL.stance }, nearFwd: nL.x / (T / 2 || 1) };
}

// ---------------- generic pose-driven bodies ----------------
/** push a point that falls inside the head (ellipse a x b about cx, hc) out to just past its outline */
const clearHead = (q, cx, hc, H) => {
  const dx = (q[0] - cx) / H.a, dy = (q[1] - hc) / H.b, e = Math.hypot(dx, dy);
  if (e < 1.12) { const k = 1.12 / Math.max(e, 0.05); q[0] = cx + dx * k * H.a; q[1] = hc + dy * k * H.b; }
};
/** sitting / crouching (both knees bent > 45 deg, no bob): the higher foot, if it floats less than tol, is stretched down
 *  to the floor too (hip-relative ankles; a cartoon shin stretches a little rather than dangle) */
const plant = (F, B, pose, tol) => {
  if (pose.bob || Math.abs(pose.lF[1]) < 45 || Math.abs(pose.lB[1]) < 45) return;
  const lo = Math.max(F.ank[1], B.ank[1]);
  for (const Lg of [F, B]) if (lo - Lg.ank[1] > 0 && lo - Lg.ank[1] < tol) Lg.ank = [Lg.ank[0], lo];
};
/** closed polyline rounded by 3 Chaikin passes (keeps the winding) */
const smoothLoop = (pts) => {
  for (let it = 0; it < 3; it++) {
    const o = [];
    pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); });
    pts = o;
  }
  return pts;
};
/** 0..1 how seated a pose is: both thighs swung forward past ~35 deg (RICK sit = 84 / 76 -> 1) */
const sitOf = (pose) => smooth(clamp((Math.min(pose.lF[0], pose.lB[0]) - 35) / 45, 0, 1));
/** hip height from hip-relative ankles: the lowest foot on the floor (st.plant !== false), or RICK's puppet hip
 *  (st.plant false: the hips stay at standing height and bent legs dangle: riders, swings, a high ledge) */
const hipOf = (F, B, pose, ankY, legLen, st) => {
  const planted = ankY - Math.max(F.ank[1], B.ank[1]);
  return (st.plant === false ? Math.min(planted, ankY - legLen * cs(5)) : planted) - pose.bob * K_R;
};
/** an arm cocked back (windup): a point inside the head moves straight back (-dir) to just past the head's outline */
const clearHeadBack = (q, cx, hc, H, dir, u) => {
  const dy = (q[1] - hc) / H.b;
  if (Math.abs(dy) >= 1 || Math.hypot((q[0] - cx) / H.a, dy) >= 1.12) return;
  q[0] = Math.min(q[0] * dir, (cx - dir * (H.a * 1.04 * Math.sqrt(1 - dy * dy) + 9 * u)) * dir) * dir;
};
/** a hand (with its dot) leaving the 600-wide card */
const offCard = (q, r) => q[0] < r || q[0] > 600 - r || q[1] < r;
/** furthest torso contour crossing at height y on `side` (0 when y misses the torso) */
const torsoHalfW = (tp, tcx, y, side) => {
  let w = 0;
  for (let i = 0; i < tp.length; i++) {
    const a = tp[i], b = tp[(i + 1) % tp.length];
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const x = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]); w = Math.max(w, (x - tcx) * side); }
  }
  return w;
};

/** front / three-quarter view. facing 0 = to camera (F limbs on screen right, +90 = screen right, legs splay outward and
 *  foreshorten toward the camera); facing +-1 = turned toward screen right / left (F limbs on that side, +90 = that way). */
function poseFront(p, o, st) {
  const facing = clamp(Math.round(st.facing ?? 0), -1, 1), dir = facing || 1, light = st.light ?? DEF_LIGHT, seed = st.seed ?? 1;
  const pose = normPose(st.pose), walk = st.walk && st.walk.gait ? st.walk : null, lid = lidOf(st.blink);
  const Bd = buildOf(o), two = Math.PI * 2;
  const H = headBlob(seed, Bd.a, facing), W = 2 * H.a, HH = 2 * H.b, u = W / 100;
  const sole = 975, ankY = sole - 4 * u, thick = thickAngle(light), ow = 5 * u;
  const legLen = (Bd.legs + 0.12) * HH - 4 * u, l1 = legLen / 2, l2 = legLen / 2;
  const legCol = mix(o.pants, INK, 0.55), armCol = mix(o.jacket, INK, 0.5), footCol = o.boots;
  const G = walk ? GAIT[walk.gait] || GAIT.walk : null, c = walk ? casPhase(walk.phase) : 0;
  const SIDE = { F: dir, B: -dir }, sitK = G ? 0 : sitOf(pose);
  // ---- legs: hip-relative forward kinematics, then the lowest foot is put on the ground ----
  const legs = [];
  let hipY;
  if (G) {   // CAS front march / stroll: feet lift in place, body lowest at each contact
    const tall = (1 + Bd.torso + Bd.legs) * HH, lift = 60 * G.flift;
    hipY = sole - (Bd.legs + 0.12) * HH + G.fbob * tall * Math.cos(2 * two * c);
    for (const [k, off] of [["B", 0], ["F", 0.5]]) {
      const side = SIDE[k], up = Math.max(0, Math.sin(two * (c + off))) * lift;
      const hx = 300 + side * 15 * u, fx = 300 + side * 22 * u, fy = ankY - up;
      legs.push({ k, side, hip: [hx, hipY], knee: [(hx + fx) / 2 + side * (1.5 * u + up * 0.16), (hipY + fy) / 2 - up * 0.08], ank: [fx, fy], soft: true });
    }
  } else {
    // to camera a thigh pointing at the lens foreshortens; a seated one (sitK) splays out so the knees clear the bean
    const dirOf = (side, ang) => (facing ? [dir * sn(ang) * 0.6, cs(ang)] : [side * Math.abs(sn(ang)) * (0.45 - 0.27 * smooth(clamp((Math.abs(ang) - 20) / 60, 0, 1)) + 0.27 * sitK), cs(ang)]);
    const fk = (k) => {
      const side = SIDE[k], a = pose["l" + k], v1 = dirOf(side, a[0]), v2 = dirOf(side, a[0] - a[1]), hx = 300 + side * 15 * u;
      const knee = [hx + v1[0] * l1, v1[1] * l1];
      return { k, side, hx, knee, ank: [knee[0] + v2[0] * l2, knee[1] + v2[1] * l2], bend: a[1] };
    };
    const F = fk("F"), B = fk("B");
    hipY = hipOf(F, B, pose, ankY, legLen, st);
    if (st.plant !== false) plant(F, B, pose, 0.1 * HH);
    for (const Lg of [B, F]) legs.push({ k: Lg.k, side: Lg.side, hip: [Lg.hx, hipY], knee: [Lg.knee[0], hipY + Lg.knee[1]], ank: [Lg.ank[0], hipY + Lg.ank[1]],
      soft: Math.abs(Lg.bend) < 25 });
  }
  p.rot = null;
  for (const Lg of legs) {
    const k = Lg.soft && !G ? [Lg.knee[0] + Lg.side * 1.5 * u, Lg.knee[1]] : Lg.knee;
    p.stroke(Lg.soft ? curve(Lg.hip, k, Lg.ank) : [Lg.hip, Lg.knee, Lg.ank], 5.8 * u, legCol);
    footStroke(p, [Lg.ank[0] - Lg.side * 3 * u, Lg.ank[1]], [Lg.ank[0] + Lg.side * 13 * u, Lg.ank[1] + 0.5 * u], 7.5 * u, footCol);
  }
  // ---- upper body: rotates about the hips (seated: the bean's bottom rests on the thigh line = the seat) ----
  const torsoBot = hipY + (0.12 - 0.09 * sitK) * HH, chin = torsoBot - Bd.torso * HH, hc = chin - H.b;
  const T = { a: ((Bd.tw / 2) * W) / 1.06, b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.6, egg: o.build === "stout" ? 0.17 : 0.12,
    asym: 0.04 * facing, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 3 * u * facing, tp = blobPts(tcx, torsoBot - T.b, T);
  const sh = (side) => [tcx + side * 0.85 * T.a, chin + 0.12 * HH];
  // ---- arms: RICK angles in the CAS limb (one curved stroke through the elbow, ink-dot hand) ----
  const la1 = 0.47 * HH, la2 = 0.45 * HH, ka = facing ? 0.85 : 1;
  const arm = (k) => {
    const side = SIDE[k], a = pose["a" + k], S = sh(side);
    if (G) {   // walking toward the camera: CAS hanging swing (run: elbows bent)
      const fwd = clamp(sn(a[0]) / 0.45, -1, 1);
      if (walk.gait === "run") { const E = [tcx + side * (1.1 * T.a + 4 * u), S[1] + 0.36 * HH + 0.04 * HH * fwd]; return { k, side, S, E, Hd: [E[0] - side * 9 * u, E[1] - 0.24 * HH - 0.1 * HH * fwd] }; }
      const ex = tcx + side * (1.12 * T.a + 4 * u), hx = ex + side * 3 * u - side * 6 * u * Math.max(0, fwd) + side * 4 * u * Math.max(0, -fwd);
      return { k, side, S, E: [ex, S[1] + 0.48 * HH], Hd: [hx, chin + 1.04 * HH - Math.abs(fwd) * 9 * u] };
    }
    const E = [S[0] + dir * sn(a[0]) * ka * la1, S[1] + cs(a[0]) * la1];
    return { k, side, S, E, Hd: [E[0] + dir * sn(a[0] + a[1]) * ka * la2, E[1] + cs(a[0] + a[1]) * la2] };
  };
  const inTorso = (q, frac) => { const s = Math.sign(q[0] - tcx) || 1, hw = torsoHalfW(tp, tcx, q[1], s); return hw > 0 && Math.abs(q[0] - tcx) < hw * frac; };
  const autoRifle = st.item == null && !!o.rifle;   // the outfit's own rifle (CAS rifleman), not a requested item
  let item = st.item ?? (o.rifle ? "rifle" : null), held = item && item !== "drum";
  const arms = ["B", "F"].map(arm);
  const slung = autoRifle && !G && arms[1].Hd[1] < arms[1].S[1] + 0.25 * HH;   // near hand raised: the rifle is slung on the back
  if (slung) { item = null; held = false; }
  for (const a of arms) {   // a reach past the card edge foreshortens (the arm turns toward the camera) instead of leaving it
    const mg = (held && a.k === "F" ? 20 : 11) * u, lim = a.Hd[0] > 600 - mg ? 600 - mg : a.Hd[0] < mg ? mg : null;   // a held thing needs room too
    if (lim !== null && Math.abs(a.Hd[0] - a.S[0]) > 1) { const k = (lim - a.S[0]) / (a.Hd[0] - a.S[0]); a.E[0] = a.S[0] + (a.E[0] - a.S[0]) * k; a.Hd[0] = lim; }
  }
  for (const a of arms) {
    // back: the near arm cocked back and up (windup) goes behind the torso AND the head; over: a raised hand by the
    // head is drawn after it (in front of a hat brim); front: a hand on / across the body is drawn after the torso
    a.back = a.k === "F" && !G && pose.aF[0] < -45 && a.Hd[1] < a.S[1];
    a.over = !a.back && a.Hd[1] < chin - 0.05 * HH && Math.abs(a.Hd[0] - 300) < 1.5 * H.a && (a.k === "F" || (a.Hd[0] - 300) * a.side > 0.3 * H.a);
    a.front = !a.over && !a.back && (a.k === "F" ? inTorso(a.Hd, 1) : inTorso(a.Hd, 0.55));
    if (!a.front && !a.over) for (const q of [a.E, a.Hd]) {
      const hw = torsoHalfW(tp, tcx, q[1], a.side), x = (q[0] - tcx) * a.side;   // hanging behind: out from behind the bean
      if (!a.back && hw > 0 && x < hw + 4 * u && x > -0.3 * hw) q[0] = tcx + a.side * (hw + 4 * u);
      if (a.back) clearHeadBack(q, 300, hc, H, dir, u); else clearHead(q, 300, hc, H);   // never lost behind the head
    }
    a.fore = norm2([a.Hd[0] - a.E[0], a.Hd[1] - a.E[1]]);
  }
  // lean about the hips, reduced if it would swing a hand (or a dot) off the card
  let A = G ? G.sway * Math.sin(two * c) : dir * pose.lean * (facing ? 0.8 : 0.6);
  for (let i = 0; i < 40 && A && arms.some((a) => offCard(rotAbout(a.Hd, rad(A), [300, hipY]), 7 * u)); i++) A -= Math.sign(A) * Math.min(1, Math.abs(A));
  const body = A ? [rad(A), 300, hipY] : null;
  p.rot = body;
  const ic = { u, HH, light, dir, sole, k: st.itemK };
  let glow = null;
  const drawArm = (a, withItem) => {
    p.stroke(curve(a.S, a.E, a.Hd), 5.2 * u, armCol);
    if (withItem) { const it = a.k === "F" ? (held ? item : null) : item === "sticks" ? "sticks" : null; if (it) { const gl = itemOn(p, it, a.Hd, a.fore, ic); if (gl) glow = gl; } }
    p.dot(a.Hd[0], a.Hd[1], 5.5 * u);
  };
  if (slung) {   // slung across the back: butt by one hip, muzzle up past the other side of the head (behind everything)
    const b0 = [tcx + dir * 0.95 * T.a, torsoBot + 0.04 * HH], b1 = [tcx - dir * 1.05 * T.a, hc - H.b - 0.18 * HH];
    p.band([b0, b1], "#7a4b2a", 5 * u, 1.5 * u, "round"); p.band([lerp2(b0, b1, 0.6), b1], "#8d949c", 2.4 * u, 1.2 * u, "round");
  }
  if (o.sword && st.mode !== "sit") { const s0 = [tcx - dir * 0.75 * T.a, torsoBot - 0.2 * HH]; p.band([s0, [s0[0] - dir * sn(25) * 0.8 * HH, s0[1] + cs(25) * 0.8 * HH]], "#c9ccd2", 3 * u, 1.2 * u, "round"); }
  for (const a of arms) if (!a.front && !a.over) { if (a.k === "B" || a.back) drawArm(a, true); else p.stroke(curve(a.S, a.E, a.Hd), 5.2 * u, armCol); }
  // ---- torso / dress ----
  if (o.dress) {
    const kF = legs.find((Lg) => Lg.k === "F"), hemSit = kF ? kF.knee[1] + 0.45 * (kF.ank[1] - kF.knee[1]) : torsoBot;
    const hem = torsoBot + 1.05 * HH * (Bd.legs / 1.4) * (1 - sitK) + (hemSit - torsoBot) * sitK;   // seated: mid-shin
    const D = { a: 0.5 * W * 0.98, b: 0.5 * (hem - (chin - 0.2 * HH)), nTop: 2.0, nBot: 3.0, egg: 0.35, asym: 0.03 * facing, rot: 0, noise: 0.006, seed: seed + 9 };
    const dp = blobPts(300, hem - D.b, D);
    p.gradFill(dp, o.dress, mul(o.dress, SH_CLOTH), light); p.inkRing(dp, ow, thick);
    const sp = blobPts(300, chin + 0.12 * HH, { a: 0.37 * W, b: 0.3 * HH, nTop: 2.2, nBot: 2.4, egg: 0.1, asym: 0, rot: 0, noise: 0.006, seed: seed + 8 });
    p.gradFill(sp, o.jacket, mul(o.jacket, SH_CLOTH), light); p.inkRing(sp, ow * 0.9, thick);
  } else {
    p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.clip(tp, () => {
      if (o.belt) for (const s of [-1, 1]) p.band([[tcx - s * 0.75 * T.a, chin - 0.05 * HH], [tcx + s * 0.8 * T.a, torsoBot - 0.1 * HH]], o.belt, 5.5 * u, 1.8 * u);
      if (o.sash) p.band([[tcx - 1.3 * T.a, torsoBot - 0.32 * HH], [tcx + 1.3 * T.a, torsoBot - 0.32 * HH]], o.sash, 0.13 * HH, 1.8 * u);
      for (let i = 0; i < 4; i++) {
        const y = chin + 0.12 * HH + i * 0.2 * HH;
        if (o.sash && Math.abs(y - (torsoBot - 0.32 * HH)) < 0.08 * HH) continue;
        p.dot(tcx + 2 * u * facing, y, 3 * u, INK); p.dot(tcx + 2 * u * facing, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7));
      }
      clothesFront(p, o, tcx, T, chin, torsoBot, HH, u, facing, light);
      if (item === "drum") p.band([[tcx - dir * 0.8 * T.a, chin - 0.05 * HH], [tcx + dir * 0.9 * T.a, torsoBot - 0.05 * HH]], "#5a3b2a", 3.6 * u, 1.2 * u);
    });
    if (o.sash) { const s = facing || 1; p.poly([[tcx + s * 0.55 * T.a, torsoBot - 0.3 * HH], [tcx + s * 0.75 * T.a, torsoBot + 0.05 * HH], [tcx + s * 0.45 * T.a, torsoBot + 0.02 * HH]], o.sash, 1.6 * u); }
    p.inkRing(tp, ow, thick);
  }
  clothesFrontOver(p, o, tcx, T, chin, HH, u, facing, light);
  if (item === "drum") drumOn(p, tcx + dir * 0.62 * T.a, torsoBot - 0.1 * HH, HH, u, light);
  // hands that hang behind still hold their thing in front
  for (const a of arms) if (!a.front && !a.over && !a.back && a.k === "F") { if (held) { const gl = itemOn(p, item, a.Hd, a.fore, ic); if (gl) glow = gl; } p.dot(a.Hd[0], a.Hd[1], 5.5 * u); }
  for (const a of arms) if (a.front) drawArm(a, true);
  // ---- head: rotates with the body, plus its own tilt about the chin ----
  const Ah = A + dir * pose.head, [cpx, cpy] = rotAbout([300, chin], rad(A), [300, hipY]);
  p.rot = Ah ? [rad(Ah), 300, chin, cpx - 300, cpy - chin] : null;
  const gz = st.gaze || [0, 0];
  headDraw(p, o, H, 300, hc, light, thick, ow, seed, facing, false, { expr: st.expr ?? "neutral", look: clamp(gz[0] * dir, -1.5, 1.5), lookY: gz[1], lid, talk: st.talk ?? 0 });
  p.rot = body;
  for (const a of arms) if (a.over) drawArm(a, true);
  p.rot = null;
  const R = (q) => (A ? rotAbout(q, rad(A), [300, hipY]) : q);
  const F = arms[1], B = arms[0];
  return { view: "front", facing, sole, crown: hc - H.b, hc, headX: 300, chin, hipY, torsoBot, hand: R(F.Hd), handB: R(B.Hd),
    feet: legs.map((Lg) => Lg.ank), glow: glow && R(glow), u, HH, sitK };
}

/** side view (profile), facing screen right; the caller mirrors the canvas for facing -1 */
function poseSide(p, o, st) {
  const light = st.light ?? DEF_LIGHT, seed = st.seed ?? 1, pose = normPose(st.pose), walk = st.walk && st.walk.gait ? st.walk : null, lid = lidOf(st.blink);
  const Bd = buildOf(o);
  const H = { ...headBlob(seed, Bd.a, 1), asym: 0.12, rot: rad(3 + 3 * (rnd(seed, 7) - 0.5)) };
  const W = 2 * H.a, HH = 2 * H.b, u = W / 100, sole = 975, ankY = sole - 4 * u, thick = thickAngle(light), ow = 5 * u;
  const legLen = (Bd.legs + 0.12) * HH - 4 * u, l1 = legLen / 2, l2 = legLen / 2;
  const nearCol = mix(o.pants, INK, 0.55), farCol = mix(o.pants, INK, 0.75), footCol = o.boots;
  const G = walk ? GAIT[walk.gait] || GAIT.walk : null, c = walk ? casPhase(walk.phase) : 0;
  const legs = [];
  let hipY, lean;
  if (G) {
    const g = sideGait(G, c, legLen, ankY, walk.stride);
    hipY = g.hipY;
    for (const [f, near] of [[g.far, false], [g.near, true]]) {
      const hip = [300 + (near ? 0 : -5 * u), hipY];
      let ank = [300 + f.x, ankY - f.h];
      const dx = ank[0] - hip[0], dy = ank[1] - hip[1], dd = Math.hypot(dx, dy);
      if (dd > 0.995 * legLen) ank = [hip[0] + (dx * 0.995 * legLen) / dd, hip[1] + (dy * 0.995 * legLen) / dd];   // never over-reach
      legs.push({ hip, knee: ik(hip, ank, l1, l2), ank, pitch: f.pitch, near });
    }
    lean = G.lean + G.leanK * Math.cos(2 * 2 * Math.PI * c);
  } else {
    const fk = (k, near) => {
      const a = pose["l" + k], hx = 300 + (near ? 0 : -5 * u), knee = [hx + sn(a[0]) * l1, cs(a[0]) * l1], shin = a[0] - a[1];
      return { hx, knee, ank: [knee[0] + sn(shin) * l2, knee[1] + cs(shin) * l2], shin, near };
    };
    const F = fk("F", true), B = fk("B", false);
    hipY = hipOf(F, B, pose, ankY, legLen, st);
    if (st.plant !== false) plant(F, B, pose, 0.1 * HH);
    for (const Lg of [B, F]) legs.push({ hip: [Lg.hx, hipY], knee: [Lg.knee[0], hipY + Lg.knee[1]], ank: [Lg.ank[0], hipY + Lg.ank[1]], pitch: -0.45 * rad(Lg.shin), near: Lg.near });
    lean = pose.lean;
  }
  p.rot = null;
  for (const Lg of legs) {
    p.stroke([Lg.hip, Lg.knee, Lg.ank], 5.8 * u, Lg.near ? nearCol : farCol);
    const cc = Math.cos(Lg.pitch), ss = Math.sin(Lg.pitch);
    footStroke(p, [Lg.ank[0] - 3 * u * cc, Lg.ank[1] - 3 * u * ss], [Lg.ank[0] + 13 * u * cc, Lg.ank[1] + 13 * u * ss + 0.5 * u], 7.5 * u,
      Lg.near ? footCol : footCol === INK ? INK : shade(footCol, 0.82));
  }
  // ---- upper body leans about the hip (seated: the bean's bottom rests on the thigh line = the seat) ----
  const sitK = G ? 0 : sitOf(pose), torsoBot = hipY + (0.12 - 0.09 * sitK) * HH, chin = torsoBot - Bd.torso * HH, hc = chin - H.b;
  p.rot = lean ? [rad(lean), 300, hipY] : null;
  const T = { a: sideTorsoA(o, W), b: 0.5 * (torsoBot - (chin - 0.25 * HH)), nTop: 2.2, nBot: 2.5, egg: 0.1, asym: 0.06, rot: 0, noise: 0.006, seed: seed + 7 };
  const tcx = 300 + 2 * u, tp = blobPts(tcx, torsoBot - T.b, T);
  const armCol = mix(o.jacket, INK, 0.5), farArm = mix(o.jacket, INK, 0.68);
  const S = [tcx + 0.05 * T.a, chin + 0.14 * HH], la = 0.475 * HH;
  const arm = (k) => {
    const a = pose["a" + k], E = [S[0] + sn(a[0]) * la, S[1] + cs(a[0]) * la];
    const Hd = [E[0] + sn(a[0] + a[1]) * la, E[1] + cs(a[0] + a[1]) * la];
    return { k, S, E, Hd, fore: norm2([Hd[0] - E[0], Hd[1] - E[1]]) };
  };
  const nearA = arm("F"), farA = arm("B");
  nearA.back = pose.aF[0] < -45 && nearA.Hd[1] < S[1];
  nearA.over = !nearA.back && nearA.Hd[1] < chin;
  for (const a of [nearA, farA]) if (!a.over && !a.up) {
    const cl = a === nearA && a.back ? (q) => clearHeadBack(q, 300 + 4 * u, hc, H, 1, u) : (q) => clearHead(q, 300 + 4 * u, hc, H);
    cl(a.E); cl(a.Hd); a.fore = norm2([a.Hd[0] - a.E[0], a.Hd[1] - a.E[1]]);
  }
  // profile: a raised near arm never crosses the face (RICK angles are front-view angles; in profile that elbow would
  // come toward the camera). Hand above the eye line with the forearm up (armsUp) -> the arm goes up BEHIND the head and
  // the hand shows above the crown; otherwise (salute, cower, stop) -> the hand lands at the face front at its height
  // (brow / eyes / mouth) and the elbow comes out in front of the jaw. Worked in the head's frame (tilts about the chin).
  {
    const hx0 = 300 + 4 * u, toH = (q) => rotAbout(q, -rad(pose.head), [300, chin]), toB = (q) => rotAbout(q, rad(pose.head), [300, chin]);
    const eIn = (q) => Math.hypot((q[0] - hx0) / H.a, (q[1] - hc) / H.b);
    const front = (y, m) => { const dy = clamp((y - hc) / H.b, -0.95, 0.95); return hx0 + H.a * Math.sqrt(1 - dy * dy) + m; };
    const hh = toH(nearA.Hd), eh = toH(nearA.E);
    if (nearA.over && (eIn(hh) < 1.05 || eIn(eh) < 1)) {
      if (hh[1] < hc - 0.35 * H.b && nearA.fore[1] < -0.5) {
        nearA.Hd = toB([hx0 + 0.3 * H.a, hc - H.b - 0.1 * HH]); nearA.E = toB([hx0 + 0.15 * H.a, hc]); nearA.over = false; nearA.up = true;
      } else if (Math.abs(pose.aF[1]) < 35) {   // a straight arm (pointUp) swings forward until it clears the face
        for (let i = 0; i < 40 && (eIn(toH(nearA.E)) < 1.08 || eIn(toH(nearA.Hd)) < 1.08); i++) { nearA.E = rotAbout(nearA.E, rad(2), S); nearA.Hd = rotAbout(nearA.Hd, rad(2), S); }
      } else {
        const Ey = chin - 0.1 * HH;
        nearA.Hd = toB([Math.max(hh[0], front(hh[1], 4 * u)), hh[1]]); nearA.E = toB([front(Ey, 7 * u), Ey]);
      }
      nearA.fore = norm2([nearA.Hd[0] - nearA.E[0], nearA.Hd[1] - nearA.E[1]]);
    }
  }

  let lean2 = lean;
  for (let i = 0; i < 40 && lean2 && [nearA, farA].some((a) => offCard(rotAbout(a.Hd, rad(lean2), [300, hipY]), 7 * u)); i++) lean2 -= Math.sign(lean2) * Math.min(1, Math.abs(lean2));
  if (lean2 !== lean) { lean = lean2; p.rot = lean ? [rad(lean), 300, hipY] : null; }
  const autoRifle = st.item == null && !!o.rifle, slung = autoRifle && !G && nearA.Hd[1] < S[1] + 0.25 * HH;
  const item = slung ? null : st.item ?? (o.rifle ? "rifle" : null), held = item && item !== "drum";
  const ic = { u, HH, light, dir: 1, sole, k: st.itemK };
  let glow = null;
  const drawArm = (a, col, it) => {
    p.stroke(curve(a.S, a.E, a.Hd), 5.2 * u, col);
    if (it) { const gl = itemOn(p, it, a.Hd, a.fore, ic); if (gl) glow = gl; }
    p.dot(a.Hd[0], a.Hd[1], 5.5 * u);
  };
  drawArm(farA, farArm, item === "sticks" ? "sticks" : null);
  if (o.dress) {
    const hem = torsoBot + 1.05 * HH * (Bd.legs / 1.4);
    const D = { a: 0.36 * W, b: 0.5 * (hem - (chin - 0.2 * HH)), nTop: 2.0, nBot: 3.0, egg: 0.35, asym: 0.05, rot: 0, noise: 0.006, seed: seed + 9 };
    const kn = legs.find((Lg) => Lg.near);
    let dp = blobPts(302, hem - D.b, D);
    if (sitK > 0.5 && kn) {   // seated: back, seat, under the knee, hem at mid-shin, knee front, lap, belly, chest (clockwise)
      const [kx, ky] = kn.knee, hs = ky + 0.45 * (kn.ank[1] - ky);
      dp = smoothLoop([[tcx + 0.22 * W, chin + 0.25 * HH], [tcx + 0.3 * W, torsoBot - 0.25 * HH], [kx - 0.02 * HH, ky - 0.1 * HH], [kx + 0.1 * HH, ky - 0.03 * HH],
        [kx + 0.12 * HH, hs + 0.01 * HH], [kx - 0.07 * HH, hs], [kx - 0.06 * HH, ky + 0.08 * HH], [tcx - 0.3 * W, torsoBot + 0.06 * HH],
        [tcx - 0.4 * W, torsoBot - 0.06 * HH], [tcx - 0.3 * W, chin + 0.25 * HH]]);
    }
    p.gradFill(dp, o.dress, mul(o.dress, SH_CLOTH), light); p.inkRing(dp, ow, thick);
    const sp = blobPts(tcx, chin + 0.12 * HH, { a: 0.3 * W, b: 0.28 * HH, nTop: 2.2, nBot: 2.4, egg: 0.1, asym: 0.06, rot: 0, noise: 0.006, seed: seed + 8 });
    p.gradFill(sp, o.jacket, mul(o.jacket, SH_CLOTH), light); p.inkRing(sp, ow * 0.9, thick);
  } else {
    p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.clip(tp, () => {
      if (o.belt) p.band([[tcx - 0.65 * T.a, chin - 0.05 * HH], [tcx + 0.75 * T.a, torsoBot - 0.1 * HH]], o.belt, 5.5 * u, 1.8 * u);
      if (o.sash) p.band([[tcx - 1.3 * T.a, torsoBot - 0.32 * HH], [tcx + 1.3 * T.a, torsoBot - 0.32 * HH]], o.sash, 0.13 * HH, 1.8 * u);
      for (let i = 0; i < 3; i++) { const y = chin + 0.16 * HH + i * 0.24 * HH; p.dot(tcx + 0.8 * T.a, y, 3 * u, INK); p.dot(tcx + 0.8 * T.a, y, 2.2 * u, o.buttons ?? shade(o.jacket, 0.7)); }
      clothesSide(p, o, tcx, T, chin, torsoBot, HH, u, light);
      if (item === "drum") p.band([[tcx - 0.7 * T.a, chin - 0.05 * HH], [tcx + 0.9 * T.a, torsoBot - 0.1 * HH]], "#5a3b2a", 3.6 * u, 1.2 * u);
    });
    p.inkRing(tp, ow, thick);
  }
  clothesSideOver(p, o, tcx, T, chin, S, HH, u, light);
  if (item === "drum") drumOn(p, tcx + 0.95 * T.a + 0.1 * HH, torsoBot - 0.12 * HH, HH, u, light);
  if (o.sword) { const s0 = [tcx - 0.6 * T.a, torsoBot - 0.2 * HH]; p.band([s0, [s0[0] - sn(35) * 0.8 * HH, s0[1] + cs(35) * 0.8 * HH]], "#c9ccd2", 3 * u, 1.2 * u, "round"); }
  // CAS bodySide slope arms (butt in the low near hand, or at the CAS chest point when that hand is raised = slung),
  // barrel up to just behind the head
  const slope = slung || (item === "rifle" && !nearA.over && nearA.Hd[1] > chin + 0.3 * HH);
  if (slope) {
    const b0 = slung ? [tcx + 0.72 * T.a, chin + 0.58 * HH] : nearA.Hd, b1 = [tcx - 0.95 * T.a - 22 * u, hc - H.b - 0.4 * HH];
    p.band([b0, b1], "#7a4b2a", 5 * u, 1.5 * u, "round");
    p.band([lerp2(b0, b1, 0.6), b1], "#8d949c", 2.4 * u, 1.2 * u, "round");
  }
  if (!nearA.over) drawArm(nearA, armCol, held && !slope ? item : null);
  // ---- head ----
  const body = lean ? [rad(lean), 300, hipY] : null;
  const hx = 300 + 4 * u, Ah = lean + pose.head, [cpx, cpy] = rotAbout([300, chin], rad(lean), [300, hipY]);
  p.rot = Ah ? [rad(Ah), 300, chin, cpx - 300, cpy - chin] : null;
  const gz = st.gaze || [0, 0];
  headDraw(p, o, H, hx, hc, light, thick, ow, seed, 1, true, { expr: st.expr ?? "neutral", look: clamp(0.6 + 0.5 * gz[0], -0.6, 1.2), lookY: gz[1], lid, talk: st.talk ?? 0 });
  p.rot = body;
  if (nearA.over) drawArm(nearA, armCol, held ? item : null);
  p.rot = null;
  const R = (q) => (lean ? rotAbout(q, rad(lean), [300, hipY]) : q);
  return { view: "side", facing: 1, sole, crown: hc - H.b, hc, headX: hx, chin, hipY, torsoBot, hand: R(nearA.Hd), handB: R(farA.Hd),
    feet: legs.map((Lg) => Lg.ank), glow: glow && R(glow), u, HH, sitK };
}

const FRONT_MODES = ["march", "stroll", "stand", "sit", "fall"], SIDE_MODES = ["march", "stand", "swing", "push"];
/** mirror an info object drawn facing right into facing left (design x -> 600 - x) */
const mirrorInfo = (inf) => {
  const m = (q) => q && [600 - q[0], q[1]];
  return { ...inf, facing: -1, headX: 600 - inf.headX, hand: m(inf.hand), handB: m(inf.handB), feet: inf.feet.map(m), glow: m(inf.glow) };
};

/** ONE generic, pose-driven character drawing (design space 600 x 1000, soles at y 975; the caller's canvas transform
 *  scales it). `outfit` = a RICK look, a CAS Outfit or an outfitOf() result. st (all optional):
 *   view    'front' | 'side'                          front = to camera / three-quarter, side = profile
 *   facing  -1 | 0 | 1                                front: 0 = to camera, +-1 = turned toward screen right / left;
 *                                                     side: 1 = walking/looking screen right, -1 = screen left (mirrored)
 *   pose    { aF, aB, lF, lB: [deg, deg], lean, head, bob }   RICK units (bob in RICK px, up)
 *   expr    CAS Expr or RICK name (FACE_NAMES)        blink 0..1 eyelid (true = 1)
 *   light   canvas angle the light comes FROM (radians, -120 deg default = upper left; thick ink sits opposite)
 *   seed    per-character shape variety (head contour, tilt, hat tilt)
 *   item    ITEMS name | null (near hand; 'drum' is worn at the hip, 'sticks' = one in each hand); itemK = hammer strike
 *   gaze    [x, y] | null  pupils: x +1 = toward the facing side (screen right when facing 0), y +1 = down
 *   walk    null | { gait: walk|march|shuffle|run, phase (RICK gait phase, cycles), stride? (design units per step) }
 *           legs, bob and lean come from the CAS planted-foot gait; arms and head still come from `pose`
 *   stretch vertical squash / stretch about the soles (1 = none; width keeps the area)
 *   mode    a CAS body mode: front 'march'|'stroll'|'stand'|'sit' (on the ground)|'fall', side 'march'|'stand'|'swing'|'push'
 *           -> drawn by bodyFront / bodySide with the matching options (phase = walk.phase, tilt = pose.lean ...)
 *   talk    0..1 open mouth (optional; the reference has no lip-sync)
 *   plant   true (default): the lowest foot stands on the soles line, so a seated pose drops the torso to seat height;
 *           false: RICK puppet hips (standing height), bent legs dangle - riders, swings, a high ledge
 *  Seated poses (both thighs forward, RICK sit) rest the bean on the thigh line; a dress becomes a lap skirt.
 *  The outfit's own rifle (o.rifle, no st.item) is slung on the back when the near hand is raised.
 *  Returns the drawn geometry in design units: { view, facing, sole, crown, hc, headX, chin, hipY, torsoBot (= seat line
 *  when sitting), hand, handB, feet, glow (lantern glass centre or null), u, HH, sitK (0..1 seated) }. */
export function drawToon(p, outfit, st = {}) {
  const o = outfit && outfit[OUTFIT] ? outfit : outfitOf(outfit);
  const g = p.g, s = st.stretch && Math.abs(st.stretch - 1) > 1e-4 ? st.stretch : 0;
  const side = st.view === "side", mirror = side && (st.facing ?? 1) < 0;
  g.save();
  if (s) { g.translate(300, 975); g.scale(1 / Math.sqrt(s), s); g.translate(-300, -975); }
  if (mirror) { g.translate(600, 0); g.scale(-1, 1); }
  const light = st.light ?? DEF_LIGHT, sst = mirror ? { ...st, light: Math.PI - light } : st;
  let info;
  if (st.mode && (side ? SIDE_MODES : FRONT_MODES).includes(st.mode)) info = casMode(p, o, sst, side);
  else info = side ? poseSide(p, o, sst) : poseFront(p, o, sst);
  g.restore();
  p.rot = null;
  if (mirror) info = mirrorInfo(info);
  if (s) { const f = (q) => q && [300 + (q[0] - 300) / Math.sqrt(s), 975 + (q[1] - 975) * s]; info = { ...info, hand: f(info.hand), handB: f(info.handB), feet: info.feet.map(f), glow: f(info.glow),
    crown: 975 + (info.crown - 975) * s, hc: 975 + (info.hc - 975) * s, chin: 975 + (info.chin - 975) * s, hipY: 975 + (info.hipY - 975) * s, torsoBot: 975 + (info.torsoBot - 975) * s }; }
  return info;
}

/** the CAS bodies behind st.mode (regression path); returns a coarse info object */
function casMode(p, o, st, side) {
  const pose = normPose(st.pose), gz = st.gaze || [0, 0], item = st.item;
  if (side) bodySide(p, o, { phase: st.walk ? casPhase(st.walk.phase) : st.phase ?? 0, expr: st.expr, mode: st.mode, blink: st.blink, stomp: st.stomp ?? 1,
    pose: st.modePose ?? 0, stride: st.walk?.stride ? st.walk.stride / 370 : st.stride ?? 1, light: st.light, seed: st.seed ?? 1, hand: st.hand });
  else bodyFront(p, o, { phase: st.walk ? casPhase(st.walk.phase) : st.phase ?? 0, expr: st.expr, mode: st.mode, look: gz[0] * ((st.facing ?? 0) || 1), blink: st.blink,
    lift: st.lift ?? 60, prop: item === "hammer" ? ["hammer", st.itemK ?? 0] : item === "icecream" || item === "shako" ? item : null, tilt: pose.lean, headTilt: pose.head,
    wave: st.wave, light: st.light, facing: clamp(Math.round(st.facing ?? 0), -1, 1), seed: st.seed ?? 1 });
  const Bd = buildOf(o), HH = 2 * headBlob(st.seed ?? 1, Bd.a).b, torsoBot = st.mode === "sit" && !side ? 975 - 0.2 * HH : 975 - Bd.legs * HH;
  const chin = torsoBot - Bd.torso * HH;
  return { view: side ? "side" : "front", facing: st.facing ?? (side ? 1 : 0), sole: 975, crown: chin - HH, hc: chin - HH / 2, headX: 300, chin, hipY: torsoBot - 0.12 * HH,
    torsoBot, hand: null, handB: null, feet: [], glow: null, u: Bd.a / 50, HH };
}

/** geometry of a drawing without drawing it (same numbers drawToon returns): seat line, hands, head, feet */
const NULL_CTX = new Proxy({}, { get: (_t, k) => (k === "createRadialGradient" || k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
export function toonInfo(outfit, st = {}) { return drawToon(new Pen(NULL_CTX), outfit, st); }

// ---------------- effects ----------------
export const fxNote = (p     , kind        , col = "#1f2a44") => {
  p.ell(70, 200, 46, 34, col, 8, 0, 360, -20);
  p.stroke([[110, 190], [110, 40]], 14);
  if (kind === 0) p.poly([[110, 40], [170, 70], [170, 110], [110, 82]], col, 8);
  else {
    p.ell(150, 170, 40, 30, col, 8, 0, 360, -20);
    p.stroke([[186, 160], [186, 20]], 14);
    p.poly([[110, 40], [186, 20], [186, 50], [110, 70]], col, 8);
  }
};

/** spark / impact star on a 500 x 500 canvas; t in 0..1 */
export const fxBurst = (p     , t        , col = "#fff3b0", rays = 10, r0 = 40, r1 = 230) => {
  const c = 250, e = 1 - (1 - t) ** 3;
  for (let i = 0; i < rays; i++) {
    const a = rad((i * 360) / rays + 7 * (i % 2)), ra = r0 + (r1 - r0) * e * (0.75 + 0.25 * (i % 2));
    p.poly([[c + r0 * 0.5 * Math.cos(a + 0.18), c + r0 * 0.5 * Math.sin(a + 0.18)], [c + ra * Math.cos(a), c + ra * Math.sin(a)],
      [c + r0 * 0.5 * Math.cos(a - 0.18), c + r0 * 0.5 * Math.sin(a - 0.18)]], col, Math.max(3, 8 * (1 - t)));
  }
  if (t < 0.5) p.ell(c, c, r0 * (1.4 - t), r0 * (1.4 - t), WHITE, 8);
};

/** water splash crown on an 800 x 800 canvas; t in 0..1 */
export const fxSplash = (p     , t        ) => {
  const c = 400, size = 800, rise = Math.sin(Math.min(1, t * 1.3) * Math.PI);
  const blue = "#bfe8ff", deep = "#6cc0f0";
  if (rise > 0.02) {
    const pts       = [];
    for (let i = 0; i < 19; i++) {
      const h = (i % 2 ? 260 : 130) * rise * (0.7 + 0.3 * Math.sin(i * 1.7));
      pts.push([c - 330 + (660 * i) / 18, size - 120 - h]);
    }
    p.poly([...pts, [c + 330, size - 90], [c - 330, size - 90]], blue, 10);
    p.ell(c, size - 100, 360, 46, deep, 10);
  }
  for (let i = 0; i < 8; i++) {
    const a = rad(200 + i * 18), d = 120 + 380 * t, y = size - 160 + d * Math.sin(a) + 520 * t * t, r = 26 * (1 - t) + 6;
    if (t > 0.08 && y < size - 40) p.ell(c + d * Math.cos(a), y, r, r * 1.25, blue, 7);
  }
};

/** dust puff on a 300 x 300 canvas; t in 0..1 */
export const fxPuff = (p     , t        ) => {
  for (let i = 0; i < 5; i++) {
    const a = rad(160 + i * 55), d = 40 + 70 * t, r = (34 + 20 * (i % 2)) * (1 - 0.6 * t);
    p.ell(150 + d * Math.cos(a), 180 + d * 0.45 * Math.sin(a), r, r * 0.8, `rgba(238,225,205,${(1 - t).toFixed(3)})`, 0);
  }
};

/** circling stars on a 420 x 210 canvas */
export const fxStars = (p     , t        ) => {
  for (let i = 0; i < 4; i++) {
    const a = t * Math.PI * 2 + (i * Math.PI) / 2, x = 210 + 150 * Math.cos(a), y = 110 + 40 * Math.sin(a), pts       = [];
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 14 : 34, b = rad(k * 36 - 90); pts.push([x + r * Math.cos(b), y + r * Math.sin(b)]); }
    p.poly(pts, "#ffd84a", 6);
  }
};

/** three jittering strain ticks on a 300 x 300 canvas */
export const fxCreak = (p     , t        ) => {
  const j = 6 * Math.sin(t * 40);
  for (const a of [-30, 0, 30]) {
    const b = rad(a - 90);
    p.stroke([[150 + 70 * Math.cos(b) + j, 230 + 70 * Math.sin(b)], [150 + 100 * Math.cos(b) + 10 + j, 230 + 100 * Math.sin(b)],
      [150 + 130 * Math.cos(b) + j, 230 + 130 * Math.sin(b)]], 10);
  }
};

/** flat water ring (drawn top-down) on a 600 x 600 canvas; t in 0..1 */
export const fxRing = (p     , t        ) => {
  // thin light water rings (white crest, pale blue trailing rings), thinning as they spread
  const g = p.g;
  for (let k = 0; k < 3; k++) {
    const u = t - k * 0.22;
    if (u <= 0 || u >= 1) continue;
    g.beginPath(); g.ellipse(300, 300, 60 + 230 * u, 60 + 230 * u, 0, 0, Math.PI * 2);
    g.strokeStyle = k === 0 ? "#f6fcff" : "#cfe8fa"; g.lineWidth = 9 * (1 - u) + 3; g.stroke();
  }
};

/** text-free sign on a 700 x 520 canvas: "no marching in step on the bridge". A bridge (deck + arch + piers), four
 *  identical pairs of marching legs in the same stride (in step), a bold red X over all of it. */
export const fxSign = (p     ) => {
  const g = p.g, RED = "#d42f2f";
  p.poly(rrect(14, 14, 686, 506, 40), "#f6ecd2", 0);
  p.poly(rrect(14, 14, 686, 506, 40), null, 14);
  // bridge: deck, stone arch underneath, two piers
  p.poly(rrect(70, 352, 630, 384, 8), "#8a5a3a", 9);
  g.beginPath(); g.moveTo(112, 470); g.quadraticCurveTo(350, 300, 588, 470);
  g.strokeStyle = INK; g.lineWidth = 16; g.lineCap = "round"; g.stroke();
  for (const x of [88, 612]) p.poly(rrect(x - 16, 384, x + 16, 470, 4), "#8a5a3a", 9);
  // four identical soldiers' legs mid-stride: same leg forward on every one = in step
  for (const x of [150, 278, 406, 534]) {
    p.poly(rrect(x - 30, 150, x + 30, 214, 14), "#357650", 9);                  // coat hem
    p.stroke([[x - 8, 210], [x + 34, 262], [x + 46, 338]], 15, INK);           // front leg
    p.stroke([[x + 6, 210], [x - 12, 274], [x - 36, 336]], 15, INK);           // back leg
    p.poly(rrect(x + 30, 330, x + 74, 350, 9), INK, 0);                          // boots point forward
    p.poly(rrect(x - 52, 328, x - 8, 348, 9), INK, 0);
  }
  // big red X
  for (const [a, b] of [[[96, 70], [604, 452]], [[604, 70], [96, 452]]]                                          ) {
    p.stroke([a, b], 58, "#ffffff");
    p.stroke([a, b], 42, RED);
  }
};

/** soft cartoon cloud on a 600 x 300 canvas */
export const fxCloud = (p     , seed        ) => {
  const blobs                             = [[150, 190, 80], [250, 150, 105], [360, 160, 95], [450, 195, 70], [300, 210, 90]];
  for (const [x, y, r] of blobs) p.ell(x + ((seed * 37) % 20) - 10, y, r, r * 0.8, "#ffffff", 0);
  p.ell(300, 235, 230, 40, "#ffffff", 0);
};

/** cast shadow on a 128 x 256 canvas: dark soft contact pool at the feet (y 205) and a softer tail that runs up the
 *  canvas = away from the sun, fading with distance; multiply colour (sRGB-encoded linear ratio), white = no change */
export const fxShadow = (p     , col        ) => {
  const g = p.g;
  g.fillStyle = WHITE; g.fillRect(0, 0, 128, 256);
  g.save(); g.filter = "blur(9px)";
  const lg = g.createLinearGradient(0, 205, 0, 22);
  lg.addColorStop(0, mix(col, WHITE, 0.08)); lg.addColorStop(0.55, mix(col, WHITE, 0.3)); lg.addColorStop(1, mix(col, WHITE, 0.85));
  g.fillStyle = lg;
  g.beginPath(); g.moveTo(40, 205); g.bezierCurveTo(36, 120, 46, 50, 64, 30); g.bezierCurveTo(82, 50, 92, 120, 88, 205); g.closePath(); g.fill();
  g.fillStyle = col; g.beginPath(); g.ellipse(64, 205, 30, 17, 0, 0, Math.PI * 2); g.fill();
  g.restore();
};

/** tight contact shadow right under the feet on a 128 x 128 canvas: dark core, short fall-off (multiply colour) */
export const fxContact = (p     , col        ) => {
  const g = p.g;
  g.fillStyle = WHITE; g.fillRect(0, 0, 128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, k] of [[0, 0], [0.32, 0.02], [0.5, 0.22], [0.66, 0.58], [0.82, 0.88], [1, 1]]         ) gr.addColorStop(r, mix(col, WHITE, k));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};

/** floating wooden plank, side-on, on a 320 x 110 canvas */
export const fxPlank = (p     ) => {
  p.poly(rrect(14, 30, 306, 78, 10), "#a8744a", 9);
  p.line([[40, 46], [150, 44], [270, 50]], "#7d5234", 4);
  p.line([[60, 62], [200, 64], [284, 60]], "#7d5234", 4);
  p.dot(36, 54, 5, INK); p.dot(284, 54, 5, INK);
};

/** floating marching drum (no text) on a 260 x 240 canvas: white shell, red hoops, ink zig-zag cord */
export const fxDrum = (p     ) => {
  p.poly(rrect(40, 70, 220, 190, 16), "#f1ece0", 9);
  p.poly(rrect(32, 58, 228, 86, 12), "#c9373a", 8);
  p.poly(rrect(32, 176, 228, 204, 12), "#c9373a", 8);
  p.line([[52, 88], [82, 172], [112, 88], [142, 172], [172, 88], [202, 172]], INK, 6);
  p.ell(130, 58, 98, 18, "#f7f3ea", 8);
};

/** soft ground contact blob on a 128 x 128 canvas, multiply colour (sRGB-encoded linear ratio) in the centre */
export const fxBlob = (p     , col        ) => {
  const g = p.g;
  g.fillStyle = WHITE; g.fillRect(0, 0, 128, 128);
  // soft contact shadow: flat core, then a long smooth (roughly gaussian) fall-off to white = no change
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, k] of [[0, 0], [0.5, 0.04], [0.64, 0.18], [0.76, 0.42], [0.87, 0.72], [0.95, 0.92], [1, 1]]         ) gr.addColorStop(r, mix(col, WHITE, k));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};
