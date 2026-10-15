"""Text -> SVG outlines with real kerning (HarfBuzz shaping + fontTools glyph outlines).

Used by vectorize_concept.py for the wordmark and tagline, so the logo carries no font dependency.
Font: Source Sans 3 (Adobe, SIL OFL 1.1, ./fonts) as the open-source stand-in for Myriad Pro, the typeface of
the reference logo the brand follows. Put MyriadPro-Regular.otf / MyriadPro-Bold.otf into ./fonts and point
FONT_WORDMARK / FONT_TAGLINE at them to switch.
"""
from __future__ import annotations

import pathlib

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

FONTS = pathlib.Path(__file__).resolve().parent / "fonts"
FONT_WORDMARK = FONTS / "SourceSans3-Regular.otf"
FONT_TAGLINE = FONTS / "SourceSans3-Bold.otf"


def fmt(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


class FontRun:
    def __init__(self, path: pathlib.Path):
        self.tt = TTFont(str(path))
        self.gs = self.tt.getGlyphSet()
        self.order = self.tt.getGlyphOrder()
        self.upem = self.tt["head"].unitsPerEm
        self.cap = getattr(self.tt["OS/2"], "sCapHeight", 0) or 0.66 * self.upem
        self.hbfont = hb.Font(hb.Face(hb.Blob.from_file_path(str(path))))

    def layout(self, text: str, size: float, tracking: float = 0.0):
        """Shaped glyphs [(name, x, y)] and the advance width (kerning + ligatures applied)."""
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.hbfont, buf, {"kern": True, "liga": True})
        sc = size / self.upem
        glyphs, x = [], 0.0
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            glyphs.append((self.order[info.codepoint], x + pos.x_offset * sc, pos.y_offset * sc))
            x += pos.x_advance * sc + tracking * size
        return glyphs, x - tracking * size

    def ink_left(self, glyph: str, size: float) -> float:
        bp = BoundsPen(self.gs)
        self.gs[glyph].draw(bp)
        return (bp.bounds[0] if bp.bounds else 0.0) * size / self.upem

    def paths(self, text: str, size: float, x: float, baseline: float, tracking: float = 0.0,
              splits: tuple[int, ...] = ()) -> tuple[list[str], float]:
        """Outline path data for the shaped text, optionally split into several paths at glyph indices
        (e.g. splits=(3,) -> 'Myo' | 'Guard' in two colours while keeping the kerning between them)."""
        glyphs, width = self.layout(text, size, tracking)
        sc = size / self.upem
        x -= self.ink_left(glyphs[0][0], size)             # align on the ink, not the side bearing
        bounds = (0,) + tuple(splits) + (len(glyphs),)
        out = []
        for a, b in zip(bounds[:-1], bounds[1:]):
            pen = SVGPathPen(self.gs, ntos=fmt)
            for name, gx, gy in glyphs[a:b]:
                self.gs[name].draw(TransformPen(pen, (sc, 0, 0, -sc, x + gx, baseline - gy)))
            out.append(pen.getCommands())
        return out, width
