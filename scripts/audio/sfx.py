# Sound effects of the merged skill, all synthesized by the CAS generators (sfx_gen.py, instruments.py: own numpy
# synthesis, nothing to license). The bridge short's fixed cue table and picture timeline are gone: cues come from the
# project's timeline.json (the storyboard's tk.sfx / tk.ambience calls, RICK's contract), and every cue type is played
# by the CAS generator that matches it (MAPPING below; scripts/mix.py prints the same table in its header and writes
# it into mix_report.json). The composite CAS sounds of the bridge short (crowd murmur and cheer, oofs and groans,
# splash cloud, debris, bolt bounces, flash swell, day / golden ambience) are kept as generic generators.
#
# Everything here runs at the CAS rate, dsp.SR = 48 kHz. render() returns a stereo stem at that rate; scripts/mix.py
# resamples it to 44.1 kHz. Each cue's level is set by the caller (scripts/mix.py matches every sound to the 50 ms RMS
# peak that fact-story-shorts' own synthesis of the same cue had - the loudness for beds - so a storyboard's gain values
# keep their meaning).
#
#   generate(cue, rng) -> (mono or stereo signal, anchor s) | None     spatial(x, pan) -> stereo
#   render([(cue, stereo, start_s, reverb_send)], dur) -> stereo stem    dist_fx(metres) -> (gain dB, low-pass Hz, send)
#   render_one(stereo, start_s, send) -> (first sample, snippet): one item of render(), summable (mix.py's density rule)
#   train_parts(cue, rng) / train_from_parts(cue, parts, m) / train_hits(cue): a repeat's hits, every m-th kept
#   GEN / MAPPING / BEDS / TRAINS: the cue-type table
import numpy as np
from dsp import (SR, ns, tt, rng, lp, hp, bp, shelf, pan, st, place, fades, widen, make_ir, convolve_st, colored,
                 smooth_noise, modal)
import instruments as I
import sfx_gen as G


# ================================================================ CAS composites (from the bridge short, made generic)
def amb_day(dur, r, river=0.5, flags=0.25):
    """daytime valley air: breeze, a river below, sparrows, flags (stereo)"""
    n = ns(dur)
    x = G.breeze(dur, r, 1.0, 0.15, 850)
    rv = bp(colored(n, r, 0.8), 180, 1800, 1) * river * (0.8 + 0.2 * smooth_noise(n, r, 0.3))
    x += st(rv)
    x += pan(G.bird_chirps(dur, r, 0.45, "sparrow") * 0.08, 0.5)
    x += pan(G.bird_chirps(dur, r, 0.3, "sparrow") * 0.05, -0.6)
    if flags:
        x += pan(G.flag_flutter(dur, r) * flags, 0.3)
    return fades(x, 0.4, 0.6)


def golden(dur, r):
    """golden-hour calm: soft breeze, blackbird phrases, faint crickets, distant river (stereo)"""
    n = ns(dur)
    x = G.breeze(dur, r, 0.7, 0.1, 650)
    x += st(lp(bp(colored(n, r, 0.8), 150, 1400, 1), 1200) * 0.35)
    x += pan(G.bird_chirps(dur, r, 0.35, "blackbird") * 0.06, -0.5)
    x += pan(G.bird_chirps(dur, r, 0.25, "blackbird") * 0.04, 0.6)
    x += widen(G.crickets(dur, r, 3) * 0.008, r, 9, 1.0)
    return x


def flash(r):
    """reverse swell into a white flash + soft low whoomp; returns (stereo, time of the peak)"""
    dur = 0.75
    y = G.whoosh(dur, r, 0.33, 500, 4200, 0.9, 0.09, 0.4)
    t = tt(dur)
    boom = np.where(t > 0.33, np.exp(-(t - 0.33) / 0.12) * np.sin(2 * np.pi * 62 * (t - 0.33)), 0) * 0.8
    return widen(y + boom, r, 12, 0.9), 0.33


