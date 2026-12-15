// Package ai menghasilkan Analisis AI (ringkasan berita & pasar) dengan Gemini API.
// API key hanya dipakai di server.
package ai

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Gemini memanggil generateContent; bila model utama sibuk/tidak tersedia, model berikutnya dicoba.
type Gemini struct {
	Key    string
	Models []string
	// Attempt: batas waktu per model sebelum pindah ke model berikutnya (default 15 detik).
	Attempt time.Duration
	BaseURL string
	HTTP    *http.Client
	// OnUsage (opsional) dipanggil setiap jawaban sukses dengan jumlah token masuk/keluar.
	OnUsage func(model string, in, out int)
}

func NewGemini(key string, models []string) *Gemini {
	if len(models) == 0 {
		// Urutan: cepat & stabil dulu (analisis harus segera tampil), lalu model cadangan.
		models = []string{"gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-flash-latest"}
	}
	return &Gemini{Key: key, Models: models, BaseURL: "https://generativelanguage.googleapis.com/v1beta", HTTP: &http.Client{Timeout: 40 * time.Second}}
}

// Error dari Gemini API.
type Error struct {
	Code    int
	Message string
}

func (e *Error) Error() string { return fmt.Sprintf("gemini %d: %s", e.Code, e.Message) }

// retryable: kuota/sibuk/model tidak tersedia → coba model lain.
func retryable(err error) bool {
	var e *Error
	if errors.As(err, &e) {
		return e.Code == 404 || e.Code == 429 || e.Code >= 500
	}
	return !errors.Is(err, context.Canceled) // termasuk batas waktu per model → coba model berikutnya
}

// JSON meminta keluaran JSON sesuai schema dan mengurainya ke out. Mengembalikan nama model yang menjawab.
func (g *Gemini) JSON(ctx context.Context, system, prompt string, schema map[string]any, out any) (string, error) {
	cfg := map[string]any{"temperature": 0.3, "responseMimeType": "application/json", "responseSchema": schema}
	return g.generate(ctx, system, prompt, cfg, func(text string) error {
		if err := json.Unmarshal([]byte(text), out); err != nil {
			return fmt.Errorf("gemini: JSON tidak valid: %w", err)
		}
		return nil
	})
}

// Text menghasilkan jawaban teks biasa.
func (g *Gemini) Text(ctx context.Context, system, prompt string) (string, string, error) {
	var ans string
	model, err := g.generate(ctx, system, prompt, map[string]any{"temperature": 0.4}, func(t string) error {
		ans = strings.TrimSpace(t)
		if ans == "" {
			return &Error{Code: 500, Message: "jawaban kosong"}
		}
		return nil
	})
	return ans, model, err
}

// Turn satu giliran percakapan; Image (opsional) dikirim inline (gambar chart dari pengguna).
type Turn struct {
	Role      string // user | model
	Text      string
	ImageMime string
	ImageData []byte
}

func contents(turns []Turn) []map[string]any {
	out := make([]map[string]any, 0, len(turns))
	for _, t := range turns {
		parts := []map[string]any{}
		if len(t.ImageData) > 0 {
			parts = append(parts, map[string]any{"inlineData": map[string]any{"mimeType": t.ImageMime, "data": base64.StdEncoding.EncodeToString(t.ImageData)}})
		}
		if t.Text != "" {
			parts = append(parts, map[string]any{"text": t.Text})
		}
		role := "user"
		if t.Role == "model" {
			role = "model"
		}
		out = append(out, map[string]any{"role": role, "parts": parts})
	}
	return out
}

// ChatText: percakapan multi-giliran (dengan gambar opsional) → jawaban teks.
func (g *Gemini) ChatText(ctx context.Context, system string, turns []Turn) (string, string, error) {
	var ans string
	model, err := g.generateTurns(ctx, system, turns, map[string]any{"temperature": 0.5}, func(t string) error {
		ans = strings.TrimSpace(t)
		if ans == "" {
			return &Error{Code: 500, Message: "jawaban kosong"}
		}
		return nil
	})
	return ans, model, err
}

