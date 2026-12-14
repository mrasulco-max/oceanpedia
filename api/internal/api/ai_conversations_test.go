package api

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/auth"
	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// convFake: percakapan Aurora AI di memori, dipisah per pengguna.
type convFake struct {
	*fake
	rows map[string]store.AIConversation
	own  map[string]string
}

func (c *convFake) AIConversations(_ context.Context, u string, _ int) ([]store.AIConversation, error) {
	out := []store.AIConversation{}
	for id, x := range c.rows {
		if c.own[id] == u {
			x.Messages = nil
			out = append(out, x)
		}
	}
	return out, nil
}
func (c *convFake) AIConversation(_ context.Context, u, id string) (store.AIConversation, error) {
	if c.own[id] != u {
		return store.AIConversation{}, httpx.ErrNotFound
	}
	return c.rows[id], nil
}
func (c *convFake) SaveAIConversation(_ context.Context, u, id, title string, m json.RawMessage) (store.AIConversation, error) {
	if o, ok := c.own[id]; ok && o != u {
		return store.AIConversation{}, httpx.ErrNotFound
	}
	c.own[id] = u
	c.rows[id] = store.AIConversation{ID: id, Title: title, Messages: m, UpdatedAt: time.Now()}
	return c.rows[id], nil
}
func (c *convFake) DeleteAIConversation(_ context.Context, u, id string) error {
	if c.own[id] != u {
		return httpx.ErrNotFound
	}
	delete(c.rows, id)
	delete(c.own, id)
	return nil
}

func TestAIConversationHandlers(t *testing.T) {
	s, _ := newTest(t)
	cf := &convFake{fake: s.Store.(*fake), rows: map[string]store.AIConversation{}, own: map[string]string{}}
	s.Store = cf
	h := s.Handler()
	hdr := func(sub string) []string {
		tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: sub, Role: "reader"}, time.Minute, time.Now())
		return []string{"Authorization", "Bearer " + tok, "Content-Type", "application/json"}
	}
	a, b := hdr("u1"), hdr("u2")
	const id = "6f1c2a52-6a0b-4a2f-9d1e-1b7a0c3d4e5f"
	path := "/v1/me/ai/conversations/" + id

	if w := do(h, "GET", "/v1/me/ai/conversations", ""); w.Code != 401 {
		t.Fatalf("tanpa masuk harus 401: %d", w.Code)
	}
	body := `{"title":"  Kondisi   pasar hari ini ","messages":[{"role":"user","content":"Halo","image":"data:image/png;base64,AAA"},{"role":"assistant","content":"Hai","links":[{"title":"x","url":"/berita/x"}]}]}`
	if w := do(h, "PUT", path, body, a...); w.Code != 200 {
		t.Fatalf("simpan: %d %s", w.Code, w.Body)
	}
	got := cf.rows[id]
	if got.Title != "Kondisi pasar hari ini" || strings.Contains(string(got.Messages), "data:image") || !strings.Contains(string(got.Messages), "/berita/x") {
		t.Fatalf("isi tersimpan: %+v %s", got, got.Messages)
	}
	// Pengguna lain tidak bisa membaca, menimpa, atau menghapus.
	for _, m := range []string{"GET", "DELETE"} {
		if w := do(h, m, path, "", b...); w.Code != 404 {
			t.Fatalf("%s milik orang lain: %d", m, w.Code)
		}
	}
	if w := do(h, "PUT", path, body, b...); w.Code != 404 {
		t.Fatalf("timpa milik orang lain: %d", w.Code)
	}
	var one store.AIConversation
	if w := do(h, "GET", path, "", a...); w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &one) != nil || one.ID != id {
		t.Fatalf("buka: %d %s", w.Code, w.Body)
	}
	var list struct{ Items []store.AIConversation }
	if w := do(h, "GET", "/v1/me/ai/conversations", "", a...); w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &list) != nil || len(list.Items) != 1 {
		t.Fatalf("daftar: %d %s", w.Code, w.Body)
	}
	// Validasi.
	for bad, code := range map[string]int{
		`{"title":"x","messages":{}}`:                                422,
		`{"title":"x","messages":[{"role":"system","content":"a"}]}`: 422,
		`{"title":"x","messages":[{"role":"user"}]}`:                 422,
		`{"title":"x","messages":[],"extra":1}`:                      400,
	} {
		if w := do(h, "PUT", path, bad, a...); w.Code != code {
			t.Fatalf("%s: %d %s", bad, w.Code, w.Body)
		}
	}
	if w := do(h, "GET", "/v1/me/ai/conversations/bukan-uuid", "", a...); w.Code != 404 {
		t.Fatalf("id tidak valid: %d", w.Code)
	}
	if w := do(h, "PUT", path, `{"title":"","messages":[]}`, a...); w.Code != 200 || cf.rows[id].Title != "Percakapan baru" {
		t.Fatalf("judul bawaan: %d %+v", w.Code, cf.rows[id])
	}
	if w := do(h, "DELETE", path, "", a...); w.Code != 204 || len(cf.rows) != 0 {
		t.Fatalf("hapus: %d", w.Code)
	}
}