def murmur(dur, r, voices=22, early=False):
    """townsfolk murmur: `voices` people talking at once, a few early hurrahs (stereo)"""
    n = ns(dur)
    out = np.zeros((2, n))
    for v in range(voices):
        kind = r.uniform()
        base, scale = ((r.uniform(95, 140), r.uniform(0.95, 1.05)) if kind < 0.45 else
                       (r.uniform(175, 235), r.uniform(1.12, 1.2)) if kind < 0.85 else (r.uniform(260, 330), r.uniform(1.25, 1.35)))
        y = G.babble(dur, r, base, scale, r.uniform(3.6, 4.8), r.uniform(0.55, 0.8), fmax=3400)
        y = lp(y, r.uniform(2200, 3600), 1) * r.uniform(0.3, 1.0)
        out += pan(y, r.uniform(-0.85, 0.85))
    if early:
        for k in range(4):
            h = G.hurrah(r, r.uniform(110, 230), r.uniform(1.0, 1.18))
            place(out, pan(lp(h, 3000, 1) * 0.5, r.uniform(-0.8, 0.8)), r.uniform(0.2, 1.6))
    return fades(out, 0.25, 0.8)


def cheer(dur, r):
    """crowd cheer: hurrahs, kids, applause swell (stereo)"""
    n = ns(dur)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for v in range(26):
        kid = v % 6 == 5
        base = r.uniform(270, 340) if kid else (r.uniform(105, 160) if v % 2 else r.uniform(180, 250))
        scale = 1.3 if kid else (1.0 if v % 2 else 1.15)
        for rep in range(1 + int(r.uniform() < 0.4)):
            h = G.hurrah(r, base * r.uniform(0.97, 1.05), scale, kid)
            tm = r.uniform(0.25, 1.1) + rep * r.uniform(0.75, 1.0)
            place(out, pan(lp(h, 4000, 1) * r.uniform(0.35, 1.0), r.uniform(-0.9, 0.9)), tm)
    env = np.interp(t, [0, 0.4 * dur / 3.4, 1.0 * dur / 3.4, 1.9 * dur / 3.4, dur], [0.0, 0.5, 1.0, 0.75, 0.0])
    out += G.applause(dur, r, 40, env) * 0.9
    return fades(out, 0.05, 0.5)


def bounces(r):
    """a small metal part landing: tink, tink-tink"""
    y = np.zeros(ns(0.6))
    for k, (tm, a) in enumerate([(0.0, 1.0), (0.11, 0.45), (0.19, 0.25), (0.24, 0.12)]):
        c = G.clink(r, r.uniform(2600, 3400), 0.12) * a
        y[ns(tm): ns(tm) + len(c)] += c[: len(y) - ns(tm)]
    return y


def scuffle(r):
    """a group stopping dead: boots scuff and shuffle (stereo)"""
    y = np.zeros((2, ns(0.6)))
    for k in range(18):
        s = G.stroll_step(r, r.uniform(0.6, 1.2)) * r.uniform(0.3, 1.0)
        place(y, pan(s, r.uniform(-0.6, 0.6)), r.uniform(0, 0.3))
    return y


def whoas(r):
    """a crowd's 'whoa!' (stereo)"""
    out = np.zeros((2, ns(0.75)))
    for v in range(9):
        w = G.whoa(r, dur=r.uniform(0.35, 0.5))
        place(out, pan(w * r.uniform(0.4, 1.0), r.uniform(-0.8, 0.8)), r.uniform(0.0, 0.18))
    return out


def splashes(r):
    """a whole group hitting the water: six big splashes along a line (stereo)"""
    out = np.zeros((2, ns(2.8)))
    for k, (p, g, dt) in enumerate([(0.0, 1.0, 0.0), (-0.55, 0.75, 0.025), (0.5, 0.7, 0.04), (-0.3, 0.55, 0.06), (0.35, 0.5, 0.075), (0.75, 0.35, 0.09)]):
        s = G.splash_big(r)
        if k:
            s = lp(s, 9000, 1)
        place(out, pan(s * g, p), dt)
    return out


