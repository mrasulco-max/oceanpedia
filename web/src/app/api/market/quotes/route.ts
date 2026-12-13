import { NextResponse, type NextRequest } from "next/server";

const BASE = process.env.API_INTERNAL_URL ?? "http://localhost:8080";

/**
 * Kutipan harga untuk panel kanan Detail Market desktop (daftar pantau + detail simbol),
 * diperbarui berkala dari browser. Diteruskan ke API Go yang memakai cache bersama.
 */
export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get("symbols") ?? "").toUpperCase().split(",").map((s) => s.trim()).filter(Boolean);
  const symbols = [...new Set(raw)].slice(0, 30);
  if (!symbols.length || !symbols.every((s) => /^[A-Z0-9]{1,12}$/.test(s))) {
    return NextResponse.json({ title: "Parameter tidak valid" }, { status: 400 });
  }
  const res = await fetch(`${BASE}/v1/market/quotes?symbols=${symbols.join(",")}`, { cache: "no-store" }).catch(() => null);
  if (!res) return NextResponse.json({ title: "Data pasar tidak tersedia" }, { status: 502 });
  const body = await res.arrayBuffer();
  return new NextResponse(body, {
    status: res.status,
    headers: { "Content-Type": res.headers.get("content-type") ?? "application/json", "Cache-Control": "public, max-age=15" },
  });
}
