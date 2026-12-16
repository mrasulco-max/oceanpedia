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

	// SL/TP/TP parsial disimpan di posisi; level nil pada beli tambahan tidak menghapus level lama.
	f := func(v float64) *float64 { return &v }
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "buy", Quantity: 4, Price: 1000, Leverage: 1,
		Exits: &store.PaperExits{StopLoss: f(900), TakeProfit: f(1500), TPPartialPrice: f(1200), TPPartialPct: f(25)}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "buy", Quantity: 4, Price: 1000, Leverage: 1, Exits: &store.PaperExits{TakeProfit: f(1600)}}); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if p := a.Positions[0]; p.StopLoss == nil || *p.StopLoss != 900 || *p.TakeProfit != 1600 || *p.TPPartialPrice != 1200 || *p.TPPartialPct != 25 {
		t.Fatalf("level: %+v", p)
	}
	// Pemicu yang belum tercapai ditolak; TP parsial menutup 25% sekali.
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 8, Price: 1100, Reason: "tp_partial"}); !errors.Is(err, store.ErrPaperNoTrigger) {
		t.Fatalf("tp parsial belum tercapai: %v", err)
	}
	o, err = s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 8, Price: 1250, Reason: "tp_partial"})
	if err != nil || !near(o.Quantity, 2) || !near(*o.RealizedPnL, 500) {
		t.Fatalf("tp parsial: %+v %v", o, err)
	}
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 6, Price: 1250, Reason: "tp_partial"}); !errors.Is(err, store.ErrPaperNoTrigger) {
		t.Fatalf("tp parsial hanya sekali: %v", err)
	}
	// Ubah level (ganti semua), lalu SL tersentuh menutup seluruh sisa.
	if err := s.PaperSetExits(ctx, u.ID, "BTCUSD", store.PaperExits{StopLoss: f(950)}); err != nil {
		t.Fatal(err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if p := a.Positions[0]; *p.StopLoss != 950 || p.TakeProfit != nil || p.TPPartialPrice != nil || !near(p.Quantity, 6) {
		t.Fatalf("ubah level: %+v", p)
	}
	if err := s.PaperSetExits(ctx, u.ID, "ETHUSD", store.PaperExits{}); !errors.Is(err, store.ErrPaperHoldings) {
		t.Fatalf("ubah tanpa posisi: %v", err)
	}
	o, err = s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "BTCUSD", Side: "sell", Quantity: 1, Price: 940, Reason: "stop_loss"})
	if err != nil || !near(o.Quantity, 6) || o.Reason != "stop_loss" {
		t.Fatalf("stop loss: %+v %v", o, err)
	}
	// Order entry: dibuat, diklaim sekali saat terisi (dengan level dari order), dan dibatalkan.
	x, err := s.PaperPendingCreate(ctx, u.ID, store.PaperPending{Symbol: "ETHUSD", Kind: "limit", Quantity: 2, EntryPrice: 3000, Leverage: 500, PaperExits: store.PaperExits{StopLoss: f(2800), TPPartialPrice: f(3200)}})
	if err != nil || x.ID == "" || x.TPPartialPrice != nil {
		t.Fatalf("entry: %+v %v", x, err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if len(a.Pending) != 1 || a.Pending[0].Kind != "limit" || *a.Pending[0].StopLoss != 2800 {
		t.Fatalf("daftar entry: %+v", a.Pending)
	}
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "ETHUSD", Side: "buy", Quantity: 2, Price: 2990, Leverage: 500, Reason: "entry", PendingID: x.ID, Exits: &a.Pending[0].PaperExits}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "ETHUSD", Side: "buy", Quantity: 2, Price: 2990, Leverage: 500, Reason: "entry", PendingID: x.ID}); !errors.Is(err, store.ErrPaperNoTrigger) {
		t.Fatalf("entry hanya terisi sekali: %v", err)
	}
	a, _ = s.PaperAccount(ctx, u.ID, 10)
	if len(a.Pending) != 0 || len(a.Positions) != 1 || *a.Positions[0].StopLoss != 2800 || a.Orders[0].Reason != "entry" {
		t.Fatalf("entry terisi: %+v", a)
	}
	y, _ := s.PaperPendingCreate(ctx, u.ID, store.PaperPending{Symbol: "SOLUSD", Kind: "stop", Quantity: 1, EntryPrice: 300, Leverage: 1})
	if ok, err := s.PaperPendingClose(ctx, u.ID, y.ID, "cancelled", ""); !ok || err != nil {
		t.Fatalf("batal: %v %v", ok, err)
	}
	if ok, _ := s.PaperPendingClose(ctx, u.ID, y.ID, "rejected", "x"); ok {
		t.Fatal("entry yang sudah batal tidak boleh ditutup lagi")
	}
	// Tutup posisi manual (reason close) tercatat.
	if o, err := s.PaperTrade(ctx, u.ID, store.PaperTradeIn{Symbol: "ETHUSD", Side: "sell", Quantity: 2, Price: 3000, Reason: "close"}); err != nil || o.Reason != "close" {
		t.Fatalf("tutup: %+v %v", o, err)
	}
}
