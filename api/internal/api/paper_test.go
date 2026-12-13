package api

import (
	"context"
	"encoding/json"
	"math"
	"testing"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/auth"
	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// paperFake: akun simulasi di memori di atas fake utama.
type paperFake struct {
	*fake
	cash, start float64
	trades      []store.PaperOrder
	resetTo     float64
}

func (p *paperFake) InstrumentBySymbol(_ context.Context, sym string) (store.Instrument, error) {
	switch sym {
	case "BTCUSD":
		return store.Instrument{Symbol: "BTCUSD", Name: "Bitcoin", AssetClass: "crypto", Currency: "USD", ProviderSymbol: "BTC/USD"}, nil
	case "BBCA":
		return store.Instrument{Symbol: "BBCA", Name: "Bank Central Asia", AssetClass: "equity", Currency: "IDR", ProviderSymbol: "BBCA:IDX"}, nil
	}
	return store.Instrument{}, httpx.ErrNotFound
}
func (p *paperFake) Instruments(ctx context.Context, syms []string) ([]store.Instrument, error) {
	out := []store.Instrument{}
	for _, s := range syms {
		if in, err := p.InstrumentBySymbol(ctx, s); err == nil {
			out = append(out, in)
		}
	}
	return out, nil
}
func (p *paperFake) PaperAccount(context.Context, string, int) (store.PaperAccount, error) {
	return store.PaperAccount{StartingBalance: p.start, Cash: p.cash, Positions: []store.PaperPosition{}, Orders: p.trades}, nil
}
func (p *paperFake) PaperTrade(_ context.Context, _, sym, side string, qty, price float64) (store.PaperOrder, error) {
	if side == "buy" && qty*price > p.cash {
		return store.PaperOrder{}, store.ErrPaperFunds
	}
	o := store.PaperOrder{Symbol: sym, Side: side, Quantity: qty, Price: price, Notional: qty * price}
	p.cash -= o.Notional
	p.trades = append(p.trades, o)
	return o, nil
}
func (p *paperFake) PaperReset(_ context.Context, _ string, bal float64) error {
	p.resetTo, p.start, p.cash = bal, bal, bal
	return nil
}

func TestPaperTradingHandlers(t *testing.T) {
	s, _ := newTest(t)
	pf := &paperFake{fake: s.Store.(*fake), cash: 100000, start: 100000}
	s.Store = pf
	h := s.Handler()
	tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: "u1", Role: "reader"}, time.Minute, time.Now())
	hdr := []string{"Authorization", "Bearer " + tok, "Content-Type", "application/json"}

	if w := do(h, "GET", "/v1/me/paper", ""); w.Code != 401 {
		t.Fatalf("tanpa masuk harus 401: %d", w.Code)
	}
	var sum paperSummary
	w := do(h, "GET", "/v1/me/paper", "", hdr...)
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &sum) != nil || !sum.Simulation || sum.MaxBalance != 100000 || sum.Equity != 100000 {
		t.Fatalf("akun: %d %s", w.Code, w.Body)
	}
	// Beli 1.000 USD BTC: harga dari server (contoh 68.420), bukan dari klien.
	w = do(h, "POST", "/v1/me/paper/orders", `{"symbol":"btcusd","side":"buy","amount":1000}`, hdr...)
	if w.Code != 201 || len(pf.trades) != 1 || pf.trades[0].Price != 68420 || math.Abs(pf.trades[0].Notional-1000) > 1e-6 {
		t.Fatalf("beli: %d %s %+v", w.Code, w.Body, pf.trades)
	}
	// Saham IDX dikonversi ke USD (10.125 IDR / 15.612 IDR per USD).
	w = do(h, "POST", "/v1/me/paper/orders", `{"symbol":"BBCA","side":"buy","quantity":100}`, hdr...)
	if w.Code != 201 || math.Abs(pf.trades[1].Price-10125.0/15612) > 1e-9 {
		t.Fatalf("beli BBCA: %d %s %+v", w.Code, w.Body, pf.trades)
	}
	// Validasi: tanpa jumlah, keduanya diisi, kas kurang, simbol tak dikenal.
	for body, code := range map[string]int{
		`{"symbol":"BTCUSD","side":"buy"}`:                           422,
		`{"symbol":"BTCUSD","side":"buy","amount":10,"quantity":1}`: 422,
		`{"symbol":"BTCUSD","side":"hold","amount":10}`:             422,
		`{"symbol":"BTCUSD","side":"buy","amount":500000}`:          422,
		`{"symbol":"ZZZ","side":"buy","amount":10}`:                 404,
	} {
		if w := do(h, "POST", "/v1/me/paper/orders", body, hdr...); w.Code != code {
			t.Fatalf("%s: %d %s", body, w.Code, w.Body)
		}
	}
	// Reset: di atas 100.000 ditolak; tanpa body kembali ke 100.000.
	if w := do(h, "POST", "/v1/me/paper/reset", `{"starting_balance":100000.01}`, hdr...); w.Code != 422 {
		t.Fatalf("reset > 100.000: %d", w.Code)
	}
	if w := do(h, "POST", "/v1/me/paper/reset", "", hdr...); w.Code != 200 || pf.resetTo != 100000 {
		t.Fatalf("reset: %d %v", w.Code, pf.resetTo)
	}
	if w := do(h, "POST", "/v1/me/paper/reset", `{"starting_balance":25000}`, hdr...); w.Code != 200 || pf.resetTo != 25000 {
		t.Fatalf("reset 25.000: %d %v", w.Code, pf.resetTo)
	}
}
