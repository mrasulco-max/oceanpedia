import type { ReactNode } from "react";
import { getLayout } from "@/lib/layout";
import SiteHeader from "../site-header/SiteHeader";

/** Desktop: header situs yang sama di halaman Tulis berita & Unggah Ocean Short; ponsel tetap tampilan aplikasi. */
export default async function TulisLayout({ children }: { children: ReactNode }) {
  if ((await getLayout()) !== "web") return children;
  return (
    <>
      <SiteHeader path="/tulis" sticky={false} />
      {children}
    </>
  );
}
