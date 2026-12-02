# Original score generator of the merged skill. Everything musical is the cartoon-3d-short bridge score (its theme A,
# chord plan and voicings, the synthesized band of instruments.py, the arrangement devices: oom-pah tuba + after-beat
# horns, field-snare patterns and buzz rolls, the whistling column, the music-box waltz, the swung "tourist" version, the
# warm sway, the button hits, the band balance TARGET and the hall / yard reverbs). What is gone is the bridge short's
# fixed section map tied to its picture (flash cut, dead stop on "Then,", silence through the fall): the sections now come
# from the script's story beats (fact-story-shorts' sections_from), and the bed runs from the first sample to the last
# without a stop or a drop, as the measured reference beds do.
#
#   score(dur, sent=None, style="bed", bpm=None, seed=7) -> (stereo float64 (2, n) at dsp.SR = 48 kHz, info dict)
#
# Styles (STYLES): bed (default; the measured fact-story-shorts bed - minor key, about 115 BPM, dark and soft, constant
# level, never stops - played by the CAS band: warm pads, soft low brass, pizzicato pulse, a sparse vibraphone line,
# D minor), march (CAS march, Bb major, oom-pah, whistlers on the payoff), waltz (CAS music-box waltz, 3/4), swing (CAS
# lazy swung version: vibes, walking pizzicato bass, brushes), sway (CAS warm return: pads, soft low brass, vibes
# pendulum; slow). The level per section is set here (offsets from fact-story-shorts' section gains, halved for the bed
# so it stays level); the overall level against the voice is set by scripts/mix.py.
import numpy as np
from scipy import ndimage
from dsp import SR, ns, rng, pan, place, fades, dbg, make_ir, convolve_st, integrated, lp, hp
import instruments as I

F = I.m2f

# theme A: (bar, beat, length in quarters, midi) - whistle / fife register (CAS bridge score)
THEME = [
    (1, 0, 1, 82), (1, 1, .75, 82), (1, 1.75, .25, 84), (1, 2, 1, 86), (1, 3, 1, 82),
    (2, 0, 1, 77), (2, 1, .5, 79), (2, 1.5, .5, 81), (2, 2, 1, 82), (2, 3.5, .5, 77),
    (3, 0, .75, 79), (3, .75, .25, 81), (3, 1, .5, 82), (3, 1.5, .5, 79), (3, 2, 1, 87), (3, 3, .5, 86), (3, 3.5, .5, 84),
    (4, 0, 2, 84), (4, 3.5, .5, 77),
    (5, 0, 1, 82), (5, 1, .75, 82), (5, 1.75, .25, 84), (5, 2, 1, 86), (5, 3, 1, 89),
    (6, 0, .5, 87), (6, .5, .5, 86), (6, 1, .5, 84), (6, 1.5, .5, 82), (6, 2, 1, 81), (6, 3, .5, 82), (6, 3.5, .5, 84),
    (7, 0, .75, 86), (7, .75, .25, 84), (7, 1, .5, 82), (7, 1.5, .5, 81), (7, 2, 1, 79), (7, 3, 1, 84),
    (8, 0, 1, 82), (8, 1, .5, 77), (8, 1.5, .5, 74), (8, 2, 1, 70),
]
CHB = {1: ["Bb"] * 4, 2: ["F", "F", "Bb", "Bb"], 3: ["Cm", "Cm", "Eb", "Eb"], 4: ["F7"] * 4, 5: ["Bb"] * 4,
       6: ["Eb", "Eb", "F", "F"], 7: ["Gm", "Gm", "Cm", "F7"], 8: ["Bb"] * 4}
CH = {
    "Bb": dict(oom=(34, 41), pah=[53, 58, 62], hi=[58, 62, 65]),
    "F": dict(oom=(41, 36), pah=[53, 57, 60], hi=[57, 60, 65]),
    "F7": dict(oom=(41, 36), pah=[51, 57, 60], hi=[57, 60, 63]),
    "Cm": dict(oom=(36, 43), pah=[55, 60, 63], hi=[60, 63, 67]),
    "Eb": dict(oom=(39, 46), pah=[55, 58, 63], hi=[58, 63, 67]),
    "Gm": dict(oom=(43, 38), pah=[55, 58, 62], hi=[58, 62, 67]),
}
QUAL = {"Bb": (0, 4, 7), "F": (0, 4, 7), "F7": (0, 4, 7, 10), "Cm": (0, 3, 7), "Eb": (0, 4, 7), "Gm": (0, 3, 7)}
WALTZ = ["Bb", "Bb", "Eb", "F7", "Gm", "Cm", "F7", "Bb"]          # 8-bar 3/4 plan around the bridge waltz (Bb Bb Eb F7 Bb)
SN = {
    "light": [1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 2, 0, 1, 1],
    "march": [3, 0, 1, 1, 2, 0, 1, 0, 3, 0, 1, 1, 2, 0, 1, 0],
    "drive": [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1],
}
SENDS = [("whistle", 0.0), ("fife", 0.16), ("glock", 0.22), ("tuba", 0.10), ("pah", 0.18), ("snare", 0.13),
         ("cymbal", 0.16), ("stab", 0.16), ("timpani", 0.18), ("pad", 0.25), ("vibes", 0.26), ("musicbox", 0.26),
         ("pluck", 0.18), ("brush", 0.12), ("triangle", 0.25)]
