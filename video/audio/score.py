"""Warm, human-sounding score for the Trikaal film (original, synthesised; no samples).

Reads public/timeline.json so every cue follows the narration, and ducks the music under
each spoken line.   Run: ../backend/.venv/bin/python audio/score.py
"""
import json
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
TL = json.loads((ROOT / "public" / "timeline.json").read_text())
SC = {s["id"]: s for s in TL["scenes"]}
SR = 44100
DUR = TL["total"]
N = int(SR * DUR)
BPM = 92
BEAT = 60 / BPM
BAR = 4 * BEAT
rng = np.random.default_rng(11)
L = np.zeros(N)
R = np.zeros(N)


def add(sig, start, gain=1.0, pan=0.0):
    i = int(start * SR)
    if i >= N or i < 0:
        return
    sig = sig[: N - i]
    L[i:i + len(sig)] += sig * gain * (1 - max(0, pan))
    R[i:i + len(sig)] += sig * gain * (1 + min(0, pan))


def lp(x, c):
    c = np.broadcast_to(np.asarray(c, float), x.shape)
    a = np.exp(-2 * np.pi * c / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a[i]) * x[i] + a[i] * acc
        y[i] = acc
    return y


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def epiano(m, dur, vel=1.0):
    """Rhodes-like tone: sine + bell partial with fast decay + slow tremolo."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = hz(m)
    body = np.sin(2 * np.pi * f0 * t + 0.6 * np.sin(2 * np.pi * f0 * t) * np.exp(-t * 3))
    bell = 0.35 * np.sin(2 * np.pi * f0 * 7.02 * t) * np.exp(-t * 9)
    env = np.minimum(1, t / 0.006) * np.exp(-t * (1.1 + 0.02 * (m - 60)))
    trem = 1 + 0.06 * np.sin(2 * np.pi * 4.5 * t)
    return (body + bell) * env * trem * vel * 0.16


def chord(ms, start, dur, vel=1.0, strum=0.018):
    for k, m in enumerate(ms):
        add(epiano(m, dur + 1.2, vel * (0.9 if k else 1.0)), start + k * strum, pan=(-0.25 + 0.5 * k / max(1, len(ms) - 1)))


def kick(g=1.0):
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * np.cumsum(48 + 60 * np.exp(-t * 28)) / SR) * np.exp(-t * 9) * g * 0.8


def shaker(g=0.07):
    n = int(0.09 * SR)
    x = rng.normal(0, 1, n)
    x = x - lp(x, 5000)
    t = np.arange(n) / SR
    return x * np.minimum(1, t / 0.015) * np.exp(-t * 40) * g


def snap():
    n = int(0.18 * SR)
    x = rng.normal(0, 1, n)
    x = lp(x - lp(x, 1200), 6000)
    return x * np.exp(-np.arange(n) / SR * 26) * 0.18


def bass(m, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * hz(m) * t) * np.minimum(1, t / 0.01) * np.exp(-t * 1.4) * 0.22


def swell(dur, gain=0.18):
    n = int(dur * SR)
    x = rng.normal(0, 1, n)
    e = np.linspace(0, 1, n) ** 2
    return lp(x, np.linspace(200, 5000, n)) * e * gain


def soft_boom():
    n = int(2.0 * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * np.cumsum(40 + 40 * np.exp(-t * 8)) / SR) * np.exp(-t * 2.2) * 0.6


def page_flip():
    n = int(0.35 * SR)
    x = rng.normal(0, 1, n)
    e = np.sin(np.linspace(0, np.pi, n)) ** 3
    return lp(x - lp(x, 800), np.linspace(2500, 7000, n)) * e * 0.10


def tap():
    n = int(0.04 * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 1800 * t) * np.exp(-t * 160)) * 0.25


def tick():
    n = int(0.025 * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * 2600 * t) * np.exp(-t * 300) * 0.08


# progression: Dmaj9 – Bm9 – Gmaj7 – A6sus (warm, optimistic)
PROG = [([50, 57, 61, 64, 69], 38), ([47, 54, 57, 61, 66], 35), ([43, 50, 54, 59, 62], 31), ([45, 52, 54, 59, 64], 33)]

hook, brand, outro = SC["hook"], SC["brand"], SC["outro"]
# hook: clock ticks under the narration, sparse chords
for k in range(int(hook["dur"] / 0.5)):
    add(tick(), hook["start"] + k * 0.5, 1.0 if k % 2 == 0 else 0.6)
for b in range(int(hook["dur"] // BAR) + 1):
    ms, _ = PROG[b % 4]
    chord(ms, hook["start"] + b * BAR + 0.1, BAR, 0.7)
L2 = hook["start"] + hook["lines"][2]["start"]
add(soft_boom(), L2 - 0.1, 0.5)

# groove from the problem scene to the outro's logo
g0 = SC["problem"]["start"]
g1 = outro["start"] + outro["lines"][1]["start"]
b = 0
t = g0
while t < g1 - 0.2:
    ms, root = PROG[b % 4]
    chord(ms, t, BAR, 0.85)
    add(bass(root, BAR * 0.95), t)
    full = t >= SC["hero"]["start"]
    for beat in range(4):
        tb = t + beat * BEAT
        if tb >= g1:
            break
        if full:
            add(kick(0.9 if beat in (0, 2) else 0.0), tb)
            if beat in (1, 3):
                add(snap(), tb, pan=0.1)
        for e in (0, 0.5):
            add(shaker(0.06 if e else 0.04), tb + e * BEAT, pan=0.3)
    if b % 2 == 1:
        top = ms[-1] + 12
        for k, d in enumerate([0, 2, 4, 7]):
            add(epiano(top + d - 12, 0.6, 0.45), t + 2 * BEAT + k * BEAT * 0.5, pan=-0.3)
    t += BAR
    b += 1

# moments
add(swell(1.6, 0.16), brand["start"] - 1.5)
add(soft_boom(), brand["start"] + brand["lines"][0]["start"], 0.75)
for sid in ("problem", "hero", "flow", "stock", "drawer", "pit", "research", "speed", "outro"):
    add(page_flip(), SC[sid]["start"] - 0.15)
add(tap(), SC["drawer"]["start"] + 22 / 30, 1.0)
for at in (8, 34, 110):  # rubber stamps in the point-in-time scene
    add(kick(0.5), SC["pit"]["start"] + (SC["pit"]["lines"][1]["start"] * 30 + at) / 30, 1.0)
add(swell(1.4, 0.14), g1 - 1.3)
chord([50, 57, 62, 66, 69, 74], g1, 6, 1.0, strum=0.04)
add(soft_boom(), g1, 0.55)

# duck under the narration
duck = np.ones(N)
for s in TL["scenes"]:
    for ln in s["lines"]:
        a = int((s["start"] + ln["start"] - 0.12) * SR)
        e = int((s["start"] + ln["start"] + ln["dur"] + 0.15) * SR)
        duck[max(0, a):min(N, e)] = np.minimum(duck[max(0, a):min(N, e)], 0.42)
k = int(0.12 * SR)
duck = np.convolve(duck, np.ones(k) / k, mode="same")

fade = np.ones(N)
fi = int((DUR - 2.0) * SR)
fade[fi:] = np.linspace(1, 0, N - fi)
mix = np.stack([L, R], 1) * (duck * fade)[:, None]
mix = np.tanh(mix * 1.3) / np.tanh(1.3)
mix = mix / (np.max(np.abs(mix)) + 1e-9) * 0.85
out = ROOT / "public" / "audio" / "score.wav"
with wave.open(str(out), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype("<i2").tobytes())
print("wrote", out, f"{DUR:.1f}s")
