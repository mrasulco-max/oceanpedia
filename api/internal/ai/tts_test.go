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

func TestSpeakWrapsPCM(t *testing.T) {
	pcm := []byte{1, 0, 2, 0, 3, 0, 4, 0}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		if !strings.Contains(r.URL.Path, "tts") || !strings.Contains(string(b), `"AUDIO"`) || !strings.Contains(string(b), "voiceName") {
			t.Errorf("permintaan TTS salah: %s %s", r.URL.Path, b)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"parts": []any{map[string]any{"inlineData": map[string]any{"mimeType": "audio/L16;codec=pcm;rate=24000", "data": base64.StdEncoding.EncodeToString(pcm)}}}}}}})
	}))
	defer srv.Close()
	g := NewGemini("k", []string{"m1"})
	g.BaseURL = srv.URL
	wav, err := (&Service{G: g}).Speak(context.Background(), "Halo")
	if err != nil {
		t.Fatal(err)
	}
	if string(wav[0:4]) != "RIFF" || string(wav[8:12]) != "WAVE" || len(wav) != 44+len(pcm) {
		t.Fatalf("wav tidak valid: %d", len(wav))
	}
	if rate := int(wav[24]) | int(wav[25])<<8 | int(wav[26])<<16; rate != 24000 {
		t.Fatalf("rate %d", rate)
	}
}
