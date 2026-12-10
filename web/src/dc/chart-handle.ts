/**
 * Kontrak bersama antara enhancer "lwchart" (pemilik grafik Lightweight Charts) dan
 * "chartools" (alat gambar & kontrol toolbar Detail Market web).
 * lwchart memasang handle di elemen [data-lw] lalu mengirim event "lw:ready" / "lw:draw".
 */
import type { IChartApi, ISeriesApi, SeriesType } from "lightweight-charts";

export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ChartType = "candle" | "bar" | "line" | "area";

export interface Indicators {
  ma9: boolean;
  ma21: boolean;
  ma50: boolean;
  vol: boolean;
  rsi: boolean;
}

export interface ChartSettings {
  grid: boolean;
  log: boolean;
}

export interface LwHandle {
  symbol: string;
  chart: IChartApi;
  /** Seri harga utama (berganti saat jenis grafik diubah). */
  main(): ISeriesApi<SeriesType>;
  /** Bar yang sedang ditampilkan (terpotong saat replay). */
  bars(): readonly Bar[];
  /** Semua bar yang dimuat. */
  allBars(): readonly Bar[];
  type(): ChartType;
  setType(t: ChartType): void;
  indicators(): Indicators;
  setIndicators(p: Partial<Indicators>): void;
  settings(): ChartSettings;
  setSettings(p: Partial<ChartSettings>): void;
  /** n = jumlah bar yang tampil (mode replay); null = kembali ke data penuh & live. */
  replay(n: number | null): void;
  replaying(): number | null;
}

export type LwBox = HTMLElement & { __lw?: LwHandle };
