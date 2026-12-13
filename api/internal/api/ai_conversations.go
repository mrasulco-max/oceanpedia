package api

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// ======================================================================= Riwayat percakapan Aurora AI
//
// Dipakai sidebar Aurora AI desktop: daftar percakapan, buka, simpan (id dibuat klien), hapus.

const (
	aiConvListLimit   = 200
	aiConvMaxBody     = 2 << 20 // 2 MB: pesan beserta chart & tautan berita
	aiConvMaxMessages = 200
	aiConvMaxContent  = 40000
	aiConvMaxTitle    = 120
)

// GET /v1/me/ai/conversations — daftar percakapan (terbaru dulu, tanpa isi pesan).
func (s *Server) aiConversations(w http.ResponseWriter, r *http.Request) error {
	list, err := s.Store.AIConversations(r.Context(), uid(r), aiConvListLimit)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, map[string]any{"items": list})
	return nil
}

// GET /v1/me/ai/conversations/{id} — satu percakapan beserta pesannya.
func (s *Server) aiConversation(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.ErrNotFound
	}
	c, err := s.Store.AIConversation(r.Context(), uid(r), strings.ToLower(id))
	if err != nil {
		return err
	}
	if len(c.Messages) == 0 {
		c.Messages = json.RawMessage("[]")
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, c)
	return nil
}

// PUT /v1/me/ai/conversations/{id} — simpan percakapan {title, messages:[{role, content, …}]}.
func (s *Server) aiConversationSave(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.ErrNotFound
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, aiConvMaxBody+1))
	if err != nil {
		return httpx.BadRequest("Body tidak terbaca.")
	}
	if len(body) > aiConvMaxBody {
		return &httpx.Problem{Type: "about:blank", Title: "Terlalu besar", Status: 413, Detail: "Percakapan terlalu panjang untuk disimpan."}
	}
	var in struct {
		Title    string          `json:"title"`
		Messages json.RawMessage `json:"messages"`
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		return httpx.BadRequest("Body JSON tidak valid: " + err.Error())
	}
	msgs, perr := cleanAIMessages(in.Messages)
	if perr != "" {
		return httpx.Validation(map[string]string{"messages": perr})
	}
	c, err := s.Store.SaveAIConversation(r.Context(), uid(r), strings.ToLower(id), aiConvTitle(in.Title), msgs)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, c)
	return nil
}

// DELETE /v1/me/ai/conversations/{id}
func (s *Server) aiConversationDelete(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.ErrNotFound
	}
	if err := s.Store.DeleteAIConversation(r.Context(), uid(r), strings.ToLower(id)); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// aiConvTitle merapikan judul: satu baris, maks. 120 karakter, bawaan "Percakapan baru".
func aiConvTitle(t string) string {
	t = strings.Join(strings.Fields(t), " ")
	if utf8.RuneCountInString(t) > aiConvMaxTitle {
		t = strings.TrimSpace(string([]rune(t)[:aiConvMaxTitle-1])) + "…"
	}
	if t == "" {
		return "Percakapan baru"
	}
	return t
}

// cleanAIMessages memeriksa larik pesan: tiap pesan objek dengan role user|assistant dan content teks.
// Kolom lain (chart, links, charts, sources) disimpan apa adanya; gambar data URL dibuang.
func cleanAIMessages(raw json.RawMessage) (json.RawMessage, string) {
	var list []map[string]json.RawMessage
	if len(raw) == 0 || json.Unmarshal(raw, &list) != nil {
		return nil, "Pesan harus berupa larik."
	}
	if len(list) > aiConvMaxMessages {
		list = list[len(list)-aiConvMaxMessages:]
	}
	for _, m := range list {
		var role, content string
		if json.Unmarshal(m["role"], &role) != nil || (role != "user" && role != "assistant") {
			return nil, "Role pesan harus user atau assistant."
		}
		if json.Unmarshal(m["content"], &content) != nil || utf8.RuneCountInString(content) > aiConvMaxContent {
			return nil, "Isi pesan tidak valid atau terlalu panjang."
		}
		delete(m, "image")
		delete(m, "error")
	}
	out, err := json.Marshal(list)
	if err != nil {
		return nil, "Pesan tidak valid."
	}
	return out, ""
}
