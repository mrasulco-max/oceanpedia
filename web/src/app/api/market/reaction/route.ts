import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";

const BASE = process.env.API_INTERNAL_URL ?? "http://localhost:8080";

/**
 * Reaksi pasar (Bullish / Netral / Bearish) di Detail Market.
 *   GET    /api/market/reaction?symbol=BTCUSD          → jumlah + reaksi saya
 *   PUT    /api/market/reaction?symbol=BTCUSD {kind}   → pasang/ganti (wajib masuk)
 *   DELETE /api/market/reaction?symbol=BTCUSD          → hapus
 */
async function handle(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{1,12}$/.test(symbol)) return NextResponse.json({ title: "Simbol tidak valid" }, { status: 400 });
  const token = (await cookies()).get("ob_at")?.value;
  if (req.method !== "GET" && !token) {
    return NextResponse.json({ type: "about:blank", title: "Perlu masuk", status: 401, detail: "Masuk dulu untuk memberi reaksi." }, { status: 401 });
  }
  const path = req.method === "GET" ? "reactions" : "reaction";
  const res = await fetch(`${BASE}/v1/market/instruments/${symbol}/${path}`, {
    method: req.method,
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(req.method === "PUT" ? { "Content-Type": "application/json" } : {}),
      "X-Forwarded-For": req.headers.get("x-forwarded-for") ?? "",
    },
    body: req.method === "PUT" ? await req.text() : undefined,
    cache: "no-store",
  });
  return new NextResponse(await res.arrayBuffer(), {
    status: res.status,
    headers: { "Content-Type": res.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
  });
}

export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
