#!/usr/bin/env python3
"""mix.py — voice chain + an original synthesized music bed + synthesized sound effects -> mix.wav -> final.mp4

  mix.py <project_dir> [--style bed] [--bpm 115] [--music-lu 19.4] [--lufs -14.1] [--peak -2.1] [--seed 7] [--video preview.mp4]
         [--sfx-under 21] [--sfx-density 6] [--sfx-cap 8] [--sfx-db 0] [--lra 2.0] [--no-phrase] [--no-video]

Reads  voice_dry.wav, sentences.json, timeline.json (SFX cues written by the storyboard), video.mp4
Writes voice.wav, music.wav, sfx.wav, mix.wav, mix_report.json and, when the picture exists, final.mp4
       (with --video preview.mp4: preview_sound.mp4, cut to the length of the preview)

Everything audible besides the voice is generated with numpy, so there is nothing to license. The sounds come from the
cartoon-3d-short generators in scripts/audio/ (music.py: the score; sfx.py over sfx_gen.py / instruments.py: the
effects); this file keeps the fact-story-shorts mix: voice chain, levels, loudness, limiter, report and mux.
Targets (measured on the 20 reference videos): mix -14.1 LUFS integrated, true peak about -2.1 dBTP, loudness range 2.2 LU,
music 19.4 LU under the voice and never ducked, about 6 effects per 10 s with a median 50 ms level near -38 dBFS.

Music (--style; --bpm defaults to the style's tempo; --seed changes the performance)
  bed     (default) the measured fact-story-shorts bed played by the cartoon-3d-short band: warm pads, soft low brass,
          pizzicato pulse on the beats, a sparse vibraphone line, a soft timpani note on the payoff. D minor, 115 bpm,
          dark (spectral centroid about 560 Hz), level from the first frame to the last, never stops, near mono.
  march   light comedic military march of the bridge short: fife + glockenspiel theme, tuba oom-pah, after-beat
          horns, field snare, cymbal, a whistling column on the payoff. Bb major, 116 bpm.
  waltz   music-box waltz: pizzicato oom-pah-pah, music-box arpeggios, triangle, pad. 3/4, 116 bpm.
  swing   lazy swung version: vibraphone theme, walking pizzicato bass, brushes. 116 bpm.
  sway    warm sway: pads, soft low brass, vibraphone pendulum. 84 bpm.
  rick    fact-story-shorts' own minor-key bed (pluck / pad / bass / shaker / kick / mallet), kept as an alternative.
  Sections follow the script's beats (sentences.json); the bed runs from the first sample to the last, no stops, no drops,
  and is levelled as a whole to --music-lu under the voice (never ducked).

Sound effects: cue type -> generator (scripts/audio/sfx.py GEN; the same table is written into mix_report.json)
  thud     sfx_gen.boot (heel thump + plank modes + slap)
  stomp    sfx_gen.column_stomp (30 boots landing together + deck boom + kit jingle; cue 'boots' for fewer)
  step     sfx_gen.stroll_step (+4 dB high shelf)
  pop      sfx_gen.bubbles: one Minnaert bubble plink at f (default 520 Hz), gliding up
  blip     instruments.musicbox tine at f (default 660 Hz)
  ding     instruments.glock (glockenspiel bar) at f (default 1320 Hz)
  chime    instruments.glock C6-E6-G6 arpeggio + instruments.triangle
  chain    sfx_gen.rattle (cloud of chain-link clinks)
  squeak   sfx_gen.swing_squeak (stick-slip squeak through small-metal modes; f moves it)
  whoosh   sfx_gen.whoosh: reverse swell; down: true = ease-out burst (the camera whoosh)
  swish    sfx_gen.whoosh, short swish (the hammer swing)
  riser    sfx_gen.whoosh, reverse swell peaking at the end of dur
  boom     instruments.timpani on low Bb (58 Hz)
  rumble   dsp.colored brown noise low-passed at 160 Hz (sfx_gen.water_bed's rumble layer), slow swell
  creak    sfx_gen.creak, stick-slip timber creak (rate from f, default 95 Hz)
  drum     instruments.snare (field snare)
  snap     sfx_gen.bolt_snap (crack + ringing halves + thunk + chain jolt)
  splash   sfx_gen.splash_big (thump, slap, water body, bubble cloud, spray)
  crash    sfx_gen.wood_crack (splintering crack burst + timber boom)
  neigh    fact-story-shorts synthesis (cartoon-3d-short has no horse)
  sip      fact-story-shorts synthesis (cartoon-3d-short has no drinking sound)
  march    sfx_gen.column_stomp on every step, feet alternating      (repeating: dur, every)
  steps    sfx_gen.stroll_step on every step                          (repeating: dur, every)
  drums    instruments.snare on every hit, flam on each 4th           (repeating: dur, every)
  river    sfx_gen.water_bed (flow, babble, lapping, sloshes, drips)  (ambience, loop)
  wind     sfx_gen.breeze (gusting coloured noise)                    (ambience, loop; any other looped type plays this, as before)
  extras   cheer murmur oof groan whoa hammer applause cymbal (one-shots) and birds golden valley (ambience loops):
           more cartoon-3d-short sounds a storyboard can ask for by name
Each cue keeps its meaning: `gain` (dB, default -26) is applied to the level that fact-story-shorts' own synthesis of
the same cue had (50 ms RMS peak for one-shots and repeats, loudness for ambience), so storyboards written for the old
mixer sound at the same level. Optional cue fields: pan (-1..1), f, dur, every, down, send (reverb), dist (camera
distance in metres: the bridge short's distance rule, quieter + duller + wetter), lpf (Hz).
The effects stem as a whole is then levelled so the typical effect (median peak of the detected events, 50 ms RMS) sits
--sfx-under dB (default 21) under the voice's median level, the reference number; the storyboard's gains keep the
balance between the cues, so its key hits stay the loudest. --sfx-under 0 keeps the storyboard's absolute levels;
--sfx-db trims on top. The trim is written into mix_report.json (sfx_auto_trim_db).

Effects density (--sfx-density, default 6 events per 10 s; --sfx-cap 8 in any 10 s window; 0 = every cue as written).
The reference has 5 - 7 effect events per 10 s (5.9 on average). Storyboards ask for more (the bundled example: 108 cues
= 58 audible events, 9.2 per 10 s), mostly repeats (each hit of march / steps / drums is an event) and small accents.
mix.py counts events the way the report does (on the effects stem) and, until the aim is met:
  merge  cues that sound together (an impact on a whoosh, crash + boom + snap) are one event and stay together;
         no cue is moved off its picture moment
  thin   in the busiest 10 s window: first a repeat keeps every 2nd hit (then every 3rd, 4th ...; first hit and accents
         stay), then the quietest one-shot whose removal removes an event is left out
  keep   ambience beds and the key hits (effects within 10 dB of the voice) are never thinned
Every step is listed in mix_report.json 'sfx_density' (before / after counts per window, actions); cue rows carry
thin / dropped.

Voice: RICK's chain (70 Hz high-pass, warmth at 210 Hz, -1.5 dB at 900 Hz, air shelf at 6.5 kHz, 3.5:1 compressor),
then the read's phrase-to-phrase level is given back (phrase_restore: the compressor evens out syllables only).
A Kokoro read is flatter than the reference reads (restored, the mix ends at 1.5 - 1.6 LU), so the phrase ride then
scales the read's own phrase contour (its slow level, 1.5 s windows, at most +-4 dB) by the smallest factor that gives
voice + music + effects a loudness range of --lra LU (default 2.0; reference 2.2, 1.6 - 3.2): RICK's checklist asks for
about 2 LU. A read that already has it (a recorded voice) is left as it is. mix_report.json 'voice_phrase_ride' has the
factor and the range before / after. --lra 0 = restore only; --no-phrase = the chain alone (a Kokoro read ends at 1.1 LU).
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import butter, istft, medfilt, resample_poly, sawtooth, sosfilt, stft

for _s in (sys.stdout, sys.stderr):           # Windows consoles and pipes are not UTF-8 by default
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

sys.path.insert(0, str(Path(__file__).resolve().parent / "audio"))
import dsp as D        # noqa: E402  (cartoon-3d-short sound kit, 48 kHz)
import music as CM     # noqa: E402
import sfx as CS       # noqa: E402

SR = 44100
TAU = 2 * np.pi
UP, DOWN = 160, 147                    # 44.1 kHz <-> 48 kHz (resample_poly ratios)


# ------------------------------------------------------------------ small DSP kit
def db(x):
    return 10 ** (x / 20)


def filt(x, kind, f, order=2):
    return sosfilt(butter(order, f, btype=kind, fs=SR, output="sos"), x).astype(np.float32)


def biquad(x, kind, f0, gain_db, q=0.8):
    """RBJ cookbook peaking / shelving filters."""
    a = 10 ** (gain_db / 40)
    w = TAU * f0 / SR
    cw, sw = np.cos(w), np.sin(w)
    al = sw / (2 * q)
    if kind == "peak":
        b = [1 + al * a, -2 * cw, 1 - al * a]
        aa = [1 + al / a, -2 * cw, 1 - al / a]
    else:
        s2 = 2 * np.sqrt(a) * al
        sg = 1 if kind == "high" else -1
        b = [a * ((a + 1) + sg * (a - 1) * cw + s2), -sg * 2 * a * ((a - 1) + sg * (a + 1) * cw), a * ((a + 1) + sg * (a - 1) * cw - s2)]
        aa = [(a + 1) - sg * (a - 1) * cw + s2, sg * 2 * ((a - 1) - sg * (a + 1) * cw), (a + 1) - sg * (a - 1) * cw - s2]
    sos = np.array([[b[0] / aa[0], b[1] / aa[0], b[2] / aa[0], 1.0, aa[1] / aa[0], aa[2] / aa[0]]])
    return sosfilt(sos, x).astype(np.float32)


def compress(x, thr=-24.0, ratio=3.5, att=0.004, rel=0.09):
    hop = SR // 1000
    n = len(x) // hop
    lvl = 20 * np.log10(np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12))
    gr = -np.maximum(lvl - thr, 0) * (1 - 1 / ratio)
    out, g = np.zeros(n), 0.0
    aa, ar = np.exp(-1 / (att * 1000)), np.exp(-1 / (rel * 1000))
    for i in range(n):
        a = aa if gr[i] < g else ar
        g = a * g + (1 - a) * gr[i]
        out[i] = g
    gain = np.interp(np.arange(len(x)), (np.arange(n) + 0.5) * hop, out)
    return (x * db(gain)).astype(np.float32)


def limit(x, ceiling_db, look=0.004, rel=0.06):
    """Look-ahead limiter on the 4x oversampled peak, so inter-sample (true) peaks are held too."""
    c = db(ceiling_db)
    up = np.abs(resample_poly(x, 4, 1, axis=0))
    up = up.max(axis=1) if up.ndim == 2 else up
    peak = up[:len(x) * 4].reshape(len(x), 4).max(axis=1)
    g = np.minimum(1.0, c / np.maximum(peak, 1e-9))
    n = max(3, int(look * SR))
    g = minimum_filter1d(g, size=2 * n + 1)
    g = np.minimum(g, uniform_filter1d(minimum_filter1d(g, size=int(rel * SR)), size=int(rel * SR)))
    g = uniform_filter1d(g, size=n)
    return (x * (g[:, None] if x.ndim == 2 else g)).astype(np.float32)


def true_peak_db(x):
    return float(20 * np.log10(np.abs(resample_poly(x, 4, 1, axis=0)).max() + 1e-12))


def lufs(x, sr=SR):
    return float(pyln.Meter(sr).integrated_loudness(x))


def ar(n, a=0.005, r=0.05):
    e = np.ones(n, np.float32)
    na, nr = min(n, int(a * SR)), min(n, int(r * SR))
    e[:na] = np.linspace(0, 1, na)
    e[n - nr:] *= np.linspace(1, 0, nr)
    return e


def tvec(dur):
    return np.arange(int(dur * SR), dtype=np.float32) / SR


def swept_noise(dur, f0, f1, rs, width=0.5):
    """White noise through a band that glides from f0 to f1 (log), done in the STFT domain."""
    x = rs.standard_normal(int(dur * SR)).astype(np.float32)
    f, t, z = stft(x, SR, nperseg=1024, noverlap=768)
    fc = f0 * (f1 / f0) ** np.clip(t / dur, 0, 1)
    mask = np.exp(-0.5 * ((np.log(np.maximum(f[:, None], 20)) - np.log(fc[None, :])) / width) ** 2)
    _, y = istft(z * mask, SR, nperseg=1024, noverlap=768)
    y = np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]
    return y.astype(np.float32)


def norm(x):
    return (x / (np.abs(x).max() + 1e-9)).astype(np.float32)


def to44(x48, n):
    """(2, m) at 48 kHz -> (n, 2) float32 at 44.1 kHz, exactly n samples"""
    y = resample_poly(np.asarray(x48, np.float64), DOWN, UP, axis=-1).T
    y = y[:n] if len(y) >= n else np.pad(y, ((0, n - len(y)), (0, 0)))
    return np.ascontiguousarray(y, dtype=np.float32)


def to48(x44):
    return resample_poly(np.asarray(x44, np.float64), UP, DOWN, axis=-1)


# ------------------------------------------------------------------ fact-story-shorts sound effects
# Kept for two jobs: the level reference of every cue (a storyboard's gain is relative to these) and the fallback for
# the types cartoon-3d-short has no sound for (neigh, sip).
def fx_thud(o, rs, f=85.0, dur=0.24):
    t = tvec(dur)
    ph = TAU * np.cumsum(o.get("f", f) * (0.5 + 0.5 * np.exp(-t / 0.03))) / SR
    return np.sin(ph) * np.exp(-t / 0.07) + 0.3 * filt(rs.standard_normal(len(t)), "low", 400) * np.exp(-t / 0.012)


def fx_stomp(o, rs):
    t = tvec(0.2)
    return fx_thud({"f": 72}, rs, dur=0.2) + 0.55 * filt(rs.standard_normal(len(t)), "band", [700, 2600]) * np.exp(-t / 0.022)


def fx_step(o, rs):
    t = tvec(0.1)
    return 0.7 * filt(rs.standard_normal(len(t)), "low", 900) * np.exp(-t / 0.018) + 0.5 * fx_thud({"f": 120}, rs, dur=0.1)


def fx_pop(o, rs):
    t = tvec(0.1)
    f = o.get("f", 520) * (1 + 0.6 * np.clip(t / 0.05, 0, 1))
    return np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.03)


def fx_blip(o, rs):
    t = tvec(0.14)
    f = o.get("f", 660)
    return (np.sin(TAU * f * t) + 0.4 * np.sin(TAU * 2 * f * t)) * np.exp(-t / 0.045) * ar(len(t), 0.002, 0.02)


def fx_ding(o, rs):
    t = tvec(o.get("dur", 0.9))
    f = o.get("f", 1320)
    return sum(a * np.sin(TAU * f * k * t) * np.exp(-t / d) for k, a, d in ((1, 1, 0.35), (2.76, 0.5, 0.2), (5.4, 0.25, 0.11), (8.93, 0.12, 0.06)))


def fx_chime(o, rs):
    out = np.zeros(int(0.9 * SR), np.float32)
    for k, f in enumerate((1047, 1319, 1568)):
        d = fx_ding({"f": f, "dur": 0.6}, rs)
        i = int(k * 0.09 * SR)
        out[i:i + len(d)] += d[:len(out) - i]
    return out


def fx_chain(o, rs):
    out = np.zeros(int(0.4 * SR), np.float32)
    for k in range(4):
        d = fx_ding({"f": 2300 + 500 * rs.random(), "dur": 0.12}, rs) * (0.5 + 0.5 * rs.random())
        i = int((k * 0.05 + 0.02 * rs.random()) * SR)
        out[i:i + len(d)] += d[:len(out) - i]
    return out


def fx_squeak(o, rs):
    t = tvec(0.2)
    f = o.get("f", 2100) * (1 + 0.14 * np.sin(TAU * 4.5 * t))
    return np.sin(TAU * np.cumsum(f) / SR) * np.hanning(len(t))


def fx_whoosh(o, rs):
    dur = o.get("dur", 0.5)
    f0, f1 = (5200, 500) if o.get("down") else (500, 5200)
    y = swept_noise(dur, f0, f1, rs)
    return y * np.sin(np.pi * np.arange(len(y)) / len(y)) ** 1.5


def fx_swish(o, rs):
    y = swept_noise(0.22, 1400, 5600, rs, 0.4)
    return y * np.sin(np.pi * np.arange(len(y)) / len(y)) ** 2


def fx_riser(o, rs):
    dur = max(0.3, o.get("dur", 1.0))
    t = tvec(dur)
    y = swept_noise(dur, 300, 6500, rs, 0.45)[:len(t)]
    tone = np.sin(TAU * np.cumsum(180 * (5 ** (t / dur))) / SR)
    return (y + 0.35 * tone) * (t / dur) ** 2 * ar(len(t), 0.01, 0.02)


def fx_boom(o, rs):
    t = tvec(1.2)
    f = 32 + 40 * np.exp(-t / 0.12)
    return np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.4) + 0.5 * filt(rs.standard_normal(len(t)), "low", 220) * np.exp(-t / 0.15)


def fx_rumble(o, rs):
    dur = o.get("dur", 2.0)
    t = tvec(dur)
    y = filt(rs.standard_normal(len(t)), "low", 75, 4)
    return norm(y) * (0.5 + 0.5 * np.sin(np.pi * t / dur)) * ar(len(t), 0.3, 0.3)


def fx_creak(o, rs):
    t = tvec(o.get("dur", 0.55))
    f = o.get("f", 95) * (1 + 0.25 * np.sin(TAU * 2.3 * t) + 0.1 * rs.standard_normal(1)[0])
    y = sawtooth(TAU * np.cumsum(f) / SR)
    y = filt(y, "band", [450, 1900]) * (0.6 + 0.4 * np.sin(TAU * 13 * t) ** 2)
    return y * ar(len(t), 0.06, 0.12)


def fx_drum(o, rs):
    t = tvec(0.17)
    f = 150 + 80 * np.exp(-t / 0.02)
    return 0.8 * np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.06) + 0.7 * filt(rs.standard_normal(len(t)), "band", [1500, 6500]) * np.exp(-t / 0.045)


def fx_snap(o, rs):
    t = tvec(0.45)
    y = filt(rs.standard_normal(len(t)), "high", 2000) * np.exp(-t / 0.006)
    y = y + 0.5 * sum(np.sin(TAU * f * t) * np.exp(-t / 0.09) for f in (1900, 2750, 3900, 5300)) / 4
    return y + 0.6 * np.pad(fx_thud({"f": 130}, rs, dur=0.2), (0, len(t) - int(0.2 * SR)))


def fx_splash(o, rs):
    dur = 1.0
    t = tvec(dur)
    y = swept_noise(dur, 6000, 700, rs, 0.7)[:len(t)] * (1 - np.exp(-t / 0.004)) * np.exp(-t / 0.32)
    for k in range(5):
        p = fx_pop({"f": 280 + 500 * rs.random()}, rs) * 0.25
        i = int((0.15 + 0.6 * rs.random()) * SR)
        y[i:i + len(p)] += p[:len(y) - i]
    return y


def fx_crash(o, rs):
    out = np.zeros(int(0.9 * SR), np.float32)
    for k in range(14):
        n = int((0.03 + 0.08 * rs.random()) * SR)
        lo = 250 + 1500 * rs.random()
        g = filt(rs.standard_normal(n), "band", [lo, lo * 2.4]) * np.exp(-np.arange(n) / (0.02 * SR))
        i = int(0.55 * rs.random() ** 1.6 * SR)
        out[i:i + n] += g[:len(out) - i] * (0.4 + 0.6 * rs.random())
    d = fx_thud({"f": 90}, rs, dur=0.3)
    out[:len(d)] += d
    return out


def fx_neigh(o, rs):
    t = tvec(0.75)
    f = 1100 * (620 / 1100) ** (t / 0.75) * (1 + (0.04 + 0.1 * t) * np.sin(TAU * 14 * t))
    ph = TAU * np.cumsum(f) / SR
    y = np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.3 * np.sin(3 * ph)
    return filt(y * (0.6 + 0.4 * np.sin(TAU * 23 * t)), "band", [500, 3600]) * ar(len(t), 0.04, 0.2)


def fx_sip(o, rs):
    t = tvec(0.32)
    y = filt(rs.standard_normal(len(t)), "band", [1400, 4200]) * (t / 0.32) ** 1.5 * ar(len(t), 0.01, 0.01)
    p = fx_pop({"f": 700}, rs) * 0.6
    return np.concatenate([y, p])


def fx_loop(kind, dur, rs):
    t = tvec(dur)
    x = rs.standard_normal(len(t)).astype(np.float32)
    if kind == "river":
        y = filt(x, "band", [220, 2600]) * (0.75 + 0.25 * np.sin(TAU * 0.37 * t + 1) * np.sin(TAU * 0.11 * t))
    else:
        y = filt(x, "band", [180, 800]) * (0.6 + 0.4 * np.sin(TAU * 0.19 * t) ** 2)
    return norm(y) * ar(len(t), 0.25, 0.25)


def fx_train(one, o, rs, accent=None):
    """Repeat a one-shot every o['every'] seconds for o['dur'] seconds."""
    dur, every = o["dur"], o["every"]
    out = np.zeros(int((dur + 0.6) * SR), np.float32)
    k = 0
    while k * every < dur:
        d = one(o, rs) * (accent(k) if accent else 1.0)
        i = int(k * every * SR)
        out[i:i + len(d)] += d[:len(out) - i]
        k += 1
    return out


FX = {"thud": fx_thud, "stomp": fx_stomp, "step": fx_step, "pop": fx_pop, "blip": fx_blip, "ding": fx_ding, "chime": fx_chime, "chain": fx_chain, "squeak": fx_squeak,
      "whoosh": fx_whoosh, "swish": fx_swish, "riser": fx_riser, "boom": fx_boom, "rumble": fx_rumble, "creak": fx_creak, "drum": fx_drum, "snap": fx_snap,
      "splash": fx_splash, "crash": fx_crash, "neigh": fx_neigh, "sip": fx_sip}
TRAINS = {"march": (fx_stomp, lambda k: 1.0 if k % 2 == 0 else 0.8), "steps": (fx_step, lambda k: 0.7 + 0.3 * ((k * 7) % 3) / 2), "drums": (fx_drum, lambda k: 1.0 if k % 4 == 0 else 0.6)}


# ------------------------------------------------------------------ effects: cartoon-3d-short sounds at fact-story-shorts levels
REF_EVENT_DB = -9.0      # level reference of an extra type with no fact-story-shorts version (median of its one-shots, 50 ms RMS peak)
REF_BED_LUFS = -14.2     # the same for an extra ambience (loudness of its looped noise beds)


def rms50_peak_db(x, sr):
    """loudest 50 ms RMS (10 ms hop) of the channel mean, dBFS (the reference's effect level measure)"""
    m = np.asarray(x, np.float64)
    if m.ndim == 2:
        m = m.mean(axis=0 if m.shape[0] == 2 and m.shape[1] != 2 else 1)
    win, hop = int(0.05 * sr), int(0.01 * sr)
    if len(m) < win:
        return float(20 * np.log10(np.sqrt(np.mean(m ** 2)) + 1e-12))
    c = np.concatenate([[0.0], np.cumsum(m ** 2)])
    i = np.arange(0, len(m) - win + 1, hop)
    return float(20 * np.log10(np.sqrt((c[i + win] - c[i]).max() / win) + 1e-12))


def bed_db(x, sr):
    """loudness of an ambience (BS.1770), RMS for anything shorter than a loudness block"""
    m = np.asarray(x, np.float64)
    m = m.T if (m.ndim == 2 and m.shape[0] == 2 and m.shape[1] != 2) else m
    if m.shape[0] >= int(0.5 * sr):
        v = pyln.Meter(sr).integrated_loudness(m)
        if np.isfinite(v):
            return float(v)
    return float(20 * np.log10(np.sqrt(np.mean(m ** 2)) + 1e-12))


def rick_unit(c, rs):
    """fact-story-shorts' synthesis of one cue, peak-normalized as it did (None when it had no such type)"""
    kind = c["type"]
    if c.get("loop"):
        return fx_loop(kind, c["dur"], rs)
    if kind in TRAINS:
        y = fx_train(TRAINS[kind][0], c, rs, TRAINS[kind][1])
        return y / (np.abs(y).max() + 1e-9)
    if kind in FX:
        return norm(np.asarray(FX[kind](c, rs), np.float32))
    return None


def snip44(i0, y48):
    """a 48 kHz snippet (2, m) starting at sample i0 -> (first sample at 44.1 kHz, (m', 2) float32). The snippet is
    padded back to a multiple of 160 samples, so its resampling is the same as resampling the whole stem."""
    q = (i0 // UP) * UP
    y = np.pad(np.asarray(y48, np.float64), ((0, 0), (i0 - q, 0)))
    return q // UP * DOWN, np.ascontiguousarray(resample_poly(y, DOWN, UP, axis=-1).T, dtype=np.float32)


def prepare_sfx(cues, dur, seed):
    """every cue -> one unit {i, cue, type, bed, train, a (first sample, 44.1 kHz), y ((m, 2) at 44.1 kHz), row}, with
    the sound, level, pan and reverb it has in the mix; the stem is the sum of the units (mix_units). A repeating cue
    also keeps `remake(m)`: the same train with only every m-th hit (the density rule). -> (units, unknown types)"""
    units, unknown = [], set()
    for k, c in enumerate(cues):
        rs = np.random.default_rng(seed * 1000 + k)   # the same random stream as the old mixer: same reference, same pan
        kind = c["type"]
        bed = bool(c.get("loop")) or kind in CS.BEDS
        ref = rick_unit(c, rs)
        pan = float(c.get("pan", (rs.random() - 0.5) * 0.5))      # a little width; the voice stays dead centre
        gain = float(c.get("gain", -26))
        ck = (kind if kind in CS.BEDS else "wind") if c.get("loop") else kind
        base = {"i": k, "cue": c, "type": kind, "bed": bed, "train": False, "thin": 1}
        if not CS.has(ck):
            if ref is None:
                unknown.add(kind)
                continue
            y = (ref * db(gain)).astype(np.float32)               # fact-story-shorts synthesis, placed as before
            y2 = np.stack([y * np.sqrt(0.5 * (1 - pan)) * 1.414, y * np.sqrt(0.5 * (1 + pan)) * 1.414], 1)
            units.append({**base, "a": max(0, int(c["t"] * SR)), "y": y2,
                          "row": {"i": k, "type": kind, "t": c["t"], "gain": gain, "source": "fact-story-shorts",
                                  "generator": f"mix.fx_{kind}"}})
            continue
        seed_k = 7_000_003 + seed * 1000 + k
        parts = None
        if ck in CS.TRAINS:                                       # hits kept apart, so a thinned train costs no synthesis
            parts, anchor = CS.train_parts({**c, "type": ck}, D.rng(seed_k))
            x = CS.train_from_parts(c, parts, 1)
        else:
            x, anchor = CS.generate({**c, "type": ck}, D.rng(seed_k))
        target = (bed_db(ref, SR) if bed else rms50_peak_db(ref, SR)) if ref is not None else (REF_BED_LUFS if bed else REF_EVENT_DB)
        have = bed_db(x, D.SR) if bed else rms50_peak_db(x, D.SR)
        g = target + gain - have
        send = float(c.get("send", CS.GEN[ck][2]))
        lps = []
        if "dist" in c:                                           # the bridge short's camera-distance rule
            dg, dl, ds = CS.dist_fx(float(c["dist"]))
            g += dg
            lps.append(dl)
            send = float(c.get("send", ds))
        if "lpf" in c:
            lps.append(float(c["lpf"]))

        def finish(x, g=g, lps=tuple(lps), pan=pan, t0=float(c["t"]) - anchor, send=send):
            for f in lps:
                x = D.lp(x, f, 1)
            return snip44(*CS.render_one(CS.spatial(x * db(g), pan), t0, send))

        a, y = finish(x)
        u = {**base, "a": a, "y": y,
             "row": {"i": k, "type": kind, "t": c["t"], "gain": gain, "source": "cartoon-3d-short", "generator": ck,
                     "level_db": round(target + gain, 1), "level_kind": "loudness" if bed else "rms50_peak"}}
        if parts is not None:                                     # level stays the full train's: each hit keeps its level
            u["train"] = True
            u["hits"] = CS.train_hits(c)
            u["remake"] = lambda m, c=c, parts=parts, finish=finish: finish(CS.train_from_parts(c, parts, m))
        units.append(u)
    if unknown:
        print("unknown sfx types (skipped):", sorted(unknown))
    return units, sorted(unknown)


def place44(stem, a, y, sign=1.0):
    """add (or with sign -1 take out) a unit's snippet into the (n, 2) stem"""
    n = len(stem)
    s, e = max(0, a), min(n, a + len(y))
    if e > s:
        stem[s:e] += sign * y[s - a:e - a]


def mix_units(units, n):
    stem = np.zeros((n, 2), np.float32)
    for u in units:
        if u["y"] is not None:
            place44(stem, u["a"], u["y"])
    return stem


def render_sfx(cues, dur, seed):
    """-> (stereo stem (n, 2) at 44.1 kHz of every cue as written, per-cue rows, unknown types)"""
    units, unknown = prepare_sfx(cues, dur, seed)
    return mix_units(units, int(dur * SR)), [u["row"] for u in units], unknown


def window_counts(ev, t, dur):
    """events per 10 s window (0-10, 10-20, ...), as the report and the reference's density-by-position count them"""
    return [int(sum(1 for a, _, _ in ev if k <= t[a] < k + 10)) for k in range(0, int(np.ceil(dur - 1)), 10)]


def steady_runs(units, tol=0.2, max_gap=1.5, min_len=3):
    """runs of 3 or more one-shots of the same type at a steady spacing (each gap within 20 % of the run's first gap,
    gaps up to 1.5 s): a storyboard's hand-written repeat (a column of stomps, a rising row of blips). -> [[unit, ...]]"""
    by = {}
    for u in units:
        if not (u["bed"] or u["train"] or u["key"]):
            by.setdefault(u["type"], []).append(u)
    out = []
    for us in by.values():
        us = sorted(us, key=lambda u: (float(u["cue"]["t"]), u["i"]))
        k = 0
        while k < len(us) - 1:
            g0 = float(us[k + 1]["cue"]["t"]) - float(us[k]["cue"]["t"])
            j = k + 1
            if 0.05 < g0 <= max_gap:
                while j + 1 < len(us) and abs(float(us[j + 1]["cue"]["t"]) - float(us[j]["cue"]["t"]) - g0) <= tol * g0:
                    j += 1
            if j - k + 1 >= min_len:
                out.append(us[k:j + 1])
                k = j + 1
            else:
                k += 1
    return sorted(out, key=lambda r: (float(r[0]["cue"]["t"]), r[0]["i"]))


class EnvCounter:
    """the effect stem's 50 ms envelope (env50) kept up to date as units are added and taken out, recomputed only
    around the change, and the event count (sfx_events) on it"""
    def __init__(self, stem):
        self.stem = stem
        self.se, self.t = env50(stem)
        self.hop, self.win = int(0.01 * SR), int(0.05 * SR)

    def _local(self, s, e):
        i0 = max(0, (s - self.win) // self.hop)
        i1 = min(len(self.se), e // self.hop + 1)
        if i1 <= i0:
            return i0, i0, np.zeros(0)
        m = self.stem[i0 * self.hop: min(len(self.stem), (i1 - 1) * self.hop + self.win)].mean(axis=1).astype(np.float64)
        c = np.concatenate([[0.0], np.cumsum(m ** 2)])
        j = np.arange(i1 - i0) * self.hop
        j = j[j + self.win < len(c)]
        return i0, i0 + len(j), 20 * np.log10(np.maximum(np.sqrt((c[j + self.win] - c[j]) / self.win), 1e-9))

    def apply(self, ops, sign=1.0):
        """ops: [(a, y, +1 add | -1 take out)], applied (sign 1) or undone (sign -1)"""
        s, e = len(self.stem), 0
        for a, y, sg in ops:
            place44(self.stem, a, y, sg * sign)
            s, e = min(s, a), max(e, a + len(y))
        i0, i1, v = self._local(max(0, s), min(len(self.stem), e))
        self.se[i0:i1] = v

    def count_with(self, ops, trim):
        """event count if ops were applied (the state is restored)"""
        self.apply(ops)
        k = len(sfx_events(self.se + trim))
        self.apply(ops, -1.0)
        return k


def plan_density(units, voice, dur, under, aim, cap):
    """The effects density rule (references/sound.md: 5 - 7 events per 10 s, 5.9 on average; one short effect about
    every 1.7 s). Storyboards ask for far more cues than that (the bundled example: 108 cues = 58 audible events, 9.2
    per 10 s), mostly repeats (each hit of march / steps / drums is an event, so is each of a column of stomps) and
    small accents. What counts is the event the reference measure hears on the effects stem (sfx_events: 50 ms RMS
    over -50 dBFS, gaps under 80 ms merged), at the stem level the mix will have (level_sfx, re-solved every step):
      merge  cues that sound together (an impact on a whoosh, crash + boom + snap) are one event and stay together;
             nothing is moved off its picture moment.
      thin   while there are more than `aim` events per 10 s over the video, or more than `cap` in a 10 s window,
             take the busiest window (only the windows over `cap` once the total is met) and remove events from it:
             1. a repeat in it plays only every m-th hit (the smallest m that removes an event: every 2nd, 3rd ...;
                the first hit and the accents stay). Repeats are march / steps / drums cues and steady runs of 3+
                one-shots of one type (steady_runs). The repeat that removes the most events goes first;
             2. else the quietest one-shot in it whose removal removes an event is left out.
             Never thinned: ambience beds (river, wind, loops) and the key hits (a cue within 10 dB of the voice: the
             storyboard's loudest cues).
    Mutates units (y / thin / dropped) and returns the report block."""
    n = len(voice)
    vp50, _ = voice_p50(voice)
    ec = EnvCounter(mix_units(units, n))
    budget = int(np.floor(aim * dur / 10 + 0.5))
    trim = sfx_trim(vp50, ec.se, under)
    ev = sfx_events(ec.se + trim)
    before = {"events": len(ev), "per_10s": round(len(ev) / dur * 10, 2), "windows": window_counts(ev, ec.t, dur),
              "auto_trim_db": round(trim, 2)}
    for u in units:                                       # key hits: own loudest 50 ms within 10 dB of the voice
        u["peak_db"] = rms50_peak_db(u["y"], SR) + trim if u["y"] is not None and len(u["y"]) else -120.0
        u["key"] = u["peak_db"] > vp50 - 10
        u["variants"] = {1: (u["a"], u["y"])}
    runs_ = steady_runs(units)
    in_run = {id(u) for r in runs_ for u in r}
    reps = [{"kind": "train", "u": u, "m": 1, "n": u["hits"], "t": float(u["cue"]["t"])} for u in units
            if u["train"] and not u["bed"] and not u["key"]]
    reps += [{"kind": "run", "us": r, "m": 1, "n": len(r), "t": float(r[0]["cue"]["t"])} for r in runs_]

    def rep_ops(r, m):
        """ops that take repeat r from its thinning r['m'] to m"""
        if r["kind"] == "train":
            u = r["u"]
            if m not in u["variants"]:
                u["variants"][m] = u["remake"](m)
            a2, y2 = u["variants"][m]
            return [(u["a"], u["y"], -1.0), (a2, y2, 1.0)]
        return [(u["a"], u["y"], -1.0) for k, u in enumerate(r["us"]) if k % r["m"] == 0 and k % m != 0]

    def rep_hits(r, m):
        return CS.train_hits({**r["u"]["cue"], "thin": m}) if r["kind"] == "train" else len(range(0, r["n"], m))

    def rep_in(r, lo, hi):
        if r["kind"] == "train":
            c = r["u"]["cue"]
            return float(c["t"]) < hi and float(c["t"]) + float(c["dur"]) >= lo
        return any(lo <= float(u["cue"]["t"]) < hi for k, u in enumerate(r["us"]) if k % r["m"] == 0)

    actions = []
    for _ in range(500):
        win = window_counts(ev, ec.t, dur)
        over = len(ev) > budget
        todo = [w for w in sorted(range(len(win)), key=lambda k: (-win[k], k)) if over or win[w] > cap]
        if not todo:
            break
        done = False
        for w in todo:
            lo, hi = 10.0 * w, 10.0 * w + 10.0
            best = None                                   # ((events removed, -m, -t), repeat, m) of the best repeat step
            for r in reps:
                if not rep_in(r, lo, hi):
                    continue
                ms = range(r["m"] + 1, r["n"] + 1) if r["kind"] == "train" else range(2 * r["m"], r["n"] + 1, r["m"])
                for m in ms:                              # a run only goes to multiples: the kept hits stay kept
                    if rep_hits(r, m) >= rep_hits(r, r["m"]):
                        continue
                    gain = len(ev) - ec.count_with(rep_ops(r, m), trim)
                    if gain > 0:
                        key = (gain, -m, -r["t"])
                        if best is None or key > best[0]:
                            best = (key, r, m)
                        break
            if best is not None:
                (gain, _, _), r, m = best
                ops = rep_ops(r, m)
                hits = f'{rep_hits(r, r["m"])} -> {rep_hits(r, m)}'
                ec.apply(ops)
                if r["kind"] == "train":
                    u = r["u"]
                    u["a"], u["y"] = u["variants"][m]
                    u["thin"] = m
                    what = u["type"]
                else:
                    for k, u in enumerate(r["us"]):
                        if k % m != 0:
                            u["y"] = None
                    what = f'{r["us"][0]["type"]} x{r["n"]} (steady run)'
                actions.append({"action": "thin", "type": what, "t": round(r["t"], 3), "keep_every": m, "hits": hits,
                                "window_s": f"{lo:.0f}-{hi:.0f}", "events_removed": gain})
                r["m"] = m
                done = True
                break
            shots = []
            for u in units:
                if (u["y"] is None or u["bed"] or u["key"] or u["train"] or id(u) in in_run
                        or not (lo <= float(u["cue"]["t"]) < hi)):
                    continue
                gain = len(ev) - ec.count_with([(u["a"], u["y"], -1.0)], trim)
                if gain > 0:
                    shots.append((u["peak_db"], float(u["cue"]["t"]), u["i"], gain, u))
            if shots:
                _, _, _, gain, u = min(shots, key=lambda s: s[:3])
                ec.apply([(u["a"], u["y"], -1.0)])
                actions.append({"action": "drop", "type": u["type"], "t": round(float(u["cue"]["t"]), 3),
                                "gain": float(u["cue"].get("gain", -26)), "peak_minus_voice_db": round(u["peak_db"] - vp50, 1),
                                "window_s": f"{lo:.0f}-{hi:.0f}", "events_removed": gain})
                u["y"] = None
                done = True
                break
        if not done:
            actions.append({"action": "stop", "why": "nothing left that may go in "
                            + ", ".join(f"{10 * w}-{10 * w + 10} s" for w in todo) + " (beds, key hits, sounds that overlap)"})
            break
        trim = sfx_trim(vp50, ec.se, under)
        ev = sfx_events(ec.se + trim)
    for u in units:
        u.pop("variants", None)
        u["row"]["thin"] = u["thin"]
        u["row"]["dropped"] = u["y"] is None
    return {
        "rule": "merge: cues that sound together are one event and stay together; thin: in the busiest 10 s window a "
                "repeat (march / steps / drums, or a steady run of 3+ same-type one-shots) plays every m-th hit, else "
                "the quietest one-shot whose removal removes an event is left out, until <= aim per 10 s over the video "
                "and <= cap in every window; beds and key hits (within 10 dB of the voice) are never thinned",
        "aim_per_10s": aim, "window_cap": cap, "budget_events": budget,
        "before": before,
        "after": {"events": len(ev), "per_10s": round(len(ev) / dur * 10, 2), "windows": window_counts(ev, ec.t, dur),
                  "auto_trim_db": round(trim, 2)},
        "cues_in": len(units), "cues_played": sum(u["y"] is not None for u in units),
        "cues_left_out": sum(u["y"] is None for u in units),
        "repeats_thinned": sum(r["m"] > 1 for r in reps), "steady_runs": len(runs_),
        "key_hits_kept": sum(bool(u["key"]) for u in units),
        "actions": actions,
    }


# ------------------------------------------------------------------ fact-story-shorts' own music (--style rick)
NOTE = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
CHORDS = {"Dm": ["D", "F", "A"], "Bb": ["Bb", "D", "F"], "F": ["F", "A", "C"], "C": ["C", "E", "G"], "Gm": ["G", "Bb", "D"], "A": ["A", "C#", "E"], "Am": ["A", "C", "E"]}
PROG = {"A": ["Dm", "Bb", "F", "C"], "B": ["Dm", "Dm", "Gm", "A"], "C": ["F", "C", "Dm", "Bb"], "D": ["Dm", "Am", "Bb", "A"]}


def hz(name, octave):
    return 440.0 * 2 ** ((NOTE[name] - 9) / 12 + (octave - 4))


def add(buf, y, t, g=1.0):
    i = int(t * SR)
    if i < len(buf):
        y = y[:len(buf) - i]
        buf[i:i + len(y)] += y * g


def pluck(f, dur=0.5):
    t = tvec(dur)
    return (np.sin(TAU * f * t) + 0.35 * np.sin(TAU * 2 * f * t) + 0.12 * np.sin(TAU * 3 * f * t)) * np.exp(-t / 0.16) * ar(len(t), 0.003, 0.03)


def mallet(f, dur=0.7):
    t = tvec(dur)
    return (np.sin(TAU * f * t) * np.exp(-t / 0.24) + 0.3 * np.sin(TAU * 4 * f * t) * np.exp(-t / 0.04)) * ar(len(t), 0.002, 0.05)


def pad(freqs, dur):
    t = tvec(dur)
    y = sum(np.sin(TAU * f * t) + np.sin(TAU * f * 1.004 * t + 1) + 0.3 * np.sin(TAU * 2 * f * t) for f in freqs)
    return filt(y, "low", 1300) * ar(len(t), 0.35, 0.45) / len(freqs)


def bass(f, dur):
    t = tvec(dur)
    return (np.sin(TAU * f * t) + 0.3 * np.sin(TAU * 2 * f * t)) * (0.6 + 0.4 * np.exp(-t / 0.25)) * ar(len(t), 0.015, 0.12)


def render_music(dur, sections, bpm, seed):
    """sections: [(start_s, name, layers, gain_db)], layers out of: pluck pad bass shaker kick mallet tremolo."""
    rs = np.random.default_rng(seed)
    beat, bar = 60 / bpm, 240 / bpm
    buf = np.zeros(int(dur * SR) + SR, np.float32)
    nbars = int(np.ceil(dur / bar))
    for b in range(nbars):
        t0 = b * bar
        sec = [s for s in sections if s[0] <= t0 + 1e-6][-1]
        _, name, layers, gdb = sec
        g = db(gdb)
        chord = CHORDS[PROG[name][b % 4]]
        tones = [hz(n, 4 if NOTE[n] < 7 else 3) for n in chord]
        if "pad" in layers:
            add(buf, pad([f / 2 for f in tones], bar + 0.4), t0, 0.5 * g)
        if "tremolo" in layers:
            y = pad(tones, bar + 0.2)
            add(buf, y * (0.55 + 0.45 * np.sin(TAU * 8 * tvec(bar + 0.2)[:len(y)])), t0, 0.6 * g)
        if "bass" in layers:
            for k in ((0, 2) if name in ("B", "D") else (0,)):
                add(buf, bass(hz(chord[0], 2), beat * 1.8), t0 + k * beat, 0.8 * g)
        for k in range(8):
            te = t0 + k * beat / 2
            if "pluck" in layers:
                add(buf, pluck(tones[(0, 2, 1, 2, 0, 2, 1, 2)[k]] * (2 if k in (3, 7) else 1)), te, (0.5 if k % 2 else 0.75) * g)
            if "shaker" in layers:
                n = int(0.05 * SR)
                add(buf, filt(rs.standard_normal(n), "high", 6000) * np.exp(-np.arange(n) / (0.012 * SR)), te, (0.1 if k % 2 == 0 else 0.2) * g)
        if "kick" in layers:
            for k in range(4):
                add(buf, fx_thud({"f": 58}, rs, dur=0.2), t0 + k * beat, 0.5 * g)
        if "mallet" in layers:
            motif = ((0, 2), (1, 1), (2, 2), (3, 0)) if b % 2 == 0 else ((0, 1), (1.5, 2), (2, 1), (3, 0))
            for k, i in motif:
                add(buf, mallet(tones[i] * 2), t0 + k * beat, 0.55 * g)
    y = filt(buf[:int(dur * SR)], "high", 45)
    st = np.stack([y, y], 1)
    st[:, 0] += 0.12 * np.roll(y, 441)                       # a touch of width
    st[:, 1] += 0.12 * np.roll(y, 613)
    return st.astype(np.float32)


def sections_from(sent, dur):
    """Map story beats (script.json 'beat' of each sentence) to music sections."""
    def first(beat, dflt):
        return next((s["start"] for s in sent if s.get("beat") == beat), dflt)
    t_conf, t_esc, t_q = first("conflict", dur * 0.28), first("escalation", dur * 0.42), first("question", dur * 0.62)
    t_exp, t_pay, t_end = first("explainer", dur * 0.66), first("payoff", dur * 0.82), first("ending", dur * 0.95)
    sec = [(0.0, "A", {"pluck"}, 0.0), (min(4.2, t_conf * 0.25), "A", {"pluck", "pad"}, 0.0), (t_conf, "A", {"pluck", "pad", "bass", "shaker"}, 1.0),
           (t_esc, "B", {"pluck", "bass", "kick", "shaker", "pad"}, 3.0), (t_q, "D", {"pad"}, -3.0), (t_exp, "C", {"mallet", "pad", "shaker"}, 0.0),
           (t_pay, "B", {"tremolo", "bass", "kick", "pluck"}, 4.0), (t_end, "C", {"mallet", "pluck", "pad", "bass"}, 1.0)]
    return sorted(sec, key=lambda s: s[0])


STYLES = list(CM.STYLES) + ["rick"]


def make_music(dur, n, sent, style, bpm, seed):
    """-> (stereo (n, 2) at 44.1 kHz, info)"""
    if style == "rick":
        bpm = bpm or 116
        return render_music(dur, sections_from(sent, dur), bpm, seed)[:n], {"style": "rick", "bpm": bpm, "meter": 4,
                                                                            "what": "fact-story-shorts minor-key bed"}
    x, info = CM.score(dur, sent, style, bpm, seed)
    return to44(x, n), info


# ------------------------------------------------------------------ report (the measures of analysis 09_audio.py)
def env50(x):
    """50 ms RMS every 10 ms of the channel mean, dBFS"""
    m = x.mean(axis=1) if x.ndim == 2 else x
    hop, win = int(0.01 * SR), int(0.05 * SR)
    c = np.concatenate([[0.0], np.cumsum(m.astype(np.float64) ** 2)])
    i = np.arange(0, max(1, len(m) - win), hop)
    return 20 * np.log10(np.maximum(np.sqrt((c[i + win] - c[i]) / win), 1e-9)), (i + win / 2) / SR


def runs(mask, min_len):
    out, start = [], None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    if start is not None and len(mask) - start >= min_len:
        out.append((start, len(mask)))
    return out


def sfx_events(env):
    """events on the effects stem: 50 ms RMS above -50 dBFS (released below -56), >= 40 ms, gaps < 80 ms merged"""
    on, keep, spans = env > -50, env > -56, []
    for a, b in runs(on, 2):
        while a > 0 and keep[a - 1]:
            a -= 1
        while b < len(env) and keep[b]:
            b += 1
        if spans and a - spans[-1][1] <= 8:
            spans[-1] = (spans[-1][0], max(b, spans[-1][1]))
        else:
            spans.append((a, b))
    return [(a, b, float(env[a:b].max())) for a, b in spans if b - a >= 4]


def voice_p50(voice):
    """median 50 ms level of the voice while it speaks (the reference's voice level measure), and the speech mask"""
    ve, _ = env50(voice)
    p90 = np.percentile(ve, 90)
    active = medfilt((ve > p90 - 32).astype(float), 5) > 0.5
    return float(np.median(ve[active])), active


def sfx_trim(vp50, se, under, iters=6):
    """the one gain (dB) that puts the median peak of the effect events `under` dB below the voice's median level.
    Events are detected at fixed dBFS thresholds, so the set changes with the trim: iterate."""
    if not under or not np.any(se > -170):
        return 0.0
    trim = 0.0
    for _ in range(iters):
        ev = sfx_events(se + trim)
        if not ev:
            break
        d = (vp50 - under) - float(np.median([e[2] for e in ev]))
        trim = float(np.clip(trim + np.clip(d, -6, 6), -15, 6))
        if abs(d) < 0.2:
            break
    return trim


def level_sfx(voice, sfx, under, iters=6):
    """trim the effects stem so the median peak of its detected events sits `under` dB below the voice's median level
    (references/sound.md: about 21 dB). One gain for the whole stem, so the balance between the cues stays the
    storyboard's."""
    if not under or not np.any(sfx):
        return sfx, 0.0
    vp50, _ = voice_p50(voice)
    trim = sfx_trim(vp50, env50(sfx)[0], under, iters)
    return (sfx * db(trim)).astype(np.float32), trim


def phrase_restore(pre, post, win=1.5, lim=4.0, k=1.0):
    """give the compressed voice back the phrase-to-phrase level of the read (the slow level change the compressor took
    out, measured over `win` s), so the compressor only evens out syllables. RICK's checklist asks for a loudness range
    of about 2 LU (1.6 - 3.2 measured); its 3.5:1 compressor alone takes a Kokoro read from about 1.8 LU to 1.1.
    k > 1 also scales the read's own phrase contour (its slow level around the median) by k: louder phrases a little
    louder, quieter ones a little quieter, never more than `lim` dB either way (the phrase ride, see phrase_ride)."""
    w = int(win * SR)

    def slow(x):
        return 10 * np.log10(uniform_filter1d(np.asarray(x, np.float64) ** 2, w, mode="nearest") + 1e-12)
    sp = slow(pre)
    g = sp - slow(post)
    g = g - np.median(g)
    if k != 1.0:
        g = g + (k - 1.0) * (sp - np.median(sp))
    g = np.clip(g, -lim, lim)
    return (post * db(g)).astype(np.float32)


def k_weight(x):
    """BS.1770 K-weighting, the two stages pyloudnorm uses (+4 dB high shelf at 1.5 kHz, Q 0.707; 38 Hz high-pass,
    Q 0.5), on each channel"""
    x = np.asarray(x, np.float64)
    a, w = 10 ** (4.0 / 40), TAU * 1500.0 / SR
    cw, al = np.cos(w), np.sin(w) / (2 / np.sqrt(2))
    s2 = 2 * np.sqrt(a) * al
    sh = ([a * ((a + 1) + (a - 1) * cw + s2), -2 * a * ((a - 1) + (a + 1) * cw), a * ((a + 1) + (a - 1) * cw - s2)],
          [(a + 1) - (a - 1) * cw + s2, 2 * ((a - 1) - (a + 1) * cw), (a + 1) - (a - 1) * cw - s2])
    w = TAU * 38.0 / SR
    cw, al = np.cos(w), np.sin(w) / (2 * 0.5)
    hp = ([(1 + cw) / 2, -(1 + cw), (1 + cw) / 2], [1 + al, -2 * cw, 1 - al])
    sos = np.array([[*(np.array(b) / aa[0]), *(np.array(aa) / aa[0])] for b, aa in (sh, hp)])
    return sosfilt(sos, x, axis=0)


def loudness_range(x):
    """EBU Tech 3342 loudness range (LU): 3 s short-term loudness every 100 ms, gated at -70 LUFS and 20 LU under their
    mean, 95th minus 10th percentile. Within 0.05 LU of ffmpeg's ebur128 on the bundled examples."""
    y = k_weight(x)
    p = (y ** 2).sum(axis=1) if y.ndim == 2 else y ** 2
    c = np.concatenate([[0.0], np.cumsum(p)])
    w, hop = 3 * SR, SR // 10
    if len(p) < w:
        return 0.0
    i = np.arange(0, len(p) - w + 1, hop)
    st = -0.691 + 10 * np.log10((c[i + w] - c[i]) / w + 1e-20)
    st = st[st > -70]
    if not len(st):
        return 0.0
    st = st[st > -0.691 + 10 * np.log10(np.mean(10 ** ((st + 0.691) / 10))) - 20]
    return float(np.percentile(st, 95) - np.percentile(st, 10))


def phrase_ride(voice_at, bed, target, k_max=2.5, tol=0.03, iters=12):
    """the phrase ride: a Kokoro read is flatter than the reference reads (its restored voice gives a mix of 1.5 - 1.6 LU
    against the reference's 2.2), so the read's own phrase contour is scaled by the smallest k >= 1 (bisection, at most
    k_max) that gives voice + bed a loudness range of `target` LU. A read that already has it is left as it is (k = 1);
    the ride never flattens a livelier read. voice_at(k) -> the levelled voice stem for that k."""
    lr = lambda v: loudness_range(v + bed)  # noqa: E731
    v1 = voice_at(1.0)
    before = lr(v1)
    info = {"target_lu": target, "k": 1.0, "lra_before_lu": round(before, 2), "lra_after_lu": round(before, 2)}
    if before >= target - tol:
        return v1, info
    lo, hi, best = 1.0, k_max, (abs(before - target), 1.0, v1, before)
    for _ in range(iters):
        k = (lo + hi) / 2
        v = voice_at(k)
        r = lr(v)
        if abs(r - target) < best[0]:
            best = (abs(r - target), k, v, r)
        if abs(r - target) <= tol:
            break
        lo, hi = (k, hi) if r < target else (lo, k)
    info.update(k=round(best[1], 4), lra_after_lu=round(best[3], 2))
    return best[2], info


def zero_peak_stamp(path):
    """libsndfile puts a PEAK chunk with the write time into float WAVs; zero the time so the same mix gives the same
    bytes on every run"""
    with open(path, "r+b") as f:
        head = f.read(256)
        i = head.find(b"PEAK", 12)
        if i >= 0 and i + 16 <= len(head):
            f.seek(i + 12)                     # 'PEAK', chunk size, version, then the 4-byte timestamp
            f.write(b"\0\0\0\0")


def video_seconds(path):
    """exact length of a video's picture stream (frames / rate), None when ffprobe cannot tell"""
    try:
        p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                            "stream=nb_read_packets,r_frame_rate,duration", "-of", "json", str(path)],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        v = json.loads(p.stdout)["streams"][0]
        num, den = v["r_frame_rate"].split("/")
        if v.get("nb_read_packets"):
            return int(v["nb_read_packets"]) * float(den) / float(num)
        return float(v["duration"]) if v.get("duration") else None
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, IndexError, ZeroDivisionError):
        return None


def ffmpeg_ebur(path):
    """ffmpeg's own EBU R128 numbers for a file: integrated, LRA, true peak"""
    try:
        p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600)
    except (OSError, subprocess.SubprocessError):
        return None
    txt = p.stderr[p.stderr.rfind("Summary:"):]

    def grab(pat):
        m = re.search(pat, txt)
        return float(m.group(1)) if m else None
    return {"integrated_lufs": grab(r"I:\s+(-?[\d.]+) LUFS"), "lra_lu": grab(r"LRA:\s+(-?[\d.]+) LU"), "true_peak_dbtp": grab(r"Peak:\s+(-?[\d.]+) dBFS")}


def measure(voice, music, sfx, mix, gain_db, dur, cue_rows):
    """the targets of references/sound.md, measured on the stems at mix gain"""
    g = db(gain_db)
    ve, t = env50(voice * g)
    me, _ = env50(music * g)
    se, _ = env50(sfx * g)
    p90 = np.percentile(ve, 90)
    active = medfilt((ve > p90 - 32).astype(float), 5) > 0.5
    vp50 = float(np.median(ve[active]))
    ev = sfx_events(se)
    peaks = np.array([e[2] for e in ev]) if ev else np.array([])
    cue_lv = []
    for r in cue_rows:                                      # each cue's own loudest 50 ms in the effects stem
        a = int(np.searchsorted(t, r["t"] - 0.02))
        b = int(np.searchsorted(t, r["t"] + 0.6))
        if b > a:
            cue_lv.append(float(se[a:b].max()))
    cue_lv = np.array(cue_lv)
    mid, side = mix.mean(axis=1), (mix[:, 0] - mix[:, 1]) / 2
    win2 = int(2.0 / 0.01)
    m2 = [float(np.median(me[i:i + win2])) for i in range(0, len(me) - win2 + 1, win2)]
    loud = me > (np.max(me) - 60)
    first_music = float(t[np.argmax(loud)]) if loud.any() else None
    last_music = float(t[len(loud) - 1 - np.argmax(loud[::-1])]) if loud.any() else None
    mo = me[active[:len(me)]]
    vo = ve[active]
    corr = float(np.corrcoef(vo, mo)[0, 1]) if len(vo) > 10 and np.std(mo) > 0 else None
    drop = [(round(float(t[a]), 2), round((b - a) * 0.01, 2)) for a, b in runs(me < -58, 25)]
    return {
        "voice_p50_dbfs": round(vp50, 1),
        "voice_minus_music_during_speech_db": round(vp50 - float(np.median(me[active])), 1),
        "music_level_sd_2s_db": round(float(np.std(m2)), 2) if len(m2) > 2 else None,
        "music_starts_s": None if first_music is None else round(first_music, 2),
        "music_stops_before_end_s": None if last_music is None else round(dur - last_music, 2),
        "music_dropouts_below_-58dbfs_ge_250ms": drop,
        "music_follows_voice_corr": None if corr is None else round(corr, 2),
        "sfx_events": len(ev), "sfx_events_per_10s": round(len(ev) / dur * 10, 2),
        "sfx_events_per_10s_windows": window_counts(ev, t, dur),
        "sfx_event_peak_median_dbfs": round(float(np.median(peaks)), 1) if len(peaks) else None,
        "sfx_event_peak_median_minus_voice_p50_db": round(float(np.median(peaks)) - vp50, 1) if len(peaks) else None,
        "sfx_events_within_10db_of_voice": int((peaks > vp50 - 10).sum()) if len(peaks) else 0,
        "sfx_loudest_event_minus_voice_p50_db": round(float(peaks.max()) - vp50, 1) if len(peaks) else None,
        "sfx_cue_peak_median_minus_voice_p50_db": round(float(np.median(cue_lv)) - vp50, 1) if len(cue_lv) else None,
        "sfx_cues_within_10db_of_voice": int((cue_lv > vp50 - 10).sum()) if len(cue_lv) else 0,
        "sfx_time_active_frac": round(float(sum(b - a for a, b, _ in ev) * 0.01 / dur), 3) if ev else 0.0,
        "stereo_side_minus_mid_db": round(float(10 * np.log10(np.mean(side ** 2) / (np.mean(mid ** 2) + 1e-18) + 1e-18)), 1),
    }


# ------------------------------------------------------------------ targets (references/sound.md "Targets for your own mix")
def targets(rep, sent):
    """ok / OFF for every target mix.py is responsible for, with the reference value; density and key hits also depend
    on the storyboard's cues, the head and tail on the narration"""
    L, e = rep["levels"], rep.get("ffmpeg_ebur128_mix_wav") or {}
    head = sent[0]["start"] if sent else None
    tail = rep["duration_s"] - sent[-1]["end"] if sent else None

    def row(name, v, ok, ref, note=""):
        return {"target": name, "value": v, "verdict": "n/a" if v is None else ("ok" if ok else "OFF"), "ref": ref, **({"fix": note} if note else {})}
    dens = L["sfx_events_per_10s"]
    win = L.get("sfx_events_per_10s_windows") or []
    busy = ", ".join(f"{10 * i}-{10 * i + 10} s: {c}" for i, c in sorted(enumerate(win), key=lambda x: -x[1])[:2])
    near = L["sfx_events_within_10db_of_voice"]
    return [
        row("integrated loudness (LUFS)", rep["mix_lufs"], abs(rep["mix_lufs"] + 14.1) <= 0.2, "-14.1"),
        row("true peak (dBTP)", rep["true_peak_dbtp"], rep["true_peak_dbtp"] <= -2.1 + 0.005, "<= -2.1"),
        row("format", f'{rep["sample_rate"]} Hz, {rep["channels"]} ch', rep["sample_rate"] == 44100 and rep["channels"] == 2, "44100 Hz stereo"),
        row("loudness range (LU, ffmpeg)", e.get("lra_lu"), e.get("lra_lu") is not None and 1.6 <= e["lra_lu"] <= 3.2, "about 2.2 (1.6 - 3.2)",
            "" if e.get("lra_lu") is not None and 1.6 <= e["lra_lu"] <= 3.2 else
            "set by the voice (the bed and the effects are level by design; the phrase ride widens a flat read to --lra "
            "unless --no-phrase or --lra 0, up to a factor of 2.5): a livelier read or your own recording raises it"),
        row("music under the voice (LU)", rep["voice_minus_music_lu"], 19.0 <= rep["voice_minus_music_lu"] <= 20.0, "19 - 20", "--music-lu"),
        row("music starts (s)", L["music_starts_s"], L["music_starts_s"] is not None and L["music_starts_s"] <= 0.1, "0.04 (with the first frame)"),
        row("music stops before the end (s)", L["music_stops_before_end_s"],
            L["music_stops_before_end_s"] is not None and L["music_stops_before_end_s"] <= 0.25, "0.15 (runs to the end)"),
        row("music drop-outs", len(L["music_dropouts_below_-58dbfs_ge_250ms"]), not L["music_dropouts_below_-58dbfs_ge_250ms"], "none"),
        row("music follows the voice (ducking corr)", L["music_follows_voice_corr"],
            L["music_follows_voice_corr"] is not None and -0.22 <= L["music_follows_voice_corr"] <= 0.31, "0.05 (-0.22 - 0.31): never ducked"),
        row("typical effect peak under the voice (dB)", L["sfx_event_peak_median_minus_voice_p50_db"],
            L["sfx_event_peak_median_minus_voice_p50_db"] is not None and -23.0 <= L["sfx_event_peak_median_minus_voice_p50_db"] <= -19.0,
            "about -21", "--sfx-under"),
        row("effects per 10 s", dens, 5.0 <= dens <= 7.0, "5 - 7 (5.9; 4.1 - 8.5 over the 20 videos)",
            (("thinning is off (--sfx-density 0): leave the flag out and mix.py thins repeats and quiet one-shots, or "
              f"cut cues in the storyboard's densest windows ({busy})") if "actions" not in rep.get("sfx_density", {}) else
             ("mix.py thinned what it may (sfx_density.actions); what is left are beds, key hits and overlapping sounds: "
              f"cut cues in the storyboard's densest windows ({busy})")) if dens > 7.0 else
            ("add effects for things that happen in the picture" if dens < 5.0 else "")),
        row("effects within 10 dB of the voice", near, 1 <= near <= 8, "about 6 key hits (1 - 12)",
            "" if 1 <= near <= 8 else "the storyboard's loudest cues (gain) are the key hits: raise or lower a few"),
        row("first word (s)", head, head is not None and 0.08 <= head <= 0.12, "0.08 - 0.12 (voice.py --head)"),
        row("after the last word (s)", None if tail is None else round(tail, 3), tail is not None and 0.15 <= tail <= 0.3,
            "0.15 - 0.3 (reference 0.18, 0.04 - 0.34; voice.py --tail 0.15 - 0.25, the aligner's word end is a little early)"),
    ]


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("project")
    ap.add_argument("--style", default="bed", choices=STYLES, help="music bed (see the top of this file)")
    ap.add_argument("--bpm", type=float, default=None, help="music tempo (default: the style's, 115 for bed)")
    ap.add_argument("--music-lu", dest="music_lu", type=float, default=19.4, help="music this many LU under the voice")
    ap.add_argument("--lufs", type=float, default=-14.1)
    ap.add_argument("--peak", type=float, default=-2.1, help="true-peak ceiling, dBTP")
    ap.add_argument("--sfx-under", dest="sfx_under", type=float, default=21.0,
                    help="typical effect peak this many dB under the voice's median level (0 = keep the storyboard's levels)")
    ap.add_argument("--sfx-db", dest="sfx_db", type=float, default=0.0, help="trim for all effects on top, dB")
    ap.add_argument("--sfx-density", dest="sfx_density", type=float, default=6.0,
                    help="thin the storyboard's effects to this many events per 10 s (reference 5.9; 0 = play every cue)")
    ap.add_argument("--sfx-cap", dest="sfx_cap", type=int, default=8,
                    help="and to at most this many events in any 10 s window (the reference's busiest video: 8.5)")
    ap.add_argument("--no-phrase", dest="no_phrase", action="store_true",
                    help="voice chain without the phrase-level restore after the compressor (RICK's chain alone)")
    ap.add_argument("--lra", type=float, default=2.0,
                    help="loudness range (LU) the phrase ride aims the mix at (reference 2.2, 1.6 - 3.2); it only ever "
                         "widens a flat read; 0 = restore only (a Kokoro read then ends at 1.5 - 1.6 LU)")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--no-video", action="store_true")
    ap.add_argument("--video", default="video.mp4", help="picture to add the sound to (a preview must start at frame 0)")
    a = ap.parse_args()
    proj = Path(a.project)
    sent = json.loads((proj / "sentences.json").read_text(encoding="utf-8"))
    tl = json.loads((proj / "timeline.json").read_text(encoding="utf-8"))
    v, sr = sf.read(proj / "voice_dry.wav", dtype="float32")
    if v.ndim > 1:
        v = v.mean(axis=1)
    assert sr == SR, f"voice_dry.wav is {sr} Hz; voice.py writes {SR} Hz"
    dur = len(v) / SR
    n = len(v)
    # voice: high-pass, warmth, air, 3.5:1 compression, then level
    v = filt(v, "high", 70)
    v = biquad(v, "peak", 210, 2.0, 0.9)
    v = biquad(v, "peak", 900, -1.5, 1.0)
    v = biquad(v, "high", 6500, 3.5, 0.7)
    vc = compress(v, thr=-26, ratio=3.5)

    def voice_at(k):
        x = vc if a.no_phrase else phrase_restore(v, vc, k=k)
        x = np.stack([x, x], 1)
        return (x * db(a.lufs - 0.2 - lufs(x))).astype(np.float32)
    voice = voice_at(1.0)
    music, minfo = make_music(dur, n, sent, a.style, a.bpm, a.seed)
    music *= db(lufs(voice) - a.music_lu - lufs(music))
    units, unknown = prepare_sfx(tl["sfx"], dur, a.seed)
    density = plan_density(units, voice, dur, a.sfx_under, a.sfx_density, a.sfx_cap) if a.sfx_density > 0 else None
    sfx_raw = mix_units(units, n)
    cue_rows = [u["row"] for u in units if u["y"] is not None]
    sfx, sfx_trim = level_sfx(voice, sfx_raw, a.sfx_under)
    sfx = sfx * db(a.sfx_db)
    ride = None
    if not a.no_phrase and a.lra > 0:                          # the phrase ride against the bed it will play over
        voice, ride = phrase_ride(voice_at, music + sfx, a.lra)
        if ride["k"] != 1.0:                                   # the effects follow the ridden voice's median level
            sfx, sfx_trim = level_sfx(voice, sfx_raw, a.sfx_under)
            sfx = sfx * db(a.sfx_db)
    mix = voice + music + sfx
    pre = lufs(mix)
    mix *= db(a.lufs - pre)
    for _ in range(4):                                         # limiter, then re-level; converges in 2-3 passes
        mix = limit(mix, a.peak - 0.15)
        mix *= db(np.clip(a.lufs - lufs(mix), -2, 2))
    mix = limit(mix, a.peak - 0.05)
    over = true_peak_db(mix) - a.peak
    if over > 0:                                               # gain smoothing can let a few hundredths of a dB through
        mix *= db(-over)
    m10 = int(0.01 * SR)
    mix[-m10:] *= np.linspace(1, 0, m10)[:, None]
    for name, x in (("voice", voice), ("music", music), ("sfx", sfx), ("mix", mix)):
        # the stems are pre-master (the voice's sample peaks sit above 0 dBFS before the limiter): float, never clipped
        sf.write(proj / f"{name}.wav", x, SR, subtype="PCM_24" if name == "mix" else "FLOAT")
        zero_peak_stamp(proj / f"{name}.wav")
    gain_db = lufs(mix) - pre                                  # what the master stage did to the sum, for the report
    used = {}
    for un in units:
        r = un["row"]
        u = used.setdefault(r["type"], {"cues": 0, "source": r["source"],
                                        "generator": CS.MAPPING.get(r["generator"], r["generator"]) if r["source"] == "cartoon-3d-short" else "fact-story-shorts synthesis (mix.py fx_%s)" % r["type"]})
        if r.get("dropped"):
            u["left_out"] = u.get("left_out", 0) + 1
        else:
            u["cues"] += 1
        if r.get("thin", 1) > 1:
            u["thinned"] = u.get("thinned", 0) + 1
    rep = {"duration_s": round(dur, 3), "mix_lufs": round(lufs(mix), 2), "true_peak_dbtp": round(true_peak_db(mix), 2), "voice_lufs": round(lufs(voice), 2),
           "music_lufs": round(lufs(music), 2), "sfx_cues": len(tl["sfx"]), "bpm": minfo.get("bpm"),
           "sample_rate": SR, "channels": 2, "style": minfo.get("style"), "music": minfo.get("what"), "seed": a.seed,
           "voice_minus_music_lu": round(lufs(voice) - lufs(music), 2), "sfx_lufs": round(lufs(sfx), 2) if np.any(sfx) else None,
           "master_gain_db": round(gain_db, 2), "sfx_under_target_db": a.sfx_under, "sfx_auto_trim_db": round(sfx_trim, 2),
           "sfx_trim_db": a.sfx_db,
           "levels": measure(voice, music, sfx, mix, gain_db, dur, cue_rows),
           "ffmpeg_ebur128_mix_wav": ffmpeg_ebur(proj / "mix.wav"),
           "music_sections": minfo.get("sections"),
           "sfx_cues_played": len(cue_rows), "sfx_unknown_types": unknown,
           "sfx_density": density if density is not None else {"rule": "off (--sfx-density 0): every cue as written"},
           "voice_phrase_restore": not a.no_phrase,
           "voice_phrase_ride": ride if ride is not None else {"rule": "off (--no-phrase or --lra 0)"},
           "ffmpeg_ebur128_voice_wav": ffmpeg_ebur(proj / "voice.wav"),
           "sfx_types_used": used,
           "sfx_mapping": dict(CS.MAPPING)}
    rep["targets"] = targets(rep, sent)
    (proj / "mix_report.json").write_text(json.dumps(rep, indent=1), encoding="utf-8", newline="\n")
    short = {k: rep[k] for k in ("duration_s", "mix_lufs", "true_peak_dbtp", "voice_lufs", "music_lufs", "sfx_cues", "bpm", "style")}
    print(json.dumps(short))
    if density is not None:
        b, f = density["before"], density["after"]
        print(f"effects density: {b['events']} events ({b['per_10s']} per 10 s) -> {f['events']} ({f['per_10s']}); "
              f"{density['repeats_thinned']} repeats thinned, {density['cues_left_out']} of {density['cues_in']} cues left out "
              "(mix_report.json 'sfx_density')")
    off = [r for r in rep["targets"] if r["verdict"] == "OFF"]
    print(f"targets: {sum(r['verdict'] == 'ok' for r in rep['targets'])} ok, {len(off)} OFF (mix_report.json 'targets')")
    for r in off:
        print(f"  OFF {r['target']}: {r['value']} (ref {r['ref']})" + (f" - {r['fix']}" if r.get("fix") else ""))
    if not a.no_video and (proj / a.video).exists():
        out = proj / ("final.mp4" if a.video == "video.mp4" else Path(a.video).stem + "_sound.mp4")
        vdur = video_seconds(proj / a.video)                   # -t, not -shortest: with -c:v copy -shortest drops the last frames
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(proj / a.video), "-i", str(proj / "mix.wav"), "-map", "0:v:0", "-map", "1:a:0",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100", *(["-t", f"{vdur:.6f}"] if vdur else ["-shortest"]),
                        "-movflags", "+faststart", str(out)], check=True)
        print("wrote", out)


if __name__ == "__main__":
    main()
