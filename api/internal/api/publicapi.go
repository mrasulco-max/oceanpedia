package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	mrand "math/rand/v2"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// API berita publik (/v1/public/*): dipakai siapa pun atau bisnis untuk menarik berita Ocean Pedia
// yang sudah terbit, memakai kunci API. Hanya data artikel terbit: tanpa draf, tanpa data pengguna,
// tanpa analisis AI khusus pelanggan; isi artikel premium dipotong ke paragraf pertama.

const (
	publicPrefix      = "/v1/public/"
	apiKeyPrefix      = "op_"
	selfServeKeyLimit = 3      // kunci aktif per akun yang dibuat sendiri
	defaultRateLimit  = 60     // permintaan per menit per kunci
	defaultDailyQuota = 10_000 // permintaan per hari (UTC) per kunci
	streamDuration    = 50 * time.Second
	streamPoll        = 5 * time.Second
	streamHeartbeat   = 15 * time.Second
)

type apiKeyCtx struct{}

// PublicArticle: bentuk artikel stabil untuk API publik (terpisah dari model internal).
type PublicArticle struct {
	ID             string           `json:"id"`
	Slug           string           `json:"slug"`
	URL            string           `json:"url"`
	Title          string           `json:"title"`
	Excerpt        string           `json:"excerpt"`
	Category       PublicCategory   `json:"category"`
	Author         PublicAuthor     `json:"author"`
	CoverURL       *string          `json:"cover_url"`
	CoverAlt       string           `json:"cover_alt"`
	IsPremium      bool             `json:"is_premium"`
	IsBreaking     bool             `json:"is_breaking"`
	ReadingMinutes int              `json:"reading_minutes"`
	PublishedAt    time.Time        `json:"published_at"`
	Body           *string          `json:"body,omitempty"`
	BodyFormat     string           `json:"body_format,omitempty"`
	Locked         *bool            `json:"locked,omitempty"`
	Tags           []store.Tag      `json:"tags,omitempty"`
	Symbols        []string         `json:"symbols,omitempty"`
	Source         *PublicAttribute `json:"source,omitempty"`
}

type PublicCategory struct {
	Slug         string `json:"slug"`
	Name         string `json:"name"`
	Description  string `json:"description,omitempty"`
	ArticleCount *int   `json:"article_count,omitempty"`
}

type PublicAuthor struct {
	Name string `json:"name"`
	Slug string `json:"slug"`
}

// PublicAttribute: atribusi yang wajib ditampilkan penerbit ulang.
type PublicAttribute struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

func (s *Server) articleURL(slug string) string {
	return strings.TrimRight(s.Cfg.SiteURL, "/") + "/berita/" + url.PathEscape(slug)
}

func (s *Server) publicCard(a store.ArticleCard) PublicArticle {
	if a.CoverURL != nil && strings.HasPrefix(*a.CoverURL, "/") {
		u := strings.TrimRight(s.Cfg.SiteURL, "/") + *a.CoverURL
		a.CoverURL = &u
	}
	return PublicArticle{
		ID: a.ID, Slug: a.Slug, URL: s.articleURL(a.Slug), Title: a.Title, Excerpt: a.Excerpt,
		Category: PublicCategory{Slug: a.Category.Slug, Name: a.Category.Name},
		Author:   PublicAuthor{Name: a.AuthorName, Slug: a.AuthorSlug},
		CoverURL: a.CoverURL, CoverAlt: a.CoverAlt, IsPremium: a.IsPremium, IsBreaking: a.IsBreaking,
		ReadingMinutes: a.ReadingMinutes, PublishedAt: a.PublishedAt.UTC(),
	}
}

// ---------------------------------------------------------------- kunci API

func hashAPIKey(k string) []byte { h := sha256.Sum256([]byte(k)); return h[:] }

// newAPIKey membuat teks kunci acak: op_ + 32 karakter base64url (192 bit).
func newAPIKey() (secret, prefix string, err error) {
	b := make([]byte, 24)
	if _, err = rand.Read(b); err != nil {
		return "", "", err
	}
	secret = apiKeyPrefix + base64.RawURLEncoding.EncodeToString(b)
	return secret, secret[:len(apiKeyPrefix)+6], nil
}