TARGET = {  # relative balance inside the band (LU, measured on each track's own active span) - CAS values
    "whistle": 0.0, "fife": -3.0, "glock": -6.0, "tuba": -2.5, "pah": -7.5, "snare": -5.5, "cymbal": -11.0,
    "stab": -3.0, "timpani": -5.0, "pad": -3.5, "vibes": -2.0, "musicbox": -1.5, "pluck": -4.0, "brush": -13.0, "triangle": -15.0,
}
STYLES = {
    "bed": {"bpm": 115, "meter": 4, "what": "dark minor bed (the measured fact-story-shorts music: minor key, about 115 BPM, "
            "soft and low, level, never stops) played by the CAS band: warm pads, soft low brass, pizzicato pulse, a sparse "
            "vibraphone line, D minor"},
    "march": {"bpm": 116, "meter": 4, "what": "light comedic military march (the CAS bridge score): fife + glockenspiel theme, "
              "tuba oom-pah with after-beat horns, field snare, cymbal, a whistling column on the payoff, Bb major"},
    "waltz": {"bpm": 116, "meter": 3, "what": "music-box waltz (the CAS swing scene): pizzicato oom-pah-pah, music-box "
              "arpeggios, triangle, soft pad, 3/4, Bb major"},
    "swing": {"bpm": 116, "meter": 4, "what": "lazy swung version (the CAS tourists ending): laid-back vibraphone theme, "
              "walking pizzicato bass, brushes, vibes comping, Bb major"},
    "sway": {"bpm": 84, "meter": 4, "what": "warm sway (the CAS return after the fall): pads, soft low brass, vibraphone "
             "pendulum, music box on top, slow, Bb major"},
}
# story beat -> (section name, energy 0-4, drive, level offset dB against the whole bed); offsets are fact-story-shorts'
# section gains, so the bed moves about 2 dB over 2 s windows like the measured ones and never drops out
PLAN = [("intro", 1, False, 0.0), ("story", 2, False, 0.0), ("conflict", 3, False, 1.0), ("escalation", 3, True, 3.0),
        ("question", 0, False, -3.0), ("explainer", 1, False, 0.0), ("payoff", 4, False, 4.0), ("ending", 2, False, 1.0)]
OFFSET_SCALE = {"bed": 0.5}          # the bed moves half as much between sections: level from the first frame to the last
# band balance per style (LU against the loudest part); the bed keeps the pad on top and the bright voices low (dark, soft)
BALANCE = {"bed": {**TARGET, "pad": 0.0, "tuba": -9.0, "pluck": -6.0, "vibes": -8.0, "timpani": -9.0}}
WIDTH = {"bed": 0.5}                  # side-signal scale after the reverb: the measured beds are effectively mono


def plan(sent, dur, style=None):
    """[(start_s, name, energy, drive, gain_db)] from the script's beats (sentences.json 'beat' + 'start')"""
    sent = sent or []

    def first(beat, dflt):
        return next((s["start"] for s in sent if s.get("beat") == beat), dflt)
    t_conf, t_esc, t_q = first("conflict", dur * 0.28), first("escalation", dur * 0.42), first("question", dur * 0.62)
    t_exp, t_pay, t_end = first("explainer", dur * 0.66), first("payoff", dur * 0.82), first("ending", dur * 0.95)
    starts = [0.0, min(4.2, t_conf * 0.25), t_conf, t_esc, t_q, t_exp, t_pay, t_end]
    k = OFFSET_SCALE.get(style, 1.0)
    return sorted([(float(t),) + p[:3] + (p[3] * k,) for t, p in zip(starts, PLAN)], key=lambda s: s[0])


