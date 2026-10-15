"""Rebuild the user's concept image (reference/user-concept.png) as a clean vector mark.

Faithful to the concept's composition, colours and gradients, but cleaned up:
  * torso strokes + swoosh  : traced contours, smoothed, cubic Bezier, linear gradients sampled from the image
  * vertebrae               : re-drawn as one consistent rounded vertebra shape at the traced positions /
                              sizes / angles / colours (the AI-generated blocks were irregular)
  * patch                   : flat rounded square with a soft gradient, hairline border and a teal electrode dot
  * waveform                : centre line through the traced extremes, uniform stroke, teal -> orange gradient
Writes out/myoguard-concept-mark.svg and out/concept-compare.png (original | vector | overlay).
"""
from __future__ import annotations

import math
import pathlib

import cv2
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "reference" / "user-concept.png"
OUT = HERE / "out"

STROKES = {6: "shoulder-left", 1: "shoulder-right", 4: "waist-left", 5: "waist-right", 14: "hip-left", 18: "hip-right"}
SWOOSH = 0
VERTEBRAE = [21, 20, 19, 17, 15, 13, 12, 11, 8, 7, 10, 9, 16]      # top -> bottom
PATCH = 2
WAVE = 3


# ------------------------------------------------------------------ io / helpers
def imread(path: pathlib.Path) -> np.ndarray:
    return cv2.imdecode(np.fromfile(str(path), dtype=np.uint8), cv2.IMREAD_COLOR)


def imwrite(path: pathlib.Path, img: np.ndarray) -> None:
    ok, buf = cv2.imencode(path.suffix, img)
    if not ok:
        raise RuntimeError(path)
    buf.tofile(str(path))


def f2(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


def hexc(rgb) -> str:
    r, g, b = (int(round(max(0, min(255, c)))) for c in rgb)
    return f"#{r:02x}{g:02x}{b:02x}"


def mix(a, b, t: float) -> np.ndarray:
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


THEME = "color"        # "color": traced colours | "white": monochrome white for the teal-lime gradient


def paint(rgb) -> tuple[str, float]:
    """Theme a sampled colour -> (fill, opacity). In white mode the original's light-to-dark fades become
    opacity, so the depth of the drawing survives on coloured backgrounds."""
    if THEME == "white":
        lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]
        return "#ffffff", float(np.clip((255.0 - lum) / (255.0 - 95.0), 0.30, 1.0))
    return hexc(rgb), 1.0


def components(img: np.ndarray):
    d = np.sqrt(((255.0 - img.astype(np.float32)) ** 2).sum(axis=2))
    mask = (d > 38.0).astype(np.uint8)
    n, labels, stats, cents = cv2.connectedComponentsWithStats(mask, connectivity=8)
    order = sorted(range(1, n), key=lambda i: -stats[i, cv2.CC_STAT_AREA])
    rank_to_label = {rank: lab for rank, lab in enumerate(order)}
    return labels, stats, cents, rank_to_label


def core_colour(pixels_bgr: np.ndarray, frac: float = 0.4) -> np.ndarray:
    """Mean of the darkest `frac` of the pixels (ignores anti-aliased, white-blended edges). Returns RGB."""
    lum = pixels_bgr.astype(np.float32) @ np.array([0.114, 0.587, 0.299], np.float32)
    k = max(1, int(len(lum) * frac))
    idx = np.argsort(lum)[:k]
    b, g, r = pixels_bgr[idx].mean(axis=0)
    return np.array([r, g, b])


# ------------------------------------------------------------------ contour -> smooth closed path
def smooth_closed(pts: np.ndarray, sigma: float) -> np.ndarray:
    n = len(pts)
    rad = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-rad, rad + 1) / sigma) ** 2)
    k /= k.sum()
    out = np.empty_like(pts, dtype=np.float64)
    for d in range(2):
        padded = np.concatenate([pts[-rad:, d], pts[:, d], pts[:rad, d]])
        out[:, d] = np.convolve(padded, k, mode="valid")[:n]
    return out


def resample_closed(pts: np.ndarray, step: float) -> np.ndarray:
    closed = np.vstack([pts, pts[:1]])
    seg = np.sqrt((np.diff(closed, axis=0) ** 2).sum(axis=1))
    s = np.concatenate([[0], np.cumsum(seg)])
    m = max(8, int(s[-1] / step))
    t = np.linspace(0, s[-1], m, endpoint=False)
    return np.stack([np.interp(t, s, closed[:, 0]), np.interp(t, s, closed[:, 1])], axis=1)