// apiKeyFrom: header X-API-Key, atau ?api_key= (untuk EventSource di browser yang tidak bisa memberi header).
func apiKeyFrom(r *http.Request) string {
	if k := strings.TrimSpace(r.Header.Get("X-API-Key")); k != "" {
		return k
	}
	return strings.TrimSpace(r.URL.Query().Get("api_key"))
}

func keyOf(r *http.Request) store.APIKey {
	k, _ := r.Context().Value(apiKeyCtx{}).(store.APIKey)
	return k
}

func problem(status int, title, detail string) *httpx.Problem {
	return &httpx.Problem{Type: "about:blank", Title: title, Status: status, Detail: detail}
}

// publicKey memeriksa kunci API, menghitung pemakaian, dan menolak bila batas per menit/hari terlampaui.
func (s *Server) publicKey(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Vercel-CDN-Cache-Control", "no-store")
		raw := apiKeyFrom(r)
		if raw == "" {
			httpx.Error(w, r, httpx.Unauthorized("Kunci API wajib dikirim lewat header X-API-Key. Buat kunci gratis di "+strings.TrimRight(s.Cfg.SiteURL, "/")+"/developer."))
			return
		}
		if !strings.HasPrefix(raw, apiKeyPrefix) || len(raw) > 100 {
			httpx.Error(w, r, httpx.Unauthorized("Kunci API tidak valid."))
			return
		}
		k, err := s.Store.APIKeyByHash(r.Context(), hashAPIKey(raw))
		if errors.Is(err, httpx.ErrNotFound) {
			httpx.Error(w, r, httpx.Unauthorized("Kunci API tidak valid atau sudah dicabut."))
			return
		}
		if err != nil {
			httpx.Error(w, r, err)
			return
		}
		now := s.Now()
		minute, day, err := s.Store.CountAPIKeyUse(r.Context(), k.ID, now)
		if err != nil {
			httpx.Error(w, r, err)
			return
		}
		reset := 60 - now.UTC().Second()
		h := w.Header()
		h.Set("X-RateLimit-Limit", strconv.Itoa(k.RateLimit))
		h.Set("X-RateLimit-Remaining", strconv.Itoa(max(0, k.RateLimit-minute)))
		h.Set("X-RateLimit-Reset", strconv.Itoa(reset))
		h.Set("X-Quota-Limit", strconv.Itoa(k.DailyQuota))
		h.Set("X-Quota-Remaining", strconv.Itoa(max(0, k.DailyQuota-day)))
		if day > k.DailyQuota {
			midnight := time.Date(now.UTC().Year(), now.UTC().Month(), now.UTC().Day()+1, 0, 0, 0, 0, time.UTC)
			h.Set("Retry-After", strconv.Itoa(int(midnight.Sub(now.UTC()).Seconds())+1))
			httpx.Error(w, r, problem(429, "Kuota harian habis", fmt.Sprintf("Kunci ini sudah memakai %d dari %d permintaan hari ini (UTC). Kuota pulih pukul 00.00 UTC.", k.DailyQuota, k.DailyQuota)))
			return
		}
		if minute > k.RateLimit {
			h.Set("Retry-After", strconv.Itoa(reset))
			httpx.Error(w, r, problem(429, "Terlalu banyak permintaan", fmt.Sprintf("Batas %d permintaan per menit untuk kunci ini terlampaui. Coba lagi dalam %d detik.", k.RateLimit, reset)))
			return
		}
		if k.LastUsedAt == nil || now.Sub(*k.LastUsedAt) > time.Minute {
			if err := s.Store.TouchAPIKey(r.Context(), k.ID, mrand.IntN(50) == 0); err != nil {
				s.Log.Warn("gagal mencatat pemakaian kunci API", "err", err)
			}
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), apiKeyCtx{}, k)))
	})
}

