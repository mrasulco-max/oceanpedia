/**
 * Saklar mode terang/gelap di bagian bawah beranda app (ponsel).
 * Menerapkan tema langsung (cookie ob_prefs + <html data-theme>) dan, bila masuk, menyimpannya ke akun.
 */
import { applyDisplay, currentDisplay, mergeDisplay } from "@/lib/display-prefs";
import type { Cleanup, Env } from "./enhancers";

const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
};

export function themeswitch(host: HTMLElement, _env: Env): Cleanup {
  const btn = host.querySelector<HTMLButtonElement>("[data-ts-btn]");
  if (!btn) return;
  const sync = () => {
    const d = isDark();
    btn.setAttribute("aria-pressed", String(d));
    btn.setAttribute("aria-label", d ? "Mode gelap aktif — ketuk untuk mode terang" : "Mode terang aktif — ketuk untuk mode gelap");
    host.querySelector("[data-theme-switch]")?.setAttribute("data-on", d ? "1" : "0");
  };
  sync();
  const onClick = () => {
    const theme = isDark() ? "light" : "dark";
    applyDisplay(mergeDisplay(currentDisplay(), { theme }));
    sync();
    try {
      navigator.vibrate?.(12);
    } catch {
      /* tidak didukung */
    }
    // Simpan ke akun bila sedang masuk (diabaikan bila belum masuk).
    void fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferences: { theme } }) }).catch(() => undefined);
  };
  btn.addEventListener("click", onClick);
  return () => btn.removeEventListener("click", onClick);
}

/** Markup bagian saklar (disisipkan server di akhir beranda app). */
export function themeSwitchSection(): string {
  return (
    `<section data-theme-switch data-on="0" style="margin: 28px -16px 0; padding: 36px 20px 28px; background: #EEF0F4; display: flex; flex-direction: column; align-items: center; text-align: center">` +
    `<style>` +
    `[data-ts-btn]{width:132px;height:132px;border-radius:30px;border:0;background:linear-gradient(180deg,#FFFFFF,#F4F5F8);box-shadow:0 1px 0 #fff inset,0 10px 24px rgba(15,23,42,.08),0 2px 4px rgba(15,23,42,.05);display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .15s}` +
    `[data-ts-btn]:active{transform:scale(.97)}` +
    `[data-ts-rock]{position:relative;width:46px;height:74px;border-radius:14px;background:#F3F4F7;border:2px solid #E1E4EA;box-sizing:border-box;overflow:hidden}` +
    `[data-ts-rock]::after{content:"";position:absolute;left:3px;right:3px;top:16px;bottom:3px;border-radius:11px;background:linear-gradient(180deg,#F7F8FA,#E9EBF0);box-shadow:0 -2px 3px rgba(15,23,42,.06),0 1px 0 #fff inset;transition:top .22s cubic-bezier(.3,.7,.2,1),bottom .22s cubic-bezier(.3,.7,.2,1)}` +
    `[data-theme-switch][data-on="1"] [data-ts-rock]::after{top:3px;bottom:16px;box-shadow:0 2px 3px rgba(15,23,42,.06),0 -1px 0 #fff inset}` +
    `[data-ts-dot]{position:absolute;left:50%;bottom:6px;width:6px;height:6px;margin-left:-3px;border-radius:999px;background:#2F74EB;opacity:0;transition:opacity .2s;z-index:1}` +
    `[data-theme-switch][data-on="1"] [data-ts-dot]{opacity:1}` +
    `@media (prefers-reduced-motion:reduce){[data-ts-rock]::after{transition:none}}` +
    `</style>` +
    `<h2 style="margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -.01em; color: #1F2430">Mau mode terang atau gelap?</h2>` +
    `<p style="margin: 6px 0 0; font-size: 15px; color: #4B5160">Nyalain atau matiin saklar sesuai keinginan</p>` +
    `<div data-dc-keep style="margin: 32px 0 44px"><button type="button" data-ts-btn aria-pressed="false" aria-label="Ganti mode terang/gelap"><span data-ts-rock><span data-ts-dot></span></span></button></div>` +
    `<p style="margin: 0; font-size: 15px; line-height: 1.5; color: #4B5160">Berita pasar &amp; Aurora AI dalam satu aplikasi,<br><strong style="font-weight: 700; color: #3A3F4B">disajikan redaksi OceanBird setiap hari.</strong></p>` +
    `</section>`
  );
}
