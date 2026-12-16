package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

// LiveModel: model Gemini Live (audio dua arah real-time) untuk mode telepon Aurora AI.
func LiveModel() string {
	if v := strings.TrimSpace(os.Getenv("GEMINI_LIVE_MODEL")); v != "" {
		return v
	}
	return "gemini-3.8-live"
}

const liveSystem = `

MODE TELEPON: kamu sedang ditelepon pengguna, percakapan berlangsung real-time lewat suara.
- Bicaralah seperti teman yang paham pasar saat teleponan: hangat, santai, natural, pakai Bahasa Indonesia sehari-hari yang sopan.
- Jawab singkat (1–3 kalimat), lalu beri kesempatan pengguna bicara; boleh bertanya balik untuk memperjelas.
- Bila pengguna menyela, berhenti dan dengarkan. Bila hening lama, tawarkan bantuan singkat.
- Jangan membaca simbol, tautan, atau format markdown. Ucapkan angka secara natural.
- Dasarkan jawaban pada KONTEKS OceanPedia di bawah (berita & data pasar terbaru). Gunakan pencarian Google untuk hal yang tidak ada di konteks (IHSG/IDX, berita terkini dari luar), dan sebutkan sumbernya secara lisan.
- Saat panggilan dimulai, sapa singkat: perkenalkan diri sebagai Aurora dari OceanPedia dan tanyakan apa yang ingin dibahas.`

// LiveSession: token sesi sekali pakai untuk browser + model.
type LiveSession struct {
	Token   string    `json:"token"`
	Model   string    `json:"model"`
	Expires time.Time `json:"expires"`
}

// LiveToken membuat token sesaat (ephemeral) yang mengunci model & konfigurasi (prompt sistem + konteks
// OceanPedia, suara, transkripsi), sehingga browser bisa langsung tersambung ke Gemini Live tanpa kunci API.
func (s *Service) LiveToken(ctx context.Context, contextText string, search bool) (*LiveSession, error) {
	if s == nil || s.G == nil || s.G.Key == "" {
		return nil, ErrDisabled
	}
	model := LiveModel()
	now := time.Now().UTC()
	exp := now.Add(30 * time.Minute)
	sys := chatSystem + liveSystem + "\n\nKONTEKS OceanPedia:\n" + contextText
	cfg := map[string]any{
		"responseModalities":       []string{"AUDIO"},
		"speechConfig":             map[string]any{"voiceConfig": map[string]any{"prebuiltVoiceConfig": map[string]any{"voiceName": ttsVoice()}}, "languageCode": "id-ID"},
		"systemInstruction":        map[string]any{"parts": []map[string]string{{"text": sys}}},
		"inputAudioTranscription":  map[string]any{},
		"outputAudioTranscription": map[string]any{},
	}
	if search {
		cfg["tools"] = []map[string]any{{"googleSearch": map[string]any{}}}
	}
	body := map[string]any{
		"uses":                 1,
		"expireTime":           exp.Format(time.RFC3339),
		"newSessionExpireTime": now.Add(2 * time.Minute).Format(time.RFC3339),
		"liveConnectConstraints": map[string]any{
			"model":  "models/" + model,
			"config": cfg,
		},
	}
	b, _ := json.Marshal(body)
	cctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(cctx, http.MethodPost, s.G.BaseURL+"/auth_tokens", bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", s.G.Key)
	res, err := s.G.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode != 200 {
		return nil, &Error{Code: res.StatusCode, Message: "live token: " + strings.TrimSpace(string(raw[:min(len(raw), 300)]))}
	}
	var out struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || out.Name == "" {
		return nil, &Error{Code: 500, Message: "live token kosong"}
	}
	return &LiveSession{Token: out.Name, Model: model, Expires: exp}, nil
}
