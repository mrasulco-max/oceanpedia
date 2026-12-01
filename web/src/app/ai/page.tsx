import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, hasPlus } from "@/lib/session";
import AIChat from "./AIChat";

export const metadata: Metadata = { title: "Aurora AI", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 300) : "";
  const user = await currentUser();
  if (!user) redirect(`/masuk?next=${encodeURIComponent(`/ai${q ? `?q=${encodeURIComponent(q)}` : ""}`)}`);
  const first = (user.full_name || "").split(/\s+/)[0] || "kamu";
  return <AIChat firstName={first} userId={user.id} initialQuestion={q} unlimited={hasPlus(user)} />;
}
