"use client";

/**
 * Pembuka Jurnal Trading:
 *  - Splash polos (latar putih, ikon + nama) setiap kali halaman jurnal dibuka; dirender dari server
 *    sehingga tidak ada kilasan isi sebelum splash, lalu memudar setelah ±1 detik.
 *  - Onboarding 3 langkah (geser) hanya di ponsel dan hanya pertama kali (localStorage).
 */
import { useEffect, useRef, useState } from "react";

const KEY = "ob_jurnal_onboarded_v1";
const BLUE = "#2F74EB";

type Slide = { title: string; body: string; art: React.ReactNode };

const Art = {
  catat: (
    <svg viewBox="0 0 240 180" width="100%" height="100%" aria-hidden="true">
      <rect x="40" y="20" width="160" height="140" rx="22" fill="#EAF1FF" />
      <rect x="62" y="44" width="116" height="16" rx="8" fill="#fff" />
      <rect x="62" y="70" width="80" height="12" rx="6" fill="#C9DAFB" />
      <rect x="62" y="92" width="116" height="12" rx="6" fill="#C9DAFB" />
      <rect x="62" y="114" width="56" height="26" rx="10" fill={BLUE} />
      <rect x="124" y="114" width="54" height="26" rx="10" fill="#fff" />
      <circle cx="190" cy="34" r="18" fill={BLUE} />
      <path d="M182 34h16M190 26v16" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  ),
  modal: (
    <svg viewBox="0 0 240 180" width="100%" height="100%" aria-hidden="true">
      <rect x="30" y="30" width="180" height="120" rx="24" fill={BLUE} />
      <rect x="50" y="52" width="70" height="10" rx="5" fill="#fff" opacity=".55" />
      <rect x="50" y="70" width="110" height="20" rx="8" fill="#fff" />
      <path d="M50 128l24-14 20 8 24-20 22 10 30-22" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" opacity=".9" />
      <circle cx="196" cy="40" r="20" fill="#fff" />
      <text x="196" y="45" textAnchor="middle" fontSize="13" fontWeight="700" fill={BLUE} fontFamily="Roboto, Arial, sans-serif">USC</text>
    </svg>
  ),
  evaluasi: (
    <svg viewBox="0 0 240 180" width="100%" height="100%" aria-hidden="true">
      <rect x="36" y="24" width="168" height="132" rx="22" fill="#EAF1FF" />
      <rect x="58" y="104" width="18" height="32" rx="6" fill="#C9DAFB" />
      <rect x="84" y="84" width="18" height="52" rx="6" fill="#9FBEF7" />
      <rect x="110" y="64" width="18" height="72" rx="6" fill={BLUE} />
      <rect x="136" y="92" width="18" height="44" rx="6" fill="#9FBEF7" />
      <rect x="162" y="52" width="18" height="84" rx="6" fill={BLUE} />
      <circle cx="70" cy="56" r="16" fill="#fff" />
      <path d="M63 56l5 5 9-10" fill="none" stroke="#16A34A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

const SLIDES: Slide[] = [
  { title: "Catat setiap transaksi", body: "Simpan entri, stop loss, target, alasan masuk, dan emosimu dalam hitungan detik.", art: Art.catat },
  { title: "Pantau modal & saldo", body: "Atur modal awal dalam IDR, USD, USC, USDT, dan lainnya. Saldo ikut diperbarui otomatis setiap posisi ditutup.", art: Art.modal },
  { title: "Evaluasi & tingkatkan", body: "Lihat win rate, rasio risk:reward, dan aset terbaikmu. Filter riwayat dan ekspor kapan saja.", art: Art.evaluasi },
];

function isPhone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 900px)").matches || window.matchMedia("(pointer: coarse) and (max-width: 1024px)").matches;
}

