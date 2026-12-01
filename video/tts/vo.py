"""Generate the voice-over with Kokoro-82M (local, Apache-2.0) and build the film timeline.

    tts/.venv/bin/python tts/vo.py

Writes public/audio/vo/<scene>_<n>.wav and public/timeline.json. Every scene is as long as
its narration (plus breathing room), never shorter than its `min` seconds; the music and
the Remotion sequences are laid out from timeline.json.
"""
import json
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from kokoro import KPipeline

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "audio" / "vo"
OUT.mkdir(parents=True, exist_ok=True)
SR = 24000
FPS = 30
GAP = 0.45          # breath between lines
SCENE_PAD = 0.7     # room after a scene's last line

spec = json.loads((ROOT / "tts" / "script.json").read_text())
pipe = KPipeline(lang_code=spec["voice"]["lang"], repo_id="hexgrad/Kokoro-82M")
voice = sum(w * pipe.load_voice(name) for name, w in spec["voice"]["blend"])


def trim(x, thr=0.004):
    idx = np.flatnonzero(np.abs(x) > thr)
    if not len(idx):
        return x
    a = max(0, idx[0] - int(0.03 * SR))
    b = min(len(x), idx[-1] + int(0.12 * SR))
    return x[a:b]


def warm(x):
    """Gentle polish: tiny room tail and soft high-shelf cut so it sits like a mic'd voice."""
    tail = np.zeros(int(0.06 * SR))
    y = np.concatenate([x, tail])
    rev = np.zeros_like(y)
    for d, g in ((int(0.021 * SR), 0.08), (int(0.034 * SR), 0.05), (int(0.051 * SR), 0.03)):
        rev[d:] += y[:-d] * g
    y = y + rev
    lp = np.empty_like(y)
    acc = 0.0
    a = np.exp(-2 * np.pi * 9000 / SR)
    for i, v in enumerate(y):
        acc = (1 - a) * v + a * acc
        lp[i] = acc
    y = 0.65 * y + 0.35 * lp
    return y / (np.max(np.abs(y)) + 1e-9) * 0.9


timeline = {"fps": FPS, "scenes": []}
t = 0.0
for sc in spec["scenes"]:
    lines, cur = [], 0.0
    for n, ln in enumerate(sc["lines"]):
        cur += ln.get("lead", 0.35 if n == 0 else GAP)
        chunks = [a.numpy() if torch.is_tensor(a) else a for _, _, a in pipe(ln["t"], voice=voice, speed=ln.get("speed", 0.96))]
        audio = warm(trim(np.concatenate(chunks)))
        name = f"{sc['id']}_{n}.wav"
        sf.write(OUT / name, audio, SR)
        dur = len(audio) / SR
        text = ln["t"].replace("[Trikaal](/tɹɪkˈɑːl/)", "Trikaal")
        lines.append({"file": f"audio/vo/{name}", "start": round(cur, 3), "dur": round(dur, 3), "text": text})
        cur += dur + ln.get("pause", 0.0)
        print(f"{sc['id']:>8} #{n}  {dur:5.2f}s  {text}")
    dur = max(sc["min"], cur + SCENE_PAD)
    timeline["scenes"].append({"id": sc["id"], "start": round(t, 3), "dur": round(dur, 3), "lines": lines})
    t += dur

timeline["total"] = round(t, 3)
(ROOT / "public" / "timeline.json").write_text(json.dumps(timeline, indent=1, ensure_ascii=False))
print(f"total {t:.1f}s")
