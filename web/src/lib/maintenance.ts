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

/** Halaman pemeliharaan mandiri (tanpa JS aplikasi), gaya OceanBird: biru #2F74EB, latar terang, tombol pil. */
export function maintenancePage(m: MaintenanceState, now: number = Date.now()): string {
  const when = untilLabel(m.until, now);
  const lead = when ? `Situs kembali normal pukul <strong style="color:#0B0B0F;font-weight:700">${esc(when)}</strong>.` : "Situs segera kembali normal.";
  const note = m.message ? `<p style="margin:0;font-size:15px;line-height:1.6;color:#5F6B7D">${esc(m.message)}</p>` : "";
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><meta name="theme-color" content="#F4F7FC">
<title>Sedang pemeliharaan · OceanBird</title><link rel="icon" href="/logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700;900&display=swap">
<style>*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#F4F7FC;color:#0B0B0F;font-family:Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}.wrap{min-height:100vh;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:32px 20px}
.card{width:100%;max-width:560px;background:#FFFFFF;border:1px solid #E3EBF7;border-radius:28px;padding:40px 36px;display:flex;flex-direction:column;gap:18px}
h1{margin:0;font-size:34px;line-height:1.15;font-weight:900;letter-spacing:-.02em}.lead{margin:0;font-size:17px;line-height:1.6;color:#5F6B7D}
.pill{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 14px;border-radius:999px;background:#EEF5FF;color:#2F74EB;font-size:13px;font-weight:500}
.dot{width:8px;height:8px;border-radius:999px;background:#2F74EB}.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}
.btn{min-height:48px;display:inline-flex;align-items:center;justify-content:center;padding:0 22px;border-radius:999px;font-size:15px;font-weight:500;border:1px solid transparent;cursor:pointer}
.primary{background:#2F74EB;color:#FFFFFF}.ghost{background:#FFFFFF;color:#0B0B0F;border-color:#E3EBF7}
.brand{display:flex;align-items:center;gap:10px;font-size:18px;font-weight:700}.brand img{width:36px;height:36px;border-radius:10px}
@media (max-width:520px){.card{padding:28px 22px;border-radius:24px}h1{font-size:28px}.lead{font-size:16px}.btn{flex:1 1 auto}}</style>
</head><body><main class="wrap"><section class="card" role="status">
<div class="brand"><img src="/logo.png" alt="">OceanBird</div>
<span class="pill"><span class="dot"></span>Sedang pemeliharaan</span>
<h1>Kami sedang merapikan OceanBird</h1>
<p class="lead">Situs sedang dalam pemeliharaan terjadwal. ${lead}</p>${note}
<p style="margin:0;font-size:14px;color:#5F6B7D">Terima kasih sudah menunggu. Data dan akunmu aman.</p>
<div class="row"><a class="btn primary" href="">Muat ulang</a></div>
</section></main></body></html>`;
}
