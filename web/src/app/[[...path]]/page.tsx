import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLayout } from "@/lib/layout";
import { matchRoute, pickBoard, prepare, safeNext } from "@/dc/pages";
import { loadBoard } from "@/boards/gen/registry";
import { api } from "@/lib/api";
import { currentUser, hasPlus, sessionToken, type SessionUser } from "@/lib/session";
import AuthDesktop, { type AuthStep } from "../auth/AuthDesktop";
import AdminDashboard from "../admin-dash/AdminDashboard";
import AdminShell from "../admin-dash/AdminShell";
import AdminApiKeys from "../admin-dash/AdminApiKeys";
import MarketDetailApp from "../market-app/MarketDetailApp";
import HomeApp from "../home-app/HomeApp";
import CategoryListApp, { sortCategories } from "../kategori-app/CategoryListApp";
import CategoryDetailApp, { loadCategoryDetail } from "../kategori-app/CategoryDetailApp";
import ArticleApp, { loadArticleApp } from "../berita-app/ArticleApp";
import { loadHomeApp } from "../home-app/data";
import { appNav, createFab } from "@/dc/app-nav";
import { getUnread } from "@/lib/me";
import MarketDetailDesktop from "../market-desk/MarketDetailDesktop";
import { deskTvSymbol } from "@/dc/market-bind";
import { getProfile, getWatchlist } from "@/lib/me";
import { adSliderHtml } from "@/dc/ad-slider";
import { coinLogo } from "@/dc/kit";
import { ApiError, safe } from "@/lib/api";
import { getBookmarks } from "@/lib/me";
import { adminApi } from "@/lib/admin";
import { articleJsonLd, homeJsonLd, ldJson } from "@/lib/jsonld";
import NotificationsDesktop from "../notifikasi/NotificationsDesktop";
import SiteHeader from "../site-header/SiteHeader";
import { getNotifications } from "@/lib/me";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, abs } from "@/lib/site";
import { isPlaceholderArticle } from "@/lib/seo-feed";

/** Daftar pantau bawaan Detail Market desktop untuk pengunjung tanpa watchlist. */
const DESK_POPULAR = ["XAUUSD", "BTCUSD", "ETHUSD", "IHSG", "BBCA", "USDIDR", "XAGUSD", "WTIUSD", "BBRI", "SOLUSD"];

