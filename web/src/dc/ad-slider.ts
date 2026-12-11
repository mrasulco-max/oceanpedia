/**
 * Iklan slider (khusus tampilan aplikasi/mobile): kartu 2:1 yang bergeser otomatis dan bisa digeser jari,
 * TANPA indikator apa pun (tanpa titik, tanpa scrollbar). Dipakai di paling bawah Detail Market (React)
 * dan di tengah isi Detail Berita (enhancer "adslider").
 *
 * Kampanye live dari slot `app_*_slider` tampil lebih dulu; bila belum ada, slot diisi promo internal
 * Ocean Pedia (house ads) bergaya banner kompetisi: latar gelap, aksen lime, tombol pil.
 * Impresi kampanye dicatat sekali per tampilan halaman saat kartunya terlihat ≥60%.
 */

export type SliderAd = { campaign_id: string | null; advertiser: string | null; creative_url: string | null };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const isVideo = (u: string) => /\.(mp4|webm|m4v|mov)(\?|$)/i.test(u);

const ARROW = `<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>`;

type House = { tag: string; title: string; line1: string; line2: string; strong: string; cta: string; href: string; art: string };

const HOUSE: House[] = [
  {
    tag: "OCEAN PEDIA+",
    title: "TANPA IKLAN",
    line1: "Berita & data pasar premium",
    line2: "Analisis eksklusif setiap hari, ",
    strong: "akses penuh",
    cta: "LANGGANAN SEKARANG",
    href: "/plus",
    art: `<path d="M60 18l11 22 24 4-17 17 4 24-22-12-22 12 4-24-17-17 24-4z" fill="url(#g1)" stroke="#E9FF8A" stroke-width="2"/>`,
  },
  {
    tag: "JURNAL TRADING",
    title: "TRADER ME",
    line1: "Catat & evaluasi setiap trade",
    line2: "Statistik winrate otomatis, ",
    strong: "sinkron MT4/MT5",
    cta: "COBA SEKARANG",
    href: "/jurnal",
    art: `<rect x="22" y="60" width="14" height="34" rx="3" fill="url(#g1)"/><rect x="46" y="42" width="14" height="52" rx="3" fill="url(#g1)"/><rect x="70" y="26" width="14" height="68" rx="3" fill="url(#g1)"/><path d="M18 52l26-18 22 10 34-28" fill="none" stroke="#E9FF8A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  {
    tag: "AURORA AI",
    title: "TANYA PASAR",
    line1: "Analisis real-time, cukup bertanya",
    line2: "Suara & obrolan seperti telepon, ",
    strong: "24 jam",
    cta: "TANYA SEKARANG",
    href: "/ai",
    art: `<circle cx="60" cy="58" r="34" fill="url(#g1)"/><path d="M60 30l6 18 18 6-18 6-6 18-6-18-18-6 18-6z" fill="#0B0D10"/>`,
  },
];

function houseSlide(h: House, i: number): string {
  return (
    `<a class="oas-s oas-h" href="${h.href}" aria-label="${esc(`${h.tag} ${h.title} — ${h.cta}`)}" data-oas-i="${i}">` +
    `<span class="oas-glow" aria-hidden="true"></span>` +
    `<svg class="oas-art" viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F4FF9E"/><stop offset=".55" stop-color="#C6F432"/><stop offset="1" stop-color="#6E9A0C"/></linearGradient></defs>${h.art}</svg>` +
    `<span class="oas-txt">` +
    `<span class="oas-tag">${esc(h.tag)}</span>` +
    `<span class="oas-title">${esc(h.title)}</span>` +
    `<span class="oas-l1">${esc(h.line1)}</span>` +
    `<span class="oas-l2">${esc(h.line2)}<b>${esc(h.strong)}</b></span>` +
    `<span class="oas-cta">${esc(h.cta)} ${ARROW}</span>` +
    `<span class="oas-sk">*S&amp;K Berlaku</span>` +
    `</span></a>`
  );
}

function campaignSlide(a: SliderAd, i: number): string {
  const u = esc(a.creative_url!);
  const media = isVideo(a.creative_url!)
    ? `<video src="${u}" muted loop playsinline autoplay preload="metadata"></video>`
    : `<img src="${u}" alt="Iklan ${esc(a.advertiser ?? "")}" loading="lazy" decoding="async">`;
  return `<a class="oas-s" href="/api/ads/${esc(a.campaign_id!)}/click" target="_blank" rel="sponsored noopener" data-oas-imp="${esc(a.campaign_id!)}" data-oas-i="${i}">${media}<span class="oas-ad">Iklan</span></a>`;
}

