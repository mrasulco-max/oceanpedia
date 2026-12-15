"use client";

/**
 * Kelola kunci API milik akun yang sedang masuk: buat (teks kunci tampil sekali), lihat pemakaian, cabut.
 * Memanggil API lewat BFF /api/me/api-keys (token sesi tetap di cookie httpOnly).
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Key = {
  id: string;
  name: string;
  company: string;
  website: string;
  prefix: string;
  rate_limit: number;
  daily_quota: number;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  requests_today: number;
  requests_30d: number;
};
type ListResp = { data: Key[]; max_active: number };

const nf = new Intl.NumberFormat("id-ID");
const when = (t: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Makassar" }).format(new Date(t));

async function problemText(r: Response | null): Promise<string> {
  if (!r) return "Tidak bisa terhubung. Coba lagi.";
  const j = (await r.json().catch(() => ({}))) as { detail?: string; title?: string; errors?: Record<string, string> };
  if (j.errors) return Object.values(j.errors).join(" ");
  return j.detail || j.title || "Permintaan gagal. Coba lagi.";
}

export default function DeveloperKeys({ loggedIn }: { loggedIn: boolean }) {
  const [list, setList] = useState<ListResp | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [secret, setSecret] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/me/api-keys", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setLoadErr(await problemText(r));
    setLoadErr("");
    setList((await r.json()) as ListResp);
  }, []);
  useEffect(() => {
    if (loggedIn) void load();
  }, [loggedIn, load]);

  if (!loggedIn)
    return (
      <div className="dv-card">
        <p>Kunci API gratis untuk semua akun Ocean Pedia. Masuk atau daftar dulu, lalu buat kunci di sini.</p>
        <Link className="dv-btn" href="/masuk?next=%2Fdeveloper%23kunci">
          Masuk untuk membuat kunci
        </Link>
      </div>
    );

  const active = list?.data.filter((k) => !k.revoked_at).length ?? 0;
  const max = list?.max_active ?? 3;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Isi nama kunci, mis. nama aplikasimu.");
    setBusy(true);
    const r = await fetch("/api/me/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), company: company.trim(), website: website.trim() }),
    }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(await problemText(r));
    const out = (await r.json()) as { secret: string };
    setSecret(out.secret);
    setCopied(false);
    setName("");
    setCompany("");
    setWebsite("");
    void load();
  };

  const revoke = async (k: Key) => {
    if (!window.confirm(`Cabut kunci "${k.name}" (${k.prefix}…)? Aplikasi yang memakai kunci ini langsung berhenti mendapat data.`)) return;
    const r = await fetch(`/api/me/api-keys/${k.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return setErr(await problemText(r));
    void load();
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(secret).catch(() => undefined);
    setCopied(true);
  };

  return (
    <div>
      <p>
        Setiap akun bisa punya {max} kunci aktif. Batas bawaan per kunci: 60 permintaan per menit dan {nf.format(10000)} per hari.
      </p>
      {secret && (
        <div className="dv-secret" role="status">
          <strong>Kunci baru dibuat. Salin sekarang, karena kunci ini tidak akan ditampilkan lagi.</strong>
          <code>{secret}</code>
          <div>
            <button type="button" className="dv-btn sm" onClick={() => void copy()}>
              {copied ? "Tersalin" : "Salin kunci"}
            </button>{" "}
            <button type="button" className="dv-btn sm ghost" onClick={() => setSecret("")}>
              Sudah saya simpan
            </button>
          </div>
        </div>
      )}
      {active < max ? (
        <form className="dv-form dv-card" onSubmit={(e) => void create(e)}>
          <label>
            Nama kunci
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="mis. Aplikasi berita kantor" required />
          </label>
          <label>
            Perusahaan (opsional)
            <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} placeholder="PT Contoh" />
          </label>
          <label>
            Situs (opsional)
            <input value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} placeholder="https://contoh.id" type="url" />
          </label>
          <button className="dv-btn" disabled={busy}>
            {busy ? "Membuat…" : "Buat kunci"}
          </button>
        </form>
      ) : (
        <p className="dv-card">Kamu sudah punya {max} kunci aktif. Cabut salah satu untuk membuat kunci baru.</p>
      )}
      {err && <p className="dv-err">{err}</p>}
      {loadErr && <p className="dv-err">{loadErr}</p>}
      {list && list.data.length === 0 && <p className="dv-key-meta">Belum ada kunci.</p>}
      {list && list.data.length > 0 && (
        <div className="dv-keys">
          {list.data.map((k) => (
            <div key={k.id} className={`dv-key${k.revoked_at ? " off" : ""}`}>
              <div className="dv-key-main">
                <strong>{k.name}</strong>
                <span className="dv-key-meta">
                  <code>{k.prefix}…</code> · dibuat {when(k.created_at)}
                  {k.company ? ` · ${k.company}` : ""}
                </span>
                <span className="dv-key-meta">
                  {k.last_used_at ? `Terakhir dipakai ${when(k.last_used_at)}` : "Belum pernah dipakai"} · hari ini {nf.format(k.requests_today)} dari {nf.format(k.daily_quota)} · 30 hari{" "}
                  {nf.format(k.requests_30d)} permintaan · {k.rate_limit}/menit
                </span>
              </div>
              <span className={`dv-badge${k.revoked_at ? " off" : ""}`}>{k.revoked_at ? "Dicabut" : "Aktif"}</span>
              {!k.revoked_at && (
                <button type="button" className="dv-btn sm danger" onClick={() => void revoke(k)}>
                  Cabut
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
