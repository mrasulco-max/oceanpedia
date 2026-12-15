/**
 * Enhancer "adsense": memuat skrip Google AdSense hanya saat slot iklan mendekati layar
 * (tidak menghambat render awal / PageSpeed), lalu meminta iklan per slot satu kali.
 * Slot yang tersembunyi (mis. leaderboard di layar sempit) tidak pernah diminta.
 */
import type { Cleanup } from "./enhancers";

type AdsQueue = { push: (o: object) => void };
declare global {
  interface Window {
    adsbygoogle?: AdsQueue | object[];
  }
}

const SRC = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";

function loadScript(client: string): void {
  if (document.querySelector(`script[src^="${SRC}"]`)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = `${SRC}?client=${encodeURIComponent(client)}`;
  s.crossOrigin = "anonymous";
  document.head.appendChild(s);
}

export function adsense(host: HTMLElement): Cleanup {
  const units = Array.from(host.querySelectorAll<HTMLElement>("ins.adsbygoogle"));
  if (!units.length || typeof IntersectionObserver === "undefined") return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        io.unobserve(el);
        if (el.dataset.adsbygoogleStatus || el.offsetWidth === 0 || el.offsetHeight === 0) continue;
        const client = el.dataset.adClient;
        if (!client) continue;
        loadScript(client);
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          /* pemblokir iklan / slot sudah terisi: biarkan iklan internal tampil */
        }
      }
    },
    { rootMargin: "400px 0px" },
  );
  units.forEach((u) => io.observe(u));
  return () => io.disconnect();
}
