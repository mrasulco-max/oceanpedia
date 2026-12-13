import "server-only";
import type { Candle, Instrument, Quote } from "@/lib/types";
import { esc } from "./bind";
import { blocks, closeOf } from "./kit";

/**
 * Binder data pasar: mengganti angka contoh di artboard dengan harga live dari API (Twelve Data),
 * tanpa mengubah tata letak. Instrumen yang tidak tersedia di paket data tetap memakai tampilan desain.
 */

// Label yang dipakai desain → simbol internal.
const LABELS: Record<string, string> = {
  SOL: "SOLUSD", Solana: "SOLUSD", "SOL/USD": "SOLUSD", SOLUSD: "SOLUSD",
  BNB: "BNBUSD", BNBUSD: "BNBUSD", XRP: "XRPUSD", XRPUSD: "XRPUSD", DOGE: "DOGEUSD", Dogecoin: "DOGEUSD", DOGEUSD: "DOGEUSD",
  "EUR/IDR": "EURIDR", EURIDR: "EURIDR", "SGD/IDR": "SGDIDR", SGDIDR: "SGDIDR",
  BTC: "BTCUSD", Bitcoin: "BTCUSD", "BTC/USD": "BTCUSD", BTCUSD: "BTCUSD",
  ETH: "ETHUSD", Ethereum: "ETHUSD", "ETH/USD": "ETHUSD", ETHUSD: "ETHUSD",
  Emas: "XAUUSD", "XAU/USD": "XAUUSD", XAUUSD: "XAUUSD", XAU: "XAUUSD",
  Brent: "XBRUSD", "XBR/USD": "XBRUSD", XBRUSD: "XBRUSD", XBR: "XBRUSD",
  WTI: "WTIUSD", "WTI/USD": "WTIUSD", WTIUSD: "WTIUSD",
  Nikel: "NI1", Nickel: "NI1", NI1: "NI1",
  Perak: "XAGUSD", "XAG/USD": "XAGUSD", XAGUSD: "XAGUSD", XAG: "XAGUSD",
  "USD/IDR": "USDIDR", USDIDR: "USDIDR",
  IHSG: "IHSG", LQ45: "LQ45", BBCA: "BBCA", BBRI: "BBRI", BMRI: "BMRI", TLKM: "TLKM", ASII: "ASII", GOTO: "GOTO",
  IDX30: "IDX30", IDX80: "IDX80",
  AAPL: "AAPL", MSFT: "MSFT", NVDA: "NVDA", TSLA: "TSLA", AMZN: "AMZN", GOOGL: "GOOGL", META: "META",
  "EUR/USD": "EURUSD", EURUSD: "EURUSD", "GBP/USD": "GBPUSD", GBPUSD: "GBPUSD", "USD/JPY": "USDJPY", USDJPY: "USDJPY", "AUD/USD": "AUDUSD", AUDUSD: "AUDUSD",
};

// Fokus pasar saham AS & forex: contoh desain bertema IDX (IHSG, BBCA, …) yang tidak punya data diganti
// instrumen aktif yang berbeda di setiap baris — label, nama, bursa, dan angka nyata.
// Label contoh IDX di desain yang tidak punya feed live → diganti instrumen aktif (saham AS / forex).
const IDX_SAMPLE = new Set(["IHSG", "LQ45", "BBCA", "BBRI", "BMRI", "TLKM", "ASII", "GOTO", "IDX30", "IDX80"]);
const IDX_TEXT = /^(IDX|Bank Central Asia( Tbk)?|Bank Rakyat Indonesia( Tbk)?|Bank Mandiri( Tbk)?|Telkom Indonesia( Tbk)?|Astra International( Tbk)?|GoTo Gojek Tokopedia( Tbk)?|Indeks Harga Saham Gabungan|Indeks LQ45|\d+ saham (unggulan|likuid|teraktif|paling likuid))$/;
const SUBSTITUTES: [string, string, string, string][] = [
  ["AAPL", "AAPL", "Apple Inc.", "NASDAQ"],
  ["MSFT", "MSFT", "Microsoft Corp.", "NASDAQ"],
  ["NVDA", "NVDA", "NVIDIA Corp.", "NASDAQ"],
  ["TSLA", "TSLA", "Tesla Inc.", "NASDAQ"],
  ["AMZN", "AMZN", "Amazon.com Inc.", "NASDAQ"],
  ["GOOGL", "GOOGL", "Alphabet Inc.", "NASDAQ"],
  ["META", "META", "Meta Platforms Inc.", "NASDAQ"],
  ["EURUSD", "EUR/USD", "Euro / Dolar AS", "Forex"],
  ["GBPUSD", "GBP/USD", "Pound / Dolar AS", "Forex"],
  ["USDJPY", "USD/JPY", "Dolar AS / Yen", "Forex"],
  ["AUDUSD", "AUD/USD", "Dolar Australia / Dolar AS", "Forex"],
];

const PRICE = /^(US\$|\$|Rp ?)?\d{1,3}(\.\d{3})*(,\d+)?$/;
const PCT = /^(▲|▼)?\s?[+−-]?\d+(,\d+)?%$/;
const ABS = /^[+−-]\d{1,3}(\.\d{3})*(,\d+)?$/;
// Gabungan selisih & persen, mis. "▲ +60,72 (+0,84%)" atau "▼ −1,20 (−0,50%) hari ini".
const COMBO = /^(▲|▼)?\s?[+−-]?\d{1,3}(\.\d{3})*(,\d+)?\s\([+−-]?\d+(,\d+)?%\)(\s.*)?$/;

// Pasangan warna naik ↔ turun yang dipakai desain.
const UP_DOWN: [string, string][] = [
  ["#15803D", "#DC2626"],
  ["#166534", "#991B1B"],
  ["#DCF5E4", "#FDE2E2"],
  ["#6EE7A0", "#FCA5A5"],
  ["#16A34A", "#E5484D"],
];

const nf = (d: number) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Jumlah desimal mengikuti contoh di desain, disesuaikan dengan besaran harga. */
function decimalsFor(sample: string, v: number): number {
  const m = /,(\d+)/.exec(sample);
  let d = m ? m[1]!.length : 0;
  if (Math.abs(v) < 10) d = Math.max(d, 4);
  else if (Math.abs(v) < 1000) d = Math.max(d, 2);
  return d;
}

export function fmtPrice(sample: string, v: number): string {
  const prefix = /^(US\$|\$|Rp ?)/.exec(sample)?.[1] ?? "";
  return prefix + nf(decimalsFor(sample.replace(prefix, ""), v)).format(v);
}

function sign(v: number, sample: string): string {
  if (v > 0) return "+";
  if (v < 0) return sample.includes("−") || !sample.includes("-") ? "−" : "-";
  return "";
}

export function fmtPct(sample: string, pct: number): string {
  const arrow = /^(▲|▼)/.test(sample) ? (pct >= 0 ? "▲ " : "▼ ") : "";
  return `${arrow}${sign(pct, sample)}${nf(2).format(Math.abs(pct))}%`;
}

function fmtAbs(sample: string, v: number, priceSample: string, price: number): string {
  return `${sign(v, sample)}${nf(decimalsFor(priceSample.replace(/^(US\$|\$|Rp ?)/, ""), price)).format(Math.abs(v))}`;
}

function recolor(tag: string, up: boolean): string {
  let t = tag;
  for (const [u, d] of UP_DOWN) {
    const [from, to] = up ? [d, u] : [u, d];
    t = t.split(from).join(to).split(from.toLowerCase()).join(to);
  }
  return t;
}

/**
 * Pindai teks artboard: setiap label instrumen yang diikuti angka harga dan perubahan %
 * (dalam beberapa segmen teks berikutnya) diganti dengan data live.
 */