// WebSource: sumber web hasil Google Search grounding (judul biasanya nama domain media).
type WebSource struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

// ChatTextWeb: seperti ChatText tetapi model boleh mencari di web (Google Search) untuk data real-time.
// Mengembalikan sumber web yang dipakai. Bila model menolak alat pencarian, otomatis jatuh ke ChatText biasa.
func (g *Gemini) ChatTextWeb(ctx context.Context, system string, turns []Turn) (string, string, []WebSource, error) {
	body := map[string]any{
		"systemInstruction": map[string]any{"parts": []map[string]string{{"text": system}}},
		"contents":          contents(turns),
		"generationConfig":  map[string]any{"temperature": 0.5},
		"tools":             []map[string]any{{"google_search": map[string]any{}}},
	}
	b, _ := json.Marshal(body)
	attempt := g.Attempt
	if attempt == 0 {
		attempt = 15 * time.Second
	}
	// Pencarian web butuh waktu lebih lama dari jawaban biasa.
	attempt += 10 * time.Second
	var last error
	for _, m := range g.Models {
		if ctx.Err() != nil {
			break
		}
		cctx, cancel := context.WithTimeout(ctx, attempt)
		text, src, err := g.callFull(cctx, m, b)
		cancel()
		if err == nil && strings.TrimSpace(text) != "" {
			return strings.TrimSpace(text), m, src, nil
		}
		if err == nil {
			err = &Error{Code: 500, Message: "jawaban kosong"}
		}
		last = err
		if ctx.Err() != nil {
			break
		}
	}
	if ctx.Err() != nil {
		return "", "", nil, last
	}
	// Cadangan: tanpa pencarian web.
	ans, model, err := g.ChatText(ctx, system, turns)
	return ans, model, nil, err
}

// ChatJSON: seperti JSON tetapi dengan giliran (mis. gambar chart + catatan).
func (g *Gemini) ChatJSON(ctx context.Context, system string, turns []Turn, schema map[string]any, out any) (string, error) {
	cfg := map[string]any{"temperature": 0.2, "responseMimeType": "application/json", "responseSchema": schema}
	return g.generateTurns(ctx, system, turns, cfg, func(text string) error {
		if err := json.Unmarshal([]byte(text), out); err != nil {
			return fmt.Errorf("gemini: JSON tidak valid: %w", err)
		}
		return nil
	})
}

func (g *Gemini) generate(ctx context.Context, system, prompt string, cfg map[string]any, parse func(string) error) (string, error) {
	return g.generateTurns(ctx, system, []Turn{{Role: "user", Text: prompt}}, cfg, parse)
}

func (g *Gemini) generateTurns(ctx context.Context, system string, turns []Turn, cfg map[string]any, parse func(string) error) (string, error) {
	body := map[string]any{
		"systemInstruction": map[string]any{"parts": []map[string]string{{"text": system}}},
		"contents":          contents(turns),
		"generationConfig":  cfg,
	}
	b, _ := json.Marshal(body)
	var last error
	attempt := g.Attempt
	if attempt == 0 {
		attempt = 15 * time.Second
	}
	for _, m := range g.Models {
		if ctx.Err() != nil {
			break
		}
		cctx, cancel := context.WithTimeout(ctx, attempt)
		text, err := g.call(cctx, m, b)
		cancel()
		if err == nil {
			if err = parse(text); err == nil {
				return m, nil
			}
		}
		last = err
		if !retryable(err) {
			break
		}
	}
	return "", last
}

func (g *Gemini) call(ctx context.Context, model string, body []byte) (string, error) {
	t, _, err := g.callFull(ctx, model, body)
	return t, err
}

