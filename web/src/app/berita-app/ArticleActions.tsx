"use client";
/**
 * Bagian interaktif detail berita ponsel: tombol atas (kembali, simpan, bagikan), hitung tayangan,
 * dan kartu komentar yang bisa dibuka (daftar + kirim komentar). Semua lewat BFF seperti enhancer "reader".
 */
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Uicon from "@/lib/Uicon";

const BLUE = "#2A6AE0";
const MUTED = "#6B7280";
const LINE = "#ECEEF2";
const dark = { width: 44, height: 44, borderRadius: 22, border: 0, background: "rgba(11,11,15,.62)", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", boxSizing: "border-box" as const };

function useLogin() {
  const router = useRouter();
  return () => router.push(`/masuk?next=${encodeURIComponent(location.pathname + location.search)}`);
}

export function TopBar({ slug, title, saved, loggedIn }: { slug: string; title: string; saved: boolean; loggedIn: boolean }) {
  const router = useRouter();
  const login = useLogin();
  const [on, setOn] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  // Tayangan berita: sekali per sesi per artikel (sama dengan halaman lama).
  useEffect(() => {
    const k = `ob:view:${slug}`;
    let seen = false;
    try {
      seen = sessionStorage.getItem(k) === "1";
      sessionStorage.setItem(k, "1");
    } catch {
      /* penyimpanan tidak tersedia */
    }
    if (!seen) void fetch(`/api/v1/articles/${encodeURIComponent(slug)}/views`, { method: "POST", keepalive: true }).catch(() => undefined);
  }, [slug]);

  const flash = (t: string) => {
    setNote(t);
    setTimeout(() => setNote(""), 2200);
  };
  const back = () => {
    const internal = document.referrer && new URL(document.referrer).origin === location.origin;
    if (internal && history.length > 1) router.back();
    else router.push("/");
  };
  const save = async () => {
    if (!loggedIn) return login();
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/me/bookmarks/${encodeURIComponent(slug)}`, { method: on ? "DELETE" : "PUT" });
      if (r.status === 401) return login();
      if (!r.ok) return flash("Gagal menyimpan. Coba lagi.");
      setOn(!on);
      flash(on ? "Dihapus dari Tersimpan." : "Berita disimpan.");
    } catch {
      flash("Koneksi bermasalah. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        flash("Tautan disalin.");
      }
    } catch {
      /* dibatalkan */
    }
  };
  return (
    <>
      <div style={{ position: "fixed", top: "calc(16px + env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: 440, padding: "0 20px", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, zIndex: 20, pointerEvents: "none" }}>
        <button type="button" onClick={back} aria-label="Kembali" style={{ ...dark, pointerEvents: "auto" }}>
          <Uicon name="angle-small-left" size={22} />
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={save} aria-label={on ? "Hapus dari tersimpan" : "Simpan berita"} aria-pressed={on} disabled={busy} style={{ ...dark, pointerEvents: "auto" }}>
          <Uicon name={on ? "sr-bookmark" : "bookmark"} size={20} />
        </button>
        <button type="button" onClick={share} aria-label="Bagikan" style={{ ...dark, pointerEvents: "auto" }}>
          <Uicon name="share" size={20} />
        </button>
      </div>
      {note && (
        <div role="status" style={{ position: "fixed", bottom: "calc(24px + env(safe-area-inset-bottom))", left: "50%", transform: "translateX(-50%)", background: "#0B0B0F", color: "#FFFFFF", fontSize: 14, padding: "10px 16px", borderRadius: 14, zIndex: 40 }}>
          {note}
        </div>
      )}
    </>
  );
}

export type CommentItem = { id: string; name: string; body: string; ago: string; reply: boolean };

export function Comments({ slug, items, loggedIn }: { slug: string; items: CommentItem[]; loggedIn: boolean }) {
  const login = useLogin();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const latest = items.find((c) => !c.reply) ?? items[0];

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!loggedIn) return login();
    const body = text.trim();
    if (!body) return setMsg("Tulis komentar terlebih dahulu.");
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch(`/api/v1/articles/${encodeURIComponent(slug)}/comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) });
      if (r.status === 401) return login();
      const d = (await r.json().catch(() => ({}))) as { status?: string; detail?: string; title?: string };
      if (!r.ok) return setMsg(d.detail || d.title || "Komentar gagal dikirim.");
      setText("");
      setMsg(d.status !== "visible" ? "Komentar terkirim dan menunggu moderasi." : "Komentar terkirim.");
      router.refresh();
    } catch {
      setMsg("Koneksi bermasalah. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ borderRadius: 20, border: `1.5px solid ${LINE}`, overflow: "hidden" }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} style={{ width: "100%", padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, background: "#FFFFFF", border: 0, textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "#0B0B0F" }}>
        <span style={{ width: 40, height: 40, borderRadius: 14, background: "#EAF1FE", color: BLUE, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Uicon name="comment-alt" size={20} />
        </span>
        <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>Komentar ({items.length})</span>
          <span style={{ fontSize: 13, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{latest ? latest.body : "Jadilah yang pertama berkomentar."}</span>
        </span>
        <Uicon name={open ? "angle-small-up" : "angle-small-right"} size={18} />
      </button>
      {open && (
        <div style={{ padding: "0 16px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
          {items.map((c) => (
            <div key={c.id} style={{ display: "flex", flexDirection: "column", gap: 4, paddingLeft: c.reply ? 16 : 0, borderLeft: c.reply ? `2px solid ${LINE}` : undefined }}>
              <span style={{ fontSize: 13, color: MUTED }}>
                <strong style={{ color: "#0B0B0F" }}>{c.name}</strong> · {c.ago}
              </span>
              <span style={{ fontSize: 14, lineHeight: "21px", color: "#2B2F38", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{c.body}</span>
            </div>
          ))}
          <form onSubmit={send} style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <input value={text} onChange={(e) => setText(e.target.value)} onFocus={() => !loggedIn && login()} placeholder={loggedIn ? "Tulis komentar…" : "Masuk untuk berkomentar"} aria-label="Tulis komentar" maxLength={2000} style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, border: `1.5px solid ${LINE}`, padding: "0 16px", fontSize: 15, fontFamily: "inherit" }} />
            <button type="submit" disabled={busy} style={{ height: 44, padding: "0 18px", borderRadius: 22, border: 0, background: BLUE, color: "#FFFFFF", fontWeight: 800, fontSize: 14, cursor: "pointer", fontFamily: "inherit", opacity: busy ? 0.7 : 1 }}>
              Kirim
            </button>
          </form>
          {msg && (
            <p role="status" style={{ margin: 0, fontSize: 13, color: MUTED }}>
              {msg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
