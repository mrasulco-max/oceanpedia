//go:build integration

package store_test

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"log/slog"
	"math"
	"os"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/mrasulco-max/oceanpedia/api/internal/migrate"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
	"github.com/mrasulco-max/oceanpedia/api/migrations"
)

// Paper trading: akun dibuat otomatis 100.000 USD, beli/jual mengubah kas & posisi, reset dibatasi.
func TestPaperTrading(t *testing.T) {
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
	u, err := s.CreateUser(ctx, "paper-"+time.Now().Format("150405.000000")+"@example.com", "Uji Paper", "x", "")
	if err != nil {
		t.Fatal(err)
	}
	near := func(a, b float64) bool { return math.Abs(a-b) < 1e-6 }

	a, err := s.PaperAccount(ctx, u.ID, 10)
	if err != nil || a.StartingBalance != store.PaperMaxBalance || a.Cash != store.PaperMaxBalance || len(a.Positions) != 0 {
		t.Fatalf("akun awal: %+v %v", a, err)
	}
	// Beli 2 unit @ 1.000 lalu 2 unit @ 2.000 → rata-rata 1.500, kas 94.000.
	if _, err := s.PaperTrade(ctx, u.ID, "BTCUSD", "buy", 2, 1000); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PaperTrade(ctx, u.ID, "BTCUSD", "buy", 2, 2000); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if !near(a.Cash, 94000) || len(a.Positions) != 1 || !near(a.Positions[0].AvgPrice, 1500) || !near(a.Positions[0].Quantity, 4) {
		t.Fatalf("setelah beli: %+v", a)
	}
	// Kas tidak cukup.
	if _, err := s.PaperTrade(ctx, u.ID, "ETHUSD", "buy", 1, 95000); !errors.Is(err, store.ErrPaperFunds) {
		t.Fatalf("harus ditolak kas: %v", err)
	}
	// Jual melebihi posisi.
	if _, err := s.PaperTrade(ctx, u.ID, "BTCUSD", "sell", 5, 1800); !errors.Is(err, store.ErrPaperHoldings) {
		t.Fatalf("harus ditolak posisi: %v", err)
	}
	// Jual 1 @ 1.800 → laba 300; sisa 3 unit.
	o, err := s.PaperTrade(ctx, u.ID, "BTCUSD", "sell", 1, 1800)
	if err != nil || o.RealizedPnL == nil || !near(*o.RealizedPnL, 300) {
		t.Fatalf("jual: %+v %v", o, err)
	}
	// Jual semua sisanya @ 1.000 → rugi 1.500, posisi hilang.
	if _, err := s.PaperTrade(ctx, u.ID, "BTCUSD", "sell", 3, 1000); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if len(a.Positions) != 0 || !near(a.Cash, 98800) || !near(a.RealizedPnL, -1200) || len(a.Orders) != 4 {
		t.Fatalf("setelah jual: %+v", a)
	}
	// Reset: di atas 100.000 ditolak; 50.000 menghapus riwayat.
	if err := s.PaperReset(ctx, u.ID, 100001); err == nil {
		t.Fatal("reset di atas 100.000 harus ditolak")
	}
	if err := s.PaperReset(ctx, u.ID, 50000); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if a.Cash != 50000 || a.StartingBalance != 50000 || len(a.Orders) != 0 || a.RealizedPnL != 0 {
		t.Fatalf("setelah reset: %+v", a)
	}
}
