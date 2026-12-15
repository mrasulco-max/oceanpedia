package newsbot

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// Settings disimpan di app_settings kunci "newsbot" dan diatur dari Admin → Pengaturan.
type Settings struct {
	Enabled    bool     `json:"enabled"`
	PerHour    int      `json:"per_hour"`   // target berita per jam (1–12)
	Categories []string `json:"categories"` // kategori yang boleh diisi
	Publish    string   `json:"publish"`    // auto = langsung terbit | review = masuk antrean tinjau
}

// Normalize mengisi nilai bawaan dan membuang kategori tak dikenal.
func (s *Settings) Normalize() {
	if s.PerHour < 1 {
		s.PerHour = 2
	}
	if s.PerHour > 12 {
		s.PerHour = 12
	}
	var cats []string
	for _, c := range s.Categories {
		if slices.Contains(Categories, c) && !slices.Contains(cats, c) {
			cats = append(cats, c)
		}
	}
	if len(cats) == 0 {
		cats = slices.Clone(Categories)
	}
	s.Categories = cats
	if s.Publish != "review" {
		s.Publish = "auto"
	}
}

// Store adalah akses database yang dipakai bot (dipenuhi *store.PG).
type Store interface {
	Setting(ctx context.Context, key string, dst any) (bool, error)
	Instruments(ctx context.Context, symbols []string) ([]store.Instrument, error)
	NewsBotLock(ctx context.Context, ttl time.Duration) (bool, error)
	NewsBotUnlock(ctx context.Context) error
	NewsBotCounts(ctx context.Context, since time.Time) (map[string]int, error)
	NewsBotLast(ctx context.Context) (map[string]time.Time, error)
	NewsBotSeen(ctx context.Context, urls []string) (map[string]bool, error)
	NewsBotSourceTitles(ctx context.Context, since time.Time) ([]string, error)
	NewsBotRecentTitles(ctx context.Context, category string, since time.Time, limit int) ([]string, error)
	NewsBotRecord(ctx context.Context, r store.NewsBotRecord) error
	NewsBotPublish(ctx context.Context, p store.NewsBotPublication) (string, string, error)
	NewsBotLogRun(ctx context.Context, r store.NewsBotRun) error
}

// Meter menghitung token AI selama satu jalan (diisi lewat hook Gemini).
type Meter struct {
	mu      sync.Mutex
	In, Out int
	Model   string
}

func (m *Meter) Add(model string, in, out int) {
	if m == nil {
		return
	}
	m.mu.Lock()
	m.In += in
	m.Out += out
	if m.Model == "" {
		m.Model = model
	}
	m.mu.Unlock()
}

