#!/usr/bin/env python3
"""install.py — install everything the skill's tools need, inside the skill folder.

  python scripts/install.py              narration, captions, renderer, mixer, script checker
  python scripts/install.py --measure    also the packages for scripts/measure/measure.py
  python scripts/install.py --check      only report what is there and what is missing (changes nothing)

Creates  .venv/                         Python 3.10 - 3.12 with requirements.txt (torch 2.5.1 has no wheels for newer Pythons)
         models/kokoro/                 text-to-speech model files (about 350 MB, Apache-2.0)
         ~/.cache/torch/hub/checkpoints word-timing model for the captions (wav2vec2 base, about 360 MB, MIT)
         scripts/render/node_modules/   three.js 0.170.0, postprocessing 6.39.6 and Playwright, plus Playwright's Chromium

Run every Python tool with the venv's python: .venv\\Scripts\\python.exe on Windows, .venv/bin/python elsewhere.

Needs on the PATH already: Node 20+ with npm, ffmpeg and ffprobe, and either a Python 3.10 - 3.12 or uv (when the
Python running this script is outside what torch 2.5.1 supports, the venv is made with `uv venv --python 3.12`, and uv
fetches that Python if it is not on the machine). For time-stretching voice.py uses the rubberband command, else ffmpeg's
rubberband filter, else ffmpeg's atempo. tesseract only for --measure.
  Windows:          winget install astral-sh.uv OpenJS.NodeJS.LTS Gyan.FFmpeg    (+ UB-Mannheim.TesseractOCR for --measure)
                    (the gyan.dev ffmpeg builds include the rubberband filter)
  Debian / Ubuntu:  sudo apt-get install -y python3-venv nodejs npm ffmpeg rubberband-cli tesseract-ocr
  macOS:            brew install python node ffmpeg rubberband tesseract
Safe to run again: finished steps are skipped (venv, packages, model files, node modules, Chromium).
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import venv
from pathlib import Path

for _s in (sys.stdout, sys.stderr):           # Windows consoles and pipes are not UTF-8 by default
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

ROOT = Path(__file__).resolve().parents[1]
WIN = os.name == "nt"
VENV = ROOT / ".venv"
PY = VENV / ("Scripts" if WIN else "bin") / ("python.exe" if WIN else "python")
RENDER = ROOT / "scripts" / "render"
KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"
TORCH_PY = ((3, 10), (3, 12))                     # what the tools need (3.10+) and torch 2.5.1 publishes wheels for (<= 3.12)
NODE_PKGS = {"three": "0.170.0", "postprocessing": "6.39.6", "playwright": None}   # None = any version


def run(*cmd, cwd=None, check=True):
    print("+", " ".join(str(c) for c in cmd), flush=True)
    return subprocess.run([str(c) for c in cmd], cwd=cwd, check=check)


def out(*cmd, cwd=None):
    """stdout of a command ('' when it fails or is missing)"""
    try:
        p = subprocess.run([str(c) for c in cmd], cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    except OSError:
        return ""
    return p.stdout.strip() if p.returncode == 0 else ""


def tool(name):
    """full path of a command (npm and npx are .cmd files on Windows, which subprocess only runs by full path)"""
    return shutil.which(name)


def tesseract():
    p = tool("tesseract")
    if p or not WIN:
        return p
    for base in (os.environ.get("ProgramFiles", r"C:\Program Files"), os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
                 os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs")):
        c = Path(base) / "Tesseract-OCR" / "tesseract.exe"
        if c.exists():
            return str(c)
    return None


def ffmpeg_filters():
    txt = out("ffmpeg", "-hide_banner", "-filters")
    return {p[1] for p in (line.split() for line in txt.splitlines()) if len(p) >= 3 and "->" in p[2]}


def py_version(py):
    v = out(py, "-c", "import sys; print('%d.%d' % sys.version_info[:2])")
    return tuple(int(x) for x in v.split(".")) if re.fullmatch(r"\d+\.\d+", v or "") else None


def torch_ok(v):
    return v is not None and TORCH_PY[0] <= v <= TORCH_PY[1]


# ---------------------------------------------------------------- steps
def check_tools(a):
    need = ["node", "npm", "ffmpeg", "ffprobe"]
    missing = [t for t in need if not tool(t)]
    if a.measure and not tesseract():
        missing.append("tesseract")
    f = ffmpeg_filters() if tool("ffmpeg") else set()
    if tool("rubberband"):
        stretch = "rubberband command"
    elif "rubberband" in f:
        stretch = "ffmpeg rubberband filter"
    elif "atempo" in f:
        stretch = "ffmpeg atempo (no rubberband: lower quality time-stretch)"
    else:
        stretch = "none"
    for need_f in ("loudnorm", "ebur128"):
        if f and need_f not in f:
            print(f"warning: this ffmpeg has no {need_f} filter", flush=True)
    return missing, stretch


def make_venv(a):
    """keep a usable .venv, or make one (with this Python when torch supports it, else with uv and Python 3.12)"""
    if PY.exists():
        v = py_version(PY)
        if torch_ok(v):
            print(f"venv: {VENV} (Python {v[0]}.{v[1]}) - kept", flush=True)
            return
        have = "Python %d.%d" % v if v else "a Python that does not start"
        if not a.recreate_venv:
            sys.exit(f"{VENV} uses {have}, but torch 2.5.1 needs 3.10 - 3.12. "
                     "Rerun with --recreate-venv to replace it (its packages are reinstalled).")
        print(f"replacing {VENV} ({have})", flush=True)
        shutil.rmtree(VENV)
    me = sys.version_info[:2]
    uv = tool("uv")
    if torch_ok(me):
        print(f"creating {VENV} with this Python {me[0]}.{me[1]}", flush=True)
        venv.create(VENV, with_pip=True)
    elif uv:
        print(f"this Python is {me[0]}.{me[1]}, torch 2.5.1 needs 3.10 - 3.12: creating {VENV} with uv and Python 3.12", flush=True)
        run(uv, "venv", "--python", "3.12", VENV)
    else:
        sys.exit(f"this Python is {me[0]}.{me[1]}, torch 2.5.1 needs 3.10 - 3.12. Install uv (Windows: winget install astral-sh.uv; "
                 "elsewhere: see docs.astral.sh/uv) or a Python 3.12, then run this script again.")


def missing_packages(req):
    """requirement lines (name==version) the venv does not satisfy"""
    code = r"""
