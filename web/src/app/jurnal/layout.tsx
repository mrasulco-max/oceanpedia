import type { ReactNode } from "react";
import { getLayout } from "@/lib/layout";
import SiteHeader from "../site-header/SiteHeader";

/** Desktop: header situs yang sama di semua halaman Jurnal Trading; ponsel tetap tampilan aplikasi. */
export default async function JournalLayout({ children }: { children: ReactNode }) {
  if ((await getLayout()) !== "web") return children;
  return (
    <>
      <SiteHeader path="/jurnal" sticky={false} />
      {children}
    </>
  );
}