def oofs(r):
    """a dozen men landing hard: 'oof' / 'ugh' / 'oh' / 'ow' (stereo)"""
    out = np.zeros((2, ns(0.9)))
    kinds = ["oof", "oof", "ugh", "oh", "oof", "ow", "ugh", "oof", "oh", "oof", "ugh", "ow"]
    for v, k in enumerate(kinds):
        o = G.oof(r, k)
        tm = abs(r.normal(0.06, 0.08)) + (0.0 if v < 5 else 0.1)
        place(out, pan(o * r.uniform(0.45, 1.0), r.uniform(-0.85, 0.85)), min(tm, 0.45))
    return out


def groans(r, parts=((0.0, "ugh", 1.0), (0.09, "ow", 0.7), (0.2, "ugh", 0.5))):
    """hurt people groaning: [(time, 'ugh' | 'ow' | 'oof' | 'oh', gain)] (stereo)"""
    out = np.zeros((2, ns(0.9)))
    for tm, kd, g in parts:
        o = G.oof(r, kd, base=r.uniform(90, 125), scale=r.uniform(0.95, 1.05))
        place(out, pan(o * g, r.uniform(-0.6, 0.6)), tm)
    return out


def debris(r):
    """planks and kit clattering into shallow water (stereo)"""
    out = np.zeros((2, ns(1.2)))
    for k in range(7):
        knock = modal(0.3, [(r.uniform(180, 320), 1.0, 0.04), (r.uniform(450, 900), 0.6, 0.02), (r.uniform(1200, 2400), 0.3, 0.01)], r)
        sp = G.bubbles(0.3, r, 120, 400, 2200, (0.005, 0.02), np.exp(-tt(0.3) / 0.08)) * 0.5
        place(out, pan((knock + sp) * r.uniform(0.3, 1.0), r.uniform(-0.8, 0.8)), r.uniform(0, 0.8))
    return out


def dist_fx(d):
    """camera distance (m) -> (gain dB, low-pass Hz, reverb send), the rule the bridge short used for every column sound"""
    d = max(d, 3.5)
    g = -14.0 * np.log10(d / 3.5)
    lpf = float(np.clip(17000 * (3.5 / d) ** 0.55, 1800, 17000))
    send = 0.06 + 0.45 * float(np.clip(np.log(d / 3.5) / np.log(25), 0, 1))
    return g, lpf, send


# ================================================================ cue type -> CAS generator
# Every generator takes (cue dict, rng) and returns (mono or stereo signal at 48 kHz, offset in s of the sound's
# anchor from its first sample). The anchor is 0 except where noted: a cue's `t` is where the sound starts
# (RICK's timeline contract); column_stomp starts 30 ms before its footfall, as in the bridge short.
def _onehot(n):
    e = np.zeros(n)
    e[0] = 1.0
    return e


def g_thud(o, r):
    return G.boot(r, hard=0.45), 0.0


def g_stomp(o, r):
    x, pre = G.column_stomp(r, o.get("intensity", 1.0), int(o.get("foot", 0)) % 2, boots=int(o.get("boots", 30)),
                            width=0.6, boom_gain=0.6)
    return x, pre


def g_step(o, r):
    return shelf(G.stroll_step(r, r.uniform(0.2, 1.0)), 1500, 4.0, "high"), 0.0


def g_pop(o, r):
    f = float(o.get("f", 520))
    return G.bubbles(0.2, r, 1.0, f, f * 1.0001, (0.03, 0.03), _onehot(ns(0.2)), rise=(12, 12)), 0.0


def g_blip(o, r):
    return I.musicbox(float(o.get("f", 660)), 0.7, r, dur=0.5), 0.0


def g_ding(o, r):
    return I.glock(float(o.get("f", 1320)), 0.8, r, dur=max(0.6, float(o.get("dur", 1.2)))), 0.0


