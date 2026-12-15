package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/auth"
	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// pubFake menambah kunci API & daftar artikel ke fake.
type pubFake struct {
	*fake
	mu      sync.Mutex
	keys    map[string]store.APIKey // hash hex → kunci
	minute  map[string]int
	day     map[string]int
	filters []store.ArticleFilter
	cards   []store.ArticleCard
}

func (p *pubFake) CreateAPIKey(_ context.Context, in store.APIKeyInput) (store.APIKey, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	k := store.APIKey{ID: "00000000-0000-0000-0000-00000000000" + string(rune('1'+len(p.keys))), UserID: in.UserID, Name: in.Name, Prefix: in.Prefix, RateLimit: in.RateLimit, DailyQuota: in.DailyQuota}
	p.keys[string(in.Hash)] = k
	return k, nil
}
func (p *pubFake) APIKeyByHash(_ context.Context, h []byte) (store.APIKey, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	k, ok := p.keys[string(h)]
	if !ok || k.RevokedAt != nil {
		return store.APIKey{}, httpx.ErrNotFound
	}
	return k, nil
}
func (p *pubFake) CountAPIKeyUse(_ context.Context, id string, _ time.Time) (int, int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.minute[id]++
	p.day[id]++
	return p.minute[id], p.day[id], nil
}
func (p *pubFake) TouchAPIKey(context.Context, string, bool) error { return nil }
func (p *pubFake) ActiveAPIKeyCount(_ context.Context, uid string) (int, error) {
	n := 0
	for _, k := range p.keys {
		if k.UserID != nil && *k.UserID == uid && k.RevokedAt == nil {
			n++
		}
	}
	return n, nil
}
func (p *pubFake) RevokeAPIKey(_ context.Context, id, uid string) error {
	for h, k := range p.keys {
		if k.ID == id && (uid == "" || (k.UserID != nil && *k.UserID == uid)) {
			now := time.Now()
			k.RevokedAt = &now
			p.keys[h] = k
			return nil
		}
	}
	return httpx.ErrNotFound
}
func (p *pubFake) Articles(_ context.Context, f store.ArticleFilter) ([]store.ArticleCard, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.filters = append(p.filters, f)
	out := []store.ArticleCard{}
	for _, c := range p.cards {
		if f.After == nil || c.PublishedAt.After(*f.After) {
			out = append(out, c)
		}
	}
	return out, nil
}

func newPublicTest(t *testing.T) (*Server, http.Handler, *pubFake, string) {
	t.Helper()
	s, _ := newTest(t)
	pf := &pubFake{fake: s.Store.(*fake), keys: map[string]store.APIKey{}, minute: map[string]int{}, day: map[string]int{}}
	s.Store = pf
	s.Cfg.SiteURL = "https://jalaexplorer.tech"
	secret, prefix, err := newAPIKey()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pf.CreateAPIKey(context.Background(), store.APIKeyInput{Name: "uji", Prefix: prefix, Hash: hashAPIKey(secret), RateLimit: 3, DailyQuota: 100}); err != nil {
		t.Fatal(err)
	}
	return s, s.Handler(), pf, secret
}

func TestPublicNewsNeedsKey(t *testing.T) {
	_, h, _, _ := newPublicTest(t)
	if w := do(h, "GET", "/v1/public/news", ""); w.Code != 401 {
		t.Fatalf("tanpa kunci: %d", w.Code)
	}
	if w := do(h, "GET", "/v1/public/news", "", "X-API-Key", "op_salah"); w.Code != 401 {
		t.Fatalf("kunci salah: %d", w.Code)
	}
	// Token login (Bearer) tidak berlaku sebagai kunci API.
	if w := do(h, "GET", "/v1/public/news", "", "Authorization", "Bearer abc"); w.Code != 401 {
		t.Fatalf("bearer: %d", w.Code)
	}
}

func TestPublicNewsListAndRateLimit(t *testing.T) {
	_, h, pf, key := newPublicTest(t)
	t0 := time.Date(2026, 12, 15, 1, 0, 0, 0, time.UTC)
	cover := "/api/media/x"
	pf.cards = []store.ArticleCard{
		{ID: "a2", Slug: "dua", Title: "Dua", PublishedAt: t0.Add(time.Minute), CoverURL: &cover, Category: store.Category{Slug: "saham", Name: "Saham"}},
		{ID: "a1", Slug: "satu", Title: "Satu", PublishedAt: t0},
	}
	w := do(h, "GET", "/v1/public/news?category=saham&limit=500", "", "X-API-Key", key)
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if w.Header().Get("X-RateLimit-Limit") != "3" || w.Header().Get("X-RateLimit-Remaining") != "2" || w.Header().Get("ETag") == "" {
		t.Fatalf("header: %v", w.Header())
	}
	if w.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("CORS publik: %v", w.Header())
	}
	var page newsPage
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Data) != 2 || page.Data[0].URL != "https://jalaexplorer.tech/berita/dua" || *page.Data[0].CoverURL != "https://jalaexplorer.tech/api/media/x" {
		t.Fatalf("data: %+v", page.Data)
	}
	if page.SyncSince == nil || *page.SyncSince != t0.Add(time.Minute).Format(time.RFC3339Nano) {
		t.Fatalf("sync_since: %v", page.SyncSince)
	}
	if f := pf.filters[0]; f.Category != "saham" || f.Limit != 100 || f.After != nil || f.Asc {
		t.Fatalf("filter: %+v", f)
	}
	// ETag sama → 304.
	if w2 := do(h, "GET", "/v1/public/news?category=saham&limit=500", "", "X-API-Key", key, "If-None-Match", w.Header().Get("ETag")); w2.Code != 304 || w2.Body.Len() != 0 {
		t.Fatalf("304: %d", w2.Code)
	}
	// Polling since: urut naik & hanya yang lebih baru.
	w3 := do(h, "GET", "/v1/public/news?since="+t0.Format(time.RFC3339), "", "X-API-Key", key)
	if w3.Code != 200 {
		t.Fatalf("since: %d %s", w3.Code, w3.Body)
	}
	if f := pf.filters[len(pf.filters)-1]; f.After == nil || !f.Asc {
		t.Fatalf("filter since: %+v", f)
	}
	// Permintaan ke-4 dalam menit yang sama → 429 dengan Retry-After.
	w4 := do(h, "GET", "/v1/public/news", "", "X-API-Key", key)
	if w4.Code != 429 || w4.Header().Get("Retry-After") == "" {
		t.Fatalf("batas: %d %v", w4.Code, w4.Header())
	}
}