import re, sys, importlib.metadata as md
bad = []
for line in open(sys.argv[1], encoding="utf-8"):
    line = line.split("#")[0].strip()
    if not line or line.startswith("-"):
        continue
    m = re.match(r"^([A-Za-z0-9_.\-]+)(\[[^\]]*\])?\s*==\s*([^\s;]+)", line)
    if not m:
        bad.append(line); continue
    name, ver = m.group(1), m.group(3)
    try:
        have = md.version(name)
    except md.PackageNotFoundError:
        bad.append(f"{name}=={ver} (missing)"); continue
    if have.split("+")[0] != ver:
        bad.append(f"{name}=={ver} (have {have})")
print("\n".join(bad))
"""
    p = subprocess.run([str(PY), "-c", code, str(req)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        return ["(could not check: " + p.stderr.strip()[-200:] + ")"]
    return [l for l in p.stdout.splitlines() if l.strip()]


def install_packages(req):
    bad = missing_packages(req)
    if not bad:
        print(f"packages: {req.name} satisfied - skipped", flush=True)
        return
    print(f"packages: {req.name} needs " + ", ".join(bad[:8]) + (" ..." if len(bad) > 8 else ""), flush=True)
    has_pip = bool(out(PY, "-m", "pip", "--version"))
    uv = tool("uv")
    if uv and not has_pip:            # a uv venv has no pip
        run(uv, "pip", "install", "--python", PY, "--index-strategy", "unsafe-best-match", "-r", req)
    else:
        if not has_pip:
            run(PY, "-m", "ensurepip", "--upgrade")
        run(PY, "-m", "pip", "install", "--quiet", "--upgrade", "pip")
        run(PY, "-m", "pip", "install", "--quiet", "-r", req)


def kokoro_files():
    kd = ROOT / "models" / "kokoro"
    kd.mkdir(parents=True, exist_ok=True)
    for name in ("kokoro-v1.0.onnx", "voices-v1.0.bin"):
        if (kd / name).exists() and (kd / name).stat().st_size > 0:
            print(f"model: {name} - present", flush=True)
            continue
        print("downloading", name, flush=True)
        tmp = kd / (name + ".part")
        urllib.request.urlretrieve(KOKORO + name, tmp)
        tmp.replace(kd / name)


WAV2VEC = r"""
import os, sys, torch, torchaudio
b = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
name = os.path.basename(getattr(b, "_path", "") or "")
p = os.path.normpath(os.path.join(torch.hub.get_dir(), "checkpoints", name)) if name else ""
if p and os.path.exists(p) and os.path.getsize(p) > 0:
    print("present", p)