class Band:
    def __init__(self, n):
        self.n = n
        self.tr = {}
        self.send = {}
        for name, send in SENDS:
            self.track(name, send)

    def track(self, name, send=0.15):
        if name not in self.tr:
            self.tr[name] = np.zeros((2, self.n))
            self.send[name] = send
        return self.tr[name]

    def add(self, name, x, t, p=0.0, g=1.0):
        place(self.track(name), pan(x, p) if np.ndim(x) == 1 else x, t, g)


class Ctx:
    """the score's random source and grid"""
    def __init__(self, seed, bpm, meter, t_fin):
        self.R = rng(1831 + 7919 * int(seed))
        self.seed = int(seed)
        self.Q = 60.0 / bpm
        self.meter = meter
        self.bar = meter * self.Q
        self.t_fin = t_fin

    def r(self):
        return rng(int(self.R.integers(1 << 30)))

    def ok(self, t):
        """notes start only before the final button"""
        return t < self.t_fin - 0.02


def swingb(b):
    fl = np.floor(b)
    fr_ = b - fl
    return fl + (2 / 3 if fr_ in (0.5, 0.75) else (1 / 3 if fr_ == 0.25 else fr_))


def theme_bar(pb, t0, Q, swing=False, late=0.0, transpose=0):
    """theme A notes of phrase bar pb (1-8) starting at t0: [(t, dur, midi)]"""
    return [(t0 + (swingb(beat) if swing else beat) * Q + late, d * Q, m + transpose) for (b, beat, d, m) in THEME if b == pb]


def root_in(c, lo=41, hi=52):
    m = CH[c]["oom"][0]
    while m < lo:
        m += 12
    while m > hi:
        m -= 12
    return m


# ---------------------------------------------------------------- CAS devices (from the bridge score)
def oompah(b, c, t_bar, chords, vel=0.6, every=True, pah_vel=0.4, bounce=False, pah=True):
    """tuba on the beats (root/fifth alternating) + after-beat horns on the &s; bounce = octave eighths"""
    Q = c.Q
    for beat in range(4):
        ch = CH[chords[beat]]
        t = t_bar + beat * Q
        if not c.ok(t):
            return
        if bounce:
            lo = ch["oom"][0] if ch["oom"][0] >= 36 else ch["oom"][0] + 12
            b.add("tuba", I.brass(F(lo), 0.2, vel, c.r(), "tuba", scoop=-30), t, -0.1)
            if c.ok(t + Q / 2):
                b.add("tuba", I.brass(F(lo + 12), 0.16, vel * 0.85, c.r(), "tuba", scoop=-45), t + Q / 2, -0.1)
        elif every or beat in (0, 2):
            m = ch["oom"][beat % 2] if every else ch["oom"][0 if beat == 0 else 1]
            b.add("tuba", I.brass(F(m), 0.3, vel * (1.0 if beat in (0, 2) else 0.88), c.r(), "tuba"), t, -0.1)
        if pah:
            if every:
                if c.ok(t + Q / 2):
                    for k, m in enumerate(ch["pah"]):
                        b.add("pah", I.brass(F(m), 0.15, pah_vel, c.r(), "horn", scoop=-12), t + Q / 2 + 0.004 * k, 0.32 - 0.12 * k)
            elif beat in (1, 3):
                for k, m in enumerate(ch["pah"]):
                    b.add("pah", I.brass(F(m), 0.17, pah_vel, c.r(), "horn", scoop=-12), t + 0.004 * k, 0.32 - 0.12 * k)


def snare_bar(b, c, t_bar, pat, vel, steps=range(16), cres=0.0):
    for s in steps:
        v = SN[pat][s]
        t = t_bar + s * c.Q / 4
        if not v or not c.ok(t):
            continue
        vv = vel * (1 + cres * s / 16) * {1: 0.5, 2: 0.9, 3: 0.95}[v] * c.R.uniform(0.93, 1.05)
        if v == 3:
            b.add("snare", I.snare(vv * 0.4, c.r()), t - 0.026, 0.05)
        b.add("snare", I.snare(vv, c.r()), t + c.R.normal(0, 0.002), 0.05)


def roll(b, c, t0, t1, v0, v1, accent=None, at=None):
    for t, v in I.snare_roll(t0, t1, v0, v1, c.r()):
        if c.ok(t):
            b.add("snare", I.snare(v, c.r(), dur=0.14, buzz=True), t, 0.05)
    if accent:
        at = t1 if at is None else at
        if c.ok(at):
            b.add("snare", I.snare(accent * 0.4, c.r()), at - 0.026, 0.05)
            b.add("snare", I.snare(accent, c.r()), at, 0.05)