func (m *Meter) take() (string, int, int) {
	if m == nil {
		return "", 0, 0
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	model, in, out := m.Model, m.In, m.Out
	m.Model, m.In, m.Out = "", 0, 0
	return model, in, out
}

// Bot menjalankan satu siklus penulisan.
type Bot struct {
	Store    Store
	Writer   LLM
	Checker  LLM
	Reader   URLReader              // opsional
	Images   ImageGen               // opsional: pembuat foto cover AI (Imagen) untuk bank foto
	MediaURL func(id string) string // alamat publik media (CDN)
	Fetch    *Fetcher
	Meter    *Meter
	SiteURL  string
	Log      *slog.Logger
	Now      func() time.Time
}

// Options untuk satu jalan.
type Options struct {
	Force    bool   // abaikan jadwal & sakelar (tombol "Jalankan sekarang" di admin)
	Category string // paksa satu kategori
	Trigger  string // cron | admin
}

// Result adalah ringkasan satu jalan.
type Result struct {
	Outcome    string   `json:"outcome"`
	Category   string   `json:"category,omitempty"`
	Detail     string   `json:"detail,omitempty"`
	Title      string   `json:"title,omitempty"`
	Slug       string   `json:"slug,omitempty"`
	SourceURL  string   `json:"source_url,omitempty"`
	FeedErrors []string `json:"feed_errors,omitempty"`
	DurationMS int64    `json:"duration_ms"`
}

// Due: target per jam dibagi rata (2/jam → menit 0–29 minimal 1 berita, menit 30–59 minimal 2).
func Due(now time.Time, perHour, publishedThisHour int) bool {
	if perHour < 1 {
		return false
	}
	slot := 60 / perHour
	need := now.Minute()/slot + 1
	if need > perHour {
		need = perHour
	}
	return publishedThisHour < need
}

func (b *Bot) now() time.Time {
	if b.Now != nil {
		return b.Now()
	}
	return time.Now()
}

func (b *Bot) log() *slog.Logger {
	if b.Log != nil {
		return b.Log
	}
	return slog.Default()
}

// LoadSettings membaca pengaturan (bawaan bila belum ada).
func LoadSettings(ctx context.Context, st interface {
	Setting(ctx context.Context, key string, dst any) (bool, error)
}) (Settings, error) {
	s := Settings{PerHour: 2, Categories: slices.Clone(Categories), Publish: "auto"}
	if _, err := st.Setting(ctx, "newsbot", &s); err != nil {
		return s, err
	}
	s.Normalize()
	return s, nil
}

// Run menjalankan satu siklus: menulis paling banyak satu berita.
func (b *Bot) Run(ctx context.Context, o Options) (res Result) {
	start := b.now()
	defer func() { res.DurationMS = time.Since(start).Milliseconds() }()
	if o.Trigger == "" {
		o.Trigger = "cron"
	}
	set, err := LoadSettings(ctx, b.Store)
	if err != nil {
		return Result{Outcome: "error", Detail: "pengaturan: " + err.Error()}
	}
	if !set.Enabled && !o.Force {
		return Result{Outcome: "disabled"}
	}
	now := b.now().UTC()
	hourStart := now.Truncate(time.Hour)
	counts, err := b.Store.NewsBotCounts(ctx, hourStart)
	if err != nil {
		return Result{Outcome: "error", Detail: err.Error()}
	}
	total := 0
	for _, n := range counts {
		total += n
	}
	if !o.Force && !Due(now, set.PerHour, total) {
		return Result{Outcome: "not_due", Detail: fmt.Sprintf("%d/%d berita jam ini", total, set.PerHour)}
	}
	ok, err := b.Store.NewsBotLock(ctx, 2*time.Minute)
	if err != nil {
		return Result{Outcome: "error", Detail: err.Error()}
	}
	if !ok {
		return Result{Outcome: "busy", Detail: "jalan lain sedang berlangsung"}
	}
	defer func() {
		uctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		_ = b.Store.NewsBotUnlock(uctx)
	}()
	b.Meter.take() // reset

	res = b.cycle(ctx, set, counts, o)
	if res.Outcome != "not_due" && res.Outcome != "disabled" {
		lctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		detail := res.Detail
		if res.Title != "" {
			detail = res.Title + " — " + detail
		}
		if len(res.FeedErrors) > 0 {
			detail += " [feed gagal: " + strings.Join(res.FeedErrors, "; ") + "]"
		}
		if err := b.Store.NewsBotLogRun(lctx, store.NewsBotRun{Trigger: o.Trigger, Outcome: res.Outcome, Category: res.Category,
			Detail: clip(strings.TrimSpace(detail), 1000), DurationMS: int(time.Since(start).Milliseconds())}); err != nil {
			b.log().Warn("newsbot: gagal mencatat jalan", "err", err)
		}
	}
	return res
}

// order: kategori aktif, yang belum terisi jam ini lebih dulu, lalu yang paling lama tidak diisi.
func (b *Bot) order(ctx context.Context, set Settings, counts map[string]int, only string) []string {
	if only != "" {
		return []string{only}
	}
	last, _ := b.Store.NewsBotLast(ctx)
	cats := slices.Clone(set.Categories)
	sort.SliceStable(cats, func(i, j int) bool {
		ci, cj := counts[cats[i]] > 0, counts[cats[j]] > 0
		if ci != cj {
			return !ci
		}
		return last[cats[i]].Before(last[cats[j]])
	})
	// Kategori yang sudah terisi jam ini hanya dipakai bila semua kategori sudah terisi.
	var fresh []string
	for _, c := range cats {
		if counts[c] == 0 {
			fresh = append(fresh, c)
		}
	}
	if len(fresh) > 0 {
		return fresh
	}
	return cats
}

type candidate struct {
	it   Item
	text string
}

func (b *Bot) cycle(ctx context.Context, set Settings, counts map[string]int, o Options) Result {
	cats := b.order(ctx, set, counts, o.Category)
	recentSrc, _ := b.Store.NewsBotSourceTitles(ctx, b.now().Add(-48*time.Hour))
	var feedErrs []string
	tried := 0
	for _, cat := range cats {
		if remaining(ctx) < 35*time.Second || tried >= 3 {
			break
		}
		tried++
		items, errs := b.gather(ctx, cat)
		feedErrs = append(feedErrs, errs...)
		c, err := b.pick(ctx, cat, items, recentSrc)
		if err != nil {
			return Result{Outcome: "error", Category: cat, Detail: err.Error(), FeedErrors: feedErrs}
		}
		if c == nil {
			continue
		}
		r := b.write(ctx, set, cat, *c)
		r.FeedErrors = feedErrs
		return r
	}
	return Result{Outcome: "no_candidates", Category: strings.Join(cats, ","), Detail: "tidak ada bahan berita baru yang bisa dibaca", FeedErrors: feedErrs}
}

func remaining(ctx context.Context) time.Duration {
	if d, ok := ctx.Deadline(); ok {
		return time.Until(d)
	}
	return time.Hour
}

// gather mengambil semua feed kategori secara paralel.
func (b *Bot) gather(ctx context.Context, cat string) ([]Item, []string) {
	srcs := SourcesFor(cat)
	type out struct {
		items []Item
		err   string
	}
	ch := make(chan out, len(srcs))
	fctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	for _, s := range srcs {
		go func(s Source) {
			items, err := b.Fetch.Feed(fctx, s)
			if err != nil {
				ch <- out{err: fmt.Sprintf("%s (%s): %v", s.Name, hostOf(s.Feed), err)}
				return
			}
			ch <- out{items: items}
		}(s)
	}
	var all []Item
	var errs []string
	for range srcs {
		r := <-ch
		if r.err != "" {
			errs = append(errs, r.err)
		}
		all = append(all, r.items...)
	}
	return all, errs
}

func hostOf(raw string) string {
	if u, err := url.Parse(raw); err == nil {
		return u.Host
	}
	return raw
}

// pick memilih bahan terbaru yang belum pernah diproses, tidak mirip berita terbaru, dan teksnya terbaca.
func (b *Bot) pick(ctx context.Context, cat string, items []Item, recentSrc []string) (*candidate, error) {
	now := b.now()
	var pool []Item
	urls := []string{}
	seenLink := map[string]bool{}
	for _, it := range items {
		if it.Category != cat || seenLink[it.Link] {
			continue
		}
		age := it.Source.MaxAge
		if age == 0 {
			age = fresh
		}
		if it.Published.IsZero() || now.Sub(it.Published) > age || it.Published.After(now.Add(time.Hour)) {
			continue
		}
		seenLink[it.Link] = true
		pool = append(pool, it)
		urls = append(urls, it.Link)
	}
	if len(pool) == 0 {
		return nil, nil
	}
	seen, err := b.Store.NewsBotSeen(ctx, urls)
	if err != nil {
		return nil, err
	}
	sort.SliceStable(pool, func(i, j int) bool { return pool[i].Published.After(pool[j].Published) })
	attempts := 0
	for _, it := range pool {
		if seen[it.Link] {
			continue
		}
		dup := false
		for _, t := range recentSrc {
			if Similar(it.Title, t) >= 0.55 {
				dup = true
				break
			}
		}
		if dup {
			b.record(ctx, it, "duplicate", "mirip bahan berita lain dalam 48 jam terakhir", "", 0, 0)
			continue
		}
		if attempts >= 3 || remaining(ctx) < 32*time.Second {
			break
		}
		attempts++
		text := it.Content
		if len(text) < 800 {
			pctx, cancel := context.WithTimeout(ctx, 8*time.Second)
			page, err := b.Fetch.Page(pctx, it)
			cancel()
			if err == nil && len(page) > len(text) {
				text = page
			}
		}
		if len(text) < 700 && b.Reader != nil && remaining(ctx) > 40*time.Second {
			rctx, cancel := context.WithTimeout(ctx, 15*time.Second)
			got, _, err := b.Reader.ReadURL(rctx, it.Link)
			cancel()
			if err == nil && len(got) > len(text) {
				text = got
			}
		}
		if len(text) < 700 {
			b.record(ctx, it, "skipped", "teks sumber tidak bisa dibaca utuh", "", 0, 0)
			continue
		}
		return &candidate{it: it, text: clip(text, 12000)}, nil
	}
	return nil, nil
}

func (b *Bot) record(ctx context.Context, it Item, status, reason, articleID string, in, out int) {
	model := ""
	if b.Meter != nil {
		var i, o int
		model, i, o = b.Meter.take()
		in, out = in+i, out+o
	}
	rctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	err := b.Store.NewsBotRecord(rctx, store.NewsBotRecord{SourceURL: it.Link, SourceName: it.Source.Name, SourceTitle: clip(it.Title, 300),
		Category: it.Category, Status: status, Reason: clip(reason, 500), ArticleID: articleID, Model: model, TokensIn: in, TokensOut: out})
	if err != nil {
		b.log().Warn("newsbot: gagal mencatat bahan", "err", err)
	}
}

var (
	reMdImage = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`)
	reMdLink  = regexp.MustCompile(`\[([^\]]+)\]\([^)]*\)`)
	reURL     = regexp.MustCompile(`https?://\S+`)
)

