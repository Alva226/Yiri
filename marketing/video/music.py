"""Petite musique de balafon (pentatonique), 46 s, composée et synthétisée ici : aucun droit d'auteur tiers."""
import numpy as np, wave
SR = 48000; DUR = 46.0; BPM = 96
beat = 60 / BPM; bar = 4 * beat
N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(3)

def add(sig, start, pan=0.0, gain=1.0):
    i = int(start * SR)
    if i >= N: return
    sig = sig[: N - i] * gain
    L[i:i + len(sig)] += sig * (1 - max(0, pan))
    R[i:i + len(sig)] += sig * (1 + min(0, pan))

def balafon(f, dur=0.9):
    t = np.arange(int(SR * dur)) / SR
    env = np.minimum(1, t / 0.003) * np.exp(-t / 0.22)
    env4 = np.exp(-t / 0.06)
    s = np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * 2 * f * t) * env4 + 0.28 * np.sin(2 * np.pi * 3.93 * f * t) * env4
    click = rng.standard_normal(len(t)) * np.exp(-t / 0.004) * 0.15
    return (s * env + click) * 0.32

def kick():
    t = np.arange(int(SR * 0.35)) / SR
    f = 45 + 70 * np.exp(-t / 0.04)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / 0.11) * 0.9

def shaker():
    t = np.arange(int(SR * 0.08)) / SR
    n = rng.standard_normal(len(t)); n = np.diff(n, prepend=0)  # passe-haut grossier
    return n * np.exp(-t / 0.018) * 0.06

def bass(f, dur=0.8):
    t = np.arange(int(SR * dur)) / SR
    env = np.minimum(1, t / 0.01) * np.exp(-t / 0.35)
    return (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)) * env * 0.42

NOTE = {'G4': 392.0, 'A4': 440.0, 'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'G5': 783.99, 'A5': 880.0, 'C6': 1046.5}
RIFF_A = ['E5', 'G5', 'A5', None, 'G5', 'E5', 'D5', None]
RIFF_B = ['C5', 'D5', 'E5', None, 'G5', None, 'E5', 'D5']
RIFF_C = ['A4', 'C5', 'D5', None, 'E5', 'D5', 'C5', None]
RIFF_D = ['G4', 'A4', 'C5', None, 'D5', None, 'E5', 'G5']
RIFFS = [RIFF_A, RIFF_B, RIFF_C, RIFF_D]
BASS = [130.81, 110.0, 87.31, 98.0]  # C, A, F, G

nbars = int(DUR / bar) + 1
for b in range(nbars):
    t0 = b * bar
    full = t0 >= 2 * bar - 0.01            # les deux premières mesures : balafon seul
    sparse = 4.4 <= t0 < 9.9               # scène « messages perdus » : plus dépouillé
    riff = RIFFS[b % 4]
    for k, n in enumerate(riff):
        if n and not (sparse and k % 2):
            add(balafon(NOTE[n]), t0 + k * beat / 2, pan=-0.25 if k % 2 else 0.25, gain=0.9 if full else 0.75)
    if full:
        add(bass(BASS[b % 4]), t0)
        add(bass(BASS[b % 4]), t0 + 1.5 * beat, gain=0.7)
        if not sparse:
            for k in range(4):
                add(kick(), t0 + k * beat, gain=1.0 if k in (0, 2) else 0.6)
            for k in range(8):
                if k % 2: add(shaker(), t0 + k * beat / 2, pan=0.4)
    if b == nbars - 2:  # accord final
        for n in ('C5', 'E5', 'G5', 'C6'):
            add(balafon(NOTE[n], 2.5), t0 + bar, gain=0.8)

mix = np.stack([L, R], axis=1)
mix /= np.max(np.abs(mix)) + 1e-9
mix *= 0.7
t = np.arange(N) / SR
fade = np.minimum(1, t / 0.6) * np.clip((DUR - t) / 2.2, 0, 1)
mix *= fade[:, None]
with wave.open('/home/claude/video/musique.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
print('musique ok', round(N / SR, 1), 's')