export function bindQuotes(html: string, quotes: Map<string, Quote>): string {
  if (!quotes.size) return html;
  const parts = html.split(/(<[^>]+>)/);
  const texts: number[] = [];
  parts.forEach((p, i) => {
    if (p && !p.startsWith("<") && p.trim()) texts.push(i);
  });
  const val = (i: number) => parts[i]!.trim();
  const setText = (i: number, s: string) => {
    parts[i] = parts[i]!.replace(val(i), s);
  };
  // Tag pembuka terdekat sebelum teks (untuk warna naik/turun).
  const openTag = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (parts[j]!.startsWith("<") && !parts[j]!.startsWith("</")) return j;
    return -1;
  };
  const subFor = new Map<string, (typeof SUBSTITUTES)[number]>();
  const used = new Set<string>();
  for (let k = 0; k < texts.length; k++) {
    let swapped = false;
    let sym = LABELS[val(texts[k]!)];
    if (sym && IDX_SAMPLE.has(sym) && !quotes.has(sym)) {
      // Contoh IDX tanpa data → instrumen aktif (konsisten untuk label yang sama di satu halaman).
      let sub = subFor.get(sym);
      if (!sub) {
        sub = SUBSTITUTES.find(([s]) => quotes.has(s) && !used.has(s));
        if (sub) {
          subFor.set(sym, sub);
          used.add(sub[0]);
        }
      }
      if (!sub) continue;
      setText(texts[k]!, sub[1]);
      for (let j = k + 1; j < Math.min(k + 5, texts.length); j++) {
        const t = val(texts[j]!);
        if (LABELS[t]) break;
        if (IDX_TEXT.test(t)) setText(texts[j]!, t === "IDX" ? sub[3] : sub[2]);
        else if (/^IDX · /.test(t)) setText(texts[j]!, t.replace(/^IDX/, sub[3]));
      }
      sym = sub[0];
      swapped = true;
    }
    const q = sym ? quotes.get(sym) : undefined;
    if (!sym || !q) continue;
    let price = -1;
    let abs = -1;
    let pct = -1;
    for (let j = k + 1; j < Math.min(k + 6, texts.length); j++) {
      const t = val(texts[j]!);
      const other = LABELS[t];
      if (other && other !== sym) break;
      // Urutan desain bisa harga → (selisih) → persen, atau persen → harga (kartu indeks).
      if (price < 0 && PRICE.test(t)) {
        price = j;
        if (pct >= 0) break;
      } else if (price >= 0 && abs < 0 && ABS.test(t)) abs = j;
      else if (pct < 0 && (PCT.test(t) || COMBO.test(t))) {
        pct = j;
        if (price >= 0) break;
      }
    }
    if (price < 0 || pct < 0) {
      // Pengganti contoh IDX yang tidak bisa diikat: jangan tampilkan angka contoh di bawah label baru.
      if (swapped)
        for (let j = k + 1; j < Math.min(k + 6, texts.length); j++) {
          const t = val(texts[j]!);
          if (LABELS[t]) break;
          if (PRICE.test(t) || PCT.test(t) || COMBO.test(t) || ABS.test(t)) setText(texts[j]!, "—");
        }
      continue;
    }
    const up = q.change_percent >= 0;
    const ps = val(texts[price]!);
    // Pengganti contoh IDX dalam dolar: awalan "Rp" desain menjadi "$".
    setText(texts[price]!, fmtPrice(swapped ? ps.replace(/^Rp ?/, "$") : ps, q.price));
    if (abs >= 0) {
      setText(texts[abs]!, fmtAbs(val(texts[abs]!), q.change, ps, q.price));
      const ot = openTag(texts[abs]!);
      if (ot >= 0) parts[ot] = recolor(parts[ot]!, up);
    }
    const pt = val(texts[pct]!);
    if (COMBO.test(pt)) {
      // "▲ +60,72 (+0,84%) hari ini": selisih & persen nyata, akhiran desain dipertahankan.
      const tail = / \(([+−-]?\d+(?:,\d+)?%)\)(\s.*)?$/.exec(pt)?.[2] ?? "";
      const absT = pt.replace(/^(▲|▼)?\s?/, "").split(" (")[0]!;
      setText(texts[pct]!, `${up ? "▲" : "▼"} ${fmtAbs(absT.startsWith("+") || absT.startsWith("−") || absT.startsWith("-") ? absT : `+${absT}`, q.change, ps, q.price)} (${fmtPct("+0,00%", q.change_percent)})${tail}`);
    } else setText(texts[pct]!, fmtPct(pt, q.change_percent));
    const ot = openTag(texts[pct]!);
    if (ot >= 0) parts[ot] = recolor(parts[ot]!, up);
    // "Kemarin" + harga → penutupan sebelumnya.
    for (let j = Math.max(pct, price) + 1; j < Math.min(Math.max(pct, price) + 4, texts.length); j++) {
      if (val(texts[j]!) === "Kemarin" && j + 1 < texts.length && PRICE.test(val(texts[j + 1]!))) {
        setText(texts[j + 1]!, fmtPrice(swapped ? val(texts[j + 1]!).replace(/^Rp ?/, "$") : val(texts[j + 1]!), q.previous_close));
        break;
      }
    }
    k = Math.max(pct, price);
  }
  return parts.join("");
}

// ---------------------------------------------------------------------------
// Detail market: harga utama, OHLC, MA, RSI, dan grafik candlestick dari data nyata.
// ---------------------------------------------------------------------------
function sma(c: Candle[], n: number): (number | null)[] {
  return c.map((_, i) => (i + 1 < n ? null : c.slice(i + 1 - n, i + 1).reduce((s, x) => s + x.c, 0) / n));
}

