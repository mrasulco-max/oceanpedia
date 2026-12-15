import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import PaperPortfolio from "./PaperPortfolio";
import { getLayout } from "@/lib/layout";
import SiteHeader from "../site-header/SiteHeader";

export const metadata: Metadata = { title: "Portofolio simulasi", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Portofolio paper trading (simulasi uang virtual USD, saldo awal maks. 100.000). Wajib masuk. */
export default async function Page() {
  const user = await currentUser();
  if (!user) redirect(`/masuk?next=${encodeURIComponent("/simulasi")}`);
  // Desktop: header situs yang sama dengan halaman lain; ponsel tetap tampilan aplikasi.
  if ((await getLayout()) === "web") {
    return (
      <>
        <SiteHeader path="/simulasi" user={user} />
        <PaperPortfolio siteHeader />
      </>
    );
  }
  return <PaperPortfolio />;
}
