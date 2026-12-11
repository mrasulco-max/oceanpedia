"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { adminCall, problemText } from "../ui";

interface Props {
  categories: { slug: string; name: string }[];
  instruments: { symbol: string; name: string }[];
  canRelease: boolean;
  canBreaking: boolean;
}

type Vis = "all" | "plus" | "me";
type Sheet = null | "vis" | "cat" | "market" | "dek" | "when" | "more";

/** Perkecil foto di peramban (maks. 1600 px, JPEG) agar di bawah batas unggah 4 MB. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#FFFFFF";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("canvas"))), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}

const I = {
  back: <path d="M15 5l-7 7 7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chev: <path d="M9 6l6 6-6 6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.8 2.6 15.2 0 18M12 3c-2.6 2.8-2.6 15.2 0 18" />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  tag: (
    <>
      <path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.2 6.2a1.4 1.4 0 0 1-2 0z" />
      <circle cx="8" cy="8" r="1.4" />
    </>
  ),
  chart: (
    <>
      <path d="M4 17l5-5 4 4 7-7" />
      <path d="M15 9h5v5" />
    </>
  ),
  plusSq: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8l2 1.2 2.3-.3 1.2 2 2.1 1-.3 2.3 1.2 2-1.2 2 .3 2.3-2.1 1-1.2 2-2.3-.3-2 1.2-2-1.2-2.3.3-1.2-2-2.1-1 .3-2.3-1.2-2 1.2-2-.3-2.3 2.1-1 1.2-2 2.3.3z" />
    </>
  ),
  box: (
    <>
      <rect x="3.5" y="4" width="17" height="5" rx="1.5" />
      <path d="M5 9v9.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4" />
    </>
  ),
  expand: <path d="M14 4h6v6M10 20H4v-6" />,
  wand: (
    <>
      <path d="M4 20L15 9M13 7l4 4" />
      <path d="M18 3l.6 1.4L20 5l-1.4.6L18 7l-.6-1.4L16 5l1.4-.6zM7 4l.4 1L8.5 5.4l-1.1.4L7 7l-.4-1.2L5.5 5.4l1.1-.4z" fill="currentColor" stroke="none" />
    </>
  ),
};

function Ic({ d, size = 22, w = 1.9 }: { d: ReactNode; size?: number; w?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d}
    </svg>
  );
}

const VIS: { id: Vis; label: string; sub?: string; icon: ReactNode; row: string }[] = [
  { id: "all", label: "Semua orang", icon: I.globe, row: "Semua orang dapat melihat posting ini" },
  { id: "plus", label: "Pelanggan Plus", sub: "Hanya pelanggan Ocean Pedia+ yang bisa membaca isi lengkap", icon: I.star, row: "Hanya pelanggan Plus yang dapat membaca" },
  { id: "me", label: "Hanya Anda", sub: "Disimpan sebagai draf, belum terbit", icon: I.lock, row: "Hanya Anda yang dapat melihat posting ini" },
];

/**
 * Tulis berita dari aplikasi (penulis/editor) bergaya unggah konten aplikasi sosial:
 * deretan foto (Sampul + tambah), judul, deskripsi, alat (# market, @, AI rewrite, layar penuh),
 * baris pengaturan dengan lembar bawah, lalu tombol Draf · Posting di bawah.
 */
