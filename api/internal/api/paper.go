package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/market"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// ======================================================================= Paper trading (simulasi)
//
// Semua angka dalam USD virtual. Harga eksekusi selalu diambil server dari data pasar OceanBird
// (harga instrumen dikonversi ke USD bila berdenominasi lain, mis. saham IDX dalam rupiah).
// Tidak ada uang sungguhan, setoran, penarikan, atau koneksi broker.

type paperPosition struct {
	Symbol        string   `json:"symbol"`
	Name          string   `json:"name"`
	AssetClass    string   `json:"asset_class"`
	Quantity      float64  `json:"quantity"`
	AvgPrice      float64  `json:"avg_price"`
	Price         *float64 `json:"price"`
	MarketValue   float64  `json:"market_value"`
	UnrealizedPnL *float64 `json:"unrealized_pnl"`
	UnrealizedPct *float64 `json:"unrealized_pct"`
	UpdatedAt     string   `json:"updated_at"`
}

type paperSummary struct {
	Simulation      bool               `json:"simulation"`
	Currency        string             `json:"currency"`
	MaxBalance      float64            `json:"max_balance"`
	StartingBalance float64            `json:"starting_balance"`
	Cash            float64            `json:"cash"`
	Invested        float64            `json:"invested"`
	Equity          float64            `json:"equity"`
	UnrealizedPnL   float64            `json:"unrealized_pnl"`
	RealizedPnL     float64            `json:"realized_pnl"`
	TotalPnL        float64            `json:"total_pnl"`
	TotalPnLPct     float64            `json:"total_pnl_pct"`
	ResetAt         string             `json:"reset_at"`
	Positions       []paperPosition    `json:"positions"`
	Orders          []store.PaperOrder `json:"orders"`
}

// paperPrice: harga terakhir instrumen dalam USD (dan instrumennya), dari penyedia data server.
func (s *Server) paperPrice(ctx context.Context, symbol string) (store.Instrument, float64, error) {
	in, err := s.Store.InstrumentBySymbol(ctx, symbol)
	if err != nil {
		return in, 0, err
	}
	qctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	q, err := s.Market.Quote(qctx, in.ProviderSymbol)
	if err != nil || q.Price <= 0 {
		return in, 0, &httpx.Problem{Type: "about:blank", Title: "Harga tidak tersedia", Status: 502, Detail: "Harga " + in.Symbol + " sedang tidak tersedia. Coba lagi sebentar lagi."}
	}
	rate, ok := s.usdPer(ctx, strings.ToUpper(in.Currency))
	if !ok || rate <= 0 {
		return in, 0, &httpx.Problem{Type: "about:blank", Title: "Kurs tidak tersedia", Status: 502, Detail: "Kurs " + in.Currency + " ke USD sedang tidak tersedia."}
	}
	return in, q.Price * rate, nil
}

func (s *Server) paperSummary(ctx context.Context, userID string) (paperSummary, error) {
	a, err := s.Store.PaperAccount(ctx, userID, 100)
	if err != nil {
		return paperSummary{}, err
	}
	out := paperSummary{
		Simulation: true, Currency: "USD", MaxBalance: store.PaperMaxBalance,
		StartingBalance: a.StartingBalance, Cash: round(a.Cash, 2), RealizedPnL: round(a.RealizedPnL, 2),
		ResetAt: a.ResetAt.UTC().Format(time.RFC3339), Positions: []paperPosition{}, Orders: a.Orders,
	}
	// Harga terkini posisi: satu batch ke penyedia bila didukung.
	syms := make([]string, 0, len(a.Positions))
	for _, p := range a.Positions {
		syms = append(syms, p.Symbol)
	}
	ins := map[string]store.Instrument{}
	if len(syms) > 0 {
		if l, err := s.Store.Instruments(ctx, syms); err == nil {
			for _, in := range l {
				ins[in.Symbol] = in
			}
		}
	}
	prices := map[string]float64{}
	if len(ins) > 0 {
		qctx, cancel := context.WithTimeout(ctx, 8*time.Second)
		defer cancel()
		pss := make([]string, 0, len(ins))
		for _, in := range ins {
			pss = append(pss, in.ProviderSymbol)
		}
		got := map[string]market.Quote{}
		if bq, ok := s.Market.(market.BatchQuoter); ok {
			got, _ = bq.Quotes(qctx, pss)
		}
		rates := map[string]float64{}
		for _, in := range ins {
			q, ok := got[in.ProviderSymbol]
			if !ok {
				if one, err := s.Market.Quote(qctx, in.ProviderSymbol); err == nil {
					q, ok = one, true
				}
			}
			if !ok || q.Price <= 0 {
				continue
			}
			cur := strings.ToUpper(in.Currency)
			r, seen := rates[cur]
			if !seen {
				r, _ = s.usdPer(qctx, cur)
				rates[cur] = r
			}
			if r > 0 {
				prices[in.Symbol] = q.Price * r
			}
		}
	}
	for _, p := range a.Positions {
		in := ins[p.Symbol]
		x := paperPosition{Symbol: p.Symbol, Name: in.Name, AssetClass: in.AssetClass, Quantity: p.Quantity, AvgPrice: p.AvgPrice, UpdatedAt: p.UpdatedAt.UTC().Format(time.RFC3339)}
		mark := p.AvgPrice // tanpa harga terkini: dinilai pada harga rata-rata (P/L tidak diketahui).
		if px, ok := prices[p.Symbol]; ok {
			mark = px
			pnl := (px - p.AvgPrice) * p.Quantity
			pct := (px/p.AvgPrice - 1) * 100
			pr, pl, pc := round(px, 6), round(pnl, 2), round(pct, 2)
			x.Price, x.UnrealizedPnL, x.UnrealizedPct = &pr, &pl, &pc
			out.UnrealizedPnL += pnl
		}
		x.MarketValue = round(mark*p.Quantity, 2)
		out.Invested += mark * p.Quantity
		out.Positions = append(out.Positions, x)
	}
	out.Invested = round(out.Invested, 2)
	out.UnrealizedPnL = round(out.UnrealizedPnL, 2)
	out.Equity = round(a.Cash+out.Invested, 2)
	out.TotalPnL = round(out.Equity-a.StartingBalance, 2)
	if a.StartingBalance > 0 {
		out.TotalPnLPct = round(out.TotalPnL/a.StartingBalance*100, 2)
	}
	return out, nil
}