// writeETag menulis JSON dengan ETag; If-None-Match yang cocok → 304 tanpa isi.
func writeETag(w http.ResponseWriter, r *http.Request, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	sum := sha256.Sum256(b)
	tag := `W/"` + hex.EncodeToString(sum[:12]) + `"`
	w.Header().Set("ETag", tag)
	for _, t := range strings.Split(r.Header.Get("If-None-Match"), ",") {
		if strings.TrimSpace(t) == tag {
			w.WriteHeader(http.StatusNotModified)
			return nil
		}
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(200)
	_, err = w.Write(append(b, '\n'))
	return err
}

// ---------------------------------------------------------------- endpoint baca

// newsFilter membaca filter bersama daftar & stream.
func newsFilter(r *http.Request) (store.ArticleFilter, error) {
	q := r.URL.Query()
	f := store.ArticleFilter{Category: q.Get("category"), Tag: q.Get("tag"), Author: q.Get("author"), Query: strings.TrimSpace(q.Get("q"))}
	if len(f.Query) > 120 {
		return f, httpx.BadRequest("Parameter q maksimal 120 karakter.")
	}
	if v := q.Get("symbols"); v != "" {
		for _, x := range strings.Split(strings.ToUpper(v), ",") {
			if x = strings.TrimSpace(x); x != "" && len(f.Symbols) < 30 {
				f.Symbols = append(f.Symbols, x)
			}
		}
	}
	return f, nil
}

func parseTime(name, v string) (*time.Time, error) {
	if v == "" {
		return nil, nil
	}
	t, err := time.Parse(time.RFC3339Nano, v)
	if err != nil {
		return nil, httpx.BadRequest(fmt.Sprintf("Parameter %s harus waktu RFC 3339, mis. 2026-12-15T08:00:00Z.", name))
	}
	return &t, nil
}

type newsPage struct {
	Data []PublicArticle `json:"data"`
	// NextCursor: halaman berikutnya (lebih lama), kirim sebagai ?cursor=. Hanya tanpa since.
	NextCursor *string `json:"next_cursor"`
	// SyncSince: kirim sebagai ?since= pada polling berikutnya untuk mendapat berita yang lebih baru saja.
	SyncSince *string `json:"sync_since"`
	HasMore   bool    `json:"has_more"`
}

// GET /v1/public/news — daftar berita terbit terbaru (atau yang lebih baru dari ?since=, urut naik).
func (s *Server) publicNews(w http.ResponseWriter, r *http.Request) error {
	f, err := newsFilter(r)
	if err != nil {
		return err
	}
	f.Limit = limitParam(r, 20, 100)
	since, err := parseTime("since", r.URL.Query().Get("since"))
	if err != nil {
		return err
	}
	cursor, err := parseTime("cursor", r.URL.Query().Get("cursor"))
	if err != nil {
		return err
	}
	if since != nil && cursor != nil {
		return httpx.BadRequest("Pakai since atau cursor, tidak keduanya.")
	}
	f.Before = cursor
	if since != nil {
		f.After, f.Asc = since, true
	}
	list, err := s.Store.Articles(r.Context(), f)
	if err != nil {
		return err
	}
	out := newsPage{Data: make([]PublicArticle, 0, len(list)), HasMore: len(list) == f.Limit}
	for _, a := range list {
		out.Data = append(out.Data, s.publicCard(a))
	}
	stamp := func(t time.Time) *string { v := t.UTC().Format(time.RFC3339Nano); return &v }
	switch {
	case since != nil && len(list) > 0:
		out.SyncSince = stamp(list[len(list)-1].PublishedAt)
	case since != nil:
		out.SyncSince = stamp(*since)
	case len(list) > 0:
		out.SyncSince = stamp(list[0].PublishedAt)
		if out.HasMore {
			out.NextCursor = stamp(list[len(list)-1].PublishedAt)
		}
	}
	return writeETag(w, r, out)
}

// GET /v1/public/news/{slug} — detail berita terbit.
func (s *Server) publicArticle(w http.ResponseWriter, r *http.Request) error {
	a, err := s.Store.ArticleBySlug(r.Context(), r.PathValue("slug"))
	if errors.Is(err, httpx.ErrNotFound) {
		return httpx.NotFound("Berita tidak ditemukan atau belum terbit.")
	}
	if err != nil {
		return err
	}
	out := s.publicCard(a.ArticleCard)
	body, locked := a.Body, false
	if a.IsPremium {
		locked = true
		if i := strings.Index(body, "\n\n"); i > 0 {
			body = body[:i]
		}
	}
	out.Body, out.BodyFormat, out.Locked = &body, "markdown", &locked
	out.Tags, out.Symbols = a.Tags, a.Symbols
	if out.Tags == nil {
		out.Tags = []store.Tag{}
	}
	if out.Symbols == nil {
		out.Symbols = []string{}
	}
	out.Source = &PublicAttribute{Name: "Ocean Pedia", URL: out.URL}
	return writeETag(w, r, out)
}

// GET /v1/public/categories — kategori berita.
func (s *Server) publicCategories(w http.ResponseWriter, r *http.Request) error {
	cs, err := s.Store.Categories(r.Context())
	if err != nil {
		return err
	}
	out := make([]PublicCategory, 0, len(cs))
	for _, c := range cs {
		n := c.ArticleCount
		out = append(out, PublicCategory{Slug: c.Slug, Name: c.Name, Description: c.Description, ArticleCount: &n})
	}
	return writeETag(w, r, map[string]any{"data": out})
}

// GET /v1/public/key — info & sisa kuota kunci yang dipakai.
func (s *Server) publicKeyInfo(w http.ResponseWriter, r *http.Request) error {
	k := keyOf(r)
	remaining, _ := strconv.Atoi(w.Header().Get("X-Quota-Remaining"))
	httpx.JSON(w, 200, map[string]any{
		"name": k.Name, "prefix": k.Prefix, "rate_limit_per_minute": k.RateLimit, "daily_quota": k.DailyQuota,
		"daily_remaining": remaining, "server_time": s.Now().UTC(),
	})
	return nil
}

// GET /v1/public/news/stream — Server-Sent Events: event "article" untuk setiap berita yang baru terbit.
// Koneksi ditutup server setelah ±50 detik (batas fungsi serverless) atau sesaat setelah mengirim berita;
// EventSource menyambung lagi otomatis dengan Last-Event-ID sehingga tidak ada berita yang terlewat.
func (s *Server) publicStream(w http.ResponseWriter, r *http.Request) error {
	f, err := newsFilter(r)
	if err != nil {
		return err
	}
	since := s.Now().UTC()
	if v := r.Header.Get("Last-Event-ID"); v != "" {
		t, err := parseTime("Last-Event-ID", v)
		if err != nil {
			return err
		}
		since = *t
	} else if t, err := parseTime("since", r.URL.Query().Get("since")); err != nil {
		return err
	} else if t != nil {
		since = *t
	}
	if since.Before(s.Now().Add(-7 * 24 * time.Hour)) {
		return httpx.BadRequest("since/Last-Event-ID paling lama 7 hari ke belakang; untuk arsip pakai GET /v1/public/news.")
	}
	rc := http.NewResponseController(w)
	h := w.Header()
	h.Set("Content-Type", "text/event-stream; charset=utf-8")
	h.Set("Cache-Control", "no-cache, no-transform")
	h.Set("X-Accel-Buffering", "no")
	w.WriteHeader(200)
	send := func(format string, args ...any) bool {
		if _, err := fmt.Fprintf(w, format, args...); err != nil {
			return false
		}
		_ = rc.Flush()
		return true
	}
	ready, _ := json.Marshal(map[string]any{"since": since.Format(time.RFC3339Nano), "poll_seconds": int(streamPoll.Seconds()), "closes_in_seconds": int(streamDuration.Seconds())})
	if !send("retry: 3000\nevent: ready\ndata: %s\n\n", ready) {
		return nil
	}
	ctx := r.Context()
	deadline := time.NewTimer(streamDuration)
	defer deadline.Stop()
	poll := time.NewTicker(streamPoll)
	defer poll.Stop()
	beat := time.NewTicker(streamHeartbeat)
	defer beat.Stop()
	check := func() (sent int, ok bool) {
		f.After, f.Asc, f.Limit = &since, true, 50
		list, err := s.Store.Articles(ctx, f)
		if err != nil {
			s.Log.Warn("stream berita publik: query gagal", "err", err)
			return 0, true
		}
		for _, a := range list {
			b, _ := json.Marshal(s.publicCard(a))
			id := a.PublishedAt.UTC().Format(time.RFC3339Nano)
			if !send("id: %s\nevent: article\ndata: %s\n\n", id, b) {
				return sent, false
			}
			since, sent = a.PublishedAt, sent+1
		}
		return sent, true
	}
	// Berita yang terbit sejak Last-Event-ID/since langsung dikirim.
	if n, ok := check(); !ok {
		return nil
	} else if n > 0 {
		deadline.Reset(2 * time.Second)
	}
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-deadline.C:
			send("event: bye\ndata: {\"reconnect\":true}\n\n")
			return nil
		case <-beat.C:
			if !send(": ping %s\n\n", s.Now().UTC().Format(time.RFC3339)) {
				return nil
			}
		case <-poll.C:
			n, ok := check()
			if !ok {
				return nil
			}
			if n > 0 {
				// Tutup sebentar lagi: proxy yang menahan respons tetap meneruskan berita dengan cepat.
				deadline.Reset(2 * time.Second)
			}
		}
	}
}

