package api

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/ai"
	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/newsbot"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// NewsBotStore: akses database bot berita + panel admin (dipenuhi *store.PG).
// Dipisah dari store.Store agar implementasi uji tidak wajib menulis semua metode.
type NewsBotStore interface {
	newsbot.Store
	SetSetting(ctx context.Context, key string, v any, by string) error
	NewsBotRuns(ctx context.Context, limit int) ([]store.NewsBotRun, error)
	NewsBotItems(ctx context.Context, limit int) ([]store.NewsBotItem, error)
	NewsBotStats(ctx context.Context) (store.NewsBotStats, error)
}

func (s *Server) newsStore() (NewsBotStore, error) {
	ns, ok := s.Store.(NewsBotStore)
	if !ok {
		return nil, httpx.Unavailable("Fitur berita otomatis belum tersedia di penyimpanan ini.")
	}
	return ns, nil
}

// envList membaca daftar model dari env (dipisah koma) atau memakai bawaan.
func envList(k string, def ...string) []string {
	var out []string
	for _, p := range strings.Split(os.Getenv(k), ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		return def
	}
	return out
}

// newsBot menyusun bot: penulis memakai model Gemini yang lebih kuat, pemeriksa fakta model terpisah.
func (s *Server) newsBot(st NewsBotStore) (*newsbot.Bot, error) {
	if s.Cfg.GeminiKey == "" {
		return nil, httpx.Unavailable("GEMINI_API_KEY belum diatur; berita otomatis tidak bisa ditulis.")
	}
	meter := &newsbot.Meter{}
	mk := func(models []string, attempt time.Duration) *ai.Gemini {
		g := ai.NewGemini(s.Cfg.GeminiKey, models)
		g.Attempt = attempt
		g.HTTP = &http.Client{Timeout: 45 * time.Second}
		g.OnUsage = meter.Add
		return g
	}
	// Penulis: Flash-Lite dulu (cepat & tanpa "thinking", muat dalam batas 60 detik Vercel), Flash sebagai cadangan.
	writer := mk(envList("NEWSBOT_MODELS", "gemini-flash-lite-latest", "gemini-flash-latest"), 22*time.Second)
	checker := mk(envList("NEWSBOT_CHECK_MODELS", "gemini-flash-latest", "gemini-flash-lite-latest"), 18*time.Second)
	reader := mk(envList("NEWSBOT_READ_MODELS", "gemini-flash-lite-latest", "gemini-flash-latest"), 14*time.Second)
	bot := &newsbot.Bot{
		Store: st, Writer: writer, Checker: checker, Reader: reader, Meter: meter,
		Fetch:   &newsbot.Fetcher{HTTP: &http.Client{Timeout: 10 * time.Second, CheckRedirect: newsRedirect}},
		SiteURL: s.Cfg.SiteURL, Log: s.Log, Now: s.Now,
	}
	// Foto cover realistis: bank foto buatan Imagen (±60 foto, dibuat satu per jalan), disajikan lewat CDN media.
	if s.Cfg.MediaPublicURL != "" && os.Getenv("NEWSBOT_PHOTOS") != "off" {
		g := ai.NewGemini(s.Cfg.GeminiKey, nil)
		g.HTTP = &http.Client{Timeout: 25 * time.Second}
		bot.Images = imageGen{g: g, models: envList("NEWSBOT_IMAGE_MODEL", "gemini-2.5-flash-image")}
		base := s.Cfg.MediaPublicURL
		bot.MediaURL = func(id string) string { return base + "/media/" + id }
	}
	return bot, nil
}

// newsRedirect: pengalihan hanya ke domain sumber tepercaya, maksimal 5 kali.
func newsRedirect(req *http.Request, via []*http.Request) error {
	if len(via) >= 5 {
		return http.ErrUseLastResponse
	}
	for _, src := range newsbot.Sources {
		if newsbot.HostAllowed(req.URL.String(), src.Domain) {
			return nil
		}
	}
	return http.ErrUseLastResponse
}

func keyHash(k string) string {
	h := sha256.Sum256([]byte(k))
	return hex.EncodeToString(h[:])
}

// cronAllowed: header X-Newsbot-Key cocok dengan hash di app_settings "newsbot_cron" atau env NEWSBOT_CRON_KEY.
func (s *Server) cronAllowed(r *http.Request, st NewsBotStore) bool {
	got := strings.TrimSpace(r.Header.Get("X-Newsbot-Key"))
	if got == "" {
		got = strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	}
	if len(got) < 24 {
		return false
	}
	gh := keyHash(got)
	if env := os.Getenv("NEWSBOT_CRON_KEY"); env != "" && subtle.ConstantTimeCompare([]byte(gh), []byte(keyHash(env))) == 1 {
		return true
	}
	var c struct {
		KeySHA256 string `json:"key_sha256"`
	}
	if ok, err := st.Setting(r.Context(), "newsbot_cron", &c); err != nil || !ok || len(c.KeySHA256) != 64 {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(gh), []byte(strings.ToLower(c.KeySHA256))) == 1
}

// POST /v1/internal/newsbot/run — dipanggil penjadwal (Supabase pg_cron tiap 10 menit).
// Menulis paling banyak satu berita per panggilan bila jadwal per jam belum terpenuhi.
func (s *Server) newsBotCron(w http.ResponseWriter, r *http.Request) error {
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	if !s.cronAllowed(r, st) {
		return httpx.Unauthorized("Kunci penjadwal tidak valid.")
	}
	bot, err := s.newsBot(st)
	if err != nil {
		return err
	}
	// Tidak ikut batal bila pemanggil memutus koneksi; batas Vercel 60 detik.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 54*time.Second)
	defer cancel()
	res := bot.Run(ctx, newsbot.Options{Trigger: "cron"})
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, res)
	return nil
}