export default function JournalIntro() {
  const [splash, setSplash] = useState<"show" | "fade" | "gone">("show");
  const [onb, setOnb] = useState(false);
  const [idx, setIdx] = useState(0);
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let first = false;
    try {
      first = isPhone() && !localStorage.getItem(KEY);
    } catch {
      first = false;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t1 = setTimeout(() => {
      if (first) setOnb(true);
      setSplash("fade");
    }, reduce ? 500 : 1100);
    const t2 = setTimeout(() => setSplash("gone"), reduce ? 520 : 1550);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = splash !== "gone" || onb ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [splash, onb]);

  const finish = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* mode privat: abaikan */
    }
    setOnb(false);
  };
  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };
  const onScroll = () => {
    const el = track.current;
    if (el) setIdx(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
  };
  const last = idx === SLIDES.length - 1;

  return (
    <>
      <style>{CSS}</style>
      {onb ? (
        <div className="ji-onb" role="dialog" aria-modal="true" aria-label="Pengenalan Jurnal Trading">
          <div className="ji-top">
            <span className="ji-step">
              {idx + 1}/{SLIDES.length}
            </span>
            <button type="button" className="ji-skip" onClick={finish}>
              Lewati
            </button>
          </div>
          <div className="ji-track" ref={track} onScroll={onScroll}>
            {SLIDES.map((s, i) => (
              <section key={s.title} className="ji-slide" aria-hidden={i !== idx}>
                <div className="ji-art">{s.art}</div>
                <h2>{s.title}</h2>
                <p>{s.body}</p>
              </section>
            ))}
          </div>
          <div className="ji-foot">
            <div className="ji-dots" role="tablist" aria-label="Halaman pengenalan">
              {SLIDES.map((s, i) => (
                <button key={s.title} type="button" role="tab" aria-selected={i === idx} aria-label={`Halaman ${i + 1}`} className={i === idx ? "on" : ""} onClick={() => go(i)} />
              ))}
            </div>
            <button type="button" className="ji-next" onClick={() => (last ? finish() : go(idx + 1))}>
              {last ? "Mulai mencatat" : "Lanjut"}
            </button>
          </div>
        </div>
      ) : null}
      {splash !== "gone" ? (
        <div className={`ji-splash${splash === "fade" ? " out" : ""}`} aria-hidden="true">
          <span className="ji-logo">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="3.5" width="16" height="17" rx="3" />
              <path d="M8 15l3-3 2.5 2.5L16.5 10" />
              <path d="M8 7.5h5" />
            </svg>
          </span>
          <strong>Jurnal Trading</strong>
          <span className="ji-by">OceanBird</span>
        </div>
      ) : null}
    </>
  );
}

const CSS = `
.ji-splash{position:fixed;inset:0;z-index:1000;background:#FFFFFF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;transition:opacity .45s ease}
.ji-splash.out{opacity:0;pointer-events:none}
.ji-logo{width:72px;height:72px;border-radius:22px;background:${BLUE};display:flex;align-items:center;justify-content:center;animation:ji-pop .6s cubic-bezier(.2,.8,.2,1) both}
.ji-splash strong{font-size:20px;font-weight:700;color:#0B0B0F;letter-spacing:-.01em;animation:ji-up .6s .1s ease both}
.ji-by{position:absolute;bottom:calc(28px + env(safe-area-inset-bottom));font-size:13px;color:#8A94A6;animation:ji-up .6s .2s ease both}
@keyframes ji-pop{from{transform:scale(.85);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes ji-up{from{transform:translateY(6px);opacity:0}to{transform:none;opacity:1}}
.ji-onb{position:fixed;inset:0;z-index:999;background:#FFFFFF;display:flex;flex-direction:column;padding:calc(14px + env(safe-area-inset-top)) 0 calc(18px + env(safe-area-inset-bottom))}
.ji-top{display:flex;align-items:center;justify-content:space-between;padding:0 20px;height:44px}
.ji-step{font-size:13px;color:#8A94A6;font-weight:500}
.ji-skip{border:0;background:transparent;font:inherit;font-size:15px;font-weight:500;color:#5F6B7D;padding:8px 4px;cursor:pointer}
.ji-track{flex:1;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.ji-track::-webkit-scrollbar{display:none}
.ji-slide{flex:0 0 100%;scroll-snap-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 32px;gap:14px}
.ji-art{width:min(78vw,300px);aspect-ratio:4/3;margin-bottom:12px}
.ji-slide h2{margin:0;font-size:24px;font-weight:700;color:#0B0B0F;letter-spacing:-.01em}
.ji-slide p{margin:0;font-size:15px;line-height:1.55;color:#5F6B7D;max-width:320px}
.ji-foot{display:flex;flex-direction:column;align-items:center;gap:22px;padding:0 20px}
.ji-dots{display:flex;gap:8px}
.ji-dots button{width:8px;height:8px;border-radius:999px;border:0;padding:0;background:#D5DEEB;cursor:pointer;transition:width .25s,background .25s}
.ji-dots button.on{width:24px;background:${BLUE}}
.ji-next{width:100%;max-width:420px;height:52px;border:0;border-radius:14px;background:${BLUE};color:#fff;font:inherit;font-size:16px;font-weight:500;cursor:pointer}
@media (prefers-reduced-motion:reduce){.ji-logo,.ji-splash strong,.ji-by{animation:none}.ji-splash{transition:none}}
`;
