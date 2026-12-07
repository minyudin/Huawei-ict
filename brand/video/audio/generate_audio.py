#!/usr/bin/env python3
"""Generate MyoGuard's demonstration audio locally.

The generated material is deliberately simple synthesised audio: no samples,
loops, or third-party recordings are used. Run from the repository root or this
directory; ffmpeg must be available for MP3 encoding.
"""
import math
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 44100
OUT = os.path.dirname(os.path.abspath(__file__))


def midi(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def norm(x, peak=0.82):
    if x.ndim == 1:
        x = x[:, None]
    m = float(np.max(np.abs(x))) or 1.0
    return x / m * peak


def env(n, attack=0.02, release=0.05):
    e = np.ones(n)
    a = min(n, max(1, int(attack * SR)))
    r = min(n, max(1, int(release * SR)))
    e[:a] = np.linspace(0, 1, a)
    e[-r:] = np.linspace(1, 0, r)
    return e


def stereo(x, spread=0.0):
    if x.ndim == 1:
        return np.column_stack([x, x])
    return x


def write_mp3(name, samples):
    samples = norm(samples)
    pcm = np.asarray(samples * 32767, dtype=np.int16)
    fd, wav_path = tempfile.mkstemp(suffix='.wav')
    os.close(fd)
    try:
        with wave.open(wav_path, 'wb') as w:
            w.setnchannels(pcm.shape[1])
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        subprocess.run([
            'ffmpeg', '-v', 'error', '-y', '-i', wav_path,
            '-codec:a', 'libmp3lame', '-b:a', '128k',
            os.path.join(OUT, name)
        ], check=True)
    finally:
        try:
            os.unlink(wav_path)
        except FileNotFoundError:
            pass


def ambient(duration=140.8):
    # Slow, loopable pad: eight 17.6 s chords. Each chord is only sine partials.
    chords = [
        [36, 48, 55, 62, 67], [34, 46, 53, 60, 65],
        [31, 43, 50, 58, 62], [29, 41, 48, 56, 60],
        [36, 48, 55, 62, 67], [34, 46, 53, 60, 65],
        [31, 43, 50, 58, 62], [29, 41, 48, 56, 60],
    ]
    total = int(duration * SR)
    out = np.zeros((total, 2))
    seg_n = total // len(chords)
    for ci, chord in enumerate(chords):
        start = ci * seg_n
        end = total if ci == len(chords) - 1 else (ci + 1) * seg_n
        n = end - start
        t = np.arange(n) / SR
        left = np.zeros(n)
        right = np.zeros(n)
        for j, note in enumerate(chord):
            f = midi(note)
            # Slight detune and a slow amplitude drift make the pad less static.
            lfo_l = 0.82 + 0.18 * np.sin(2 * math.pi * (0.045 + j * 0.006) * t + j)
            lfo_r = 0.82 + 0.18 * np.sin(2 * math.pi * (0.038 + j * 0.005) * t + j * 1.7)
            left += np.sin(2 * math.pi * (f * 0.9992) * t + j * 0.37) * lfo_l
            right += np.sin(2 * math.pi * (f * 1.0008) * t + j * 0.73) * lfo_r
            left += 0.28 * np.sin(2 * math.pi * (f * 2.0) * t + j) * lfo_l
            right += 0.28 * np.sin(2 * math.pi * (f * 2.002) * t + j) * lfo_r
        e = env(n, 2.0, 2.0) * 0.055 / len(chord)
        out[start:end, 0] = left * e
        out[start:end, 1] = right * e
    # Quiet airy noise bed, generated locally.
    rng = np.random.default_rng(20261207)
    noise = rng.normal(0, 1, total)
    # One-pole low-pass filter.
    alpha = 0.025
    for ch in range(2):
        y = 0.0
        vals = noise if ch == 0 else np.roll(noise, 997)
        filt = np.empty(total)
        for i, v in enumerate(vals):
            y += alpha * (v - y)
            filt[i] = y
        out[:, ch] += filt * 0.018
    return out


def click(duration=0.38):
    n = int(duration * SR)
    t = np.arange(n) / SR
    x = (np.sin(2 * math.pi * 1560 * t) * np.exp(-34 * t) +
         0.45 * np.sin(2 * math.pi * 2600 * t) * np.exp(-52 * t))
    return stereo(x * env(n, 0.001, 0.12))


def hover(duration=0.19):
    n = int(duration * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * math.pi * 2280 * t) * np.exp(-30 * t)
    x += 0.35 * np.sin(2 * math.pi * 3420 * t) * np.exp(-42 * t)
    return stereo(x * env(n, 0.001, 0.07))


def chime(duration=1.23):
    n = int(duration * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for delay, freq, amp in [(0.0, 880, 1.0), (0.08, 1320, 0.55), (0.17, 1760, 0.35)]:
        start = int(delay * SR)
        tt = t[:n - start]
        x[start:] += amp * np.sin(2 * math.pi * freq * tt) * np.exp(-5.5 * tt)
    return stereo(x * env(n, 0.005, 0.45))


def sweep(duration, f0, f1, noise_amount=0.0):
    n = int(duration * SR)
    freqs = np.linspace(f0, f1, n)
    phase = 2 * math.pi * np.cumsum(freqs) / SR
    x = np.sin(phase)
    if noise_amount:
        rng = np.random.default_rng(int(f0 + f1 + duration * 1000))
        noise = rng.normal(0, 1, n)
        # Crude smoothing produces a soft whoosh without any sampled audio.
        kernel = np.hanning(180)
        kernel /= kernel.sum()
        noise = np.convolve(noise, kernel, mode='same')
        x = x * 0.65 + noise * noise_amount
    return stereo(x * env(n, 0.04, min(0.5, duration / 2)))


def impact(duration=0.8):
    n = int(duration * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(88)
    noise = rng.normal(0, 1, n)
    kernel = np.hanning(260)
    kernel /= kernel.sum()
    noise = np.convolve(noise, kernel, mode='same') * np.exp(-12 * t)
    x = 1.3 * np.sin(2 * math.pi * 82 * t) * np.exp(-10 * t) + noise * 1.6
    return stereo(x * env(n, 0.002, 0.35))


def main():
    write_mp3('ambient.mp3', ambient())
    write_mp3('click.mp3', click())
    write_mp3('hover.mp3', hover())
    write_mp3('hover_old.mp3', chime())
    write_mp3('scroll.mp3', sweep(1.97, 180, 760, 1.4))
    write_mp3('sfx-impact.mp3', impact())
    write_mp3('sfx-rewind.mp3', sweep(1.0, 1250, 210, 0.45))
    write_mp3('sfx-rise.mp3', sweep(1.2, 220, 1320, 0.45))


if __name__ == '__main__':
    main()
