"""Generate the landing / login background artwork (MyoGuard originals).

Writes into frontend/public/myoguard/bg/:
  particle-blob.png  white particle "blob": an irregular rounded shape whose rim is dense and centre sparse
  dot-lattice.svg    tile-free lattice of small hollow rings for the hero gradient
and frontend/public/myoguard/icons/arrow-right.svg (swiper navigation arrow).

    python brand/landing/build_landing_bg.py
"""
from __future__ import annotations

import math
import pathlib

import numpy as np
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
BG = ROOT / 'frontend/public/myoguard/bg'
ICONS = ROOT / 'frontend/public/myoguard/icons'


def particle_blob(w: int = 720, h: int = 660, n: int = 9000, seed: int = 7) -> Image.Image:
    rng = np.random.default_rng(seed)
    cx, cy = w / 2, h / 2
    harmonics = [(2, 0.06, 0.4), (3, 0.045, 1.9), (5, 0.02, 0.7)]

    def radius(theta: np.ndarray) -> np.ndarray:
        r = np.ones_like(theta)
        for k, a, ph in harmonics:
            r += a * np.sin(k * theta + ph)
        return r

    theta = rng.uniform(0, 2 * math.pi, n)
    # bias towards the rim: u in [0,1], squashed towards 1
    u = 1 - rng.beta(0.6, 3.0, n)
    u = np.clip(u, 0, 1) ** 0.5
    rx, ry = w * 0.46, h * 0.46
    rr = radius(theta) * u
    x = cx + np.cos(theta) * rr * rx
    y = cy + np.sin(theta) * rr * ry

    img = np.zeros((h, w, 4), dtype=np.float32)
    img[..., :3] = 255
    alpha = img[..., 3]
    sizes = rng.choice([1, 1, 1, 2], n)
    strength = 0.35 + 0.65 * u
    for xi, yi, s, a in zip(x.astype(int), y.astype(int), sizes, strength):
        x0, x1 = max(xi - s // 2, 0), min(xi + (s + 1) // 2 + 1, w)
        y0, y1 = max(yi - s // 2, 0), min(yi + (s + 1) // 2 + 1, h)
        alpha[y0:y1, x0:x1] = np.maximum(alpha[y0:y1, x0:x1], 255 * a)

    # faint body fill so the blob reads as a soft shape, not just dots
    yy, xx = np.mgrid[0:h, 0:w]
    t = np.arctan2((yy - cy) / ry, (xx - cx) / rx)
    d = np.hypot((xx - cx) / rx, (yy - cy) / ry) / radius(t)
    fill = np.where(d < 1, 18 + 40 * (d ** 3), 0)
    alpha[:] = np.maximum(alpha, fill)

    out = Image.fromarray(img.astype(np.uint8), 'RGBA')
    return out.filter(ImageFilter.GaussianBlur(0.6))


def dot_lattice(w: int = 2400, h: int = 1600, step: int = 120, r: float = 5.0) -> str:
    rings = []
    for j, y in enumerate(range(step // 2, h, step // 2)):
        off = (step // 2) if j % 2 else 0
        for x in range(off + step // 4, w, step):
            rings.append(f'<circle cx="{x}" cy="{y}" r="{r}"/>')
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'preserveAspectRatio="xMidYMid slice">'
        f'<g fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.4">{"".join(rings)}</g></svg>\n'
    )


ARROW = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" '
    'stroke="#1A867D" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
    '<path d="M4.5 12h14"/><path d="M13 6.5 18.5 12 13 17.5"/></svg>\n'
)


def main() -> None:
    BG.mkdir(parents=True, exist_ok=True)
    ICONS.mkdir(parents=True, exist_ok=True)
    particle_blob().save(BG / 'particle-blob.png', optimize=True)
    (BG / 'dot-lattice.svg').write_text(dot_lattice(), encoding='utf-8')
    (ICONS / 'arrow-right.svg').write_text(ARROW, encoding='utf-8')
    print('ok')


if __name__ == '__main__':
    main()
