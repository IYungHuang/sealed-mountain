"""舊地城的底層環境聲：水道的水、水車的槳一下一下吃水。沒有錄音，全部合成，頭尾接得起來。

python3 tools/audio/millrace.py <輸出.wav>，再用 ffmpeg 轉成 AAC：
ffmpeg -i 輸出.wav -af loudnorm=I=-30:TP=-3 -c:a aac -b:a 80k assets/sfx/amb_millrace.m4a
"""
import sys
import wave

import numpy as np

RATE, LONG = 44100, 16
N = RATE * LONG
rng = np.random.default_rng(7)


def shaped(low, high, tilt):
    """繞一圈接得起來的噪音：直接在頻域造，low～high 之間，越高越弱"""
    f = np.fft.rfftfreq(N, 1 / RATE)
    band = 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
    spec = band * np.maximum(f, 20) ** -tilt * np.exp(1j * rng.uniform(0, 2 * np.pi, len(f)))
    x = np.fft.irfft(spec, N)
    return x / np.abs(x).max()


def drift(slow, depth):
    """慢慢起伏，每一圈回到原點"""
    t = np.arange(N) / N
    return 1 + depth * sum(np.sin(2 * np.pi * (k * t + rng.random())) / slow for k in range(1, slow + 1))


def bubbles(count):
    """水裡的氣泡：每一顆是往上滑一點的短促純音，遠近不同"""
    out = np.zeros(N)
    for _ in range(count):
        f0, dur = rng.uniform(380, 1900) ** 1.0, rng.uniform(0.012, 0.05)
        n = int(dur * 5 * RATE)
        t = np.arange(n) / RATE
        tone = np.sin(2 * np.pi * (f0 * t + f0 * 2.2 * t * t)) * np.exp(-t / dur) * rng.uniform(0.1, 1) ** 2
        at = rng.integers(0, N)
        idx = (at + np.arange(n)) % N
        out[idx] += tone
    return out / np.abs(out).max()


def paddles(turns=2, blades=12):
    """槳一片片拍進水裡：一圈八秒，十二片"""
    out, body = np.zeros(N), shaped(90, 900, 0.6)
    beat = N // (turns * blades)
    for i in range(turns * blades):
        n = int(0.5 * RATE)
        t = np.arange(n) / RATE
        env = np.minimum(t / 0.05, 1) * np.exp(-t / 0.13) * rng.uniform(0.6, 1)
        idx = (i * beat + int(rng.uniform(-0.03, 0.03) * RATE) + np.arange(n)) % N
        out[idx] += body[idx] * env
    return out / np.abs(out).max()


def main():
    race = shaped(140, 1500, 0.75) * drift(5, 0.25)
    hiss = shaped(1500, 5200, 0.4) * drift(7, 0.3)
    deep = shaped(35, 130, 0.5) * drift(3, 0.3)
    left = right = race * 0.5 + deep * 0.34 + paddles() * 0.5
    left = left + hiss * 0.1 + bubbles(700) * 0.2
    right = np.roll(right, 400) + np.roll(hiss, RATE) * 0.1 + bubbles(700) * 0.2
    both = np.stack([left, right], 1)
    both = both / np.abs(both).max() * 0.6
    with wave.open(sys.argv[1], "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((both * 32767).astype("<i2").tobytes())


main()
