/**
 * Enhancer "chartools": alat trading di Detail Market (web).
 *
 * Grafik Lightweight Charts (kripto, emas, valas IDR — enhancer "lwchart"):
 *   - Alat gambar kiri: crosshair, garis tren, garis horizontal, Fibonacci, kanal paralel, kuas,
 *     teks, pola XABCD, ukur, zoom, magnet, kunci, sembunyikan, hapus.
 *     Titik disimpan dalam (waktu, harga) sehingga tetap di tempat saat timeframe diganti.
 *   - Toolbar atas: jenis grafik, indikator, template, replay, urungkan/ulangi, layout
 *     (muat/reset), simpan layout (localStorage per simbol), pengaturan grafik.
 * Semua mode (termasuk widget TradingView untuk saham AS & forex):
 *   - Alert → halaman price alert untuk simbol ini, Layar penuh, Ambil gambar, Bagikan.
 */
import type { Logical } from "lightweight-charts";
import type { Cleanup, Env } from "./enhancers";
import type { ChartType, Indicators, LwBox, LwHandle } from "./chart-handle";
import { toast } from "./toast";

type Tool = "cross" | "trend" | "hline" | "fib" | "channel" | "brush" | "text" | "pattern" | "measure" | "zoom";
type ShapeKind = Exclude<Tool, "cross" | "zoom">;
interface Pt {
  t: number;
  p: number;
}
interface Shape {
  kind: ShapeKind;
  pts: Pt[];
  text?: string;
}
interface Layout {
  v: 1;
  type: ChartType;
  ind: Indicators;
  grid: boolean;
  log: boolean;
  shapes: Shape[];
}

const TOOLS: Record<string, Tool> = {
  Crosshair: "cross",
  "Garis tren": "trend",
  "Garis horizontal": "hline",
  Fibonacci: "fib",
  "Kanal paralel": "channel",
  Kuas: "brush",
  Teks: "text",
  Pola: "pattern",
  Ukur: "measure",
  Zoom: "zoom",
};
const NEED: Record<Exclude<Tool, "cross" | "brush">, number> = { trend: 2, hline: 1, fib: 2, channel: 3, text: 1, pattern: 5, measure: 2, zoom: 2 };
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const BLUE = "#2F74EB";
const TYPES: [ChartType, string][] = [
  ["candle", "Candlestick"],
  ["bar", "Bar OHLC"],
  ["line", "Garis"],
  ["area", "Area"],
];
const IND: [keyof Indicators, string][] = [
  ["ma9", "MA 9"],
  ["ma21", "MA 21"],
  ["ma50", "MA 50"],
  ["vol", "Volume"],
  ["rsi", "RSI 14"],
];
const TEMPLATES: [string, Indicators][] = [
  ["Bersih (tanpa indikator)", { ma9: false, ma21: false, ma50: false, vol: false, rsi: false }],
  ["Tren (MA 9/21/50)", { ma9: true, ma21: true, ma50: true, vol: false, rsi: false }],
  ["Momentum (Volume + RSI)", { ma9: false, ma21: false, ma50: false, vol: true, rsi: true }],
  ["Lengkap (bawaan)", { ma9: true, ma21: true, ma50: true, vol: true, rsi: true }],
];

const labelOf = (b: Element) => (b.getAttribute("aria-label") || b.textContent || "").replace(/\s+/g, " ").trim();

