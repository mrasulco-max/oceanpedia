//go:build integration

package store_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/migrate"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
	"github.com/mrasulco-max/oceanpedia/api/migrations"
)

// Riwayat Aurora AI: simpan/perbarui/daftar/hapus, dan id milik pengguna lain tidak bisa disentuh.
func TestAIConversations(t *testing.T) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Skip("DATABASE_URL kosong")
	}
	ctx := context.Background()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := migrate.Up(ctx, db, migrations.FS, slog.New(slog.NewTextHandler(io.Discard, nil))); err != nil {
		t.Fatal(err)
	}
	s := &store.PG{DB: db}
	stamp := time.Now().Format("150405.000000")
	a, err := s.CreateUser(ctx, "aiconv-a-"+stamp+"@example.com", "Uji A", "x", "")
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.CreateUser(ctx, "aiconv-b-"+stamp+"@example.com", "Uji B", "x", "")
	if err != nil {
		t.Fatal(err)
	}
	const id = "0b9f6c1e-3d2a-4e5f-8a7b-6c5d4e3f2a1b"
	msgs := json.RawMessage(`[{"role":"user","content":"Halo"},{"role":"assistant","content":"Hai"}]`)
	c, err := s.SaveAIConversation(ctx, a.ID, id, "Sapa", msgs)
	if err != nil || c.ID != id || c.Title != "Sapa" {
		t.Fatalf("simpan: %+v %v", c, err)
	}
	if _, err := s.SaveAIConversation(ctx, b.ID, id, "Curi", msgs); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("timpa milik orang lain harus ditolak: %v", err)
	}
	if _, err := s.SaveAIConversation(ctx, a.ID, id, "Sapa lagi", json.RawMessage(`[{"role":"user","content":"Halo"}]`)); err != nil {
		t.Fatal(err)
	}
	got, err := s.AIConversation(ctx, a.ID, id)
	if err != nil || got.Title != "Sapa lagi" {
		t.Fatalf("buka: %+v %v", got, err)
	}
	var back []map[string]any
	if json.Unmarshal(got.Messages, &back) != nil || len(back) != 1 {
		t.Fatalf("pesan: %s", got.Messages)
	}
	if _, err := s.AIConversation(ctx, b.ID, id); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("baca milik orang lain: %v", err)
	}
	list, err := s.AIConversations(ctx, a.ID, 50)
	if err != nil || len(list) != 1 || len(list[0].Messages) != 0 {
		t.Fatalf("daftar: %+v %v", list, err)
	}
	if err := s.DeleteAIConversation(ctx, b.ID, id); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("hapus milik orang lain: %v", err)
	}
	if err := s.DeleteAIConversation(ctx, a.ID, id); err != nil {
		t.Fatal(err)
	}
}
