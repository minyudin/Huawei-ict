"""Traces the white glyph of the official Huawei Cloud product icons into monochrome SVG paths for the landing-page
technology-stack ticker (same look as the Simple Icons marks: one grey shape, no tile).

Source icons (Huawei Cloud website, product icons; used here only to name the Huawei Cloud services the platform uses):
  https://res-static.hc-cdn.cn/cloudbu-site/public/new-product-icon/<Category>/<Product>.png   (144 x 144)
  DCS:       https://res-static.hc-cdn.cn/cloudbu-site/china/zh-cn/product/dcs/20230829/product_dcs_banner_icon.png
  AgentArts: https://res-static.hc-cdn.cn/cloudbu-site/china/zh-cn/yunying/home2026/product-newicon/AgentArts_1.svg
             (rendered to a 288 px transparent PNG with a headless browser first)

Each icon is a coloured rounded tile with a white glyph. The glyph is "inside the tile, bright and unsaturated"; that
field is upsampled, smoothed, traced with marching squares at 0.5, simplified (Ramer-Douglas-Peucker) and written as an
even-odd path cropped to the glyph's bounding box.

Usage:  python trace_huawei_icons.py <dir with obs.png, ecs.png, ...>   -> writes huawei-icons.json next to this file
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

GRID = 480          # tracing resolution
UNIT = GRID / 24.0  # output coordinates use a 24-unit scale, like Simple Icons
ICONS = ["obs", "ecs", "rds", "dcs", "iotda", "maas", "agentarts", "metastudio", "codearts"]
# Glyphs that are not pure white: AgentArts' second "A" is a translucent tint of the tile colour, so its field is the
# brightness relative to the tile, with less smoothing. (MetaStudio's "M" fades out in dots below the bar; traced, the
# dots read as specks at ticker size, so only its solid white "M" is kept.)
LIGHT = {"agentarts": (0.42, 0.25, 0.8)}  # (threshold, ramp, blur)


def glyph_field(png: Path, key: str) -> np.ndarray:
    im = Image.open(png).convert("RGBA").resize((GRID, GRID), Image.LANCZOS)
    a = np.asarray(im).astype(np.float64) / 255.0
    rgb, alpha = a[..., :3], a[..., 3]
    lo, hi = rgb.min(axis=2), rgb.max(axis=2)
    inside = np.clip((alpha - 0.5) / 0.4, 0, 1)
    if key in LIGHT:
        thr, ramp, blur = LIGHT[key]
        f = np.clip((lo - thr) / ramp, 0, 1) * inside
        return np.pad(gaussian_filter(f, blur), 1)
    bright = np.clip((lo - 0.60) / 0.30, 0, 1)        # white -> 1, saturated tile colour -> 0
    neutral = np.clip(1 - (hi - lo) / 0.30, 0, 1)     # no hue
    f = bright * neutral * inside
    f = gaussian_filter(f, 1.2)
    return np.pad(f, 1)                                # closed contours at the border


def march(f: np.ndarray, level: float = 0.5) -> list[list[tuple[float, float]]]:
    """Marching squares; returns closed rings of (x, y) points."""
    h, w = f.shape
    b = f >= level

    def hp(i, j):  # point on the horizontal edge (i,j)-(i,j+1)
        a, c = f[i, j], f[i, j + 1]
        t = 0.5 if a == c else (level - a) / (c - a)
        return (j + t, float(i))

    def vp(i, j):  # point on the vertical edge (i,j)-(i+1,j)
        a, c = f[i, j], f[i + 1, j]
        t = 0.5 if a == c else (level - a) / (c - a)
        return (float(j), i + t)

    nbr: dict = {}

    def link(e1, e2):
        nbr.setdefault(e1, []).append(e2)
        nbr.setdefault(e2, []).append(e1)

    for i in range(h - 1):
        for j in range(w - 1):
            tl, tr, br, bl = b[i, j], b[i, j + 1], b[i + 1, j + 1], b[i + 1, j]
            idx = (tl << 3) | (tr << 2) | (br << 1) | bl
            if idx in (0, 15):
                continue
            T, R, B, L = ("h", i, j), ("v", i, j + 1), ("h", i + 1, j), ("v", i, j)
            pairs = {
                1: [(L, B)], 2: [(B, R)], 3: [(L, R)], 4: [(T, R)], 6: [(T, B)], 7: [(T, L)],
                8: [(T, L)], 9: [(T, B)], 11: [(T, R)], 12: [(L, R)], 13: [(B, R)], 14: [(L, B)],
            }.get(idx)
            if pairs is None:  # saddles 5 / 10: decide by the cell centre
                centre = (f[i, j] + f[i, j + 1] + f[i + 1, j + 1] + f[i + 1, j]) / 4 >= level
                if idx == 5:
                    pairs = [(T, L), (B, R)] if centre else [(T, R), (L, B)]
                else:
                    pairs = [(T, R), (L, B)] if centre else [(T, L), (B, R)]
            for e1, e2 in pairs:
                link(e1, e2)

    def pt(e):
        return hp(e[1], e[2]) if e[0] == "h" else vp(e[1], e[2])

    rings, seen = [], set()
    for start in nbr:
        if start in seen:
            continue
        ring, prev, cur = [], None, start
        while True:
            seen.add(cur)
            ring.append(pt(cur))
            nxt = [n for n in nbr[cur] if n != prev]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            if cur == start:
                break
        if len(ring) > 8:
            rings.append(ring)
    return rings


def rdp(points: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(points) < 3:
        return points
    p = np.asarray(points)
    a, z = p[0], p[-1]
    d = z - a
    n = np.hypot(*d)
    dist = np.abs(np.cross(d, p - a)) / n if n else np.hypot(*(p - a).T)
    k = int(np.argmax(dist))
    if dist[k] > eps:
        return rdp(points[: k + 1], eps)[:-1] + rdp(points[k:], eps)
    return [points[0], points[-1]]


def area(r) -> float:
    x, y = np.asarray(r).T
    return 0.5 * float(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))


def trace(png: Path, key: str) -> dict:
    rings = [r for r in march(glyph_field(png, key)) if abs(area(r)) > (8 if key in LIGHT else 40)]  # drop specks
    simple = []
    for r in rings:
        half = len(r) // 2
        s = rdp(r[: half + 1], 0.45)[:-1] + rdp(r[half:] + [r[0]], 0.45)[:-1]  # closed ring: two halves
        if len(s) >= 3:
            simple.append(s)
    xs = [x for r in simple for x, _ in r]
    ys = [y for r in simple for _, y in r]
    x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
    gw, gh = x1 - x0, y1 - y0
    # box centred on the glyph: square, so the marks share one visual size; a very flat glyph (MetaStudio's "M")
    # gets a box at most 1.8 : 1 instead, otherwise it would look tiny next to the others at the same height
    bw = max(gw, gh)
    bh = bw if gw <= 1.8 * gh else max(gh, gw / 1.8)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    bx, by = cx - bw / 2, cy - bh / 2
    parts = []
    for r in simple:
        pts = [f"{(x - bx) / UNIT:.2f} {(y - by) / UNIT:.2f}" for x, y in r]
        parts.append("M" + "L".join(pts) + "Z")
    return {"viewBox": f"0 0 {bw / UNIT:.2f} {bh / UNIT:.2f}", "path": "".join(parts), "rings": len(simple)}


def main() -> None:
    src = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    out = {}
    for k in ICONS:
        r = trace(src / f"{k}.png", k)
        out[k] = {"viewBox": r["viewBox"], "path": r["path"]}
        print(f"{k:11s} rings={r['rings']:2d}  path={len(r['path']):5d} chars  viewBox={r['viewBox']}")
    dest = Path(__file__).with_name("huawei-icons.json")
    dest.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"wrote {dest}")


if __name__ == "__main__":
    main()
