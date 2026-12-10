package ai

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Claude: klien Anthropic Messages API untuk chat Aurora AI (opsional; aktif bila ANTHROPIC_API_KEY diisi).
// Mendukung pencarian web real-time lewat alat server `web_search`.
type Claude struct {
	Key     string
	Models  []string
	BaseURL string
	HTTP    *http.Client
	Attempt time.Duration
}

// DefaultClaudeModels: model utama lalu cadangan yang lebih ringan.
var DefaultClaudeModels = []string{"claude-sonnet-5-5", "claude-haiku-5-5"}

func NewClaude(key string, models []string) *Claude {
	if len(models) == 0 {
		models = DefaultClaudeModels
	}
	return &Claude{Key: strings.TrimSpace(key), Models: models, BaseURL: "https://api.anthropic.com", HTTP: &http.Client{Timeout: 70 * time.Second}}
}

func (c *Claude) Enabled() bool { return c != nil && c.Key != "" }

// claudeMessages: ubah giliran (user/model) menjadi pesan Anthropic yang berselang-seling user/assistant.
func claudeMessages(turns []Turn) []map[string]any {
	type msg struct {
		role  string
		parts []map[string]any
	}
	var out []msg
	for _, t := range turns {
		role := "user"
		if t.Role == "model" || t.Role == "assistant" {
			role = "assistant"
		}
		var parts []map[string]any
		if len(t.ImageData) > 0 && strings.HasPrefix(t.ImageMime, "image/") {
			parts = append(parts, map[string]any{"type": "image", "source": map[string]any{"type": "base64", "media_type": t.ImageMime, "data": base64.StdEncoding.EncodeToString(t.ImageData)}})
		}
		if strings.TrimSpace(t.Text) != "" {
			parts = append(parts, map[string]any{"type": "text", "text": t.Text})
		}
		if len(parts) == 0 {
			continue
		}
		if len(out) > 0 && out[len(out)-1].role == role {
			out[len(out)-1].parts = append(out[len(out)-1].parts, parts...)
			continue
		}
		out = append(out, msg{role, parts})
	}
	// Anthropic mewajibkan pesan pertama dari user.
	if len(out) > 0 && out[0].role != "user" {
		out = append([]msg{{"user", []map[string]any{{"type": "text", "text": "(mulai)"}}}}, out...)
	}
	res := make([]map[string]any, 0, len(out))
	for _, m := range out {
		res = append(res, map[string]any{"role": m.role, "content": m.parts})
	}
	return res
}

// ChatText: jawaban teks; web=true mengizinkan pencarian web (maks. 3 kali) dan mengembalikan sumbernya.
func (c *Claude) ChatText(ctx context.Context, system string, turns []Turn, web bool) (string, string, []WebSource, error) {
	if !c.Enabled() {
		return "", "", nil, ErrDisabled
	}
	body := map[string]any{
		"max_tokens":  2048,
		"system":      system,
		"messages":    claudeMessages(turns),
		"temperature": 0.5,
	}
	if web {
		body["tools"] = []map[string]any{{"type": "web_search_20250305", "name": "web_search", "max_uses": 3}}
	}
	attempt := c.Attempt
	if attempt == 0 {
		attempt = 20 * time.Second
	}
	if web {
		attempt += 12 * time.Second
	}
	var last error
	for _, m := range c.Models {
		if ctx.Err() != nil {
			break
		}
		body["model"] = m
		b, _ := json.Marshal(body)
		cctx, cancel := context.WithTimeout(ctx, attempt)
		text, src, err := c.call(cctx, b)
		cancel()
		if err == nil && strings.TrimSpace(text) != "" {
			return strings.TrimSpace(text), m, src, nil
		}
		if err == nil {
			err = &Error{Code: 500, Message: "jawaban kosong"}
		}
		last = err
	}
	if last == nil {
		last = ErrDisabled
	}
	return "", "", nil, last
}

func (c *Claude) call(ctx context.Context, body []byte) (string, []WebSource, error) {
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(c.BaseURL, "/")+"/v1/messages", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", c.Key)
	req.Header.Set("anthropic-version", "2023-06-01")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode != 200 {
		var e struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(raw, &e)
		return "", nil, &Error{Code: res.StatusCode, Message: fmt.Sprintf("claude: %s", e.Error.Message)}
	}
	var r struct {
		Content []struct {
			Type      string `json:"type"`
			Text      string `json:"text"`
			Citations []struct {
				URL   string `json:"url"`
				Title string `json:"title"`
			} `json:"citations"`
			Content json.RawMessage `json:"content"`
		} `json:"content"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return "", nil, err
	}
	var sb strings.Builder
	var src []WebSource
	seen := map[string]bool{}
	add := func(url, title string) {
		if url == "" || seen[url] || len(src) >= 6 {
			return
		}
		seen[url] = true
		if title == "" {
			title = hostOf(url)
		}
		src = append(src, WebSource{Title: title, URL: url})
	}
	for _, b := range r.Content {
		if b.Type == "text" {
			sb.WriteString(b.Text)
			for _, ci := range b.Citations {
				add(ci.URL, hostOf(ci.URL))
			}
		}
	}
	// Bila tidak ada sitasi, pakai hasil pencarian yang dikembalikan alat.
	if len(src) == 0 {
		for _, b := range r.Content {
			if b.Type != "web_search_tool_result" {
				continue
			}
			var items []struct {
				URL   string `json:"url"`
				Title string `json:"title"`
			}
			if json.Unmarshal(b.Content, &items) == nil {
				for _, it := range items {
					add(it.URL, hostOf(it.URL))
				}
			}
		}
	}
	return sb.String(), src, nil
}

func hostOf(u string) string {
	h := u
	if i := strings.Index(h, "://"); i >= 0 {
		h = h[i+3:]
	}
	if i := strings.IndexAny(h, "/?#"); i >= 0 {
		h = h[:i]
	}
	return strings.TrimPrefix(h, "www.")
}
