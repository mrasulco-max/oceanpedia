package api

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/xml"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// API publik berita (tanpa kunci, CORS terbuka): /v1/public/*.
// Untuk "real-time", klien melakukan polling dengan ?since=<published_at terakhir> tiap 15–60 detik;
// respons memakai ETag sehingga polling tanpa berita baru hanya mengembalikan 304.

type publicItem struct {
	store.PublicArticle
	URL string `json:"url"`
}

const publicCache = "public, max-age=15, s-maxage=15, stale-while-revalidate=30"

func (s *Server) publicItem(a store.PublicArticle) publicItem {
	return publicItem{PublicArticle: a, URL: s.Cfg.SiteURL + "/berita/" + a.Slug}
}

func encodeCursor(t time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(t.UTC().Format(time.RFC3339Nano) + "|" + id))
}

func decodeCursor(c string) (time.Time, string, error) {
	b, err := base64.RawURLEncoding.DecodeString(c)
	if err != nil {
		return time.Time{}, "", err
	}
	ts, id, ok := strings.Cut(string(b), "|")
	if !ok || !uuidRe.MatchString(id) {
		return time.Time{}, "", fmt.Errorf("kursor tidak valid")
	}
	t, err := time.Parse(time.RFC3339Nano, ts)
	return t, id, err
}

// etagged menulis JSON dengan ETag; mengembalikan 304 bila klien sudah punya versi yang sama.
func etagged(w http.ResponseWriter, r *http.Request, v any, sig string) {
	h := sha256.Sum256([]byte(sig))
	tag := `W/"` + hex.EncodeToString(h[:12]) + `"`
	w.Header().Set("ETag", tag)
	w.Header().Set("Cache-Control", publicCache)
	if inm := r.Header.Get("If-None-Match"); inm != "" && strings.Contains(inm, tag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	httpx.JSON(w, 200, v)
}

func parsePublicFilter(r *http.Request) (store.PublicNewsFilter, error) {
	q := r.URL.Query()
	f := store.PublicNewsFilter{Limit: 20, Category: strings.ToLower(strings.TrimSpace(q.Get("category"))),
		Symbol: strings.ToUpper(strings.TrimSpace(q.Get("symbol"))), Query: strings.TrimSpace(q.Get("q"))}
	if v := q.Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 50 {
			return f, httpx.BadRequest("limit harus 1–50.")
		}
		f.Limit = n
	}
	if len(f.Query) > 100 || len(f.Category) > 60 || len(f.Symbol) > 20 {
		return f, httpx.BadRequest("Parameter terlalu panjang.")
	}
	switch strings.ToLower(q.Get("ai")) {
	case "":
	case "true", "1":
		t := true
		f.AIOnly = &t
	case "false", "0":
		x := false
		f.AIOnly = &x
	default:
		return f, httpx.BadRequest("ai harus true atau false.")
	}
	if v := q.Get("since"); v != "" {
		t, err := time.Parse(time.RFC3339, v)
		if err != nil {
			return f, httpx.BadRequest("since harus waktu RFC 3339, mis. 2026-12-15T01:00:00Z.")
		}
		f.Since = &t
	} else if c := q.Get("cursor"); c != "" {
		t, id, err := decodeCursor(c)
		if err != nil {
			return f, httpx.BadRequest("cursor tidak valid.")
		}
		f.Before, f.BeforeID = &t, id
	}
	return f, nil
}

// GET /v1/public/news — daftar berita terbit (terbaru dulu, atau sejak ?since= urut naik).
func (s *Server) publicNews(w http.ResponseWriter, r *http.Request) error {
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	f, err := parsePublicFilter(r)
	if err != nil {
		return err
	}
	rows, err := st.PublicNews(r.Context(), f)
	if err != nil {
		return err
	}
	data := make([]publicItem, 0, len(rows))
	var sig strings.Builder
	sig.WriteString(r.URL.RawQuery)
	for _, a := range rows {
		data = append(data, s.publicItem(a))
		sig.WriteString(a.ID + a.UpdatedAt.String())
	}
	out := map[string]any{"data": data, "next_cursor": nil}
	if f.Since != nil {
		next := *f.Since
		if len(rows) > 0 {
			next = rows[len(rows)-1].PublishedAt
		}
		out["next_since"] = next.UTC().Format(time.RFC3339Nano)
		out["has_more"] = len(rows) == f.Limit
	} else if len(rows) == f.Limit {
		c := encodeCursor(rows[len(rows)-1].PublishedAt, rows[len(rows)-1].ID)
		out["next_cursor"] = c
		w.Header().Set("X-Next-Cursor", c)
	}
	etagged(w, r, out, sig.String())
	return nil
}

