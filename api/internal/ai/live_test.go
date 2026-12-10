package ai

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLiveTokenLocksConfig(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasSuffix(r.URL.Path, "/auth_tokens") || r.Header.Get("x-goog-api-key") != "k" {
			t.Errorf("permintaan salah %s", r.URL.Path)
		}
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &got)
		_, _ = w.Write([]byte(`{"name":"authTokens/abc"}`))
	}))
	defer srv.Close()
	g := NewGemini("k", []string{"m1"})
	g.BaseURL = srv.URL
	sess, err := (&Service{G: g}).LiveToken(context.Background(), "IHSG +0,5%", true)
	if err != nil || sess.Token != "authTokens/abc" || sess.Model == "" {
		t.Fatalf("sess=%+v err=%v", sess, err)
	}
	lc := got["liveConnectConstraints"].(map[string]any)
	cfg := lc["config"].(map[string]any)
	sys, _ := json.Marshal(cfg["systemInstruction"])
	if !strings.Contains(string(sys), "IHSG +0,5%") || !strings.Contains(string(sys), "MODE TELEPON") {
		t.Fatalf("prompt sistem: %s", sys)
	}
	if got["uses"].(float64) != 1 || cfg["tools"] == nil || !strings.HasPrefix(lc["model"].(string), "models/") {
		t.Fatalf("body %+v", got)
	}
}