def melody(b, c, name, notes, vel, transpose=0, fn="glock", p=0.0, gate=0.9):
    for (t, d, m) in notes:
        if not c.ok(t):
            continue
        m = m + transpose
        if fn == "glock":
            x = I.glock(F(m), vel * c.R.uniform(0.92, 1.05), c.r())
        elif fn == "fife":
            x = I.fife(F(m), d * gate, vel * c.R.uniform(0.94, 1.04), c.r())
        elif fn == "vibes":
            x = I.vibes(F(m), vel * c.R.uniform(0.92, 1.05), c.r(), dur=max(1.2, d + 0.8), damp=d + 0.35)
        else:
            x = I.musicbox(F(m), vel * c.R.uniform(0.92, 1.05), c.r())
        b.add(name, x, t, p)


def chorus(b, c, name, notes, voices, seed, spread=0.75, vel=1.0, solo_gain=1.0):
    """several people whistling the same tune: own detune, timing, vibrato, breath and place in the group (CAS)"""
    notes = [n for n in notes if c.ok(n[0])]
    if not notes:
        return
    rr = rng(seed)
    for v in range(voices):
        rv = rng(seed * 101 + v)
        nv = [(t, d, m, vel * rv.uniform(0.85, 1.0)) for (t, d, m) in notes]
        t0, y = I.whistle(nv, rv, detune=rv.uniform(-11, 11) if v else 0.0, jit=0.010, lag=rv.uniform(0, 0.022) if v else 0.0,
                          vib_rate=rv.uniform(5.0, 6.6), vib_depth=rv.uniform(10, 22), breath=rv.uniform(0.04, 0.07))
        g = (solo_gain if v == 0 else rv.uniform(0.45, 0.8))
        p = 0.0 if v == 0 else spread * rr.uniform(-1, 1)
        if v:  # the rest of the group is further away: a little duller
            y = lp(y, rv.uniform(5000, 9000), 1)
        b.add(name, y, t0, p, g)


def chord_groups(chords, t0, Q):
    """[(chord, start, dur)] for runs of equal chords in a bar's per-beat list"""
    out = []
    for j, ch in enumerate(chords):
        if out and out[-1][0] == ch:
            out[-1][2] += Q
        else:
            out.append([ch, t0 + j * Q, Q])
    return [tuple(g) for g in out]


# ---------------------------------------------------------------- arrangements, one bar at a time
def bar_march(b, c, k, t0, sec, nxt, first, last, whistle_notes):
    _, name, e, drive, _g = sec
    pb = k % 8 + 1
    chords = CHB[pb]
    Q, bar = c.Q, c.bar
    if e == 0:                       # held breath under the question: pad + soft low brass, the band keeps time softly
        for ch, ts, d in chord_groups(chords, t0, Q):
            if c.ok(ts):
                b.add("pad", I.pad([F(m) for m in CH[ch]["hi"]], d, 0.5, c.r(), att=0.25, rel=0.6), ts, 0.0)
                b.add("tuba", I.brass(F(CH[ch]["oom"][0] + (12 if CH[ch]["oom"][0] < 40 else 0)), d - 0.05, 0.32, c.r(), "soft", scoop=-8), ts + 0.05, -0.1)
        snare_bar(b, c, t0, "light", 0.22, steps=range(0, 16, 4))
    else:
        mel = theme_bar(pb, t0, Q)
        gv, fv = {1: (0.36, 0.42), 2: (0.45, 0.5), 3: (0.5, 0.58), 4: (0.5, 0.6)}[e]
        melody(b, c, "glock", mel, gv, 12, "glock", -0.35)
        melody(b, c, "fife", mel, fv, 0, "fife", 0.25)
        if e == 1:
            oompah(b, c, t0, chords, 0.5, False, 0.34)
            snare_bar(b, c, t0, "light", 0.36)
        elif e == 2:
            oompah(b, c, t0, chords, 0.58, True, 0.4)
            snare_bar(b, c, t0, "march", 0.5)
        else:
            oompah(b, c, t0, chords, 0.64 if e == 3 else 0.68, True, 0.44, bounce=drive)
            if drive:
                snare_bar(b, c, t0, "march", 0.58, steps=range(8))
                snare_bar(b, c, t0, "drive", 0.52, steps=range(8, 16), cres=0.4)
            else:
                snare_bar(b, c, t0, "march", 0.58 if e == 3 else 0.62)
        if e == 4:
            whistle_notes.extend(mel)
    if first and e >= 3 and c.ok(t0):
        b.add("cymbal", I.cymbal(0.42, c.r()), t0, 0.0)
    if last and nxt is not None and nxt[2] > e and nxt[2] >= 2:      # fill into a bigger section
        roll(b, c, t0 + bar - 0.5 * bar / 2, t0 + bar - 0.04, 0.2, 0.55, accent=0.6, at=t0 + bar)