def catmull_closed(pts: np.ndarray) -> str:
    n = len(pts)
    d = [f"M{f2(pts[0][0])},{f2(pts[0][1])}"]
    for i in range(n):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = p1 + (p2 - p0) / 6.0
        c2 = p2 - (p3 - p1) / 6.0
        d.append(f"C{f2(c1[0])},{f2(c1[1])} {f2(c2[0])},{f2(c2[1])} {f2(p2[0])},{f2(p2[1])}")
    return "".join(d) + "Z"


def catmull_open(pts: np.ndarray) -> str:
    n = len(pts)
    d = [f"M{f2(pts[0][0])},{f2(pts[0][1])}"]
    for i in range(n - 1):
        p0 = pts[i - 1] if i > 0 else pts[i]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[i + 2] if i + 2 < n else pts[i + 1]
        c1 = p1 + (p2 - p0) / 6.0
        c2 = p2 - (p3 - p1) / 6.0
        d.append(f"C{f2(c1[0])},{f2(c1[1])} {f2(c2[0])},{f2(c2[1])} {f2(p2[0])},{f2(p2[1])}")
    return "".join(d)


def traced_path(mask: np.ndarray, sigma: float = 1.6, step: float = 3.2) -> str:
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cnts, key=cv2.contourArea)[:, 0, :].astype(np.float64)
    c = smooth_closed(c, sigma)
    c = resample_closed(c, step)
    return catmull_closed(c)


def axis_gradient(img: np.ndarray, sel: np.ndarray, gid: str, bins: int = 7) -> tuple[str, str]:
    """Linear gradient along the principal axis of a component, stops = core colour per bin."""
    ys, xs = np.nonzero(sel)
    pts = np.stack([xs, ys], axis=1).astype(np.float64)
    mu = pts.mean(axis=0)
    _, _, vt = np.linalg.svd(pts - mu, full_matrices=False)
    ax = vt[0]
    proj = (pts - mu) @ ax
    lo, hi = proj.min(), proj.max()
    p1, p2 = mu + ax * lo, mu + ax * hi
    stops = []
    pix = img[ys, xs]
    for b in range(bins):
        a, z = lo + (hi - lo) * b / bins, lo + (hi - lo) * (b + 1) / bins
        m = (proj >= a) & (proj <= z)
        if m.sum() < 6:
            continue
        stops.append(((b + 0.5) / bins, core_colour(pix[m])))
    stop_xml = "".join(f'<stop offset="{f2(o)}" stop-color="{paint(c)[0]}" stop-opacity="{f2(paint(c)[1])}"/>'
                       for o, c in stops)
    grad = (f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{f2(p1[0])}" y1="{f2(p1[1])}" '
            f'x2="{f2(p2[0])}" y2="{f2(p2[1])}">{stop_xml}</linearGradient>')
    return grad, f"url(#{gid})"


# ------------------------------------------------------------------ vertebrae
def vertebra_d(w: float, h: float) -> str:
    """Rounded vertebral body centred on the origin: slightly concave end plates and waist."""
    r = 0.38 * min(w, h)
    dv = 0.07 * h          # end-plate concavity
    dw = 0.035 * w         # waist
    x0, x1, y0, y1 = -w / 2, w / 2, -h / 2, h / 2
    return (f"M{f2(x0 + r)},{f2(y0)}"
            f"Q{f2(0)},{f2(y0 + dv)} {f2(x1 - r)},{f2(y0)}"
            f"Q{f2(x1)},{f2(y0)} {f2(x1)},{f2(y0 + r)}"
            f"Q{f2(x1 - dw)},{f2(0)} {f2(x1)},{f2(y1 - r)}"
            f"Q{f2(x1)},{f2(y1)} {f2(x1 - r)},{f2(y1)}"
            f"Q{f2(0)},{f2(y1 - dv)} {f2(x0 + r)},{f2(y1)}"
            f"Q{f2(x0)},{f2(y1)} {f2(x0)},{f2(y1 - r)}"
            f"Q{f2(x0 + dw)},{f2(0)} {f2(x0)},{f2(y0 + r)}"
            f"Q{f2(x0)},{f2(y0)} {f2(x0 + r)},{f2(y0)}Z")


