package ai

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Model & suara TTS Gemini (suara natural untuk mode suara Aurora AI). Bisa diubah lewat env.
func ttsModels() []string {
	if v := strings.TrimSpace(os.Getenv("GEMINI_TTS_MODELS")); v != "" {
		var out []string
		for _, m := range strings.Split(v, ",") {
			if m = strings.TrimSpace(m); m != "" {
				out = append(out, m)
			}
		}
		return out
	}
	return []string{"gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"}
}

func ttsVoice() string {
	if v := strings.TrimSpace(os.Getenv("GEMINI_TTS_VOICE")); v != "" {
		return v
	}
	return "Aoede" // hangat & santai
}

const ttsStyle = "Ucapkan dalam Bahasa Indonesia dengan nada hangat, santai, dan natural seperti teman yang sedang ngobrol, tempo sedang, jeda wajar antar kalimat: "

var rateRe = regexp.MustCompile(`rate=(\d+)`)

// Speak mengubah teks (≤ ±600 karakter) menjadi suara natural; hasil WAV PCM 16-bit mono.
func (s *Service) Speak(ctx context.Context, text string) ([]byte, error) {
	if s == nil || s.G == nil || s.G.Key == "" {
		return nil, ErrDisabled
	}
	body := map[string]any{
		"contents": []map[string]any{{"role": "user", "parts": []map[string]string{{"text": ttsStyle + text}}}},
		"generationConfig": map[string]any{
			"responseModalities": []string{"AUDIO"},
			"speechConfig":       map[string]any{"voiceConfig": map[string]any{"prebuiltVoiceConfig": map[string]any{"voiceName": ttsVoice()}}},
		},
	}
	b, _ := json.Marshal(body)
	var last error = ErrDisabled
	for _, m := range ttsModels() {
		if ctx.Err() != nil {
			break
		}
		cctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		wav, err := s.G.tts(cctx, m, b)
		cancel()
		if err == nil {
			return wav, nil
		}
		last = err
	}
	return nil, last
}

func (g *Gemini) tts(ctx context.Context, model string, body []byte) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.BaseURL+"/models/"+model+":generateContent", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", g.Key)
	res, err := g.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 16<<20))
	if res.StatusCode != 200 {
		return nil, &Error{Code: res.StatusCode, Message: "tts: " + strings.TrimSpace(string(raw[:min(len(raw), 200)]))}
	}
	var r struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					InlineData *struct {
						MimeType string `json:"mimeType"`
						Data     string `json:"data"`
					} `json:"inlineData"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, err
	}
	for _, c := range r.Candidates {
		for _, p := range c.Content.Parts {
			if p.InlineData == nil || p.InlineData.Data == "" {
				continue
			}
			pcm, err := base64.StdEncoding.DecodeString(p.InlineData.Data)
			if err != nil {
				return nil, err
			}
			if strings.Contains(p.InlineData.MimeType, "wav") {
				return pcm, nil
			}
			rate := 24000
			if m := rateRe.FindStringSubmatch(p.InlineData.MimeType); m != nil {
				if n, e := strconv.Atoi(m[1]); e == nil && n > 0 {
					rate = n
				}
			}
			return pcmWav(pcm, rate), nil
		}
	}
	return nil, &Error{Code: 500, Message: "tts: tanpa audio"}
}

// pcmWav membungkus PCM 16-bit little-endian mono menjadi WAV.
func pcmWav(pcm []byte, rate int) []byte {
	var b bytes.Buffer
	w := func(v any) { _ = binary.Write(&b, binary.LittleEndian, v) }
	b.WriteString("RIFF")
	w(uint32(36 + len(pcm)))
	b.WriteString("WAVEfmt ")
	w(uint32(16))
	w(uint16(1))
	w(uint16(1))
	w(uint32(rate))
	w(uint32(rate * 2))
	w(uint16(2))
	w(uint16(16))
	b.WriteString("data")
	w(uint32(len(pcm)))
	b.Write(pcm)
	return b.Bytes()
}
