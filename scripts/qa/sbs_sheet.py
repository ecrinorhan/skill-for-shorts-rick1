#!/usr/bin/env python3
"""Side-by-side review sheet (cartoon-3d-short's sbs_sheet, numpy + ffmpeg only): row 1 = our frames, row 2 = reference
frames, all scaled to the same height (Lanczos), 8 px between pictures, 16 px between rows, on white.

  sbs_sheet.py out.jpg --ours a.jpg b.png ... --ref r1.jpg r2.jpg ... [--h 640]

Any picture ffmpeg reads (jpg, png, a video's first frame). Paths may hold spaces and any characters.
Exit code: 0 sheet written (or --help), 1 a picture missing or unreadable / no ffmpeg, 2 no arguments.
"""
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


def row(paths, h):
    ims = [qaio.read_image(p, h=h) for p in paths]
    r = np.full((h, sum(im.shape[1] for im in ims) + 8 * (len(ims) - 1), 3), 255, np.uint8)
    x = 0
    for im in ims:
        r[:, x:x + im.shape[1]] = im
        x += im.shape[1] + 8
    return r


def main():
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__)
        return 0 if args else 2
    out, rows, cur, h = args[0], {"--ours": [], "--ref": []}, None, 640
    i = 1
    while i < len(args):
        a = args[i]
        if a in rows:
            cur = a
        elif a == "--h":
            h = int(args[i + 1])
            i += 1
        elif cur is None:
            raise SystemExit(f"{a}: put pictures after --ours or --ref")
        else:
            rows[cur].append(a)
        i += 1
    for p in rows["--ours"] + rows["--ref"]:
        if not Path(p).exists():
            raise SystemExit(f"no such picture: {p}")
    qaio.need_ffmpeg()
    rs = [row(rows[k], h) for k in ("--ours", "--ref") if rows[k]]
    if not rs:
        raise SystemExit("no pictures given (--ours ... --ref ...)")
    W = max(r.shape[1] for r in rs)
    S = np.full((sum(r.shape[0] for r in rs) + 16 * (len(rs) - 1), W, 3), 255, np.uint8)
    y = 0
    for r in rs:
        S[y:y + r.shape[0], :r.shape[1]] = r
        y += r.shape[0] + 16
    qaio.write_image(out, S, quality=88)
    print(out, (S.shape[1], S.shape[0]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
