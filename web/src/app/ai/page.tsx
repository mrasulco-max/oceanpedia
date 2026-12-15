import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, hasPlus } from "@/lib/session";
import { getLayout } from "@/lib/layout";
import AIChat from "./AIChat";
import SiteHeader from "../site-header/SiteHeader";

export const metadata: Metadata = { title: "Aurora AI", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 300) : "";
  const user = await currentUser();
  if (!user) redirect(`/masuk?next=${encodeURIComponent(`/ai${q ? `?q=${encodeURIComponent(q)}` : ""}`)}`);
  const first = (user.full_name || "").split(/\s+/)[0] || "kamu";
  // Desktop/tablet (UI website): tata letak dengan sidebar riwayat percakapan. Ponsel tetap tampilan app.
  const desktop = (await getLayout()) === "web";
  const chat = <AIChat firstName={first} fullName={user.full_name || first} userId={user.id} initialQuestion={q} unlimited={hasPlus(user)} desktop={desktop} />;
  if (!desktop) return chat;
  // Desktop: header situs di atas, ruang obrolan mengisi sisa tinggi layar.
  return (
    <div className="obh-shell">
      <SiteHeader path="/ai" user={user} sticky={false} />
      <div className="obh-fill">{chat}</div>
    </div>
  );
}