def g_chime(o, r):
    y = np.zeros(ns(1.6))
    for k, f in enumerate((1047.0, 1319.0, 1568.0)):
        g = I.glock(f, 0.7, r, dur=1.1)
        y[ns(k * 0.09): ns(k * 0.09) + len(g)] += g[: len(y) - ns(k * 0.09)]
    tri = I.triangle(0.35, r, dur=1.2, f=1568.0 * 2)
    y[ns(0.18): ns(0.18) + len(tri)] += 0.5 * tri[: len(y) - ns(0.18)]
    return y, 0.0


def g_chain(o, r):
    d = float(o.get("dur", 0.4))
    return G.rattle(d, r, 40, np.exp(-np.linspace(0, 1, ns(d)) * 3)), 0.0


def g_squeak(o, r):
    if "f" not in o:
        return G.swing_squeak(r, 0.6, True), 0.0
    k = float(o["f"]) / 2100.0
    return G.creak(0.34, r, 520 * k, 760 * k, G.SMALLMETAL, [(0, 0), (0.35, 1), (0.65, 1), (1, 0)], rough=0.06, noise=0.01,
                   scale=k * r.uniform(0.95, 1.05)), 0.0


def g_whoosh(o, r):
    d = float(o.get("dur", 0.5))
    if o.get("down"):                      # ease-out burst: fast rise, the band falls away (the bridge short's camera whoosh)
        return G.whoosh(max(0.6, d + 0.1), r, 0.09, 330, 2000, 0.8, 0.18, 0.15), 0.0
    pk = 0.6 * d                          # reverse swell: band and level rise to the peak (the bridge short's flash whoosh)
    return G.whoosh(pk + 0.45, r, pk, 500, 4200, 0.9, 0.09, 0.4), 0.0


def g_swish(o, r):
    return G.whoosh(0.18, r, 0.08, 600, 2500, 0.6, 0.04, 0.2), 0.0


def g_riser(o, r):
    d = max(0.3, float(o.get("dur", 1.0)))
    return G.whoosh(d + 0.3, r, d, 300, 4200, 0.9, 0.06, 0.35), 0.0


def g_boom(o, r):
    return I.timpani(I.m2f(34), 1.0, r, dur=2.2), 0.0


def g_rumble(o, r):
    d = float(o.get("dur", 2.0))
    n = ns(d)
    sw = 0.75 + 0.25 * smooth_noise(n, r, 0.4)
    y = np.stack([lp(colored(n, r, 2.0), 160, 2) * sw for _ in range(2)])
    return fades(y, min(0.3, d / 3), min(0.3, d / 3)), 0.0


def g_creak(o, r):
    f = float(o.get("f", 95))
    return G.creak(float(o.get("dur", 0.55)), r, 0.7 * f, 1.45 * f, G.TIMBER, rough=0.2), 0.0


def g_drum(o, r):
    return I.snare(0.85, r), 0.0


def g_snap(o, r):
    return G.bolt_snap(r), 0.0


def g_splash(o, r):
    return G.splash_big(r), 0.0


def g_crash(o, r):
    return G.wood_crack(r), 0.0


def _train(o, r, one, accent):
    """one-shots every o['every'] s for o['dur'] s (RICK's repeating cues). o['thin'] = m keeps hits 0, m, 2m, ...
    (scripts/mix.py's density rule); every hit is still generated, so the kept ones sound exactly as unthinned."""
    dur, every = float(o["dur"]), float(o["every"])
    parts = []
    k = 0
    while k * every < dur:
        x, pre = one(k, r)
        parts.append((k, x * accent(k), k * every + 0.03 - pre))
        k += 1
    if o.get("parts"):
        return parts, 0.03
    return train_from_parts(o, parts, o.get("thin", 1)), 0.03


def train_parts(cue, r):
    """the hits of a repeating cue (march / steps / drums), each generated as in the full train:
    ([(k, hit, start s)], anchor s)"""
    return GEN[cue["type"]][0]({**cue, "parts": True}, r)