function rsi(c: Candle[], n = 14): (number | null)[] {
  const out: (number | null)[] = c.map(() => null);
  let g = 0;
  let l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i]!.c - c[i - 1]!.c;
    if (i <= n) {
      g += Math.max(d, 0);
      l += Math.max(-d, 0);
      if (i === n) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    } else {
      g = (g * (n - 1) + Math.max(d, 0)) / n;
      l = (l * (n - 1) + Math.max(-d, 0)) / n;
      out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const fx = (v: number) => v.toFixed(1);

interface ChartCfg {
  w: number; // lebar kanvas
  h: number;
  plotW: number; // lebar area candle (sumbu harga di kanan)
  top: number;
  bottom: number; // batas bawah area harga
  volBase: number;
  volH: number;
  labelY: number;
  axisX: number;
  font: number;
  ma: [number, string][];
  rsi?: { top: number; h: number };
  bodyRx: number;
  aria: string;
}

const APP: ChartCfg = { w: 350, h: 302, plotW: 300, top: 8, bottom: 222, volBase: 282, volH: 42, labelY: 295, axisX: 306, font: 9.5, ma: [[9, "#F59E0B"], [21, "#7C3AED"]], bodyRx: 1.2, aria: "" };
const WEB: ChartCfg = { w: 1020, h: 448, plotW: 954, top: 12, bottom: 296, volBase: 340, volH: 52, labelY: 440, axisX: 962, font: 11, ma: [[9, "#F59E0B"], [21, "#7C3AED"], [50, "#2F74EB"]], rsi: { top: 350, h: 68 }, bodyRx: 0, aria: "" };

export function candleSvg(kind: "app" | "web", candles: Candle[], label: string, dec: number): string {
  const cfg = kind === "app" ? APP : WEB;
  const c = candles.slice(kind === "app" ? -42 : -100);
  if (c.length < 5) return "";
  const lo = Math.min(...c.map((x) => x.l));
  const hi = Math.max(...c.map((x) => x.h));
  const pad = (hi - lo) * 0.06 || hi * 0.01;
  const min = lo - pad;
  const max = hi + pad;
  const y = (v: number) => cfg.top + ((max - v) / (max - min)) * (cfg.bottom - cfg.top);
  const step = cfg.plotW / c.length;
  const bw = Math.max(1.5, step * 0.62);
  const xc = (i: number) => i * step + step / 2;
  const f = nf(dec);
  const out: string[] = [];
  out.push(`<svg viewBox="0 0 ${cfg.w} ${cfg.h}" ${kind === "app" ? 'style="width: 100%; height: 302px; display: block"' : `width="${cfg.w}" height="${cfg.h}" style="display: block"`} role="img" aria-label="Grafik candlestick ${esc(label)} harian dengan volume dan moving average">`);
  // Grid & label harga.
  for (let g = 0; g <= 4; g++) {
    const v = min + ((max - min) * (g + 0.5)) / 5;
    const yy = y(v);
    out.push(`<line x1="0" x2="${cfg.plotW}" y1="${fx(yy)}" y2="${fx(yy)}" stroke="#EEF2F7"/><text x="${cfg.axisX}" y="${fx(yy + cfg.font / 2.7)}" font-size="${cfg.font}" font-family="Roboto Mono, monospace" fill="#8794A8">${f.format(v)}</text>`);
  }
  // Volume.
  const vmax = Math.max(...c.map((x) => x.v)) || 0;
  if (vmax > 0) {
    c.forEach((k, i) => {
      const hh = (k.v / vmax) * cfg.volH;
      out.push(`<rect x="${fx(xc(i) - bw / 2)}" y="${fx(cfg.volBase - hh)}" width="${fx(bw)}" height="${fx(hh)}" rx="1" fill="${k.c >= k.o ? "#16A34A" : "#E5484D"}" opacity=".25"/>`);
    });
  }
  // Moving average.
  for (const [n, color] of cfg.ma) {
    const m = sma(c, n);
    const pts = m.map((v, i) => (v === null ? null : `${fx(xc(i))},${fx(y(v))}`)).filter(Boolean);
    if (pts.length > 1) out.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" opacity=".9"/>`);
  }
  // Candle.
  c.forEach((k, i) => {
    const col = k.c >= k.o ? "#16A34A" : "#E5484D";
    const top = y(Math.max(k.o, k.c));
    const bh = Math.max(1, y(Math.min(k.o, k.c)) - top);
    out.push(`<line x1="${fx(xc(i))}" x2="${fx(xc(i))}" y1="${fx(y(k.h))}" y2="${fx(y(k.l))}" stroke="${col}" stroke-width="1.1"/><rect x="${fx(xc(i) - bw / 2)}" y="${fx(top)}" width="${fx(bw)}" height="${fx(bh)}"${cfg.bodyRx ? ` rx="${cfg.bodyRx}"` : ""} fill="${col}"/>`);
  });
  // Harga terakhir.
  const last = c[c.length - 1]!;
  const lcol = last.c >= c[c.length - 2]!.c ? "#16A34A" : "#E5484D";
  const ly = y(last.c);
  const boxW = kind === "app" ? 48 : 62;
  out.push(`<line x1="0" x2="${cfg.plotW}" y1="${fx(ly)}" y2="${fx(ly)}" stroke="${lcol}" stroke-dasharray="2 3"/><rect x="${cfg.axisX - 4}" y="${fx(ly - 10)}" width="${boxW}" height="20" rx="4" fill="${lcol}"/><text x="${cfg.axisX}" y="${fx(ly + cfg.font / 2.7)}" font-size="${cfg.font}" font-weight="700" font-family="Roboto Mono, monospace" fill="#FFFFFF">${f.format(last.c)}</text>`);
  // Label waktu.
  const date = (t: string) => {
    const d = new Date(t);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  };
  const ticks = kind === "app" ? [0, Math.floor(c.length / 2), c.length - 1] : [0, 0.25, 0.5, 0.75, 1].map((p) => Math.min(c.length - 1, Math.round(p * (c.length - 1))));
  ticks.forEach((i, n) => {
    const anchor = n === 0 ? "start" : n === ticks.length - 1 ? "end" : "middle";
    const xx = n === 0 ? 0 : n === ticks.length - 1 ? cfg.plotW : xc(i);
    out.push(`<text x="${fx(xx)}" y="${cfg.labelY}" text-anchor="${anchor}" font-size="${cfg.font}" fill="#8794A8">${date(c[i]!.t)}</text>`);
  });
  // Panel RSI (web).
  if (cfg.rsi) {
    const r = rsi(c);
    const ry = (v: number) => cfg.rsi!.top + ((100 - v) / 100) * cfg.rsi!.h;
    out.push(`<line x1="0" x2="${cfg.w}" y1="344" y2="344" stroke="#E3EAF4"/><rect x="0" y="${fx(ry(70))}" width="${cfg.plotW}" height="${fx(ry(30) - ry(70))}" fill="#7C3AED" opacity=".05"/><line x1="0" x2="${cfg.plotW}" y1="${fx(ry(70))}" y2="${fx(ry(70))}" stroke="#C4B5FD" stroke-dasharray="3 3"/><line x1="0" x2="${cfg.plotW}" y1="${fx(ry(30))}" y2="${fx(ry(30))}" stroke="#C4B5FD" stroke-dasharray="3 3"/>`);
    const pts = r.map((v, i) => (v === null ? null : `${fx(xc(i))},${fx(ry(v))}`)).filter(Boolean);
    if (pts.length > 1) out.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="#7C3AED" stroke-width="1.4"/>`);
    const lr = r[r.length - 1];
    if (lr != null) out.push(`<rect x="${cfg.axisX - 6}" y="${fx(ry(lr) - 9)}" width="62" height="18" rx="4" fill="#7C3AED"/><text x="${cfg.axisX}" y="${fx(ry(lr) + 4)}" font-size="11" font-weight="700" font-family="Roboto Mono, monospace" fill="#FFFFFF">${nf(2).format(lr)}</text>`);
  }
  out.push("</svg>");
  return out.join("");
}

function compactVol(v: number): string {
  if (v >= 1e9) return `${nf(1).format(v / 1e9)} M`;
  if (v >= 1e6) return `${nf(1).format(v / 1e6)} jt`;
  if (v >= 1e3) return `${nf(1).format(v / 1e3)} rb`;
  return nf(0).format(v);
}

function asOfText(inst: Instrument): string {
  const live = inst.asset_class === "crypto" ? "Pasar 24 jam" : "Live";
  const t = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date())
    .replace(".", ":");
  return `${live} · ${t} WIB`;
}

/** Halaman detail market (web & app) untuk instrumen dengan data live. */
export function bindMarketDetail(html: string, kind: "web" | "app", inst: Instrument, q: Quote, candles: Candle[]): string {
  let h = html;
  const up = q.change >= 0;
  const dec = q.price < 10 ? 4 : q.price < 1000 ? 2 : 0;
  const f = nf(dec);
  const last = candles[candles.length - 1];
  const pctTxt = `${up ? "▲ +" : "▼ −"}${f.format(Math.abs(q.change))} · ${up ? "+" : "−"}${nf(2).format(Math.abs(q.change_percent))}%`;

  // Grafik.
  const svgRe = kind === "app" ? /<svg viewBox="0 0 350 302"[\s\S]*?<\/svg>/ : /<svg viewBox="0 0 1020 448"[\s\S]*?<\/svg>/;
  const chart = candleSvg(kind, candles, inst.symbol, dec);
  if (chart) h = h.replace(svgRe, chart);

  // OHLC & indikator di legenda grafik.
  if (last) {
    const ohlc = { O: last.o, H: last.h, L: last.l, C: last.c };
    const col = last.c >= last.o ? "#15803D" : "#E5484D";
    for (const [k, v] of Object.entries(ohlc)) {
      h = h.replace(new RegExp(`(<span>${k}<span style="[^"]*color: )#[0-9A-F]{6}("> )[\\d.,]+(</span>)`), `$1${col}$2${f.format(v)}$3`);
    }
    const ma = (n: number) => {
      const s = sma(candles, n);
      return s[s.length - 1];
    };
    for (const n of [9, 21, 50]) {
      const v = ma(n);
      if (v != null) h = h.replace(new RegExp(`>MA ${n} · [\\d.,]+<`, "g"), `>MA ${n} · ${f.format(v)}<`);
    }
    if (last.v > 0) h = h.replace(/(>Vol <span[^>]*>|>Vol )86,2 jt</g, `$1${compactVol(last.v)}<`);
    const r = rsi(candles);
    const lr = r[r.length - 1];
    if (lr != null) h = h.replace(/(RSI 14 close <span[^>]*>)[\d,]+(<\/span>)/, `$1${nf(2).format(lr)}$2`);
  }

  if (kind === "app") {
    h = h.replace(/<span (style="font-family: 'Roboto Mono', monospace; font-size: 34px[^"]*">)[\d.,]+(<\/span>)/, `<span data-live="price" $1${f.format(q.price)}$2`);
    h = h.replace(/<span style="([^"]*)">▲ \+112 · \+1,12%<\/span>/, (_m, st: string) => `<span data-live-chg="arrow" data-live-up="${up ? 1 : 0}" style="${recolor(st, up)}">${pctTxt}</span>`);
    h = h.replace(/(<span style="width: 7px; height: 7px; border-radius: 999px; background: )#9AA6B8("><\/span>)Pasar tutup/, `$1#16A34A$2${inst.asset_class === "crypto" ? "Pasar 24 jam" : "Live"}`);
    h = h.replace(/>28 Okt · 16:00 WIB</, `>${esc(asOfText(inst).split(" · ").slice(1).join(" · "))}<`);
    h = h.replace(/(<strong style="color: #0B0B0F; font-weight: 700">)[^<]* · 1D · IDX(<\/strong>)/, `$1${esc(inst.symbol)} · 1D · ${esc(inst.exchange)}$2`);
    h = h.split("Bank Central Asia · IDX").join(`${esc(inst.name)} · ${esc(inst.exchange)}`);
  } else {
    h = h.replace(/(<span[^>]*>)10\.125(<\/span><span[^>]*>) IDR(<\/span>)/, (_m, a: string, b: string, c: string) => `${a.replace("<span", '<span data-live="price"')}${f.format(q.price)}${b} ${esc(inst.currency)}${c}`);
    h = h.replace(/(<div[^>]*>)\+112 · \+1,12%(<span[^>]*>)Pasar tutup · 28 Okt 16:00 WIB/, (_m, d: string, s: string) => `${recolor(d, up).replace("<div", `<div data-live-chg="" data-live-up="${up ? 1 : 0}"`)}${pctTxt.replace(/^[▲▼] /, "")}${s}${esc(asOfText(inst))}`);
    h = h.replace(/(Bank Central Asia Tbk|[^<>]+) · \{\{ tfLbl \}\} · IDX/, `${esc(inst.name)} · {{ tfLbl }} · ${esc(inst.exchange)}`);
    // Ringkasan samping: rentang hari ini & volume (crypto/forex dari penyedia tidak punya volume).
    h = h.replace(/>9\.990 – 10\.150</, `>${f.format(q.low)} – ${f.format(q.high)}<`);
    if (q.week52_high > 0) h = h.replace(/(>Rentang 52 minggu<\/span><span[^>]*>)[^<]+</, `$1${f.format(q.week52_low)} – ${f.format(q.week52_high)}<`);
    h = h.replace(/(>Volume<\/span><span[^>]*>)86,2 jt</, `$1${q.volume > 0 ? compactVol(q.volume) : "—"}<`);
    h = h.replace(/(>Rata-rata vol \(30H\)<\/span><span[^>]*>)74,9 jt</, `$1${candles.some((x) => x.v > 0) ? compactVol(candles.slice(-30).reduce((a, x) => a + x.v, 0) / Math.min(30, candles.length)) : "—"}<`);
  }
  return h;
}

/** Simbol TradingView untuk tiap instrumen (data grafik real-time dari widget resmi TradingView). */
export const TV_SYMBOL: Record<string, string> = {
  BBCA: "IDX:BBCA", BBRI: "IDX:BBRI", BMRI: "IDX:BMRI", TLKM: "IDX:TLKM", ASII: "IDX:ASII", GOTO: "IDX:GOTO",
  IHSG: "IDX:COMPOSITE", LQ45: "IDX:LQ45",
  EURUSD: "FX:EURUSD", GBPUSD: "FX:GBPUSD", USDJPY: "FX:USDJPY", AUDUSD: "FX:AUDUSD",
  BTCUSD: "BINANCE:BTCUSDT", ETHUSD: "BINANCE:ETHUSDT", XAUUSD: "OANDA:XAUUSD", USDIDR: "FX_IDC:USDIDR",
  SOLUSD: "BINANCE:SOLUSDT", BNBUSD: "BINANCE:BNBUSDT", XRPUSD: "BINANCE:XRPUSDT", DOGEUSD: "BINANCE:DOGEUSDT", EURIDR: "FX_IDC:EURIDR", SGDIDR: "FX_IDC:SGDIDR",
};

/** Simbol TradingView untuk instrumen di luar daftar: saham AS (NASDAQ/NYSE) dan forex. */
export function tvSymbolFor(i: Instrument): string | undefined {
  if (i.asset_class === "equity" && /^(NASDAQ|NYSE|AMEX)$/.test(i.exchange)) return `${i.exchange}:${i.symbol}`;
  if (i.asset_class === "forex" && i.symbol.length === 6) return `FX:${i.symbol}`;
  return undefined;
}

/** Simbol tambahan untuk ruang kerja grafik desktop (komoditas & indeks yang belum ada di TV_SYMBOL). */
const TV_EXTRA: Record<string, string> = {
  XAGUSD: "OANDA:XAGUSD", XBRUSD: "TVC:UKOIL", WTIUSD: "TVC:USOIL", NI1: "LME:NI1!",
  SPX: "SP:SPX", NDX: "NASDAQ:NDX", DJI: "DJ:DJI",
};

