"use client";

/**
 * Admin → API publik: semua kunci API berita (pemilik, pemakaian, batas), buat kunci untuk mitra bisnis,
 * ubah batas per menit/hari, dan cabut kunci. Lewat BFF /api/admin/api-keys (izin rbac.manage).
 */
import { useCallback, useEffect, useState } from "react";

type Key = {
  id: string;
  owner_email?: string;
  owner_name?: string;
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
type Resp = { data: Key[]; stats: { active_keys: number; requests_today: number; requests_30d: number }; defaults: { rate_limit: number; daily_quota: number } };

const nf = new Intl.NumberFormat("id-ID");
const when = (t: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Makassar" }).format(new Date(t));

async function problemText(r: Response | null): Promise<string> {
  if (!r) return "Tidak bisa terhubung. Coba lagi.";
  const j = (await r.json().catch(() => ({}))) as { detail?: string; title?: string; errors?: Record<string, string> };
  if (j.errors) return Object.values(j.errors).join(" ");
  return j.detail || j.title || "Permintaan gagal.";
}

function Limits({ k, onSaved }: { k: Key; onSaved: (m: string) => void }) {
  const [rate, setRate] = useState(String(k.rate_limit));
  const [daily, setDaily] = useState(String(k.daily_quota));
  const [busy, setBusy] = useState(false);
  const dirty = rate !== String(k.rate_limit) || daily !== String(k.daily_quota);
  const save = async () => {
    setBusy(true);
    const r = await fetch(`/api/admin/api-keys/${k.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rate_limit: Number(rate), daily_quota: Number(daily) }) }).catch(() => null);
    setBusy(false);
    onSaved(r?.ok ? `Batas "${k.name}" disimpan.` : await problemText(r));
  };
  return (
    <span className="ak-lim">
      <input aria-label="Batas per menit" inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g, ""))} disabled={!!k.revoked_at} />
      <span>/mnt</span>
      <input aria-label="Kuota per hari" inputMode="numeric" value={daily} onChange={(e) => setDaily(e.target.value.replace(/\D/g, ""))} disabled={!!k.revoked_at} />
      <span>/hari</span>
      {dirty && (
        <button type="button" className="ak-btn sm" disabled={busy} onClick={() => void save()}>
          Simpan
        </button>
      )}
    </span>
  );
}

export default function AdminApiKeys() {
  const [data, setData] = useState<Resp | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", company: "", website: "", owner_email: "", rate_limit: "", daily_quota: "" });
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (query: string) => {
    const r = await fetch(`/api/admin/api-keys?q=${encodeURIComponent(query)}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setErr(await problemText(r));
    setErr("");
    setData((await r.json()) as Resp);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void load(q), 250);
    return () => window.clearTimeout(t);
  }, [q, load]);

  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(""), 3500);
    void load(q);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const body = { ...form, rate_limit: Number(form.rate_limit) || 0, daily_quota: Number(form.daily_quota) || 0 };
    const r = await fetch("/api/admin/api-keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(await problemText(r));
    setSecret(((await r.json()) as { secret: string }).secret);
    setForm({ name: "", company: "", website: "", owner_email: "", rate_limit: "", daily_quota: "" });
    setOpen(false);
    void load(q);
  };

  const revoke = async (k: Key) => {
    if (!window.confirm(`Cabut kunci "${k.name}" (${k.prefix}…)? Pemakai kunci ini langsung berhenti mendapat data.`)) return;
    const r = await fetch(`/api/admin/api-keys/${k.id}/revoke`, { method: "POST" }).catch(() => null);
    if (!r?.ok) return setErr(await problemText(r));
    flash(`Kunci "${k.name}" dicabut.`);
  };

  const st = data?.stats;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="ak">
      <style>{CSS}</style>
      <div className="ak-head">
        <div>
          <h1>API publik</h1>
          <p>
            Kunci API berita untuk pengembang dan mitra bisnis. Dokumentasi:{" "}
            <a href="/developer" target="_blank" rel="noopener">
              /developer
            </a>
          </p>
        </div>
        <button type="button" className="ak-btn" onClick={() => setOpen(!open)}>
          {open ? "Tutup" : "Buat kunci mitra"}
        </button>
      </div>

      <div className="ak-stats">
        <div>
          <span>Kunci aktif</span>
          <strong>{st ? nf.format(st.active_keys) : "…"}</strong>
        </div>
        <div>
          <span>Permintaan hari ini (UTC)</span>
          <strong>{st ? nf.format(st.requests_today) : "…"}</strong>
        </div>
        <div>
          <span>Permintaan 30 hari</span>
          <strong>{st ? nf.format(st.requests_30d) : "…"}</strong>
        </div>
      </div>

      {secret && (
        <div className="ak-secret" role="status">
          <strong>Kunci dibuat. Salin dan kirim ke mitra lewat jalur aman; kunci ini tidak akan ditampilkan lagi.</strong>
          <code>{secret}</code>
          <div>
            <button type="button" className="ak-btn sm" onClick={() => void navigator.clipboard?.writeText(secret)}>
              Salin
            </button>{" "}
            <button type="button" className="ak-btn sm ghost" onClick={() => setSecret("")}>
              Selesai
            </button>
          </div>
        </div>
      )}

      {open && (
        <form className="ak-form" onSubmit={(e) => void create(e)}>
          <label>
            Nama kunci
            <input value={form.name} onChange={set("name")} maxLength={80} required placeholder="mis. Integrasi portal mitra" />
          </label>
          <label>
            Perusahaan
            <input value={form.company} onChange={set("company")} maxLength={120} placeholder="PT Mitra" />
          </label>
          <label>
            Situs
            <input value={form.website} onChange={set("website")} maxLength={200} type="url" placeholder="https://mitra.id" />
          </label>
          <label>
            Email akun pemilik (opsional)
            <input value={form.owner_email} onChange={set("owner_email")} type="email" placeholder="Kosongkan bila tanpa akun" />
          </label>
          <label>
            Batas per menit
            <input value={form.rate_limit} onChange={set("rate_limit")} inputMode="numeric" placeholder={String(data?.defaults.rate_limit ?? 60)} />
          </label>
          <label>
            Kuota per hari
            <input value={form.daily_quota} onChange={set("daily_quota")} inputMode="numeric" placeholder={String(data?.defaults.daily_quota ?? 10000)} />
          </label>
          <button className="ak-btn" disabled={busy}>
            {busy ? "Membuat…" : "Buat kunci"}
          </button>
        </form>
      )}

      <div className="ak-bar">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, perusahaan, email, atau awalan kunci" aria-label="Cari kunci" />
      </div>
      {msg && <p className="ak-ok">{msg}</p>}
      {err && <p className="ak-err">{err}</p>}

      <div className="ak-table-wrap">
        <table className="ak-table">
          <thead>
            <tr>
              <th>Kunci</th>
              <th>Pemilik</th>
              <th>Batas</th>
              <th>Pemakaian</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data?.data.length === 0 && (
              <tr>
                <td colSpan={5} className="ak-muted">
                  Belum ada kunci.
                </td>
              </tr>
            )}
            {data?.data.map((k) => (
              <tr key={k.id} className={k.revoked_at ? "off" : ""}>
                <td>
                  <strong>{k.name}</strong>
                  <div className="ak-muted">
                    <code>{k.prefix}…</code> · {when(k.created_at)}
                  </div>
                </td>
                <td>
                  {k.company || "—"}
                  <div className="ak-muted">{k.owner_email || "Tanpa akun"}</div>
                  {k.website && <div className="ak-muted">{k.website}</div>}
                </td>
                <td>
                  <Limits k={k} onSaved={flash} />
                </td>
                <td>
                  {nf.format(k.requests_today)} hari ini
                  <div className="ak-muted">
                    {nf.format(k.requests_30d)} / 30 hari · {k.last_used_at ? `terakhir ${when(k.last_used_at)}` : "belum dipakai"}
                  </div>
                </td>
                <td>
                  {k.revoked_at ? (
                    <span className="ak-badge off">Dicabut</span>
                  ) : (
                    <>
                      <span className="ak-badge">Aktif</span>{" "}
                      <button type="button" className="ak-btn sm danger" onClick={() => void revoke(k)}>
                        Cabut
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const CSS = `
.ak{background:#fff;border:1px solid var(--line,#E6ECF4);border-radius:20px;padding:22px;margin-top:16px;display:flex;flex-direction:column;gap:14px}
.ak h1{font-size:24px;font-weight:700}
.ak-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.ak-head p{margin:4px 0 0;color:#5F6B7D}
.ak-head a{color:#2F74EB!important}
.ak-btn{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 18px;border-radius:999px;border:0;background:#2F74EB;color:#fff;font:inherit;font-weight:600;cursor:pointer}
.ak-btn[disabled]{opacity:.6}
.ak-btn.sm{height:30px;padding:0 12px;font-size:13px}
.ak-btn.ghost{background:#fff;color:#0B0B0F;border:1px solid #E6ECF4}
.ak-btn.danger{background:#fff;color:#C2253A;border:1px solid #F3C9CF}
.ak-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.ak-stats>div{border:1px solid #E6ECF4;border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:4px}
.ak-stats span{font-size:12px;color:#5F6B7D}
.ak-stats strong{font-size:24px;font-weight:700}
.ak-form{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;align-items:end;border:1px solid #E6ECF4;border-radius:16px;padding:14px}
.ak-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:#5F6B7D}
.ak-form input,.ak-bar input,.ak-lim input{height:38px;border:1px solid #E6ECF4;border-radius:10px;padding:0 10px;font:inherit;font-size:14px;color:#0B0B0F}
.ak-bar input{width:100%;max-width:420px}
.ak-lim{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:12px;color:#5F6B7D}
.ak-lim input{width:84px;height:32px}
.ak-secret{border:1px solid #BFD4FB;background:#F3F7FF;border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:8px}
.ak-secret code{background:#fff;border:1px solid #E6ECF4;border-radius:8px;padding:8px 10px;font-size:14px;user-select:all;word-break:break-all}
.ak-table-wrap{overflow:auto;border:1px solid #E6ECF4;border-radius:14px}
.ak-table{width:100%;border-collapse:collapse;font-size:14px}
.ak-table th,.ak-table td{text-align:left;padding:10px 12px;border-bottom:1px solid #E6ECF4;vertical-align:top}
.ak-table th{background:#F5F8FC;font-size:12px;color:#5F6B7D;font-weight:600}
.ak-table tr.off{opacity:.55}
.ak-muted{color:#5F6B7D;font-size:12px;margin-top:2px}
.ak-badge{font-size:12px;font-weight:600;border-radius:999px;padding:2px 9px;background:#E7F6EE;color:#13804B}
.ak-badge.off{background:#F1F3F6;color:#5F6B7D}
.ak-ok{color:#13804B;margin:0}
.ak-err{color:#C2253A;margin:0}
@media (max-width:760px){.ak-stats,.ak-form{grid-template-columns:1fr}}
`;
