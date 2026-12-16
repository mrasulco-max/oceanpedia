#!/usr/bin/env python3
"""
Peta ikon desain → Flaticon UIcons, untuk src/lib/flaticon-map.ts.

Artboard desain (design/boards/*.dc.html) memakai ikon garis buatan sendiri (SVG 24×24 bergaris, banyak
yang berlapis isi tipis). Saat halaman disiapkan (dc/pages.ts → flaticonize), setiap <svg> ikon yang isinya
persis cocok dengan salah satu kunci di peta ini diganti glyph Flaticon UIcons dari src/lib/uicons.ts,
dengan ukuran, gaya, dan warna yang sama. Grafik, sparkline, dan ikon tanpa padanan dibiarkan apa adanya.

Peta disusun dari potongan teks khas (SIDIK) tiap ikon. Skrip ini memeriksa bahwa setiap sidik cocok
dengan minimal satu ikon desain dan tidak ada ikon yang cocok dengan dua sidik.

Cara pakai:  python3 scripts/gen_flaticon_map.py
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "design" / "boards"
OUT = ROOT / "src" / "lib" / "flaticon-map.ts"
UICONS = (ROOT / "src" / "lib" / "uicons.ts").read_text()

# (sidik, nama ikon). Sidik diawali "=" berarti isi ikon harus sama persis.
SIDIK: list[tuple[str, str]] = [
    ('=<path d="M10 7l5 5-5 5"/>', "angle-small-right"),
    ('=<path d="M9.5 6l6 6-6 6"/>', "angle-small-right"),
    ('=<path d="M14.5 6l-6 6 6 6"/>', "angle-small-left"),
    ('=<path d="M7 10l5 5 5-5"/>', "angle-small-down"),
    ("M5.5 12.8l4.2 4.2", "check"),
    ("M5 12.5l4.5 4.5L19 7.5", "check"),
    ('=<path d="M7 7l10 10M17 7L7 17"/>', "cross-small"),
    ('=<path d="M4 4l16 16M20 4L4 20"/>', "cross"),
    ('=<path d="M12 5.5v13M5.5 12h13"/>', "plus"),
    ('=<path d="M5 12h14"/>', "minus-small"),
    ('=<path d="M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5"/>', "arrow-right"),
    ("M5.6 15.2V10a6.4", "bell"),
    ('rx="4"/><path d="M6.5 9l4.3', "envelope"),
    ('rx="4"/></g><path d="M6.5 9l4.3', "envelope"),
    ("M13.4 2.8L5.2 13.4", "bolt"),
    ("M3.5 17l5.5-5.5 4 4 7.5-7.5V20H3.5z", "arrow-trend-up"),
    ("M4 17l6-6 4 4 6-7V20H4z", "arrow-trend-up"),
    ('=<path d="M4 16l5.5-5.5 4 4L20 8"/><path d="M15 8h5v5"/>', "arrow-trend-up"),
    ("M3.5 7l5.5 5.5 4-4 7.5 7.5V20H3.5z", "arrow-trend-down"),
    ("M4 7l6 6 4-4 6 7v4H4z", "arrow-trend-down"),
    ('=<path d="M4 8l5.5 5.5 4-4L20 16"/><path d="M15 16h5v-5"/>', "arrow-trend-down"),
    ('<circle cx="11" cy="11" r="7"/></g><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.9-3.9"/>', "search"),
    ("M7.5 3.5h6l5 5v9.5", "document"),
    ("M11.1 3.9a1 1 0 0 1 1.8 0", "star"),
    ("M12 3.5l2.6 5.3 5.9.9", "star"),
    ('<circle cx="12" cy="8" r="4"/><path d="M4.8 20.5', "user"),
    ('<rect x="10" y="6.5" width="4" height="12"', "stats"),
    ("M11 2.5l1.7 4.8", "sparkles"),
    ("M3.8 12h16.4M12 3.5", "globe"),
    ("M12 7.8V12l2.8 1.8", "clock"),
    ("M8.5 10.5h.01M12 10.5h.01", "comment-dots"),
    ("M4 20l.8-3.6L15.6 5.6", "pencil"),
    ("M5.5 4.8h10.8", "flag"),
    ("M5 12h2.6l2-4.5 3.8 9", "pulse"),
    ("M5 12h2l2-4.5 3.5 9", "pulse"),
    ("M2.8 12C4.6 8 8 5.5", "eye"),
    ('=<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>', "eye"),
    ("M10 14a4 4 0 0 0 5.7 0l3-3", "link-alt"),
    ("M7.5 3.5h9A2.5", "bookmark"),
    ("M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.5", "bookmark"),
    ("M8.5 10.7l7-3.9", "share"),
    ('<circle cx="5.5" cy="12" r="1.3"', "menu-dots"),
    ("M9 12.2l2.1 2.1 4-4.1", "shield-check"),
    ("M12 3.8v10.4M7.8 10.2", "download"),
    ("M8 10V7.8a4 4 0 0 1 8 0V10", "lock"),
    ('=<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', "lock"),
    ("M3.5 5.5a2 2 0 0 1 2-2h5.3", "tags"),
    ('<rect x="13" y="11.5" width="7.5" height="9" rx="2.8"/></g>', "home"),
    ("M20.6 3.4L3.9 9.6", "paper-plane"),
    ("M4 7h8.4M17.6 7H20", "settings-sliders"),
    ('<rect x="6.5" y="2.5" width="11" height="19"', "mobile-notch"),
    ("M3.5 9.5h17M8 2.8v3.4", "calendar"),
    ("M3.8 15.5l4.3-4", "picture"),
    ("M8 5.6v12.8a1 1 0 0 0 1.5.9", "sr-play"),
    ('=<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>', "sr-play"),
    ('M8 5.5v13l10-6.5z" fill="#FFFFFF"', "sr-play"),
    ("M9.5 6.5h10M9.5 12h10", "list"),
    ("M19.5 11A7.5 7.5 0 0 0 6 7.2", "refresh"),
    ("M10 8l-4 4 4 4M6 12h9", "sign-out-alt"),
    ("M9.7 9.5a2.4 2.4", "interrogation"),
    ('rx="4"/><path d="M7 15l3-3 2.5 2.5L17 10"/>', "chart-line-up"),
    ("M3 17c3-8 6 4 9-4s6 0 9-6", "chart-line-up"),
    ("M12 3.5c3 2 4.5 5", "rocket-lunch"),
    ("M14.6 9.2c-.4-.9", "usd-circle"),
    ("M7.8 12l1.8-2 1.6 1.4 2-2.6", "analyse"),
    ("M3 20.5h18M5 20.5V9.5", "building"),
    ("M12 21c-3.9 0-6.5-2.6", "fire-flame-curved"),
    ("M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4", "expand"),
    ("M2.5 9a14 14 0 0 1 19 0", "wifi"),
    ("M8.6 14.3a4.4 4.4", "smile"),
    ("M12 4v16M3.5 12H12", "layout-fluid"),
    ("M4 12h10a6 6 0 0 1 0 12", "undo"),
    ('<path d="M4 18.5h16"/><rect x="5.5" y="11"', "chart-histogram"),
    ("M7 3v4M7 15v6M17 3v3M17 13v8", "chart-candlestick"),
    ('M18 6L6 18"/><circle cx="7.5"', "percentage"),
    ('<rect x="17.8" y="4" width="4.4"', "signal-alt"),
    ("M17 8h1.5A1.5 1.5 0 0 1 20 9.5v8", "newspaper"),
    ("M8 7.5h.01M8 16.5h.01", "database"),
    ("M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8", "camera"),
    ("M20 20l-5-5M10.5 8v5M8 10.5h5", "zoom-in"),
    ("M5 7h14M9 7V4.5h6V7", "trash"),
    ("M4 10.2v3.6", "volume"),
    ("M10.2 4.6c.8-1.4", "triangle-warning"),
    ("M4.5 4.5h15a1 1 0 0 1 .8 1.6", "filter"),
    # Logo merek → Flaticon Brands.
    ('rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 7h.01"/>', "brand-instagram"),
    ("M10.5 9.5v5l4-2.5z", "brand-youtube"),
    ("M8 10.5V16M8 8h.01", "brand-linkedin"),
    ("M12 2.2a9.7 9.7", "brand-whatsapp"),
    ('fill="#25D366" d="M17.472', "brand-whatsapp"),
    ("M20.7 4.3 2.9 11.2", "brand-telegram"),
    ("M17.8 3h3.1l-6.8 7.8", "brand-twitter-alt"),
    ("M16.4 12.6c0-2.4", "brand-apple"),
]


def norm_inner(svg: str) -> str:
    inner = re.sub(r"^<svg\b[^>]*>|</svg>$", "", svg)
    # Bentuk bersyarat di dalam ikon (mis. kotak saat kanal notifikasi mati) diabaikan: glyph Flaticon menggantikannya.
    inner = re.sub(r"<sc-if\b[^>]*>.*?</sc-if>", "", inner, flags=re.S)
    return re.sub(r"\s+", " ", inner).strip()


def main() -> None:
    keys: set[str] = set()
    for f in sorted(SRC.glob("*.dc.html")):
        for m in re.finditer(r"<svg\b[^>]*>(?:(?!</?svg\b).)*</svg>", f.read_text(), re.S):
            head = re.match(r"<svg\b[^>]*>", m.group(0)).group(0)
            inner = norm_inner(m.group(0))
            # Hanya ikon 24×24 statis (tanpa nilai templat di dalamnya).
            if 'viewBox="0 0 24 24"' in head and "{{" not in inner and "<sc-" not in inner:
                keys.add(inner)
    out: dict[str, str] = {}
    for sidik, name in SIDIK:
        if f'"{name}":' not in UICONS:
            raise SystemExit(f"ikon {name} belum ada di src/lib/uicons.ts (tambahkan di scripts/gen_uicons.py)")
        hit = [k for k in keys if (k == sidik[1:] if sidik.startswith("=") else sidik in k)]
        if not hit:
            raise SystemExit(f"sidik tidak cocok dengan ikon desain mana pun: {sidik}")
        for k in hit:
            if k in out and out[k] != name:
                raise SystemExit(f"ikon cocok dengan dua sidik ({out[k]}, {name}): {k[:80]}")
            out[k] = name
    lines = [
        "// Dihasilkan oleh scripts/gen_flaticon_map.py — JANGAN diedit manual.",
        "import type { UiconName } from \"./uicons\";",
        "",
        "/** Isi <svg> ikon desain (spasi dirapatkan) → nama ikon Flaticon UIcons. */",
        "export const FLATICON_MAP: Record<string, UiconName> = " + json.dumps(dict(sorted(out.items(), key=lambda kv: kv[1])), indent=2, ensure_ascii=False) + ";",
        "",
    ]
    OUT.write_text("\n".join(lines))
    print(f"{len(out)} ikon desain dipetakan ke {len(set(out.values()))} ikon Flaticon → {OUT.relative_to(ROOT)}; {len(keys) - len(out)} dibiarkan")


if __name__ == "__main__":
    main()