// cleanBody membuang tautan/gambar/URL dan baris "Sumber:" buatan model; sistem menambah atribusi sendiri.
func cleanBody(s string) string {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = reMdImage.ReplaceAllString(s, "")
	s = reMdLink.ReplaceAllString(s, "$1")
	s = reURL.ReplaceAllString(s, "")
	var keep []string
	for _, p := range strings.Split(s, "\n") {
		l := strings.ToLower(strings.TrimSpace(strings.Trim(p, "*_ ")))
		if strings.HasPrefix(l, "sumber:") || strings.HasPrefix(l, "sumber berita:") {
			continue
		}
		keep = append(keep, strings.TrimRight(p, " "))
	}
	s = strings.Join(keep, "\n")
	s = reNL.ReplaceAllString(s, "\n\n")
	return strings.TrimSpace(s)
}

func (b *Bot) write(ctx context.Context, set Settings, cat string, c candidate) Result {
	it := c.it
	res := Result{Category: cat, SourceURL: it.Link}
	recent, _ := b.Store.NewsBotRecentTitles(ctx, cat, b.now().Add(-48*time.Hour), 25)
	var syms []string
	if ins, err := b.Store.Instruments(ctx, nil); err == nil {
		for _, i := range ins {
			syms = append(syms, i.Symbol)
		}
	}
	prompt := writerPrompt(it, c.text, cat, recent, syms)
	draft := func(extra string, limit time.Duration) (Draft, error) {
		wctx, cancel := context.WithTimeout(ctx, min(limit, remaining(ctx)-15*time.Second))
		defer cancel()
		var d Draft
		_, err := b.Writer.JSON(wctx, writerSystem, prompt+extra, draftSchema, &d)
		d.Judul = strings.TrimRight(strings.TrimSpace(d.Judul), ". ")
		d.Ringkasan = strings.TrimSpace(d.Ringkasan)
		d.Isi = cleanBody(d.Isi)
		return d, err
	}
	d, err := draft("", 28*time.Second)
	if err != nil {
		res.Outcome, res.Detail = "error", "penulis AI: "+err.Error()
		return res // tidak dicatat: bahan dicoba lagi di jalan berikutnya
	}
	res.Title = d.Judul
	switch {
	case !d.Layak:
		res.Outcome, res.Detail = "skipped", "tidak layak: "+d.Alasan
		b.record(ctx, it, "skipped", res.Detail, "", 0, 0)
		return res
	case d.Duplikat:
		res.Outcome, res.Detail = "duplicate", "sudah dimuat: "+d.Alasan
		b.record(ctx, it, "duplicate", res.Detail, "", 0, 0)
		return res
	}
	// Penjaga kedua: judul yang hampir sama dengan berita kategori ini dalam 48 jam terakhir tidak diterbitkan.
	for _, t := range recent {
		if Similar(d.Judul, t) >= 0.7 {
			res.Outcome, res.Detail = "duplicate", "judul mirip berita yang sudah terbit: "+t
			b.record(ctx, it, "duplicate", res.Detail, "", 0, 0)
			return res
		}
	}
	source := sourceHeader(it) + "\n" + it.Title + "\n" + it.Desc + "\n" + c.text
	// Draf yang terlalu mirip kalimat sumber ditulis ulang sekali (bila waktu cukup) dengan contoh frasa yang tersalin.
	if n := SharedRuns(d.Isi, c.text, 8); n > 2 && remaining(ctx) > 40*time.Second {
		extra := "\n\nCATATAN REVISI: draf sebelumnya terlalu mirip kalimat SUMBER. Contoh frasa yang tersalin: \"" +
			strings.Join(CopiedPhrases(d.Isi, c.text, 8, 5), "\"; \"") + "\". Tulis ulang SELURUH berita dengan struktur, urutan informasi, dan kalimat yang benar-benar berbeda; fakta dan angka tetap sama."
		if d2, err := draft(extra, 22*time.Second); err == nil && d2.Layak && !d2.Duplikat {
			d = d2
			res.Title = d.Judul
		}
	}
	if reason := validate(d); reason != "" {
		res.Outcome, res.Detail = "rejected", reason
		b.record(ctx, it, "rejected", reason, "", 0, 0)
		return res
	}
	draftText := d.Judul + "\n" + d.Ringkasan + "\n" + d.Isi
	if bad := UnsupportedNumbers(draftText, source); len(bad) > 0 {
		res.Outcome, res.Detail = "rejected", "angka tidak ada di sumber: "+strings.Join(first(bad, 6), ", ")
		b.record(ctx, it, "rejected", res.Detail, "", 0, 0)
		return res
	}
	if n := SharedRuns(d.Isi, c.text, 8); n > 2 {
		res.Outcome, res.Detail = "rejected", fmt.Sprintf("terlalu mirip kalimat sumber (%d rangkaian 8 kata sama)", n)
		b.record(ctx, it, "rejected", res.Detail, "", 0, 0)
		return res
	}
	vctx, cancel := context.WithTimeout(ctx, max(5*time.Second, min(22*time.Second, remaining(ctx)-4*time.Second)))
	var v Verdict
	_, err = b.Checker.JSON(vctx, checkSystem, checkPrompt(it, c.text, d), checkSchema, &v)
	cancel()
	if err != nil {
		res.Outcome, res.Detail = "error", "pemeriksa fakta: "+err.Error()
		return res
	}
	if !v.Lolos || len(v.Masalah) > 0 {
		res.Outcome, res.Detail = "rejected", "cek fakta: "+strings.Join(first(v.Masalah, 5), "; ")
		if len(v.Masalah) == 0 {
			res.Detail = "cek fakta: tidak lolos"
		}
		b.record(ctx, it, "rejected", res.Detail, "", 0, 0)
		return res
	}

	status := "published"
	if set.Publish == "review" {
		status = "review"
	}
	symSet := map[string]bool{}
	for _, s := range syms {
		symSet[s] = true
	}
	var symbols []string
	for _, s := range d.Simbol {
		s = strings.ToUpper(strings.TrimSpace(s))
		if symSet[s] && !slices.Contains(symbols, s) && len(symbols) < 3 {
			symbols = append(symbols, s)
		}
	}
	coverURL := b.cover(d.Judul, cat, it.Source.Name)
	ph, phURL := b.photo(ctx, cat)
	if ph != nil && phURL != "" {
		coverURL = &phURL
	}
	model, in, out := b.Meter.take()
	pub := store.NewsBotPublication{
		Title:       d.Judul,
		Excerpt:     clip(d.Ringkasan, 300),
		Body:        composeBody(d.Isi, it, ph != nil && phURL != ""),
		CoverURL:    coverURL,
		Category:    cat,
		Status:      status,
		Symbols:     symbols,
		Sources:     []store.NewsSource{{Name: it.Source.Name, URL: it.Link}},
		Reading:     readingMinutes(d.Isi),
		SlugBase:    Slug(d.Judul),
		PublishedAt: b.now().UTC(),
		Record: store.NewsBotRecord{SourceURL: it.Link, SourceName: it.Source.Name, SourceTitle: clip(it.Title, 300), Category: cat,
			Status: status, Model: model, TokensIn: in, TokensOut: out},
	}
	pctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 8*time.Second)
	defer cancel()
	_, slug, err := b.Store.NewsBotPublish(pctx, pub)
	if err != nil {
		res.Outcome, res.Detail = "error", "simpan: "+err.Error()
		return res
	}
	res.Outcome, res.Slug = status, slug
	res.Detail = fmt.Sprintf("sumber %s · token %d/%d", it.Source.Name, in, out)
	b.log().Info("newsbot: berita terbit", "slug", slug, "category", cat, "source", it.Link, "status", status)
	return res
}

