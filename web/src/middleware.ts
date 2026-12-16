import { NextResponse, type NextRequest } from "next/server";
import { LAYOUT_COOKIE, LAYOUT_HEADER, LAYOUT_VP_COOKIE, detectLayout } from "@/lib/device";
import { maintenanceActive, maintenanceExempt, maintenancePage, retryAfter, type MaintenanceState } from "@/lib/maintenance";

const API = process.env.API_INTERNAL_URL ?? "http://localhost:8080";

// Status pemeliharaan disimpan sebentar di memori instance; batas waktu tetap dihitung tiap permintaan
// sehingga situs kembali normal tepat pada jamnya. Bila API gagal, nilai terakhir yang diketahui dipakai.
const MAINT_TTL = 15_000;
let maint: { at: number; v: MaintenanceState | null } = { at: 0, v: null };
async function maintenanceState(): Promise<MaintenanceState | null> {
  if (Date.now() - maint.at < MAINT_TTL) return maint.v;
  try {
    const r = await fetch(`${API}/v1/maintenance`, { cache: "no-store", signal: AbortSignal.timeout(1500) });
    if (r.ok) {
      const j = (await r.json()) as Partial<MaintenanceState>;
      maint = { at: Date.now(), v: { enabled: !!j.enabled, until: j.until ?? null, message: j.message ?? "" } };
    } else maint = { ...maint, at: Date.now() };
  } catch {
    maint = { ...maint, at: Date.now() };
  }
  return maint.v;
}

/**
 * 1. Memilih UI per perangkat pada URL yang sama: desktop/tablet → artboard website, ponsel → artboard app.
 *    Jendela sempit (cookie viewport) juga memakai UI app agar tidak di-zoom terlalu kecil.
 *    Bisa dipaksa lewat ?layout=web|app (disimpan di cookie 30 hari).
 * 2. Memperpanjang sesi (refresh token) secara diam-diam untuk halaman yang butuh login.
 */
export async function middleware(req: NextRequest) {
  // 0. Mode pemeliharaan: halaman publik diganti halaman pemeliharaan (503); /admin tetap terbuka.
  if (!maintenanceExempt(req.nextUrl.pathname)) {
    const m = await maintenanceState();
    if (m && maintenanceActive(m)) {
      return new NextResponse(maintenancePage(m), {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": String(retryAfter(m)), "X-Robots-Tag": "noindex" },
      });
    }
  }

  const forced = req.nextUrl.searchParams.get("layout");
  const cookie = forced === "web" || forced === "app" ? forced : req.cookies.get(LAYOUT_COOKIE)?.value;
  const viewport = forced === "web" || forced === "app" ? null : req.cookies.get(LAYOUT_VP_COOKIE)?.value;
  const layout = detectLayout({
    cookie,
    viewport,
    chMobile: req.headers.get("sec-ch-ua-mobile"),
    ua: req.headers.get("user-agent"),
  });

  const headers = new Headers(req.headers);
  headers.set(LAYOUT_HEADER, layout);

  // Sesi kedaluwarsa tapi refresh token masih ada → terbitkan token baru sebelum halaman dirender.
  let fresh: { access_token: string; refresh_token: string; expires_in: number } | null = null;
  // Semua halaman (fitur pembaca juga butuh sesi); setelah pembayaran lunas token diterbitkan ulang
  // agar status langganan (klaim "plan") langsung berlaku.
  const force = req.nextUrl.pathname === "/plus/berhasil";
  const rt = req.cookies.get("ob_rt")?.value;
  if ((force || !req.cookies.get("ob_at")) && rt) {
    try {
      const r = await fetch(`${API}/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": req.headers.get("user-agent") ?? "", "X-Forwarded-For": req.headers.get("x-forwarded-for") ?? "" },
        body: JSON.stringify({ refresh_token: rt }),
        cache: "no-store",
      });
      if (r.ok) {
        fresh = await r.json();
        // Teruskan token baru ke render server pada permintaan yang sama.
        const jar = (req.headers.get("cookie") ?? "").split(/;\s*/).filter((c) => c && !c.startsWith("ob_at=") && !c.startsWith("ob_rt="));
        jar.push(`ob_at=${fresh!.access_token}`, `ob_rt=${fresh!.refresh_token}`);
        headers.set("cookie", jar.join("; "));
      }
    } catch {
      /* API tidak terjangkau: biarkan halaman meminta login */
    }
  }

  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Accept-CH", "Sec-CH-UA-Mobile");
  res.headers.append("Vary", "Sec-CH-UA-Mobile, User-Agent");
  if (forced === "web" || forced === "app") {
    res.cookies.set(LAYOUT_COOKIE, forced, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax" });
    // Paksaan eksplisit mengalahkan preferensi viewport otomatis.
    res.cookies.set(LAYOUT_VP_COOKIE, "", { path: "/", maxAge: 0, sameSite: "lax" });
  }
  if (fresh) {
    const secure = process.env.NODE_ENV === "production";
    res.cookies.set("ob_at", fresh.access_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: fresh.expires_in });
    res.cookies.set("ob_rt", fresh.refresh_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/|api/|img/|favicon|logo|icon-|apple-touch-icon|manifest.webmanifest|robots.txt|ads.txt|sitemap.xml|news-sitemap.xml|rss.xml|rss/).*)"],
};
