"use client";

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
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
        <path d="M10 16l-4-4 4-4M6 12h10" />
      </svg>
      Keluar
    </button>
  );
}
