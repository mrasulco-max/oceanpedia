package api

import (
	"net/http"
	"net/url"
	"strings"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// mediaURL adalah alamat publik berkas media: domain CDN bila MEDIA_PUBLIC_URL diisi
// (https://cdn.jalaexplorer.tech/media/{id}), selain itu host API yang sedang dipakai (/v1/media/{id}).
func (s *Server) mediaURL(r *http.Request, id string) string {
	if s.Cfg.MediaPublicURL != "" {
		return s.Cfg.MediaPublicURL + "/media/" + id
	}
	return publicBase(r) + "/v1/media/" + id
}

// cdnHost mengembalikan host domain CDN media (tanpa port), atau "" bila tidak diatur.
func (s *Server) cdnHost() string {
	if s.Cfg.MediaPublicURL == "" {
		return ""
	}
	u, err := url.Parse(s.Cfg.MediaPublicURL)
	if err != nil {
		return ""
	}
	return strings.ToLower(u.Hostname())
}

// requestHost adalah host permintaan tanpa port (di balik proxy Vercel memakai X-Forwarded-Host).
func requestHost(r *http.Request) string {
	h := r.Header.Get("X-Forwarded-Host")
	if h == "" {
		h = r.Host
	}
	h = strings.TrimSpace(strings.Split(h, ",")[0])
	if i := strings.LastIndex(h, ":"); i > 0 && !strings.Contains(h[i:], "]") {
		h = h[:i]
	}
	return strings.ToLower(h)
}

// cdnGuard membatasi domain CDN (cdn.jalaexplorer.tech) hanya untuk berkas media publik:
// GET/HEAD /media/{id} dan /v1/media/{id}, plus robots.txt. Endpoint API lain di host CDN → 404.
func (s *Server) cdnGuard(next http.Handler) http.Handler {
	host := s.cdnHost()
	if host == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if requestHost(r) != host {
			next.ServeHTTP(w, r)
			return
		}
		p := r.URL.Path
		switch {
		case p == "/robots.txt":
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=86400")
			_, _ = w.Write([]byte("User-agent: *\nAllow: /media/\nDisallow: /v1/\n"))
		case p == "/healthz":
			next.ServeHTTP(w, r)
		case (r.Method == http.MethodGet || r.Method == http.MethodHead) && (strings.HasPrefix(p, "/media/") || strings.HasPrefix(p, "/v1/media/")):
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Timing-Allow-Origin", "*")
			next.ServeHTTP(w, r)
		default:
			httpx.Error(w, r, httpx.NotFound("Hanya berkas media yang tersedia di domain ini."))
		}
	})
}