func validate(d Draft) string {
	switch n := len([]rune(d.Judul)); {
	case n < 20:
		return "judul terlalu pendek"
	case n > 140:
		return "judul terlalu panjang"
	}
	if len([]rune(d.Ringkasan)) < 40 {
		return "ringkasan terlalu pendek"
	}
	if len(d.Isi) < 900 {
		return "isi terlalu pendek"
	}
	if len(d.Isi) > 9000 {
		return "isi terlalu panjang"
	}
	return ""
}

func composeBody(isi string, it Item, aiPhoto bool) string {
	src := fmt.Sprintf("**Sumber:** [%s](%s)", strings.ReplaceAll(it.Source.Name, "]", ""), it.Link)
	if !it.Published.IsZero() {
		t := it.Published.In(wib)
		src += fmt.Sprintf(" · terbit %d %s %d, %02d.%02d WIB", t.Day(), bulan[t.Month()-1][:3], t.Year(), t.Hour(), t.Minute())
	}
	if aiPhoto {
		src += "\n\n**Ilustrasi:** foto sampul dibuat AI, bukan foto dari peristiwa ini."
	}
	return isi + "\n\n" + src + "\n\nBerita ini disusun otomatis oleh Aurora AI dari sumber di atas dan lolos pemeriksaan fakta otomatis terhadap sumbernya. Informasi ini bukan saran investasi."
}