def bar_waltz(b, c, k, t0, sec, nxt, first, last, whistle_notes):
    _, name, e, drive, _g = sec
    pb = k % 8
    ch = WALTZ[pb]
    Q, bar = c.Q, c.bar
    if not c.ok(t0):
        return
    hi = CH[ch]["hi"]
    b.add("pad", I.pad([F(m) for m in hi], bar, 0.32 if e < 3 else 0.38, c.r(), att=0.3, rel=0.4), t0, 0.0)
    bass = root_in(ch, 39, 50)
    b.add("pluck", I.pluck(F(bass), 0.8, c.r(), dur=1.0), t0, -0.05)
    if e >= 1:
        for j in (1, 2):
            if c.ok(t0 + j * Q):
                for mm in hi[1:]:
                    b.add("pluck", I.pluck(F(mm), 0.4, c.r(), dur=0.5, bright=0.6), t0 + j * Q, 0.25)
    if e >= 2:
        tones = sorted(set(m + 24 for m in hi)) + [hi[0] + 36]
        pat = [(0, 1, 2), (1, 2, 3), (3, 2, 1), (2, None, None)][pb % 4]
        for j, ix in enumerate(pat):
            if ix is not None and c.ok(t0 + j * Q):
                b.add("musicbox", I.musicbox(F(tones[ix]), 0.62, c.r()), t0 + j * Q, 0.2)
                if e >= 4:
                    b.add("glock", I.glock(F(tones[ix] - 12), 0.25, c.r(), dur=0.9), t0 + j * Q, -0.3)
    if e >= 3:
        b.add("triangle", I.triangle(0.35, c.r()), t0, 0.35)
    elif e == 0 and pb % 2 == 0:
        b.add("triangle", I.triangle(0.2, c.r()), t0, 0.35)
    if last and nxt is not None and nxt[2] > e:                       # "higher and higher": music-box run into the next section
        for j, m in enumerate([98, 101, 106]):
            tm = t0 + bar - 0.39 + 0.13 * j
            if c.ok(tm):
                b.add("musicbox", I.musicbox(F(m), 0.5 + 0.08 * j, c.r()), tm, 0.2)


def bar_swing(b, c, k, t0, sec, nxt, first, last, whistle_notes):
    _, name, e, drive, _g = sec
    pb = k % 8 + 1
    chords = CHB[pb]
    Q = c.Q
    nxt_ch = CHB[(k + 1) % 8 + 1][0]
    for j in range(4):                                                 # walking pizzicato bass, one note per beat
        t = t0 + j * Q
        if not c.ok(t):
            break
        ch = chords[j]
        r0 = root_in(ch, 41, 52)
        q = QUAL[ch]
        if j == 3:
            nr = root_in(chords[j + 1] if j + 1 < 4 else nxt_ch, 41, 52)
            m = nr - 1 if (k + j) % 2 == 0 else nr + 2
        else:
            m = r0 + (0, q[1], q[2])[j]
        b.add("pluck", I.pluck(F(m), 0.85, c.r(), dur=0.9), t, -0.05)
        if e >= 1:                                                     # brushes: swish on the beat, tap on the swung &
            b.add("brush", I.brush(0.55 if j % 2 else 0.35, c.r(), dur=0.42, swish=True), t - 0.05, 0.1)
            if c.ok(t + Q * 2 / 3):
                b.add("brush", I.brush(0.35, c.r()), t + Q * 2 / 3, 0.15)
        if e >= 1 and j in (1, 3):                                     # vibes comping on 2 and 4
            for mm in CH[ch]["hi"]:
                b.add("vibes", I.vibes(F(mm), 0.22, c.r(), dur=0.9, damp=0.3, trem_depth=0.2), t + 0.02, 0.3)
    if e >= 2:
        mel = theme_bar(pb, t0, Q, swing=True, late=0.025)
        melody(b, c, "vibes", mel, 0.5 if e == 2 else 0.6, 0, "vibes", -0.25)
        if e >= 3:
            melody(b, c, "glock", mel, 0.22, 12, "glock", -0.35)
        if e == 4:
            whistle_notes.extend(mel)
    if first and e >= 3 and c.ok(t0):
        b.add("cymbal", I.cymbal(0.25, c.r(), dur=1.2), t0, 0.0)


