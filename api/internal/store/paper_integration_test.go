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
	if err != nil || a.StartingBalance != store.PaperMaxBalance || a.Balance != store.PaperMaxBalance || len(a.Positions) != 0 {
		t.Fatalf("akun awal: %+v %v", a, err)
	}
	// Beli 2 unit @ 1.000 lalu 2 unit @ 2.000 (1:1) → rata-rata 1.500, margin terkunci 6.000, saldo tetap.
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "buy", Quantity: 2, Price: 1000, Leverage: 1}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "buy", Quantity: 2, Price: 2000, Leverage: 1}); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if !near(a.Balance, 100000) || len(a.Positions) != 1 || !near(a.Positions[0].AvgPrice, 1500) || !near(a.Positions[0].Quantity, 4) || !near(a.Positions[0].Margin, 6000) || a.Positions[0].Leverage != 1 {
		t.Fatalf("setelah beli: %+v", a)
	}
	// Margin bebas tidak cukup (100.000 − 6.000 terpakai).
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "ETHUSD", Side: "buy", Quantity: 1, Price: 95000, Leverage: 1}); !errors.Is(err, store.ErrPaperFunds) {
		t.Fatalf("harus ditolak kas: %v", err)
	}
	// Jual melebihi posisi.
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 5, Price: 1800}); !errors.Is(err, store.ErrPaperHoldings) {
		t.Fatalf("harus ditolak posisi: %v", err)
	}
	// Jual 1 @ 1.800 → laba 300; sisa 3 unit.
	o, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 1, Price: 1800})
	if err != nil || o.RealizedPnL == nil || !near(*o.RealizedPnL, 300) {
		t.Fatalf("jual: %+v %v", o, err)
	}
	// Jual semua sisanya @ 1.000 → rugi 1.500, posisi hilang.
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 3, Price: 1000}); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if len(a.Positions) != 0 || !near(a.Balance, 98800) || !near(a.RealizedPnL, -1200) || len(a.Orders) != 4 {
		t.Fatalf("setelah jual: %+v", a)
	}
	// Leverage 1:2000: nilai 1.000.000 hanya mengunci margin 500; leverage beda untuk posisi sama ditolak.
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "XAUUSD", Side: "buy", Quantity: 250, Price: 4000, Leverage: 2000}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "XAUUSD", Side: "buy", Quantity: 1, Price: 4000, Leverage: 500}); !errors.Is(err, store.ErrPaperLeverage) {
		t.Fatalf("leverage beda harus ditolak: %v", err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if len(a.Positions) != 1 || !near(a.Positions[0].Margin, 500) || a.Positions[0].Leverage != 2000 {
		t.Fatalf("posisi leverage: %+v", a.Positions)
	}
	// Rugi melebihi saldo (harga turun ke 3.000 → rugi 250.000): saldo berhenti di 0, tidak negatif.
	o, err = s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "XAUUSD", Side: "sell", Quantity: 250, Price: 3000, Reason: "stop_out"})
	if err != nil || o.Reason != "stop_out" || o.Leverage != 2000 {
		t.Fatalf("stop out: %+v %v", o, err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if a.Balance != 0 || len(a.Positions) != 0 {
		t.Fatalf("saldo negatif harus dicegah: %+v", a)
	}
	if err := s.PaperSetLeverage(ctx, u.ID, 1500); err != nil {
		t.Fatal(err)
	}
	if err := s.PaperSetLeverage(ctx, u.ID, 3); err == nil {
		t.Fatal("leverage 1:3 harus ditolak")
	}
	if a, _ = s.PaperAccount(ctx, u.ID, 1); a.DefaultLeverage != 1500 {
		t.Fatalf("leverage bawaan: %d", a.DefaultLeverage)
	}
	// Reset: di atas 100.000 ditolak; 50.000 menghapus riwayat.
	if err := s.PaperReset(ctx, u.ID, 100001); err == nil {
		t.Fatal("reset di atas 100.000 harus ditolak")
	}
	if err := s.PaperReset(ctx, u.ID, 50000); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if a.Balance != 50000 || a.StartingBalance != 50000 || len(a.Orders) != 0 || a.RealizedPnL != 0 {
		t.Fatalf("setelah reset: %+v", a)
	}
}