def vertebrae_svg(img, labels, r2l) -> str:
    rows = []
    for rank in VERTEBRAE:
        sel = labels == r2l[rank]
        ys, xs = np.nonzero(sel)
        pts = np.stack([xs, ys], axis=1).astype(np.float32)
        (cx, cy), (rw, rh), ang = cv2.minAreaRect(pts)
        if rw < rh:                       # normalise: width = the horizontal-ish side
            rw, rh, ang = rh, rw, ang + 90
        while ang > 45:
            ang -= 90
        while ang < -45:
            ang += 90
        rows.append([cx, cy, rw, rh, ang, core_colour(img[ys, xs])])
    a = np.array([[r[0], r[1], r[2], r[3], r[4]] for r in rows])
    idx = np.arange(len(rows))
    # smooth the progression so the column reads as one spine: centre line on a cubic, sizes on quadratics,
    # angles as a clamped running mean (a polynomial over-swings at the ends)
    cy_fit = a[:, 1]
    cx_fit = np.polyval(np.polyfit(cy_fit, a[:, 0], 3), cy_fit)
    w_fit = np.polyval(np.polyfit(idx, a[:, 2], 2), idx)
    h_fit = np.polyval(np.polyfit(idx, a[:, 3], 2), idx)
    raw = np.clip(a[:, 4], -24, 24)
    ang_fit = np.array([raw[max(0, i - 1): i + 2].mean() for i in range(len(raw))])
    defs, out = [], []
    for i in range(len(rows)):
        col = rows[i][5]
        w, h = w_fit[i] * 0.96, h_fit[i] * 0.86          # keep a clear gap (intervertebral disc) between bodies
        gid = f"vert{i}"
        top, mid, bot = paint(mix(col, (255, 255, 255), 0.30)), paint(col), paint(mix(col, (0, 0, 0), 0.10))
        defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="0.35" y2="1">'
                    f'<stop offset="0" stop-color="{top[0]}" stop-opacity="{f2(top[1])}"/>'
                    f'<stop offset="0.45" stop-color="{mid[0]}" stop-opacity="{f2(mid[1])}"/>'
                    f'<stop offset="1" stop-color="{bot[0]}" stop-opacity="{f2(bot[1])}"/></linearGradient>')
        out.append(f'<path transform="translate({f2(cx_fit[i])} {f2(cy_fit[i])}) rotate({f2(ang_fit[i])})" '
                   f'd="{vertebra_d(w, h)}" fill="url(#{gid})"/>')
    return "".join(defs), "".join(out)


# ------------------------------------------------------------------ patch
def patch_svg(img, labels, r2l):
    sel = labels == r2l[PATCH]
    ys, xs = np.nonzero(sel)
    pts = np.stack([xs, ys], axis=1).astype(np.float32)
    (cx, cy), (rw, rh), ang = cv2.minAreaRect(pts)
    while ang > 45:
        ang -= 90
    while ang < -45:
        ang += 90
    side_w, side_h = max(rw, rh), min(rw, rh)
    x0, y0, x1, y1 = int(cx - side_w / 2), int(cy - side_h / 2), int(cx + side_w / 2), int(cy + side_h / 2)
    roi = img[y0:y1, x0:x1].astype(np.int32)
    b, g, r = roi[..., 0], roi[..., 1], roi[..., 2]
    teal = (b - r > 60) & (g - r > 40)
    ty, tx = np.nonzero(teal)
    dx, dy, dr = (tx.mean() + x0, ty.mean() + y0, math.sqrt(len(tx) / math.pi)) if len(tx) else (cx, cy, side_h * .12)
    w, h, rad = side_w * 0.92, side_h * 0.92, min(side_w, side_h) * 0.24
    dot = np.array([38, 140, 168])                   # electrode: the concept's teal (sampled dot was skewed blue)
    if THEME == "white":
        defs = ""
        body = (f'<g transform="translate({f2(cx)} {f2(cy)}) rotate({f2(ang)})">'
                f'<rect x="{f2(-w / 2)}" y="{f2(-h / 2)}" width="{f2(w)}" height="{f2(h)}" rx="{f2(rad)}" '
                f'fill="#ffffff"/></g>'
                f'<circle cx="{f2(dx)}" cy="{f2(dy)}" r="{f2(dr * 1.75)}" fill="#50b9af" opacity="0.28"/>'
                f'<circle cx="{f2(dx)}" cy="{f2(dy)}" r="{f2(dr)}" fill="#3a9e98"/>')
    else:
        defs = ('<linearGradient id="patchFill" x1="0" y1="0" x2="1" y2="1">'
                '<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e3e9ee"/></linearGradient>')
        body = (f'<g transform="translate({f2(cx)} {f2(cy)}) rotate({f2(ang)})">'
                f'<rect x="{f2(-w / 2)}" y="{f2(-h / 2)}" width="{f2(w)}" height="{f2(h)}" rx="{f2(rad)}" '
                f'fill="url(#patchFill)" stroke="#c6d1d9" stroke-width="1.5"/>'
                f'<rect x="{f2(-w / 2 + 5.5)}" y="{f2(-h / 2 + 5.5)}" width="{f2(w - 11)}" height="{f2(h - 11)}" '
                f'rx="{f2(rad * 0.68)}" fill="none" stroke="#ffffff" stroke-width="1.3"/></g>'
                f'<circle cx="{f2(dx)}" cy="{f2(dy)}" r="{f2(dr * 1.75)}" fill="{hexc(dot)}" opacity="0.13"/>'
                f'<circle cx="{f2(dx)}" cy="{f2(dy)}" r="{f2(dr)}" fill="{hexc(dot)}"/>')
    return defs, body, (cx + w / 2, dy)


