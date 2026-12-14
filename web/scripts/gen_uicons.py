#!/usr/bin/env python3
"""
Generator ikon panel admin: Flaticon UIcons "Regular Rounded" (fi-rr-*) → path SVG 24×24.

Ikon diambil dari font resmi paket npm @flaticon/flaticon-uicons, lalu ditulis sebagai path SVG
(fill="currentColor") ke src/lib/uicons.ts. Dengan begitu panel admin tidak perlu memuat font ikon
(±380 KB) dan ikon tetap tajam di semua ukuran.

Lisensi: Flaticon License (gratis dengan atribusi). Kredit "Ikon oleh Flaticon" tampil di sidebar admin.

Cara pakai (butuh fonttools + brotli):
  cd /tmp && npm pack @flaticon/flaticon-uicons && tar xzf flaticon-flaticon-uicons-*.tgz
  python3 scripts/gen_uicons.py /tmp/package/css
Tambahkan nama ikon baru ke ICONS di bawah, lalu jalankan ulang.
"""
from __future__ import annotations

import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "lib" / "uicons.ts"

# Nama kelas fi-rr-* yang dipakai panel admin (urut abjad).
ICONS = sorted(
    set(
        """
        ad angle-small-down angle-small-right apps arrow-trend-up arrow-up-right bars-filter bell bold bolt
        calendar chart-histogram clapperboard-play chart-line-up check clock comment-alt cross-small database document download
        envelope eye globe grip-dots-vertical info interrogation link-alt list lock menu-burger
        menu-dots menu-dots-vertical mobile-notch paper-plane pencil picture plus heart-rate quote-right
        refresh search settings settings-sliders shield-check sign-out-alt signal-stream smile sparkles stats
        tags triangle-warning user user-add users volume wifi
        microphone edit sidebar phone-call home trash chart-candlestick journal-alt
        """.split()
    )
)

# Glyph yang terlalu besar dibanding ikon garis lama: diberi ruang tepi lebih lebar.
BOX = {"arrow-up-right": "-6 -6 36 36", "plus": "-4.5 -4.5 33 33", "arrow-trend-up": "-3.5 -3.5 31 31"}


def _fmt(v: float) -> str:
    s = f"{v:.1f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def load(css_dir: str) -> dict[str, str]:
    """Kembalikan {nama: path d} dalam kotak 0 0 24 24 untuk setiap nama di ICONS."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.ttLib import TTFont

    css = Path(css_dir, "regular", "rounded.css").read_text()
    font_path = glob.glob(str(Path(css_dir, "uicons-regular-rounded-*.woff2")))[0]
    font = TTFont(font_path)
    upm = font["head"].unitsPerEm
    asc = font["hhea"].ascent
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    k = 24 / upm
    out: dict[str, str] = {}
    for name in ICONS:
        m = re.search(r"\.fi-rr-" + re.escape(name) + r':before\{content:"\\([0-9a-f]+)"\}', css)
        if not m:
            raise SystemExit(f"ikon tidak ditemukan: fi-rr-{name}")
        glyph = cmap[int(m.group(1), 16)]
        pen = SVGPathPen(gs, ntos=_fmt)
        gs[glyph].draw(TransformPen(pen, (k, 0, 0, -k, 0, asc * k)))
        out[name] = pen.getCommands()
    return out


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    icons = load(sys.argv[1])
    lines = [
        "// Dihasilkan oleh scripts/gen_uicons.py dari Flaticon UIcons Regular Rounded — JANGAN diedit manual.",
        "// Lisensi Flaticon: gratis dengan atribusi (kredit tampil di sidebar admin).",
        "",
        "/** Path SVG (kotak 0 0 24 24, isi currentColor) per nama ikon fi-rr-*. */",
        "export const UICONS = {",
    ]
    for name, d in icons.items():
        lines.append(f'  "{name}": "{d}",')
    lines += [
        "} as const;",
        "",
        "export type UiconName = keyof typeof UICONS;",
        "",
        "/** Kotak pandang dengan sedikit ruang tepi: glyph UIcons memenuhi 24×24, jadi diberi napas agar seimbang dengan teks. */",
        'export const UICON_VIEWBOX = "-2.5 -2.5 29 29";',
        "const BOX: Partial<Record<UiconName, string>> = " + json.dumps(BOX) + ";",
        "/** Kotak pandang per ikon (beberapa glyph besar diberi ruang tepi lebih lebar). */",
        "export const uiconBox = (name: UiconName): string => BOX[name] ?? UICON_VIEWBOX;",
        "",
        "/** Markup <svg> satu ikon, untuk HTML string (papan admin, bind). */",
        "export function uiconSvg(name: UiconName, size = 18, attrs = \"\"): string {",
        '  return `<svg width="${size}" height="${size}" viewBox="${uiconBox(name)}" fill="currentColor" aria-hidden="true"${attrs ? " " + attrs : ""}><path d="${UICONS[name]}"/></svg>`;',
        "}",
        "",
    ]
    OUT.write_text("\n".join(lines))
    print(f"{len(icons)} ikon → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