// ---------------------------------------------------------------- kelola kunci (pengguna)

type apiKeyIn struct {
	Name       string `json:"name"`
	Company    string `json:"company"`
	Website    string `json:"website"`
	OwnerEmail string `json:"owner_email"`
	RateLimit  int    `json:"rate_limit"`
	DailyQuota int    `json:"daily_quota"`
}

func (in *apiKeyIn) clean() error {
	in.Name, in.Company, in.Website = strings.TrimSpace(in.Name), strings.TrimSpace(in.Company), strings.TrimSpace(in.Website)
	fields := map[string]string{}
	if n := len([]rune(in.Name)); n < 1 || n > 80 {
		fields["name"] = "Nama kunci wajib diisi (maks. 80 karakter)."
	}
	if len([]rune(in.Company)) > 120 {
		fields["company"] = "Nama perusahaan maksimal 120 karakter."
	}
	if in.Website != "" {
		u, err := url.Parse(in.Website)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || len(in.Website) > 200 {
			fields["website"] = "Situs harus alamat http(s) yang valid."
		}
	}
	if len(fields) > 0 {
		return httpx.Validation(fields)
	}
	return nil
}

// GET /v1/me/api-keys
func (s *Server) myAPIKeys(w http.ResponseWriter, r *http.Request) error {
	l, err := s.Store.APIKeysByUser(r.Context(), uid(r))
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.JSON(w, 200, map[string]any{"data": l, "max_active": selfServeKeyLimit, "default_rate_limit": defaultRateLimit, "default_daily_quota": defaultDailyQuota})
	return nil
}

