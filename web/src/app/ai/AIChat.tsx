"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Speaker, VoiceLoop, speakable } from "./voice";
import { LiveCall } from "./live";
import { UICONS, uiconBox, type UiconName } from "@/lib/uicons";

/**
 * Aurora AI (khusus Plus): percakapan bebas tentang semua berita & pergerakan pasar — dengan tautan berita
 * yang dirujuk dan chart harga yang diminta — plus analisis gambar chart (support, resistance, pola, skenario).
 * Semua lewat BFF /api/ai/*.
 */

type Level = { harga: string; kekuatan: string; catatan: string };
type Chart = {
  valid: boolean;
  instrumen?: string;
  timeframe?: string;
  harga_terakhir?: string;
  tren: string;
  ringkasan: string;
  support: Level[];
  resistance: Level[];
  pola: string[];
  indikator: string[];
  skenario_bullish: string;
  skenario_bearish: string;
  invalidasi: string;
  risiko: string;
  keyakinan: string;
};
type NewsLink = { title: string; url: string; category?: string; published_at?: string; cover_url?: string | null };
type Candle = { t: string; o: number; h: number; l: number; c: number; v?: number };
type MarketChart = { symbol: string; name: string; currency: string; interval: string; label: string; url: string; candles: Candle[]; last: number; change_pct: number };
type WebSource = { title: string; url: string };
type Msg = { role: "user" | "assistant"; content: string; image?: string; chart?: Chart; links?: NewsLink[]; charts?: MarketChart[]; sources?: WebSource[]; error?: boolean };

const BLUE = "linear-gradient(110deg,#2563EB 0%,#4285F4 35%,#63A4FA 55%,#4285F4 75%,#2563EB 100%)";

/** Teks AI → paragraf & daftar (tanpa HTML mentah). */
function Rich({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/);
  const bold = (s: string, k: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={`${k}-${i}`}>{p.slice(2, -2)}</strong> : <span key={`${k}-${i}`}>{p}</span>));
  // Tautan markdown hanya ke halaman OceanBird sendiri (/berita, /market, /kategori, …) — domain aktif.
  const inline = (s: string, k: string) =>
    s.split(/(\[[^\]\n]+\]\(\/[a-z0-9\-/?=&%.]*\))/gi).map((p, i) => {
      const m = /^\[([^\]\n]+)\]\((\/[a-z0-9\-/?=&%.]*)\)$/i.exec(p);
      return m ? (
        <Link key={`${k}-l${i}`} href={m[2]!} style={{ color: "#2F74EB", fontWeight: 500, textDecoration: "underline", textUnderlineOffset: 3 }}>
          {m[1]!.replace(/\*\*/g, "")}
        </Link>
      ) : (
        <span key={`${k}-s${i}`}>{bold(p, `${k}-${i}`)}</span>
      );
    });
  return (
    <>
      {blocks.map((b, bi) => {
        const lines = b.split("\n").filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
          return (
            <ul key={bi} style={{ margin: "6px 0", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 4 }}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi} style={{ margin: "6px 0", whiteSpace: "pre-wrap" }}>
            {inline(b.replace(/^#+\s*/gm, ""), String(bi))}
          </p>
        );
      })}
    </>
  );
}

const TONE: Record<string, [string, string]> = { kuat: ["#166534", "#DCF5E4"], sedang: ["#854D0E", "#FEF3C7"], lemah: ["#374151", "#EFF0F2"] };

function ChartCard({ c }: { c: Chart }) {
  if (!c.valid) return <p style={{ margin: 0 }}>{c.ringkasan || "Gambar ini tidak terbaca sebagai chart harga. Coba unggah tangkapan layar chart yang lebih jelas."}</p>;
  const trend = c.tren === "naik" ? ["▲ Tren naik", "#166534", "#DCF5E4"] : c.tren === "turun" ? ["▼ Tren turun", "#991B1B", "#FDE2E2"] : ["◆ Sideways", "#374151", "#EFF0F2"];
  const table = (title: string, rows: Level[], color: string) => (
    <div style={{ flex: "1 1 220px", border: "1px solid #E3EAF4", borderRadius: 16, padding: 12, background: "#fff" }}>
      <strong style={{ fontSize: 13, color }}>{title}</strong>
      {rows.length ? (
        rows.map((l, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 0", borderTop: i ? "1px solid #EEF2F7" : 0 }}>
            <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontFamily: "Roboto, Arial, sans-serif", fontWeight: 500, fontSize: 15 }}>{l.harga}</span>
              <span style={{ fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 999, color: (TONE[l.kekuatan] ?? TONE.lemah)![0], background: (TONE[l.kekuatan] ?? TONE.lemah)![1] }}>{l.kekuatan}</span>
            </span>
            <span style={{ fontSize: 12, color: "#5F6B7D" }}>{l.catatan}</span>
          </div>
        ))
      ) : (
        <p style={{ margin: "8px 0 0", fontSize: 13, color: "#5F6B7D" }}>Tidak terbaca jelas.</p>
      )}
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: 12, fontWeight: 500, padding: "4px 10px", borderRadius: 999, color: trend[1], background: trend[2] }}>{trend[0]}</span>
        {c.instrumen ? <span style={{ fontSize: 12, padding: "4px 10px", borderRadius: 999, background: "#EEF5FF", color: "#1E40AF" }}>{c.instrumen}</span> : null}
        {c.timeframe ? <span style={{ fontSize: 12, padding: "4px 10px", borderRadius: 999, background: "#EEF5FF", color: "#1E40AF" }}>{c.timeframe}</span> : null}
        {c.harga_terakhir ? <span style={{ fontSize: 12, padding: "4px 10px", borderRadius: 999, background: "#F6F8FC" }}>Harga {c.harga_terakhir}</span> : null}
        <span style={{ fontSize: 12, padding: "4px 10px", borderRadius: 999, background: "#F6F8FC", color: "#5F6B7D" }}>Keyakinan {c.keyakinan}</span>
      </div>
      <p style={{ margin: 0 }}>{c.ringkasan}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {table("Resistance", c.resistance, "#B42318")}
        {table("Support", c.support, "#15803D")}
      </div>
      {c.pola.length ? <p style={{ margin: 0 }}><strong>Pola:</strong> {c.pola.join(" · ")}</p> : null}
      {c.indikator.length ? <p style={{ margin: 0 }}><strong>Indikator:</strong> {c.indikator.join(" · ")}</p> : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <div style={{ flex: "1 1 220px", borderRadius: 14, padding: 12, background: "#F0FBF4" }}><strong style={{ color: "#166534" }}>Skenario bullish</strong><p style={{ margin: "4px 0 0" }}>{c.skenario_bullish}</p></div>
        <div style={{ flex: "1 1 220px", borderRadius: 14, padding: 12, background: "#FEF4F4" }}><strong style={{ color: "#991B1B" }}>Skenario bearish</strong><p style={{ margin: "4px 0 0" }}>{c.skenario_bearish}</p></div>
      </div>
      <p style={{ margin: 0 }}><strong>Invalidasi:</strong> {c.invalidasi}</p>
      <p style={{ margin: 0, fontSize: 13, color: "#5F6B7D" }}><strong>Risiko:</strong> {c.risiko}</p>
    </div>
  );
}

const nf = (n: number) => {
  const a = Math.abs(n);
  const d = a >= 1000 ? 0 : a >= 100 ? 2 : a >= 1 ? 2 : 4;
  return new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
};
const fmtT = (iso: string, intraday: boolean) => {
  const d = new Date(iso);
  return d.toLocaleString("id-ID", intraday ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "2-digit" });
};