// GET /v1/public/news/{slug}
func (s *Server) publicNewsItem(w http.ResponseWriter, r *http.Request) error {
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	slug := r.PathValue("slug")
	if slug == "" || len(slug) > 200 {
		return httpx.NotFound("Berita tidak ditemukan.")
	}
	a, err := st.PublicNewsBySlug(r.Context(), slug)
	if err != nil {
		return err
	}
	etagged(w, r, map[string]any{"data": s.publicItem(a)}, a.ID+a.UpdatedAt.String())
	return nil
}

// GET /v1/public/categories
func (s *Server) publicCategories(w http.ResponseWriter, r *http.Request) error {
	cats, err := s.Store.Categories(r.Context())
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "public, max-age=300, s-maxage=300")
	httpx.JSON(w, 200, map[string]any{"data": cats})
	return nil
}

type rssFeed struct {
	XMLName xml.Name `xml:"rss"`
	Version string   `xml:"version,attr"`
	Atom    string   `xml:"xmlns:atom,attr"`
	Channel struct {
		Title    string    `xml:"title"`
		Link     string    `xml:"link"`
		Desc     string    `xml:"description"`
		Language string    `xml:"language"`
		Self     rssLink   `xml:"atom:link"`
		Items    []rssItem `xml:"item"`
	} `xml:"channel"`
}

type rssLink struct {
	Href string `xml:"href,attr"`
	Rel  string `xml:"rel,attr"`
	Type string `xml:"type,attr"`
}

type rssItem struct {
	Title    string `xml:"title"`
	Link     string `xml:"link"`
	GUID     string `xml:"guid"`
	Desc     string `xml:"description"`
	Category string `xml:"category"`
	PubDate  string `xml:"pubDate"`
	Author   string `xml:"author,omitempty"`
}

// GET /v1/public/news.rss — RSS 2.0 (30 berita terbaru, ?category= opsional).
func (s *Server) publicNewsRSS(w http.ResponseWriter, r *http.Request) error {
	st, err := s.newsStore()
	if err != nil {
		return err
	}
	f, err := parsePublicFilter(r)
	if err != nil {
		return err
	}
	f.Since, f.Before, f.Limit = nil, nil, 30
	rows, err := st.PublicNews(r.Context(), f)
	if err != nil {
		return err
	}
	var feed rssFeed
	feed.Version, feed.Atom = "2.0", "http://www.w3.org/2005/Atom"
	feed.Channel.Title = "Ocean Pedia — Berita Pasar"
	if f.Category != "" {
		feed.Channel.Title += " · " + f.Category
	}
	feed.Channel.Link = s.Cfg.SiteURL
	feed.Channel.Desc = "Berita saham, forex, komoditas, dan crypto dari Ocean Pedia (OceanBird)."
	feed.Channel.Language = "id"
	feed.Channel.Self = rssLink{Href: s.Cfg.APIPublicURL + "/v1/public/news.rss", Rel: "self", Type: "application/rss+xml"}
	for _, a := range rows {
		u := s.Cfg.SiteURL + "/berita/" + a.Slug
		feed.Channel.Items = append(feed.Channel.Items, rssItem{Title: a.Title, Link: u, GUID: u, Desc: a.Excerpt, Category: a.Category.Name,
			PubDate: a.PublishedAt.UTC().Format(time.RFC1123Z)})
	}
	b, err := xml.MarshalIndent(feed, "", "  ")
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/rss+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60, s-maxage=60")
	_, _ = w.Write([]byte(xml.Header))
	_, _ = w.Write(b)
	return nil
}
