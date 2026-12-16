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
    `<section data-theme-switch data-on="0" style="margin: 24px 0 0; padding: 22px 16px 18px; display: flex; flex-direction: column; align-items: center; text-align: center; background: transparent">` +
    `<style>` +
    `[data-ts-btn]{position:relative;width:88px;height:88px;border-radius:24px;border:1px solid #E6ECF4;background:linear-gradient(180deg,#FFFFFF,#F4F6FA);box-shadow:0 1px 0 #fff inset,0 8px 18px rgba(15,23,42,.07);display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .15s;animation:ts-float 4s ease-in-out infinite}` +
    `[data-ts-btn]::before{content:"";position:absolute;inset:-6px;border-radius:30px;border:2px solid rgba(47,116,235,.25);opacity:0;animation:ts-ring 2.8s ease-out infinite}` +
    `[data-ts-btn]:active{transform:scale(.95)}` +
    `[data-ts-rock]{position:relative;width:32px;height:52px;border-radius:11px;background:#F1F3F7;border:2px solid #E1E4EA;box-sizing:border-box;overflow:hidden}` +
    `[data-ts-rock]::after{content:"";position:absolute;left:2px;right:2px;top:12px;bottom:2px;border-radius:8px;background:linear-gradient(180deg,#F8F9FB,#E8EBF0);box-shadow:0 -2px 3px rgba(15,23,42,.06),0 1px 0 #fff inset;transition:top .3s cubic-bezier(.3,.7,.2,1.3),bottom .3s cubic-bezier(.3,.7,.2,1.3)}` +
    `[data-theme-switch][data-on="1"] [data-ts-rock]::after{top:2px;bottom:12px;box-shadow:0 2px 3px rgba(15,23,42,.06),0 -1px 0 #fff inset}` +
    `[data-ts-dot]{position:absolute;left:50%;bottom:5px;width:5px;height:5px;margin-left:-2.5px;border-radius:999px;background:#2F74EB;opacity:0;transition:opacity .2s;z-index:1}` +
    `[data-theme-switch][data-on="1"] [data-ts-dot]{opacity:1;animation:ts-blink 1.6s ease-in-out infinite}` +
    `[data-ts-sun],[data-ts-moon]{position:absolute;top:10px;right:10px;width:14px;height:14px;transition:opacity .3s,transform .4s}` +
    `[data-ts-moon]{opacity:0;transform:rotate(-40deg) scale(.6)}` +
    `[data-theme-switch][data-on="1"] [data-ts-sun]{opacity:0;transform:rotate(60deg) scale(.6)}` +
    `[data-theme-switch][data-on="1"] [data-ts-moon]{opacity:1;transform:none}` +
    `[data-ts-sun]{animation:ts-spin 12s linear infinite}` +
    `@keyframes ts-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}` +
    `@keyframes ts-ring{0%{opacity:.7;transform:scale(.92)}80%,100%{opacity:0;transform:scale(1.12)}}` +
    `@keyframes ts-blink{50%{opacity:.35}}` +
    `@keyframes ts-spin{to{transform:rotate(360deg)}}` +
    `@media (prefers-reduced-motion:reduce){[data-ts-btn],[data-ts-btn]::before,[data-ts-dot],[data-ts-sun]{animation:none!important}[data-ts-rock]::after{transition:none}}` +
    `</style>` +
    `<h2 style="margin: 0; font-size: 17px; font-weight: 700; letter-spacing: -.01em; color: #1F2430">Mau mode terang atau gelap?</h2>` +
    `<p style="margin: 4px 0 0; font-size: 13px; color: #5F6B7D">Nyalain atau matiin saklar sesuai keinginan</p>` +
    `<div data-dc-keep style="margin: 18px 0 18px"><button type="button" data-ts-btn aria-pressed="false" aria-label="Ganti mode terang/gelap">` +
    `<svg data-ts-sun viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>` +
    `<svg data-ts-moon viewBox="0 0 24 24" fill="#2F74EB" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>` +
    `<span data-ts-rock><span data-ts-dot></span></span></button></div>` +
    `<p style="margin: 0; font-size: 13px; line-height: 1.5; color: #5F6B7D">Berita pasar &amp; Aurora AI dalam satu aplikasi,<br><strong style="font-weight: 700; color: #3A3F4B">disajikan redaksi OceanPedia setiap hari.</strong></p>` +
    `</section>`
  );
}
