/**
 * Enhancer panel redaksi lanjutan ("newsroom"): pulihkan versi, breaking & live blog, newsletter.
 * Semua lewat BFF /api/admin/* (izin diperiksa API).
 */
import { VIDEO_EXT } from "@/lib/short-media";
import type { Cleanup, Env } from "./enhancers";
import { armed, call, msg, onCapture, shrink, stop } from "./cms";
import { toast } from "./toast";

export function newsroom(host: HTMLElement, { router }: Env): Cleanup {
  let busy = false;
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } finally {
      busy = false;
    }
  };
  const done = (ok: boolean, data: Parameters<typeof msg>[0], okText: string, fb: string) => {
    if (!ok) return toast(host, msg(data, fb));
    toast(host, okText, "ok");
    router.refresh();
  };

  const off = onCapture(host, async (t, e) => {
    // ------------------------------------------------------------ riwayat versi
    const ver = t.closest<HTMLElement>("[data-ver]");
    if (ver) {
      stop(e);
      if (ver.dataset.ver === "copy") {
        const panel = host.querySelector<HTMLElement>('[data-ver-text]') ?? host;
        void navigator.clipboard?.writeText(panel.innerText.slice(0, 20000)).then(() => toast(host, "Teks versi disalin.", "ok"));
        return;
      }
      if (!armed(ver, `Ya, pulihkan v${ver.dataset.n}?`)) return;
      await run(async () => {
        const r = await call("POST", `articles/${ver.dataset.article}/versions/${ver.dataset.version}/restore`, {});
        done(r.ok, r.data, `v${ver.dataset.n} dipulihkan sebagai versi baru.`, "Gagal memulihkan versi.");
      });
      return;
    }
    // ------------------------------------------------------------ breaking & live
    // ------------------------------------------------------------ profil penulis
    const ap = t.closest<HTMLElement>('[data-ap="save"]');
    if (ap) {
      stop(e);
      const box = ap.closest<HTMLElement>("[data-author-profile]") ?? host;
      const v = (k: string) => (box.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-ap="${k}"]`)?.value ?? "").trim();
      const body = { name: v("name"), title: v("title"), bio: v("bio"), avatar_url: v("avatar_url") || null };
      if (body.name.length < 2) return void toast(host, "Nama tampilan minimal 2 karakter.");
      if (body.avatar_url && !/^https:\/\//.test(body.avatar_url)) return void toast(host, "URL foto harus diawali https://");
      await run(async () => {
        const r = await call("PUT", "author-profile", body);
        done(r.ok, r.data, "Profil penulis disimpan.", "Gagal menyimpan profil penulis.");
      });
      return;
    }
    // ------------------------------------------------------------ mode pemeliharaan
    const mt = t.closest<HTMLElement>("[data-mt]");
    if (mt) {
      stop(e);
      const box = mt.closest<HTMLElement>("[data-maintenance]") ?? host;
      const on = mt.dataset.mt === "on";
      const local = box.querySelector<HTMLInputElement>("[data-mt-until]")?.value ?? "";
      const message = (box.querySelector<HTMLInputElement>("[data-mt-msg]")?.value ?? "").trim();
      // Nilai datetime-local dibaca sebagai WITA (UTC+8).
      const until = local ? new Date(`${local.length === 16 ? `${local}:00` : local}+08:00`).toISOString() : null;
      if (on && until && Date.parse(until) <= Date.now()) return void toast(host, "Waktu selesai harus di masa depan.");
      if (on && !armed(mt, until ? "Ya, aktifkan?" : "Aktif tanpa batas waktu?")) return;
      await run(async () => {
        const r = await call("PUT", "maintenance", { enabled: on, until, message });
        done(r.ok, r.data, on ? "Mode pemeliharaan aktif." : "Mode pemeliharaan dimatikan. Situs kembali normal.", "Gagal menyimpan mode pemeliharaan.");
      });
      return;
    }
    // ------------------------------------------------------------ iklan Google (AdSense)
    const ga = t.closest<HTMLElement>("[data-gads]");
    if (ga) {
      stop(e);
      const on = ga.dataset.gads === "on";
      if (!on && !armed(ga, "Ya, matikan?")) return;
      await run(async () => {
        const r = await call("PUT", "google-ads", { enabled: on });
        done(r.ok, r.data, on ? "Iklan Google dinyalakan." : "Iklan Google dimatikan.", "Gagal menyimpan pengaturan iklan Google.");
      });
      return;
    }
    // ------------------------------------------------------------ berita otomatis Aurora AI
    const nb = t.closest<HTMLElement>("[data-nb]");
    if (nb) {
      stop(e);
      const box = nb.closest<HTMLElement>("[data-newsbot]") ?? host;
      const out = box.querySelector<HTMLElement>("[data-nb-out]");
      const say = (text: string) => {
        if (out) out.textContent = text;
      };
      const kind = nb.dataset.nb;
      if (kind === "save" || kind === "off") {
        const categories = [...box.querySelectorAll<HTMLInputElement>("[data-nb-cat]")].filter((c) => c.checked).map((c) => c.value);
        if (!categories.length) return void toast(host, "Pilih minimal satu kategori.");
        const body = {
          enabled: kind === "save",
          per_hour: Number(box.querySelector<HTMLSelectElement>("[data-nb-per]")?.value ?? 2),
          publish: box.querySelector<HTMLSelectElement>("[data-nb-publish]")?.value ?? "auto",
          categories,
        };
        if (kind === "off" && !armed(nb, "Ya, matikan?")) return;
        await run(async () => {
          const r = await call("PUT", "newsbot", body);
          done(r.ok, r.data, kind === "off" ? "Berita otomatis dimatikan." : `Berita otomatis aktif: ${body.per_hour} berita per jam.`, "Gagal menyimpan pengaturan berita otomatis.");
        });
        return;
      }
      if (kind === "run") {
        await run(async () => {
          const label = nb.textContent;
          nb.textContent = "Menulis… (±40 detik)";
          say("Aurora sedang membaca sumber, menulis, dan memeriksa fakta…");
          const r = await call("POST", "newsbot/run", {});
          nb.textContent = label;
          const d = r.data as { outcome?: string; title?: string; slug?: string; detail?: string };
          if (!r.ok) return void say(msg(r.data, "Gagal menjalankan penulis berita."));
          if (d.outcome === "published" || d.outcome === "review") {
            toast(host, d.outcome === "published" ? "Berita terbit." : "Berita masuk antrean tinjau.", "ok");
            router.refresh();
            return;
          }
          say(`Tidak ada berita terbit (${d.outcome ?? "?"}): ${d.title ? `${d.title} — ` : ""}${d.detail ?? ""}`);
          router.refresh();
        });
        return;
      }
      if (kind === "feeds") {
        await run(async () => {
          say("Memeriksa feed sumber dari server…");
          const r = await call("GET", "newsbot/feeds");
          if (!r.ok) return void say(msg(r.data, "Gagal memeriksa sumber."));
          const rows = (r.data.data as { name: string; category: string; ok: boolean; items: number; error?: string }[]) ?? [];
          const good = rows.filter((x) => x.ok).length;
          say(`${good}/${rows.length} feed terbaca. ` + rows.map((x) => `${x.name} (${x.category}): ${x.ok ? `${x.items} item` : `gagal — ${x.error ?? ""}`}`).join(" · "));
        });
        return;
      }
    }
    // ------------------------------------------------------------ migrasi database
    const mig = t.closest<HTMLElement>('[data-mig="run"]');
    if (mig) {
      stop(e);
      await run(async () => {
        const label = mig.textContent;
        mig.textContent = "Menjalankan…";
        const r = await call("POST", "migrations/run");
        mig.textContent = label;
        const res = r.data.result as { applied?: string[] } | undefined;
        const n = res?.applied?.length ?? 0;
        done(r.ok, r.data, n ? `${n} migrasi diterapkan.` : "Database sudah versi terbaru.", "Migrasi gagal. Lihat detail di kartu migrasi.");
        if (!r.ok) router.refresh();
      });
      return;
    }
    const sw = t.closest<HTMLElement>("[data-live-pin]");
    if (sw) {
      stop(e);
      const on = sw.getAttribute("aria-checked") !== "true";
      sw.setAttribute("aria-checked", String(on));
      sw.style.background = on ? "#4285F4" : "#DCE3EE";
      sw.style.justifyContent = on ? "flex-end" : "flex-start";
      return;
    }
    const lv = t.closest<HTMLElement>("[data-live]");
    if (lv && lv.dataset.live !== "body") {
      stop(e);
      const id = lv.dataset.id ?? "";
      await run(async () => {
        switch (lv.dataset.live) {
          case "extend": {
            const r = await call("POST", `breaking/${id}`, { hours: 2 });
            return done(r.ok, r.data, "Breaking diperpanjang 2 jam.", "Gagal memperpanjang breaking.");
          }
          case "end-breaking": {
            if (!armed(lv, "Ya, akhiri")) return;
            const r = await call("POST", `breaking/${id}`, { hours: 0 });
            return done(r.ok, r.data, "Breaking diakhiri. Artikel tetap terbit.", "Gagal mengakhiri breaking.");
          }
          case "edit-breaking":
            router.push(`/admin/tulis?id=${id}`);
            return;
          case "start": {
            const title = window.prompt("Judul live blog (mis. Perdagangan IHSG hari ini):")?.trim();
            if (!title) return;
            const symbol = window.prompt("Simbol untuk widget harga (opsional, mis. IHSG):")?.trim().toUpperCase() ?? "";
            const closes = new Date();
            closes.setHours(closes.getHours() + 8);
            const r = await call("POST", "live", { title, symbol, closes_at: closes.toISOString() });
            return done(r.ok, r.data, "Live blog dibuka.", "Gagal membuka live blog.");
          }
          case "post": {
            if (!id) return toast(host, "Buka live blog terlebih dahulu.");
            const ta = host.querySelector<HTMLTextAreaElement>('textarea[data-live="body"]');
            const body = ta?.value.trim() ?? "";
            if (!body) return toast(host, "Tulis isi pembaruan dulu.");
            const pinned = host.querySelector("[data-live-pin]")?.getAttribute("aria-checked") === "true";
            const r = await call("POST", `live/${id}/posts`, { body, kind: "update", pinned });
            if (r.ok && ta) ta.value = "";
            return done(r.ok, r.data, "Pembaruan terkirim.", "Gagal mengirim pembaruan.");
          }
          case "pin": {
            const r = await call("PATCH", `live/posts/${id}`, { pinned: lv.dataset.on === "1" });
            return done(r.ok, r.data, lv.dataset.on === "1" ? "Disematkan." : "Sematan dilepas.", "Gagal memperbarui.");
          }
          case "del": {
            if (!armed(lv, "Yakin?")) return;
            const r = await call("DELETE", `live/posts/${id}`);
            return done(r.ok, r.data, "Pembaruan dihapus.", "Gagal menghapus.");
          }
          case "end": {
            if (!armed(lv, "Ya, tutup")) return;
            const r = await call("POST", `live/${id}/end`, {});
            return done(r.ok, r.data, "Live blog ditutup.", "Gagal menutup live blog.");
          }
        }
      });
      return;
    }
    // ------------------------------------------------------------ Ocean Short (admin)
    const sa = t.closest<HTMLElement>("[data-sha]");
    if (sa) {
      stop(e);
      const id = sa.dataset.id ?? "";
      await run(async () => {
        switch (sa.dataset.sha) {
          case "create": {
            const v = (k: string) => (host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-shf="${k}"]`)?.value ?? "").trim();
            if (v("id")) return toast(host, "Sedang mode edit — pakai “Simpan perubahan” atau “Batal edit”.");
            const title = v("title");
            if (title.length < 4) return toast(host, "Judul minimal 4 karakter.");
            const status = sa.dataset.status === "draft" ? "draft" : sa.dataset.status === "review" ? "review" : "published";
            const r = await call("POST", "shorts", { title, caption: v("caption"), video_url: v("video"), cover_url: v("cover"), symbol: v("symbol").toUpperCase(), duration_s: Math.max(0, Math.round(Number(v("duration")) || 0)), status });
            const st = (r.data as { status?: string }).status;
            const okMsg = st === "draft" ? "Short disimpan sebagai draf." : st === "review" ? "Short diajukan — menunggu admin." : "Short ditayangkan.";
            return done(r.ok, r.data, okMsg, "Gagal menyimpan short.");
          }
          case "edit": {
            const row = sa.closest<HTMLElement>("[data-sh-json]");
            const raw = row?.dataset.shJson;
            if (!raw) return toast(host, "Data short tidak ditemukan.");
            let data: { id: string; title: string; caption: string; video_url: string; cover_url: string; symbol: string; duration_s: number };
            try {
              data = JSON.parse(raw) as typeof data;
            } catch {
              return toast(host, "Data short rusak.");
            }
            const set = (k: string, val: string) => {
              const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-shf="${k}"]`);
              if (el) el.value = val;
            };
            set("id", data.id);
            set("title", data.title);
            set("caption", data.caption);
            set("video", data.video_url);
            set("cover", data.cover_url);
            set("symbol", data.symbol);
            set("duration", String(data.duration_s || ""));
            const titleEl = host.querySelector<HTMLElement>("[data-sh-form-title]");
            if (titleEl) titleEl.textContent = "Edit short";
            host.querySelectorAll<HTMLButtonElement>('[data-sha="create"]').forEach((b) => (b.hidden = true));
            host.querySelectorAll<HTMLButtonElement>('[data-sha="save-edit"], [data-sha="cancel-edit"]').forEach((b) => (b.hidden = false));
            host.querySelector<HTMLElement>("[data-sh-form]")?.scrollIntoView({ behavior: "smooth", block: "start" });
            return toast(host, "Mode edit — ubah lalu Simpan perubahan.", "ok");
          }
          case "cancel-edit": {
            const set = (k: string, val = "") => {
              const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-shf="${k}"]`);
              if (el) el.value = val;
            };
            set("id");
            set("title");
            set("caption");
            set("video");
            set("cover");
            set("symbol");
            set("duration");
            const titleEl = host.querySelector<HTMLElement>("[data-sh-form-title]");
            if (titleEl) titleEl.textContent = "Posting short video";
            host.querySelectorAll<HTMLButtonElement>('[data-sha="create"]').forEach((b) => (b.hidden = false));
            host.querySelectorAll<HTMLButtonElement>('[data-sha="save-edit"], [data-sha="cancel-edit"]').forEach((b) => (b.hidden = true));
            return;
          }
          case "save-edit": {
            const v = (k: string) => (host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-shf="${k}"]`)?.value ?? "").trim();
            const editId = v("id");
            if (!editId) return toast(host, "Tidak ada short yang sedang diedit.");
            const title = v("title");
            if (title.length < 4) return toast(host, "Judul minimal 4 karakter.");
            const r = await call("PUT", `shorts/${editId}`, {
              title,
              caption: v("caption"),
              video_url: v("video"),
              cover_url: v("cover"),
              symbol: v("symbol").toUpperCase(),
              duration_s: Math.max(0, Math.round(Number(v("duration")) || 0)),
            });
            return done(r.ok, r.data, "Short diperbarui.", "Gagal memperbarui short.");
          }
          case "delete": {
            if (!armed(sa, "Hapus permanen?")) return;
            const r = await call("DELETE", `shorts/${id}`, {});
            return done(r.ok, r.data, "Short dihapus.", "Gagal menghapus short.");
          }
          case "publish":
          case "submit":
          case "draft":
          case "archive": {
            const status = sa.dataset.sha === "archive" ? "archived" : sa.dataset.sha === "draft" ? "draft" : sa.dataset.sha === "submit" ? "review" : "published";
            if (status === "archived" && !armed(sa, "Yakin?")) return;
            const r = await call("POST", `shorts/${id}/status`, { status });
            const okMsg = status === "published" ? "Short disetujui & ditayangkan." : status === "review" ? "Short diajukan — menunggu admin." : status === "draft" ? "Short dijadikan draf." : "Short diarsipkan.";
            return done(r.ok, r.data, okMsg, "Gagal mengubah status.");
          }
          case "c-visible":
          case "c-hidden": {
            const status = sa.dataset.sha === "c-visible" ? "visible" : "hidden";
            const r = await call("POST", `short-comments/${id}/status`, { status });
            return done(r.ok, r.data, status === "visible" ? "Komentar ditampilkan." : "Komentar disembunyikan.", "Gagal memoderasi komentar.");
          }
        }
      });
      return;
    }
    // ------------------------------------------------------------ permintaan masuk (Student, data pribadi, iklan)
    const rq = t.closest<HTMLElement>("[data-req]");
    if (rq) {
      stop(e);
      const st = rq.dataset.status!;
      if ((st === "rejected" || st === "lost") && !armed(rq, "Yakin?")) return;
      const note = st === "rejected" ? window.prompt("Alasan (opsional, dikirim ke pemohon):")?.trim() ?? "" : "";
      await run(async () => {
        const r = await call("POST", `requests/${rq.dataset.req}/${rq.dataset.id}`, { status: st, note });
        done(r.ok, r.data, "Permintaan diperbarui. Pemohon mendapat notifikasi.", "Gagal memperbarui permintaan.");
      });
      return;
    }
    // ------------------------------------------------------------ konten: ekspor CSV
    const ex = t.closest<HTMLElement>("[data-cnt-export]");
    if (ex) {
      stop(e);
      await run(async () => {
        const r = await call("GET", `articles?status=${encodeURIComponent(ex.dataset.cntExport ?? "")}&limit=100`);
        if (!r.ok) return void toast(host, msg(r.data, "Gagal mengambil data."));
        const rows = ((r.data as { data?: Record<string, unknown>[] }).data ?? []) as Record<string, unknown>[];
        const cols = ["title", "status", "category_name", "author_name", "is_breaking", "is_premium", "view_count", "published_at", "updated_at", "slug"];
        const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const csv = [cols.join(","), ...rows.map((x) => cols.map((c) => q(x[c])).join(","))].join("\r\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
        a.download = `konten-${ex.dataset.cntExport || "semua"}-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast(host, `${rows.length} artikel diekspor.`, "ok");
      });
      return;
    }
    // ------------------------------------------------------------ live blog: sisipkan blok ke isi pembaruan
    const ins = t.closest<HTMLElement>("[data-live-insert]");
    if (ins) {
      stop(e);
      const ta = host.querySelector<HTMLTextAreaElement>('textarea[data-live="body"]');
      if (!ta) return;
      let add = "";
      if (ins.dataset.liveInsert === "harga") {
        const sym = window.prompt("Simbol harga (mis. IHSG, BBCA, BTCUSD):")?.trim().toUpperCase();
        if (!sym) return;
        add = `[harga:${sym}]`;
      } else if (ins.dataset.liveInsert === "kutipan") {
        const q = window.prompt("Kutipan narasumber:")?.trim();
        if (!q) return;
        const who = window.prompt("Nama narasumber:")?.trim() ?? "";
        add = `> “${q}”${who ? ` — ${who}` : ""}`;
      } else add = "- ";
      ta.value = (ta.value.trim() ? ta.value.trimEnd() + "\n" : "") + add;
      ta.focus();
      return;
    }
    // ------------------------------------------------------------ newsletter
    const nl = t.closest<HTMLElement>("[data-nl]");
    if (nl && (nl.dataset.nl === "save" || nl.dataset.nl === "save-send" || nl.dataset.nl === "send")) {
      stop(e);
      await run(async () => {
        if (nl.dataset.nl === "send") {
          if (!armed(nl, "Kirim ke semua?")) return;
          const r = await call("POST", `newsletter/issues/${nl.dataset.id}/send`, {});
          return done(r.ok, r.data, `Newsletter terkirim ke ${(r.data as { recipients?: number }).recipients ?? 0} pelanggan.`, "Gagal mengirim newsletter.");
        }
        const val = (k: string) => host.querySelector<HTMLInputElement>(`[data-nl="${k}"]`)?.value.trim() ?? "";
        const ids = [...host.querySelectorAll<HTMLInputElement>('input[data-nl="article"]:checked')].map((x) => x.value);
        const send = nl.dataset.nl === "save-send";
        if (send && !armed(nl, "Kirim ke semua pelanggan?")) return;
        const r = await call("POST", "newsletter/issues", { list: val("list"), subject: val("subject"), intro: val("intro"), article_ids: ids, send });
        done(r.ok, r.data, send ? "Newsletter terkirim." : "Draf edisi disimpan.", "Gagal menyimpan edisi.");
      });
    }
  });
  // Unggah sampul short → isi URL sampul.
  const onChange = async (e: Event) => {
    // Konten: saring baris per kategori/penulis & tugaskan editor.
    const sel = e.target instanceof HTMLSelectElement ? e.target : null;
    if (sel?.matches("[data-cnt-filter]")) {
      // Saringan berlaku ke semua halaman: muat ulang tabel dari halaman 1.
      const cat = host.querySelector<HTMLSelectElement>('[data-cnt-filter="cat"]')?.value ?? "";
      const au = host.querySelector<HTMLSelectElement>('[data-cnt-filter="author"]')?.value ?? "";
      const u = new URL(location.href);
      for (const k of ["halaman", "id", "kategori", "penulis"]) u.searchParams.delete(k);
      if (cat) u.searchParams.set("kategori", cat);
      if (au) u.searchParams.set("penulis", au);
      router.push(u.pathname + u.search);
      return;
    }
    if (sel?.matches("[data-cnt-assign]") && sel.value) {
      const name = sel.selectedOptions[0]?.textContent ?? "";
      const r = await call("POST", `articles/${sel.dataset.cntAssign}/assign`, { user_id: sel.value });
      if (!r.ok) {
        sel.value = "";
        return toast(host, msg(r.data, "Gagal menugaskan."));
      }
      toast(host, `Ditugaskan ke ${name.split(" · ")[0]}. Notifikasi terkirim.`, "ok");
      return;
    }
    const vf = e.target instanceof HTMLInputElement && e.target.matches('[data-shf="video-file"]') ? e.target : null;
    if (vf?.files?.[0]) return void uploadVideo(vf, vf.files[0]);
    const f = e.target instanceof HTMLInputElement && e.target.matches('[data-shf="cover-file"]') ? e.target : null;
    const file = f?.files?.[0];
    if (!f || !file) return;
    toast(host, "Mengunggah sampul…");
    const fd = new FormData();
    fd.append("file", await shrink(file), file.name);
    const r = await call("POST", "media", fd);
    f.value = "";
    if (!r.ok) return toast(host, msg(r.data, "Gagal mengunggah sampul."));
    const inp = host.querySelector<HTMLInputElement>('[data-shf="cover"]');
    if (inp) inp.value = String(r.data.url ?? "");
    toast(host, "Sampul terunggah.", "ok");
  };
  // Video Ocean Short: diunggah langsung dari peramban ke Vercel Blob (token sekali pakai dari /api/admin/shorts/upload).
  let uploading = false;
  const uploadVideo = async (input: HTMLInputElement, file: File) => {
    input.value = "";
    if (uploading) return toast(host, "Tunggu unggahan sebelumnya selesai.");
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const type = (file.type && file.type !== "application/octet-stream" ? file.type : VIDEO_EXT[ext]) ?? "";
    if (!UPLOAD_TYPES.includes(type)) return toast(host, "Format tidak dikenal. Gunakan MP4, MOV, WebM, M4V, 3GP, MKV, AVI, OGV, atau MPEG.");
    if (file.size > 500 * 1024 * 1024) return toast(host, "Ukuran video maksimal 500 MB.");
    // Pastikan browser bisa memutar video ini (codec), agar pembaca tidak melihat layar kosong.
    toast(host, "Memeriksa video…");
    const probe = await probeVideo(file);
    if (!probe.ok) return toast(host, `Video ini tidak bisa diputar di browser (${type.replace("video/", "").toUpperCase()}${probe.why ? `: ${probe.why}` : ""}). Ubah ke MP4 (H.264 + AAC) lalu unggah lagi — mis. lewat CapCut, HandBrake, atau fitur ekspor galeri ponsel.`);
    const box = host.querySelector<HTMLElement>("[data-shv-progress]");
    const bar = host.querySelector<HTMLElement>("[data-shv-bar]");
    const label = host.querySelector<HTMLElement>("[data-shv-label]");
    const setP = (pct: number, text: string) => {
      if (box) box.hidden = false;
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      if (label) label.textContent = text;
    };
    uploading = true;
    const btns = host.querySelectorAll<HTMLButtonElement>('[data-sha="create"]');
    btns.forEach((b) => (b.disabled = true));
    setP(0, `Mengunggah ${file.name}… 0%`);
    try {
      const { upload } = await import("@vercel/blob/client");
      const safe = file.name.toLowerCase().replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || `video.${ext || "mp4"}`;
      const blob = await upload(`shorts/${safe}`, file, {
        access: "public",
        handleUploadUrl: "/api/admin/shorts/upload",
        contentType: type,
        multipart: file.size > 50 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => setP(percentage, `Mengunggah ${file.name}… ${Math.round(percentage)}%`),
      });
      const inp = host.querySelector<HTMLInputElement>('[data-shf="video"]');
      if (inp) inp.value = blob.url;
      // Durasi otomatis dari metadata video bila kolom durasi masih kosong.
      const dur = host.querySelector<HTMLInputElement>('[data-shf="duration"]');
      if (dur && !dur.value && probe.duration) dur.value = String(Math.round(probe.duration));
      setP(100, `Video terunggah: ${file.name}`);
      toast(host, "Video terunggah. Lengkapi judul lalu simpan.", "ok");
    } catch (err) {
      setP(0, "Unggahan gagal.");
      toast(host, err instanceof Error && err.message ? `Gagal mengunggah video: ${err.message}` : "Gagal mengunggah video.");
    } finally {
      uploading = false;
      btns.forEach((b) => (b.disabled = false));
    }
  };
  host.addEventListener("change", onChange);
  return () => {
    off();
    host.removeEventListener("change", onChange);
  };
}

/** Jenis berkas video yang boleh diunggah (harus sama dengan /api/admin/shorts/upload). */
const UPLOAD_TYPES = ["video/mp4", "video/x-m4v", "video/quicktime", "video/webm", "video/ogg", "video/3gpp", "video/3gpp2", "video/x-matroska", "video/x-msvideo", "video/avi", "video/mpeg"];

/** Coba muat video di browser ini: lolos bila metadata & bingkai gambar terbaca (codec didukung). */
function probeVideo(file: File): Promise<{ ok: boolean; duration: number; why?: string }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    let done = false;
    const end = (r: { ok: boolean; duration: number; why?: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => end({ ok: false, duration: 0, why: "tidak terbaca" }), 15000);
    v.muted = true;
    v.preload = "metadata";
    v.playsInline = true;
    v.onloadeddata = v.onloadedmetadata = () => {
      if (v.videoWidth > 0 && v.videoHeight > 0) end({ ok: true, duration: Number.isFinite(v.duration) ? v.duration : 0 });
    };
    v.onerror = () => end({ ok: false, duration: 0, why: v.error?.code === 4 ? "codec tidak didukung" : "berkas rusak" });
    v.src = url;
  });
}
