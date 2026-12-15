import { adsTxt } from "@/lib/adsense";

/**
 * /ads.txt — daftar penjual resmi untuk Google AdSense (dibaca perayap Google).
 * Isinya mengikuti NEXT_PUBLIC_ADSENSE_CLIENT; 404 selama ID penerbit belum diisi.
 */
export function GET() {
  const body = adsTxt();
  if (!body) return new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