func (b *Bot) cover(title, cat, source string) *string {
	if b.SiteURL == "" {
		return nil
	}
	u := b.SiteURL + "/api/og?t=" + url.QueryEscape(title) + "&k=" + url.QueryEscape(CategoryNames[cat]) + "&s=" + url.QueryEscape("Aurora AI · Sumber: "+source)
	return &u
}

func readingMinutes(s string) int {
	n := len(strings.Fields(s))/200 + 1
	return max(1, n)
}

func first(v []string, n int) []string {
	if len(v) > n {
		return v[:n]
	}
	return v
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

var foldMap = map[rune]rune{'à': 'a', 'á': 'a', 'â': 'a', 'ä': 'a', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i', 'ï': 'i', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'ö': 'o', 'ù': 'u', 'ú': 'u', 'ü': 'u', 'ñ': 'n', 'ç': 'c'}

// Slug membuat slug URL (huruf kecil, angka, tanda hubung, maks. 80 karakter).
func Slug(s string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(s) {
		if f, ok := foldMap[r]; ok {
			r = f
		}
		switch {
		case r < unicode.MaxASCII && (unicode.IsLetter(r) || unicode.IsDigit(r)):
			b.WriteRune(r)
			dash = false
		case !dash && b.Len() > 0:
			b.WriteByte('-')
			dash = true
		}
		if b.Len() >= 80 {
			break
		}
	}
	out := strings.Trim(b.String(), "-")
	if len(out) > 80 {
		out = strings.Trim(out[:80], "-")
	}
	if out == "" {
		out = "berita"
	}
	return out
}

// ErrNoKey: kunci penjadwal belum dibuat.
var ErrNoKey = errors.New("kunci penjadwal berita belum diatur")