def train_from_parts(cue, parts, m=1):
    """the train of train_parts() with only hits 0, m, 2m, ... (m = 1: the full train, the same signal generate() gives)"""
    m = max(1, int(m))
    out = np.zeros((2, ns(float(cue["dur"]) + 1.2)))
    for k, x, t in parts:
        if k % m == 0:
            place(out, x, t)
    return out


def train_hits(o):
    """number of hits a repeating cue plays (after o['thin'])"""
    dur, every = float(o["dur"]), float(o["every"])
    n = 0
    while n * every < dur:                # the same loop as _train
        n += 1
    return len(range(0, n, max(1, int(o.get("thin", 1)))))


def g_march(o, r):
    return _train(o, r, lambda k, r: G.column_stomp(r, 1.0, k % 2, width=0.6, boom_gain=0.6), lambda k: 1.0 if k % 2 == 0 else 0.8)


def g_steps(o, r):
    return _train(o, r, lambda k, r: (pan(shelf(G.stroll_step(r, r.uniform(0.2, 1.0)), 1500, 4.0, "high"), 0.0), 0.0),
                  lambda k: 0.7 + 0.3 * ((k * 7) % 3) / 2)


def g_drums(o, r):
    def one(k, r):
        v = 0.95 if k % 4 == 0 else 0.55
        y = I.snare(v, r)
        if k % 4 == 0:                    # flam on the accent, as the field snare plays in the march
            g = I.snare(v * 0.4, r)
            y = np.concatenate([g[: ns(0.026)], y[: max(0, len(g) - ns(0.026))] + g[ns(0.026):]]) if len(g) > ns(0.026) else y
        return pan(y, 0.0), 0.0
    return _train(o, r, one, lambda k: 1.0)


def g_river(o, r):
    return fades(G.water_bed(float(o["dur"]), r, 0.45, 0.4), 0.25, 0.25), 0.0


def g_wind(o, r):
    return fades(G.breeze(float(o["dur"]), r, 1.0, 0.18, 900), 0.25, 0.25), 0.0


# extra CAS sounds a storyboard can ask for by name (not in RICK's list)
def g_cheer(o, r):
    return cheer(max(1.5, float(o.get("dur", 3.4))), r), 0.0


def g_murmur(o, r):
    return murmur(max(1.0, float(o.get("dur", 6.0))), r, int(o.get("voices", 22))), 0.0


def g_oof(o, r):
    return (oofs(r) if o.get("crowd", True) else G.oof(r, o.get("kind", "oof"))), 0.0


def g_groan(o, r):
    return groans(r), 0.0


def g_whoa(o, r):
    return whoas(r), 0.0


def g_hammer(o, r):
    return G.hammer_hit(r, float(o.get("big", 1.0))), 0.0


def g_applause(o, r):
    d = max(1.0, float(o.get("dur", 3.0)))
    return fades(G.applause(d, r, 36), 0.1, 0.6), 0.0


def g_cymbal(o, r):
    return I.cymbal(0.7, r), 0.0


def g_birds(o, r):
    return amb_day(float(o["dur"]), r, 0.0, 0.0), 0.0


def g_golden(o, r):
    return fades(golden(float(o["dur"]), r), 0.5, 0.4), 0.0


def g_valley(o, r):
    return amb_day(float(o["dur"]), r, 0.5, 0.25), 0.0