func TestPublicArticlePremiumLocked(t *testing.T) {
	_, h, _, key := newPublicTest(t)
	w := do(h, "GET", "/v1/public/news/premium?api_key="+key, "")
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	var a PublicArticle
	_ = json.Unmarshal(w.Body.Bytes(), &a)
	if a.Body == nil || *a.Body != "paragraf satu" || a.Locked == nil || !*a.Locked || strings.Contains(w.Body.String(), "ringkasan") {
		t.Fatalf("premium harus dipotong & tanpa analisis AI: %s", w.Body)
	}
	if w := do(h, "GET", "/v1/public/news/tidak-ada", "", "X-API-Key", key); w.Code != 404 {
		t.Fatalf("404: %d", w.Code)
	}
}

func TestPublicCORSPreflight(t *testing.T) {
	_, h, _, _ := newPublicTest(t)
	w := do(h, "OPTIONS", "/v1/public/news", "", "Origin", "https://bisnis.example", "Access-Control-Request-Headers", "X-API-Key")
	if w.Code != 204 || w.Header().Get("Access-Control-Allow-Origin") != "*" || !strings.Contains(w.Header().Get("Access-Control-Allow-Headers"), "X-API-Key") {
		t.Fatalf("%d %v", w.Code, w.Header())
	}
	if w.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Fatal("API publik tidak boleh mengizinkan kredensial")
	}
}

func TestPublicStreamSendsNewArticles(t *testing.T) {
	s, h, pf, key := newPublicTest(t)
	now := time.Now().UTC()
	s.Now = func() time.Time { return now }
	pf.cards = []store.ArticleCard{{ID: "n1", Slug: "baru", Title: "Baru", PublishedAt: now.Add(-time.Minute)}}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	r := httptest.NewRequest("GET", "/v1/public/news/stream", nil).WithContext(ctx)
	r.Header.Set("X-API-Key", key)
	r.Header.Set("Last-Event-ID", now.Add(-2*time.Minute).Format(time.RFC3339Nano))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	body := w.Body.String()
	if !strings.HasPrefix(w.Header().Get("Content-Type"), "text/event-stream") || !strings.Contains(body, "event: ready") || !strings.Contains(body, "event: article") || !strings.Contains(body, `"slug":"baru"`) {
		t.Fatalf("stream: %q", body)
	}
	if !strings.Contains(body, "id: "+now.Add(-time.Minute).Format(time.RFC3339Nano)) {
		t.Fatalf("id event: %q", body)
	}
}

func TestMyAPIKeysLimit(t *testing.T) {
	s, h, _, _ := newPublicTest(t)
	tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: "u-reader", Role: "reader"}, time.Minute, time.Now())
	for i := 0; i < selfServeKeyLimit; i++ {
		w := do(h, "POST", "/v1/me/api-keys", `{"name":"Aplikasi saya","website":"https://contoh.id"}`, "Authorization", "Bearer "+tok, "Content-Type", "application/json")
		if w.Code != 201 {
			t.Fatalf("buat #%d: %d %s", i, w.Code, w.Body)
		}
		var out struct {
			Secret string `json:"secret"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		if !strings.HasPrefix(out.Secret, apiKeyPrefix) || len(out.Secret) != len(apiKeyPrefix)+32 {
			t.Fatalf("secret: %q", out.Secret)
		}
	}
	if w := do(h, "POST", "/v1/me/api-keys", `{"name":"lagi"}`, "Authorization", "Bearer "+tok, "Content-Type", "application/json"); w.Code != 409 {
		t.Fatalf("batas kunci: %d", w.Code)
	}
	if w := do(h, "POST", "/v1/me/api-keys", `{"name":"","website":"ftp://x"}`, "Authorization", "Bearer "+tok, "Content-Type", "application/json"); w.Code != 422 {
		t.Fatalf("validasi: %d", w.Code)
	}
	if w := do(h, "POST", "/v1/me/api-keys", `{"name":"x"}`); w.Code != 401 {
		t.Fatalf("tanpa login: %d", w.Code)
	}
}

func TestAdminAPIKeysNeedsRBAC(t *testing.T) {
	s, h, _, _ := newPublicTest(t)
	tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: "u-editor", Role: "editor"}, time.Minute, time.Now())
	if w := do(h, "POST", "/v1/admin/api-keys", `{"name":"Mitra"}`, "Authorization", "Bearer "+tok, "Content-Type", "application/json"); w.Code != 403 {
		t.Fatalf("editor: %d", w.Code)
	}
}