/** Simbol widget TradingView untuk Detail Market desktop; selalu ada (cadangan: kode bursa atau simbol apa adanya). */
export function deskTvSymbol(i: Instrument): string {
  const s = i.symbol.toUpperCase();
  const known = TV_SYMBOL[s] ?? TV_EXTRA[s] ?? tvSymbolFor(i);
  if (known) return known;
  if (i.exchange === "IDX") return `IDX:${s}`;
  if (i.asset_class === "crypto") return `BINANCE:${s.replace(/USD$/, "USDT")}`;
  return s;
}

/**
 * Area grafik Detail Market menjadi wadah widget TradingView (Advanced Real-Time Chart).
 * Grafik SVG tetap ada sebagai cadangan sampai widget selesai dimuat.
 */
export function bindTradingView(html: string, kind: "web" | "app", tvSymbol: string): string {
  let h = html;
  const svgRe = kind === "app" ? /<svg viewBox="0 0 350 302"[\s\S]*?<\/svg>/ : /<svg viewBox="0 0 1020 448"[\s\S]*?<\/svg>/;
  const style = kind === "app" ? "position: relative; height: 302px" : "position: absolute; inset: 0";
  // Di ponsel grafik dibuat bersih: tanpa indikator (RSI, MA) dan tanpa volume.
  const lite = kind === "app" ? ' data-tv-lite="1"' : "";
  // Web: widget memakai toolbar asli TradingView (alat gambar, indikator, jenis grafik, interval,
  // rentang, kamera) karena iframe-nya tidak bisa dikendalikan tombol desain.
  const tools = kind === "web" ? ' data-tv-tools="1"' : "";
  h = h.replace(svgRe, (svg) => `<div data-tv="${esc(tvSymbol)}" data-tv-interval="D"${lite}${tools} data-dc-keep style="${style}">${svg}</div>`);
  if (kind === "web") {
    h = h.replace('<div style="position: absolute; left: 12px; top: 10px; display: flex; flex-direction: column;', '<div data-tv-overlay style="position: absolute; left: 12px; top: 10px; display: flex; flex-direction: column;');
    h = h.replace('<div style="position: absolute; left: 12px; top: 352px;', '<div data-tv-overlay style="position: absolute; left: 12px; top: 352px;');
    h = hideDuplicateChartTools(h);
  } else {
    h = h.replace('<div style="padding: 12px 12px 0">', '<div data-tv-overlay style="padding: 12px 12px 0">');
  }
  return h;
}

const TV_DUP = new Set(["Bandingkan simbol", "Jenis grafik", "Indikator", "Template", "Replay", "Urungkan", "Ulangi", "Simpan layout", "Pengaturan grafik", "Ambil gambar grafik", "1m", "5m", "15m", "30m", "1J", "4J", "1D", "1W", "1M", "1H", "5H", "1B", "3B", "6B", "YTD", "1T", "5T", "Semua"]);

/**
 * Mode widget TradingView (web): sembunyikan tombol desain yang fungsinya sudah ada di toolbar
 * widget (alat gambar kiri, jenis grafik, indikator, interval, rentang, kamera), dan lebarkan grafik
 * menutup kolom alat gambar. Alert, Layar penuh, Bagikan, dan watchlist tetap dari desain.
 */
export function hideDuplicateChartTools(html: string): string {
  let h = html.replace(/<nav aria-label="Alat gambar" style="([^"]*)"/, '<nav aria-label="Alat gambar" hidden style="$1; display: none"');
  h = h.replace("grid-template-columns: 52px 1020px 1fr 48px", "grid-template-columns: 0 1072px 1fr 48px");
  h = h.replace(/<button\b([^>]*)>([\s\S]*?)<\/button>/g, (m, attrs: string, inner: string) => {
    if (/<button\b/.test(inner)) return m;
    const aria = /aria-label="([^"]*)"/.exec(attrs)?.[1];
    const text = inner.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    const name = aria ?? text;
    if (!TV_DUP.has(name) && !/^Layout /.test(name)) return m;
    // Tab panel kanan & tombol lain dengan teks sama tidak berada di toolbar grafik — cukup cek data-tf/data-range/aria.
    if (!aria && !/data-tf=|data-range=/.test(attrs) && !["Indikator", "Replay"].includes(text) && !/^Layout /.test(text)) return m;
    return m.replace(/style="([^"]*)"/, (_s, st: string) => `style="${st}; display: none"`);
  });
  return h;
}

/** Pasangan Binance untuk kripto (data real-time per transaksi); instrumen lain memakai API OceanPedia. */
export const BINANCE_PAIR: Record<string, string> = { BTCUSD: "BTCUSDT", ETHUSD: "ETHUSDT", SOLUSD: "SOLUSDT", BNBUSD: "BNBUSDT", XRPUSD: "XRPUSDT", DOGEUSD: "DOGEUSDT" };
/** Instrumen yang grafiknya digambar dengan Lightweight Charts (data nyata tersedia). */
export const LIVE_CHART = new Set(["BTCUSD", "ETHUSD", "SOLUSD", "BNBUSD", "XRPUSD", "DOGEUSD", "XAUUSD", "USDIDR", "EURIDR", "SGDIDR"]);

/**
 * Area grafik Detail Market menjadi wadah Lightweight Charts (enhancer "lwchart").
 * Grafik SVG (data harian nyata) tetap tampil sampai grafik interaktif siap; legenda desain
 * (O/H/L/C, MA, Vol, RSI) diberi penanda agar nilainya diperbarui langsung.
 */
