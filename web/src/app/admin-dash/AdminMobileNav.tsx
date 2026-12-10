"use client";

/**
 * Navigasi bawah panel admin di ponsel (≤900px): Dashboard, Konten, Tulis (tombol tengah terangkat),
 * Pasar, dan Menu (membuka laci sidebar). Disembunyikan di halaman tulis artikel yang punya bilah aksi sendiri.
 */
import Link from "next/link";

const P = {
  home: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  doc: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M9 11h6M9 14.5h6M9 8h3"/>',
  pen: '<path d="M12 5v14M5 12h14"/>',
  chart: '<path d="M4 17l5-5 4 4 7-7"/><path d="M15 9h5v5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};
const Ico = ({ d, w = 1.8 }: { d: string; w?: number }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />
);

export default function AdminMobileNav({ path, canWrite, market }: { path: string; canWrite: boolean; market: boolean }) {
  if (path.startsWith("/admin/tulis")) return null;
  const on = (re: RegExp) => re.test(path);
  const item = (href: string, label: string, d: string, active: boolean) => (
    <Link href={href} className={`ad-bn-i${active ? " on" : ""}`} aria-current={active ? "page" : undefined}>
      <span className="ad-bn-p">
        <Ico d={d} />
      </span>
      <span className="ad-bn-l">{label}</span>
    </Link>
  );
  return (
    <nav className="ad-bn" aria-label="Navigasi admin">
      {item("/admin", "Dashboard", P.home, path === "/admin")}
      {item("/admin/konten", "Konten", P.doc, on(/^\/admin\/(konten|versi)/))}
      {canWrite ? (
        <Link href="/admin/tulis" className="ad-bn-i ad-bn-c" aria-label="Tulis artikel">
          <span className="ad-bn-ring">
            <span className="ad-bn-btn">
              <Ico d={P.pen} w={2.2} />
            </span>
          </span>
          <span className="ad-bn-l">Tulis</span>
        </Link>
      ) : null}
      {market ? item("/admin/pasar", "Pasar", P.chart, on(/^\/admin\/(pasar|simbol)/)) : item("/admin/notifikasi", "Notifikasi", P.chart, on(/^\/admin\/notifikasi/))}
      <button
        type="button"
        className="ad-bn-i"
        onClick={() => {
          const d = document.querySelector<HTMLDetailsElement>(".ad-drawer");
          if (d) d.open = !d.open;
        }}
      >
        <span className="ad-bn-p">
          <Ico d={P.menu} />
        </span>
        <span className="ad-bn-l">Menu</span>
      </button>
    </nav>
  );
}
