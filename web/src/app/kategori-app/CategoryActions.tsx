"use client";
/**
 * Tombol interaktif di detail kategori ponsel: Ikuti/Diikuti (lewat BFF /api/me/categories/{slug},
 * sama dengan enhancer "wire"), Notifikasi, dan Opsi lain (bagikan tautan kategori).
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import Uicon from "@/lib/Uicon";

const BLUE = "#2A6AE0";

function useLogin() {
  const router = useRouter();
  return () => router.push(`/masuk?next=${encodeURIComponent(location.pathname + location.search)}`);
}

export function FollowRow({ slug, following, loggedIn }: { slug: string; following: boolean; loggedIn: boolean }) {
  const [on, setOn] = useState(following);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const login = useLogin();
  const router = useRouter();

  const toggle = async () => {
    if (!loggedIn) return login();
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch(`/api/me/categories/${encodeURIComponent(slug)}`, { method: on ? "DELETE" : "PUT" });
      if (r.status === 401) return login();
      const d = (r.status === 204 ? {} : await r.json().catch(() => ({}))) as { following?: boolean; detail?: string };
      if (!r.ok) {
        setMsg(d.detail || "Gagal memperbarui. Coba lagi.");
        return;
      }
      const next = typeof d.following === "boolean" ? d.following : !on;
      setOn(next);
      setMsg(next ? "Kategori diikuti. Artikel baru masuk ke notifikasi." : "Berhenti mengikuti.");
    } catch {
      setMsg("Koneksi bermasalah. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  const base = { flex: 1, height: 52, borderRadius: 26, fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, boxSizing: "border-box" as const, fontFamily: "inherit" };
  return (
    <>
      <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
        <button type="button" onClick={toggle} aria-pressed={on} disabled={busy} style={{ ...base, border: `1.5px solid ${BLUE}`, background: on ? "#FFFFFF" : BLUE, color: on ? BLUE : "#FFFFFF", fontWeight: 800, opacity: busy ? 0.7 : 1 }}>
          {on ? "Diikuti" : "Ikuti"}
        </button>
        <button type="button" onClick={() => (loggedIn ? router.push("/notifikasi") : login())} style={{ ...base, border: "1.5px solid #ECEEF2", background: "#FFFFFF", color: "#0B0B0F", fontWeight: 700 }}>
          <Uicon name="bell" size={18} />
          Notifikasi
        </button>
      </div>
      <p role="status" aria-live="polite" style={{ margin: 0, minHeight: msg ? undefined : 0, fontSize: 13, color: "#6B7280", display: msg ? "block" : "none" }}>
        {msg}
      </p>
    </>
  );
}

export function ShareButton({ title }: { title: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }
    } catch {
      /* dibatalkan */
    }
  };
  return (
    <button type="button" onClick={share} aria-label={done ? "Tautan disalin" : "Opsi lain: bagikan kategori"} title={done ? "Tautan disalin" : "Bagikan"} style={{ width: 44, height: 44, borderRadius: 22, border: 0, background: "rgba(255,255,255,.12)", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
      <Uicon name={done ? "check" : "menu-dots"} size={22} />
    </button>
  );
}