// POST /v1/me/api-keys {name, company, website} → kunci baru; teks kunci hanya ditampilkan sekali.
func (s *Server) createMyAPIKey(w http.ResponseWriter, r *http.Request) error {
	var in apiKeyIn
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := in.clean(); err != nil {
		return err
	}
	n, err := s.Store.ActiveAPIKeyCount(r.Context(), uid(r))
	if err != nil {
		return err
	}
	if n >= selfServeKeyLimit {
		return httpx.Conflict(fmt.Sprintf("Maksimal %d kunci aktif per akun. Cabut kunci lama dulu, atau hubungi kami untuk kebutuhan bisnis.", selfServeKeyLimit))
	}
	user := uid(r)
	return s.issueKey(w, r, store.APIKeyInput{UserID: &user, Name: in.Name, Company: in.Company, Website: in.Website, RateLimit: defaultRateLimit, DailyQuota: defaultDailyQuota, CreatedBy: user})
}

func (s *Server) issueKey(w http.ResponseWriter, r *http.Request, in store.APIKeyInput) error {
	secret, prefix, err := newAPIKey()
	if err != nil {
		return err
	}
	in.Prefix, in.Hash = prefix, hashAPIKey(secret)
	k, err := s.Store.CreateAPIKey(r.Context(), in)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 201, map[string]any{"key": k, "secret": secret})
	return nil
}

