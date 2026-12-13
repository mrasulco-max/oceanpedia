"use client";

/**
 * Navigasi bawah panel admin di ponsel (≤900px): Dashboard, Konten, Tulis (tombol tengah terangkat),
 * Pasar, dan Menu (membuka laci sidebar). Disembunyikan di halaman tulis artikel yang punya bilah aksi sendiri.
 */
import Link from "next/link";
import { UICONS, uiconBox, type UiconName } from "@/lib/uicons";

const P = { home: "apps", doc: "document", pen: "plus", chart: "chart-line-up", bell: "bell", menu: "menu-burger" } as const satisfies Record<string, UiconName>;
const Ico = ({ d }: { d: UiconName }) => (
  <svg width="22" height="22" viewBox={uiconBox(d)} fill="currentColor" aria-hidden="true">
    <path d={UICONS[d]} />
  </svg>
);

export default function AdminMobileNav({ path, canWrite, market }: { path: string; canWrite: boolean; market: boolean }) {
  if (path.startsWith("/admin/tulis")) return null;
  const on = (re: RegExp) => re.test(path);
  const item = (href: string, label: string, d: UiconName, active: boolean) => (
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
              <Ico d={P.pen} />
            </span>
          </span>
          <span className="ad-bn-l">Tulis</span>
        </Link>
      ) : null}
      {market ? item("/admin/pasar", "Pasar", P.chart, on(/^\/admin\/(pasar|simbol)/)) : item("/admin/notifikasi", "Notifikasi", P.bell, on(/^\/admin\/notifikasi/))}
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
