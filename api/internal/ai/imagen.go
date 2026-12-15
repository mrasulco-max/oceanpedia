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