// DELETE /v1/me/api-keys/{id}
func (s *Server) revokeMyAPIKey(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.NotFound("Kunci tidak ditemukan.")
	}
	if err := s.Store.RevokeAPIKey(r.Context(), id, uid(r)); err != nil {
		if errors.Is(err, httpx.ErrNotFound) {
			return httpx.NotFound("Kunci tidak ditemukan.")
		}
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// ---------------------------------------------------------------- kelola kunci (admin, izin rbac.manage)

// GET /v1/admin/api-keys?q=
func (s *Server) adminAPIKeys(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "rbac.manage"); err != nil {
		return err
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(q) > 120 {
		q = q[:120]
	}
	l, err := s.Store.AllAPIKeys(r.Context(), q, limitParam(r, 200, 500))
	if err != nil {
		return err
	}
	st, err := s.Store.APIKeyStats(r.Context())
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, map[string]any{"data": l, "stats": st, "defaults": map[string]int{"rate_limit": defaultRateLimit, "daily_quota": defaultDailyQuota}})
	return nil
}

func checkLimits(rate, daily int) error {
	fields := map[string]string{}
	if rate < 1 || rate > 6000 {
		fields["rate_limit"] = "Batas per menit 1–6.000."
	}
	if daily < 1 || daily > 10_000_000 {
		fields["daily_quota"] = "Kuota harian 1–10.000.000."
	}
	if len(fields) > 0 {
		return httpx.Validation(fields)
	}
	return nil
}

// POST /v1/admin/api-keys {name, company, website, owner_email?, rate_limit, daily_quota}
func (s *Server) adminCreateAPIKey(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "rbac.manage"); err != nil {
		return err
	}
	var in apiKeyIn
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := in.clean(); err != nil {
		return err
	}
	if in.RateLimit == 0 {
		in.RateLimit = defaultRateLimit
	}
	if in.DailyQuota == 0 {
		in.DailyQuota = defaultDailyQuota
	}
	if err := checkLimits(in.RateLimit, in.DailyQuota); err != nil {
		return err
	}
	k := store.APIKeyInput{Name: in.Name, Company: in.Company, Website: in.Website, RateLimit: in.RateLimit, DailyQuota: in.DailyQuota, CreatedBy: claims(r).Sub}
	if e := strings.ToLower(strings.TrimSpace(in.OwnerEmail)); e != "" {
		u, err := s.Store.UserByEmail(r.Context(), e)
		if errors.Is(err, httpx.ErrNotFound) {
			return httpx.Validation(map[string]string{"owner_email": "Tidak ada akun dengan email ini. Kosongkan untuk kunci tanpa pemilik akun."})
		}
		if err != nil {
			return err
		}
		k.UserID = &u.ID
	}
	s.audit(r, "apikey.create", "", map[string]any{"name": in.Name, "company": in.Company, "rate_limit": in.RateLimit, "daily_quota": in.DailyQuota})
	return s.issueKey(w, r, k)
}

// PATCH /v1/admin/api-keys/{id} {rate_limit, daily_quota}
func (s *Server) adminUpdateAPIKey(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "rbac.manage"); err != nil {
		return err
	}
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.NotFound("Kunci tidak ditemukan.")
	}
	var in apiKeyIn
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := checkLimits(in.RateLimit, in.DailyQuota); err != nil {
		return err
	}
	if err := s.Store.UpdateAPIKeyLimits(r.Context(), id, in.RateLimit, in.DailyQuota); err != nil {
		return err
	}
	s.audit(r, "apikey.limits", id, map[string]any{"rate_limit": in.RateLimit, "daily_quota": in.DailyQuota})
	k, err := s.Store.APIKeyByID(r.Context(), id)
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, k)
	return nil
}

// POST /v1/admin/api-keys/{id}/revoke
func (s *Server) adminRevokeAPIKey(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "rbac.manage"); err != nil {
		return err
	}
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.NotFound("Kunci tidak ditemukan.")
	}
	if err := s.Store.RevokeAPIKey(r.Context(), id, ""); err != nil {
		return err
	}
	s.audit(r, "apikey.revoke", id, nil)
	k, err := s.Store.APIKeyByID(r.Context(), id)
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, k)
	return nil
}