/** Chart candlestick dari data pasar (SVG, tanpa pustaka). */
function MarketChartCard({ c }: { c: MarketChart }) {
  const [hover, setHover] = useState<number | null>(null);
  const cs = c.candles;
  if (!cs.length) return null;
  const W = 640, H = 260, PL = 8, PR = 64, PT = 12, PB = 26;
  const hi = Math.max(...cs.map((k) => k.h));
  const lo = Math.min(...cs.map((k) => k.l));
  const pad = (hi - lo) * 0.06 || hi * 0.01 || 1;
  const top = hi + pad, bot = lo - pad;
  const y = (v: number) => PT + ((top - v) / (top - bot)) * (H - PT - PB);
  const step = (W - PL - PR) / cs.length;
  const bw = Math.max(1, Math.min(10, step * 0.62));
  const x = (i: number) => PL + step * i + step / 2;
  const intraday = !/day|week|month/.test(c.interval);
  const up = c.change_pct >= 0;
  const ticks = [0, 1, 2, 3, 4].map((i) => bot + ((top - bot) * i) / 4);
  const labels = [0, Math.floor(cs.length / 2), cs.length - 1];
  const k = hover !== null ? cs[hover] : cs[cs.length - 1];
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round((px - PL - step / 2) / step);
    setHover(i >= 0 && i < cs.length ? i : null);
  };
  return (
    <div style={{ border: "1px solid #E3EAF4", borderRadius: 18, padding: 12, background: "#fff", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
        <strong style={{ fontSize: 16 }}>{c.symbol}</strong>
        <span style={{ fontSize: 13, color: "#5F6B7D" }}>{c.name}</span>
        <span style={{ fontSize: 12, padding: "3px 8px", borderRadius: 999, background: "#EEF5FF", color: "#1E40AF" }}>{c.label}</span>
        <span style={{ marginLeft: "auto", fontFamily: "Roboto, Arial, sans-serif", fontSize: 15, fontWeight: 500 }}>
          {nf(c.last)} {c.currency}{" "}
          <span style={{ color: up ? "#15803D" : "#B42318" }}>
            {up ? "▲" : "▼"} {nf(Math.abs(c.change_pct))}%
          </span>
        </span>
      </div>
      <div style={{ fontSize: 12, color: "#5F6B7D", fontFamily: "Roboto, Arial, sans-serif", minHeight: 16 }}>
        {k ? `${fmtT(k.t, intraday)} · O ${nf(k.o)} H ${nf(k.h)} L ${nf(k.l)} C ${nf(k.c)}` : null}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chart ${c.symbol} ${c.label}`} style={{ width: "100%", height: "auto", touchAction: "pan-y" }} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={PL} x2={W - PR} y1={y(t)} y2={y(t)} stroke="#EEF2F7" />
            <text x={W - PR + 6} y={y(t) + 4} fontSize="11" fill="#9AA6B8">{nf(t)}</text>
          </g>
        ))}
        {cs.map((k, i) => {
          const g = k.c >= k.o;
          const col = g ? "#16A34A" : "#DC2626";
          return (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={y(k.h)} y2={y(k.l)} stroke={col} strokeWidth={1} />
              <rect x={x(i) - bw / 2} y={y(Math.max(k.o, k.c))} width={bw} height={Math.max(1, Math.abs(y(k.o) - y(k.c)))} fill={col} />
            </g>
          );
        })}
        <line x1={PL} x2={W - PR} y1={y(c.last)} y2={y(c.last)} stroke={up ? "#16A34A" : "#DC2626"} strokeDasharray="3 3" opacity={0.6} />
        {hover !== null ? <line x1={x(hover)} x2={x(hover)} y1={PT} y2={H - PB} stroke="#94A3B8" strokeDasharray="2 3" /> : null}
        {labels.map((i, j) => (
          <text key={j} x={x(i)} y={H - 8} fontSize="11" fill="#9AA6B8" textAnchor={j === 0 ? "start" : j === 2 ? "end" : "middle"}>
            {fmtT(cs[i]!.t, intraday)}
          </text>
        ))}
      </svg>
      <Link href={c.url} style={{ alignSelf: "flex-start", fontSize: 13, color: "#2F74EB", fontWeight: 500, textDecoration: "none" }}>
        Buka {c.symbol} di Market →
      </Link>
    </div>
  );
}

function NewsLinks({ links }: { links: NewsLink[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 500, color: "#5F6B7D" }}>Berita terkait</span>
      {links.map((l) => (
        <Link key={l.url} href={l.url} style={{ display: "flex", gap: 10, alignItems: "center", padding: 10, borderRadius: 14, border: "1px solid #E3EAF4", background: "#F9FBFE", color: "#0B0B0F", textDecoration: "none" }}>
          {l.cover_url ? <img src={l.cover_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", flex: "none" }} /> : <span style={{ width: 56, height: 56, borderRadius: 10, flex: "none", background: BLUE, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>📰</span>}
          <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            <strong style={{ fontSize: 14, lineHeight: 1.35 }}>{l.title}</strong>
            <span style={{ fontSize: 12, color: "#5F6B7D" }}>
              {[l.category, l.published_at ? new Date(l.published_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : ""].filter(Boolean).join(" · ")}
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Ringkasan teks hasil chart → dipakai sebagai riwayat agar bisa ditanya lanjut. */
function chartText(c: Chart): string {
  if (!c.valid) return c.ringkasan;
  const lv = (l: Level[]) => l.map((x) => `${x.harga} (${x.kekuatan})`).join(", ") || "-";
  return `[Analisis chart${c.instrumen ? ` ${c.instrumen}` : ""}${c.timeframe ? ` ${c.timeframe}` : ""}] Tren ${c.tren}. ${c.ringkasan} Resistance: ${lv(c.resistance)}. Support: ${lv(c.support)}. Pola: ${c.pola.join(", ") || "-"}. Bullish: ${c.skenario_bullish} Bearish: ${c.skenario_bearish} Invalidasi: ${c.invalidasi}`;
}

async function shrinkImage(file: File, max = 1600): Promise<Blob> {
  if (file.size < 2.5 * 1024 * 1024) return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("canvas"))), "image/jpeg", 0.88));
}

type Usage = { unlimited: boolean; limit: number; used: number; remaining: number; models?: string[] };
const MODEL_KEY = "ob_ai_model";
const MODEL_LABEL: Record<string, string> = { gemini: "Gemini", claude: "Claude" };

export default function AIChat({
  firstName,
  fullName,
  userId,
  initialQuestion,
  unlimited,
  desktop = false,
}: {
  firstName: string;
  fullName?: string;
  userId: string;
  initialQuestion: string;
  unlimited: boolean;
  /** UI website (desktop/tablet): sidebar riwayat yang tersimpan di server. Ponsel: tampilan app + riwayat di peramban. */
  desktop?: boolean;
}) {
  const KEY = `ob_ai_chat_${userId}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [usage, setUsage] = useState<Usage | null>(unlimited ? { unlimited: true, limit: 0, used: 0, remaining: -1 } : null);
  const [locked, setLocked] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  // Pilihan model chat (Gemini / Claude) — tampil bila server punya lebih dari satu penyedia.
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const chooseModel = (m: string) => {
    setModel(m);
    try {
      localStorage.setItem(MODEL_KEY, m);
    } catch {
      /* mode privat */
    }
  };
  const refreshUsage = async () => {
    try {
      const r = await fetch("/api/ai/usage", { cache: "no-store" });
      if (!r.ok) return;
      const d = (await r.json()) as Usage;
      if (d.models?.length) {
        setModels(d.models);
        let saved = "";
        try {
          saved = localStorage.getItem(MODEL_KEY) ?? "";
        } catch {
          saved = "";
        }
        // Desktop: kosong = "Otomatis" (model bawaan server).
        setModel((cur) => (d.models!.includes(cur) ? cur : d.models!.includes(saved) ? saved : desktop ? "" : d.models![0]!));
      }
      if (unlimited) return;
      setUsage(d);
      setLocked(!d.unlimited && d.remaining <= 0);
    } catch {
      /* abaikan */
    }
  };

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
      if (!desktop && Array.isArray(saved)) setMsgs(saved.slice(-40));
    } catch {
      /* penyimpanan tidak tersedia */
    }
    void refreshUsage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      if (!desktop) localStorage.setItem(KEY, JSON.stringify(msgs.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content, chart: m.chart, links: m.links, charts: m.charts, sources: m.sources })).slice(-40)));
    } catch {
      /* abaikan */
    }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, KEY, desktop]);
  useEffect(() => {
    if (initialQuestion && !started.current) {
      started.current = true;
      void send(initialQuestion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  const fail = async (r: Response) => {
    const d = (await r.json().catch(() => ({}))) as { detail?: string; title?: string };
    if (r.status === 401) return "Sesi berakhir. Silakan masuk lagi.";
    if (r.status === 429) {
      setLocked(true);
      void refreshUsage();
      return d.detail || "Kuota Aurora AI gratis hari ini sudah habis. Upgrade ke Plus untuk tanpa batas.";
    }
    return d.detail || d.title || "Aurora AI sedang sibuk. Coba lagi sebentar lagi.";
  };

  async function send(q?: string, opt?: { voice?: boolean }): Promise<string | null> {
    const content = (q ?? text).trim();
    if (busy || locked || (!content && !file)) return null;
    setBusy(true);
    setText("");
    if (file) {
      const img = preview ?? undefined;
      const f = file;
      setFile(null);
      setPreview(null);
      const userMsg: Msg = { role: "user", content: content || "Analisis chart ini", image: img };
      setMsgs((m) => [...m, userMsg]);
      try {
        const fd = new FormData();
        fd.append("file", await shrinkImage(f), "chart.jpg");
        fd.append("note", content);
        const r = await fetch("/api/ai/chart", { method: "POST", body: fd });
        if (!r.ok) {
          const e = await fail(r);
          setMsgs((m) => [...m, { role: "assistant", content: e, error: true }]);
        } else {
          const c = (await r.json()) as Chart;
          setMsgs((m) => [...m, { role: "assistant", content: chartText(c), chart: c }]);
          void refreshUsage();
        }
      } catch {
        setMsgs((m) => [...m, { role: "assistant", content: "Koneksi bermasalah. Coba lagi.", error: true }]);
      } finally {
        setBusy(false);
      }
      return null;
    }
    const next: Msg[] = [...msgs, { role: "user", content }];
    setMsgs(next);
    try {
      const history = next.filter((m) => !m.error).slice(-16).map((m) => ({ role: m.role, content: m.content }));
      const r = await fetch("/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history, model: model || undefined, voice: opt?.voice || undefined }) });
      if (!r.ok) {
        const e = await fail(r);
        setMsgs((m) => [...m, { role: "assistant", content: e, error: true }]);
        return e;
      } else {
        const d = (await r.json()) as { answer: string; links?: NewsLink[]; charts?: MarketChart[]; sources?: WebSource[] };
        setMsgs((m) => [...m, { role: "assistant", content: d.answer, links: d.links?.length ? d.links : undefined, charts: d.charts?.length ? d.charts : undefined, sources: d.sources?.length ? d.sources : undefined }]);
        void refreshUsage();
        return d.answer;
      }
    } catch {
      setMsgs((m) => [...m, { role: "assistant", content: "Koneksi bermasalah. Coba lagi.", error: true }]);
      return "Koneksi bermasalah. Coba lagi.";
    } finally {
      setBusy(false);
    }
  }

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) {
      setMsgs((m) => [...m, { role: "assistant", content: "Format gambar harus PNG, JPG, atau WebP.", error: true }]);
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      setMsgs((m) => [...m, { role: "assistant", content: "Ukuran gambar maksimal 15 MB.", error: true }]);
      return;
    }
    setFile(f);
    const rd = new FileReader();
    rd.onload = () => setPreview(String(rd.result));
    rd.readAsDataURL(f);
  };


  // ===== Tampilan (gaya referensi: latar lavender lembut, kartu putih, orb aurora, tombol kirim hitam) =====
  const [voice, setVoice] = useState(false);
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [phase, setPhase] = useState<"start" | "listen" | "hear" | "think" | "speak" | "mute" | "error">("start");
  const [vErr, setVErr] = useState("");
  const [level, setLevel] = useState(0);
  const [rate, setRate] = useState<Record<number, "up" | "down">>({});
  const loopRef = useRef<VoiceLoop | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  // Mode telepon real-time (Gemini Live). Bila tidak tersedia, jatuh ke mode suara bergiliran (loop).
  const liveRef = useRef<LiveCall | null>(null);
  const [callMode, setCallMode] = useState<"live" | "loop">("loop");
  const [callStart, setCallStart] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!voice || !callStart) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [voice, callStart]);
  const callTime = callStart ? (() => {
    const sec = Math.max(0, Math.floor(((now || Date.now()) - callStart) / 1000));
    return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  })() : "";
  const sendRef = useRef(send);
  sendRef.current = send;
  const canSend = !locked && !busy && (!!text.trim() || !!file);

  // Percakapan suara tanpa tombol: dengar → transkrip → jawab → ucapkan → dengar lagi.
  const handleUtterance = async (wav: Blob) => {
    const loop = loopRef.current;
    if (!loop) return;
    loop.pause();
    setPhase("think");
    try {
      const r = await fetch("/api/ai/transcribe", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { detail?: string; title?: string };
        throw new Error(r.status === 401 ? "Sesi berakhir. Silakan masuk lagi." : d.detail || d.title || "Suara belum bisa diproses.");
      }
      const { text: said } = (await r.json()) as { text: string };
      if (!loopRef.current) return;
      if (!said.trim()) {
        setPhase("listen");
        loop.resume();
        return;
      }
      setHeard(said);
      setReply("");
      const ans = await sendRef.current(said, { voice: true });
      if (!loopRef.current) return;
      if (ans) {
        setReply(ans);
        setPhase("speak");
        await speakerRef.current?.say(speakable(ans));
      }
    } catch (e) {
      setReply(e instanceof Error ? e.message : "Suara belum bisa diproses.");
    }
    if (!loopRef.current) return;
    setPhase("listen");
    loopRef.current.resume();
  };

  const micError = (e: unknown) => {
    const name = e instanceof Error ? e.name : "";
    return name === "NotAllowedError" || name === "SecurityError"
      ? "Izin mikrofon ditolak. Izinkan mikrofon untuk situs ini di pengaturan peramban, lalu coba lagi."
      : name === "NotFoundError"
        ? "Mikrofon tidak ditemukan di perangkat ini."
        : "";
  };

  // Telepon Aurora: audio dua arah real-time, bisa saling menyela seperti teleponan.
  const startCall = async (): Promise<boolean> => {
    const call = new LiveCall({
      onState: (st) => {
        if (st === "ended") return;
        setPhase((p) => (p === "mute" && st === "listening" ? "mute" : st === "connecting" ? "start" : st === "speaking" ? "speak" : "listen"));
      },
      onCaption: (who, t) => (who === "user" ? (setHeard(t), setReply("")) : setReply(t)),
      onTurn: (u, a) => {
        setMsgs((m) => [...m, ...(u ? [{ role: "user" as const, content: u }] : []), ...(a ? [{ role: "assistant" as const, content: a }] : [])]);
      },
      onLevel: (l) => setLevel(l),
      onError: (msg) => setVErr(msg),
    });
    liveRef.current = call;
    try {
      await call.openMic();
    } catch (e) {
      call.end();
      liveRef.current = null;
      const m = micError(e);
      setPhase("error");
      setVErr(m || "Perangkat ini belum mendukung mode suara. Ketik pertanyaanmu di kolom pesan.");
      return true;
    }
    try {
      const r = await fetch("/api/ai/live", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (r.status === 401 || r.status === 429) {
        const d = (await r.json().catch(() => ({}))) as { detail?: string; title?: string };
        call.end();
        liveRef.current = null;
        setPhase("error");
        setVErr(r.status === 401 ? "Sesi berakhir. Silakan masuk lagi." : d.detail || d.title || "Kuota habis.");
        if (r.status === 429) void refreshUsage();
        return true;
      }
      if (!r.ok) throw new Error("live-unavailable");
      const { token, model: liveModel } = (await r.json()) as { token: string; model: string };
      if (!liveRef.current) return true; // ditutup saat menyambung
      setCallMode("live");
      await call.start(token, liveModel);
      setCallStart(Date.now());
      void refreshUsage();
      return true;
    } catch {
      call.end();
      liveRef.current = null;
      return false; // jatuh ke mode suara bergiliran
    }
  };

  const startVoice = async () => {
    setHeard("");
    setReply("");
    setVErr("");
    setVoice(true);
    setPhase("start");
    setCallStart(0);
    setCallMode("live");
    if (await startCall()) return;
    setCallMode("loop");
    // Membuka kunci suara (iOS) dalam gestur ketukan pengguna.
    speakerRef.current?.stop();
    speakerRef.current = new Speaker();
    try {
      window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
    } catch {
      /* tidak ada TTS */
    }
    const loop = new VoiceLoop({
      onUtterance: (w) => void handleUtterance(w),
      onLevel: (l) => setLevel(l),
      onSpeechStart: () => setPhase((p) => (p === "listen" ? "hear" : p)),
    });
    loopRef.current = loop;
    try {
      await loop.start();
      setPhase("listen");
    } catch (e) {
      loopRef.current = null;
      setPhase("error");
      setVErr(micError(e) || "Perangkat ini belum mendukung mode suara. Ketik pertanyaanmu di kolom pesan.");
    }
  };
  const closeVoice = () => {
    liveRef.current?.end();
    liveRef.current = null;
    setCallStart(0);
    loopRef.current?.stop();
    loopRef.current = null;
    speakerRef.current?.stop();
    speakerRef.current = null;
    setVoice(false);
    setLevel(0);
  };
  const toggleMute = () => {
    const live = liveRef.current;
    if (live) {
      if (phase === "speak") return live.stopPlayback(); // sela suara Aurora
      const m = phase !== "mute";
      live.setMuted(m);
      setPhase(m ? "mute" : "listen");
      return;
    }
    const loop = loopRef.current;
    if (!loop) return void startVoice();
    if (phase === "speak") {
      speakerRef.current?.stop(); // potong jawaban → langsung dengar lagi
      return;
    }
    if (phase === "mute") {
      loop.resume();
      setPhase("listen");
    } else if (phase === "listen" || phase === "hear") {
      loop.pause();
      setPhase("mute");
    }
  };
  useEffect(
    () => () => {
      loopRef.current?.stop();
      speakerRef.current?.stop();
      liveRef.current?.end();
    },
    [],
  );

  const regenerate = () => {
    if (busy || locked) return;
    let lastUser = -1;
    for (let k = msgs.length - 1; k >= 0; k--) if (msgs[k]!.role === "user" && !msgs[k]!.image) { lastUser = k; break; }
    if (lastUser < 0) return;
    const q = msgs[lastUser]!.content;
    setMsgs((m) => m.slice(0, lastUser));
    setTimeout(() => void send(q), 0);
  };
  const lastAssistant = (() => {
    for (let k = msgs.length - 1; k >= 0; k--) if (msgs[k]!.role === "assistant") return k;
    return -1;
  })();

  // ===== Desktop: riwayat percakapan tersimpan di server (sidebar) =====
  const [convs, setConvs] = useState<Conv[]>([]);
  const [convsReady, setConvsReady] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const savedSig = useRef("");
  const [side, setSide] = useState(true);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [modelOpen, setModelOpen] = useState(false);
  const [tickers, setTickers] = useState<Record<string, { price: number; change: number }>>({});

  const saveConv = async (id: string, list: Msg[]): Promise<Conv | null> => {
    let body = plainMsgs(list).slice(-120);
    const title = convTitle(list);
    let json = JSON.stringify({ title, messages: body });
    while (json.length > 1_500_000 && body.length > 2) {
      body = body.slice(2);
      json = JSON.stringify({ title, messages: body });
    }
    const r = await fetch(`/api/me/ai/conversations/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: json }).catch(() => null);
    if (!r?.ok) return null;
    const c = (await r.json().catch(() => null)) as Conv | null;
    return c ? { id: c.id, title: c.title, updated_at: c.updated_at } : null;
  };

  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    try {
      if (localStorage.getItem("ob_ai_side") === "0") setSide(false);
    } catch {
      /* abaikan */
    }
    void (async () => {
      const r = await fetch("/api/me/ai/conversations", { cache: "no-store" }).catch(() => null);
      const items = r?.ok ? (((await r.json().catch(() => ({}))) as { items?: Conv[] }).items ?? []) : [];
      if (!alive) return;
      setConvs(items);
      setConvsReady(true);
      // Sekali saja: obrolan lama yang dulu hanya tersimpan di peramban ini ikut masuk riwayat.
      if (!r?.ok) return;
      const flag = `ob_ai_imported_${userId}`;
      try {
        if (localStorage.getItem(flag)) return;
        localStorage.setItem(flag, "1");
        const old = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
        if (!Array.isArray(old) || !old.some((m) => m.role === "user") || !old.some((m) => m.role === "assistant")) return;
        const c = await saveConv(newId(), old.slice(-40));
        if (c && alive) setConvs((l) => [c, ...l]);
      } catch {
        /* penyimpanan tidak tersedia */
      }
    })();
    // Harga untuk kartu pasar di sekeliling sapaan.
    void fetch(`/api/market/quotes?symbols=${FLOAT.filter((f) => f.sym).map((f) => f.sym).join(",")}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: { instrument: { symbol: string }; quote: { price: number; change_percent: number } | null }[] } | null) => {
        if (!alive || !j?.data) return;
        const m: Record<string, { price: number; change: number }> = {};
        for (const x of j.data) if (x.quote && x.quote.price > 0) m[x.instrument.symbol] = { price: x.quote.price, change: x.quote.change_percent };
        setTickers(m);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Simpan otomatis setelah ada jawaban (judul = pertanyaan pertama).
  useEffect(() => {
    if (!desktop || busy) return;
    const list = msgs.filter((m) => !m.error);
    if (!list.some((m) => m.role === "assistant") || !list.some((m) => m.role === "user")) return;
    const sig = JSON.stringify(plainMsgs(list));
    if (sig === savedSig.current) return;
    savedSig.current = sig;
    let id = activeRef.current;
    if (!id) {
      id = newId();
      activeRef.current = id;
      setActiveId(id);
    }
    void saveConv(id, list).then((c) => {
      if (!c) {
        savedSig.current = "";
        return;
      }
      setConvs((l) => [c, ...l.filter((x) => x.id !== c.id)]);
    });
  }, [msgs, busy, desktop]);

  const newChat = () => {
    if (busy) return;
    activeRef.current = null;
    savedSig.current = "";
    setActiveId(null);
    setMsgs([]);
    setRate({});
    setText("");
    setFile(null);
    setPreview(null);
  };
  const openConv = async (id: string) => {
    if (busy || id === activeRef.current) return;
    const r = await fetch(`/api/me/ai/conversations/${id}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const c = (await r.json().catch(() => null)) as { messages?: Msg[] } | null;
    const list = Array.isArray(c?.messages) ? c!.messages! : [];
    savedSig.current = JSON.stringify(plainMsgs(list));
    activeRef.current = id;
    setActiveId(id);
    setRate({});
    setMsgs(list);
  };
  const removeConv = async (c: Conv) => {
    if (!window.confirm(`Hapus percakapan "${c.title}"?`)) return;
    const r = await fetch(`/api/me/ai/conversations/${c.id}`, { method: "DELETE" }).catch(() => null);
    if (!r || (!r.ok && r.status !== 404)) return;
    setConvs((l) => l.filter((x) => x.id !== c.id));
    if (activeRef.current === c.id) {
      activeRef.current = null;
      savedSig.current = "";
      setActiveId(null);
      setMsgs([]);
      setRate({});
    }
  };
  const toggleSide = () =>
    setSide((v) => {
      try {
        localStorage.setItem("ob_ai_side", v ? "0" : "1");
      } catch {
        /* abaikan */
      }
      return !v;
    });

  const CARDS: { t: string; d: string; icon: string; act: () => void }[] = [
    { t: "Kondisi pasar", d: "Ringkasan pergerakan saham, crypto & forex hari ini.", icon: I.spark, act: () => void send("Bagaimana kondisi pasar hari ini?") },
    { t: "Analisis chart", d: "Unggah gambar chart untuk support, resistance & pola.", icon: I.image, act: () => fileRef.current?.click() },
    { t: "Ringkas berita", d: "Rangkuman berita terpenting dalam hitungan detik.", icon: I.doc, act: () => void send("Ringkas berita pasar terpenting hari ini") },
    { t: "Ide & skenario", d: "Skenario bullish/bearish untuk aset pilihanmu.", icon: I.bolt, act: () => void send("Berikan skenario bullish dan bearish Bitcoin minggu ini") },
  ];

  const composer = (big: boolean) => (
    <form
      className={big ? "au-comp big" : "au-comp"}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {preview ? (
        <div className="au-prev">
          <img src={preview} alt="Pratinjau chart" />
          <span>Chart siap dianalisis. Tambahkan catatan (mis. &quot;EURUSD 1H&quot;) bila perlu.</span>
          <button type="button" onClick={() => { setFile(null); setPreview(null); }} aria-label="Batalkan gambar">×</button>
        </div>
      ) : null}
      <div className="au-row">
        {!big ? (
          <button type="button" className="au-ic" disabled={locked} onClick={() => fileRef.current?.click()} aria-label="Unggah gambar chart">
            <Svg d={I.plus} />
          </button>
        ) : null}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={locked}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={big ? 2 : 1}
          maxLength={2000}
          placeholder={locked ? "Kuota hari ini habis…" : file ? "Catatan untuk chart (opsional)…" : big ? "Tanya apa saja …" : "Pesan…"}
        />
        {!big ? (
          <>
            <button type="button" className="au-ic" onClick={() => void startVoice()} disabled={locked} aria-label="Bicara dengan Aurora">
              <Svg d={I.mic} />
            </button>
            <button type="submit" className="au-send" disabled={!canSend} aria-label="Kirim">
              <Svg d={I.send} />
            </button>
          </>
        ) : null}
      </div>
      {big ? (
        <div className="au-row au-tools">
          <button type="button" className="au-ic ring" disabled={locked} onClick={() => fileRef.current?.click()} aria-label="Unggah gambar chart">
            <Svg d={I.clip} />
          </button>
          <button type="button" className="au-ic ring" disabled={locked} onClick={() => void send("Tampilkan chart Bitcoin 3 bulan")} aria-label="Contoh: chart harga">
            <Svg d={I.sliders} />
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="au-ic" onClick={() => void startVoice()} disabled={locked} aria-label="Bicara dengan Aurora">
            <Svg d={I.mic} />
          </button>
          <button type="submit" className="au-send" disabled={!canSend} aria-label="Kirim">
            <Svg d={I.send} />
          </button>
        </div>
      ) : null}
    </form>
  );

  const threadInner = (
    <>
              {msgs.map((m, i) =>
                m.role === "user" ? (
                  <div key={i} className="au-user">
                    {m.image ? <img src={m.image} alt="Chart yang diunggah" className="au-uimg" /> : null}
                    <div className="au-ububble">{m.content}</div>
                  </div>
                ) : (
                  <div key={i} className="au-bot">
                    <span className="au-av" aria-hidden="true" />
                    <div className="au-bcol">
                      <div className={`au-bbubble${m.error ? " err" : ""}${m.chart || m.charts ? " wide" : ""}`}>
                        {m.chart ? <ChartCard c={m.chart} /> : <Rich text={m.content} />}
                        {m.charts ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
                            {m.charts.map((c) => (
                              <MarketChartCard key={`${c.symbol}-${c.interval}`} c={c} />
                            ))}
                          </div>
                        ) : null}
                        {m.links ? <NewsLinks links={m.links} /> : null}
                        {m.sources ? (
                          <div className="au-src">
                            <span>Sumber web</span>
                            <div>
                              {m.sources.map((x, k) => (
                                <a key={`${x.url}-${k}`} href={x.url} target="_blank" rel="noopener noreferrer nofollow">
                                  <img src={`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(x.title)}`} alt="" width={14} height={14} />
                                  {x.title.replace(/^www\./, "")}
                                </a>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                      {!m.error ? (
                        <div className="au-acts">
                          {i === lastAssistant ? (
                            <button type="button" onClick={regenerate} disabled={busy || locked}>
                              <Svg d={I.redo} size={15} /> Ulangi
                            </button>
                          ) : null}
                          <button type="button" aria-label="Jawaban membantu" aria-pressed={rate[i] === "up"} className={rate[i] === "up" ? "on" : ""} onClick={() => setRate((r) => ({ ...r, [i]: "up" }))}>
                            <Svg d={I.up} size={15} />
                          </button>
                          <button type="button" aria-label="Jawaban kurang membantu" aria-pressed={rate[i] === "down"} className={rate[i] === "down" ? "on" : ""} onClick={() => setRate((r) => ({ ...r, [i]: "down" }))}>
                            <Svg d={I.down} size={15} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ),
              )}
              {busy ? (
                <div className="au-bot">
                  <span className="au-av" aria-hidden="true" />
                  <div className="au-bbubble au-typing" aria-label="Aurora AI sedang menjawab">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              ) : null}
              <div ref={endRef} />
              <p className="au-note">Dihasilkan Aurora AI dari berita OceanBird, data pasar, dan pencarian web real-time. Bukan saran investasi.</p>
    </>
  );
  const voiceEl = voice ? (
        <div className="au-voice" role="dialog" aria-modal="true" aria-label="Bicara ke Aurora AI">
          <header className="au-head">
            <button type="button" className="au-round" onClick={closeVoice} aria-label="Kembali ke chat">
              <Svg d={I.menu} />
            </button>
            <strong className="au-title">{callMode === "live" ? "Aurora AI" : "Bicara ke Aurora"}</strong>
            <button type="button" className="au-round" onClick={closeVoice} aria-label="Ketik saja">
              <Svg d={I.note} />
            </button>
          </header>
          <span className="au-vsub" aria-live="polite">
            {callMode === "live" && phase !== "error" ? (
              phase === "start" ? (
                "Menghubungkan…"
              ) : (
                <>
                  <b className="au-live-dot" aria-hidden="true" /> Terhubung {callTime ? `· ${callTime}` : ""} · {phase === "speak" ? "Aurora berbicara" : phase === "mute" ? "Mikrofon dimatikan" : "Mendengarkan"}
                </>
              )
            ) : ({ start: "Menyiapkan mikrofon…", listen: "Silakan bicara — aku mendengarkan", hear: "Mendengarkan…", think: "Sebentar, aku pikirkan…", speak: "Aurora menjawab · ketuk untuk menyela", mute: "Mikrofon dijeda", error: "Mode suara tidak tersedia" } as Record<string, string>)[phase]}
          </span>
          <button type="button" className={`au-orb ${phase}`} onClick={toggleMute} aria-label="Orb Aurora" style={{ ["--lv" as string]: String(phase === "listen" || phase === "hear" ? level : 0) }}>
            <i />
            <i />
            <i />
            <i />
          </button>
          <div className="au-heard" aria-live="polite">
            {vErr ? <p className="au-verr">{vErr}</p> : null}
            {heard ? <p className="au-you">{heard}</p> : !vErr && !reply ? <p className="au-hint">{phase === "listen" || phase === "start" ? "Tanyakan apa saja, mis. “Bagaimana IHSG hari ini?”" : ""}</p> : null}
            {phase === "think" && heard ? <p className="au-ai au-dots"><i /><i /><i /></p> : reply ? <p className="au-ai">{speakable(reply)}</p> : null}
          </div>
          {callMode === "live" && phase !== "error" ? (
            <div className="au-vbar au-callbar">
              <button type="button" className={`au-round au-big${phase === "mute" ? " on" : ""}`} onClick={toggleMute} aria-pressed={phase === "mute"} aria-label={phase === "mute" ? "Nyalakan mikrofon" : "Matikan mikrofon"}>
                <Svg d={phase === "mute" ? I.micOff : I.mic} size={22} />
                <span>{phase === "mute" ? "Bisukan" : "Mikrofon"}</span>
              </button>
              <button type="button" className="au-end" onClick={closeVoice} aria-label="Akhiri panggilan">
                <Svg d={I.phoneEnd} size={26} />
              </button>
              <button type="button" className="au-round au-big" onClick={closeVoice} aria-label="Kembali ke chat">
                <Svg d={I.note} size={22} />
                <span>Chat</span>
              </button>
            </div>
          ) : (
          <div className="au-vbar">
            <button type="button" className="au-round" onClick={() => { closeVoice(); fileRef.current?.click(); }} aria-label="Unggah gambar chart">
              <Svg d={I.image} />
            </button>
            <button type="button" className={`au-mic ${phase}`} onClick={phase === "error" ? () => void startVoice() : toggleMute} aria-label={phase === "mute" ? "Lanjutkan mendengar" : phase === "speak" ? "Sela jawaban" : phase === "error" ? "Coba lagi" : "Jeda mikrofon"}>
              <Svg d={phase === "mute" ? I.micOff : phase === "speak" ? I.stop : I.mic} size={22} />
            </button>
            <button type="button" className="au-round" onClick={closeVoice} aria-label="Tutup mode suara">
              <Svg d={I.x} />
            </button>
          </div>
          )}
        </div>
  ) : null;

  function renderDesktop() {
    const q = search.trim().toLowerCase();
    const shown = q ? convs.filter((c) => c.title.toLowerCase().includes(q)) : convs;
    const modelLabel = model ? (MODEL_LABEL[model] ?? model) : "Otomatis";
    const activeTitle = activeId ? convs.find((c) => c.id === activeId)?.title : "";
    const initial = (fullName || firstName || "?").trim().charAt(0).toUpperCase() || "?";
    const prompt = (home: boolean) => (
      <form
        className={`aud-prompt${home ? " home" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {preview ? (
          <div className="au-prev">
            <img src={preview} alt="Pratinjau chart" />
            <span>Chart siap dianalisis. Tambahkan catatan (mis. &quot;EURUSD 1H&quot;) bila perlu.</span>
            <button type="button" onClick={() => { setFile(null); setPreview(null); }} aria-label="Batalkan gambar">×</button>
          </div>
        ) : null}
        <div className="aud-prow">
          <button type="button" className="aud-ic" disabled={locked} onClick={() => fileRef.current?.click()} aria-label="Unggah gambar chart" title="Unggah gambar chart">
            <Ui n="plus" size={22} />
          </button>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={locked}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={locked ? "Kuota hari ini habis…" : file ? "Catatan untuk chart (opsional)…" : home ? "Tanya Aurora soal saham, crypto, forex…" : "Tanya lanjutan…"}
          />
          {models.length ? (
            <div className="aud-model">
              <button type="button" onClick={() => setModelOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={modelOpen} title="Pilih model AI">
                {modelLabel} <Ui n="angle-small-down" size={18} />
              </button>
              {modelOpen ? (
                <>
                  <span className="aud-scrim" onClick={() => setModelOpen(false)} aria-hidden="true" />
                  <div className={`aud-menu${home ? "" : " up"}`} role="listbox" aria-label="Model AI">
                    {["", ...models].map((m) => (
                      <button
                        key={m || "auto"}
                        type="button"
                        role="option"
                        aria-selected={model === m}
                        className={model === m ? "on" : ""}
                        onClick={() => {
                          chooseModel(m);
                          setModelOpen(false);
                        }}
                      >
                        <strong>{m ? (MODEL_LABEL[m] ?? m) : "Otomatis"}</strong>
                        <span>{m === "" ? "Aurora memilih model terbaik" : m === "gemini" ? "Cepat, terhubung pencarian web" : m === "claude" ? "Analisis panjang & mendalam" : "Model alternatif"}</span>
                        {model === m ? <Ui n="check" size={16} /> : null}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          <button type="button" className="aud-ic" onClick={() => void startVoice()} disabled={locked} aria-label="Telepon Aurora" title="Telepon Aurora">
            <Ui n="microphone" size={20} />
          </button>
          {canSend ? (
            <button type="submit" className="aud-send" aria-label="Kirim">
              <Ui n="paper-plane" size={18} />
            </button>
          ) : null}
        </div>
      </form>
    );
    const item = (icon: UiconName, label: string, onClick: () => void, opts?: { on?: boolean; disabled?: boolean }) => (
      <button type="button" className={`aud-item${opts?.on ? " on" : ""}`} onClick={onClick} disabled={opts?.disabled} title={side ? undefined : label}>
        <Ui n={icon} size={19} />
        <span>{label}</span>
      </button>
    );
    const link = (icon: UiconName, label: string, href: string) => (
      <Link className="aud-item" href={href} title={side ? undefined : label}>
        <Ui n={icon} size={19} />
        <span>{label}</span>
      </Link>
    );
    return (
      <main className={`aud${side ? "" : " mini"}`}>
        <style>{CSS}</style>
        <style>{DESK_CSS}</style>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <aside className="aud-side" aria-label="Navigasi Aurora AI">
          <div className="aud-brand">
            <Link href="/" className="aud-logo" aria-label="Aurora AI, kembali ke beranda OceanBird">
              <span className="aud-orb" aria-hidden="true" />
              <span>Aurora AI</span>
            </Link>
            <span className="aud-brand-acts">
              <button
                type="button"
                className="aud-ic"
                onClick={() => {
                  if (!side) toggleSide();
                  setSearchOpen(true);
                  setTimeout(() => searchRef.current?.focus(), 30);
                }}
                aria-label="Cari percakapan"
                title="Cari percakapan"
              >
                <Ui n="search" size={18} />
              </button>
              <button type="button" className="aud-ic" onClick={toggleSide} aria-label={side ? "Ciutkan sidebar" : "Buka sidebar"} title={side ? "Ciutkan sidebar" : "Buka sidebar"}>
                <Ui n="sidebar" size={18} />
              </button>
            </span>
          </div>
          <nav className="aud-nav">
            {item("edit", "Percakapan baru", newChat, { on: !msgs.length, disabled: busy })}
            {item("chart-candlestick", "Analisis chart", () => fileRef.current?.click(), { disabled: locked })}
            {item("phone-call", "Telepon Aurora", () => void startVoice(), { disabled: locked })}
            {link("chart-line-up", "Market", "/market")}
            {link("home", "Beranda", "/")}
          </nav>
          <div className="aud-label">Alat trading</div>
          <nav className="aud-nav">
            {link("stats", "Paper trading", "/simulasi")}
            {link("journal-alt", "Jurnal trading", "/jurnal")}
          </nav>
          <div className="aud-label aud-label-row">
            <span>Riwayat</span>
            <button type="button" className="aud-ic sm" onClick={() => { setSearchOpen((o) => !o); setSearch(""); }} aria-label="Saring riwayat" aria-pressed={searchOpen} title="Saring riwayat">
              <Ui n="bars-filter" size={16} />
            </button>
          </div>
          {searchOpen ? (
            <input
              ref={searchRef}
              className="aud-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearch("");
                  setSearchOpen(false);
                }
              }}
              placeholder="Cari judul percakapan…"
              aria-label="Cari judul percakapan"
            />
          ) : null}
          <div className="aud-list">
            {!convsReady ? (
              <p className="aud-empty">Memuat riwayat…</p>
            ) : shown.length ? (
              shown.map((c) => (
                <div key={c.id} className={`aud-conv${c.id === activeId ? " on" : ""}`}>
                  <button type="button" onClick={() => void openConv(c.id)} disabled={busy && c.id !== activeId} title={c.title}>
                    {c.title}
                  </button>
                  <button type="button" className="aud-del" onClick={() => void removeConv(c)} aria-label={`Hapus percakapan ${c.title}`} title="Hapus">
                    <Ui n="trash" size={15} />
                  </button>
                </div>
              ))
            ) : (
              <p className="aud-empty">{q ? "Tidak ada judul yang cocok." : "Belum ada percakapan. Pertanyaanmu akan tersimpan di sini."}</p>
            )}
          </div>
          <div className="aud-me">
            <span className="aud-avatar" aria-hidden="true">{initial}</span>
            <span className="aud-name">{fullName || firstName}</span>
            <Link href="/akun" className="aud-ic" aria-label="Pengaturan akun" title="Pengaturan akun">
              <Ui n="settings" size={18} />
            </Link>
          </div>
        </aside>

        <section className={`aud-main${msgs.length ? " chat" : ""}`}>
          <header className="aud-top">
            <strong className="aud-ttl">{msgs.length ? activeTitle || convTitle(msgs) : ""}</strong>
            <span className="aud-top-acts">
              {unlimited || usage?.unlimited ? (
                <span className="aud-plus on">
                  <Ui n="bolt" size={16} /> Plus aktif
                </span>
              ) : (
                <>
                  {usage ? <span className="aud-quota">{locked ? "Kuota hari ini habis" : `Sisa ${usage.remaining}/${usage.limit} hari ini`}</span> : null}
                  <Link href="/plus" className="aud-plus">
                    <Ui n="bolt" size={16} /> Upgrade Plus
                  </Link>
                </>
              )}
              {msgs.length ? (
                <button type="button" className="aud-ic ring" onClick={newChat} disabled={busy} aria-label="Percakapan baru" title="Percakapan baru">
                  <Ui n="edit" size={18} />
                </button>
              ) : null}
            </span>
          </header>

          {!msgs.length ? (
            <div className="aud-home">
              <div className="aud-float" aria-label="Saran pertanyaan pasar">
                {FLOAT.map((f) => {
                  const t = f.sym ? tickers[f.sym] : undefined;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      className={`aud-fc ${f.tone}${f.far ? " far" : ""}`}
                      style={{ [f.side === "l" ? "right" : "left"]: `calc(50% + ${340 + f.off}px)`, top: f.y, ["--r" as string]: `${f.r}deg` }}
                      onClick={() => (f.sym ? void send(`Analisis ${f.sym} hari ini: tren, level penting, dan berita yang menggerakkan harganya.`) : f.key === "chart" ? fileRef.current?.click() : void send(f.ask!))}
                      disabled={locked}
                    >
                      <span className="aud-fc-tag">{f.tag}</span>
                      <strong>{f.title}</strong>
                      {f.sym ? (
                        t ? (
                          <span className="aud-fc-px">
                            {nf(t.price)} <b className={t.change >= 0 ? "up" : "dn"}>{t.change >= 0 ? "▲" : "▼"} {nf(Math.abs(t.change))}%</b>
                          </span>
                        ) : (
                          <span className="aud-fc-px muted">Tanya Aurora →</span>
                        )
                      ) : (
                        <span className="aud-fc-px muted">{f.sub}</span>
                      )}
                      <i className="aud-fc-art" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              <div className="aud-center">
                <h1>Hai {firstName}, mau bahas pasar apa?</h1>
                <p>
                  Tanya soal saham, crypto, forex, dan komoditas.
                  <br />
                  Aurora merangkum berita OceanBird dan data pasar terkini untukmu.
                </p>
                <button type="button" className="aud-pill" onClick={() => void send("Bagaimana kondisi pasar hari ini?")} disabled={locked}>
                  Ringkasan pasar hari ini
                </button>
                {prompt(true)}
                <div className="aud-modes" role="group" aria-label="Mode Aurora">
                  <button type="button" className="on" aria-pressed="true">
                    Obrolan
                  </button>
                  <button type="button" aria-pressed="false" onClick={() => void startVoice()} disabled={locked}>
                    Telepon
                  </button>
                </div>
                {locked ? (
                  <Link href="/plus" className="aud-lock">
                    Kuota gratis hari ini habis. <b>Lihat paket Plus</b>
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="au-scroll">
                <div className="au-thread">{threadInner}</div>
              </div>
              <div className="aud-bottom">
                {locked ? (
                  <Link href="/plus" className="aud-lock">
                    Kuota gratis hari ini habis. <b>Lihat paket Plus</b>
                  </Link>
                ) : null}
                {prompt(false)}
              </div>
            </>
          )}
        </section>
        {voiceEl}
      </main>
    );
  }

  if (desktop) return renderDesktop();

  return (
    <main className="au">
      <style>{CSS}</style>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <header className="au-head">
        <Link href="/" className="au-round" aria-label="Kembali ke beranda">
          <Svg d={I.menu} />
        </Link>
        {models.length > 1 ? (
          <div className="au-model" role="radiogroup" aria-label="Model AI">
            {models.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={model === m} className={model === m ? "on" : ""} onClick={() => chooseModel(m)}>
                {MODEL_LABEL[m] ?? m}
              </button>
            ))}
          </div>
        ) : msgs.length ? (
          <strong className="au-title">Aurora AI</strong>
        ) : (
          <span />
        )}
        {msgs.length ? (
          <button type="button" className="au-round" onClick={() => { setMsgs([]); setRate({}); }} aria-label="Percakapan baru" title="Percakapan baru">
            <Svg d={I.note} />
          </button>
        ) : (
          <Link href="/plus" className="au-round" aria-label="Paket Plus">
            <Svg d={I.dots} />
          </Link>
        )}
      </header>

      {!msgs.length ? (
        <div className="au-home">
          <div className="au-hello">
            <span className="au-hi">Hai, {firstName}</span>
            <h1>Ada yang bisa dibantu hari ini?</h1>
            <p>Aku siap membantu — dari ringkasan berita cepat sampai analisis chart dan skenario pasar.</p>
          </div>
          <div className="au-grid">
            {CARDS.map((c) => (
              <button key={c.t} type="button" className="au-card" onClick={c.act} disabled={locked}>
                <strong>
                  <Svg d={c.icon} size={18} /> {c.t}
                </strong>
                <span>{c.d}</span>
              </button>
            ))}
          </div>
          <div className="au-dock">
            {unlimited || usage?.unlimited ? (
              <div className="au-pro">
                <Svg d={I.bolt} size={16} fill /> Aurora AI Plus aktif · tanpa batas
              </div>
            ) : (
              <Link href="/plus" className="au-pro">
                <Svg d={I.bolt} size={16} fill /> <span style={{ flex: 1 }}>{locked ? "Kuota habis — buka tanpa batas dengan Plus" : "Buka lebih banyak fitur dengan Plus"}</span>
                {usage && !locked ? <span className="au-q">{usage.remaining}/{usage.limit}</span> : null}
              </Link>
            )}
            {composer(true)}
          </div>
        </div>
      ) : (
        <>
          <div className="au-scroll">
            <div className="au-thread">
              {threadInner}
            </div>
          </div>
          <div className="au-bottom">
            {locked ? (
              <Link href="/plus" className="au-lock">
                Kuota gratis hari ini habis. <b>Lihat paket Plus</b>
              </Link>
            ) : null}
            {composer(false)}
          </div>
        </>
      )}

      {voiceEl}
    </main>
  );
}

const I = {
  menu: '<path d="M5 8h14M5 12h14M5 16h14"/>',
  dots: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  note: '<path d="M6 4h9l3 3v13H6z"/><path d="M9 11h6M9 14.5h4"/>',
  spark: '<path d="M12 3l2 5.5L19.5 10.5 14 12.5 12 18l-2-5.5L4.5 10.5 10 8.5z"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-9 8"/>',
  doc: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M9 11h6M9 14.5h6M9 8h3"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5V20.5"/>',
  send: '<path d="M5 12l14-7-5 14-2.5-5.5z"/><path d="M11.5 13.5L19 5"/>',
  clip: '<path d="M8 12.5l5.5-5.5a3 3 0 0 1 4.2 4.2l-7 7a5 5 0 0 1-7-7l6.5-6.5"/>',
  sliders: '<path d="M5 7h8M17 7h2M5 17h2M11 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  redo: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4v4h-4"/>',
  up: '<path d="M7 11v9H4v-9z"/><path d="M7 11l4-7c1.3 0 2.2 1 2 2.3L12.5 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/>',
  down: '<path d="M7 13V4H4v9z"/><path d="M7 13l4 7c1.3 0 2.2-1 2-2.3L12.5 14H18a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 16.8 4H7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  micOff: '<path d="M4 4l16 16"/><path d="M9 9v2.5a3 3 0 0 0 5.1 2.1M15 10V6.5a3 3 0 0 0-5.7-1.3"/><path d="M6 11.5a6 6 0 0 0 9.5 4.9M18 11.5a6 6 0 0 1-.3 1.9M12 17.5V20.5"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
  phoneEnd: '<path d="M3.5 14.2c4.7-4.3 12.3-4.3 17 0l-1.9 2.4a1 1 0 0 1-1.2.3l-2.6-1.1a1 1 0 0 1-.6-.9v-1.7a11 11 0 0 0-4.4 0v1.7a1 1 0 0 1-.6.9l-2.6 1.1a1 1 0 0 1-1.2-.3z" fill="currentColor" stroke="none"/>',
};
function Svg({ d, size = 20, fill }: { d: string; size?: number; fill?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={fill ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}

const CSS = `
.au{height:100dvh;display:flex;flex-direction:column;color:#0B0B0F;background:linear-gradient(180deg,#E9E2FB 0%,#F4F1FD 28%,#F7F6FB 60%,#F3EFFC 100%);overflow:hidden}
.au button{font:inherit}
.au-head{flex:none;display:grid;grid-template-columns:44px 1fr 44px;align-items:center;gap:8px;padding:max(12px,env(safe-area-inset-top)) 18px 8px;max-width:860px;width:100%;margin:0 auto;box-sizing:border-box}
.au-round{width:44px;height:44px;border-radius:999px;border:1px solid rgba(15,23,42,.08);background:rgba(255,255,255,.75);display:flex;align-items:center;justify-content:center;color:#0B0B0F;cursor:pointer;text-decoration:none;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.au-model{justify-self:center;display:inline-flex;gap:2px;padding:3px;border-radius:999px;background:rgba(255,255,255,.75);border:1px solid rgba(15,23,42,.08);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.au-model button{border:0;background:transparent;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:500;color:#6E6B80;cursor:pointer}
.au-model button.on{background:#0B0B0F;color:#fff}
.au-title{text-align:center;font-size:16px;font-weight:700}
.au-home{flex:1;display:flex;flex-direction:column;max-width:560px;width:100%;margin:0 auto;padding:0 16px max(14px,env(safe-area-inset-bottom));box-sizing:border-box;min-height:0}
.au-hello{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;padding:10px 8px 18px}
.au-hi{font-size:26px;font-weight:500;color:#8C8A99;letter-spacing:-.01em}
.au-hello h1{margin:0;font-size:26px;font-weight:700;letter-spacing:-.02em;line-height:1.2}
.au-hello p{margin:8px 0 0;font-size:14px;line-height:1.5;color:#8C8A99;max-width:300px}
.au-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
.au-card{display:flex;flex-direction:column;gap:12px;text-align:left;padding:14px;border:0;border-radius:18px;background:#FFFFFF;cursor:pointer;color:#0B0B0F;min-height:104px}
.au-card strong{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700}
.au-card span{font-size:12px;line-height:1.45;color:#8C8A99}
.au-card:disabled{opacity:.5}
.au-dock{border-radius:22px;background:#E6E1F3;padding:4px}
.au-q{font-size:12px;color:#7C3AED;background:#fff;border-radius:999px;padding:2px 8px}
.au-pro{display:flex;align-items:center;gap:8px;padding:10px 14px 9px;font-size:13px;font-weight:500;color:#3A3550;text-decoration:none}
.au-comp{background:#FFFFFF;border-radius:20px;padding:12px;display:flex;flex-direction:column;gap:8px}
.au-comp:not(.big){border-radius:999px;padding:6px 6px 6px 8px;box-shadow:0 6px 24px rgba(76,50,140,.08)}
.au-row{display:flex;align-items:center;gap:6px}
.au-comp textarea{flex:1;min-width:0;border:0;outline:0;resize:none;background:transparent;font:inherit;font-size:15px;line-height:1.45;color:#0B0B0F;padding:6px 6px;max-height:140px}
.au-comp textarea::placeholder{color:#A5A3B3}
.au-ic{flex:none;width:38px;height:38px;border-radius:999px;border:0;background:transparent;color:#55526A;display:flex;align-items:center;justify-content:center;cursor:pointer}
.au-ic.ring{border:1px solid #E6E3EF}
.au-ic:disabled{opacity:.45;cursor:not-allowed}
.au-send{flex:none;width:40px;height:40px;border-radius:999px;border:0;background:#0B0B0F;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:opacity .15s}
.au-send:disabled{opacity:.35;cursor:not-allowed}
.au-prev{display:flex;align-items:center;gap:10px;padding:4px}
.au-prev img{width:48px;height:48px;object-fit:cover;border-radius:12px}
.au-prev span{flex:1;font-size:12px;color:#6E6B80}
.au-prev button{width:28px;height:28px;border-radius:999px;border:0;background:#F1EFF7;cursor:pointer}
.au-comp:not(.big) .au-prev{padding:6px 10px 2px}
.au-scroll{flex:1;overflow-y:auto;min-height:0}
.au-thread{max-width:820px;margin:0 auto;padding:12px 16px 20px;display:flex;flex-direction:column;gap:18px}
.au-user{align-self:flex-end;max-width:85%;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.au-uimg{max-width:240px;max-height:220px;border-radius:18px;object-fit:cover;background:#fff}
.au-ububble{background:#0B0B0F;color:#fff;border-radius:22px;padding:12px 16px;font-size:15px;line-height:1.5;white-space:pre-wrap}
.au-bot{display:flex;align-items:flex-start;gap:10px;max-width:100%}
.au-av{flex:none;width:30px;height:30px;border-radius:999px;margin-top:4px;background:radial-gradient(circle at 30% 30%,#F0ABFC,#C084FC 40%,#7C3AED 75%,#5B21B6);animation:au-av 6s ease-in-out infinite}
@keyframes au-av{0%,100%{filter:hue-rotate(0deg)}50%{filter:hue-rotate(-25deg)}}
.au-bcol{min-width:0;flex:1;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.au-bbubble{background:#FFFFFF;border-radius:20px;padding:12px 16px;font-size:15px;line-height:1.6;max-width:100%;box-sizing:border-box}
.au-bbubble.wide{width:100%}
.au-bbubble.err{background:#FEF4F4;color:#991B1B}
.au-acts{display:flex;align-items:center;gap:2px;padding-left:4px}
.au-acts button{display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;color:#8C8A99;font-size:13px;padding:6px 8px;border-radius:999px;cursor:pointer}
.au-acts button.on{color:#7C3AED;background:#EFE9FD}
.au-typing{display:flex;gap:5px;padding:16px 18px}
.au-typing i{width:7px;height:7px;border-radius:999px;background:#B9A6F0;animation:au-dot 1.2s ease-in-out infinite}
.au-typing i:nth-child(2){animation-delay:.15s}.au-typing i:nth-child(3){animation-delay:.3s}
@keyframes au-dot{0%,80%,100%{transform:translateY(0);opacity:.5}40%{transform:translateY(-4px);opacity:1}}
.au-src{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.au-src>span{font-size:12px;font-weight:500;color:#8C8A99}
.au-src>div{display:flex;flex-wrap:wrap;gap:6px}
.au-src a{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;background:#F4F1FD;color:#3A3550;font-size:12px;text-decoration:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.au-src img{border-radius:3px;flex:none}
.au-note{margin:4px 0 0;font-size:11px;color:#A5A3B3;text-align:center}
.au-bottom{flex:none;padding:8px 14px max(14px,env(safe-area-inset-bottom));max-width:820px;width:100%;margin:0 auto;box-sizing:border-box;display:flex;flex-direction:column;gap:8px}
.au-lock{display:block;text-align:center;font-size:13px;color:#3A3550;background:#E6E1F3;border-radius:14px;padding:10px 12px;text-decoration:none}
.au-voice{position:fixed;inset:0;z-index:50;background:#FFFFFF;display:flex;flex-direction:column;align-items:center}
.au-vsub{font-size:13px;color:#8C8A99;margin-top:6px;display:inline-flex;align-items:center;gap:6px}
.au-live-dot{width:8px;height:8px;border-radius:999px;background:#22C55E;display:inline-block;animation:au-blink 1.6s ease-in-out infinite}
@keyframes au-blink{0%,100%{opacity:1}50%{opacity:.35}}
.au-callbar{align-items:flex-start;padding-bottom:max(44px,calc(30px + env(safe-area-inset-bottom)))}
.au-big{width:60px;height:60px;flex-direction:column;gap:0;position:relative}
.au-big span{position:absolute;top:66px;font-size:12px;color:#6E6B80;white-space:nowrap}
.au-big.on{background:#0B0B0F;color:#fff}
.au-end{width:72px;height:72px;border-radius:999px;border:0;background:#EF4444;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 8px 24px rgba(239,68,68,.35)}
.au-end:active{transform:scale(.96)}
.au-orb{position:relative;flex:none;width:min(60vw,250px);aspect-ratio:1;margin:clamp(20px,5vh,48px) 0 clamp(16px,4vh,32px);border:0;padding:0;background:transparent;cursor:pointer;transform:scale(calc(1 + var(--lv,0) * .12));transition:transform .12s ease-out;-webkit-tap-highlight-color:transparent}
.au-orb i{position:absolute;inset:0;border-radius:50%;opacity:.5;animation:au-spin 9s linear infinite}
.au-orb i:nth-child(1){background:radial-gradient(circle at 35% 35%,#F9A8D4,#C026D3 60%,transparent 72%);transform-origin:46% 52%}
.au-orb i:nth-child(2){background:radial-gradient(circle at 60% 40%,#A78BFA,#6D28D9 62%,transparent 72%);animation-duration:12s;animation-direction:reverse;transform-origin:54% 48%}
.au-orb i:nth-child(3){background:radial-gradient(circle at 45% 65%,#FBCFE8,#DB2777 58%,transparent 72%);animation-duration:15s;transform-origin:50% 56%;opacity:.55}
.au-orb i:nth-child(4){background:radial-gradient(circle at 55% 30%,#C4B5FD,#7C3AED 55%,transparent 70%);animation-duration:11s;animation-direction:reverse;transform-origin:48% 46%;opacity:.5}
.au-orb.hear i,.au-orb.speak i{animation-duration:4s}
.au-orb.think i{animation-duration:2.2s}
.au-orb.speak{animation:au-breath 1.4s ease-in-out infinite}
.au-orb.mute,.au-orb.error{filter:grayscale(.7);opacity:.6}
@keyframes au-spin{to{transform:rotate(360deg)}}
@keyframes au-breath{0%,100%{transform:scale(.97)}50%{transform:scale(1.03)}}
.au-heard{flex:1;width:100%;max-width:520px;box-sizing:border-box;padding:0 28px;overflow:auto;display:flex;flex-direction:column;gap:14px}
.au-heard p{margin:0}
.au-you{font-size:22px;font-weight:700;line-height:1.35;color:#0B0B0F}
.au-ai{font-size:16px;line-height:1.6;color:#55526A}
.au-hint{font-size:15px;color:#A5A3B3;text-align:center}
.au-verr{font-size:15px;line-height:1.5;color:#991B1B;background:#FEF4F4;border-radius:14px;padding:12px 14px}
.au-dots{display:flex;gap:6px}
.au-dots i{width:8px;height:8px;border-radius:999px;background:#B9A6F0;animation:au-dot 1.2s ease-in-out infinite}
.au-dots i:nth-child(2){animation-delay:.15s}.au-dots i:nth-child(3){animation-delay:.3s}
.au-vbar{display:flex;align-items:center;justify-content:space-between;width:100%;max-width:520px;box-sizing:border-box;padding:16px 24px max(22px,env(safe-area-inset-bottom))}
.au-mic{width:68px;height:68px;border-radius:999px;border:6px solid #E4E4E7;background:#0B0B0F;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;background-clip:padding-box}
.au-mic.listen,.au-mic.hear{animation:au-ring 1.6s ease-in-out infinite}
.au-mic.mute{background:#fff;color:#0B0B0F;background-clip:padding-box}
@keyframes au-ring{0%,100%{box-shadow:0 0 0 0 rgba(124,58,237,.25)}50%{box-shadow:0 0 0 10px rgba(124,58,237,0)}}
@media (min-width:900px){.au-hello h1{font-size:34px}.au-hi{font-size:30px}}
@media (prefers-reduced-motion:reduce){.au-orb,.au-orb i,.au-av,.au-typing i,.au-dots i,.au-mic{animation:none!important}}
`;

// ===================================================================== Desktop (UI website)

type Conv = { id: string; title: string; updated_at: string };

/** Pesan yang disimpan ke riwayat: tanpa gambar unggahan dan tanpa pesan galat. */
function plainMsgs(list: Msg[]) {
  return list.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content, chart: m.chart, links: m.links, charts: m.charts, sources: m.sources }));
}
/** Judul percakapan = pertanyaan pertama (satu baris, maks. 80 karakter). */
function convTitle(list: Msg[]) {
  const t = (list.find((m) => m.role === "user")?.content ?? "").replace(/\s+/g, " ").trim();
  return t ? (t.length > 80 ? `${t.slice(0, 79).trimEnd()}…` : t) : "Percakapan baru";
}
function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Kartu melayang di sekeliling sapaan: pasar (harga langsung) dan pintasan; diklik = bertanya ke Aurora. */
// Posisi: jarak (px) dari tepi kolom tengah (lebar 680) dan tinggi (%) area sapaan, jadi kartu tidak menutupi kotak prompt.
const FLOAT: { key: string; side: "l" | "r"; off: number; y: string; r: number; far?: boolean; tone: string; tag: string; title: string; sym?: string; sub?: string; ask?: string }[] = [
  { key: "xau", side: "l", off: 12, y: "6%", r: -6, tone: "gold", tag: "Komoditas", title: "Emas · XAUUSD", sym: "XAUUSD" },
  { key: "ihsg", side: "l", off: 44, y: "33%", r: 4, far: true, tone: "blue", tag: "Indeks", title: "IHSG", sym: "IHSG" },
  { key: "chart", side: "l", off: 18, y: "61%", r: -3, tone: "ink", tag: "Analisis chart", title: "Unggah chart", sub: "Support, resistance & pola" },
  { key: "btc", side: "r", off: 16, y: "5%", r: 5, tone: "orange", tag: "Crypto", title: "Bitcoin · BTCUSD", sym: "BTCUSD" },
  { key: "idr", side: "r", off: 40, y: "34%", r: -5, far: true, tone: "green", tag: "Forex", title: "Dolar · USDIDR", sym: "USDIDR" },
  { key: "news", side: "r", off: 14, y: "62%", r: 3, tone: "sky", tag: "Berita", title: "Ringkas berita", sub: "Yang penting hari ini", ask: "Ringkas berita pasar terpenting hari ini" },
];

/** Ikon Flaticon UIcons Regular Rounded (sama dengan panel admin). */
function Ui({ n, size = 20 }: { n: UiconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox={uiconBox(n)} fill="currentColor" aria-hidden="true">
      <path d={UICONS[n]} />
    </svg>
  );
}

const DESK_CSS = `
.aud{height:100dvh;display:grid;grid-template-columns:300px minmax(0,1fr);color:#0B0B0F;background:#fff;overflow:hidden;font-size:15px}
.aud.mini{grid-template-columns:72px minmax(0,1fr)}
.aud button{font:inherit}
.aud-ic{flex:none;width:40px;height:40px;border-radius:999px;border:0;background:transparent;color:#3C4657;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;text-decoration:none}
.aud-ic:hover:not(:disabled){background:#EEF3FA}
.aud-ic:disabled{opacity:.4;cursor:not-allowed}
.aud-ic.sm{width:30px;height:30px}
.aud-ic.ring{border:1px solid #E3EAF4;background:#fff}
.aud-side{min-height:0;display:flex;flex-direction:column;gap:2px;padding:14px 12px 12px;background:#fff;border-right:1px solid #EEF2F7;overflow:hidden}
.aud-brand{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 2px 10px 8px}
.aud-logo{display:inline-flex;align-items:center;gap:10px;color:#0B0B0F;text-decoration:none;font-weight:700;font-size:19px;letter-spacing:-.01em;min-width:0}
.aud-orb{width:24px;height:24px;border-radius:999px;flex:none;background:radial-gradient(circle at 30% 30%,#BFDBFE,#60A5FA 38%,#2563EB 72%,#1E3A8A)}
.aud-brand-acts{display:inline-flex;gap:2px}
.aud-nav{display:flex;flex-direction:column;gap:2px}
.aud-item{display:flex;align-items:center;gap:14px;width:100%;box-sizing:border-box;padding:10px 14px;border:0;border-radius:999px;background:transparent;color:#1F2937;font-size:15px;font-weight:500;text-align:left;text-decoration:none;cursor:pointer;white-space:nowrap}
.aud-item svg{flex:none;color:#3C4657}
.aud-item:hover:not(:disabled){background:#F1F5FB}
.aud-item.on{background:#E8F0FE;color:#1D4ED8;font-weight:700}
.aud-item.on svg{color:#1D4ED8}
.aud-item:disabled{opacity:.45;cursor:not-allowed}
.aud-label{padding:18px 14px 6px;font-size:13px;font-weight:500;color:#6B7585}
.aud-label-row{display:flex;align-items:center;justify-content:space-between;padding-right:4px;padding-top:14px}
.aud-search{margin:2px 6px 6px;padding:9px 14px;border:1px solid #DCE4F0;border-radius:999px;font:inherit;font-size:14px;outline:0;background:#F8FAFD}
.aud-search:focus{border-color:#2F74EB;background:#fff}
.aud-list{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:1px;scrollbar-width:thin;margin:0 -4px;padding:0 4px}
.aud-conv{position:relative;display:flex;align-items:center;border-radius:999px}
.aud-conv>button:first-child{flex:1;min-width:0;border:0;background:transparent;text-align:left;padding:9px 40px 9px 14px;font-size:14px;color:#1F2937;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;border-radius:999px}
.aud-conv:hover{background:#F1F5FB}
.aud-conv.on{background:#E8F0FE}
.aud-conv.on>button:first-child{color:#1D4ED8;font-weight:700}
.aud-del{position:absolute;right:4px;width:30px;height:30px;border:0;border-radius:999px;background:transparent;color:#6B7585;display:none;align-items:center;justify-content:center;cursor:pointer}
.aud-conv:hover .aud-del,.aud-del:focus-visible{display:inline-flex}
.aud-del:hover{color:#B42318;background:#FDECEC}
.aud-empty{margin:4px 14px;font-size:13px;line-height:1.5;color:#8A94A6}
.aud-me{display:flex;align-items:center;gap:12px;padding:10px 4px 0 6px;margin-top:6px;border-top:1px solid #EEF2F7}
.aud-avatar{width:34px;height:34px;border-radius:999px;flex:none;background:#2F74EB;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px}
.aud-name{flex:1;min-width:0;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aud.mini .aud-side{padding:14px 10px 12px;align-items:center}
.aud.mini .aud-brand{flex-direction:column;padding:0 0 8px}
.aud.mini .aud-logo span:last-child,.aud.mini .aud-brand-acts .aud-ic:first-child,.aud.mini .aud-item span,.aud.mini .aud-label,.aud.mini .aud-search,.aud.mini .aud-list,.aud.mini .aud-name,.aud.mini .aud-me .aud-ic{display:none}
.aud.mini .aud-nav{width:100%}
.aud.mini .aud-item{justify-content:center;padding:11px 0}
.aud.mini .aud-me{margin-top:auto;border:0;padding:0}
.aud-main{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;background:radial-gradient(120% 75% at 50% 108%,#C7DCFF 0%,#DDEAFF 32%,#EFF5FF 58%,#FAFCFF 80%,#FFFFFF 100%)}
.aud-main.chat{background:linear-gradient(180deg,#FFFFFF 0%,#FFFFFF 70%,#F3F8FF 100%)}
.aud-top{position:relative;z-index:3;flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 22px 6px 28px;min-height:48px}
.aud-ttl{min-width:0;font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aud-top-acts{display:inline-flex;align-items:center;gap:10px;flex:none}
.aud-quota{font-size:13px;color:#4B5563;padding:8px 14px;border-radius:999px;background:#F1F5FB}
.aud-plus{display:inline-flex;align-items:center;gap:8px;padding:9px 18px;border-radius:999px;background:#2F74EB;color:#fff;font-weight:700;font-size:14px;text-decoration:none}
.aud-plus:hover{background:#2563EB}
.aud-plus.on{background:#E8F0FE;color:#1D4ED8}
.aud-home{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:0 24px 8vh;container-type:size}
.aud-center{position:relative;z-index:2;width:100%;max-width:680px;display:flex;flex-direction:column;align-items:center;text-align:center}
.aud-center h1{margin:0;font-size:clamp(30px,2.7vw,42px);font-weight:700;letter-spacing:-.025em;line-height:1.15;color:#0B0B0F}
.aud-center p{margin:14px 0 0;font-size:17px;line-height:1.6;color:#4B5563}
.aud-pill{margin:22px 0 26px;padding:10px 20px;border:1px solid #DCE6F5;border-radius:999px;background:#fff;color:#0B0B0F;font-weight:700;font-size:15px;cursor:pointer}
.aud-pill:hover:not(:disabled){border-color:#2F74EB;color:#1D4ED8}
.aud-prompt{width:100%;box-sizing:border-box;background:#fff;border:1px solid #DCE6F5;border-radius:32px;padding:8px 10px 8px 12px;display:flex;flex-direction:column;gap:6px;text-align:left}
.aud-prompt:focus-within{border-color:#9DBDF5}
.aud-prompt.home{padding:12px 12px 12px 14px}
.aud-prow{display:flex;align-items:center;gap:4px}
.aud-prompt textarea{flex:1;min-width:0;border:0;outline:0;resize:none;background:transparent;font:inherit;font-size:17px;line-height:1.5;color:#0B0B0F;padding:8px 8px;max-height:200px;field-sizing:content}
.aud-prompt textarea::placeholder{color:#9AA6B8}
.aud-prompt .au-prev{padding:6px 6px 0}
.aud-model{position:relative;flex:none}
.aud-model>button{display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;padding:9px 12px;border-radius:999px;font-weight:500;font-size:15px;color:#1F2937;cursor:pointer}
.aud-model>button:hover{background:#F1F5FB}
.aud-scrim{position:fixed;inset:0;z-index:4}
.aud-menu{position:absolute;right:0;top:calc(100% + 8px);z-index:5;width:280px;background:#fff;border:1px solid #DCE6F5;border-radius:20px;padding:6px;display:flex;flex-direction:column;gap:2px}
.aud-menu.up{top:auto;bottom:calc(100% + 8px)}
.aud-menu button{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:2px;border:0;background:transparent;text-align:left;padding:10px 40px 10px 14px;border-radius:14px;cursor:pointer;color:#0B0B0F}
.aud-menu button:hover{background:#F1F5FB}
.aud-menu button.on{background:#E8F0FE}
.aud-menu strong{font-size:14px}
.aud-menu span{font-size:12px;color:#6B7585}
.aud-menu svg{position:absolute;right:14px;top:50%;transform:translateY(-50%);color:#1D4ED8}
.aud-send{flex:none;width:42px;height:42px;border-radius:999px;border:0;background:#2F74EB;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;margin-left:2px}
.aud-send:hover{background:#2563EB}
.aud-modes{display:flex;gap:6px;margin-top:18px}
.aud-modes button{border:0;background:transparent;padding:9px 18px;border-radius:999px;font-weight:500;font-size:16px;color:#374151;cursor:pointer}
.aud-modes button.on{background:#fff;color:#0B0B0F;font-weight:700;border:1px solid #DCE6F5}
.aud-modes button:not(.on):hover:not(:disabled){background:rgba(255,255,255,.7)}
.aud-lock{margin-top:14px;display:inline-block;font-size:14px;color:#1F2937;background:#E8F0FE;border-radius:14px;padding:10px 14px;text-decoration:none}
.aud-float{position:absolute;inset:0;z-index:1;pointer-events:none}
.aud-fc{pointer-events:auto;position:absolute;width:176px;min-height:124px;box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:16px;border-radius:24px;border:1px solid rgba(15,23,42,.06);text-align:left;cursor:pointer;color:#0B0B0F;overflow:hidden;transform:rotate(var(--r));transition:transform .2s ease}
.aud-fc:hover:not(:disabled){transform:rotate(0deg) translateY(-4px)}
.aud-fc:disabled{opacity:.6;cursor:not-allowed}
.aud-fc strong{position:relative;z-index:1;font-size:17px;font-weight:700;line-height:1.25}
.aud-fc-tag{position:relative;z-index:1;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.8)}
.aud-fc-px{position:relative;z-index:1;margin-top:auto;font-size:15px;font-weight:500;font-variant-numeric:tabular-nums}
.aud-fc-px.muted{font-size:13px;color:inherit;opacity:.75}
.aud-fc-px b{font-weight:700;margin-left:4px}
.aud-fc-px b.up{color:#15803D}.aud-fc-px b.dn{color:#B42318}
.aud-fc-art{position:absolute;right:-26px;bottom:-30px;width:110px;height:110px;border-radius:999px;opacity:.55}
.aud-fc.gold{background:#FFF6DB}.aud-fc.gold .aud-fc-art{background:radial-gradient(circle at 35% 35%,#FDE68A,#F59E0B 70%)}
.aud-fc.blue{background:#E8F0FE}.aud-fc.blue .aud-fc-art{background:radial-gradient(circle at 35% 35%,#BFDBFE,#2F74EB 70%)}
.aud-fc.ink{background:#0F172A;color:#fff}.aud-fc.ink .aud-fc-tag{background:rgba(255,255,255,.14);color:#fff}.aud-fc.ink .aud-fc-art{background:radial-gradient(circle at 35% 35%,#93C5FD,#1D4ED8 70%);opacity:.8}
.aud-fc.orange{background:#FFEFE3}.aud-fc.orange .aud-fc-art{background:radial-gradient(circle at 35% 35%,#FED7AA,#F97316 70%)}
.aud-fc.green{background:#E6F6EC}.aud-fc.green .aud-fc-art{background:radial-gradient(circle at 35% 35%,#BBF7D0,#16A34A 70%)}
.aud-fc.sky{background:#E0F2FE}.aud-fc.sky .aud-fc-art{background:radial-gradient(circle at 35% 35%,#BAE6FD,#0284C7 70%)}
@container (max-width:1150px){.aud-fc.far{display:none}}
@container (max-width:1080px){.aud-float{display:none}}
@container (max-height:560px){.aud-float{display:none}}
.aud .au-scroll{scrollbar-width:thin}
.aud .au-thread{max-width:820px;padding:18px 28px 28px;gap:22px}
.aud .au-ububble{background:#E8F0FE;color:#0B1B3F;border-radius:24px 24px 6px 24px}
.aud .au-bbubble{background:transparent;padding:2px 0;font-size:16px;line-height:1.7}
.aud .au-bbubble.err{background:#FEF4F4;padding:12px 16px;border-radius:18px}
.aud .au-av{background:radial-gradient(circle at 30% 30%,#BFDBFE,#60A5FA 40%,#2563EB 75%,#1E3A8A)}
.aud .au-typing{background:transparent}
.aud .au-typing i,.aud .au-dots i{background:#93B8F5}
.aud .au-acts button.on{color:#1D4ED8;background:#E8F0FE}
.aud .au-src a{background:#F1F5FB;color:#1F2937}
.aud-bottom{flex:none;width:100%;max-width:820px;margin:0 auto;box-sizing:border-box;padding:6px 28px 20px;display:flex;flex-direction:column;align-items:center;gap:8px}
.aud-bottom .aud-lock{margin:0}
.aud .au-voice .au-orb i:nth-child(1){background:radial-gradient(circle at 35% 35%,#BFDBFE,#3B82F6 60%,transparent 72%)}
.aud .au-voice .au-orb i:nth-child(2){background:radial-gradient(circle at 60% 40%,#93C5FD,#1D4ED8 62%,transparent 72%)}
.aud .au-voice .au-orb i:nth-child(3){background:radial-gradient(circle at 45% 65%,#E0F2FE,#0EA5E9 58%,transparent 72%)}
.aud .au-voice .au-orb i:nth-child(4){background:radial-gradient(circle at 55% 30%,#C7D2FE,#2F74EB 55%,transparent 70%)}
@media (prefers-reduced-motion:reduce){.aud-fc{transition:none}}
`;