# ------------------------------------------------------------------ waveform
def wave_svg(img, labels, r2l, start_xy):
    sel = labels == r2l[WAVE]
    ys, xs = np.nonzero(sel)
    xmin, xmax = int(xs.min()), int(xs.max())
    top = np.full(xmax + 1, np.nan)
    bot = np.full(xmax + 1, np.nan)
    for x in range(xmin, xmax + 1):
        col = ys[xs == x]
        if len(col):
            top[x], bot[x] = col.min(), col.max()
    thick = float(np.nanmedian((bot - top)[xmin + 5: xmin + 25]) or 6.0)
    base = float(np.nanmedian(((top + bot) / 2)[xmax - 40: xmax - 10]))
    xs_r = np.arange(xmin, xmax + 1)
    up = base - top[xmin: xmax + 1]
    dn = bot[xmin: xmax + 1] - base
    ext, win = [], 5
    for i in range(win, len(xs_r) - win):
        if up[i] > thick * 1.2 and up[i] == np.nanmax(up[i - win: i + win + 1]):
            ext.append((xs_r[i], top[xs_r[i]] + thick / 2, "p"))
        if dn[i] > thick * 1.2 and dn[i] == np.nanmax(dn[i - win: i + win + 1]):
            ext.append((xs_r[i], bot[xs_r[i]] - thick / 2, "t"))
    ext.sort()
    merged = []
    for e in ext:
        if merged and merged[-1][2] == e[2] and e[0] - merged[-1][0] < 6:
            continue
        merged.append(e)
    pts = [np.array(start_xy, float), np.array([merged[0][0] - 10, base])]
    pts += [np.array([x, y]) for x, y, _ in merged]
    pts += [np.array([merged[-1][0] + 12, base]), np.array([xmax, base])]
    d = catmull_open(np.array(pts))
    cols = [core_colour(img[ys[(xs >= a) & (xs < a + 25)], xs[(xs >= a) & (xs < a + 25)]])
            for a in np.linspace(xmin, xmax - 25, 6)]
    stops = []
    for i, c in enumerate(cols):
        off = 0.82 * i / (len(cols) - 1)
        fill, op = paint(c) if THEME == "white" else (hexc(c), 1.0)
        if THEME == "white":
            op = 1.0
        stops.append(f'<stop offset="{f2(off)}" stop-color="{fill}" stop-opacity="{f2(op)}"/>')
    last = "#ffffff" if THEME == "white" else hexc(cols[-1])
    stops.append(f'<stop offset="1" stop-color="{last}" stop-opacity="0"/>')     # tail fades out, as in the concept
    defs = (f'<linearGradient id="waveGrad" gradientUnits="userSpaceOnUse" x1="{f2(start_xy[0])}" y1="0" '
            f'x2="{f2(xmax)}" y2="0">{"".join(stops)}</linearGradient>')
    body = (f'<path d="{d}" fill="none" stroke="url(#waveGrad)" stroke-width="{f2(thick * 0.95)}" '
            f'stroke-linecap="round" stroke-linejoin="round"/>')
    return defs, body