func (g *Gemini) callFull(ctx context.Context, model string, body []byte) (string, []WebSource, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.BaseURL+"/models/"+model+":generateContent", bytes.NewReader(body))
	if err != nil {
		return "", nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", g.Key)
	res, err := g.HTTP.Do(req)
	if err != nil {
		return "", nil, err
	}
	defer res.Body.Close()
	var r struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text    string `json:"text"`
					Thought bool   `json:"thought"`
				} `json:"parts"`
			} `json:"content"`
			FinishReason      string `json:"finishReason"`
			GroundingMetadata *struct {
				GroundingChunks []struct {
					Web *struct {
						URI   string `json:"uri"`
						Title string `json:"title"`
					} `json:"web"`
				} `json:"groundingChunks"`
			} `json:"groundingMetadata"`
		} `json:"candidates"`
		Error *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
		Usage *struct {
			Prompt     int `json:"promptTokenCount"`
			Candidates int `json:"candidatesTokenCount"`
			Thoughts   int `json:"thoughtsTokenCount"`
			Tool       int `json:"toolUsePromptTokenCount"`
		} `json:"usageMetadata"`
	}
	if err := json.NewDecoder(res.Body).Decode(&r); err != nil {
		return "", nil, &Error{Code: res.StatusCode, Message: "respons tidak valid"}
	}
	if r.Error != nil {
		return "", nil, &Error{Code: r.Error.Code, Message: r.Error.Message}
	}
	if res.StatusCode != http.StatusOK || len(r.Candidates) == 0 {
		return "", nil, &Error{Code: max(res.StatusCode, 500), Message: "tanpa kandidat"}
	}
	if g.OnUsage != nil && r.Usage != nil {
		g.OnUsage(model, r.Usage.Prompt+r.Usage.Tool, r.Usage.Candidates+r.Usage.Thoughts)
	}
	var sb strings.Builder
	for _, p := range r.Candidates[0].Content.Parts {
		if !p.Thought {
			sb.WriteString(p.Text)
		}
	}
	var src []WebSource
	seen := map[string]bool{}
	if gm := r.Candidates[0].GroundingMetadata; gm != nil {
		for _, c := range gm.GroundingChunks {
			if c.Web == nil || c.Web.URI == "" || seen[c.Web.Title+c.Web.URI] || len(src) >= 6 {
				continue
			}
			seen[c.Web.Title+c.Web.URI] = true
			src = append(src, WebSource{Title: c.Web.Title, URL: c.Web.URI})
		}
	}
	return sb.String(), src, nil
}

// ReadURL meminta model membaca halaman lewat alat url_context dan mengembalikan isi beritanya apa adanya.
// Dipakai bot berita bila server tidak bisa mengambil halaman sumber secara langsung.
func (g *Gemini) ReadURL(ctx context.Context, pageURL string) (string, string, error) {
	body := map[string]any{
		"systemInstruction": map[string]any{"parts": []map[string]string{{"text": "Kamu alat ekstraksi teks. Salin isi utama berita dari halaman yang diberikan apa adanya, dalam bahasa aslinya, tanpa ringkasan, komentar, atau tambahan. Buang menu, iklan, dan tautan terkait. Bila halaman tidak bisa dibuka, jawab persis: GAGAL"}}},
		"contents":          []map[string]any{{"role": "user", "parts": []map[string]string{{"text": "Salin isi berita dari: " + pageURL}}}},
		"generationConfig":  map[string]any{"temperature": 0},
		"tools":             []map[string]any{{"url_context": map[string]any{}}},
	}
	b, _ := json.Marshal(body)
	var last error
	for _, m := range g.Models {
		if ctx.Err() != nil {
			break
		}
		t, _, err := g.callFull(ctx, m, b)
		if err == nil {
			t = strings.TrimSpace(t)
			if t == "" || strings.HasPrefix(t, "GAGAL") {
				return "", m, errors.New("halaman tidak terbaca")
			}
			return t, m, nil
		}
		last = err
		if !retryable(err) {
			break
		}
	}
	return "", "", last
}
