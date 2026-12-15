/**
 * Perilaku header desktop (sisi browser): tutup bilah pengumuman (diingat lewat cookie),
 * tutup mega menu setelah tautan diklik / tombol Escape. Dipasang lewat enhancer "siteheader"
 * (papan web) dan komponen SiteHeaderClient (halaman React).
 */
export function wireSiteHeader(host: HTMLElement): () => void {
  const root = document.documentElement;
  const shut = () => {
    root.classList.add("obh-shut");
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest("[data-obh]")) document.activeElement.blur();
  };
  const onClick = (e: Event) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const close = t.closest<HTMLElement>("[data-obh-ann-close]");
    if (close && host.contains(close)) {
      e.preventDefault();
      const id = close.getAttribute("data-obh-ann-close") || "1";
      document.cookie = `ob_ann=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
      root.classList.add("obh-ann-off");
      return;
    }
    // Klik tautan di dalam menu: tutup panel agar tidak tetap terbuka setelah pindah halaman.
    const a = t.closest("a");
    if (a && a.closest(".obh-panel, .obh-me-panel") && host.contains(a)) shut();
  };
  // Panel dibuka lagi begitu kursor meninggalkan menu (hover berikutnya bekerja normal).
  const onOut = (e: MouseEvent) => {
    if (!root.classList.contains("obh-shut")) return;
    const to = e.relatedTarget instanceof Element ? e.relatedTarget : null;
    if (!to || !to.closest(".obh-dd")) root.classList.remove("obh-shut");
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && document.activeElement instanceof HTMLElement && document.activeElement.closest("[data-obh]")) shut();
  };
  const onMove = () => {
    if (root.classList.contains("obh-shut")) window.setTimeout(() => root.classList.remove("obh-shut"), 0);
  };
  host.addEventListener("click", onClick);
  host.addEventListener("mouseout", onOut);
  document.addEventListener("keydown", onKey);
  // Setelah navigasi (kursor mungkin masih di atas menu): buka kunci pada gerakan berikutnya di luar header.
  const onDocMove = (e: MouseEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t && !t.closest("[data-obh]")) onMove();
  };
  document.addEventListener("mousemove", onDocMove);
  return () => {
    host.removeEventListener("click", onClick);
    host.removeEventListener("mouseout", onOut);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("mousemove", onDocMove);
  };
}
