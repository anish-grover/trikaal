# Trikaal demo film (Remotion)

A 2-minute, 1080p/30fps product film built in code with [Remotion](https://remotion.dev):
a human voice-over, warm paper-and-ink design (editorial serif, handwriting, hand-drawn marks,
sticky notes, stamps), real captures of the running app, and phone wireframes that resolve
into the mobile UI.

## Pipeline

```bash
npm install
npm run capture                                  # app must be running (./dev.sh); 2x screenshots → public/shots
tts/.venv/bin/python tts/vo.py                   # narration (Kokoro-82M, local) → public/audio/vo + public/timeline.json
../backend/.venv/bin/python audio/score.py       # original score, cued and ducked from timeline.json
npm run studio                                   # preview / scrub
npx remotion render src/index.ts TrikaalDemo out/trikaal-demo-v2.mp4 --crf=17
```

* **Script and voice:** edit `tts/script.json`. Each scene lists its lines; `speed`, `pause` and `lead`
  shape the delivery. The voice is a custom blend (`af_heart` 70% + `af_bella` 30%); change
  `voice.blend` to recast it. "Trikaal" is given a phonetic spelling so it is said *tri-KAAL*.
* **Timing:** `public/timeline.json` is generated from the narration. Scenes, captions, music cues
  and ducking all read it, so re-recording a line re-times the whole film.
* **Voice setup (once):** `uv venv --python 3.11 tts/.venv && uv pip install --python tts/.venv/bin/python kokoro soundfile "misaki[en]" "en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"`.
  Kokoro downloads its ~330 MB weights from Hugging Face on first run (Apache-2.0).

## Files

| Path | What |
|---|---|
| `src/scenes/Opening.tsx` | hook (printed charts → 2,000 → "which signal do you trust?"), the gap, brand |
| `src/scenes/Product.tsx` | live desk (laptop + phone alerts), three questions, stock page, phone tap → explanation |
| `src/scenes/Closing.tsx` | point-in-time timeline + stamps, honest research, speed, outro |
| `src/components/paper.tsx` | paper, ink filter, rough shapes, handwriting, highlighter, sticky notes, stamps, captions |
| `src/components/Phone.tsx` | phone shell, pencil wireframes, lock screen, signal list, explanation sheet, tap |
| `src/components/Device.tsx` | browser window with camera moves and screenshot-space annotations |

Numbers on screen come from the captured run (137 / 753 / 28, 62% with a 45–72% band, rank 90,
≈30 ms, 1,000 / 72,000 / 0). Update them in the scene files if you re-capture.
Remotion is free for individuals and small teams; companies above its threshold need a licence.
