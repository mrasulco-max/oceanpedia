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

func TestChatTextWebSources(t *testing.T) {
	var sawTool bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		sawTool = strings.Contains(string(b), "google_search")
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{map[string]any{
			"content": map[string]any{"parts": []any{map[string]any{"text": "IHSG naik 0,5% menurut Reuters."}}},
			"groundingMetadata": map[string]any{"groundingChunks": []any{
				map[string]any{"web": map[string]any{"uri": "https://example.com/a", "title": "reuters.com"}},
				map[string]any{"web": map[string]any{"uri": "https://example.com/a", "title": "reuters.com"}},
			}},
		}}})
	}))
	defer srv.Close()
	g := NewGemini("k", []string{"m1"})
	g.BaseURL = srv.URL
	ans, model, src, err := g.ChatTextWeb(context.Background(), "sys", []Turn{{Role: "user", Text: "IHSG?"}})
	if err != nil || model != "m1" || !strings.Contains(ans, "IHSG") {
		t.Fatalf("ans=%q model=%q err=%v", ans, model, err)
	}
	if !sawTool {
		t.Fatal("permintaan tidak menyertakan alat google_search")
	}
	if len(src) != 1 || src[0].Title != "reuters.com" {
		t.Fatalf("sumber: %+v", src)
	}
}

func TestChatTextWebFallback(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		b, _ := io.ReadAll(r.Body)
		if strings.Contains(string(b), "google_search") {
			w.WriteHeader(400)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]any{"code": 400, "message": "Search Grounding is not supported"}})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"parts": []any{map[string]any{"text": "jawaban biasa"}}}}}})
	}))
	defer srv.Close()
	g := NewGemini("k", []string{"m1"})
	g.BaseURL = srv.URL
	ans, _, src, err := g.ChatTextWeb(context.Background(), "sys", []Turn{{Role: "user", Text: "?"}})
	if err != nil || ans != "jawaban biasa" || src != nil {
		t.Fatalf("ans=%q src=%v err=%v", ans, src, err)
	}
}

func TestTranscribeSendsAudio(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		if !strings.Contains(string(b), `"mimeType":"audio/wav"`) {
			t.Errorf("audio tidak dikirim: %s", string(b)[:200])
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"parts": []any{map[string]any{"text": "\"Bagaimana IHSG hari ini?\"\n"}}}}}})
	}))
	defer srv.Close()
	g := NewGemini("k", []string{"m1"})
	g.BaseURL = srv.URL
	s := &Service{G: g}
	got, err := s.Transcribe(context.Background(), "audio/wav", []byte("RIFF....WAVEdata"))
	if err != nil || got != "Bagaimana IHSG hari ini?" {
		t.Fatalf("got=%q err=%v", got, err)
	}
}
