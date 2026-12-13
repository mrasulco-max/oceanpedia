import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import PaperPortfolio from "./PaperPortfolio";

export const metadata: Metadata = { title: "Portofolio simulasi", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Portofolio paper trading (simulasi uang virtual USD, saldo awal maks. 100.000). Wajib masuk. */
export default async function Page() {
  const user = await currentUser();
  if (!user) redirect(`/masuk?next=${encodeURIComponent("/simulasi")}`);
  return <PaperPortfolio />;
}