def bar_sway(b, c, k, t0, sec, nxt, first, last, whistle_notes):
    _, name, e, drive, _g = sec
    pb = k % 8 + 1
    chords = CHB[pb]
    Q = c.Q
    trem = lambda ts: (lambda t: 1 + 0.1 * np.sin(2 * np.pi * (1.0 / (2 * Q)) * (t + ts)))
    for ch, ts, d in chord_groups(chords, t0, Q):
        if not c.ok(ts):
            continue
        ms = [CH[ch]["oom"][0] + 12] + CH[ch]["hi"]
        b.add("pad", I.pad([F(m) for m in ms], d, 0.55, c.r(), att=0.25, rel=0.6, trem=trem(ts)), ts, 0.0)
        if e >= 1:
            lo = CH[ch]["oom"][0]
            b.add("tuba", I.brass(F(lo + 12 if lo < 40 else lo), d - 0.05, 0.32, c.r(), "soft", scoop=-8), ts + 0.05, -0.1)
    if e >= 2:                                                          # vibes pendulum on the half bars, the theme's note
        mel = theme_bar(pb, t0, Q)
        for j in (0, 2):
            t = t0 + j * Q
            if not c.ok(t):
                continue
            on = [m for (tn, d, m) in mel if tn <= t + 1e-6 < tn + d + 1e-6]
            m = on[-1] if on else CH[chords[j]]["hi"][-1] + 12
            b.add("vibes", I.vibes(F(m), 0.5, c.r(), dur=1.4, damp=0.7 * 2 * Q / 1.43, trem_depth=0.12), t, -0.25)
            if e >= 3:
                b.add("musicbox", I.musicbox(F(m + 12), 0.35, c.r()), t, 0.2)
        if e == 4:
            whistle_notes.extend(mel)
    if first and e >= 3 and c.ok(t0):
        b.add("triangle", I.triangle(0.3, c.r()), t0, 0.35)


# bed: one chord per bar, an 8-bar loop i - VI - iv - V - i - III - iv - V in D minor (the lead's plan)
BED_PLAN = ["Dm", "Bb", "Gm", "A", "Dm", "F", "Gm", "A"]
BED_CH = {
    "Dm": dict(oom=(38, 45), hi=[57, 62, 65]),
    "Bb": dict(oom=(34, 41), hi=[58, 62, 65]),
    "Gm": dict(oom=(43, 38), hi=[55, 58, 62]),
    "A": dict(oom=(45, 40), hi=[57, 61, 64]),
    "F": dict(oom=(41, 36), hi=[57, 60, 65]),
}
# pad voicing (the chord an octave above `hi`, A4 - F5 on D minor) and roll-off: with the soft brass and the pizzicato in
# the low register this lands the bed's spectral centroid near the measured 560 Hz (seed 7, 63 s: see .dev/py/PROGRESS.md)
BED_PAD_SHIFT = 12
BED_WARM = 2200.0


def bar_bed(b, c, k, t0, sec, nxt, first, last, whistle_notes):
    """the bed: a warm pad on every bar (never a gap), soft low brass on the root, a pizzicato pulse on the beats,
    a sparse vibraphone line on 2 and 4 in the busier sections, a soft timpani note where the payoff starts"""
    _, name, e, drive, _g = sec
    ch = BED_CH[BED_PLAN[k % 8]]
    Q, bar = c.Q, c.bar
    lo = ch["oom"][0]
    if c.ok(t0):
        ms = [m + BED_PAD_SHIFT for m in ch["hi"]]                    # the chord, softly rolled off
        b.add("pad", I.pad([F(m) for m in ms], bar, 0.5 if e < 3 else 0.56, c.r(), att=0.35, rel=0.7, warm=BED_WARM), t0, 0.0)
        if e >= 1:                                                     # soft low brass holding the root
            b.add("tuba", I.brass(F(lo if lo >= 36 else lo + 12), bar - 0.08, 0.28 + 0.04 * e, c.r(), "soft", scoop=-6), t0 + 0.04, -0.1)
    if e >= 1:                                                         # pizzicato pulse: root on 1 and 3, fifth on 2 and 4
        beats = range(4) if (e >= 2 or drive) else (0, 2)
        for j in beats:
            t = t0 + j * Q
            if c.ok(t):
                strong = j % 2 == 0
                m = lo + 12 if strong else ch["oom"][1] + 12
                vel = (0.42 + 0.05 * e) * (1.0 if strong else 0.72) * c.R.uniform(0.94, 1.04)
                b.add("pluck", I.pluck(F(m), vel, c.r(), dur=0.5, bright=0.22), t + c.R.normal(0, 0.003), -0.15)
    if e >= 3:                                                         # sparse vibraphone line: chord tones on 2 and 4
        for j, m in ((1, ch["hi"][1] + 12), (3, ch["hi"][2] + 12 if k % 2 else ch["hi"][0] + 12)):
            t = t0 + j * Q
            if c.ok(t):
                b.add("vibes", I.vibes(F(m), 0.32 * c.R.uniform(0.92, 1.04), c.r(), dur=1.2, damp=0.8, trem_depth=0.1), t, 0.25)
    if first and e >= 4 and c.ok(t0):                                  # a soft timpani note on the payoff
        b.add("timpani", I.timpani(F(lo if lo >= 36 else lo + 12), 0.45, c.r(), dur=1.6), t0, 0.0)


