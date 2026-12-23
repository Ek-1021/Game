#!/usr/bin/env python3
"""Cuts the game's recordings (src/audio/samples/*.mp3) from their CC0 sources.

    python3 scripts/sounds/build_sounds.py <folder with the sources>

Needs numpy, scipy and ffmpeg. The sources and their pages are listed in
src/audio/samples/CREDITS.md; the folder holds them under the names in SRC.
A loop is written with a little of its own start and end around it (LOOP_PAD),
so the silence an MP3 encoder adds never falls inside the part that repeats.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
LOOP_PAD = 0.15
OUT = Path(__file__).resolve().parents[2] / 'src/audio/samples'
SRC = Path(sys.argv[1])


def load(name, sr=SR):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(SRC / name), '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def band(x, lo=None, hi=None, order=2):
    if lo:
        x = signal.sosfilt(signal.butter(order, lo, 'high', fs=SR, output='sos'), x)
    if hi:
        x = signal.sosfilt(signal.butter(order, hi, 'low', fs=SR, output='sos'), x)
    return x


def trim(x, floor=0.02):
    on = np.flatnonzero(np.abs(x) > floor * np.abs(x).max())
    return x[max(0, on[0] - 200):on[-1] + 200]


def fade(x, a=0.008, b=0.08):
    x = x.copy()
    n, m = int(a * SR), int(b * SR)
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x


def speed(x, k):
    """Played k times as fast (pitch and length together, like a tape)."""
    return signal.resample(x, int(len(x) / k))


def level(x, rms_db, peak=0.89):
    """The loud part at rms_db; peaks that would pass `peak` are rounded off, not cut."""
    act = x[np.abs(x) > 0.05 * np.abs(x).max()]
    x = x * 10 ** (rms_db / 20) / np.sqrt((act ** 2).mean())
    return peak * np.tanh(x / peak)


def looped(x, sec, cross=0.8):
    n, c = int(sec * SR), int(cross * SR)
    seg = x[:n + c].copy()
    w = np.linspace(0, np.pi / 2, c)
    seg[:c] = seg[:c] * np.sin(w) + seg[n:n + c] * np.cos(w)
    seg = seg[:n]
    p = int(LOOP_PAD * SR)
    return np.concatenate([seg[-p:], seg, seg[:p]])


def save(name, x, kbps=64):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1',
                    '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', str(OUT / f'{name}.mp3')],
                   input=x.astype(np.float32).tobytes(), check=True)
    print(f'{name:14} {len(x) / SR:6.2f} s  peak {np.abs(x).max():.2f}')


OUT.mkdir(parents=True, exist_ok=True)
z = lambda n: trim(load(f'zombies/zombie-{n}.wav'))

# Moans: the long, breathy ones, dulled so a crowd stays behind the guns.
for i, n in enumerate([16, 17, 18, 19, 20, 21], 1):
    save(f'moan-{i}', fade(level(band(z(n), 90, 3200), -17), 0.05, 0.2))
# Deaths: short, choking ones, let through brighter than the moans.
for i, n in enumerate([3, 14, 22, 23, 15], 1):
    save(f'death-{i}', fade(level(band(z(n), 90, 5500), -14), 0.004, 0.15))
# The big and the quick are the same throats, slower and faster.
for i, n in enumerate([10, 12], 1):
    save(f'runner-{i}', fade(level(band(speed(z(n), 1.4), 200, 7000), -14), 0.004, 0.08))
save('tank-1', fade(level(band(speed(z(17), 0.72), 60, 2600), -13), 0.05, 0.25))
a, b = speed(z(16), 0.55), speed(z(18), 0.5)
roar = np.zeros(max(len(a), len(b)))
roar[:len(a)] += a / np.abs(a).max()
roar[:len(b)] += 0.8 * b / np.abs(b).max()
save('roar-1', fade(level(band(np.tanh(1.6 * roar), 50, 3000), -11), 0.06, 0.5))

# One heartbeat. Nearly all of the recording lies under 100 Hz, which a phone
# cannot play: folding it over adds the overtones that let a phone suggest it.
h = load('heart/heartbeat_slow_0.wav')
h = h[:int(0.62 * SR)] / np.abs(h).max()
h = band(np.tanh(14 * h) + 0.6 * np.abs(np.tanh(6 * h)), 120, 650)
save('heartbeat-1', fade(level(h, -13), 0.004, 0.12))

# Loops: night wind, a fire in a barrel, the flamethrower's roar.
save('wind-loop', looped(level(band(load('wind/icy.ogg')[int(4 * SR):], 70, 2600), -20), 24, 3), 56)
bed = band(load('fire/fireplace.wav'), 180, 6000)
pops = band(load('fire/fire-1.wav'), 250, 9000)
pops = np.tile(looped(pops, 2.3, 0.4)[int(LOOP_PAD * SR):-int(LOOP_PAD * SR)], 5)
bed = bed[:len(pops)] / np.sqrt((bed ** 2).mean())
save('fire-loop', looped(level(0.7 * bed + pops / np.sqrt((pops ** 2).mean()), -21), 9.2, 0.8))
low = load('fire/fireplace.wav')[SR:]
low = low / np.sqrt((low ** 2).mean())
rng = np.random.default_rng(7)
hiss = band(rng.standard_normal(len(low)), 250, 1100, 1)
swell = 1 + 0.35 * band(rng.standard_normal(len(low)), None, 6) / band(rng.standard_normal(len(low)), None, 6).std()
flame = np.tanh(0.7 * band(speed(low, 1.7)[:len(low) // 2], 90, 900)) + 0.5 * hiss[:len(low) // 2] * swell[:len(low) // 2]
save('flame-loop', looped(level(band(flame, 80, 1800), -15), 5, 0.6))
