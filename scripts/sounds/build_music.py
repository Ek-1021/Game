#!/usr/bin/env python3
"""Cuts the game's music (src/audio/samples/music-*.mp3) into loops.

    python3 scripts/sounds/build_music.py <folder with menu.mp4 and boss.mp4>

Needs numpy and ffmpeg. The sources are the tracks Eren made in the Gemini app
(src/audio/samples/CREDITS.md). LOOP_PAD and the lengths are the ones in
src/audio/samples.ts.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
LOOP_PAD = 0.15
OUT = Path(__file__).resolve().parents[2] / 'src/audio/samples'
SRC = Path(sys.argv[1])
PAD = int(LOOP_PAD * SR)


def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(SRC / name), '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def save(name, x):
    x = x * min(1, 0.89 / np.abs(x).max())
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1',
                    '-c:a', 'libmp3lame', '-b:a', '128k', str(OUT / f'{name}.mp3')],
                   input=x.astype(np.float32).tobytes(), check=True)
    print(f'{name:14} {len(x) / SR:6.2f} s')


# The menu's piece goes somewhere new in every bar, so it is played whole: ten
# bars of eight beats at 76 a minute, its last echo lying under the new start.
x = load('menu.mp4')
n = round(10 * 8 * 60 / 76 * SR)
seg = x[:n].copy()
seg[:len(x) - n] += x[n:]
save('music-menu', np.concatenate([seg[-PAD:], seg, seg[:PAD]]))

# The boss's piece comes back to the same bars after 72 beats at 104 a minute.
# What is heard once is the opening; the join lies just before a beat, blended
# over the 0.15 s that lead up to it.
x = load('boss.mp4')
a, n, c = round(9.306 * SR), round(72 * 60 / 104 * SR), int(0.15 * SR)
b = a + n
w = np.linspace(0, np.pi / 2, c)[:, None]
body = x[:b].copy()
body[b - c:b] = body[b - c:b] * np.cos(w) ** 2 + x[a - c:a] * np.sin(w) ** 2
save('music-boss', np.concatenate([np.zeros((PAD, 2)), body, x[a:a + PAD]]))