export function chartools(host: HTMLElement, { router }: Env): Cleanup {
  const lwBox = host.querySelector<LwBox>("[data-lw]");
  const tvBox = host.querySelector<HTMLElement>("[data-tv]");
  const symbol = lwBox?.dataset.lw ?? decodeURIComponent(location.pathname.split("/")[2] ?? "").toUpperCase();
  if (!lwBox && !tvBox) return;
  const dec = Number(lwBox?.dataset.lwDec || "2");
  const nf = new Intl.NumberFormat("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const pct = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const KEY = `ob.chart.v1.${symbol}`;

  let h: LwHandle | null = lwBox?.__lw ?? null;
  let tool: Tool = "cross";
  let shapes: Shape[] = [];
  let draft: Shape | null = null;
  let hoverPt: Pt | null = null;
  let magnet = false;
  let locked = false;
  let hidden = false;
  const undo: string[] = [];
  const redo: string[] = [];
  let replayT = 0;
  let raf = 0;
  let disposed = false;
  let pop: HTMLElement | null = null;

  // ------------------------------------------------------------ kanvas gambar
  const canvas = document.createElement("canvas");
  canvas.setAttribute("data-chart-draw", "");
  canvas.style.cssText = "position:absolute;inset:0;z-index:3;pointer-events:none;touch-action:none";
  if (lwBox) {
    if (getComputedStyle(lwBox).position === "static") lwBox.style.position = "relative";
    lwBox.appendChild(canvas);
  }
  const g = canvas.getContext("2d");

  const fit = () => {
    if (!lwBox) return;
    const r = lwBox.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    canvas.style.width = `${r.width}px`;
    canvas.style.height = `${r.height}px`;
    g?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = typeof ResizeObserver !== "undefined" && lwBox ? new ResizeObserver(fit) : null;
  if (lwBox) ro?.observe(lwBox);
  fit();

  // ------------------------------------------------------------ konversi waktu/harga ↔ piksel
  const tToL = (t: number): number => {
    const b = h!.bars();
    if (!b.length) return 0;
    const last = b.length - 1;
    const step = (i: number) => (b.length > 1 ? b[Math.min(i + 1, last)]!.time - b[Math.max(0, Math.min(i, last - 1))]!.time || 86400 : 86400);
    if (t <= b[0]!.time) return (t - b[0]!.time) / step(0);
    if (t >= b[last]!.time) return last + (t - b[last]!.time) / step(last - 1);
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (b[m]!.time <= t) lo = m;
      else hi = m;
    }
    return lo + (t - b[lo]!.time) / (b[hi]!.time - b[lo]!.time || 1);
  };
  const lToT = (l: number): number => {
    const b = h!.bars();
    if (!b.length) return 0;
    const last = b.length - 1;
    const step = (i: number) => (b.length > 1 ? b[Math.min(i + 1, last)]!.time - b[Math.max(0, Math.min(i, last - 1))]!.time || 86400 : 86400);
    if (l <= 0) return b[0]!.time + l * step(0);
    if (l >= last) return b[last]!.time + (l - last) * step(last - 1);
    const i = Math.floor(l);
    return b[i]!.time + (l - i) * (b[i + 1]!.time - b[i]!.time);
  };
  const toXY = (pt: Pt): { x: number; y: number } | null => {
    if (!h) return null;
    const x = h.chart.timeScale().logicalToCoordinate(tToL(pt.t) as Logical);
    const y = h.main().priceToCoordinate(pt.p);
    return x == null || y == null ? null : { x, y };
  };
  const fromXY = (x: number, y: number): Pt | null => {
    if (!h) return null;
    const l = h.chart.timeScale().coordinateToLogical(x);
    const p = h.main().coordinateToPrice(y);
    if (l == null || p == null) return null;
    if (magnet) {
      const b = h.bars();
      const bar = b[Math.max(0, Math.min(b.length - 1, Math.round(l)))];
      if (bar) {
        const near = [bar.open, bar.high, bar.low, bar.close].reduce((a, v) => (Math.abs(v - p) < Math.abs(a - p) ? v : a));
        return { t: bar.time, p: near };
      }
    }
    return { t: lToT(l), p };
  };

  // ------------------------------------------------------------ penggambaran
  const label = (txt: string, x: number, y: number, color = BLUE, align: CanvasTextAlign = "left") => {
    if (!g) return;
    g.font = "500 11px Roboto, Arial, sans-serif";
    const w = g.measureText(txt).width + 10;
    const lx = align === "right" ? x - w : x;
    g.fillStyle = color;
    g.beginPath();
    g.roundRect?.(lx, y - 9, w, 18, 4);
    if (!g.roundRect) g.rect(lx, y - 9, w, 18);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillText(txt, lx + 5, y);
  };
  const line = (a: { x: number; y: number }, b: { x: number; y: number }, color = BLUE, width = 1.6, dash: number[] = []) => {
    if (!g) return;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    g.setLineDash([]);
  };
  const dot = (a: { x: number; y: number }) => {
    if (!g) return;
    g.fillStyle = "#FFFFFF";
    g.strokeStyle = BLUE;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(a.x, a.y, 3.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  };

  const paint = (s: Shape, preview: boolean) => {
    if (!g || !h) return;
    const W = canvas.clientWidth;
    const xy = s.pts.map(toXY);
    if (xy.some((v) => v == null)) return;
    const P = xy as { x: number; y: number }[];
    switch (s.kind) {
      case "trend":
        if (P[1]) line(P[0]!, P[1]);
        break;
      case "hline":
        line({ x: 0, y: P[0]!.y }, { x: W, y: P[0]!.y });
        label(nf.format(s.pts[0]!.p), W - 64, P[0]!.y, BLUE, "right");
        break;
      case "fib": {
        if (!P[1]) break;
        const [a, b] = s.pts as [Pt, Pt];
        const x0 = Math.min(P[0]!.x, P[1].x);
        const colors = ["#8794A8", "#E5484D", "#F59E0B", "#16A34A", BLUE, "#7C3AED", "#8794A8"];
        FIB.forEach((lv, i) => {
          const price = b.p - (b.p - a.p) * lv;
          const y = h!.main().priceToCoordinate(price);
          if (y == null) return;
          line({ x: x0, y }, { x: W - 60, y }, colors[i]!, 1);
          g!.font = "500 11px Roboto, Arial, sans-serif";
          g!.fillStyle = colors[i]!;
          g!.textAlign = "left";
          g!.textBaseline = "bottom";
          g!.fillText(`${lv} (${nf.format(price)})`, x0 + 4, y - 2);
        });
        line(P[0]!, P[1], "#8794A8", 1, [4, 4]);
        break;
      }
      case "channel": {
        if (!P[1]) break;
        line(P[0]!, P[1]);
        if (s.pts[2]) {
          const [a, b, c] = s.pts as [Pt, Pt, Pt];
          const slope = (b.p - a.p) / (b.t - a.t || 1);
          const d = c.p - (a.p + slope * (c.t - a.t));
          const a2 = toXY({ t: a.t, p: a.p + d });
          const b2 = toXY({ t: b.t, p: b.p + d });
          if (a2 && b2) {
            line(a2, b2);
            g.fillStyle = "rgba(47,116,235,.08)";
            g.beginPath();
            g.moveTo(P[0]!.x, P[0]!.y);
            g.lineTo(P[1].x, P[1].y);
            g.lineTo(b2.x, b2.y);
            g.lineTo(a2.x, a2.y);
            g.closePath();
            g.fill();
          }
        }
        break;
      }
      case "brush":
        g.strokeStyle = BLUE;
        g.lineWidth = 2;
        g.lineJoin = "round";
        g.lineCap = "round";
        g.beginPath();
        P.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
        break;
      case "text":
        g.font = "500 13px Roboto, Arial, sans-serif";
        g.textBaseline = "middle";
        g.textAlign = "left";
        g.fillStyle = "#0B0B0F";
        g.fillText(s.text ?? "", P[0]!.x + 6, P[0]!.y);
        break;
      case "pattern": {
        const names = ["X", "A", "B", "C", "D"];
        P.forEach((p, i) => {
          if (i) line(P[i - 1]!, p);
        });
        if (P.length >= 3) line(P[0]!, P[2]!, "#8794A8", 1, [4, 4]);
        if (P.length >= 5) line(P[2]!, P[4]!, "#8794A8", 1, [4, 4]);
        P.forEach((p, i) => label(names[i]!, p.x - 8, p.y - 14));
        break;
      }
      case "measure": {
        if (!P[1]) break;
        const [a, b] = s.pts as [Pt, Pt];
        const up = b.p >= a.p;
        g.fillStyle = up ? "rgba(22,163,74,.12)" : "rgba(229,72,77,.12)";
        g.fillRect(Math.min(P[0]!.x, P[1].x), Math.min(P[0]!.y, P[1].y), Math.abs(P[1].x - P[0]!.x), Math.abs(P[1].y - P[0]!.y));
        const d = b.p - a.p;
        const bars = Math.round(tToL(b.t) - tToL(a.t));
        label(`${up ? "+" : "−"}${nf.format(Math.abs(d))} (${up ? "+" : "−"}${pct.format(a.p ? Math.abs((d / a.p) * 100) : 0)}%) · ${Math.abs(bars)} bar`, (P[0]!.x + P[1].x) / 2 - 70, Math.min(P[0]!.y, P[1].y) - 12, up ? "#15803D" : "#DC2626");
        break;
      }
    }
    if (preview || tool !== "cross") P.forEach(dot);
  };

  const frame = () => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!g || !h || document.visibilityState !== "visible") return;
    g.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    if (!hidden) for (const s of shapes) paint(s, false);
    if (draft) {
      const pts = hoverPt && draft.kind !== "brush" ? [...draft.pts, hoverPt] : draft.pts;
      if (tool === "zoom" && pts.length === 2) {
        const a = toXY(pts[0]!);
        const b = toXY(pts[1]!);
        if (a && b) {
          g.fillStyle = "rgba(47,116,235,.10)";
          g.fillRect(Math.min(a.x, b.x), 0, Math.abs(b.x - a.x), canvas.clientHeight);
        }
      } else if (draft.kind !== "text") paint({ ...draft, pts }, true);
    }
  };

  // ------------------------------------------------------------ riwayat
  const snap = () => JSON.stringify(shapes);
  const commit = (fn: () => void) => {
    undo.push(snap());
    if (undo.length > 100) undo.shift();
    redo.length = 0;
    fn();
  };

  // ------------------------------------------------------------ layout
  const readLayout = (): Layout | null => {
    try {
      const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Layout | null;
      return j && j.v === 1 ? j : null;
    } catch {
      return null;
    }
  };
  const applyLayout = (L: Layout) => {
    if (!h) return;
    h.setType(L.type);
    h.setIndicators(L.ind);
    h.setSettings({ grid: L.grid, log: L.log });
    shapes = Array.isArray(L.shapes) ? L.shapes : [];
  };
  const saveLayout = () => {
    if (!h) return false;
    const s = h.settings();
    const L: Layout = { v: 1, type: h.type(), ind: h.indicators(), grid: s.grid, log: s.log, shapes };
    try {
      localStorage.setItem(KEY, JSON.stringify(L));
      return true;
    } catch {
      return false;
    }
  };

  // ------------------------------------------------------------ alat gambar
  const btnFor = (name: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => labelOf(b) === name) ?? null;
  const setTool = (t: Tool) => {
    tool = t;
    draft = null;
    hoverPt = null;
    canvas.style.pointerEvents = t === "cross" ? "none" : "auto";
    canvas.style.cursor = t === "cross" ? "" : t === "text" ? "text" : "crosshair";
  };
  const finish = () => {
    if (!draft) return;
    const d = draft;
    if (tool === "zoom") {
      const [a, b] = d.pts as [Pt, Pt];
      const la = tToL(a.t);
      const lb = tToL(b.t);
      if (Math.abs(lb - la) >= 2) h?.chart.timeScale().setVisibleLogicalRange({ from: Math.min(la, lb) as Logical, to: Math.max(la, lb) as Logical });
    } else {
      commit(() => shapes.push(d));
    }
    draft = null;
    hoverPt = null;
    // Seperti TradingView: setelah satu gambar selesai, kembali ke crosshair.
    btnFor("Crosshair")?.click();
  };

  const local = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent) => {
    if (tool === "cross" || !h) return;
    e.preventDefault();
    if (locked && tool !== "zoom" && tool !== "measure") {
      toast(host, "Gambar terkunci. Buka kunci untuk menambah gambar.");
      return;
    }
    const { x, y } = local(e);
    const pt = fromXY(x, y);
    if (!pt) return;
    if (tool === "brush") {
      draft = { kind: "brush", pts: [pt] };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (tool === "text") {
      const text = window.prompt("Teks pada grafik:")?.trim();
      if (text) commit(() => shapes.push({ kind: "text", pts: [pt], text: text.slice(0, 120) }));
      btnFor("Crosshair")?.click();
      return;
    }
    if (!draft) draft = { kind: tool === "zoom" ? "measure" : (tool as ShapeKind), pts: [] };
    draft.pts.push(pt);
    if (draft.pts.length >= NEED[tool as keyof typeof NEED]) finish();
  };
  const onMove = (e: PointerEvent) => {
    if (tool === "cross" || !h) return;
    const { x, y } = local(e);
    const pt = fromXY(x, y);
    if (!pt) return;
    if (tool === "brush" && draft) {
      const last = draft.pts[draft.pts.length - 1];
      const a = last ? toXY(last) : null;
      if (!a || Math.hypot(a.x - x, a.y - y) > 3) draft.pts.push(pt);
      return;
    }
    hoverPt = draft ? pt : null;
  };
  const onUp = () => {
    if (tool === "brush" && draft) {
      if (draft.pts.length > 1) {
        const d = draft;
        commit(() => shapes.push(d));
      }
      draft = null;
    }
  };
  const onDbl = (e: MouseEvent) => {
    // Pola: dobel klik menyelesaikan lebih awal (minimal 2 titik).
    if (tool === "pattern" && draft && draft.pts.length >= 2) {
      e.preventDefault();
      finish();
    }
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("dblclick", onDbl);

  // ------------------------------------------------------------ menu kecil (popover)
  const closePop = () => {
    pop?.remove();
    pop = null;
  };
  const openPop = (anchor: Element, items: { label: string; on?: boolean; run: () => void; keep?: boolean }[]) => {
    closePop();
    const r = anchor.getBoundingClientRect();
    const el = document.createElement("div");
    el.setAttribute("role", "menu");
    el.style.cssText = `position:fixed;z-index:1000;left:${Math.min(r.left, window.innerWidth - 240)}px;top:${r.bottom + 6}px;min-width:220px;padding:6px;border-radius:16px;border:1px solid #E3EAF4;background:#FFFFFF;font-family:Roboto,Arial,sans-serif;font-size:14px;color:#0B0B0F`;
    for (const it of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", it.on === undefined ? "menuitem" : "menuitemcheckbox");
      if (it.on !== undefined) b.setAttribute("aria-checked", String(it.on));
      b.style.cssText = "display:flex;align-items:center;gap:10px;width:100%;min-height:40px;padding:0 12px;border:0;border-radius:10px;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer";
      b.innerHTML = `${it.on === undefined ? "" : `<span aria-hidden="true" style="width:16px;color:${BLUE};font-weight:700">${it.on ? "✓" : ""}</span>`}<span></span>`;
      b.lastElementChild!.textContent = it.label;
      b.onmouseenter = () => (b.style.background = "#F2F6FC");
      b.onmouseleave = () => (b.style.background = "transparent");
      b.onclick = (ev) => {
        ev.stopPropagation();
        it.run();
        if (it.keep) openPop(anchor, typeof itemsFor === "function" ? itemsFor(anchor) : items);
        else closePop();
      };
      el.appendChild(b);
    }
    document.body.appendChild(el);
    pop = el;
  };
  let itemsFor: ((a: Element) => { label: string; on?: boolean; run: () => void; keep?: boolean }[]) | null = null;
  const onDocClick = (e: MouseEvent) => {
    if (pop && !(e.target instanceof Node && pop.contains(e.target))) closePop();
  };

  // ------------------------------------------------------------ aksi toolbar
  const need = () => {
    if (h) return true;
    toast(host, tvBox ? "Untuk simbol ini, pakai alat di dalam grafik TradingView." : "Grafik masih dimuat. Coba lagi sebentar.");
    return false;
  };
  const stopReplay = (msg = true) => {
    window.clearInterval(replayT);
    replayT = 0;
    if (h?.replaying() != null) {
      h.replay(null);
      if (msg) toast(host, "Replay selesai — kembali ke data live.", "ok");
    }
  };
  const chartPanel = (): HTMLElement => {
    const nav = host.querySelector<HTMLElement>('nav[aria-label="Alat gambar"]');
    return nav?.parentElement?.parentElement ?? lwBox ?? tvBox ?? host;
  };
  const screenshot = async () => {
    if (!h) {
      toast(host, "Pakai ikon kamera di toolbar grafik TradingView untuk mengambil gambar.");
      return;
    }
    const base = h.chart.takeScreenshot();
    const out = document.createElement("canvas");
    out.width = base.width;
    out.height = base.height;
    const c = out.getContext("2d");
    if (!c) return;
    c.drawImage(base, 0, 0);
    if (!hidden) c.drawImage(canvas, 0, 0, out.width, out.height);
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/png"));
    if (!blob) return;
    const name = `${symbol || "grafik"}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.png`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    try {
      await navigator.clipboard?.write?.([new ClipboardItem({ "image/png": blob })]);
      toast(host, "Gambar grafik diunduh & disalin.", "ok");
    } catch {
      toast(host, "Gambar grafik diunduh.", "ok");
    }
  };
  const shareLink = async () => {
    const url = location.href.split("#")[0]!;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${symbol} · OceanPedia`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast(host, "Tautan grafik disalin.", "ok");
    } catch {
      /* dibatalkan pengguna */
    }
  };

  const actions: Record<string, (b: HTMLElement) => void | Promise<void>> = {
    Alert: () => router.push(`/alert?symbol=${encodeURIComponent(symbol)}`),
    Buat: () => router.push(`/alert?symbol=${encodeURIComponent(symbol)}`),
    "Ambil gambar grafik": () => screenshot(),
    Bagikan: () => shareLink(),
    "Layar penuh": () => {
      const el = chartPanel();
      if (document.fullscreenElement) void document.exitFullscreen();
      else {
        el.style.background = el.style.background || "#FFFFFF";
        void el.requestFullscreen?.().catch(() => toast(host, "Peramban menolak layar penuh."));
      }
    },
    "Jenis grafik": (b) => {
      if (!need()) return;
      itemsFor = () => TYPES.map(([t, name]) => ({ label: name, on: h!.type() === t, run: () => h!.setType(t) }));
      openPop(b, itemsFor(b));
    },
    Indikator: (b) => {
      if (!need()) return;
      itemsFor = () => IND.map(([k, name]) => ({ label: name, on: h!.indicators()[k], keep: true, run: () => h!.setIndicators({ [k]: !h!.indicators()[k] }) }));
      openPop(b, itemsFor(b));
    },
    Template: (b) => {
      if (!need()) return;
      itemsFor = null;
      openPop(b, TEMPLATES.map(([name, ind]) => ({ label: name, run: () => (h!.setIndicators(ind), toast(host, `Template “${name}” diterapkan.`, "ok")) })));
    },
    "Pengaturan grafik": (b) => {
      if (!need()) return;
      itemsFor = () => [
        { label: "Garis grid", on: h!.settings().grid, keep: true, run: () => h!.setSettings({ grid: !h!.settings().grid }) },
        { label: "Skala logaritmik", on: h!.settings().log, keep: true, run: () => h!.setSettings({ log: !h!.settings().log }) },
        { label: "Sesuaikan ke semua data", run: () => h!.chart.timeScale().fitContent() },
      ];
      openPop(b, itemsFor(b));
    },
    Replay: () => {
      if (!need()) return;
      if (replayT || h!.replaying() != null) return stopReplay();
      const total = h!.allBars().length;
      if (total < 30) return void toast(host, "Data belum cukup untuk replay.");
      let n = Math.floor(total * 0.6);
      h!.replay(n);
      toast(host, "Replay berjalan — klik Replay lagi untuk berhenti.", "ok");
      replayT = window.setInterval(() => {
        n++;
        if (!h || n > h.allBars().length) return stopReplay();
        h.replay(n);
      }, 600);
    },
    Urungkan: () => {
      if (locked) return void toast(host, "Gambar terkunci.");
      const prev = undo.pop();
      if (prev == null) return void toast(host, "Tidak ada yang bisa diurungkan.");
      redo.push(snap());
      shapes = JSON.parse(prev) as Shape[];
    },
    Ulangi: () => {
      if (locked) return void toast(host, "Gambar terkunci.");
      const nx = redo.pop();
      if (nx == null) return void toast(host, "Tidak ada yang bisa diulangi.");
      undo.push(snap());
      shapes = JSON.parse(nx) as Shape[];
    },
    "Simpan layout": () => {
      if (!need()) return;
      if (saveLayout()) toast(host, `Layout ${symbol} disimpan di perangkat ini.`, "ok");
      else toast(host, "Gagal menyimpan layout (penyimpanan peramban diblokir).");
    },
    Layout: (b) => {
      if (!need()) return;
      itemsFor = null;
      openPop(b, [
        {
          label: "Muat layout tersimpan",
          run: () => {
            const L = readLayout();
            if (!L) return void toast(host, "Belum ada layout tersimpan untuk simbol ini.");
            commit(() => applyLayout(L));
            toast(host, "Layout dimuat.", "ok");
          },
        },
        {
          label: "Reset ke bawaan",
          run: () => {
            commit(() => applyLayout({ v: 1, type: "candle", ind: TEMPLATES[3]![1], grid: true, log: false, shapes: [] }));
            toast(host, "Grafik dikembalikan ke bawaan.", "ok");
          },
        },
      ]);
    },
    "Bandingkan simbol": () => toast(host, "Bandingkan simbol belum tersedia. Buka simbol lain di tab baru untuk perbandingan."),
    // Alat gambar yang berupa saklar (tetap mempertahankan alat aktif).
    Magnet: () => {
      if (!need()) return;
      magnet = !magnet;
      toast(host, magnet ? "Magnet aktif: titik menempel ke OHLC terdekat." : "Magnet nonaktif.", "ok");
    },
    "Kunci gambar": () => {
      if (!need()) return;
      locked = !locked;
      toast(host, locked ? "Gambar dikunci." : "Kunci gambar dibuka.", "ok");
    },
    "Sembunyikan gambar": () => {
      if (!need()) return;
      hidden = !hidden;
      toast(host, hidden ? "Gambar disembunyikan." : "Gambar ditampilkan.", "ok");
    },
    "Hapus gambar": () => {
      if (!need()) return;
      if (locked) {
        toast(host, "Gambar terkunci. Buka kunci dulu.");
      } else if (shapes.length) {
        commit(() => (shapes = []));
        toast(host, "Semua gambar dihapus — Urungkan untuk mengembalikan.", "ok");
      }
    },
  };

  // Tangkap sebelum handler desain (yang hanya menampilkan toast contoh).
  const onClick = (e: MouseEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    const b = t?.closest<HTMLElement>("button");
    if (!b || !host.contains(b)) return;
    const name = labelOf(b);
    const tl = b.closest('nav[aria-label="Alat gambar"]') ? TOOLS[name] : undefined;
    if (tl) {
      // Biarkan desain menyorot tombol; alat diaktifkan di sini.
      if (!h && tl !== "cross") {
        need();
        return;
      }
      if (replayT || h?.replaying() != null) stopReplay(false);
      setTool(tl);
      return;
    }
    // "Alert" & "Watchlist" juga nama tab panel kanan (ber-aria-label) — hanya tombol toolbar yang diambil alih.
    if ((name === "Alert" || name === "Buat") && b.hasAttribute("aria-label")) return;
    const fn = actions[name.startsWith("Layout ") ? "Layout" : name];
    if (!fn) return;
    e.preventDefault();
    e.stopPropagation();
    void fn(b);
  };
  host.addEventListener("click", onClick, true);

  const onKey = (e: KeyboardEvent) => {
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
    if (e.key === "Escape") {
      if (pop) return closePop();
      if (draft || tool !== "cross") btnFor("Crosshair")?.click();
    } else if (!h) {
      return;
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      actions[e.shiftKey ? "Ulangi" : "Urungkan"]!(host);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      actions.Ulangi!(host);
    } else if (e.key === "Delete" && shapes.length && !locked) {
      commit(() => shapes.pop());
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("click", onDocClick);

  // ------------------------------------------------------------ hubungkan ke grafik
  const ready = () => {
    h = lwBox?.__lw ?? null;
    if (!h) return;
    const L = readLayout();
    if (L) applyLayout(L);
  };
  if (h) ready();
  lwBox?.addEventListener("lw:ready", ready);
  raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    window.clearInterval(replayT);
    ro?.disconnect();
    closePop();
    host.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("click", onDocClick);
    lwBox?.removeEventListener("lw:ready", ready);
    canvas.remove();
  };
}