elif sys.argv[1] == "fetch":
    b.get_model()
    print("fetched")
else:
    print("missing")
"""


def wav2vec(check_only=False):
    r = out(PY, "-c", WAV2VEC, "check")
    if r.startswith("present"):
        if not check_only:
            print("model: wav2vec2 base -", r, flush=True)
        return True
    if check_only:
        return False
    run(PY, "-c", WAV2VEC, "fetch")                       # word-timing model into the torch cache
    return True


def node_state():
    """{package: installed version or None} under scripts/render/node_modules"""
    st = {}
    for name in NODE_PKGS:
        pj = RENDER / "node_modules" / name / "package.json"
        try:
            st[name] = json.loads(pj.read_text(encoding="utf-8")).get("version")
        except (OSError, ValueError):
            st[name] = None
    return st


def node_ok(st):
    return all(st[n] and (want is None or st[n] == want) for n, want in NODE_PKGS.items())


def chromium_path():
    p = out(tool("node") or "node", "--input-type=module", "-e", "import { chromium } from 'playwright'; console.log(chromium.executablePath())", cwd=RENDER)
    return p if p and Path(p).exists() else None


def node_modules():
    st = node_state()
    if node_ok(st):
        print("node modules: " + ", ".join(f"{k} {v}" for k, v in st.items()) + " - present", flush=True)
    else:
        print("node modules: " + ", ".join(f"{k} {v or 'missing'}" for k, v in st.items()), flush=True)
        npm = tool("npm")
        run(npm, "ci" if (RENDER / "package-lock.json").exists() else "install", "--silent", cwd=RENDER)
    c = chromium_path()
    if c:
        print("chromium:", c, "- present", flush=True)
    else:
        run(tool("npx"), "playwright", "install", "chromium", cwd=RENDER)


def report(a):
    missing, stretch = check_tools(a)
    v = py_version(PY) if PY.exists() else None
    print(f"tools: missing {', '.join(missing) or 'nothing'}; time-stretch with {stretch}")
    print(f"venv: {PY if PY.exists() else 'missing'}" + (f" (Python {v[0]}.{v[1]}{'' if torch_ok(v) else ', unsupported by torch 2.5.1'})" if v else ""))
    if v:
        for req in [ROOT / "requirements.txt"] + ([ROOT / "requirements-measure.txt"] if a.measure else []):
            bad = missing_packages(req)
            print(f"packages ({req.name}): " + ("ok" if not bad else "missing " + ", ".join(bad)))
        print("wav2vec2 weights:", "ok" if wav2vec(check_only=True) else "missing")
    kd = ROOT / "models" / "kokoro"
    print("kokoro files:", "ok" if all((kd / n).exists() and (kd / n).stat().st_size for n in ("kokoro-v1.0.onnx", "voices-v1.0.bin")) else "missing")
    st = node_state()
    print("node modules:", ", ".join(f"{k} {st[k] or 'missing'}" for k in st), "- ok" if node_ok(st) else "- needs npm ci")
    print("chromium:", chromium_path() or "missing")


def main():
    ap = argparse.ArgumentParser(description="install the skill's tools inside the skill folder")
    ap.add_argument("--measure", action="store_true", help="also install what measure.py needs")
    ap.add_argument("--check", action="store_true", help="only report what is installed and what is missing")
    ap.add_argument("--recreate-venv", dest="recreate_venv", action="store_true", help="replace a .venv made with an unsupported Python")
    a = ap.parse_args()
    if a.check:
        return report(a)
    missing, stretch = check_tools(a)
    if missing:
        sys.exit("missing on the PATH: " + ", ".join(missing) + "  (see the top of scripts/install.py)")
    print("time-stretch:", stretch, flush=True)
    make_venv(a)
    install_packages(ROOT / "requirements.txt")
    if a.measure:
        install_packages(ROOT / "requirements-measure.txt")
    kokoro_files()
    wav2vec()
    node_modules()
    rel = PY.relative_to(ROOT)
    print(f"\nready. Try (from {ROOT}):\n  {rel} {Path('scripts') / 'check_script.py'} {Path('examples') / 'bridge-keeper' / 'script.json'}")


if __name__ == "__main__":
    main()
