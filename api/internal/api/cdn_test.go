package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/mrasulco-max/oceanpedia/api/internal/config"
)

func TestMediaURLUsesCDN(t *testing.T) {
	r := httptest.NewRequest("GET", "https://api.jalaexplorer.tech/v1/admin/media", nil)
	s := &Server{Cfg: config.Config{MediaPublicURL: "https://cdn.jalaexplorer.tech"}}
	if got := s.mediaURL(r, "abc"); got != "https://cdn.jalaexplorer.tech/media/abc" {
		t.Fatalf("mediaURL = %q", got)
	}
	s.Cfg.MediaPublicURL = ""
	if got := s.mediaURL(r, "abc"); got != "https://api.jalaexplorer.tech/v1/media/abc" {
		t.Fatalf("mediaURL tanpa CDN = %q", got)
	}
}

func TestCDNGuard(t *testing.T) {
	s := &Server{Cfg: config.Config{MediaPublicURL: "https://cdn.jalaexplorer.tech"}}
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(299) })
	h := s.cdnGuard(ok)
	cases := []struct {
		method, host, path string
		want               int
	}{
		{"GET", "cdn.jalaexplorer.tech", "/media/x", 299},
		{"HEAD", "cdn.jalaexplorer.tech:443", "/v1/media/x", 299},
		{"GET", "cdn.jalaexplorer.tech", "/v1/articles", 404},
		{"POST", "cdn.jalaexplorer.tech", "/media/x", 404},
		{"GET", "cdn.jalaexplorer.tech", "/robots.txt", 200},
		{"GET", "api.jalaexplorer.tech", "/v1/articles", 299},
	}
	for _, c := range cases {
		r := httptest.NewRequest(c.method, "http://"+c.host+c.path, nil)
		r.Host = c.host
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.want {
			t.Errorf("%s %s%s = %d, mau %d", c.method, c.host, c.path, w.Code, c.want)
		}
	}
}