BAR = {"bed": bar_bed, "march": bar_march, "waltz": bar_waltz, "swing": bar_swing, "sway": bar_sway}
WHISTLERS = {"bed": 0, "march": 7, "waltz": 0, "swing": 5, "sway": 4}


def button(b, c, style, t, n):
    """the final hit on the last beat, then the tonic rings to the end of the file (the bed never stops early)"""
    ring = max(0.3, n / SR - t)
    if style == "bed":                                                 # D minor tonic: pad, low pizzicato, one vibes note
        b.add("pad", I.pad([F(m) for m in (50, 69, 74, 77)], ring, 0.32, c.r(), att=0.08, rel=0.3, warm=BED_WARM), t, 0.0)
        b.add("pluck", I.pluck(F(38), 0.8, c.r(), dur=0.9, bright=0.2), t, -0.05)
        b.add("vibes", I.vibes(F(74), 0.3, c.r(), dur=max(0.6, ring), damp=None, trem_depth=0.1), t, 0.2)
        return
    b.add("pad", I.pad([F(m) for m in (46, 58, 62, 65)], ring, 0.3, c.r(), att=0.08, rel=0.3), t, 0.0)
    if style == "march":
        for m in [46, 53, 58, 62, 65]:
            b.add("stab", I.brass(F(m), 0.2, 0.8, c.r(), "stab", scoop=-15), t, (m - 56) / 20)
        b.add("tuba", I.brass(F(34), 0.25, 0.8, c.r(), "tuba"), t, -0.1)
        b.add("glock", I.glock(F(94), 0.6, c.r()), t, -0.35)
        b.add("cymbal", I.cymbal(0.4, c.r(), dur=1.2), t, 0.0)
    elif style == "waltz":
        b.add("pluck", I.pluck(F(46), 0.95, c.r(), dur=1.0), t, -0.05)
        for j, m in enumerate([82, 86, 89, 94]):
            b.add("musicbox", I.musicbox(F(m), 0.6, c.r()), t + 0.06 * j, 0.2)
        b.add("triangle", I.triangle(0.35, c.r()), t, 0.35)
    elif style == "swing":
        for mm in [58, 62, 65, 70]:
            b.add("vibes", I.vibes(F(mm), 0.32, c.r(), dur=max(0.6, ring), damp=None, trem_depth=0.3), t, 0.2)
        b.add("pluck", I.pluck(F(34), 0.95, c.r(), dur=0.6), t, -0.05)
        b.add("triangle", I.triangle(0.25, c.r(), dur=0.5), t, 0.3)
    else:
        for mm in [70, 74, 77]:
            b.add("vibes", I.vibes(F(mm), 0.4, c.r(), dur=max(0.6, ring), damp=None, trem_depth=0.12), t, -0.2)
        b.add("triangle", I.triangle(0.25, c.r()), t, 0.35)


def render_band(b, ref=-20.0, target=None):
    """CAS band render: every track to its TARGET balance (or a style's BALANCE), hall reverb on the sends, yard reverb
    on the whistlers"""
    target = target or TARGET
    hall = make_ir(1.5, 7, pre=0.018, hf=1.4)
    yard = make_ir(0.9, 8, pre=0.008, hf=1.8, early=[(0.11, 0.5, -0.4), (0.19, 0.35, 0.5)])
    dry = np.zeros((2, b.n))
    wet_hall = np.zeros((2, b.n))
    wet_yard = np.zeros((2, b.n))
    levels = {}
    for k, x in b.tr.items():
        if not np.any(x):
            continue
        L = integrated(x)
        if not np.isfinite(L):
            continue
        g = dbg(ref + target.get(k, -6) - L)
        levels[k] = (round(float(L), 1), round(ref + target.get(k, -6), 1))
        x = x * g
        dry += x
        if k == "whistle":
            wet_yard += 0.16 * x
        else:
            wet_hall += b.send[k] * x
    out = dry + 0.7 * convolve_st(wet_hall.mean(0), hall) + 0.8 * convolve_st(wet_yard.mean(0), yard)
    return hp(out, 30, 2), levels


