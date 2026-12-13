"use client";

import { UICONS, uiconBox } from "@/lib/uicons";

/** Tombol keluar sidebar admin: hapus sesi lalu kembali ke halaman masuk admin. */
export default function LogoutButton() {
  return (
    <button
      type="button"
      className="ad-logout"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
        window.location.href = "/admin/masuk";
      }}
    >
      <svg width="18" height="18" viewBox={uiconBox("sign-out-alt")} fill="currentColor" aria-hidden="true">
        <path d={UICONS["sign-out-alt"]} />
      </svg>
      Keluar
    </button>
  );
}
