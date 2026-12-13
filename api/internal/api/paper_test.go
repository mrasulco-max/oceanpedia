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

// paperFake: akun simulasi di memori (model margin sederhana) di atas fake utama.
type paperFake struct {
	*fake
	balance, start float64
	lev            int
	pos            map[string]*store.PaperPosition
	trades         []store.PaperOrder
	resetTo        float64
}

func newPaperFake(f *fake) *paperFake {
	return &paperFake{fake: f, balance: 100000, start: 100000, lev: 1, pos: map[string]*store.PaperPosition{}}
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
	a := store.PaperAccount{StartingBalance: p.start, Balance: p.balance, DefaultLeverage: p.lev, Positions: []store.PaperPosition{}, Orders: p.trades}
	for _, x := range p.pos {
		a.Positions = append(a.Positions, *x)
	}
	return a, nil
}
func (p *paperFake) PaperTrade(_ context.Context, _ string, in store.PaperTradeIn) (store.PaperOrder, error) {
	o := store.PaperOrder{Symbol: in.Symbol, Side: in.Side, Quantity: in.Quantity, Price: in.Price, Notional: in.Quantity * in.Price, Reason: in.Reason, Leverage: in.Leverage}
	used := 0.0
	for _, x := range p.pos {
		used += x.Margin
	}
	cur := p.pos[in.Symbol]
	if in.Side == "buy" {
		if cur != nil && cur.Leverage != in.Leverage {
			return o, store.ErrPaperLeverage
		}
		o.Margin = o.Notional / float64(in.Leverage)
		if o.Margin > p.balance+in.Unrealized-used+0.005 {
			return o, store.ErrPaperFunds
		}
		if cur == nil {
			cur = &store.PaperPosition{Symbol: in.Symbol, Leverage: in.Leverage}
			p.pos[in.Symbol] = cur
		}
		cur.AvgPrice = (cur.AvgPrice*cur.Quantity + in.Price*in.Quantity) / (cur.Quantity + in.Quantity)
		cur.Quantity += in.Quantity
		cur.Margin += o.Margin
	} else {
		if cur == nil || in.Quantity > cur.Quantity*(1+1e-9) {
			return o, store.ErrPaperHoldings
		}
		pl := (in.Price - cur.AvgPrice) * in.Quantity
		o.RealizedPnL = &pl
		p.balance = math.Max(p.balance+pl, 0)
		if in.Quantity >= cur.Quantity {
			delete(p.pos, in.Symbol)
		} else {
			cur.Margin -= cur.Margin * in.Quantity / cur.Quantity
			cur.Quantity -= in.Quantity
		}
	}
	p.trades = append(p.trades, o)
	return o, nil
}
func (p *paperFake) PaperSetLeverage(_ context.Context, _ string, lev int) error {
	p.lev = lev
	return nil
}
func (p *paperFake) PaperReset(_ context.Context, _ string, bal float64) error {
	p.resetTo, p.start, p.balance = bal, bal, bal
	p.pos = map[string]*store.PaperPosition{}
	return nil
}

