package ai

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGenerateImage(t *testing.T) {
	img := []byte("\x89PNG fake")
	var gotPath, gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		b, _ := io.ReadAll(r.Body)
		gotBody = string(b)
		if r.Header.Get("x-goog-api-key") != "k" {
			t.Error("kunci tidak terkirim")
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"parts": []any{
			map[string]any{"text": "ok"},
			map[string]any{"inlineData": map[string]any{"mimeType": "image/png", "data": base64.StdEncoding.EncodeToString(img)}},
		}}}}})
	}))
	defer srv.Close()
	g := NewGemini("k", nil)
	g.BaseURL = srv.URL
	mime, data, err := g.GenerateImage(context.Background(), "gemini-2.5-flash-image", "a gold bar", "16:9")
	if err != nil || mime != "image/png" || string(data) != string(img) {
		t.Fatalf("mime=%q data=%q err=%v", mime, data, err)
	}
	if gotPath != "/models/gemini-2.5-flash-image:generateContent" || !strings.Contains(gotBody, `"aspectRatio":"16:9"`) || !strings.Contains(gotBody, `"IMAGE"`) {
		t.Fatalf("path=%s body=%s", gotPath, gotBody)
	}
}

func TestGenerateImageError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"error":{"code":429,"message":"quota exceeded"}}`))
	}))
	defer srv.Close()
	g := NewGemini("k", nil)
	g.BaseURL = srv.URL
	if _, _, err := g.GenerateImage(context.Background(), "m", "p", "16:9"); err == nil || !strings.Contains(err.Error(), "429") || !strings.Contains(err.Error(), "quota") {
		t.Fatalf("err=%v", err)
	}
}
