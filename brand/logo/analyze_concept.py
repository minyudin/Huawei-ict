"""Segment the user's concept image (reference/user-concept.png) into its elements.

Prints every connected ink component (bbox, area, mean colour) and writes out/segments.png where each
component is drawn in a distinct colour with its index, so the elements (torso strokes, vertebrae, swoosh,
patch, waveform) can be mapped before vectorising.
"""
from __future__ import annotations

import pathlib

import cv2
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "reference" / "user-concept.png"
OUT = HERE / "out"


def imread(path: pathlib.Path) -> np.ndarray:
    """cv2.imread cannot open non-ASCII paths on Windows; decode from bytes instead."""
    return cv2.imdecode(np.fromfile(str(path), dtype=np.uint8), cv2.IMREAD_COLOR)


def imwrite(path: pathlib.Path, img: np.ndarray) -> None:
    ok, buf = cv2.imencode(path.suffix, img)
    if not ok:
        raise RuntimeError(f"encode failed: {path}")
    buf.tofile(str(path))


def ink_mask(img: np.ndarray, thr: float) -> np.ndarray:
    """Pixels whose distance from pure white exceeds thr (0-441)."""
    d = np.sqrt(((255.0 - img.astype(np.float32)) ** 2).sum(axis=2))
    return (d > thr).astype(np.uint8)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    img = imread(SRC)                                       # BGR
    h, w = img.shape[:2]
    mask = ink_mask(img, 38.0)
    n, labels, stats, cents = cv2.connectedComponentsWithStats(mask, connectivity=8)
    order = sorted(range(1, n), key=lambda i: -stats[i, cv2.CC_STAT_AREA])
    vis = np.full((h, w, 3), 255, np.uint8)
    rng = np.random.default_rng(3)
    print(f"image {w}x{h}, components (area >= 30):")
    keep = 0
    for rank, i in enumerate(order):
        x, y, bw, bh, area = stats[i]
        if area < 30:
            continue
        keep += 1
        sel = labels == i
        b, g, r = img[sel].mean(axis=0)
        col = rng.integers(40, 220, 3).tolist()
        vis[sel] = col
        cx, cy = cents[i]
        cv2.putText(vis, str(rank), (int(cx) - 6, int(cy) + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1, cv2.LINE_AA)
        print(f"  #{rank:<3} bbox=({x:3d},{y:3d}) {bw:3d}x{bh:<3d} area={area:6d}  mean RGB=({r:5.1f},{g:5.1f},{b:5.1f})")
    imwrite(OUT / "segments.png", cv2.resize(vis, (w * 2, h * 2), interpolation=cv2.INTER_NEAREST))
    print(f"kept {keep} components -> out/segments.png")


if __name__ == "__main__":
    main()