type newsBotSource struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Feed     string `json:"feed"`
	Mixed    bool   `json:"mixed"`
}

func newsBotSources() []newsBotSource {
	out := make([]newsBotSource, 0, len(newsbot.Sources))
	for _, src := range newsbot.Sources {
		out = append(out, newsBotSource{Name: src.Name, Category: src.Category, Feed: src.Feed, Mixed: src.Route})
	}
	return out
}

// GET /v1/admin/newsbot — pengaturan, statistik, bahan & log jalan terbaru.
func (s *Server) adminNewsBot(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "content.publish"); err != nil {
		return err
	}
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	set, err := newsbot.LoadSettings(r.Context(), st)
	if err != nil {
		return err
	}
	stats, err := st.NewsBotStats(r.Context())
	if err != nil {
		return err
	}
	items, err := st.NewsBotItems(r.Context(), 40)
	if err != nil {
		return err
	}
	runs, err := st.NewsBotRuns(r.Context(), 30)
	if err != nil {
		return err
	}
	var cron struct {
		KeySHA256 string `json:"key_sha256"`
	}
	hasKey, _ := st.Setting(r.Context(), "newsbot_cron", &cron)
	httpx.JSON(w, 200, map[string]any{
		"settings": set, "stats": stats, "items": items, "runs": runs, "sources": newsBotSources(),
		"categories": newsbot.Categories, "category_names": newsbot.CategoryNames,
		"ai_ready":  s.Cfg.GeminiKey != "",
		"scheduler": map[string]any{"key_set": (hasKey && len(cron.KeySHA256) == 64) || os.Getenv("NEWSBOT_CRON_KEY") != "", "every_minutes": 10},
	})
	return nil
}

// PUT /v1/admin/newsbot {enabled, per_hour, categories, publish}
func (s *Server) setNewsBot(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "content.publish"); err != nil {
		return err
	}
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	var in newsbot.Settings
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.PerHour < 1 || in.PerHour > 12 {
		return httpx.BadRequest("Berita per jam harus 1–12.")
	}
	in.Normalize()
	if err := st.SetSetting(r.Context(), "newsbot", in, claims(r).Sub); err != nil {
		return err
	}
	s.audit(r, "settings.newsbot", "newsbot", map[string]any{"after": in})
	httpx.JSON(w, 200, map[string]any{"settings": in})
	return nil
}

// POST /v1/admin/newsbot/run {category?} — tulis satu berita sekarang (abaikan jadwal & sakelar).
func (s *Server) runNewsBot(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "content.publish"); err != nil {
		return err
	}
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	var in struct {
		Category string `json:"category"`
	}
	if r.ContentLength > 0 {
		if err := httpx.Decode(r, &in); err != nil {
			return err
		}
	}
	if in.Category != "" && newsbot.CategoryNames[in.Category] == "" {
		return httpx.BadRequest("Kategori tidak dikenal.")
	}
	bot, err := s.newsBot(st)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 54*time.Second)
	defer cancel()
	res := bot.Run(ctx, newsbot.Options{Force: true, Category: in.Category, Trigger: "admin"})
	s.audit(r, "newsbot.run", res.Slug, map[string]any{"outcome": res.Outcome, "category": res.Category, "detail": res.Detail})
	httpx.JSON(w, 200, res)
	return nil
}

// GET /v1/admin/newsbot/feeds — cek setiap feed sumber dari server (status & jumlah item).
func (s *Server) newsBotFeeds(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "content.publish"); err != nil {
		return err
	}
	f := &newsbot.Fetcher{HTTP: &http.Client{Timeout: 10 * time.Second, CheckRedirect: newsRedirect}}
	type row struct {
		Name     string `json:"name"`
		Feed     string `json:"feed"`
		Category string `json:"category"`
		OK       bool   `json:"ok"`
		Items    int    `json:"items"`
		Latest   string `json:"latest,omitempty"`
		Newest   string `json:"newest_title,omitempty"`
		Error    string `json:"error,omitempty"`
	}
	out := make([]row, len(newsbot.Sources))
	done := make(chan struct{}, len(newsbot.Sources))
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	for i, src := range newsbot.Sources {
		go func(i int, src newsbot.Source) {
			defer func() { done <- struct{}{} }()
			rw := row{Name: src.Name, Feed: src.Feed, Category: src.Category}
			items, err := f.Feed(ctx, src)
			if err != nil {
				rw.Error = err.Error()
			} else {
				rw.OK, rw.Items = true, len(items)
				var newest newsbot.Item
				for _, it := range items {
					if it.Published.After(newest.Published) {
						newest = it
					}
				}
				if !newest.Published.IsZero() {
					rw.Latest, rw.Newest = newest.Published.Format(time.RFC3339), newest.Title
				}
			}
			out[i] = rw
		}(i, src)
	}
	for range newsbot.Sources {
		<-done
	}
	httpx.JSON(w, 200, map[string]any{"data": out})
	return nil
}

// imageGen menyambungkan model gambar Gemini ke bank foto bot (model cadangan dicoba bila gagal).
type imageGen struct {
	g      *ai.Gemini
	models []string
}

func (i imageGen) Image(ctx context.Context, prompt string) (string, []byte, error) {
	var last error
	for _, m := range i.models {
		if ctx.Err() != nil {
			break
		}
		mime, data, err := i.g.GenerateImage(ctx, m, prompt, "16:9")
		if err == nil {
			return mime, data, nil
		}
		last = err
	}
	return "", nil, last
}