type Props = { params: Promise<{ path?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Izin minimum per halaman admin (RBAC dari database); selain ini cukup akses panel. */
const PAGE_PERM: Record<string, string | string[]> = {
  "/admin/role": "rbac.manage",
  "/admin/komentar": "comments.moderate",
  "/admin/aktivitas": "audit.read",
  "/admin/pengguna": "users.read",
  "/admin/iklan": ["ads.manage", "revenue.read"],
  "/admin/pasar": ["market.read", "market.manage"],
  "/admin/simbol": ["market.read", "market.manage"],
  "/admin/laporan": "revenue.read",
  "/admin/newsletter": "content.publish",
  "/admin/live": ["content.breaking", "content.write"],
  "/admin/short": ["content.write", "content.publish", "content.breaking"],
  "/admin/versi": "content.write",
};

function flat(sp: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") out[k] = v;
  return out;
}

async function resolve(props: Props) {
  const { path = [] } = await props.params;
  const m = matchRoute(path);
  if (!m) notFound();
  const search = flat(await props.searchParams);

  // Panel admin: wajib masuk dengan peran redaksi/admin.
  let me: SessionUser | null = null;
  if (m.route.admin && !m.route.public) {
    me = await currentUser();
    if (!me || !me.is_staff) {
      const qs = new URLSearchParams(search).toString();
      redirect(`/admin/masuk?next=${encodeURIComponent("/" + path.join("/") + (qs ? `?${qs}` : ""))}`);
    }
    const perm = PAGE_PERM[m.route.path];
    const granted = me.permissions ?? [];
    if (perm && !(Array.isArray(perm) ? perm : [perm]).some((p) => granted.includes(p))) redirect("/admin?akses=ditolak");
  }
  // Situs: sesi pembaca (bila ada) untuk ikon akun, halaman akun, dan alur masuk/daftar.
  if (!m.route.admin) {
    me = await currentUser();
    const p = m.route.path;
    if (me && (p === "/masuk" || p === "/daftar")) redirect(safeNext(search.next) === "/" ? "/akun" : safeNext(search.next));
    if (!me && (p === "/akun" || p === "/pengaturan")) redirect(`/masuk?next=${encodeURIComponent(p)}`);
  }
  const layout = await getLayout();
  return { prepared: await prepare(m, layout, search, me), path };
}

/** Halaman pribadi/utilitas: tidak diindeks mesin pencari (tautannya tetap diikuti). */
const PRIVATE_PAGES = new Set(["/akun", "/pengaturan", "/masuk", "/daftar", "/verifikasi", "/notifikasi", "/tersimpan", "/watchlist", "/alert", "/offline", "/splash", "/selamat-datang"]);

/** Gambar pratinjau: foto sampul bila ada, selain itu kartu buatan /api/og (judul + kategori). */
const og = (t: string, k: string, s?: string) => `/api/og?${new URLSearchParams({ t, k, ...(s ? { s } : {}) })}`;
function share(title: string, description: string | undefined, url: string, image: string, type: "article" | "website" = "website", extra: Partial<Metadata> = {}): Metadata {
  // Ukuran hanya dinyatakan untuk kartu buatan /api/og (foto sampul ukurannya beragam).
  const images = [image.startsWith("/api/og") ? { url: image, width: 1200, height: 630, alt: title } : { url: image, alt: title }];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type, url, title, description, siteName: "OceanPedia", locale: "id_ID", images },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    ...extra,
  };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { path = [] } = await props.params;
  const sp = await props.searchParams;
  const ap = AUTH_PAGES[path.join("/")];
  if (ap) return { title: ap.title, robots: { index: false, follow: false } };
  if (path.length === 1 && path[0] === "kategori") return share("Kategori", "Semua kategori berita OceanPedia: forex, saham, komoditas, crypto, ekonomi, dan lainnya.", "/kategori", og("Semua kategori", SITE_NAME));
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const m = matchRoute(path);
  if (!m) return {};
  const robots = m.route.admin ? { index: false, follow: false } : undefined;
  if (path.length === 0) {
    const md = share(`${SITE_NAME} — ${SITE_TAGLINE}`, SITE_DESCRIPTION, "/", og(SITE_TAGLINE, SITE_NAME));
    return { ...md, title: { absolute: `${SITE_NAME} — ${SITE_TAGLINE}` } };
  }
  try {
    switch (m.route.path) {
      case "/berita/[slug]": {
        const a = await api.article(m.params.slug!);
        // Gambar: foto sampul, atau kartu /api/og bila tidak ada sampul / sampul masih gambar contoh.
        const img = a.cover_url && !isPlaceholderArticle(a) ? a.cover_url : og(a.title, a.category?.name ?? "Berita", a.author_name);
        const md = share(a.title, a.excerpt, abs(`/berita/${a.slug}`), img, "article", { authors: a.author_name ? [{ name: a.author_name, url: a.author_slug ? `/penulis/${a.author_slug}` : undefined }] : undefined, category: a.category?.name, keywords: a.tags?.map((t) => t.name) });
        // Open Graph artikel: waktu terbit, rubrik, dan tag (dipakai Google News, Facebook, LinkedIn).
        return { ...md, openGraph: { ...md.openGraph, type: "article", publishedTime: a.published_at, section: a.category?.name, tags: a.tags?.map((t) => t.name), authors: a.author_name ? [a.author_name] : undefined }, other: { "article:published_time": a.published_at } };
      }
      case "/kategori/[slug]": {
        const c = (await api.categories()).data.find((x) => x.slug === m.params.slug);
        if (!c) return { robots };
        return share(c.name, c.description, `/kategori/${c.slug}`, og(`Berita ${c.name} terbaru`, "Kategori"));
      }
      case "/penulis/[slug]": {
        const r = await api.author(m.params.slug!);
        return share(r.author.name, r.author.bio || r.author.title, `/penulis/${r.author.slug}`, og(r.author.name, "Penulis", r.author.title));
      }
      case "/topik/[slug]": {
        const r = await api.topic(m.params.slug!);
        return share(`#${r.topic.name}`, `Berita dan analisis terbaru seputar ${r.topic.name}.`, `/topik/${r.topic.slug}`, og(`#${r.topic.name}`, "Topik"));
      }
      case "/market/[symbol]": {
        const sym = m.params.symbol!.toUpperCase();
        const info = await api.instrument(sym);
        const q = info.quote;
        const px = q ? `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: q.price < 10 ? 4 : 2 }).format(q.price)} (${q.change_percent >= 0 ? "+" : ""}${q.change_percent.toFixed(2).replace(".", ",")}%)` : "";
        return share(`${sym} · ${info.instrument.name}`, `Harga, grafik, dan berita ${info.instrument.name}${px ? ` — ${px}` : ""}.`, `/market/${sym}`, og(`${info.instrument.name}${px ? ` · ${px}` : ""}`, sym, "Harga live, grafik & berita"));
      }
      case "/short": {
        const list = await api.shorts();
        const s = list.data.find((x) => x.id === one(sp.v)) ?? list.data[0];
        if (!s) break;
        return share(s.title, s.caption || "Ocean Short — video singkat seputar pasar.", `/short?v=${s.id}`, s.cover_url || og(s.title, "Ocean Short"), "website", s.video_url ? { openGraph: { type: "video.other", url: `/short?v=${s.id}`, title: s.title, description: s.caption, siteName: "OceanPedia", images: [{ url: s.cover_url || og(s.title, "Ocean Short"), width: 1200, height: 630 }], videos: [{ url: s.video_url }] } } : {});
      }
      case "/live": {
        const l = await api.live().catch(() => null);
        if (l) return share(`LIVE: ${l.title}`, "Liputan langsung OceanPedia.", "/live", og(l.title, "● LIVE"));
        break;
      }
    }
    const board = await loadBoard(pickBoard(m.route, await getLayout()));
    const pub = !m.route.admin && !m.route.path.startsWith("/plus/") && !PRIVATE_PAGES.has(m.route.path);
    return pub ? { ...share(board.title, undefined, m.route.path, og(board.title, "OceanPedia")), robots } : { title: board.title, robots: robots ?? { index: false, follow: true } };
  } catch {
    return { robots };
  }
}