def score(dur, sent=None, style="bed", bpm=None, seed=7):
    """the whole bed: stereo (2, ns(dur)) at 48 kHz, and an info dict (style, bpm, meter, sections, button time)"""
    if style not in STYLES:
        raise ValueError(f"unknown music style {style!r}; one of {', '.join(STYLES)}")
    S = STYLES[style]
    bpm = float(bpm or S["bpm"])
    meter = S["meter"]
    n = ns(dur)
    Q = 60.0 / bpm
    bar = meter * Q
    t_fin = max(0.0, np.floor((dur - 0.9) / Q) * Q)                 # last beat with ~1 s left: the button
    c = Ctx(seed, bpm, meter, t_fin)
    secs = plan(sent, dur, style)
    nb = int(np.ceil(dur / bar)) + 1
    sb = [int(round(s[0] / bar)) for s in secs]                       # each section starts on the nearest bar line
    owner = []
    for k in range(nb):
        cand = [i for i in range(len(secs)) if sb[i] <= k]
        owner.append(cand[-1] if cand else 0)
    b = Band(n)
    fn = BAR[style]
    runs = []                                                         # (section index, first bar, last bar)
    for k in range(nb):
        if not runs or runs[-1][0] != owner[k]:
            runs.append([owner[k], k, k])
        else:
            runs[-1][2] = k
    for ri, (si, ka, kb) in enumerate(runs):
        sec = secs[si]
        nxt = secs[runs[ri + 1][0]] if ri + 1 < len(runs) else None
        wn = []
        for k in range(ka, kb + 1):
            t0 = k * bar
            if t0 >= dur:
                break
            fn(b, c, k, t0, sec, nxt, k == ka, k == kb, wn)
        if wn and WHISTLERS[style]:
            chorus(b, c, "whistle", sorted(wn), WHISTLERS[style], 11 + 97 * c.seed + ri, spread=0.8, vel=0.9 if style == "march" else 0.75,
                   solo_gain=1.0)
    button(b, c, style, t_fin, n)
    out, levels = render_band(b, target=BALANCE.get(style))
    # level per section: fact-story-shorts offsets against the whole bed, switched on the bar lines, smoothed 0.4 s
    L_all = integrated(out)
    curve = np.zeros(n)
    info_secs = []
    for ri, (si, ka, kb) in enumerate(runs):
        a, z = min(n, ns(ka * bar)), min(n, ns((kb + 1) * bar))
        if z <= a:
            continue
        Ls = integrated(out[:, a:z]) if z - a >= ns(1.0) else np.nan
        g = float(np.clip(L_all + secs[si][4] - Ls, -8, 8)) if np.isfinite(Ls) and np.isfinite(L_all) else None
        info_secs.append({"name": secs[si][1], "start_s": round(a / SR, 3), "end_s": round(z / SR, 3), "energy": secs[si][2],
                          "offset_db": secs[si][4], "gain_db": None if g is None else round(g, 2)})
    gains = [s["gain_db"] for s in info_secs]
    for i, s in enumerate(info_secs):                                 # too short to measure: the neighbour's gain
        if gains[i] is None:
            gains[i] = next((g for g in gains[i + 1:] + gains[:i][::-1] if g is not None), 0.0)
            s["gain_db"] = round(gains[i], 2)
        curve[ns(s["start_s"]): ns(s["end_s"])] = gains[i]
    curve = ndimage.uniform_filter1d(curve, ns(0.4), mode="nearest")
    out = out * dbg(curve)[None, :]
    if style in WIDTH:
        mid, side = (out[0] + out[1]) / 2, (out[0] - out[1]) / 2 * WIDTH[style]
        out = np.stack([mid + side, mid - side])
    out = fades(out, 0.0, 0.03)
    info = {"style": style, "what": S["what"], "bpm": round(bpm, 2), "meter": meter, "bar_s": round(bar, 4),
            "button_s": round(t_fin, 3), "sections": info_secs, "track_levels": levels}
    return out, info