# ------------------------------------------------------------------ assemble
def build(theme: str = "color"):
    """Returns (defs, body, box, palette) of the mark in image coordinates."""
    global THEME
    THEME = theme
    img = imread(SRC)
    labels, stats, cents, r2l = components(img)
    defs, body = [], []
    for rank, name in [(SWOOSH, "swoosh")] + list(STROKES.items()):
        sel = labels == r2l[rank]
        g, fill = axis_gradient(img, sel, f"g-{name}-{theme}")
        defs.append(g)
        body.append(f'<path d="{traced_path(sel.astype(np.uint8))}" fill="{fill}"/>')
    vdefs, vbody = vertebrae_svg(img, labels, r2l)
    defs.append(vdefs)
    body.append(f"<g>{vbody}</g>")
    pdefs, pbody, wave_start = patch_svg(img, labels, r2l)
    wdefs, wbody = wave_svg(img, labels, r2l, wave_start)
    defs += [pdefs, wdefs]
    body += [wbody, pbody]
    ys, xs = np.nonzero(labels > 0)
    pad = 6
    box = (int(xs.min()) - pad, int(ys.min()) - pad, int(xs.max() - xs.min()) + 2 * pad, int(ys.max() - ys.min()) + 2 * pad)
    teal = core_colour(img[labels == r2l[4]])                # left waist stroke
    blue = core_colour(img[labels == r2l[SWOOSH]], 0.12)      # deepest part of the swoosh
    palette = {"teal": hexc(mix(teal, (0, 0, 0), 0.08)), "blue": hexc(mix(blue, (0, 0, 0), 0.12))}
    # gradient ids must stay unique when several themed marks share one document
    joined_defs, joined_body = "".join(defs), "".join(body)
    for gid in ("patchFill", "waveGrad") + tuple(f"vert{i}" for i in range(len(VERTEBRAE))):
        joined_defs = joined_defs.replace(f'id="{gid}"', f'id="{gid}-{theme}"')
        joined_body = joined_body.replace(f"url(#{gid})", f"url(#{gid}-{theme})")
    return joined_defs, joined_body, box, palette


def mark_svg(theme: str) -> str:
    defs, body, (x, y, w, h), _ = build(theme)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" role="img" aria-label="MyoGuard">'
            f'<title>MyoGuard</title><defs>{defs}</defs>{body}</svg>')


# ------------------------------------------------------------------ lockups (mark + wordmark)
WORDMARK = ("Myo", "Guard")
TAGLINE = "LUMBAR FATIGUE INTELLIGENCE"


def text_block(theme: str, palette: dict, x: float, cap_top: float, cap: float):
    """Two-tone wordmark (Myo = teal, Guard = deep blue) shaped as ONE word so the o-G kerning is kept,
    plus a tracked tagline justified to the wordmark width."""
    import fonttext as FT
    wm, tg = FT.FontRun(FT.FONT_WORDMARK), FT.FontRun(FT.FONT_TAGLINE)
    size = cap / (wm.cap / wm.upem)
    base = cap_top + cap
    c1, c2, ct = ((palette["teal"], palette["blue"], "#5d8796") if theme == "color"
                  else ("#ffffff", "#ffffff", "#ffffff"))
    word = "".join(WORDMARK)
    (d1, d2), width = wm.paths(word, size, x, base, tracking=-0.008, splits=(len(WORDMARK[0]),))
    tcap = 0.27 * cap
    tsize = tcap / (tg.cap / tg.upem)
    _, natural = tg.layout(TAGLINE, tsize, 0.0)
    n = len(TAGLINE)
    track = (width - natural) / ((n - 1) * tsize) if n > 1 else 0.0
    tbase = base + 0.62 * cap
    (dt,), _ = tg.paths(TAGLINE, tsize, x + 0.01 * size, tbase, tracking=track)
    op_t = "0.82" if theme == "white" else "1"
    svg = (f'<path fill="{c1}" d="{d1}"/><path fill="{c2}" d="{d2}"/>'
           f'<path fill="{ct}" fill-opacity="{op_t}" d="{dt}"/>')
    return svg, width, tbase


def lockup_horizontal(theme: str) -> str:
    defs, body, (bx, by, bw, bh), pal = build(theme)
    cap = 0.215 * bh
    gap = 0.07 * bh
    tx = bw + gap
    cap_top = 0.40 * bh
    txt, tw, tbase = text_block(theme, pal, tx, cap_top, cap)
    total_w, total_h = tx + tw + 4, bh
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {f2(total_w)} {f2(total_h)}" role="img" '
            f'aria-label="MyoGuard"><title>MyoGuard</title><defs>{defs}</defs>'
            f'<g transform="translate({-bx} {-by})">{body}</g>{txt}</svg>')


