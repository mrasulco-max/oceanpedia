package api

import (
	"context"
	"encoding/json"
	"math"
	"strings"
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
	pending        []store.PaperPending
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
	a.Pending = []store.PaperPending{}
	for _, x := range p.pending {
		if x.Status == "open" {
			a.Pending = append(a.Pending, x)
		}
	}
	return a, nil
}
func (p *paperFake) PaperSetExits(_ context.Context, _, sym string, e store.PaperExits) error {
	cur := p.pos[sym]
	if cur == nil {
		return store.ErrPaperHoldings
	}
	cur.PaperExits = e
	return nil
}
func (p *paperFake) PaperPendingCreate(_ context.Context, _ string, x store.PaperPending) (store.PaperPending, error) {
	x.ID = "00000000-0000-4000-8000-00000000000" + string(rune('0'+len(p.pending)))
	x.Status = "open"
	x.CreatedAt = time.Now()
	p.pending = append(p.pending, x)
	return x, nil
}
func (p *paperFake) PaperPendingClose(_ context.Context, _, id, status, note string) (bool, error) {
	for i := range p.pending {
		if p.pending[i].ID == id && p.pending[i].Status == "open" {
			p.pending[i].Status, p.pending[i].Note = status, note
			return true, nil
		}
	}
	return false, nil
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
		if in.PendingID != "" {
			if ok, _ := p.PaperPendingClose(context.Background(), "", in.PendingID, "cancelled", ""); !ok {
				return o, store.ErrPaperNoTrigger
			}
			for i := range p.pending {
				if p.pending[i].ID == in.PendingID {
					p.pending[i].Status = "filled"
				}
			}
		}
		if cur == nil {
			cur = &store.PaperPosition{Symbol: in.Symbol, Leverage: in.Leverage}
			p.pos[in.Symbol] = cur
		}
		cur.AvgPrice = (cur.AvgPrice*cur.Quantity + in.Price*in.Quantity) / (cur.Quantity + in.Quantity)
		cur.Quantity += in.Quantity
		cur.Margin += o.Margin
		if e := in.Exits; e != nil {
			if e.StopLoss != nil {
				cur.StopLoss = e.StopLoss
			}
			if e.TakeProfit != nil {
				cur.TakeProfit = e.TakeProfit
			}
			if e.TPPartialPrice != nil {
				cur.TPPartialPrice, cur.TPPartialPct = e.TPPartialPrice, e.TPPartialPct
			}
		}
	} else {
		if cur != nil && in.Reason == "tp_partial" {
			if cur.TPPartialPct == nil {
				return o, store.ErrPaperNoTrigger
			}
			in.Quantity = cur.Quantity * *cur.TPPartialPct / 100
			o.Quantity, o.Notional = in.Quantity, in.Quantity*in.Price
			cur.TPPartialPrice, cur.TPPartialPct = nil, nil
		}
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

func fp(v float64) *float64 { return &v }

// SL/TP/TP parsial, order entry, dan tutup posisi (harga contoh BTC 68.420).
func TestPaperExitsAndEntries(t *testing.T) {
	s, _ := newTest(t)
	pf := newPaperFake(s.Store.(*fake))
	s.Store = pf
	h := s.Handler()
	tok, _ := auth.Sign(s.Cfg.JWTSecret, auth.Claims{Sub: "u1", Role: "reader"}, time.Minute, time.Now())
	hdr := []string{"Authorization", "Bearer " + tok, "Content-Type", "application/json"}
	var sum paperSummary

	// Validasi level: SL di atas harga, TP di bawah harga, TP parsial tanpa persen, TP parsial di atas TP.
	for body, field := range map[string]string{
		`{"symbol":"BTCUSD","side":"buy","amount":1000,"stop_loss":70000}`:                                                "stop_loss",
		`{"symbol":"BTCUSD","side":"buy","amount":1000,"take_profit":60000}`:                                              "take_profit",
		`{"symbol":"BTCUSD","side":"buy","amount":1000,"tp_partial_price":70000}`:                                         "tp_partial_price",
		`{"symbol":"BTCUSD","side":"buy","amount":1000,"take_profit":70000,"tp_partial_price":71000,"tp_partial_pct":50}`: "tp_partial_price",
		`{"symbol":"BTCUSD","side":"buy","amount":1000,"tp_partial_price":69000,"tp_partial_pct":100}`:                    "tp_partial_pct",
		`{"symbol":"BTCUSD","side":"sell","amount":1000,"stop_loss":60000}`:                                               "stop_loss",
		`{"symbol":"BTCUSD","side":"sell","amount":1000,"entry_price":60000}`:                                             "entry_price",
		`{"symbol":"BTCUSD","side":"buy","amount":1000,"entry_price":60000,"stop_loss":61000}`:                            "stop_loss",
	} {
		w := do(h, "POST", "/v1/me/paper/orders", body, hdr...)
		if w.Code != 422 || !strings.Contains(w.Body.String(), field) {
			t.Fatalf("%s: %d %s", body, w.Code, w.Body)
		}
	}
	// Beli pasar dengan SL & TP & TP parsial: level tersimpan di posisi.
	w := do(h, "POST", "/v1/me/paper/orders", `{"symbol":"BTCUSD","side":"buy","quantity":1,"stop_loss":60000,"take_profit":80000,"tp_partial_price":70000,"tp_partial_pct":50}`, hdr...)
	if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &sum) != nil || len(sum.Positions) != 1 {
		t.Fatalf("beli+SL/TP: %d %s", w.Code, w.Body)
	}
	if p := sum.Positions[0]; p.StopLoss == nil || *p.StopLoss != 60000 || *p.TakeProfit != 80000 || *p.TPPartialPct != 50 {
		t.Fatalf("level posisi: %+v", p)
	}
	// TP parsial tercapai (harga kini 68.420 ≥ 68.000): separuh posisi ditutup sekali, level dihapus.
	pf.pos["BTCUSD"].TPPartialPrice = fp(68000)
	w = do(h, "GET", "/v1/me/paper", "", hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if len(sum.Triggered) != 1 || sum.Triggered[0].Reason != "tp_partial" || math.Abs(sum.Positions[0].Quantity-0.5) > 1e-9 || sum.Positions[0].TPPartialPrice != nil {
		t.Fatalf("tp parsial: %+v", sum)
	}
	w = do(h, "GET", "/v1/me/paper", "", hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if len(sum.Triggered) != 0 || math.Abs(sum.Positions[0].Quantity-0.5) > 1e-9 {
		t.Fatalf("tp parsial tidak boleh berulang: %+v", sum)
	}
	// Ubah level: SL di atas harga kini ditolak; hapus semua level diterima.
	if w := do(h, "PUT", "/v1/me/paper/positions/BTCUSD", `{"stop_loss":69000}`, hdr...); w.Code != 422 {
		t.Fatalf("ubah SL salah: %d %s", w.Code, w.Body)
	}
	if w := do(h, "PUT", "/v1/me/paper/positions/BTCUSD", `{"stop_loss":65000,"take_profit":75000}`, hdr...); w.Code != 200 || *pf.pos["BTCUSD"].StopLoss != 65000 {
		t.Fatalf("ubah SL: %d %s", w.Code, w.Body)
	}
	if w := do(h, "PUT", "/v1/me/paper/positions/ETHUSD", `{"stop_loss":1}`, hdr...); w.Code != 404 {
		t.Fatalf("ubah tanpa posisi: %d", w.Code)
	}
	// SL tersentuh: seluruh posisi ditutup.
	pf.pos["BTCUSD"].StopLoss = fp(68500)
	w = do(h, "GET", "/v1/me/paper", "", hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if len(sum.Triggered) != 1 || sum.Triggered[0].Reason != "stop_loss" || len(sum.Positions) != 0 {
		t.Fatalf("stop loss: %+v", sum)
	}
	// Order entry: di bawah harga kini = limit (menunggu), di atas = stop.
	w = do(h, "POST", "/v1/me/paper/orders", `{"symbol":"BTCUSD","side":"buy","quantity":1,"entry_price":65000,"stop_loss":60000,"take_profit":70000}`, hdr...)
	if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &sum) != nil || len(sum.Pending) != 1 || sum.Pending[0].Kind != "limit" || len(sum.Positions) != 0 {
		t.Fatalf("entry limit: %d %s", w.Code, w.Body)
	}
	// Order entry stop di 68.000 (≤ harga kini) langsung terisi saat dievaluasi dengan SL/TP-nya.
	w = do(h, "POST", "/v1/me/paper/orders", `{"symbol":"BTCUSD","side":"buy","quantity":1,"entry_price":68000}`, hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if w.Code != 201 || len(sum.Pending) != 2 {
		t.Fatalf("entry kedua: %d %s", w.Code, w.Body)
	}
	pf.pending[1].Kind = "stop"
	w = do(h, "GET", "/v1/me/paper", "", hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if len(sum.Triggered) != 1 || sum.Triggered[0].Reason != "entry" || len(sum.Positions) != 1 || sum.Positions[0].Quantity != 1 || len(sum.Pending) != 1 {
		t.Fatalf("entry terisi: %+v", sum)
	}
	// Batalkan order entry limit.
	if w := do(h, "DELETE", "/v1/me/paper/pending/"+sum.Pending[0].ID, "", hdr...); w.Code != 200 || pf.pending[0].Status != "cancelled" {
		t.Fatalf("batal: %d %s", w.Code, w.Body)
	}
	if w := do(h, "DELETE", "/v1/me/paper/pending/"+pf.pending[0].ID, "", hdr...); w.Code != 404 {
		t.Fatalf("batal ulang: %d", w.Code)
	}
	// Tutup sebagian 25%, lalu tutup semua.
	w = do(h, "POST", "/v1/me/paper/positions/BTCUSD/close", `{"percent":25}`, hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if w.Code != 201 || math.Abs(sum.Positions[0].Quantity-0.75) > 1e-9 || pf.trades[len(pf.trades)-1].Reason != "close" {
		t.Fatalf("tutup 25%%: %d %s", w.Code, w.Body)
	}
	if w := do(h, "POST", "/v1/me/paper/positions/BTCUSD/close", `{"percent":0}`, hdr...); w.Code != 422 {
		t.Fatalf("persen 0: %d", w.Code)
	}
	w = do(h, "POST", "/v1/me/paper/positions/BTCUSD/close", "", hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if w.Code != 201 || len(sum.Positions) != 0 {
		t.Fatalf("tutup semua: %d %s", w.Code, w.Body)
	}
	if w := do(h, "POST", "/v1/me/paper/positions/BTCUSD/close", "", hdr...); w.Code != 404 {
		t.Fatalf("tutup tanpa posisi: %d", w.Code)
	}
	// Entry yang margin-nya tidak cukup saat tercapai ditolak dengan catatan.
	pf.pending = append(pf.pending, store.PaperPending{ID: "00000000-0000-4000-8000-0000000000aa", Symbol: "BTCUSD", Kind: "stop", Quantity: 100, EntryPrice: 60000, Leverage: 1, Status: "open"})
	w = do(h, "GET", "/v1/me/paper", "", hdr...)
	_ = json.Unmarshal(w.Body.Bytes(), &sum)
	if len(sum.Rejected) != 1 || sum.Rejected[0].Note == "" || len(sum.Pending) != 0 {
		t.Fatalf("entry ditolak: %+v", sum)
	}
}