// GET /v1/me/paper[?symbol=X] — akun simulasi: kas, ekuitas, posisi terbuka (dengan P/L), riwayat order;
// dengan symbol, sertakan harga eksekusi kini dalam USD untuk perkiraan order.
func (s *Server) paperGet(w http.ResponseWriter, r *http.Request) error {
	out, err := s.paperSummary(r.Context(), uid(r))
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	sym := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("symbol")))
	if sym == "" || len(sym) > 12 {
		httpx.JSON(w, 200, out)
		return nil
	}
	var quote *paperQuote
	if in, px, err := s.paperPrice(r.Context(), sym); err == nil {
		quote = &paperQuote{Symbol: in.Symbol, PriceUSD: round(px, 8), Currency: in.Currency}
	}
	httpx.JSON(w, 200, struct {
		paperSummary
		Quote *paperQuote `json:"quote"`
	}{out, quote})
	return nil
}

type paperQuote struct {
	Symbol   string  `json:"symbol"`
	PriceUSD float64 `json:"price_usd"`
	Currency string  `json:"currency"`
}

// POST /v1/me/paper/orders — order pasar simulasi {symbol, side: buy|sell, quantity? | amount?(USD)}.
func (s *Server) paperOrder(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Symbol   string   `json:"symbol"`
		Side     string   `json:"side"`
		Quantity *float64 `json:"quantity"`
		Amount   *float64 `json:"amount"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	sym := strings.ToUpper(strings.TrimSpace(in.Symbol))
	errs := map[string]string{}
	if sym == "" || len(sym) > 12 {
		errs["symbol"] = "Pilih simbol."
	}
	if in.Side != "buy" && in.Side != "sell" {
		errs["side"] = "Gunakan buy atau sell."
	}
	valid := func(p *float64) bool { return p != nil && *p > 0 && !math.IsInf(*p, 0) && !math.IsNaN(*p) }
	if valid(in.Quantity) == valid(in.Amount) {
		errs["amount"] = "Isi jumlah dalam USD atau jumlah unit (salah satu)."
	} else if valid(in.Amount) && (*in.Amount < 1 || *in.Amount > store.PaperMaxBalance*1000) {
		errs["amount"] = "Nominal minimal 1 USD."
	}
	if len(errs) > 0 {
		return httpx.Validation(errs)
	}
	_, price, err := s.paperPrice(r.Context(), sym)
	if err != nil {
		return err
	}
	qty := 0.0
	if valid(in.Quantity) {
		qty = *in.Quantity
	} else {
		qty = *in.Amount / price
	}
	if qty*price < 0.01 {
		return httpx.Validation(map[string]string{"amount": "Nominal order terlalu kecil."})
	}
	o, err := s.Store.PaperTrade(r.Context(), uid(r), sym, in.Side, qty, price)
	switch {
	case errors.Is(err, store.ErrPaperFunds):
		return httpx.Validation(map[string]string{"amount": "Kas virtual tidak cukup untuk order ini."})
	case errors.Is(err, store.ErrPaperHoldings):
		return httpx.Validation(map[string]string{"amount": "Jumlah jual melebihi posisi " + sym + " yang kamu miliki."})
	case err != nil:
		return err
	}
	out, err := s.paperSummary(r.Context(), uid(r))
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 201, struct {
		Order store.PaperOrder `json:"order"`
		paperSummary
	}{o, out})
	return nil
}

// POST /v1/me/paper/reset — hapus posisi & riwayat, isi kas virtual kembali {starting_balance?} (maks. 100.000 USD).
func (s *Server) paperReset(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		StartingBalance *float64 `json:"starting_balance"`
	}
	if r.ContentLength != 0 {
		if err := httpx.Decode(r, &in); err != nil {
			return err
		}
	}
	bal := float64(store.PaperMaxBalance)
	if in.StartingBalance != nil {
		bal = math.Round(*in.StartingBalance*100) / 100
	}
	if math.IsNaN(bal) || bal < store.PaperMinBalance || bal > store.PaperMaxBalance {
		return httpx.Validation(map[string]string{"starting_balance": "Saldo virtual awal antara 100 dan 100.000 USD."})
	}
	if err := s.Store.PaperReset(r.Context(), uid(r), bal); err != nil {
		return err
	}
	return s.paperGet(w, r)
}
