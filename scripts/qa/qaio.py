# Image and video I/O for the QA scripts with numpy + ffmpeg only (no Pillow / OpenCV needed): probe, decode frames
# and pictures to RGB arrays, encode JPEG / PNG, resize, burn small frame numbers. Paths may contain any characters.
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np


def run(*cmd, binary=False):
    """run a command; text output decoded as UTF-8 (Windows consoles are not)"""
    if binary:
        return subprocess.run([str(c) for c in cmd], capture_output=True)
    return subprocess.run([str(c) for c in cmd], capture_output=True, text=True, encoding="utf-8", errors="replace")


def need_ffmpeg():
    for t in ("ffmpeg", "ffprobe"):
        if not shutil.which(t):
            raise SystemExit(f"{t} is not on the PATH (see scripts/install.py)")


def probe(path):
    """ffprobe as a dict (streams + format)"""
    p = run("ffprobe", "-v", "error", "-show_entries",
            "stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels:format=duration", "-of", "json", path)
    if p.returncode != 0:
        raise SystemExit(f"ffprobe could not read {path}: {p.stderr.strip()[-300:]}")
    return json.loads(p.stdout)


def video_size(path):
    v = next(s for s in probe(path)["streams"] if s["codec_type"] == "video")
    return int(v["width"]), int(v["height"])


def fps_of(path):
    v = next(s for s in probe(path)["streams"] if s["codec_type"] == "video")
    a, b = v["r_frame_rate"].split("/")
    return float(a) / float(b)


def frames(path, w, h, chunk=120):
    """yield uint8 arrays (k, h, w, 3) of every frame, scaled with area averaging, `chunk` frames at a time"""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo",
                          "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    size = w * h * 3
    try:
        while True:
            buf = p.stdout.read(size * chunk)
            if not buf:
                break
            k = len(buf) // size
            if k:
                yield np.frombuffer(buf[:k * size], np.uint8).reshape(k, h, w, 3)
            if len(buf) < size * chunk:
                break
    finally:
        p.stdout.close()
        p.wait()


def read_image(path, h=None, w=None):
    """any picture ffmpeg reads -> uint8 (h, w, 3); with h (and/or w) it is resized (Lanczos), keeping the aspect"""
    W, H = video_size(path)
    if h and not w:
        w = max(2, round(W * h / H))
    elif w and not h:
        h = max(2, round(H * w / W))
    w, h = (w or W), (h or H)
    p = run("ffmpeg", "-v", "error", "-i", path, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
            binary=True)
    if p.returncode != 0 or len(p.stdout) < w * h * 3:
        raise SystemExit(f"could not read {path}: {p.stderr.decode('utf-8', 'replace').strip()[-300:]}")
    return np.frombuffer(p.stdout[:w * h * 3], np.uint8).reshape(h, w, 3)


def read_frame(video, n, fps, h=None):
    """frame n of a video as uint8 (h, w, 3) (exact: decodes up to the frame's time)"""
    W, H = video_size(video)
    w = max(2, round(W * h / H)) if h else W
    h = h or H
    p = run("ffmpeg", "-v", "error", "-ss", f"{(n + 0.5) / fps:.4f}", "-i", video, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=lanczos",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-", binary=True)
    if p.returncode != 0 or len(p.stdout) < w * h * 3:
        raise SystemExit(f"could not read frame {n} of {video}")
    return np.frombuffer(p.stdout[:w * h * 3], np.uint8).reshape(h, w, 3)


def write_image(path, img, quality=88):
    """uint8 (h, w, 3) -> .jpg (quality 0-100, like Pillow's) or .png, via ffmpeg"""
    img = np.ascontiguousarray(img, np.uint8)
    h, w = img.shape[:2]
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    q = ["-q:v", str(int(round(2 + (100 - quality) / 100 * 29))), "-pix_fmt", "yuvj444p"] if str(path).lower().endswith((".jpg", ".jpeg")) else []
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-i", "-", "-frames:v", "1", *q,
                        str(path)], input=img.tobytes(), capture_output=True)
    if p.returncode != 0:
        raise SystemExit(f"could not write {path}: {p.stderr.decode('utf-8', 'replace').strip()[-300:]}")


def resize(img, w, h):
    """bilinear resize of uint8 (H, W, 3) (for review sheets)"""
    H, W = img.shape[:2]
    ys = np.clip((np.arange(h) + 0.5) * H / h - 0.5, 0, H - 1)
    xs = np.clip((np.arange(w) + 0.5) * W / w - 0.5, 0, W - 1)
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    y1, x1 = np.minimum(y0 + 1, H - 1), np.minimum(x0 + 1, W - 1)
    fy, fx = (ys - y0)[:, None, None], (xs - x0)[None, :, None]
    a = img.astype(np.float32)
    top = a[y0][:, x0] * (1 - fx) + a[y0][:, x1] * fx
    bot = a[y1][:, x0] * (1 - fx) + a[y1][:, x1] * fx
    return np.clip(top * (1 - fy) + bot * fy + 0.5, 0, 255).astype(np.uint8)


_DIGITS = {  # 3 x 5 pixel font
    "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111", "4": "101101111001001",
    "5": "111100111001111", "6": "111100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001111",
}


def label(img, x, y, text, scale=2, fg=(255, 230, 0), bg=(0, 0, 0)):
    """burn a number into img at (x, y) on a black box (in place); for the reviewer only"""
    gw, gh = 4 * scale, 5 * scale
    H, W = img.shape[:2]
    bw, bh = gw * len(text) + scale * 2, gh + scale * 2
    img[y:min(H, y + bh), x:min(W, x + bw)] = bg
    for k, ch in enumerate(text):
        g = _DIGITS.get(ch)
        if not g:
            continue
        m = np.array([int(c) for c in g], bool).reshape(5, 3).repeat(scale, 0).repeat(scale, 1)
        yy, xx = y + scale, x + scale + k * gw
        sub = img[yy:yy + m.shape[0], xx:xx + m.shape[1]]
        sub[m[:sub.shape[0], :sub.shape[1]]] = fg
    return img