export const AD_SLIDER_CSS = `
.oas{container-type:inline-size;margin:20px 0;border-radius:20px;overflow:hidden;background:#0B0D10;box-shadow:0 10px 30px rgba(15,23,42,.12);-webkit-tap-highlight-color:transparent}
.oas-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-ms-overflow-style:none;overscroll-behavior-x:contain}
.oas-track::-webkit-scrollbar{display:none}
.oas-s{position:relative;flex:0 0 100%;aspect-ratio:2/1;scroll-snap-align:start;scroll-snap-stop:always;display:block;overflow:hidden;text-decoration:none;color:#fff}
.oas-s img,.oas-s video{width:100%;height:100%;object-fit:cover;display:block}
.oas-ad{position:absolute;top:8px;right:8px;padding:2px 7px;border-radius:6px;background:rgba(0,0,0,.45);color:#fff;font:500 10px/1.4 system-ui,sans-serif;letter-spacing:.04em}
.oas-h{background:radial-gradient(120% 140% at 85% 40%,#26310F 0%,#12160C 38%,#0B0D10 70%)}
.oas-glow{position:absolute;right:-8%;top:-20%;width:62%;height:140%;background:radial-gradient(closest-side,rgba(198,244,50,.32),transparent 70%);animation:oas-breathe 5s ease-in-out infinite}
.oas-art{position:absolute;right:5%;top:50%;width:34%;transform:translateY(-50%);filter:drop-shadow(0 6px 18px rgba(198,244,50,.35));animation:oas-float 6s ease-in-out infinite}
.oas-txt{position:absolute;left:6%;top:0;bottom:0;width:62%;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.oas-tag{background:#C6F432;color:#0B0D10;font-weight:900;font-size:3.6cqw;line-height:1;padding:.32em .55em;transform:skewX(-8deg);letter-spacing:.01em}
.oas-title{background:#fff;color:#0B0D10;font-weight:900;font-size:6.6cqw;line-height:1;padding:.14em .3em;margin-top:-.08em;transform:skewX(-8deg);letter-spacing:-.01em}
.oas-l1{margin-top:4.2cqw;font-size:3.5cqw;font-weight:500;color:#fff}
.oas-l2{margin-top:.6cqw;font-size:2.8cqw;color:#D8DEE6}
.oas-l2 b{color:#C6F432;font-weight:800;font-size:1.15em}
.oas-cta{margin-top:4cqw;display:inline-flex;align-items:center;gap:.6em;padding:.95em 1.6em;border-radius:999px;background:#C6F432;color:#0B0D10;font-weight:800;font-size:2.5cqw;letter-spacing:.02em;box-shadow:0 0 24px rgba(198,244,50,.35)}
.oas-sk{margin-top:2.6cqw;font-size:1.9cqw;color:#8B95A3}
@keyframes oas-float{0%,100%{transform:translateY(-50%)}50%{transform:translateY(-56%)}}
@keyframes oas-breathe{0%,100%{opacity:.75}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.oas-glow,.oas-art{animation:none}}
`;

/**
 * HTML slider. `invertFix`: batalkan filter invert mode gelap global (halaman berbasis papan);
 * tidak dipakai di Detail Market karena wadahnya sudah membatalkan invert sendiri.
 */
export function adSliderHtml(ads: SliderAd[], invertFix: boolean): string {
  const live = ads.filter((a) => a.campaign_id && a.creative_url);
  const slides = live.length ? live.map(campaignSlide) : HOUSE.map(houseSlide);
  const fix = invertFix ? `html[data-theme=dark] .oas{filter:invert(1) hue-rotate(180deg)}` : "";
  return `<section class="oas" data-adslider aria-roledescription="carousel" aria-label="${live.length ? "Iklan sponsor" : "Promo Ocean Pedia"}"><style>${AD_SLIDER_CSS}${fix}</style><div class="oas-track">${slides.join("")}</div></section>`;
}

/** Menghidupkan slider: geser otomatis tiap 5 dtk (berhenti saat disentuh), putar kembali ke awal, catat impresi. */
export function initAdSlider(root: ParentNode): () => void {
  const offs: (() => void)[] = [];
  root.querySelectorAll<HTMLElement>("[data-adslider]").forEach((box) => {
    const track = box.querySelector<HTMLElement>(".oas-track");
    if (!track) return;
    const slides = Array.from(track.children) as HTMLElement[];
    const seen = new Set<string>();
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          const id = (e.target as HTMLElement).dataset.oasImp;
          if (!id || !e.isIntersecting || e.intersectionRatio < 0.6 || seen.has(id)) continue;
          seen.add(id);
          void fetch(`/api/v1/ads/${encodeURIComponent(id)}/impression`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
        }
      },
      { threshold: [0.6] },
    );
    slides.forEach((s) => io.observe(s));
    let paused = false;
    let resume = 0;
    const hold = () => {
      paused = true;
      window.clearTimeout(resume);
    };
    const release = () => {
      window.clearTimeout(resume);
      resume = window.setTimeout(() => (paused = false), 4000);
    };
    const tick = window.setInterval(() => {
      if (paused || slides.length < 2 || document.hidden) return;
      const w = track.clientWidth || 1;
      const i = Math.round(track.scrollLeft / w);
      const next = i + 1 >= slides.length ? 0 : i + 1;
      track.scrollTo({ left: next * w, behavior: next === 0 ? "instant" : "smooth" } as ScrollToOptions);
    }, 5000);
    track.addEventListener("pointerdown", hold, { passive: true });
    track.addEventListener("touchstart", hold, { passive: true });
    track.addEventListener("pointerup", release, { passive: true });
    track.addEventListener("touchend", release, { passive: true });
    box.addEventListener("mouseenter", hold);
    box.addEventListener("mouseleave", release);
    offs.push(() => {
      io.disconnect();
      window.clearInterval(tick);
      window.clearTimeout(resume);
      track.removeEventListener("pointerdown", hold);
      track.removeEventListener("touchstart", hold);
      track.removeEventListener("pointerup", release);
      track.removeEventListener("touchend", release);
      box.removeEventListener("mouseenter", hold);
      box.removeEventListener("mouseleave", release);
    });
  });
  return () => offs.forEach((f) => f());
}
