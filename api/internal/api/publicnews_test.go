package api

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// newsFake: fake + metode NewsBotStore yang dipakai uji (sisanya nil → panik bila terpanggil).
type newsFake struct {
	*fake
	NewsBotStore
	rows    []store.PublicArticle
	filters []store.PublicNewsFilter
	cron    string
}

func (n *newsFake) Setting(_ context.Context, key string, dst any) (bool, error) {
	if key == "newsbot_cron" && n.cron != "" {
		b, _ := json.Marshal(map[string]string{"key_sha256": keyHash(n.cron)})
		return true, json.Unmarshal(b, dst)
	}
	return false, nil
}
func (n *newsFake) Instruments(context.Context, []string) ([]store.Instrument, error) {
	return nil, nil
}
func (n *newsFake) PublicNews(_ context.Context, f store.PublicNewsFilter) ([]store.PublicArticle, error) {
	n.filters = append(n.filters, f)
	if f.Limit < len(n.rows) {
		return n.rows[:f.Limit], nil
	}
	return n.rows, nil
}
func (n *newsFake) PublicNewsBySlug(_ context.Context, slug string) (store.PublicArticle, error) {
	for _, r := range n.rows {
		if r.Slug == slug {
			return r, nil
		}
	}
	return store.PublicArticle{}, notFoundNews
}

var notFoundNews = httpx.NotFound("Berita tidak ditemukan.")

func newsTest(t *testing.T) (*newsFake, *Server) {
	s, _ := newTest(t)
	nf := &newsFake{fake: s.Store.(*fake)}
	t0 := time.Date(2026, 12, 15, 1, 0, 0, 0, time.UTC)
	body := "isi"
	for i, slug := range []string{"b", "a"} {
		nf.rows = append(nf.rows, store.PublicArticle{ID: "1b4e28ba-2fa1-11d2-883f-0016d3cca42" + string(rune('7'+i)), Slug: slug, Title: "Judul " + slug, Content: &body,
			Category: store.Category{Slug: "crypto", Name: "Crypto"}, AI: true, Sources: []store.NewsSource{{Name: "CoinDesk", URL: "https://coindesk.com/x"}},
			PublishedAt: t0.Add(-time.Duration(i) * time.Minute), UpdatedAt: t0})
	}
	s.Store = nf
	s.Cfg.SiteURL = "https://site.test"
	return nf, s
}

func TestPublicNewsListCursorETagCORS(t *testing.T) {
	nf, s := newsTest(t)
	h := s.Handler()
	w := do(h, "GET", "/v1/public/news?limit=2&category=Crypto&ai=true", "", "Origin", "https://bisnis.example")
	if w.Code != 200 || w.Header().Get("Access-Control-Allow-Origin") != "*" || w.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Fatalf("%d %v", w.Code, w.Header())
	}
	var out struct {
		Data []struct {
			Slug    string `json:"slug"`
			URL     string `json:"url"`
			AI      bool   `json:"ai_generated"`
			Sources []struct{ Name string }
		} `json:"data"`
		Next *string `json:"next_cursor"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || len(out.Data) != 2 || out.Data[0].URL != "https://site.test/berita/b" || !out.Data[0].AI || out.Data[0].Sources[0].Name != "CoinDesk" || out.Next == nil {
		t.Fatalf("%s", w.Body)
	}
	if f := nf.filters[0]; f.Category != "crypto" || f.AIOnly == nil || !*f.AIOnly || f.Limit != 2 {
		t.Fatalf("filter %+v", f)
	}
	// Kursor halaman berikut.
	do(h, "GET", "/v1/public/news?cursor="+*out.Next, "")
	if f := nf.filters[1]; f.Before == nil || f.BeforeID != nf.rows[1].ID {
		t.Fatalf("cursor filter %+v", f)
	}
	// ETag → 304 untuk polling tanpa perubahan.
	tag := w.Header().Get("ETag")
	if w2 := do(h, "GET", "/v1/public/news?limit=2&category=Crypto&ai=true", "", "If-None-Match", tag); w2.Code != 304 {
		t.Fatalf("etag %d", w2.Code)
	}
	// Polling since.
	w3 := do(h, "GET", "/v1/public/news?since=2026-12-15T00:00:00Z", "")
	if w3.Code != 200 || !strings.Contains(w3.Body.String(), `"next_since"`) || nf.filters[len(nf.filters)-1].Since == nil {
		t.Fatalf("since %d %s", w3.Code, w3.Body)
	}
	for _, bad := range []string{"limit=0", "limit=99", "since=kemarin", "cursor=zz", "ai=maybe"} {
		if w := do(h, "GET", "/v1/public/news?"+bad, ""); w.Code != 400 {
			t.Errorf("%s → %d", bad, w.Code)
		}
	}
	if w := do(h, "GET", "/v1/public/news/a", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"slug":"a"`) {
		t.Fatalf("item %d %s", w.Code, w.Body)
	}
	if w := do(h, "GET", "/v1/public/news.rss", ""); w.Code != 200 || !strings.Contains(w.Body.String(), "<rss") || !strings.Contains(w.Body.String(), "https://site.test/berita/b") {
		t.Fatalf("rss %d %s", w.Code, w.Body)
	}
	if w := do(h, "OPTIONS", "/v1/public/news", "", "Origin", "https://x.example", "Access-Control-Request-Method", "GET"); w.Code != 204 || w.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("preflight %d %v", w.Code, w.Header())
	}
}

func TestNewsBotCronNeedsKey(t *testing.T) {
	nf, s := newsTest(t)
	nf.cron = strings.Repeat("k", 40)
	h := s.Handler()
	if w := do(h, "POST", "/v1/internal/newsbot/run", ""); w.Code != 401 {
		t.Fatalf("no key → %d", w.Code)
	}
	if w := do(h, "POST", "/v1/internal/newsbot/run", "", "X-Newsbot-Key", strings.Repeat("x", 40)); w.Code != 401 {
		t.Fatalf("wrong key → %d", w.Code)
	}
	// Kunci benar tetapi GEMINI_API_KEY kosong → 503 (bukan 401).
	if w := do(h, "POST", "/v1/internal/newsbot/run", "", "X-Newsbot-Key", nf.cron); w.Code != 503 {
		t.Fatalf("right key → %d %s", w.Code, w.Body)
	}
}

func TestPublicNewsQuery(t *testing.T) {
	ai := false
	since := time.Now()
	q, args := store.BuildPublicNewsQuery(store.PublicNewsFilter{Category: "forex", Symbol: "EURUSD", AIOnly: &ai, Since: &since, Limit: 10})
	if !strings.Contains(q, "a.published_at > $4") || !strings.Contains(q, "ORDER BY a.published_at ASC") || !strings.Contains(q, "LIMIT $5") || len(args) != 5 ||
		!strings.Contains(q, "CASE WHEN a.is_premium THEN NULL ELSE a.body END") {
		t.Fatalf("%s %v", q, args)
	}
	b := time.Now()
	q, args = store.BuildPublicNewsQuery(store.PublicNewsFilter{Before: &b, BeforeID: "x", Limit: 5})
	if !strings.Contains(q, "(a.published_at, a.id::text) < ($1, $2)") || !strings.Contains(q, "DESC") || len(args) != 3 {
		t.Fatalf("%s %v", q, args)
	}
}