/**
 * Halaman akun terbelah tanpa header & footer (semua perangkat; di ponsel panel biru disembunyikan):
 * /masuk, /daftar, /admin/masuk, serta langkah terpisah /masuk/verifikasi (kode OTP),
 * /lupa-sandi, dan /lupa-sandi/kode.
 */
const AUTH_PAGES: Record<string, { step: AuthStep; title: string; webOnly?: boolean }> = {
  masuk: { step: "login", title: "Masuk" },
  daftar: { step: "register", title: "Daftar" },
  "admin/masuk": { step: "admin", title: "Masuk ke admin" },
  "masuk/verifikasi": { step: "otp", title: "Verifikasi masuk" },
  "lupa-sandi": { step: "forgot", title: "Lupa kata sandi" },
  "lupa-sandi/kode": { step: "reset", title: "Atur kata sandi baru" },
};
async function authPage(path: string[]) {
  const a = AUTH_PAGES[path.join("/")];
  if (!a) return null;
  if (a.webOnly && (await getLayout()) === "app") return null; // ponsel: tetap board app (app-03)
  return a;
}

export default async function Page(props: Props) {
  const { path: raw = [] } = await props.params;
  const ap = await authPage(raw);
  if (ap) {
    const search = flat(await props.searchParams);
    if (ap.step === "login" || ap.step === "register") {
      if (await currentUser()) redirect(safeNext(search.next) === "/" ? "/akun" : safeNext(search.next));
    } else if (ap.step === "admin") {
      const me = await currentUser();
      if (me?.is_staff) redirect(safeNext(search.next).startsWith("/admin") ? safeNext(search.next) : "/admin");
    }
    return <AuthDesktop step={ap.step} search={search} />;
  }
  // Dashboard redaksi (/admin): tata letak baru berbasis React (sidebar + kartu), ramah ponsel.
  if (raw.length === 1 && raw[0] === "admin") {
    const me = await currentUser();
    if (!me || !me.is_staff) redirect("/admin/masuk?next=%2Fadmin");
    const [d, reports] = await Promise.all([adminApi.dashboard(), me.permissions?.includes("revenue.read") ? adminApi.reports() : Promise.resolve(null)]);
    const search = flat(await props.searchParams);
    return <AdminDashboard me={me} stats={d?.stats ?? null} review={d?.review ?? []} quota={d?.quota_daily ?? 800} reports={reports} denied={search.akses === "ditolak"} />;
  }
  // Admin → API publik: kunci API berita (izin rbac.manage).
  if (raw.length === 2 && raw[0] === "admin" && raw[1] === "api") {
    const me = await currentUser();
    if (!me || !me.is_staff) redirect("/admin/masuk?next=%2Fadmin%2Fapi");
    if (!me.permissions?.includes("rbac.manage")) redirect("/admin?akses=ditolak");
    const d = await adminApi.dashboard();
    return (
      <AdminShell me={me} stats={d?.stats ?? null} path="/admin/api" crumb="API publik">
        <AdminApiKeys />
      </AdminShell>
    );
  }
  // Beranda di ponsel (mode app): tata letak "12 Beranda" dari OceanPedia App Prototype, data nyata dari API.
  if (raw.length === 0 && (await getLayout()) === "app") {
    const me = await currentUser();
    const d = await loadHomeApp(me, me ? await getUnread() : 0);
    const nav = appNav("/") + (me?.permissions?.includes("content.write") ? createFab() : "");
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(homeJsonLd()) }} />
        <HomeApp d={d} navHtml={nav} />
      </>
    );
  }
  // Semua kategori: tata letak "35 Kategori" dari OceanPedia App Prototype (kartu 3 kolom, jumlah berita nyata).
  if (raw.length === 1 && raw[0] === "kategori") {
    const [me, cats] = await Promise.all([currentUser(), safe(api.categories(), { data: [] })]);
    const nav = appNav("/kategori") + (me?.permissions?.includes("content.write") ? createFab() : "");
    return <CategoryListApp cats={sortCategories(cats.data)} navHtml={nav} />;
  }
  // Detail kategori di ponsel: tata letak "16 Detail Kategori" dari OceanPedia App Prototype (desktop tetap papan web).
  if (raw.length === 2 && raw[0] === "kategori" && /^[a-z0-9-]{1,80}$/.test(raw[1]!) && (await getLayout()) === "app") {
    const search = flat(await props.searchParams);
    const [me, cats] = await Promise.all([currentUser(), safe(api.categories(), { data: [] })]);
    const cat = cats.data.find((c) => c.slug === raw[1]);
    if (!cat) notFound();
    const cursor = search.sebelum && !Number.isNaN(Date.parse(search.sebelum)) ? search.sebelum : "";
    const d = await loadCategoryDetail(cat, { cursor, token: me ? await sessionToken() : undefined, loggedIn: !!me });
    const nav = appNav("/kategori") + (me?.permissions?.includes("content.write") ? createFab() : "");
    return <CategoryDetailApp d={d} navHtml={nav} />;
  }
  // Detail berita di ponsel: tata letak "13 Detail Berita" dari OceanPedia App Prototype (desktop tetap papan web).
  // JSON-LD NewsArticle + breadcrumb tetap dipasang; metadata (canonical, OG) dari generateMetadata.
  if (raw.length === 2 && raw[0] === "berita" && /^[a-z0-9-]{1,200}$/.test(raw[1]!) && (await getLayout()) === "app") {
    const me = await currentUser();
    const token = me ? await sessionToken() : undefined;
    let a: Awaited<ReturnType<typeof api.article>>;
    try {
      a = await api.article(raw[1]!, token ? { token } : undefined);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }
    const bms = me ? await getBookmarks() : null;
    const d = await loadArticleApp(a, { plus: hasPlus(me), token, loggedIn: !!me, bookmarked: !!bms?.some((b) => b.slug === a.slug) });
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(articleJsonLd(a)) }} />
        <ArticleApp d={d} />
      </>
    );
  }
  // Detail Market di ponsel (mode app): tampilan trading gelap dengan candlestick interaktif.
  if (raw.length === 2 && raw[0] === "market" && /^[A-Za-z0-9]{1,12}$/.test(raw[1]!) && (await getLayout()) === "app") {
    const sym = raw[1]!.toUpperCase();
    const [info, cs, me, slider] = await Promise.all([safe(api.instrument(sym), null), safe(api.candles(sym, "4h", 42), { symbol: sym, interval: "4h", data: [] }), currentUser(), safe(api.adSlider("market"), { data: [] })]);
    if (!info) notFound();
    const short = ({ BTCUSD: "BTC/USD", ETHUSD: "ETH/USD", SOLUSD: "SOL/USD", BNBUSD: "BNB/USD", XRPUSD: "XRP/USD", DOGEUSD: "DOGE/USD", XAUUSD: "XAU/USD", USDIDR: "USD/IDR", EURIDR: "EUR/IDR", SGDIDR: "SGD/IDR" } as Record<string, string>)[sym] ?? sym;
    return <MarketDetailApp inst={info.instrument} quote={info.quote} candles={cs.data} news={info.news} logo={coinLogo(sym)} short={short} loggedIn={!!me} adsHtml={hasPlus(me) ? "" : adSliderHtml(slider.data, false)} />;
  }
  // Detail Market di desktop: ruang kerja grafik layar penuh tanpa header & footer situs
  // (grafik TradingView + panel daftar pantau & detail simbol + rel ikon).
  if (raw.length === 2 && raw[0] === "market" && /^[A-Za-z0-9]{1,12}$/.test(raw[1]!)) {
    const sym = raw[1]!.toUpperCase();
    const [info, cs, me, ins] = await Promise.all([safe(api.instrument(sym), null), safe(api.candles(sym, "1day", 400), { symbol: sym, interval: "1day", data: [] }), currentUser(), safe(api.instruments(), { data: [] })]);
    if (!info) notFound();
    const [wlRaw, pr] = me ? await Promise.all([getWatchlist(), getProfile()]) : [null, null];
    const wl = wlRaw ?? [];
    const pref = pr?.profile.preferences ?? {};
    const prefs = { panel: typeof pref.market_panel === "boolean" ? pref.market_panel : undefined, tab: pref.market_tab === "simulasi" || pref.market_tab === "pantau" ? (pref.market_tab as "simulasi" | "pantau") : undefined };
    const known = new Set(ins.data.map((i) => i.symbol));
    const listSyms = wl.length ? wl.map((w) => w.symbol) : DESK_POPULAR.filter((s) => known.has(s));
    const qs = listSyms.length ? await safe(api.quotes(listSyms.slice(0, 30)), { data: [] }) : { data: [] };
    const bySym = new Map(qs.data.map((x) => [x.instrument.symbol, x]));
    const list = listSyms.slice(0, 30).map((s) => bySym.get(s) ?? { instrument: ins.data.find((i) => i.symbol === s) ?? wl.find((w) => w.symbol === s)!, quote: null }).filter((x) => x.instrument);
    const logos: Record<string, string> = {};
    for (const i of [info.instrument, ...list.map((x) => x.instrument)]) {
      const l = coinLogo(i.symbol);
      if (l) logos[i.symbol] = l;
    }
    return (
      <MarketDetailDesktop
        inst={info.instrument}
        quote={info.quote}
        tvSymbol={deskTvSymbol(info.instrument)}
        candles={cs.data}
        news={info.news}
        list={list}
        listTitle={wl.length ? "Daftar pantau" : "Populer"}
        all={ins.data}
        logos={logos}
        loggedIn={!!me}
        watched={wl.some((w) => w.symbol === sym)}
        prefs={prefs}
      />
    );
  }
  // Notifikasi di desktop: halaman lebar dua kolom (filter jenis + daftar), bukan papan aplikasi ponsel.
  if (raw.length === 1 && raw[0] === "notifikasi" && (await getLayout()) === "web") {
    const me = await currentUser();
    if (!me) redirect(`/masuk?next=${encodeURIComponent("/notifikasi")}`);
    const n = await getNotifications();
    return (
      <>
        <SiteHeader path="/notifikasi" user={me} />
        <NotificationsDesktop initial={n?.data ?? []} counts={n?.counts ?? {}} name={me.full_name || me.email} />
      </>
    );
  }
  const m = matchRoute(raw);
  const shell = !!m?.route.admin && !m.route.public;
  const [{ prepared: p, path }, me, dash] = await Promise.all([resolve(props), shell ? currentUser() : null, shell ? adminApi.dashboard() : null]);
  const Board = p.board.Component;
  if (shell && me && p.board.kind === "admin") {
    // Semua halaman admin memakai kerangka baru (sidebar + header); header lama papan disembunyikan lewat CSS.
    const crumb = (p.title || p.board.title).replace(/^Admin\s*·\s*/, "") || "Admin";
    return (
      <AdminShell me={me} stats={dash?.stats ?? null} path={"/" + raw.join("/")} crumb={crumb} board>
        <Board key={`${p.boardId}:${path.join("/")}`} tpl={p.html} css={p.board.css} kind={p.board.kind} enhance={p.enhance} ctx={p.ctx} />
      </AdminShell>
    );
  }
  // Data terstruktur (JSON-LD): beranda → organisasi & situs; artikel → NewsArticle + breadcrumb.
  const ld = raw.length === 0 ? homeJsonLd() : m?.route.path === "/berita/[slug]" ? await safe(api.article(m.params.slug!).then(articleJsonLd), null) : null;
  return (
    <>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(ld) }} />}
      <Board
        key={`${p.boardId}:${path.join("/")}`}
        tpl={p.html}
        css={p.board.css}
        kind={p.board.kind}
        enhance={p.enhance}
        ctx={p.ctx}
      />
    </>
  );
}