# type -> (generator, what it is, default reverb send, bed?)
GEN = {
    "thud": (g_thud, "sfx_gen.boot (heel thump + plank modes + slap)", 0.12, False),
    "stomp": (g_stomp, "sfx_gen.column_stomp (30 boots landing together + deck boom + kit jingle; cue 'boots' for fewer)", 0.12, False),
    "step": (g_step, "sfx_gen.stroll_step (+4 dB high shelf, as the bridge short's strolling steps)", 0.12, False),
    "pop": (g_pop, "sfx_gen.bubbles, one Minnaert bubble plink at f (default 520 Hz), gliding up", 0.12, False),
    "blip": (g_blip, "instruments.musicbox tine at f (default 660 Hz)", 0.12, False),
    "ding": (g_ding, "instruments.glock (glockenspiel bar) at f (default 1320 Hz)", 0.15, False),
    "chime": (g_chime, "instruments.glock C6-E6-G6 arpeggio + instruments.triangle", 0.15, False),
    "chain": (g_chain, "sfx_gen.rattle (cloud of chain-link clinks)", 0.12, False),
    "squeak": (g_squeak, "sfx_gen.swing_squeak (stick-slip creak through small-metal modes; f moves it)", 0.12, False),
    "whoosh": (g_whoosh, "sfx_gen.whoosh: reverse swell (the flash whoosh); down: ease-out burst (the camera whoosh)", 0.12, False),
    "swish": (g_swish, "sfx_gen.whoosh, short swish (the hammer swing)", 0.1, False),
    "riser": (g_riser, "sfx_gen.whoosh, reverse swell peaking at the end of dur", 0.12, False),
    "boom": (g_boom, "instruments.timpani on low Bb (58 Hz)", 0.15, False),
    "rumble": (g_rumble, "dsp.colored brown noise low-passed at 160 Hz (sfx_gen.water_bed's rumble layer), slow swell", 0.0, False),
    "creak": (g_creak, "sfx_gen.creak, stick-slip timber creak (rate from f, default 95 Hz)", 0.15, False),
    "drum": (g_drum, "instruments.snare (field snare)", 0.13, False),
    "snap": (g_snap, "sfx_gen.bolt_snap (crack + ringing halves + thunk + chain jolt)", 0.18, False),
    "splash": (g_splash, "sfx_gen.splash_big (thump, slap, water body, bubble cloud, spray)", 0.15, False),
    "crash": (g_crash, "sfx_gen.wood_crack (splintering crack burst + timber boom)", 0.15, False),
    "neigh": (None, "RICK synthesis (CAS has no horse)", 0.0, False),
    "sip": (None, "RICK synthesis (CAS has no drinking sound)", 0.0, False),
    "march": (g_march, "sfx_gen.column_stomp on every step, feet alternating (RICK accents)", 0.12, False),
    "steps": (g_steps, "sfx_gen.stroll_step on every step (RICK accents)", 0.12, False),
    "drums": (g_drums, "instruments.snare on every hit, flam on each 4th", 0.13, False),
    "river": (g_river, "sfx_gen.water_bed (flow, babble, lapping, sloshes, drips), distant", 0.0, True),
    "wind": (g_wind, "sfx_gen.breeze (gusting coloured noise)", 0.0, True),
    # extras
    "cheer": (g_cheer, "sfx.cheer (hurrahs + applause swell, dur)", 0.35, False),
    "murmur": (g_murmur, "sfx.murmur (crowd talking, dur, voices)", 0.35, False),
    "oof": (g_oof, "sfx.oofs (a dozen impact grunts; crowd: false = one, kind)", 0.18, False),
    "groan": (g_groan, "sfx.groans (pained 'ugh' / 'ow')", 0.2, False),
    "whoa": (g_whoa, "sfx.whoas (a crowd's 'whoa!')", 0.18, False),
    "hammer": (g_hammer, "sfx_gen.hammer_hit (steel tink + board thock + post)", 0.22, False),
    "applause": (g_applause, "sfx_gen.applause (dur)", 0.3, False),
    "cymbal": (g_cymbal, "instruments.cymbal (clash cymbal)", 0.16, False),
    "birds": (g_birds, "sfx.amb_day without river and flags (breeze + sparrows), loop", 0.0, True),
    "golden": (g_golden, "sfx.golden (golden-hour breeze, blackbird, crickets), loop", 0.0, True),
    "valley": (g_valley, "sfx.amb_day (breeze, river below, sparrows, flags), loop", 0.0, True),
}
TRAINS = {"march", "steps", "drums"}
BEDS = {k for k, v in GEN.items() if v[3]}
MAPPING = {k: v[1] for k, v in GEN.items()}
BED_DEFAULT_DUR = 4.0