export function bindLiveChart(html: string, kind: "web" | "app", inst: Instrument, q: Quote | null): string {
  let h = html;
  const svgRe = kind === "app" ? /<svg viewBox="0 0 350 302"[\s\S]*?<\/svg>/ : /<svg viewBox="0 0 1020 448"[\s\S]*?<\/svg>/;
  const style = kind === "app" ? "position: relative; height: 302px" : "position: absolute; inset: 0";
  const price = q?.price ?? 0;
  const dec = price === 0 ? 2 : price < 10 ? 4 : price < 1000 ? 2 : 0;
  const attrs = [
    `data-lw="${esc(inst.symbol)}"`,
    BINANCE_PAIR[inst.symbol] ? `data-lw-binance="${BINANCE_PAIR[inst.symbol]}"` : "",
    kind === "app" ? 'data-lw-lite="1"' : "",
    `data-lw-dec="${dec}"`,
    q?.previous_close ? `data-lw-prev="${q.previous_close}"` : "",
    `data-lw-exch="${esc(inst.exchange)}"`,
  ].filter(Boolean).join(" ");
  h = h.replace(svgRe, (svg) => `<div ${attrs} data-dc-keep style="${style}">${svg}</div>`);
  // Penanda legenda.
  h = h.replace(/<span>([OHLC])<span style="/g, '<span>$1<span data-lg="$1" style="');
  h = h.replace(/<span style="([^"]*)">MA (\d+) · /g, '<span data-lg="ma$2" style="$1">MA $2 · ');
  h = h.replace(/<span>Vol <span style="/, '<span>Vol <span data-lg="v" style="');
  h = h.replace(/<span style="color: #5F6B7D">Vol [^<]*<\/span>/, (m) => m.replace("<span ", '<span data-lg="vol" '));
  h = h.replace(/RSI 14 close <span style="/, 'RSI 14 close <span data-lg="rsi" style="');
  h = h.replace(/<span style="(color: #(?:15803D|DC2626|E5484D); font-weight: 500)">([+−-][^<]*\([^<]*%\))<\/span>/, '<span data-lg="chg" style="$1">$2</span>');
  if (kind === "app") h = h.replace(/<strong style="color: #0B0B0F; font-weight: 700">([^<]* · 1D · [^<]*)<\/strong>/, '<strong data-lg="title" style="color: #0B0B0F; font-weight: 700">$1</strong>');
  return h;
}

const TV_LINK = '<a href="https://www.tradingview.com/" target="_blank" rel="noopener" style="color: inherit; text-decoration: underline">';

/** Keterangan sumber data di footer: Binance (kripto) & Twelve Data, plus atribusi TradingView untuk grafik. */
export function bindDataCredits(html: string): string {
  return html
    .split("Data harga oleh Twelve Data, dapat tertunda hingga 15 menit.")
    .join(`Data harga oleh Binance (kripto, real-time) &amp; Twelve Data, dapat tertunda hingga 15 menit. Grafik oleh ${TV_LINK}TradingView</a>.`)
    .split("Data harga Twelve Data, dapat tertunda hingga 15 menit. Grafik TradingView Lightweight Charts™.")
    .join(`Data harga Binance (kripto, real-time) &amp; Twelve Data, dapat tertunda hingga 15 menit. Grafik ${TV_LINK}TradingView Lightweight Charts™</a>.`)
    .split("Data harga Twelve Data (dapat tertunda 15 menit) · grafik TradingView Lightweight Charts™.")
    .join(`Data harga Binance &amp; Twelve Data (dapat tertunda 15 menit) · grafik ${TV_LINK}TradingView Lightweight Charts™</a>.`)
    .split("Data harga dari Twelve Data,")
    .join("Data harga dari Binance &amp; Twelve Data,")
    .split("pihak ketiga (Twelve Data)")
    .join("pihak ketiga (Binance dan Twelve Data)");
}

/** Tabel kripto di halaman Market: kolom kapitalisasi contoh diganti volume 24 jam nyata (Binance). */
export function bindCryptoVolume(html: string, quotes: Map<string, Quote>): string {
  if (!html.includes("$1,35 T")) return html;
  const usd = (sym: string) => {
    const q = quotes.get(sym);
    if (!q || !q.volume) return "—";
    const v = q.volume * q.price;
    const f = nf(2);
    return v >= 1e12 ? `$${f.format(v / 1e12)} T` : v >= 1e9 ? `$${f.format(v / 1e9)} M` : v >= 1e6 ? `$${f.format(v / 1e6)} jt` : `$${f.format(v)}`;
  };
  return html
    .replace(">KAP. PASAR<", ">VOL. 24 JAM<")
    .replace(">$1,35 T<", `>${usd("BTCUSD")}<`)
    .replace(">$421 M<", `>${usd("ETHUSD")}<`)
    .replace(">$78 M<", `>${usd("SOLUSD")}<`);
}

// ======================================================================= Market aplikasi (app-08): tab kelas aset
const TAB_CLASS: Instrument["asset_class"][][] = [["equity", "index"], ["crypto"], ["forex"], ["commodity"]];
/** Label lencana: BTCUSD → BTC, XAUUSD → XAU, USDIDR → USD/IDR, saham tetap. */
function badgeLabel(i: Instrument): string {
  if (i.asset_class === "forex" && i.symbol.length === 6) return `${i.symbol.slice(0, 3)}/${i.symbol.slice(3)}`;
  if (i.asset_class === "crypto" || i.asset_class === "commodity") return i.symbol.replace(/(USDT|USD|IDR)$/, "") || i.symbol;
  return i.symbol;
}
/** Volume ringkas: 1.234 · 12,3 rb · 4,5 jt · 1,2 M · 3,4 T. */
export function volShort(v: number): string {
  const f = (x: number) => nf(x >= 100 ? 0 : 1).format(x);
  if (v >= 1e12) return `${f(v / 1e12)} T`;
  if (v >= 1e9) return `${f(v / 1e9)} M`;
  if (v >= 1e6) return `${f(v / 1e6)} jt`;
  if (v >= 1e4) return `${f(v / 1e3)} rb`;
  return nf(0).format(v);
}

/** Grafik area kecil dari harga penutupan (kartu ringkas Market). */
export function areaSpark(closes: number[], w: number, h: number): string {
  if (closes.length < 2) return `<svg width="${w}" height="${h}" aria-hidden="true"></svg>`;
  const min = Math.min(...closes), max = Math.max(...closes), span = max - min || 1;
  const xy = closes.map((c, i) => `${((i / (closes.length - 1)) * w).toFixed(1)},${(h - 2 - ((c - min) / span) * (h - 6)).toFixed(1)}`);
  const up = closes[closes.length - 1]! >= closes[0]!;
  const [line, fill] = up ? ["#16A34A", "#DCF5E4"] : ["#E5484D", "#FDE2E2"];
  const id = `g${Math.random().toString(36).slice(2, 8)}`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" style="display: block"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fill}"/><stop offset="1" stop-color="${fill}" stop-opacity="0"/></linearGradient></defs><polygon points="0,${h} ${xy.join(" ")} ${w},${h}" fill="url(#${id})"/><polyline points="${xy.join(" ")}" fill="none" stroke="${line}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

const UP_C = "#15803D", DOWN_C = "#DC2626";
const priceText = (i: Instrument, q: Quote) => (i.asset_class === "equity" && i.currency === "IDR" ? new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(q.price) : fmtPrice("1.234,56", q.price));

/** Kartu horizontal ala "Hot": simbol, harga, perubahan %, dan grafik area mini. */
export function marketCards(instruments: Instrument[], quotes: Map<string, Quote>, sparks: Map<string, number[]>): string {
  const cards = instruments
    .filter((i) => quotes.has(i.symbol))
    .map((i) => {
      const q = quotes.get(i.symbol)!;
      const up = (q.change_percent ?? 0) >= 0;
      const label = badgeLabel(i);
      return `<a href="/market/${encodeURIComponent(i.symbol)}" style="flex: none; width: 168px; box-sizing: border-box; padding: 12px 14px; border-radius: 18px; background: #F6F8FC; display: flex; flex-direction: column; gap: 8px; color: #0B0B0F"><span style="display: flex; align-items: center; gap: 8px"><span style="flex: none; width: 24px; height: 24px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 7px; font-weight: 700">${esc(label)}</span><strong style="font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(displayName(i))}</strong></span><span style="font-family: 'Roboto Mono', monospace; font-size: 16px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(priceText(i, q))}</span><span style="display: flex; align-items: flex-end; justify-content: space-between; gap: 6px"><span style="font-size: 12px; font-weight: 500; white-space: nowrap; color: ${up ? UP_C : DOWN_C}">${esc(fmtPct("+0,00%", q.change_percent ?? 0))}</span><span style="flex: none">${areaSpark(sparks.get(i.symbol) ?? [], 72, 28)}</span></span></a>`;
    })
    .join("");
  if (!cards) return "";
  return `<div data-mk-cards class="ob-scroll" style="display: flex; gap: 10px; overflow-x: auto; margin: 12px -20px 0; padding: 0 20px">${cards}</div>`;
}

function displayName(i: Instrument): string {
  if (i.asset_class === "crypto" && /USD$/.test(i.symbol)) return `${i.symbol.replace(/USD$/, "")}/USDT`;
  return i.symbol;
}

/**
 * Daftar Market aplikasi: semua instrumen dengan harga nyata, dikelompokkan per tab
 * (Saham AS · Crypto · Forex · Komoditas) dan diurutkan (top gainer/loser/teraktif) oleh enhancer "mkt".
 * Baris: simbol + perubahan (% dan nilai) · kotak harga · kotak volume.
 */
export function bindMarketApp(
  html: string,
  instruments: Instrument[],
  quotes: Map<string, Quote>,
  extra: { cards?: string; today?: { total: number; high: number } | null } = {},
): string {
  const rowStart = '<a href="/market/BBCA" style="display: flex; align-items: center; gap: 12px; min-height: 64px';
  const first = html.indexOf(rowStart);
  const allLink = html.indexOf('<a href="/cari" style="display: flex; justify-content: center; padding: 12px 0;', first);
  if (first < 0 || allLink < 0) return html;
  const rows = instruments
    .map((i) => {
      const q = quotes.get(i.symbol);
      const cls = TAB_CLASS.findIndex((c) => c.includes(i.asset_class));
      const chg = q?.change_percent ?? 0;
      const up = chg >= 0;
      const label = badgeLabel(i);
      const color = !q ? "#5F6B7D" : up ? UP_C : DOWN_C;
      const sub = q ? `${up ? "▲" : "▼"} ${fmtPct("+0,00%", chg).replace(/^[+−-]/, "")} ${fmtAbs("+0", q.change ?? 0, "1.234,56", q.price)}` : "Belum ada harga";
      const priceBox = q
        ? `<span style="flex: none; width: 104px; box-sizing: border-box; padding: 9px 8px; border-radius: 10px; background: ${up ? "#E7F6EC" : "#FDECEC"}; color: ${up ? UP_C : DOWN_C}; font-family: 'Roboto Mono', monospace; font-size: 14px; font-weight: 500; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(priceText(i, q))}</span>`
        : `<span style="flex: none; width: 104px; box-sizing: border-box; padding: 9px 8px; border-radius: 10px; background: #F2F4F7; color: #8A94A6; font-size: 14px; text-align: center">—</span>`;
      const volBox = `<span style="flex: none; width: 64px; box-sizing: border-box; padding: 9px 4px; border-radius: 10px; background: #F2F4F7; color: #374151; font-family: 'Roboto Mono', monospace; font-size: 12px; text-align: center; white-space: nowrap">${q?.volume ? esc(volShort(q.volume)) : "—"}</span>`;
      return `<a href="/market/${encodeURIComponent(i.symbol)}" data-mk-row data-mk-cls="${cls}" data-mk-chg="${q ? chg : ""}" data-mk-vol="${q?.volume ?? 0}" style="display: ${cls === 0 ? "flex" : "none"}; align-items: center; gap: 8px; min-height: 60px; padding: 8px 0; color: #0B0B0F"><span style="flex: none; width: 32px; height: 32px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 8px; font-weight: 700">${esc(label)}</span><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><strong style="font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(displayName(i))}</strong><span style="font-size: 12px; font-weight: 500; color: ${color}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(sub)}</span></span>${priceBox}${volBox}</a>`;
    })
    .join("");
  const head = `<div aria-hidden="true" style="display: flex; align-items: center; gap: 8px; margin-top: 12px; padding: 0 0 6px; font-size: 12px; color: #8A94A6"><span style="flex: 1">Simbol</span><span style="flex: none; width: 104px; text-align: center">Harga</span><span style="flex: none; width: 64px; text-align: center">Volume</span></div>`;
  const list = `${head}<div data-mk-list style="display: flex; flex-direction: column">${rows || '<p style="margin: 16px 0; font-size: 14px; color: #5F6B7D">Data pasar belum tersedia.</p>'}</div>`;
  const link = html.slice(allLink, html.indexOf("</a>", allLink) + 4).replace('href="/cari"', 'href="/screener?urut=saham" data-mk-all');
  const end = html.indexOf("</a>", allLink) + 4;
  let h = html.slice(0, first) + list + link + html.slice(end);
  // Kartu ringkas di awal area gulir (di atas pilihan Top gainer/loser).
  if (extra.cards) h = h.replace(/(<div class="ob-scroll" style="position: absolute; top: 168px;[^"]*">)/, `$1${extra.cards}`);
  // Ringkasan kalender ekonomi hari ini dari data nyata.
  if (extra.today !== undefined) {
    const t = extra.today;
    const txt = !t || !t.total ? "Lihat jadwal rilis data ekonomi" : `${t.total} rilis hari ini${t.high ? ` · ${t.high} berdampak tinggi` : ""}`;
    h = h.replace(">5 rilis hari ini · 2 berdampak tinggi<", `>${esc(txt)}<`);
  }
  return h;
}

/**
 * Hapus strip header LIVE MARKET (marquee running text) dari board web.
 * Strip LIVE di board app (label "LIVE", bukan "LIVE MARKET") tidak disentuh.
 */
export function removeLiveMarketStrip(html: string): string {
  if (!html.includes("LIVE MARKET")) return html;
  // Desain mentah (.ob-marq) atau hasil bind lama (data-lm).
  return html.replace(
    /<div(?:\s+data-lm)?\s+style="height: 34px; display: flex; align-items: center; background: #F6F8FC">\s*<span style="flex: none;[\s\S]*?LIVE MARKET<\/span><div style="flex: 1[^"]*"[^>]*>[\s\S]*?<\/div><\/div><\/div>/g,
    "",
  );
}

/** Hapus strip harga berjalan "● LIVE" di header mode app (ponsel). */
export function removeAppLiveStrip(html: string): string {
  let h = html;
  for (let guard = 0; guard < 3; guard++) {
    const at = h.indexOf('aria-label="Harga pasar berjalan"');
    if (at < 0) break;
    const start = h.lastIndexOf("<div", at);
    if (start < 0) break;
    const gone = h.slice(start, closeOf(h, start));
    const tall = /margin-top: 12px; height: 36px/.test(gone.slice(0, 200));
    let rest = h.slice(start + gone.length);
    // Area gulir Beranda app diposisikan tepat di bawah strip (12px + 36px) → naikkan agar tidak ada celah.
    if (tall) rest = rest.replace(/(class="ob-scroll" style="position: absolute; top: )(\d+)px/, (_m, p1: string, n: string) => `${p1}${Math.max(0, Number(n) - 48)}px`);
    h = h.slice(0, start) + rest;
  }
  return h;
}

/** Alias: strip dihapus (bukan diikat). */
export function bindLiveMarket(html: string): string {
  return removeLiveMarketStrip(html);
}

// ======================================================================= Market web: tab kelas aset
/** Tab Market web: kunci URL (?kelas=), label, kelas aset. */
export const WEB_TABS: [string, string, Instrument["asset_class"][]][] = [
  ["saham", "Saham AS", ["equity"]],
  ["crypto", "Crypto", ["crypto"]],
  ["forex", "Forex", ["forex"]],
  ["komoditas", "Komoditas", ["commodity"]],
  ["indeks", "Indeks global", ["index"]],
];
const WEB_FIRST = ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "META", "BTCUSD", "ETHUSD", "SOLUSD", "BNBUSD", "XRPUSD", "DOGEUSD", "USDIDR", "EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "EURIDR", "SGDIDR", "XAUUSD", "XBRUSD", "WTIUSD", "XAGUSD", "NI1"];

/** Instrumen satu tab yang punya harga, urutan unggulan dulu. */
export function marketWebList(instruments: Instrument[], quotes: Map<string, Quote>, tab: string): Instrument[] {
  return pricedOf(instruments, quotes, WEB_TABS.find(([k]) => k === tab)?.[2] ?? []);
}
function pricedOf(instruments: Instrument[], quotes: Map<string, Quote>, cls: Instrument["asset_class"][]): Instrument[] {
  const rank = (s: string) => (WEB_FIRST.includes(s) ? WEB_FIRST.indexOf(s) : WEB_FIRST.length);
  return instruments.filter((i) => cls.includes(i.asset_class) && quotes.has(i.symbol)).sort((a, b) => rank(a.symbol) - rank(b.symbol) || a.symbol.localeCompare(b.symbol));
}

const webPrice = (v: number) => nf(Math.abs(v) < 10 ? 4 : Math.abs(v) < 1000 ? 2 : 0).format(v);
function linePoints(closes: number[], w: number, h: number): string {
  const min = Math.min(...closes), max = Math.max(...closes), span = max - min || 1;
  return closes.map((c, i) => `${((i / (closes.length - 1)) * w).toFixed(1)},${(h - 2 - ((c - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
}
function webSpark(closes: number[], w: number, h: number, area: boolean): string {
  if (closes.length < 2) return `<svg width="${w}" height="${h}" aria-hidden="true" style="flex: none; display: block"></svg>`;
  const up = closes[closes.length - 1]! >= closes[0]!;
  const pts = linePoints(closes, w, h);
  const fill = area ? `<polygon points="0,${h} ${pts} ${w},${h}" fill="${up ? "#E7F7EC" : "#FDECEC"}"/>` : "";
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" style="flex: none; display: block">${fill}<polyline points="${pts}" fill="none" stroke="${up ? "#16A34A" : "#E5484D"}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/** Ganti elemen seimbang yang diawali `start` (dicari mulai `from`); h tetap bila tidak ditemukan. */
function swapBlock(h: string, start: string, from: number, fn: (block: string) => string): string {
  const i = from < 0 ? -1 : h.indexOf(start, from);
  if (i < 0) return h;
  const end = closeOf(h, i);
  return h.slice(0, i) + fn(h.slice(i, end)) + h.slice(end);
}
const TABLIST = '<div role="tablist" class="ob-scroll" style="display: flex; gap: 8px; overflow-x: auto">';
const tabButtons = (block: string) => block.match(/<button[\s\S]*?<\/button>/g) ?? [];
const asTab = (btn: string, on: boolean, label: string, attrs: string) =>
  btn.replace(/aria-selected="(true|false)"/, `aria-selected="${on}"`).replace(/>[^<]*<\/button>$/, `>${esc(label)}</button>`).replace("<button ", `<button type="button" ${attrs} `);
const emptyNote = (text: string, extra = "") => `<p style="margin: 0; padding: 18px; border-radius: 20px; border: 1px solid #E3EAF4; font-size: 14px; color: #5F6B7D${extra}">${esc(text)}</p>`;

export interface MarketWebData {
  tab: string;
  /** Tab yang ditampilkan (punya data, ditambah tab terpilih). */
  tabs: string[];
  list: Instrument[];
  quotes: Map<string, Quote>;
  sparks: Map<string, number[]>;
}

/**
 * Market web: tab kelas aset (tautan ?kelas=) mengganti kartu ringkasan, grafik (Lightweight Charts,
 * enhancer "lwchart"), dan tabel Penggerak pasar (urutan gainer/loser/teraktif oleh enhancer "mktweb").
 */
export function bindMarketWeb(html: string, d: MarketWebData): string {
  let h = html;
  const top = h.indexOf(">Market</h1>");
  if (top < 0) return h;

  // Tab kelas aset → tautan.
  h = swapBlock(h, TABLIST, top, (block) => {
    const btns = tabButtons(block);
    const on = btns.find((b) => b.includes('aria-selected="true"')) ?? btns[0];
    const off = btns.find((b) => b.includes('aria-selected="false"')) ?? on;
    if (!on || !off) return block;
    const links = WEB_TABS.filter(([k]) => d.tabs.includes(k)).map(([k, label]) =>
      (k === d.tab ? on : off)
        .replace("<button ", `<a href="/market?kelas=${k}" data-keep-scroll `)
        .replace(/>[^<]*<\/button>$/, `>${esc(label)}</a>`)
        .replace(/aria-selected="(true|false)"/, `aria-selected="${k === d.tab}"`),
    );
    return TABLIST + links.join("") + "</div>";
  });

  // Kartu ringkasan: 4 instrumen pertama tab ini.
  const cardsAt = h.indexOf('<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px">', top);
  h = swapBlock(h, '<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px">', cardsAt, (block) => {
    const open = block.slice(0, block.indexOf(">") + 1);
    const cards = d.list.slice(0, 4).map((i) => {
      const q = d.quotes.get(i.symbol)!;
      const up = q.change_percent >= 0;
      return (
        `<a href="/market/${encodeURIComponent(i.symbol)}" style="padding: 16px; border-radius: 20px; border: 1px solid #E3EAF4; display: flex; flex-direction: column; gap: 8px; min-width: 0">` +
        `<span style="display: flex; justify-content: space-between; align-items: center; gap: 8px"><strong style="font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(badgeLabel(i))}</strong><span style="display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 500; color: ${up ? "#166534" : "#991B1B"}; background: ${up ? "#DCF5E4" : "#FDE2E2"}; padding: 4px 9px; border-radius: 999px; white-space: nowrap">${esc(fmtPct("▲ +0,00%", q.change_percent))}</span></span>` +
        `<span style="font-family: 'Roboto Mono', monospace; font-size: 20px; font-weight: 500; color: #0B0B0F">${esc(webPrice(q.price))}</span>` +
        `<span style="font-size: 12px; color: #5F6B7D; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(i.name)}</span>` +
        `${webSpark(d.sparks.get(i.symbol) ?? [], 190, 34, true).replace('width="190"', 'width="100%"')}</a>`
      );
    });
    return cards.length ? open + cards.join("") + "</div>" : emptyNote("Data harga untuk kategori ini belum tersedia.");
  });

  // Grafik: instrumen pertama tab ini, data nyata lewat Lightweight Charts.
  const chartAt = h.indexOf('<div style="border-radius: 22px; border: 1px solid #E3EAF4; padding: 18px; ">', top);
  h = swapBlock(h, '<div style="border-radius: 22px; border: 1px solid #E3EAF4; padding: 18px; ">', chartAt, (block) => {
    const inst = d.list[0];
    if (!inst) return emptyNote("Grafik akan tampil setelah data harga tersedia.");
    const q = d.quotes.get(inst.symbol);
    const price = q?.price ?? 0;
    const dec = price === 0 ? 2 : price < 10 ? 4 : price < 1000 ? 2 : 0;
    const lw = [
      `data-lw="${esc(inst.symbol)}"`,
      BINANCE_PAIR[inst.symbol] ? `data-lw-binance="${BINANCE_PAIR[inst.symbol]}"` : "",
      `data-lw-dec="${dec}"`,
      q?.previous_close ? `data-lw-prev="${q.previous_close}"` : "",
      `data-lw-exch="${esc(inst.exchange)}"`,
    ].filter(Boolean).join(" ");
    const TF: Record<string, string> = { "1J": 'data-tf="1J"', "1D": 'data-tf="1D"', "1W": 'data-tf="1W"', "1M": 'data-tf="1M"', "1T": 'data-range="12M"' };
    return block
      .replace(/(<span style="flex: none; width: 40px; height: 40px;[^"]*">)[^<]*(<\/span>)/, `$1${esc(badgeLabel(inst))}$2`)
      .replace(/(<strong style="font-size: 17px; font-weight: 700">)[^<]*(<\/strong>)/, `$1${esc(badgeLabel(inst))}$2`)
      .replace(/(<span style="font-size: 12px; color: #5F6B7D">)[^<]*· 1D · Supercharts(<\/span>)/, `$1${esc(`${inst.name} · ${inst.exchange}`)}$2`)
      .replace(TABLIST, TABLIST.replace("<div ", '<div data-mw-tabs aria-label="Timeframe grafik" '))
      .replace(/<button role="tab"([^>]*)>(1J|1D|1W|1M|1T)<\/button>/g, (_m, attrs: string, k: string) => `<button type="button" role="tab" ${TF[k]}${attrs}>${k}</button>`)
      .replace(/<svg viewBox="0 0 850 336"[\s\S]*?<\/svg>/, `<div ${lw} data-dc-keep style="position: relative; height: 336px"><span style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 13px; color: #8A94A6">Memuat grafik ${esc(badgeLabel(inst))}…</span></div>`);
  });

  // Penggerak pasar: urutan gainer/loser/teraktif; "Asing net buy" khusus bursa IDX → dihapus.
  const movAt = h.indexOf("Penggerak pasar</h2>", top);
  h = swapBlock(h, TABLIST, movAt, (block) => {
    const btns = tabButtons(block);
    const keys: [string, string][] = [["gainer", "Top gainer"], ["loser", "Top loser"], ["active", "Teraktif"]];
    if (btns.length < 3) return block;
    return TABLIST.replace("<div ", '<div data-mw-tabs aria-label="Urutan penggerak pasar" ') + keys.map(([k, l], i) => asTab(btns[i]!, i === 0, l, `data-mw-sort="${k}"`)).join("") + "</div>";
  });
  const tableStart = '<div style="border-radius: 20px; border: 1px solid #E3EAF4; overflow: hidden">';
  const tableAt = movAt < 0 ? -1 : h.indexOf(tableStart, movAt);
  h = swapBlock(h, tableStart, tableAt, (table) => {
    const rows = blocks(table, '<div style="display: grid; grid-template-columns: 110px 1.6fr 90px 100px 90px 80px 40px; gap: 12px; align-items: center;');
    if (!rows.length) return table;
    const wl = /<a href="#" aria-label="Tambah [^"]+ ke watchlist"([^>]*)>([\s\S]*?)<\/a>/.exec(rows[0]!.html);
    const grid = rows[0]!.html.slice(0, rows[0]!.html.indexOf(">") + 1);
    const list = d.list.slice().sort((a, b) => d.quotes.get(b.symbol)!.change_percent - d.quotes.get(a.symbol)!.change_percent).slice(0, 8);
    const built = list.length
      ? list
          .map((i) => {
            const q = d.quotes.get(i.symbol)!;
            const up = q.change_percent >= 0;
            const label = badgeLabel(i);
            const cell = (inner: string) => `<span style="display: flex; justify-content: flex-end; align-items: center">${inner}</span>`;
            return (
              grid.replace("<div ", `<div data-mw-row data-mw-chg="${q.change_percent}" data-mw-vol="${q.volume || 0}" `) +
              `<span style="display: flex; align-items: center; gap: 10px; min-width: 0"><span style="flex: none; width: 30px; height: 30px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 9px; font-weight: 700">${esc(label)}</span><a href="/market/${encodeURIComponent(i.symbol)}" style="font-weight: 700; color: #0B0B0F; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(label)}</a></span>` +
              `<span style="color: #5F6B7D; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(i.name)}</span>` +
              cell(`<span style="font-family: 'Roboto Mono', monospace; font-size: 14px; font-weight: 500; color: #0B0B0F">${esc(webPrice(q.price))}</span>`) +
              cell(`<span style="font-weight: 700; color: ${up ? UP_C : DOWN_C}">${esc(fmtPct("+0,00%", q.change_percent))}</span>`) +
              cell(`<span style="font-family: 'Roboto Mono', monospace; font-size: 13px; font-weight: 500; color: #5F6B7D">${q.volume ? esc(volShort(q.volume)) : "—"}</span>`) +
              cell(webSpark((d.sparks.get(i.symbol) ?? []).slice(-7), 70, 22, false)) +
              cell(wl ? `<a href="#" aria-label="Tambah ${esc(i.symbol)} ke watchlist"${wl[1]}>${wl[2]}</a>` : "") +
              "</div>"
            );
          })
          .join("")
      : `<div style="padding: 24px 18px; border-top: 1px solid #E3EAF4; font-size: 14px; color: #5F6B7D">Belum ada instrumen dengan harga di kategori ini.</div>`;
    return table.slice(0, table.indexOf(">") + 1).replace("<div ", "<div data-mw-list ") + table.slice(table.indexOf(">") + 1, rows[0]!.start) + built + table.slice(rows[rows.length - 1]!.end);
  });
  return h;
}

/** "USD/IDR", "XAU/USD" untuk pasangan; simbol lain mengikuti lencana. */
const pairLabel = (i: Instrument) => (/^[A-Z]{6}$/.test(i.symbol) && (i.asset_class === "forex" || i.symbol.startsWith("XA")) ? `${i.symbol.slice(0, 3)}/${i.symbol.slice(3)}` : badgeLabel(i));
const pctColor = (v: number) => (v >= 0 ? UP_C : DOWN_C);
const usdShort = (v: number) => (v >= 1e12 ? `$${nf(2).format(v / 1e12)} T` : v >= 1e9 ? `$${nf(2).format(v / 1e9)} M` : v >= 1e6 ? `$${nf(2).format(v / 1e6)} jt` : `$${nf(0).format(v)}`);

/**
 * Market web, bagian bawah: Peta sektor (rata-rata perubahan saham per sektor; tanpa data sektor →
 * "Peta pasar" berisi instrumen yang paling bergerak), tabel Crypto, dan Forex & emas dari harga nyata.
 */
export function bindMarketWebSide(html: string, instruments: Instrument[], quotes: Map<string, Quote>): string {
  let h = html;
  const priced = (cls: Instrument["asset_class"]) => pricedOf(instruments, quotes, [cls]);
  const chg = (i: Instrument) => quotes.get(i.symbol)!.change_percent;

  // Peta sektor / pasar.
  const mapAt = h.indexOf("Peta sektor</h2>");
  if (mapAt >= 0) {
    const bySector = new Map<string, number[]>();
    for (const i of priced("equity")) if (i.sector) bySector.set(i.sector, [...(bySector.get(i.sector) ?? []), chg(i)]);
    const sectors = [...bySector].map(([name, v]) => ({ name, value: v.reduce((a, b) => a + b, 0) / v.length, href: "/screener?urut=saham" }));
    const tiles =
      sectors.length >= 3
        ? sectors
        : [...instruments.filter((i) => quotes.has(i.symbol))]
            .sort((a, b) => Math.abs(chg(b)) - Math.abs(chg(a)))
            .map((i) => ({ name: pairLabel(i), value: chg(i), href: `/market/${encodeURIComponent(i.symbol)}` }));
    const pick = tiles.slice(0, 7).sort((a, b) => b.value - a.value);
    if (sectors.length < 3) h = h.slice(0, mapAt) + "Peta pasar</h2>" + h.slice(mapAt + "Peta sektor</h2>".length);
    const max = Math.max(...pick.map((t) => Math.abs(t.value)), 0.0001);
    const span = ["span 2; grid-row: span 2", "span 2; grid-row: span 1", "span 2; grid-row: span 1", "span 1; grid-row: span 1", "span 1; grid-row: span 1", "span 1; grid-row: span 1", "span 1; grid-row: span 1"];
    const built = pick
      .map((t, k) => {
        const a = (0.45 + 0.55 * Math.min(1, Math.abs(t.value) / max)).toFixed(2);
        const bg = t.value >= 0 ? `rgba(22,163,74,${a})` : `rgba(220,38,38,${a})`;
        return `<a href="${t.href}" style="grid-column: ${span[k]}; border-radius: 16px; background: ${bg}; color: #FFFFFF; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; min-width: 0"><span style="font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(t.name)}</span><strong style="font-size: ${k < 3 ? 22 : 16}px; font-weight: 700">${t.value > 0 ? "+" : t.value < 0 ? "−" : ""}${nf(1).format(Math.abs(t.value))}%</strong></a>`;
      })
      .join("");
    const gridStart = '<div style="display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 70px; gap: 8px">';
    h = swapBlock(h, gridStart, mapAt, () => (built ? gridStart + built + "</div>" : emptyNote("Data pergerakan pasar belum tersedia.")));
  }

  const ROW = 'style="display: grid; grid-template-columns: ';
  const rebuild = (title: string, cols: string, rowsHtml: string, all: string) => {
    const at = h.indexOf(`${title}</h2>`);
    if (at < 0) return;
    h = h.slice(0, at) + h.slice(at).replace(/<a class="wl" href="#"/, `<a class="wl" href="${all}"`);
    const tableStart = '<div style="border-radius: 20px; border: 1px solid #E3EAF4; overflow: hidden">';
    h = swapBlock(h, tableStart, at, (table) => {
      const rows = blocks(table, `<div ${ROW}${cols}; gap: 12px; align-items: center;`);
      if (!rows.length) return table;
      return table.slice(0, rows[0]!.start) + (rowsHtml || `<div style="padding: 20px 18px; border-top: 1px solid #E3EAF4; font-size: 14px; color: #5F6B7D">Data harga belum tersedia.</div>`) + table.slice(rows[rows.length - 1]!.end);
    });
  };
  const cell = (inner: string) => `<span style="display: flex; justify-content: flex-end; align-items: center">${inner}</span>`;
  const rowA = (i: Instrument, cols: string, inner: string) => `<a href="/market/${encodeURIComponent(i.symbol)}" ${ROW}${cols}; gap: 12px; align-items: center; padding: 12px 18px; border-top: 1px solid #E3EAF4; font-size: 14px; color: #0B0B0F">${inner}</a>`;

  // Crypto: harga, perubahan 24 jam, volume 24 jam (USD).
  const crypto = priced("crypto").slice(0, 5);
  h = h.replace(">KAP. PASAR<", ">VOL. 24 JAM<");
  rebuild(
    "Crypto",
    "1.2fr 1fr 1fr 1fr",
    crypto
      .map((i) => {
        const q = quotes.get(i.symbol)!;
        const label = badgeLabel(i);
        return rowA(
          i,
          "1.2fr 1fr 1fr 1fr",
          `<span style="display: flex; align-items: center; gap: 10px; min-width: 0"><span style="flex: none; width: 30px; height: 30px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700">${esc(label)}</span><strong style="font-weight: 700">${esc(label)}</strong></span>` +
            cell(`<span style="font-family: 'Roboto Mono', monospace; font-size: 14px; font-weight: 500; color: #0B0B0F">$${esc(webPrice(q.price))}</span>`) +
            cell(`<span style="font-weight: 700; color: ${pctColor(q.change_percent)}">${esc(fmtPct("+0,00%", q.change_percent))}</span>`) +
            cell(`<span style="font-family: 'Roboto Mono', monospace; font-size: 13px; font-weight: 500; color: #5F6B7D">${q.volume ? esc(usdShort(q.volume * q.price)) : "—"}</span>`),
        );
      })
      .join(""),
    "/screener?urut=crypto",
  );

  // Forex & emas: pasangan valas berharga (maks. 4) + emas.
  const fx = [...priced("forex").slice(0, 4), ...instruments.filter((i) => i.symbol === "XAUUSD" && quotes.has(i.symbol))];
  rebuild(
    "Forex & emas",
    "1.2fr 1fr 1fr",
    fx
      .map((i) => {
        const q = quotes.get(i.symbol)!;
        return rowA(
          i,
          "1.2fr 1fr 1fr",
          `<strong style="font-weight: 700">${esc(pairLabel(i))}</strong>` +
            cell(`<span style="font-family: 'Roboto Mono', monospace; font-size: 14px; font-weight: 500; color: #0B0B0F">${esc(webPrice(q.price))}</span>`) +
            cell(`<span style="font-weight: 700; color: ${pctColor(q.change_percent)}">${esc(fmtPct("+0,00%", q.change_percent))}</span>`),
        );
      })
      .join(""),
    "/screener?urut=forex",
  );
  return h;
}

// ======================================================================= Halaman kategori: market terkait
/** Kelas aset yang relevan untuk tiap kategori (kategori lain: semua kelas). */
const CATEGORY_CLASS: Record<string, Instrument["asset_class"][]> = { saham: ["equity", "index"], crypto: ["crypto"], forex: ["forex"], komoditas: ["commodity"] };

/**
 * Instrumen untuk halaman kategori: kartu utama (unggulan kelasnya, atau simbol yang paling sering
 * disebut artikel kategori) dan daftar "Paling aktif hari ini" (simbol yang disebut artikel dulu,
 * lalu instrumen kelasnya yang paling bergerak), diurutkan dari perubahan terbesar.
 */
export function pickCategoryMarket(slug: string, instruments: Instrument[], quotes: Map<string, Quote>, mentions: string[], max: number): { head: Instrument | null; active: Instrument[] } {
  const cls = CATEGORY_CLASS[slug];
  const priced = pricedOf(instruments, quotes, cls ?? ["equity", "index", "crypto", "forex", "commodity"]);
  const bySym = new Map(priced.map((i) => [i.symbol, i]));
  const freq = new Map<string, number>();
  for (const s of mentions) if (bySym.has(s)) freq.set(s, (freq.get(s) ?? 0) + 1);
  const mentioned = [...freq].sort((a, b) => b[1] - a[1]).map(([s]) => bySym.get(s)!);
  const chg = (i: Instrument) => Math.abs(quotes.get(i.symbol)!.change_percent);
  const moving = priced.slice().sort((a, b) => chg(b) - chg(a));
  const active = [...new Set([...mentioned, ...moving])].slice(0, max).sort((a, b) => chg(b) - chg(a));
  const head = cls ? (priced[0] ?? null) : (mentioned[0] ?? bySym.get("USDIDR") ?? priced[0] ?? null);
  return { head, active };
}

/** Kartu harga di kepala kategori + daftar "Paling aktif hari ini" (web & aplikasi). */
export function bindCategoryMarket(html: string, d: { app: boolean; head: Instrument | null; active: Instrument[]; quotes: Map<string, Quote>; sparks: Map<string, number[]> }): string {
  let h = html;
  const sub = (i: Instrument) => (i.asset_class === "crypto" ? "24 jam" : i.asset_class === "forex" ? "Forex" : i.asset_class === "commodity" ? "Spot" : i.exchange);
  const href = (i: Instrument) => `/market/${encodeURIComponent(i.symbol)}`;

  // Kartu utama di kepala kategori (desain: IHSG · tutup).
  const headStart = d.app ? '<a href="/market/BBCA" style="flex: 1; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 16px; background: rgba(255,255,255,.12)">' : '<a href="/market/BBCA" style="position: relative; display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 18px; background: rgba(255,255,255,.12)">';
  const hs = h.indexOf(headStart);
  if (hs >= 0) {
    const he = h.indexOf("</a>", hs) + 4;
    const i = d.head;
    const q = i ? d.quotes.get(i.symbol) : undefined;
    let card = "";
    if (i && q) {
      const up = q.change_percent >= 0;
      const pct = `${up ? "▲" : "▼"} ${nf(2).format(Math.abs(q.change_percent))}%`;
      const label = `${esc(pairLabel(i))} · ${esc(sub(i))}`;
      card = d.app
        ? `<a href="${href(i)}" style="flex: 1; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 16px; background: rgba(255,255,255,.12)"><span style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 11px; opacity: .8">${label}</span><span style="font-family: 'Roboto Mono', monospace; font-size: 16px; font-weight: 500; color: #FFFFFF">${esc(webPrice(q.price))}</span></span><span style="margin-left: auto; padding: 4px 9px; border-radius: 999px; background: ${up ? "rgba(110,231,160,.18)" : "rgba(252,165,165,.18)"}; color: ${up ? "#6EE7A0" : "#FCA5A5"}; font-size: 12px; font-weight: 700">${pct}</span></a>`
        : `<a href="${href(i)}" style="position: relative; display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 18px; background: rgba(255,255,255,.12)"><span style="font-size: 13px; opacity: .85">${label}</span><span style="font-family: 'Roboto Mono', monospace; font-size: 20px; font-weight: 500; color: #FFFFFF">${esc(webPrice(q.price))}</span><span style="font-size: 13px; font-weight: 700; color: ${up ? "#6EE7A0" : "#FCA5A5"}">${up ? "▲ +" : "▼ −"}${esc(nf(Math.abs(q.price) < 10 ? 4 : Math.abs(q.price) < 1000 ? 2 : 0).format(Math.abs(q.change ?? 0)))} (${nf(2).format(Math.abs(q.change_percent))}%)</span><span style="margin-left: auto; font-size: 13px; opacity: .85">Lihat market →</span></a>`;
    }
    h = h.slice(0, hs) + card + h.slice(he);
  }

  // Paling aktif hari ini.
  const at = h.indexOf("Paling aktif hari ini</h2>");
  if (at < 0) return h;
  const listStart = d.app ? '<div class="ob-scroll" style="display: flex; gap: 10px; overflow-x: auto; margin: 0 -20px; padding: 0 20px">' : '<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px">';
  const badge = (i: Instrument) => `<span style="flex: none; width: 34px; height: 34px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 9px; font-weight: 700">${esc(badgeLabel(i))}</span>`;
  const cards = d.active
    .map((i) => {
      const q = d.quotes.get(i.symbol)!;
      const pct = `<span style="font-size: ${d.app ? 11 : 12}px; font-weight: ${d.app ? 500 : 700}; color: ${q.change_percent >= 0 ? UP_C : DOWN_C}">${esc(fmtPct("+0,00%", q.change_percent))}</span>`;
      const spark = webSpark(d.sparks.get(i.symbol) ?? [], d.app ? 44 : 60, d.app ? 18 : 20, false);
      return d.app
        ? `<a href="${href(i)}" style="flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 14px 10px 10px; border-radius: 16px; border: 1px solid #E3EAF4">${badge(i)}<span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-size: 13px; font-weight: 700">${esc(pairLabel(i))}</strong>${pct}</span>${spark}</a>`
        : `<a href="${href(i)}" style="display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 18px; border: 1px solid #E3EAF4">${badge(i)}<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><strong style="font-size: 14px; font-weight: 700">${esc(pairLabel(i))}</strong><span style="font-family: 'Roboto Mono', monospace; font-size: 12px; font-weight: 500; color: #5F6B7D">${esc(webPrice(q.price))}</span></span><span style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px">${spark}${pct}</span></a>`;
    })
    .join("");
  return swapBlock(h, listStart, at, () => (cards ? listStart + cards + "</div>" : `<p style="margin: 0; font-size: 14px; color: #5F6B7D">Data harga belum tersedia.</p>`));
}
