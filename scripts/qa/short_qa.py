#!/usr/bin/env python3
"""Frame-by-frame QA of a rendered vertical short (cartoon-3d-short's short_qa, numpy + ffmpeg only).

  short_qa.py P                                   P/final.mp4 (else P/video.mp4); takes, dissolves, cuts, kicks and
                                                  flashes from P/timeline.json; writes P/qa/
  short_qa.py P --video preview.mp4 [--first-frame 0]   a preview of P (its first frame = timeline frame --first-frame)
  short_qa.py <video.mp4> <outdir> [shots.json]   any video (the cartoon-3d-short form)
      shots.json: {"shots": [{"id":1,"a":0,"b":130}, ...], "xfade": [[a,b], ...], "flash": [a,b] | "flashes": [[a,b]],
                   "planned": [[a,b], ...]}

Every frame at 30 fps: specs, loudness (EBU R128 integrated / LRA / true peak against the fact-story-shorts targets),
silences, per-frame luma / saturation / motion, black, white, frozen (12 frames or more without change) and popping
frames (a frame difference over 3x the local median + 1, ignoring planned dissolves, cuts, kicks and flashes), per-take
colour stats and 2 s contact sheets (60 frames each, frame numbers burned in for the reviewer only).
With captions (P/captions.json, or --caption-band) the caption band is left out of the motion, frozen and pop measures,
so a caption switch is not a pop and a frozen picture under changing captions is still caught.
Writes <out>/report.md, perframe.npz, sheet_NNNN.jpg.
Exit code: 0 clean, 1 a black, white, frozen or popping frame was found (or no video / no frames / no ffmpeg),
2 bad arguments.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np

for _s in (sys.stdout, sys.stderr):           # Windows consoles and pipes are not UTF-8 by default
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass
sys.path.insert(0, str(Path(__file__).resolve().parent))
import qaio  # noqa: E402

FPS = 30
FLASH_FRAMES = 4            # stage.js FLASH (1, .75, .45, .2)
KICK_FRAMES = 8             # a CAS impact kick jolts and settles over 7 frames (+1, as cartoon-3d-short's shots script)
CAPTION_BAND = (0.675, 0.745)   # stage.js captionY 1378 / 1920, 74 px Archivo 800, stroke and shadow: rows of H
TARGET_LUFS, TARGET_TP = -14.1, -2.1


def first_frame(t, fps=FPS):
    """the first frame that shows something starting at time t, by the renderer's rule: stage.js draws frame f at
    t = f / FPS and switches take (takes[i+1].start <= t) and shot (shots[i+1].t <= t) there, and camera.js starts a kick
    at floor((t - k.t) * FPS + 1e-6) = 0, so the first new frame is ceil(t * FPS - 1e-6), not round(t * FPS)"""
    return math.ceil(t * fps - 1e-6)


def first_frames(t, fps=FPS):
    """(lo, hi): the first frame of an event at time t read from timeline.json, which keeps times to 1 ms (toFixed(3)),
    so the renderer's real time is t +- 0.5 ms; lo < hi only when that half millisecond straddles a frame boundary"""
    return first_frame(t - 0.0005, fps), first_frame(t + 0.0005, fps)


