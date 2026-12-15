package ai

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
)

// Imagen membuat satu gambar dengan model Imagen lewat Gemini API (endpoint :predict).
// Hasil: tipe MIME dan isi berkas. aspect mis. "16:9".
func (g *Gemini) Imagen(ctx context.Context, model, prompt, aspect string) (string, []byte, error) {
	if g == nil || g.Key == "" {
		return "", nil, ErrDisabled
	}
	body, _ := json.Marshal(map[string]any{
		"instances":  []map[string]string{{"prompt": prompt}},
		"parameters": map[string]any{"sampleCount": 1, "aspectRatio": aspect, "personGeneration": "allow_adult"},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.BaseURL+"/models/"+model+":predict", bytes.NewReader(body))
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
		Predictions []struct {
			Bytes string `json:"bytesBase64Encoded"`
			Mime  string `json:"mimeType"`
		} `json:"predictions"`
		Error *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 20<<20)).Decode(&r); err != nil {
		return "", nil, fmt.Errorf("imagen HTTP %d: %w", res.StatusCode, err)
	}
	if r.Error != nil || res.StatusCode != http.StatusOK {
		msg := ""
		if r.Error != nil {
			msg = r.Error.Message
		}
		if len(msg) > 240 {
			msg = msg[:240]
		}
		return "", nil, fmt.Errorf("imagen HTTP %d: %s", res.StatusCode, msg)
	}
	if len(r.Predictions) == 0 || r.Predictions[0].Bytes == "" {
		return "", nil, errors.New("imagen: tidak ada gambar (mungkin ditolak filter keamanan)")
	}
	data, err := base64.StdEncoding.DecodeString(r.Predictions[0].Bytes)
	if err != nil {
		return "", nil, err
	}
	mime := r.Predictions[0].Mime
	if mime == "" {
		mime = http.DetectContentType(data)
	}
	return mime, data, nil
}

// GenerateImage membuat satu gambar dengan model gambar Gemini (mis. gemini-2.5-flash-image)
// lewat generateContent. Imagen (:predict) sudah ditutup di Gemini API.
func (g *Gemini) GenerateImage(ctx context.Context, model, prompt, aspect string) (string, []byte, error) {
	if g == nil || g.Key == "" {
		return "", nil, ErrDisabled
	}
	body, _ := json.Marshal(map[string]any{
		"contents": []map[string]any{{"role": "user", "parts": []map[string]string{{"text": prompt}}}},
		"generationConfig": map[string]any{
			"responseModalities": []string{"IMAGE"},
			"imageConfig":        map[string]any{"aspectRatio": aspect},
		},
	})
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
					Inline *struct {
						Mime string `json:"mimeType"`
						Data string `json:"data"`
					} `json:"inlineData"`
				} `json:"parts"`
			} `json:"content"`
			FinishReason string `json:"finishReason"`
		} `json:"candidates"`
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 20<<20)).Decode(&r); err != nil {
		return "", nil, fmt.Errorf("gambar HTTP %d: %w", res.StatusCode, err)
	}
	if r.Error != nil || res.StatusCode != http.StatusOK {
		msg := ""
		if r.Error != nil {
			msg = r.Error.Message
		}
		if len(msg) > 240 {
			msg = msg[:240]
		}
		return "", nil, fmt.Errorf("gambar %s HTTP %d: %s", model, res.StatusCode, msg)
	}
	for _, c := range r.Candidates {
		for _, p := range c.Content.Parts {
			if p.Inline != nil && p.Inline.Data != "" {
				data, err := base64.StdEncoding.DecodeString(p.Inline.Data)
				if err != nil {
					return "", nil, err
				}
				mime := p.Inline.Mime
				if mime == "" {
					mime = http.DetectContentType(data)
				}
				return mime, data, nil
			}
		}
	}
	reason := ""
	if len(r.Candidates) > 0 {
		reason = r.Candidates[0].FinishReason
	}
	return "", nil, fmt.Errorf("gambar %s: tidak ada gambar (%s)", model, reason)
}
