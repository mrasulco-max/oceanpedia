/**
 * Mode pemeliharaan situs publik. Sakelarnya ada di database (app_settings "maintenance"),
 * diubah dari Admin → Pengaturan tanpa deploy. Middleware membaca GET /v1/maintenance
 * (disimpan sebentar di memori) lalu menyajikan halaman pemeliharaan (HTTP 503) untuk
 * halaman publik. Panel /admin tetap bisa dibuka; API dan /api/* tidak tersentuh.
 */

export interface MaintenanceState {
  enabled: boolean;
  until: string | null; // ISO, UTC
  message: string;
}

/** Aktif bila dinyalakan dan (tanpa batas waktu atau batasnya belum lewat). Dihitung ulang tiap permintaan. */
export function maintenanceActive(m: MaintenanceState | null, now: number = Date.now()): boolean {
  if (!m || !m.enabled) return false;
  if (!m.until) return true;
  const end = Date.parse(m.until);
  return Number.isFinite(end) ? now < end : true;
}

/** Jalur yang tetap terbuka selama pemeliharaan: panel redaksi dan alur masuknya. */
export function maintenanceExempt(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/** Detik menuju akhir pemeliharaan untuk header Retry-After (min. 60 dtk; tanpa batas → 1 jam). */
export function retryAfter(m: MaintenanceState, now: number = Date.now()): number {
  const end = m.until ? Date.parse(m.until) : NaN;
  if (!Number.isFinite(end)) return 3600;
  return Math.max(60, Math.ceil((end - now) / 1000));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** "15.00 WITA" (atau "Senin, 15 Des 15.00 WITA" bila bukan hari ini), zona Asia/Makassar. */
export function untilLabel(until: string | null, now: number = Date.now()): string {
  if (!until) return "";
  const d = new Date(until);
  if (!Number.isFinite(d.getTime())) return "";
  const tz = "Asia/Makassar";
  const day = (x: Date) => x.toLocaleDateString("id-ID", { timeZone: tz });
  const time = d.toLocaleTimeString("id-ID", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).replace(":", ".");
  if (day(d) === day(new Date(now))) return `${time} WITA`;
  const date = d.toLocaleDateString("id-ID", { timeZone: tz, weekday: "long", day: "numeric", month: "short" });
  return `${date} ${time} WITA`;
}

/** Halaman pemeliharaan mandiri (tanpa JS aplikasi): hero layar penuh biru OceanBird, grid tipis, hitung mundur, judul besar. */
export function maintenancePage(m: MaintenanceState, now: number = Date.now()): string {
  const when = untilLabel(m.until, now);
  const end = m.until ? Date.parse(m.until) : NaN;
  const left = Number.isFinite(end) ? Math.max(0, end - now) : -1;
  const d = left >= 0 ? Math.floor(left / 86_400_000) : 0;
  const h = left >= 0 ? Math.floor((left % 86_400_000) / 3_600_000) : 0;
  const mi = left >= 0 ? Math.floor((left % 3_600_000) / 60_000) : 0;
  const s = left >= 0 ? Math.floor((left % 60_000) / 1000) : 0;
  const p2 = (n: number) => String(n).padStart(2, "0");
  const unit = (k: string, v: string, label: string) => `<div class="u"><b data-k="${k}">${v}</b><span>${label}</span></div>`;
  const countdown =
    left >= 0
      ? `<div class="cd" data-end="${end}" role="timer" aria-label="Sisa waktu pemeliharaan">${d > 0 ? unit("d", String(d), "hari") + '<i></i>' : ""}${unit("h", p2(h), "jam")}<i></i>${unit("m", p2(mi), "menit")}<i></i>${unit("s", p2(s), "detik")}</div>`
      : "";
  const note = m.message ? `<p class="msg">${esc(m.message)}</p>` : "";
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="theme-color" content="#0B2A78">
<title>Sedang pemeliharaan · OceanBird</title><link rel="icon" href="/logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700;900&display=swap">
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;background:#0B2A78;color:#FFFFFF;font-family:Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
.hero{position:relative;min-height:100vh;min-height:100dvh;overflow:hidden;display:grid;grid-template-rows:auto 1fr auto;isolation:isolate;
background:radial-gradient(120% 90% at 78% 18%,#5B9BFF 0%,#2F74EB 28%,#1D4FC4 52%,#0F2E86 78%,#0A1F5C 100%)}
.bg{position:absolute;inset:-10%;z-index:-2;pointer-events:none}
.bg svg{width:100%;height:100%}
.grid{position:absolute;inset:0;z-index:-1;pointer-events:none;
background-image:linear-gradient(to right,rgba(255,255,255,.16) 1px,transparent 1px),linear-gradient(to bottom,rgba(255,255,255,.16) 1px,transparent 1px);
background-size:25% 100%,100% 33.333%;background-position:-1px 0,0 -1px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:28px clamp(20px,3.2vw,48px)}
.brand{display:flex;align-items:center;gap:12px;font-size:clamp(20px,2vw,28px);font-weight:700;letter-spacing:-.01em}
.brand img{display:block;width:48px;height:48px;border-radius:12px;background:#FFFFFF}
.btn{display:inline-flex;align-items:center;gap:10px;min-height:46px;padding:0 22px;border-radius:999px;background:#FFFFFF;color:#2F74EB;font-size:14px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border:0;cursor:pointer}
.btn svg{width:18px;height:18px}
.mid{display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:auto 1fr;padding:0 clamp(20px,3.2vw,48px);gap:0}
.intro{grid-column:1/2;margin:12px 0 0;font-size:clamp(15px,1.1vw,17px);line-height:1.6;max-width:320px;color:rgba(255,255,255,.92)}
.center{grid-column:2/4;grid-row:2;display:flex;align-items:center;justify-content:center}
.cd{display:flex;align-items:center;gap:clamp(14px,2vw,28px)}
.cd i{width:1px;height:46px;background:rgba(255,255,255,.45)}
.u{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:64px}
.u b{font-size:clamp(40px,4.2vw,64px);font-weight:500;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.u span{font-size:14px;color:rgba(255,255,255,.85)}
.side{grid-column:4/5;grid-row:2;align-self:center;display:flex;flex-direction:column;gap:12px;padding-left:clamp(0px,1.2vw,20px)}
.side strong{font-size:clamp(16px,1.25vw,19px);font-weight:700;line-height:1.45}
.side .line{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid rgba(255,255,255,.55);font-size:15px}
.msg{margin:0;font-size:14px;line-height:1.55;color:rgba(255,255,255,.85)}
h1{margin:0;padding:0 clamp(14px,2.4vw,40px) clamp(10px,1.6vw,26px);font-size:clamp(44px,11.2vw,210px);line-height:.86;font-weight:900;letter-spacing:-.035em;text-transform:uppercase;white-space:nowrap;text-align:center;text-shadow:0 0 1px rgba(255,255,255,.2)}
h1 small{display:block;font-size:.22em;letter-spacing:.06em;font-weight:700;margin-bottom:.35em;color:rgba(255,255,255,.88)}
@media (max-width:820px){
.grid{background-size:50% 100%,100% 25%}
header{padding:20px}.btn{min-height:42px;padding:0 16px;font-size:12px}.brand img{width:42px;height:42px}
.mid{grid-template-columns:1fr;grid-template-rows:auto auto auto;gap:28px;padding:8px 20px 24px}
.intro,.center,.side{grid-column:1;grid-row:auto}.center{justify-content:flex-start}
.side{padding:0}
h1{font-size:clamp(34px,12.2vw,110px);white-space:nowrap;text-align:left;padding:0 20px 24px}
}
@media (prefers-reduced-motion:no-preference){.bg svg g{animation:drift 18s ease-in-out infinite alternate;transform-origin:50% 50%}}
@keyframes drift{from{transform:rotate(-3deg) scale(1)}to{transform:rotate(4deg) scale(1.06)}}
</style>
</head><body><main class="hero">
<div class="bg" aria-hidden="true"><svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9CC3FF"/><stop offset=".35" stop-color="#3F86F5"/><stop offset=".7" stop-color="#1546B8"/><stop offset="1" stop-color="#0A2A7A"/></linearGradient>
<linearGradient id="b" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6F0FF" stop-opacity=".95"/><stop offset=".25" stop-color="#6FA6FF" stop-opacity=".7"/><stop offset=".6" stop-color="#2F74EB" stop-opacity=".25"/><stop offset="1" stop-color="#0A2A7A" stop-opacity="0"/></linearGradient>
<radialGradient id="c" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#0A2470" stop-opacity=".85"/><stop offset="1" stop-color="#0A2470" stop-opacity="0"/></radialGradient>
<filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
</defs>
<g>
<ellipse cx="520" cy="360" rx="300" ry="230" fill="url(#c)"/>
<path d="M-80 640 C 180 820, 520 760, 700 560 S 1060 140, 1320 60" fill="none" stroke="url(#a)" stroke-width="150" stroke-linecap="round" filter="url(#f)" opacity=".9"/>
<path d="M-80 640 C 180 820, 520 760, 700 560 S 1060 140, 1320 60" fill="none" stroke="url(#b)" stroke-width="40" stroke-linecap="round" filter="url(#g)" opacity=".8"/>
<path d="M240 -60 C 120 160, 160 420, 420 560 S 940 640, 1000 900" fill="none" stroke="url(#a)" stroke-width="120" stroke-linecap="round" filter="url(#f)" opacity=".75"/>
<path d="M240 -60 C 120 160, 160 420, 420 560 S 940 640, 1000 900" fill="none" stroke="url(#b)" stroke-width="26" stroke-linecap="round" filter="url(#g)" opacity=".7"/>
<path d="M720 -80 C 900 120, 1180 260, 1260 520" fill="none" stroke="url(#b)" stroke-width="90" stroke-linecap="round" filter="url(#f)" opacity=".6"/>
<path d="M900 860 C 980 640, 1120 560, 1300 540" fill="none" stroke="url(#a)" stroke-width="70" stroke-linecap="round" filter="url(#f)" opacity=".55"/>
<path d="M300 180 C 380 120, 520 110, 600 190" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" filter="url(#g)" opacity=".55"/>
<path d="M820 300 C 900 240, 980 220, 1080 250" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" filter="url(#g)" opacity=".45"/>
</g></svg></div>
<div class="grid" aria-hidden="true"></div>
<header><a class="brand" href="/" aria-label="OceanBird"><img src="/logo.png" alt="OceanBird"></a>
<a class="btn" href="">Muat ulang<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a></header>
<section class="mid">
<p class="intro">OceanBird sedang merapikan sistem agar berita dan data pasar tetap cepat dan akurat untukmu. Data dan akunmu aman.</p>
<div class="center">${countdown}</div>
<div class="side"><strong>${when ? `Kembali normal pukul ${esc(when)}.` : "Situs segera kembali normal."}</strong>${note}<div class="line"><span>Coba muat ulang nanti</span><span aria-hidden="true">→</span></div></div>
</section>
<h1><small>OceanBird</small>Pemeliharaan</h1>
</main>
<script>(function(){var c=document.querySelector('.cd');if(!c)return;var end=+c.getAttribute('data-end'),q=function(k){return c.querySelector('[data-k="'+k+'"]')},p=function(n){return(n<10?'0':'')+n};
function t(){var l=Math.max(0,end-Date.now()),d=Math.floor(l/864e5),h=Math.floor(l%864e5/36e5),m=Math.floor(l%36e5/6e4),s=Math.floor(l%6e4/1e3);
if(q('d'))q('d').textContent=d;q('h').textContent=p(h);q('m').textContent=p(m);q('s').textContent=p(s);if(l<=0){clearInterval(i);setTimeout(function(){location.reload()},3000)}}
var i=setInterval(t,1000);t()})();</script>
</body></html>`;
}
