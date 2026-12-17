"use client";

/** Info Saham: pilihan ticker (Semua · NVDA · AAPL …) dan tiga berita teratasnya, sesuai prototype "12 Beranda". */
import Link from "next/link";
import { useState } from "react";
import type { Card, StockTab } from "./data";

export default function StockNews({ all, tabs }: { all: Card[]; tabs: StockTab[] }) {
  const [sel, setSel] = useState("Semua");
  const tab = tabs.find((t) => t.sym === sel);
  const rows: { c: Card; tag: string; pct: string; up: boolean }[] = tab
    ? tab.news.map((c) => ({ c, tag: tab.sym, pct: tab.pct, up: tab.up }))
    : all.map((c) => ({ c, tag: c.cat, pct: "", up: true }));
  const list = [{ sym: "Semua", icon: null as string | null }, ...tabs.map((t) => ({ sym: t.sym, icon: t.icon }))];
  return (
    <>
      <div role="tablist" aria-label="Pilih saham" className="ha-x" style={{ display: "flex", gap: 8, overflowX: "auto", padding: "0 20px" }}>
        {list.map((t) => {
          const on = t.sym === sel;
          return (
            <button
              key={t.sym}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setSel(t.sym)}
              style={{ flexShrink: 0, height: 36, padding: `0 14px 0 ${t.icon ? 6 : 14}px`, borderRadius: 18, border: `1.5px solid ${on ? "#0B0B0F" : "#ECEEF2"}`, background: on ? "#0B0B0F" : "#FFFFFF", color: on ? "#FFFFFF" : "#0B0B0F", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}
            >
              {t.icon && <img src={t.icon} alt="" width={22} height={22} style={{ width: 22, height: 22, borderRadius: 11 }} />}
              {t.sym}
            </button>
          );
        })}
      </div>
      <div style={{ margin: "0 20px", borderRadius: 22, background: "#F5F7FA", padding: "4px 16px", display: "flex", flexDirection: "column" }}>
        {rows.length === 0 && <span style={{ padding: "16px 0", fontSize: 14, color: "#6B7280" }}>Belum ada berita untuk saham ini.</span>}
        {rows.map(({ c, tag, pct, up }, i) => (
          <Link key={c.slug} href={`/berita/${c.slug}`} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 0", borderBottom: `1px solid ${i === rows.length - 1 ? "transparent" : "#E3E6EB"}` }}>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: "#0B0B0F", background: "#FFFFFF", padding: "3px 8px", borderRadius: 7 }}>{tag}</span>
                {pct && <span style={{ fontSize: 11, fontWeight: 800, color: up ? "#098551" : "#D92D20" }}>{pct}</span>}
                {c.plus && <span className="ha-plus">PLUS</span>}
              </span>
              <span className="ha-clamp2" style={{ fontSize: 15, lineHeight: "21px", fontWeight: 700 }}>{c.title}</span>
              <span style={{ fontSize: 12, color: "#6B7280" }}>
                {c.ago} · {c.read}
              </span>
            </span>
            {c.thumb && <img src={c.thumb} alt="" loading="lazy" decoding="async" style={{ width: 92, height: 92, borderRadius: 16, objectFit: "cover", flexShrink: 0, background: "#E9ECF1" }} />}
          </Link>
        ))}
      </div>
    </>
  );
}
