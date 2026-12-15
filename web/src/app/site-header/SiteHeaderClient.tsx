"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { wireSiteHeader } from "@/dc/site-header-wire";

/** Header desktop (HTML dari server) untuk halaman React: lengket di atas, pengumuman bisa ditutup, tombol Keluar. */
export default function SiteHeaderClient({ html, sticky = true }: { html: string; sticky?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const off = wireSiteHeader(host);
    const onLogout = async (e: Event) => {
      const btn = e.target instanceof Element ? e.target.closest("[data-logout]") : null;
      if (!btn || !host.contains(btn)) return;
      e.preventDefault();
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
      router.push(btn.getAttribute("data-logout") || "/");
      router.refresh();
    };
    host.addEventListener("click", onLogout, true);
    return () => {
      off();
      host.removeEventListener("click", onLogout, true);
    };
  }, [router]);
  return <div ref={ref} className={sticky ? "obh-page" : "obh-page obh-static"} dangerouslySetInnerHTML={{ __html: html }} />;
}