export default function ArticleForm({ categories, instruments, canRelease, canBreaking }: Props) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [symbols, setSymbols] = useState<string[]>([]);
  const [category, setCategory] = useState(categories[0]?.slug ?? "");
  const [excerpt, setExcerpt] = useState("");
  const [vis, setVis] = useState<Vis>("all");
  const [breaking, setBreaking] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState<{ t: string; ok: boolean } | null>(null);
  const [done, setDone] = useState<{ slug: string; status: string; t: string } | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [preview, setPreview] = useState(false);
  const [full, setFull] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [q, setQ] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const flash = (t: string, ok = false) => setToast({ t, ok });

  const pick = async (files: FileList | null) => {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 10 - photos.length);
    if (!list.length) return;
    setUploading(true);
    for (const file of list) {
      const blob = await shrink(file);
      if (blob.size > 4 * 1024 * 1024) {
        flash("Ukuran foto maksimal 4 MB.");
        continue;
      }
      const fd = new FormData();
      fd.append("file", blob, blob === file ? file.name : "foto.jpg");
      const r = await adminCall<{ url: string }>("POST", "media", fd);
      if (r.ok) setPhotos((p) => [...p, r.data.url]);
      else flash(problemText(r.problem));
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  /** Isi berita: deskripsi + foto tambahan (setelah sampul) sebagai gambar di akhir isi. */
  const bodyText = () => [desc.trim(), ...photos.slice(1).map((u) => `![](${u})`)].filter(Boolean).join("\n\n");

  const save = async (action: "draft" | "review" | "publish") => {
    if (busy) return;
    setBusy(action);
    const body = bodyText();
    const dek = excerpt.trim() || desc.trim().split(/\n+/)[0]!.slice(0, 280);
    const at = when ? new Date(`${when}:00+07:00`) : null;
    const r = await adminCall<{ id: string; slug: string; status: string; published_at: string | null }>("POST", "articles", {
      title,
      excerpt: dek,
      body,
      category,
      cover_url: photos[0] ?? null,
      is_premium: vis === "plus",
      is_breaking: breaking,
      symbols,
      action,
      publish_at: action === "publish" && at && at.getTime() > Date.now() + 60_000 ? at.toISOString() : undefined,
    });
    setBusy("");
    if (!r.ok) {
      if (r.status === 401) location.assign(`/masuk?next=${encodeURIComponent("/tulis/artikel")}`);
      return flash(problemText(r.problem));
    }
    setDone({
      slug: r.data.slug,
      status: r.data.status,
      t:
        action === "draft"
          ? "Draf tersimpan."
          : action === "review"
            ? "Terkirim ke editor untuk direview."
            : r.data.published_at && new Date(r.data.published_at).getTime() > Date.now()
              ? "Berita dijadwalkan terbit."
              : "Berita terbit di website & aplikasi.",
    });
  };

  const post = () => void save(vis === "me" ? "draft" : canRelease ? "publish" : "review");

  const insertAt = (text: string) => {
    const el = descRef.current;
    const s = el?.selectionStart ?? desc.length;
    const e = el?.selectionEnd ?? desc.length;
    const next = desc.slice(0, s) + text + desc.slice(e);
    setDesc(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(s + text.length, s + text.length);
    });
  };

  const aiRewrite = async () => {
    if (aiBusy) return;
    if (desc.trim().length < 20) return flash("Tulis deskripsi minimal 20 karakter dulu.");
    setAiBusy(true);
    const prompt =
      "Tulis ulang teks berita berikut dalam bahasa Indonesia jurnalistik yang jelas, ringkas, dan netral. " +
      "Pertahankan semua fakta, angka, dan nama; jangan menambah informasi baru. Pisahkan paragraf dengan baris kosong. " +
      "Balas HANYA dengan teks hasil tulis ulang, tanpa pengantar.\n\n" +
      desc.trim();
    try {
      const r = await fetch("/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }) });
      const d = (await r.json().catch(() => ({}))) as { answer?: string; detail?: string; title?: string };
      if (r.ok && d.answer) {
        setDesc(d.answer.trim());
        flash("Deskripsi ditulis ulang oleh Aurora AI.", true);
      } else flash(d.detail || d.title || "AI rewrite gagal. Coba lagi.");
    } catch {
      flash("Koneksi bermasalah. Coba lagi.");
    }
    setAiBusy(false);
  };

  const catName = categories.find((c) => c.slug === category)?.name ?? "Pilih kategori";
  const visRow = VIS.find((v) => v.id === vis)!;
  const popular = useMemo(() => {
    const pref = ["XAUUSD", "BTCUSD", "ETHUSD", "IHSG", "BBCA", "EURUSD", "WTIUSD", "AAPL", "NVDA", "TLKM"];
    const have = new Set(instruments.map((i) => i.symbol));
    const top = pref.filter((s) => have.has(s));
    return [...new Set([...symbols, ...top, ...instruments.slice(0, 8).map((i) => i.symbol)])].slice(0, 12);
  }, [instruments, symbols]);
  const toggleSym = (s: string) => setSymbols((v) => (v.includes(s) ? v.filter((x) => x !== s) : v.length >= 10 ? v : [...v, s]));
  const found = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (k ? instruments.filter((i) => i.symbol.toLowerCase().includes(k) || i.name.toLowerCase().includes(k)) : instruments).slice(0, 40);
  }, [q, instruments]);

  if (done) {
    return (
      <main className="tw">
        <style>{CSS}</style>
        <div className="tw-done">
          <span className="tw-done-ic">
            <Ic d={<path d="M5.5 12.8l4.2 4.2 8.8-9.5" />} size={34} w={2.4} />
          </span>
          <strong>{done.t}</strong>
          <div className="tw-bar static">
            {done.status === "published" ? (
              <a className="tw-post" href={`/berita/${done.slug}`}>
                Lihat berita
              </a>
            ) : null}
            <button type="button" className="tw-draft" onClick={() => location.reload()}>
              Tulis lagi
            </button>
          </div>
        </div>
      </main>
    );
  }

  const off = !!busy || uploading;

  return (
    <main className="tw">
      <style>{CSS}</style>
      <header className="tw-top">
        <button type="button" className="tw-icbtn" aria-label="Kembali" onClick={() => (history.length > 1 ? history.back() : location.assign("/"))}>
          <Ic d={I.back} size={26} w={2.2} />
        </button>
        <button type="button" className="tw-prev" onClick={() => setPreview(true)}>
          Pratinjau
        </button>
      </header>

      <div className="tw-media">
        {photos.map((u, i) => (
          <div key={u} className="tw-tile has">
            <img src={u} alt="" />
            {i === 0 ? <span className="tw-badge">Sampul</span> : null}
            <button type="button" className="tw-x" aria-label="Hapus foto" onClick={() => setPhotos((p) => p.filter((x) => x !== u))}>
              <Ic d={I.close} size={12} w={3} />
            </button>
            {i > 0 ? (
              <button type="button" className="tw-mk" onClick={() => setPhotos((p) => [u, ...p.filter((x) => x !== u)])}>
                Jadikan sampul
              </button>
            ) : null}
          </div>
        ))}
        {photos.length < 10 ? (
          <button type="button" className="tw-tile add" aria-label="Tambah foto" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <span className="tw-spin" /> : <Ic d={I.plus} size={30} w={2.2} />}
            {!photos.length && !uploading ? <small>Sampul</small> : null}
          </button>
        ) : null}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void pick(e.currentTarget.files)} />
      </div>

      <input className="tw-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Tambahkan judul yang menarik" aria-label="Judul berita" />
      <textarea ref={descRef} className="tw-desc" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Buat deskripsi yang panjang dan dapatkan tayangan rata-rata 3 kali lebih banyak." aria-label="Isi berita" />

      <div className="tw-tools">
        <button type="button" className="tw-tool" aria-label="Tag market terkait" onClick={() => setSheet("market")}>
          #
        </button>
        <button type="button" className="tw-tool" aria-label="Sebut" onClick={() => insertAt("@")}>
          @
        </button>
        <button type="button" className={`tw-ai${aiBusy ? " busy" : ""}`} onClick={() => void aiRewrite()} disabled={aiBusy}>
          <Ic d={I.wand} size={18} w={1.7} />
          {aiBusy ? "Menulis ulang…" : "AI rewrite"}
        </button>
        <button type="button" className="tw-tool end" aria-label="Layar penuh" onClick={() => setFull(true)}>
          <Ic d={I.expand} size={18} w={2} />
        </button>
      </div>

      <div className="tw-rows">
        <button type="button" className="tw-row" onClick={() => setSheet("cat")}>
          <Ic d={I.tag} />
          <span>Kategori</span>
          <em>{catName}</em>
          <Ic d={I.chev} size={20} />
        </button>
        <div className="tw-chips">
          {categories.map((c) => (
            <button key={c.slug} type="button" className={c.slug === category ? "on" : ""} onClick={() => setCategory(c.slug)}>
              {c.name}
            </button>
          ))}
        </div>

        <button type="button" className="tw-row" onClick={() => setSheet("market")}>
          <Ic d={I.chart} />
          <span>Market terkait</span>
          <em>{symbols.length ? `${symbols.length} dipilih` : "Opsional"}</em>
          <Ic d={I.chev} size={20} />
        </button>
        <div className="tw-chips">
          {popular.map((s) => (
            <button key={s} type="button" className={symbols.includes(s) ? "on red" : ""} onClick={() => toggleSym(s)}>
              #{s}
            </button>
          ))}
        </div>

        <button type="button" className="tw-row" onClick={() => setSheet("dek")}>
          <Ic d={I.plusSq} />
          <span>Tambah ringkasan</span>
          <em>{excerpt.trim() ? "Terisi" : ""}</em>
          <Ic d={I.chev} size={20} />
        </button>

        <button type="button" className="tw-row" onClick={() => setSheet("vis")}>
          <Ic d={visRow.icon} />
          <span>{visRow.row}</span>
          <Ic d={I.chev} size={20} />
        </button>

        {canRelease ? (
          <button type="button" className="tw-row" onClick={() => setSheet("when")}>
            <Ic d={I.clock} />
            <span>Jadwal terbit</span>
            <em>{when ? new Date(`${when}:00+07:00`).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "Sekarang"}</em>
            <Ic d={I.chev} size={20} />
          </button>
        ) : null}

        <button type="button" className="tw-row" onClick={() => setSheet("more")}>
          <Ic d={I.gear} />
          <span>Opsi lainnya</span>
          <em>{breaking ? "BREAKING" : ""}</em>
          <Ic d={I.chev} size={20} />
        </button>
      </div>

      <div className="tw-bar">
        <button type="button" className="tw-draft" disabled={off} onClick={() => void save("draft")}>
          <Ic d={I.box} size={22} w={1.9} />
          {busy === "draft" ? "Menyimpan…" : "Draf"}
        </button>
        <button type="button" className="tw-post" disabled={off} onClick={post}>
          <span className="tw-up">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V6M6 11l6-6 6 6" />
            </svg>
          </span>
          {busy && busy !== "draft" ? "Mengirim…" : vis === "me" ? "Simpan" : canRelease ? (when ? "Jadwalkan" : "Posting") : "Kirim review"}
        </button>
      </div>

      {toast ? (
        <div className={`tw-toast${toast.ok ? " ok" : ""}`} role="status">
          {toast.t}
        </div>
      ) : null}

      {sheet ? (
        <div className="tw-scrim" onClick={() => setSheet(null)}>
          <div className="tw-sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="tw-sh-head">
              <strong>
                {sheet === "vis"
                  ? "Siapa yang dapat melihat postingan ini"
                  : sheet === "cat"
                    ? "Kategori berita"
                    : sheet === "market"
                      ? "Market terkait"
                      : sheet === "dek"
                        ? "Ringkasan berita"
                        : sheet === "when"
                          ? "Jadwal terbit"
                          : "Opsi lainnya"}
              </strong>
              <button type="button" className="tw-sh-x" aria-label="Tutup" onClick={() => setSheet(null)}>
                <Ic d={I.close} size={20} w={2.2} />
              </button>
            </div>

            {sheet === "vis" ? (
              <div className="tw-opts">
                {VIS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="tw-opt"
                    aria-pressed={vis === v.id}
                    onClick={() => {
                      setVis(v.id);
                      setTimeout(() => setSheet(null), 180);
                    }}
                  >
                    <Ic d={v.icon} size={26} w={1.7} />
                    <span>
                      {v.label}
                      {v.sub ? <small>{v.sub}</small> : null}
                    </span>
                    <i className={`tw-radio${vis === v.id ? " on" : ""}`} />
                  </button>
                ))}
              </div>
            ) : null}

            {sheet === "cat" ? (
              <div className="tw-opts scroll">
                {categories.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    className="tw-opt"
                    aria-pressed={category === c.slug}
                    onClick={() => {
                      setCategory(c.slug);
                      setTimeout(() => setSheet(null), 180);
                    }}
                  >
                    <Ic d={I.tag} size={24} w={1.7} />
                    <span>{c.name}</span>
                    <i className={`tw-radio${category === c.slug ? " on" : ""}`} />
                  </button>
                ))}
              </div>
            ) : null}

            {sheet === "market" ? (
              <>
                <input className="tw-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari ticker atau nama, mis. BTCUSD, emas" autoCapitalize="characters" />
                {symbols.length ? (
                  <div className="tw-chips in">
                    {symbols.map((s) => (
                      <button key={s} type="button" className="on red" onClick={() => toggleSym(s)}>
                        #{s} ×
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="tw-opts scroll">
                  {found.map((i) => (
                    <button key={i.symbol} type="button" className="tw-opt sm" aria-pressed={symbols.includes(i.symbol)} onClick={() => toggleSym(i.symbol)}>
                      <b className="tw-sym">{i.symbol.slice(0, 3)}</b>
                      <span>
                        {i.symbol}
                        <small>{i.name}</small>
                      </span>
                      <i className={`tw-check${symbols.includes(i.symbol) ? " on" : ""}`} />
                    </button>
                  ))}
                </div>
                <small className="tw-note">Maks. 10 market. Tag tampil di berita dan membuka halaman market-nya.</small>
              </>
            ) : null}

            {sheet === "dek" ? (
              <>
                <textarea className="tw-area" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} rows={4} maxLength={400} placeholder="Ringkasan singkat di bawah judul. Kosongkan untuk memakai paragraf pertama." autoFocus />
                <button type="button" className="tw-post wide" onClick={() => setSheet(null)}>
                  Simpan
                </button>
              </>
            ) : null}

            {sheet === "when" ? (
              <>
                <input className="tw-search" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                <small className="tw-note">Waktu WIB. Kosongkan untuk terbit sekarang.</small>
                <div className="tw-bar static">
                  <button type="button" className="tw-draft" onClick={() => setWhen("")}>
                    Terbit sekarang
                  </button>
                  <button type="button" className="tw-post" onClick={() => setSheet(null)}>
                    Simpan
                  </button>
                </div>
              </>
            ) : null}

            {sheet === "more" ? (
              <div className="tw-opts">
                {canBreaking ? (
                  <label className="tw-opt">
                    <Ic d={<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />} size={24} w={1.7} />
                    <span>
                      Tandai BREAKING
                      <small>Tampil dengan label breaking & notifikasi prioritas</small>
                    </span>
                    <input type="checkbox" className="tw-switch" checked={breaking} onChange={(e) => setBreaking(e.target.checked)} />
                  </label>
                ) : null}
                <label className="tw-opt">
                  <Ic d={I.star} size={24} w={1.7} />
                  <span>
                    Khusus pelanggan Plus
                    <small>Isi lengkap hanya untuk pelanggan Ocean Pedia+</small>
                  </span>
                  <input type="checkbox" className="tw-switch" checked={vis === "plus"} onChange={(e) => setVis(e.target.checked ? "plus" : "all")} />
                </label>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {full ? (
        <div className="tw-full">
          <header className="tw-top">
            <button type="button" className="tw-icbtn" aria-label="Tutup" onClick={() => setFull(false)}>
              <Ic d={I.close} size={24} w={2.2} />
            </button>
            <span className="tw-count">{desc.trim() ? desc.trim().split(/\s+/).length : 0} kata</span>
            <button type="button" className="tw-prev" onClick={() => setFull(false)}>
              Selesai
            </button>
          </header>
          <textarea className="tw-desc big" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Tulis isi berita. Pisahkan paragraf dengan baris kosong." autoFocus />
        </div>
      ) : null}

      {preview ? (
        <div className="tw-full">
          <header className="tw-top">
            <button type="button" className="tw-icbtn" aria-label="Tutup pratinjau" onClick={() => setPreview(false)}>
              <Ic d={I.back} size={26} w={2.2} />
            </button>
            <span className="tw-count">Pratinjau</span>
            <span style={{ width: 44 }} />
          </header>
          <article className="tw-art">
            <span className="tw-cat">
              {breaking ? <b>BREAKING</b> : null}
              {catName}
              {vis === "plus" ? <b className="plus">PLUS</b> : null}
            </span>
            <h1>{title.trim() || "Judul berita"}</h1>
            {excerpt.trim() ? <p className="dek">{excerpt.trim()}</p> : null}
            {photos[0] ? <img src={photos[0]} alt="" className="cover" /> : null}
            {(desc.trim() || "Isi berita akan tampil di sini.").split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            {photos.slice(1).map((u) => (
              <img key={u} src={u} alt="" className="cover" />
            ))}
            {symbols.length ? (
              <div className="tw-chips in">
                {symbols.map((s) => (
                  <span key={s} className="on">
                    #{s}
                  </span>
                ))}
              </div>
            ) : null}
          </article>
        </div>
      ) : null}
    </main>
  );
}

const CSS = `
.tw{--ink:#161823;--mut:#8A8B91;--line:#EBEBED;--soft:#F1F1F2;--red:#FE2C55;min-height:100dvh;max-width:560px;margin:0 auto;background:#fff;color:var(--ink);font-family:Roboto,Arial,sans-serif;padding:0 0 calc(110px + env(safe-area-inset-bottom));-webkit-tap-highlight-color:transparent}
.tw button{font-family:inherit;color:inherit;cursor:pointer}
.tw-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;padding:max(8px,env(safe-area-inset-top)) 10px 8px;background:#fff}
.tw-icbtn{width:44px;height:44px;border:0;background:none;display:flex;align-items:center;justify-content:center;border-radius:999px}
.tw-prev{border:0;background:none;font-size:17px;font-weight:600;padding:8px 6px}
.tw-count{font-size:15px;font-weight:600}
.tw-media{display:flex;gap:10px;overflow-x:auto;padding:8px 14px 4px;scrollbar-width:none}
.tw-media::-webkit-scrollbar{display:none}
.tw-tile{position:relative;flex:none;width:94px;height:94px;border-radius:10px;overflow:hidden;border:0;background:var(--soft);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
.tw-tile img{width:100%;height:100%;object-fit:cover;display:block}
.tw-tile.add small{font-size:11px;color:var(--mut)}
.tw-badge{position:absolute;left:0;top:0;padding:3px 7px;border-bottom-right-radius:8px;background:rgba(0,0,0,.45);color:#fff;font-size:12px;font-weight:600}
.tw-x{position:absolute;right:4px;top:4px;width:22px;height:22px;border:0;border-radius:999px;background:rgba(0,0,0,.55);color:#fff!important;display:flex;align-items:center;justify-content:center;padding:0}
.tw-mk{position:absolute;left:4px;right:4px;bottom:4px;border:0;border-radius:6px;background:rgba(0,0,0,.55);color:#fff!important;font-size:10px;padding:3px 0}
.tw-spin{width:24px;height:24px;border-radius:999px;border:3px solid #D6D6DA;border-top-color:var(--red);animation:tw-rot .8s linear infinite}
@keyframes tw-rot{to{transform:rotate(360deg)}}
.tw-title{display:block;width:calc(100% - 28px);margin:14px 14px 0;padding:12px 0;border:0;border-bottom:1px solid var(--line);outline:none;background:none;font-size:17px;font-weight:600;line-height:1.4;font-family:inherit;color:var(--ink)}
.tw-title::placeholder,.tw-desc::placeholder{color:#A6A7AB;font-weight:500}
.tw-desc{display:block;width:calc(100% - 28px);margin:6px 14px 0;min-height:200px;padding:10px 0;border:0;outline:none;resize:none;background:none;font-size:16px;font-weight:400;line-height:1.75;font-family:inherit;color:var(--ink)}
.tw-desc::placeholder{font-weight:400}
.tw-tools{display:flex;align-items:center;gap:8px;padding:6px 14px 14px;border-bottom:1px solid var(--line)}
.tw-tool{width:44px;height:44px;border:0;border-radius:8px;background:var(--soft);font-size:19px;font-weight:600;display:flex;align-items:center;justify-content:center}
.tw-tool.end{margin-left:auto}
.tw-ai{height:44px;display:flex;align-items:center;gap:6px;padding:0 12px;border:0;border-radius:8px;background:#EAFAFA;color:#7FB4BB!important;font-size:15px;font-weight:500}
.tw-ai svg{color:#47C1CC}
.tw-ai.busy{opacity:.7}
.tw-rows{display:flex;flex-direction:column;padding:4px 0}
.tw-row{display:flex;align-items:center;gap:12px;min-height:58px;padding:0 14px;border:0;background:none;text-align:left;width:100%}
.tw-row>span{flex:1;font-size:16px;font-weight:600;min-width:0}
.tw-row em{font-style:normal;font-size:14px;color:var(--mut);max-width:42%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tw-row>svg:last-child{color:#A6A7AB;flex:none}
.tw-chips{display:flex;gap:8px;overflow-x:auto;padding:0 14px 10px;scrollbar-width:none}
.tw-chips::-webkit-scrollbar{display:none}
.tw-chips.in{padding:4px 0 8px;flex-wrap:wrap}
.tw-chips>*{flex:none;border:0;border-radius:6px;background:var(--soft);padding:9px 12px;font-size:14px;font-weight:600;white-space:nowrap}
.tw-chips>.on{background:#161823;color:#fff!important}
.tw-chips>.on.red{background:#FFE9EE;color:var(--red)!important}
.tw-bar{position:fixed;left:0;right:0;bottom:0;z-index:6;max-width:560px;margin:0 auto;display:flex;gap:12px;padding:10px 12px calc(12px + env(safe-area-inset-bottom));background:#fff}
.tw-bar.static{position:static;padding:8px 0 0;max-width:none}
.tw-draft,.tw-post{flex:1;height:52px;border:0;border-radius:999px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:17px;font-weight:600;text-decoration:none}
.tw-draft{background:var(--soft)}
.tw-post{background:var(--red);color:#fff!important}
.tw-post.wide{flex:none;width:100%;margin-top:10px}
.tw-draft:disabled,.tw-post:disabled{opacity:.6}
.tw-up{width:22px;height:22px;border-radius:999px;background:#fff;color:var(--red);display:flex;align-items:center;justify-content:center}
.tw-toast{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;max-width:88vw;padding:11px 16px;border-radius:12px;background:rgba(22,24,35,.92);color:#fff;font-size:14px;text-align:center}
.tw-toast.ok{background:#16A34A}
.tw-scrim{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;animation:tw-fade .2s}
.tw-sheet{width:100%;max-width:560px;max-height:82dvh;display:flex;flex-direction:column;background:#fff;border-radius:22px 22px 0 0;padding:18px 18px calc(20px + env(safe-area-inset-bottom));animation:tw-up .25s cubic-bezier(.2,.8,.2,1)}
@keyframes tw-fade{from{opacity:0}}
@keyframes tw-up{from{transform:translateY(40px);opacity:.6}}
.tw-sh-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}
.tw-sh-head strong{font-size:18px;font-weight:700;line-height:1.3}
.tw-sh-x{flex:none;width:40px;height:40px;border:0;border-radius:999px;background:var(--soft);display:flex;align-items:center;justify-content:center}
.tw-opts{display:flex;flex-direction:column}
.tw-opts.scroll{overflow-y:auto;min-height:0}
.tw-opt{display:flex;align-items:center;gap:16px;min-height:64px;padding:8px 2px;border:0;background:none;text-align:left;width:100%}
.tw-opt.sm{min-height:56px;gap:12px}
.tw-opt>span{flex:1;display:flex;flex-direction:column;gap:3px;font-size:17px;min-width:0}
.tw-opt small{font-size:13px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tw-radio{flex:none;width:26px;height:26px;border-radius:999px;border:1.5px solid #C9CACE;box-sizing:border-box;transition:all .15s}
.tw-radio.on{border:8px solid var(--red)}
.tw-check{flex:none;width:24px;height:24px;border-radius:7px;border:1.5px solid #C9CACE;box-sizing:border-box;position:relative}
.tw-check.on{background:var(--red);border-color:var(--red)}
.tw-check.on::after{content:"";position:absolute;left:7px;top:3px;width:6px;height:11px;border:solid #fff;border-width:0 2.5px 2.5px 0;transform:rotate(45deg)}
.tw-sym{flex:none;width:38px;height:38px;border-radius:999px;background:#EEF2FF;color:#3B4CB8;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}
.tw-search,.tw-area{width:100%;box-sizing:border-box;border:0;border-radius:10px;background:var(--soft);padding:13px 14px;font-size:16px;line-height:1.5;font-family:inherit;color:var(--ink);outline:none;margin:6px 0}
.tw-area{resize:none}
.tw-note{font-size:12px;color:var(--mut);margin-top:6px}
.tw-switch{appearance:none;-webkit-appearance:none;flex:none;width:46px;height:28px;border-radius:999px;background:#D6D6DA;position:relative;transition:background .2s;cursor:pointer;margin:0}
.tw-switch::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:999px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.tw-switch:checked{background:var(--red)}
.tw-switch:checked::after{transform:translateX(18px)}
.tw-full{position:fixed;inset:0;z-index:25;background:#fff;overflow-y:auto;max-width:560px;margin:0 auto}
.tw-desc.big{min-height:calc(100dvh - 80px);font-size:17px}
.tw-art{padding:6px 18px 40px}
.tw-art h1{margin:8px 0 10px;font-size:26px;line-height:1.25;font-weight:700}
.tw-art .dek{font-size:17px;line-height:1.6;color:#4B5563;margin:0 0 14px}
.tw-art p{font-size:17px;line-height:1.75;margin:0 0 16px}
.tw-art .cover{width:100%;border-radius:14px;margin:4px 0 16px;display:block}
.tw-cat{display:flex;gap:8px;align-items:center;font-size:13px;font-weight:600;color:#2F74EB}
.tw-cat b{padding:2px 6px;border-radius:4px;background:#DC2626;color:#fff;font-size:11px}
.tw-cat b.plus{background:#F59E0B}
.tw-done{min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center}
.tw-done strong{font-size:19px}
.tw-done-ic{width:72px;height:72px;border-radius:999px;background:#FFE9EE;color:var(--red);display:flex;align-items:center;justify-content:center}
.tw-done .tw-bar{width:100%;max-width:400px}
`;