def lockup_vertical(theme: str) -> str:
    defs, body, (bx, by, bw, bh), pal = build(theme)
    cap = 0.16 * bh
    probe, tw, _ = text_block(theme, pal, 0, 0, cap)
    total_w = max(bw, tw) + 8
    tx = (total_w - tw) / 2
    cap_top = bh + 0.07 * bh
    txt, tw, tbase = text_block(theme, pal, tx, cap_top, cap)
    total_h = tbase + 0.05 * bh
    mx = (total_w - bw) / 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {f2(total_w)} {f2(total_h)}" role="img" '
            f'aria-label="MyoGuard"><title>MyoGuard</title><defs>{defs}</defs>'
            f'<g transform="translate({f2(mx - bx)} {-by})">{body}</g>{txt}</svg>')


# ------------------------------------------------------------------ previews
def edge_shot(html: pathlib.Path, png: pathlib.Path, size: str) -> None:
    import subprocess
    edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    subprocess.run([edge, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--window-size={size}",
                    f"--screenshot={png}", html.as_uri()], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   timeout=90)


def compare(svg_path: pathlib.Path, box) -> None:
    html = OUT / "concept-compare.html"
    x, y, w, h = box
    src, vec = SRC.as_uri(), svg_path.as_uri()
    html.write_text(f"""<html><body style="margin:0;display:flex;background:#fff">
<div style="width:678px;height:619px;position:relative;border-right:1px solid #ddd"><img src="{src}"></div>
<div style="width:678px;height:619px;position:relative;border-right:1px solid #ddd">
  <img src="{vec}" style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px"></div>
<div style="width:678px;height:619px;position:relative"><img src="{src}" style="opacity:.35">
  <img src="{vec}" style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;opacity:.6"></div>
</body></html>""", encoding="utf-8")
    edge_shot(html, OUT / "concept-compare.png", "2036,619")


def preview() -> None:
    html = OUT / "concept-preview.html"
    grad = ("linear-gradient(to left top,#A6DB50,#93DD70,#85DD8C,#7FDCA3,#83D9B6,#82D5BA,#83D1BE,#85CDC0,"
            "#79C8BB,#6CC3B7,#5FBEB3,#50B9AF)")
    html.write_text(f"""<!doctype html><html><head><meta charset="utf-8"><style>
body{{margin:0}} .row{{display:flex;align-items:center;justify-content:space-evenly;height:330px}}
.w{{background:#fff}} .c{{background:#f4f2eb}} .g{{background:{grad}}} .d{{background:#0b1416}}
</style></head><body>
<div class="row w"><img src="myoguard-logo-color.svg" style="height:250px"><img src="myoguard-logo-vertical-color.svg" style="height:290px"></div>
<div class="row c"><img src="myoguard-logo-color.svg" style="height:170px"><img src="myoguard-mark-color.svg" style="height:120px"><img src="myoguard-mark-color.svg" style="height:56px"><img src="myoguard-mark-color.svg" style="height:32px"></div>
<div class="row g"><img src="myoguard-logo-white.svg" style="height:250px"><img src="myoguard-mark-white.svg" style="height:120px"><img src="myoguard-mark-white.svg" style="height:40px"></div>
<div class="row d"><img src="myoguard-logo-white.svg" style="height:200px"><img src="myoguard-logo-vertical-white.svg" style="height:290px"></div>
</body></html>""", encoding="utf-8")
    edge_shot(html, OUT / "concept-preview.png", "1500,1320")


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for theme in ("color", "white"):
        (OUT / f"myoguard-mark-{theme}.svg").write_text(mark_svg(theme), encoding="utf-8")
        (OUT / f"myoguard-logo-{theme}.svg").write_text(lockup_horizontal(theme), encoding="utf-8")
        (OUT / f"myoguard-logo-vertical-{theme}.svg").write_text(lockup_vertical(theme), encoding="utf-8")
    _, _, box, _ = build("color")
    compare(OUT / "myoguard-mark-color.svg", box)
    preview()
    print("written:", ", ".join(sorted(p.name for p in OUT.glob("myoguard-*.svg"))))


if __name__ == "__main__":
    main()
