package api

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/mrasulco-max/oceanpedia/api/internal/config"
)

func TestServiceOf(t *testing.T) {
	cases := map[string]string{
		"/v1/ai/chat":                        "ai",
		"/v1/articles/abc/ai":                "ai",
		"/v1/market/instruments/BTCUSD/ai":   "ai",
		"/v1/market/instruments/BTCUSD":      "market",
		"/v1/market/quotes":                  "market",
		"/v1/admin/market/instruments/X":     "market",
		"/v1/admin/marketing":                "",
		"/v1/billing/midtrans/notify":        "pay",
		"/v1/checkout":                       "pay",
		"/v1/articles/abc":                   "",
		"/v1/me/journal":                     "",
		"/v1/articles/abc/ai-something-else": "",
	}
	for p, want := range cases {
		if got := ServiceOf(p); got != want {
			t.Errorf("%s: %q, mau %q", p, got, want)
		}
	}
}

func TestGatewayProxiesToService(t *testing.T) {
	var gotSecret, gotIP, gotPath string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotSecret, gotIP, gotPath = r.Header.Get(gatewayHeader), r.Header.Get(clientIPHeader), r.URL.Path
		_, _ = io.WriteString(w, "dari-layanan-ai")
	}))
	defer up.Close()
	s := &Server{Cfg: config.Config{AIServiceURL: up.URL, ServiceSecret: "rahasia"}, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	local := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, "lokal") })
	h := s.edge(local)

	rr := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/v1/ai/chat", nil)
	req.Header.Set("X-Forwarded-For", "1.2.3.4")
	h.ServeHTTP(rr, req)
	if rr.Body.String() != "dari-layanan-ai" || gotSecret != "rahasia" || gotIP != "1.2.3.4" || gotPath != "/v1/ai/chat" {
		t.Fatalf("proxy: body=%q secret=%q ip=%q path=%q", rr.Body.String(), gotSecret, gotIP, gotPath)
	}
	rr = httptest.NewRecorder()
	h.ServeHTTP(rr, httptest.NewRequest("GET", "/v1/market/quotes", nil))
	if rr.Body.String() != "lokal" {
		t.Fatalf("pasar tanpa URL harus ditangani inti: %q", rr.Body.String())
	}
}

func TestServiceGuard(t *testing.T) {
	s := &Server{Cfg: config.Config{Service: "ai", ServiceSecret: "rahasia"}}
	var seenIP string
	h := s.edge(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenIP = r.Header.Get("X-Forwarded-For")
		w.WriteHeader(204)
	}))
	do := func(path, secret string) int {
		rr := httptest.NewRecorder()
		req := httptest.NewRequest("GET", path, nil)
		if secret != "" {
			req.Header.Set(gatewayHeader, secret)
			req.Header.Set(clientIPHeader, "9.9.9.9")
		}
		h.ServeHTTP(rr, req)
		return rr.Code
	}
	if c := do("/v1/ai/usage", ""); c != 403 {
		t.Fatalf("tanpa rahasia: %d", c)
	}
	if c := do("/v1/ai/usage", "salah"); c != 403 {
		t.Fatalf("rahasia salah: %d", c)
	}
	if c := do("/v1/ai/usage", "rahasia"); c != 204 || seenIP != "9.9.9.9" {
		t.Fatalf("lewat gateway: %d ip=%q", c, seenIP)
	}
	if c := do("/v1/articles/x", "rahasia"); c != 404 {
		t.Fatalf("path milik inti: %d", c)
	}
	if c := do("/healthz", ""); c != 204 {
		t.Fatalf("healthz: %d", c)
	}
}
