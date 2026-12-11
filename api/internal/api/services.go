package api

import (
	"crypto/subtle"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// Pembagian layanan (microservices) berdasarkan path. Semua layanan memakai kode & database yang sama
// (skema app di Supabase), tetapi di-deploy terpisah sehingga beban & kegagalan terisolasi:
//
//	ai     — Aurora AI (chat, suara, telepon, analisis artikel/pasar)
//	market — data pasar (instrumen, kuotasi, candle) + admin data pasar
//	pay    — checkout, tagihan, langganan, webhook Midtrans/DOKU
//	""     — inti: berita, akun, jurnal, admin, dll. sekaligus gateway untuk layanan lain
var serviceRoutes = []struct {
	name string
	re   *regexp.Regexp
}{
	// AI lebih dulu: /v1/market/instruments/{sym}/ai milik layanan AI, bukan pasar.
	{"ai", regexp.MustCompile(`^/v1/(ai/|articles/[^/]+/ai$|market/instruments/[^/]+/ai$)`)},
	{"market", regexp.MustCompile(`^/v1/(market/|admin/market(/|$))`)},
	{"pay", regexp.MustCompile(`^/v1/(checkout$|billing/)`)},
}

// ServiceOf mengembalikan nama layanan pemilik path ("" = inti).
func ServiceOf(path string) string {
	for _, s := range serviceRoutes {
		if s.re.MatchString(path) {
			return s.name
		}
	}
	return ""
}

const (
	gatewayHeader  = "X-OB-Gateway"
	clientIPHeader = "X-OB-Client-IP"
)

// edge membungkus router: sebagai layanan → tolak path milik layanan lain & panggilan yang tidak lewat gateway;
// sebagai inti → teruskan path milik layanan yang sudah punya URL.
func (s *Server) edge(inner http.Handler) http.Handler {
	if s.Cfg.Service != "" {
		return s.serviceGuard(inner)
	}
	ups := map[string]string{"ai": s.Cfg.AIServiceURL, "market": s.Cfg.MarketServiceURL, "pay": s.Cfg.PayServiceURL}
	proxies := map[string]http.Handler{}
	for name, raw := range ups {
		if raw == "" {
			continue
		}
		u, err := url.Parse(raw)
		if err != nil || u.Host == "" {
			s.Log.Error("URL layanan tidak valid", "service", name, "url", raw)
			continue
		}
		proxies[name] = s.proxyTo(name, u)
	}
	if len(proxies) == 0 {
		return inner
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if p, ok := proxies[ServiceOf(r.URL.Path)]; ok {
			p.ServeHTTP(w, r)
			return
		}
		inner.ServeHTTP(w, r)
	})
}

func (s *Server) proxyTo(name string, u *url.URL) http.Handler {
	rp := &httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(u)
			pr.Out.Host = u.Host
			pr.Out.Header.Set(gatewayHeader, s.Cfg.ServiceSecret)
			pr.Out.Header.Set(clientIPHeader, httpx.ClientIP(pr.In))
		},
		Transport: &http.Transport{
			Proxy:                 http.ProxyFromEnvironment,
			MaxIdleConnsPerHost:   16,
			IdleConnTimeout:       60 * time.Second,
			ResponseHeaderTimeout: 58 * time.Second,
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			s.Log.Error("layanan tidak terjangkau", "service", name, "path", r.URL.Path, "err", err)
			httpx.Error(w, r, &httpx.Problem{Type: "about:blank", Title: "Layanan sementara tidak tersedia", Status: 503, Detail: "Coba lagi sebentar lagi."})
		},
	}
	return rp
}

func (s *Server) serviceGuard(inner http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if p == "/healthz" || p == "/readyz" {
			inner.ServeHTTP(w, r)
			return
		}
		if sec := s.Cfg.ServiceSecret; sec != "" {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get(gatewayHeader)), []byte(sec)) != 1 {
				httpx.Error(w, r, &httpx.Problem{Type: "about:blank", Title: "Akses langsung ke layanan tidak diizinkan", Status: 403})
				return
			}
			// IP asli pengguna dari gateway (tepercaya karena rahasia cocok) → rate limit & log tetap per pengguna.
			if ip := strings.TrimSpace(r.Header.Get(clientIPHeader)); ip != "" {
				r.Header.Set("X-Forwarded-For", ip)
			}
		}
		r.Header.Del(gatewayHeader)
		if ServiceOf(p) != s.Cfg.Service {
			httpx.Error(w, r, &httpx.Problem{Type: "about:blank", Title: "Endpoint bukan milik layanan ini", Status: 404})
			return
		}
		inner.ServeHTTP(w, r)
	})
}