def shots_from_timeline(tl, first=0):
    """the cartoon-3d-short shots.json from the renderer's timeline.json (frame numbers in the video's own count)"""
    fps = tl.get("fps", FPS)
    f = lambda t: first_frame(t, fps) - first  # noqa: E731
    span = lambda t: [x - first for x in first_frames(t, fps)]  # noqa: E731
    takes = tl.get("takes", [])
    shots, xfade, planned = [], [], []
    for i, tk in enumerate(takes):
        a, b = f(tk["start"]), f(tk["end"])
        shots.append({"id": i + 1, "name": tk.get("id", str(i + 1)), "a": a, "b": b})
        if i and tk.get("join") == "dissolve":
            h = int(tk.get("joinFrames", 10)) // 2
            xfade.append([a - h, a + h])
        elif i:
            lo, hi = span(tk["start"])
            if hi > lo:                                   # a hard-cut take start on a frame boundary: plan both frames
                planned.append([lo, hi])
        for s in tk.get("shots", []):                     # a shot inside a take with no move time is a hard cut
            if not s.get("move") and s["t"] > tk["start"] + 1e-3:
                planned.append(span(s["t"]))
    for k in tl.get("kicks", []):
        lo, hi = span(k["t"])
        planned.append([lo, hi + KICK_FRAMES])
    flashes = [[f0 - first, f0 - first + FLASH_FRAMES] for f0 in tl.get("flashes", [])]
    return {"shots": shots, "xfade": xfade, "flashes": flashes, "planned": planned}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("target", help="project folder P, or a video file")
    ap.add_argument("outdir", nargs="?", help="output folder (default P/qa, or <video folder>/qa)")
    ap.add_argument("shots", nargs="?", help="shots.json (default: from P/timeline.json)")
    ap.add_argument("--video", help="video inside P to check (default final.mp4, else video.mp4)")
    ap.add_argument("--out", help="output folder (same as the second positional)")
    ap.add_argument("--shots", dest="shots_opt", help="shots.json (same as the third positional)")
    ap.add_argument("--first-frame", dest="first", type=int, default=0, help="timeline frame of the video's first frame (previews)")
    ap.add_argument("--caption-band", dest="band", help="rows left out of the motion measures, as fractions of H, e.g. 0.675:0.745")
    ap.add_argument("--no-caption-mask", dest="nomask", action="store_true", help="measure motion over the whole frame")
    a = ap.parse_args()
    qaio.need_ffmpeg()
    tgt = Path(a.target)
    proj = tgt if tgt.is_dir() else None
    if proj:
        if a.video:
            vid = proj / a.video if not Path(a.video).is_absolute() else Path(a.video)
        else:
            vid = next((proj / n for n in ("final.mp4", "video.mp4") if (proj / n).exists()), proj / "final.mp4")
    else:
        vid = tgt
    if not vid.exists():
        raise SystemExit(f"no video: {vid} (render it, or name one with --video)")
    out = Path(a.out or a.outdir or ((proj or vid.parent) / "qa"))
    out.mkdir(parents=True, exist_ok=True)
    shots_path = a.shots_opt or a.shots
    if shots_path:
        meta = json.loads(Path(shots_path).read_text(encoding="utf-8"))
    elif proj and (proj / "timeline.json").exists():
        meta = shots_from_timeline(json.loads((proj / "timeline.json").read_text(encoding="utf-8")), a.first)
    else:
        meta = {}
    band = None
    if a.band:
        band = tuple(float(v) for v in a.band.split(":"))
    elif proj and (proj / "captions.json").exists() and not a.nomask:
        band = CAPTION_BAND
    if a.nomask:
        band = None

    shots = meta.get("shots", [])
    planned = set()
    spans = meta.get("xfade", []) + meta.get("planned", []) + ([meta["flash"]] if "flash" in meta else []) + meta.get("flashes", [])
    for s0, s1 in spans:
        planned.update(range(s0 - 1, s1 + 1))
    for s in shots:
        planned.update((s["a"] - 1, s["a"]))
    R = []

    pr = qaio.probe(vid)
    v = next(s for s in pr["streams"] if s["codec_type"] == "video")
    au = [s for s in pr["streams"] if s["codec_type"] == "audio"]
    R.append(f"VIDEO {vid}")
    R.append(f"SPECS {v['width']}x{v['height']} {v['r_frame_rate']} fps, {v.get('nb_frames')} frames, {float(pr['format']['duration']):.3f} s; audio: "
             + (", ".join(f"{s['codec_name']} {s.get('sample_rate')} Hz {s.get('channels')}ch" for s in au) if au else "NONE"))
    loud = {}
    if au:
        e = qaio.run("ffmpeg", "-hide_banner", "-nostats", "-i", vid, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-").stderr
        tail = e[e.rfind("Summary:"):]
        lines = [ln.strip() for ln in tail.splitlines() if ln.strip().startswith(("I:", "LRA:", "Peak:"))]
        for ln in lines:
            try:
                loud[ln.split(":")[0]] = float(ln.split(":")[1].split()[0])
            except (IndexError, ValueError):
                pass
        verdict = []
        if "I" in loud:
            verdict.append(f"integrated {'ok' if abs(loud['I'] - TARGET_LUFS) <= 0.2 else 'OFF'} (target {TARGET_LUFS})")
        if "Peak" in loud:
            verdict.append(f"true peak {'ok' if loud['Peak'] <= TARGET_TP + 0.05 else 'OFF'} (target <= {TARGET_TP})")
        R.append("LOUDNESS " + " | ".join(lines) + ("  -> " + ", ".join(verdict) if verdict else ""))
        e = qaio.run("ffmpeg", "-hide_banner", "-nostats", "-i", vid, "-map", "0:a:0", "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-").stderr
        R.append("SILENCES " + ("; ".join(ln.split("] ")[-1] for ln in e.splitlines() if "silence_" in ln) or "none"))

    W, H = 180, 320
    cw, ch = 108, 192
    y0, y1 = (int(round(band[0] * H)), int(round(band[1] * H))) if band else (0, 0)
    keep = np.ones(H, bool)
    keep[y0:y1] = False
    wts = np.array([0.2126, 0.7152, 0.0722], np.float32)
    st = {k: [] for k in ("mean", "std", "p2", "p98", "sat")}
    diff, thumbs, prev = [], [], None
    for F in qaio.frames(vid, W, H):
        f32 = F.astype(np.float32) / 255
        luma = f32 @ wts
        mx, mn = f32.max(-1), f32.min(-1)
        sat = np.where(mx > 0.06, (mx - mn) / np.maximum(mx, 1e-6), 0)
        L = luma.reshape(len(F), -1)
        st["mean"].append(L.mean(1))
        st["std"].append(L.std(1))
        st["p2"].append(np.percentile(L, 2, 1))
        st["p98"].append(np.percentile(L, 98, 1))
        st["sat"].append(sat.reshape(len(F), -1).mean(1))
        Fm = F[:, keep].astype(np.int16)
        seq = Fm if prev is None else np.concatenate([prev[None], Fm])
        if len(seq) > 1:
            diff.append(np.abs(np.diff(seq, axis=0)).mean(axis=(1, 2, 3)))
        prev = Fm[-1]
        thumbs.extend(qaio.resize(f, cw, ch) for f in F)
    n = len(thumbs)
    if n == 0:
        raise SystemExit(f"no frames decoded from {vid}")
    stats = {k: np.concatenate(vv) for k, vv in st.items()}
    diff = np.concatenate(diff) if diff else np.zeros(0)
    med = np.array([np.median(diff[max(0, i - 8):i + 9]) for i in range(len(diff))])
    pops = [i + 1 for i in range(len(diff)) if diff[i] > 3 * med[i] + 1.0 and (i + 1) not in planned]
    black = [i for i in range(n) if stats["mean"][i] < 0.04]
    white = [i for i in range(n) if stats["mean"][i] > 0.93 and i not in planned]
    frozen, run_start = [], None
    for i in range(len(diff)):
        if diff[i] < 0.02:
            run_start = i if run_start is None else run_start
        else:
            if run_start is not None and i - run_start >= 12:
                frozen.append((run_start, i))
            run_start = None
    if run_start is not None and len(diff) - run_start >= 12:
        frozen.append((run_start, len(diff)))
    off = a.first
    fr = lambda xs: [x + off for x in xs]  # noqa: E731
    R.append(f"FRAMES {n}{f' (timeline frames {off}-{off + n - 1})' if off else ''}; black {fr(black)[:20]}; unplanned white {fr(white)[:20]}; "
             f"frozen spans >=12f {[(s0 + off, s1 + off) for s0, s1 in frozen][:20]}")
    R.append(f"POPS (unplanned frame-diff spikes > 3x local median): {fr(pops)[:40]}")
    if len(diff):
        R.append(f"MOTION mean diff {diff.mean():.2f}; frames with diff<0.3 (held): {int((diff < 0.3).sum())} ({(diff < 0.3).mean() * 100:.0f}%)"
                 + (f"; caption band rows {band[0]:.3f}-{band[1]:.3f} of H left out" if band else ""))
    R.append(f"PLANNED (not flagged): {len(meta.get('xfade', []))} dissolves, {len(meta.get('planned', []))} cuts / kicks, "
             f"{len(meta.get('flashes', [])) + (1 if 'flash' in meta else 0)} flashes, {len(shots)} take starts")

    R.append("\nPER SHOT  (luma mean / std / p2 / p98 / saturation mean, medians over the shot)")
    for s in shots or [{"id": 0, "a": 0, "b": n}]:
        s0, s1 = max(0, s["a"]), min(s["b"], n)
        if s0 >= s1:
            continue
        nm = f" {s['name']}" if s.get("name") else ""
        R.append(f"  shot {s['id']:>2}{nm} f{s0 + off}-{s1 - 1 + off}: " + " / ".join(f"{np.median(stats[k][s0:s1]):.3f}" for k in ("mean", "std", "p2", "p98", "sat")))
    np.savez(out / "perframe.npz", diff=diff, **stats)

    # 2 s contact sheets, 10 x 6 frames of 108x192 each
    sheets = []
    for k in range(0, n, 60):
        S = np.zeros((ch * 6, cw * 10, 3), np.uint8)
        for j in range(min(60, n - k)):
            x, y = (j % 10) * cw, (j // 10) * ch
            S[y:y + ch, x:x + cw] = thumbs[k + j]
            qaio.label(S, x, y, str(k + j + off), scale=2)
        p = out / f"sheet_{k + off:04d}.jpg"
        qaio.write_image(p, S, quality=85)
        sheets.append(p.name)
    R.append(f"\nSHEETS {len(sheets)} in {out} ({sheets[0]} ... {sheets[-1]})")
    flagged = bool(black or white or frozen or pops)
    R.append("VERDICT " + ("FLAGGED: fix every frame listed above" if flagged else "clean: no black, white, frozen or popping frames"))
    (out / "report.md").write_text("\n".join(R) + "\n", encoding="utf-8", newline="\n")
    print("\n".join(R))
    return 1 if flagged else 0


if __name__ == "__main__":
    sys.exit(main())