def has(kind):
    """True when a CAS generator plays this cue type"""
    g = GEN.get(kind)
    return g is not None and g[0] is not None


def generate(cue, r):
    """(signal at 48 kHz, mono (n,) or stereo (2, n), anchor offset s) for one cue, or None when no CAS generator exists.
    The level is arbitrary (the caller sets it); a bed without 'dur' lasts BED_DEFAULT_DUR s."""
    g = GEN.get(cue["type"])
    if g is None or g[0] is None:
        return None
    if cue["type"] in BEDS and "dur" not in cue:
        cue = {**cue, "dur": BED_DEFAULT_DUR}
    x, anchor = g[0](cue, r)
    return np.asarray(x, float), float(anchor)


def spatial(x, p=0.0):
    """mono -> constant-power pan (dsp.pan, centre = unity per channel); stereo keeps its image, p = balance"""
    p = float(np.clip(p, -1, 1))
    if x.ndim == 1:
        return pan(x, p)
    if abs(p) < 1e-6:
        return x
    return x * np.array([[np.sqrt(1 - p)], [np.sqrt(1 + p)]])


def rms50_peak_db(x):
    """loudest 50 ms RMS (10 ms hop) of the channel mean, dBFS: the level measure of the reference's effect events"""
    m = np.asarray(x, float)
    m = m.mean(0) if m.ndim == 2 else m
    win, hop = ns(0.05), ns(0.01)
    if len(m) < win:
        return 20 * np.log10(np.sqrt(np.mean(m ** 2)) + 1e-12)
    c = np.concatenate([[0.0], np.cumsum(m ** 2)])
    i = np.arange(0, len(m) - win + 1, hop)
    return float(20 * np.log10(np.sqrt((c[i + win] - c[i]).max() / win) + 1e-12))


def rms_db(x):
    m = np.asarray(x, float)
    m = m.mean(0) if m.ndim == 2 else m
    return float(20 * np.log10(np.sqrt(np.mean(m ** 2)) + 1e-12))


def render(items, dur, tail=0.0):
    """items: [(cue, stereo signal at 48 kHz, start time s, reverb send)] -> stereo stem (2, ns(dur + tail)) at 48 kHz,
    with the bridge short's valley reverb on the sends and its 25 Hz high-pass"""
    n = ns(dur + tail)
    out = np.zeros((2, n))
    send = np.zeros(n)
    for cue, x, t0, s in items:
        place(out, x, t0)
        if s > 0:
            G._place_mono(send, s * x.mean(0), t0)
    if np.any(send):
        out += 0.55 * convolve_st(send, valley_ir())
    return hp(out, 25, 2)


_VALLEY = []


def valley_ir():
    """the bridge short's valley reverb (seeded, built once per process)"""
    if not _VALLEY:
        _VALLEY.append(make_ir(1.1, 77, pre=0.01, hf=1.6, early=[(0.09, 0.45, -0.5), (0.14, 0.3, 0.6), (0.23, 0.2, -0.2)]))
    return _VALLEY[0]


def render_one(x, t0, s, lead=0.02):
    """one item of render() on its own: (first sample index at 48 kHz, stereo (2, m)) covering the sound and its reverb
    tail. render() is linear, so summing render_one() of every item at its index gives render() of all of them
    (scripts/mix.py's density planner adds and removes cues this way without re-rendering the stem)."""
    x = st(np.asarray(x, float))
    i0 = ns(t0) - ns(lead)
    dur = x.shape[1] / SR + lead + (valley_ir().shape[1] / SR if s > 0 else 0.0) + 0.05
    y = render([(None, x, lead, s)], dur)
    return i0, y
