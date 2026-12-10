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

func TestClaudeChatWebSources(t *testing.T) {
	var body map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "k" || r.Header.Get("anthropic-version") == "" {
			t.Errorf("header kurang")
		}
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &body)
		_, _ = w.Write([]byte(`{"content":[{"type":"server_tool_use"},{"type":"web_search_tool_result","content":[{"url":"https://www.reuters.com/a","title":"A"}]},{"type":"text","text":"IHSG naik 0,5%","citations":[{"url":"https://www.reuters.com/a","title":"A"}]},{"type":"text","text":" menurut Reuters."}]}`))
	}))
	defer srv.Close()
	c := NewClaude("k", []string{"claude-x"})
	c.BaseURL = srv.URL
	ans, model, src, err := c.ChatText(context.Background(), "sys", []Turn{{Role: "user", Text: "ctx"}, {Role: "model", Text: "ok"}, {Role: "user", Text: "IHSG?"}}, true)
	if err != nil || model != "claude-x" || ans != "IHSG naik 0,5% menurut Reuters." {
		t.Fatalf("ans=%q model=%q err=%v", ans, model, err)
	}
	if len(src) != 1 || src[0].Title != "reuters.com" {
		t.Fatalf("sumber %+v", src)
	}
	msgs := body["messages"].([]any)
	if len(msgs) != 3 || msgs[1].(map[string]any)["role"] != "assistant" {
		t.Fatalf("pesan %+v", msgs)
	}
	if !strings.Contains(func() string { b, _ := json.Marshal(body["tools"]); return string(b) }(), "web_search") {
		t.Fatal("alat web_search tidak dikirim")
	}
}

func TestServiceClaudeFallsBackToGemini(t *testing.T) {
	cs := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(529)
		_, _ = w.Write([]byte(`{"error":{"message":"overloaded"}}`))
	}))
	defer cs.Close()
	gs := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"parts": []any{map[string]any{"text": "dari gemini"}}}}}})
	}))
	defer gs.Close()
	c := NewClaude("k", []string{"c1"})
	c.BaseURL = cs.URL
	g := NewGemini("k", []string{"g1"})
	g.BaseURL = gs.URL
	s := &Service{G: g, C: c}
	if p := s.Providers(); len(p) != 2 || p[1] != "claude" {
		t.Fatalf("providers %v", p)
	}
	ans, model, _, err := s.ChatWith(context.Background(), "ctx", []Turn{{Role: "user", Text: "hai"}}, false, "claude")
	if err != nil || ans != "dari gemini" || model != "g1" {
		t.Fatalf("ans=%q model=%q err=%v", ans, model, err)
	}
}