func TestPaperTradingHandlers(t *testing.T) {
	s, _ := newTest(t)
	pf := newPaperFake(s.Store.(*fake))
	s.Store = pf
	h := s.Handler()
	tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: "u1", Role: "reader"}, time.Minute, time.Now())
	hdr := []string{"Authorization", "Bearer " + tok, "Content-Type", "application/json"}

	if w := do(h, "GET", "/v1/me/paper", ""); w.Code != 401 {
		t.Fatalf("tanpa masuk harus 401: %d", w.Code)
	}
	var sum paperSummary
	w := do(h, "GET", "/v1/me/paper", "", hdr...)
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &sum) != nil || !sum.Simulation || sum.MaxBalance != 100000 || sum.Equity != 100000 || sum.FreeMargin != 100000 || len(sum.Leverages) != 6 {
		t.Fatalf("akun: %d %s", w.Code, w.Body)
	}
	// Beli 1.000 USD BTC tanpa leverage: harga dari server (contoh 68.420), margin = nilai penuh.
	w = do(h, "POST", "/v1/me/paper/orders", `{"symbol":"btcusd","side":"buy","amount":1000}`, hdr...)
	if w.Code != 201 || len(pf.trades) != 1 || pf.trades[0].Price != 68420 || math.Abs(pf.trades[0].Margin-1000) > 1e-6 {
		t.Fatalf("beli: %d %s %+v", w.Code, w.Body, pf.trades)
	}
	// Leverage berbeda untuk posisi yang sama ditolak.
	if w := do(h, "POST", "/v1/me/paper/orders", `{"symbol":"BTCUSD","side":"buy","amount":1000,"leverage":500}`, hdr...); w.Code != 422 {
		t.Fatalf("leverage beda: %d %s", w.Code, w.Body)
	}
	// Saham IDX 1:500: nilai dikonversi ke USD, margin = nilai / 500.
	w = do(h, "POST", "/v1/me/paper/orders", `{"symbol":"BBCA","side":"buy","quantity":1000000,"leverage":500}`, hdr...)
	if w.Code != 201 {
		t.Fatalf("beli BBCA: %d %s", w.Code, w.Body)
	}
	o := pf.trades[len(pf.trades)-1]
	if math.Abs(o.Price-10125.0/15612) > 1e-9 || o.Leverage != 500 || math.Abs(o.Margin-o.Notional/500) > 1e-6 {
		t.Fatalf("BBCA: %+v", o)
	}
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if sum.UsedMargin <= 1000 || sum.MarginLevel == nil || sum.FreeMargin >= 99000 {
		t.Fatalf("margin: %+v", sum)
	}
	// Validasi.
	for body, code := range map[string]int{
		`{"symbol":"BTCUSD","side":"buy"}`:                          422,
		`{"symbol":"BTCUSD","side":"buy","amount":10,"quantity":1}`: 422,
		`{"symbol":"BTCUSD","side":"hold","amount":10}`:             422,
		`{"symbol":"BTCUSD","side":"buy","amount":500000}`:          422,
		`{"symbol":"ETHX","side":"buy","amount":10,"leverage":3}`:   422,
		`{"symbol":"ZZZ","side":"buy","amount":10}`:                 404,
	} {
		if w := do(h, "POST", "/v1/me/paper/orders", body, hdr...); w.Code != code {
			t.Fatalf("%s: %d %s", body, w.Code, w.Body)
		}
	}
	// Leverage bawaan.
	if w := do(h, "PUT", "/v1/me/paper/leverage", `{"leverage":2000}`, hdr...); w.Code != 200 || pf.lev != 2000 {
		t.Fatalf("leverage bawaan: %d %v", w.Code, pf.lev)
	}
	if w := do(h, "PUT", "/v1/me/paper/leverage", `{"leverage":100}`, hdr...); w.Code != 422 {
		t.Fatalf("leverage tidak valid: %d", w.Code)
	}
	// Reset: di atas 100.000 ditolak; tanpa body kembali ke 100.000.
	if w := do(h, "POST", "/v1/me/paper/reset", `{"starting_balance":100000.01}`, hdr...); w.Code != 422 {
		t.Fatalf("reset > 100.000: %d", w.Code)
	}
	if w := do(h, "POST", "/v1/me/paper/reset", "", hdr...); w.Code != 200 || pf.resetTo != 100000 {
		t.Fatalf("reset: %d %v", w.Code, pf.resetTo)
	}
}

// Stop out: level margin di bawah 50% menutup posisi otomatis dan saldo tidak negatif.
func TestPaperStopOut(t *testing.T) {
	s, _ := newTest(t)
	pf := newPaperFake(s.Store.(*fake))
	pf.balance = 1000
	// Dibuka di 80.000 dengan 1:2000; harga contoh kini 68.420 → rugi besar.
	pf.pos["BTCUSD"] = &store.PaperPosition{Symbol: "BTCUSD", Quantity: 10, AvgPrice: 80000, Leverage: 2000, Margin: 400}
	s.Store = pf
	h := s.Handler()
	tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: "u1", Role: "reader"}, time.Minute, time.Now())
	var sum paperSummary
	w := do(h, "GET", "/v1/me/paper", "", "Authorization", "Bearer "+tok)
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &sum) != nil {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if len(sum.StopOuts) != 1 || sum.StopOuts[0].Reason != "stop_out" || len(sum.Positions) != 0 || sum.Balance != 0 || sum.Equity != 0 {
		t.Fatalf("stop out: %+v", sum)
	}
	// Level aman: tidak ada penutupan.
	pf.balance = 100000
	pf.pos["BTCUSD"] = &store.PaperPosition{Symbol: "BTCUSD", Quantity: 1, AvgPrice: 68000, Leverage: 500, Margin: 136}
	w = do(h, "GET", "/v1/me/paper", "", "Authorization", "Bearer "+tok)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if len(sum.StopOuts) != 0 || len(sum.Positions) != 1 || sum.MarginCall {
		t.Fatalf("aman: %+v", sum)
	}
}
