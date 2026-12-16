#!/usr/bin/env python3
"""
Generator ikon situs & panel admin: Flaticon UIcons "Regular Rounded" (fi-rr-*), beberapa "Solid Rounded"
(fi-sr-*, nama berawalan sr-) dan logo "Brands" (fi-brands-*, nama berawalan brand-) → path SVG 24×24.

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
        angle-small-left cross arrow-right arrow-trend-down comment-dots flag pulse eye bookmark share
        star minus-small rocket-lunch usd-circle analyse building fire-flame-curved expand
        layout-fluid undo percentage signal-alt newspaper camera zoom-in filter play-alt
        angle-small-up arrow-small-up alarm-clock credit-card wallet exchange bullseye coins stopwatch hastag
        magic-wand square-plus box menu-dots-vertical microphone-slash paper-plane-top clip stop-circle
        phone-slash social-network
        """.split()
        # Situs publik: ikon isi (Solid Rounded, awalan sr-) dan logo merek (Brands, awalan brand-).
        + ["sr-play", "sr-star", "sr-bookmark", "sr-heart", "sr-comment-dots", "sr-share", "sr-bolt", "sr-sun", "sr-moon", "sr-sparkles"]
        + ["brand-instagram", "brand-youtube", "brand-linkedin", "brand-whatsapp", "brand-telegram", "brand-twitter-alt", "brand-apple", "brand-facebook", "brand-tik-tok"]
    )
)

# Glyph yang terlalu besar dibanding ikon garis lama: diberi ruang tepi lebih lebar.
BOX = {"arrow-up-right": "-6 -6 36 36", "plus": "-4.5 -4.5 33 33", "arrow-trend-up": "-3.5 -3.5 31 31"}


def _fmt(v: float) -> str:
    s = f"{v:.1f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


# Set ikon: awalan nama → (berkas CSS, awalan kelas, pola nama font).
SETS = {
    "": ("regular/rounded.css", "fi-rr-", "uicons-regular-rounded-*.woff2"),
    "sr-": ("solid/rounded.css", "fi-sr-", "uicons-solid-rounded-*.woff2"),
    "brand-": ("brands/all.css", "fi-brands-", "uicons-brands-*.woff2"),
}


def _set_of(name: str) -> tuple[str, str]:
    for pre in ("sr-", "brand-"):
        if name.startswith(pre):
            return pre, name[len(pre):]
    return "", name


def load(css_dir: str) -> dict[str, str]:
    """Kembalikan {nama: path d} dalam kotak 0 0 24 24 untuk setiap nama di ICONS."""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.ttLib import TTFont

    fonts: dict[str, tuple] = {}
    out: dict[str, str] = {}
    for name in ICONS:
        pre, base = _set_of(name)
        css_file, cls, pattern = SETS[pre]
        if pre not in fonts:
            font = TTFont(glob.glob(str(Path(css_dir, pattern)))[0])
            fonts[pre] = (Path(css_dir, css_file).read_text(), font, font["head"].unitsPerEm, font["hhea"].ascent, font.getBestCmap(), font.getGlyphSet())
        css, font, upm, asc, cmap, gs = fonts[pre]
        k = 24 / upm
        m = re.search(r"\." + re.escape(cls + base) + r':+before\{content:"\\([0-9a-f]+)"\}', css)
        if not m:
            raise SystemExit(f"ikon tidak ditemukan: {cls}{base}")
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
        "// Lisensi Flaticon: gratis dengan atribusi (kredit tampil di sidebar admin & footer situs).",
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
