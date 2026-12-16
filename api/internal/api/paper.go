package api

import (
	"context"
	"errors"
	"math"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/market"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// ======================================================================= Paper trading (simulasi)
//
// Semua angka dalam USD virtual. Harga eksekusi selalu diambil server dari data pasar OceanPedia
// (harga instrumen dikonversi ke USD bila berdenominasi lain, mis. saham IDX dalam rupiah).
// Tidak ada uang sungguhan, setoran, penarikan, atau koneksi broker.
//
// Leverage (1:1, 1:500, 1:800, 1:1000, 1:1500, 1:2000): margin wajib = nilai posisi / leverage,
// P/L dihitung dari nilai posisi penuh. Level margin = ekuitas / margin terpakai × 100%.
// Di bawah paperMarginCall muncul peringatan; di bawah paperStopOut posisi ditutup otomatis
// (rugi terbesar dulu) sampai level kembali aman. Balance tidak pernah negatif.

const (
	paperMarginCall = 100.0 // % — peringatan margin call
	paperStopOut    = 50.0  // % — posisi ditutup otomatis
)

type paperPosition struct {
	Symbol        string   `json:"symbol"`
	Name          string   `json:"name"`
	AssetClass    string   `json:"asset_class"`
	Quantity      float64  `json:"quantity"`
	AvgPrice      float64  `json:"avg_price"`
	Leverage      int      `json:"leverage"`
	Margin        float64  `json:"margin"`
	Price         *float64 `json:"price"`
	MarketValue   float64  `json:"market_value"`
	UnrealizedPnL *float64 `json:"unrealized_pnl"`
	UnrealizedPct *float64 `json:"unrealized_pct"`
	ROE           *float64 `json:"roe"` // P/L terhadap margin (%)
	UpdatedAt     string   `json:"updated_at"`
	store.PaperExits
}

type paperSummary struct {
	Simulation      bool                 `json:"simulation"`
	Currency        string               `json:"currency"`
	MaxBalance      float64              `json:"max_balance"`
	StartingBalance float64              `json:"starting_balance"`
	Balance         float64              `json:"balance"`
	Cash            float64              `json:"cash"` // = free_margin (kompatibel dengan klien lama)
	Invested        float64              `json:"invested"`
	Equity          float64              `json:"equity"`
	UsedMargin      float64              `json:"used_margin"`
	FreeMargin      float64              `json:"free_margin"`
	MarginLevel     *float64             `json:"margin_level"`
	MarginCall      bool                 `json:"margin_call"`
	MarginCallLevel float64              `json:"margin_call_level"`
	StopOutLevel    float64              `json:"stop_out_level"`
	DefaultLeverage int                  `json:"default_leverage"`
	Leverages       []int                `json:"leverages"`
	UnrealizedPnL   float64              `json:"unrealized_pnl"`
	RealizedPnL     float64              `json:"realized_pnl"`
	TotalPnL        float64              `json:"total_pnl"`
	TotalPnLPct     float64              `json:"total_pnl_pct"`
	ResetAt         string               `json:"reset_at"`
	Positions       []paperPosition      `json:"positions"`
	Orders          []store.PaperOrder   `json:"orders"`
	Pending         []store.PaperPending `json:"pending"`
	StopOuts        []store.PaperOrder   `json:"stop_outs"`
	// Triggered: order yang baru saja dijalankan otomatis oleh SL, TP, TP parsial, atau entry.
	Triggered []store.PaperOrder `json:"triggered"`
	// Rejected: order entry yang batal saat harga tercapai (mis. margin bebas tidak cukup).
	Rejected []store.PaperPending `json:"rejected"`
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

// paperPrices: harga USD terkini untuk simbol-simbol posisi (batch bila penyedia mendukung).
func (s *Server) paperPrices(ctx context.Context, syms []string) (map[string]store.Instrument, map[string]float64) {
	ins := map[string]store.Instrument{}
	prices := map[string]float64{}
	if len(syms) == 0 {
		return ins, prices
	}
	if l, err := s.Store.Instruments(ctx, syms); err == nil {
		for _, in := range l {
			ins[in.Symbol] = in
		}
	}
	if len(ins) == 0 {
		return ins, prices
	}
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
	return ins, prices
}

// paperMetrics menghitung ekuitas & margin dari akun dan harga kini.
func paperMetrics(a store.PaperAccount, prices map[string]float64) (unrealized, used, equity float64, level *float64) {
	for _, p := range a.Positions {
		used += p.Margin
		if px, ok := prices[p.Symbol]; ok {
			unrealized += (px - p.AvgPrice) * p.Quantity
		}
	}
	equity = a.Balance + unrealized
	if used > 0 {
		l := equity / used * 100
		level = &l
	}
	return
}

// paperStopOutRun menutup posisi (rugi terbesar dulu) selama level margin di bawah stop out.
func (s *Server) paperStopOutRun(ctx context.Context, userID string, a store.PaperAccount, prices map[string]float64) ([]store.PaperOrder, bool) {
	_, _, _, level := paperMetrics(a, prices)
	if level == nil || *level >= paperStopOut {
		return nil, false
	}
	pos := append([]store.PaperPosition(nil), a.Positions...)
	pnl := func(p store.PaperPosition) float64 {
		if px, ok := prices[p.Symbol]; ok {
			return (px - p.AvgPrice) * p.Quantity
		}
		return 0
	}
	sort.Slice(pos, func(i, j int) bool { return pnl(pos[i]) < pnl(pos[j]) })
	var closed []store.PaperOrder
	for _, p := range pos {
		px, ok := prices[p.Symbol]
		if !ok {
			continue
		}
		o, err := s.Store.PaperTrade(ctx, userID, store.PaperTradeIn{Symbol: p.Symbol, Side: "sell", Quantity: p.Quantity, Price: px, Reason: "stop_out"})
		if err != nil {
			s.Log.Warn("stop out paper gagal", "symbol", p.Symbol, "err", err)
			continue
		}
		closed = append(closed, o)
		na, err := s.Store.PaperAccount(ctx, userID, 1)
		if err != nil {
			break
		}
		if _, _, _, lv := paperMetrics(na, prices); lv == nil || *lv >= paperStopOut {
			break
		}
	}
	return closed, len(closed) > 0
}

// paperEvents kejadian otomatis yang terjadi saat akun dievaluasi.
type paperEvents struct {
	stopOuts, triggered []store.PaperOrder
	rejected            []store.PaperPending
}

func (e *paperEvents) add(o paperEvents) {
	e.stopOuts = append(e.stopOuts, o.stopOuts...)
	e.triggered = append(e.triggered, o.triggered...)
	e.rejected = append(e.rejected, o.rejected...)
}

// paperRefresh memuat akun & harga kini, lalu menjalankan pemicu (entry, SL, TP, TP parsial) dan stop out.
// Tidak ada job latar: evaluasi terjadi setiap akun dimuat atau order dikirim.
func (s *Server) paperRefresh(ctx context.Context, userID string, orderLimit int) (store.PaperAccount, map[string]store.Instrument, map[string]float64, paperEvents, error) {
	var ev paperEvents
	a, err := s.Store.PaperAccount(ctx, userID, orderLimit)
	if err != nil {
		return a, nil, nil, ev, err
	}
	seen := map[string]bool{}
	syms := make([]string, 0, len(a.Positions)+len(a.Pending))
	for _, p := range a.Positions {
		if !seen[p.Symbol] {
			seen[p.Symbol] = true
			syms = append(syms, p.Symbol)
		}
	}
	for _, x := range a.Pending {
		if !seen[x.Symbol] {
			seen[x.Symbol] = true
			syms = append(syms, x.Symbol)
		}
	}
	ins, prices := s.paperPrices(ctx, syms)
	if s.paperTriggers(ctx, userID, &a, prices, &ev) {
		if a, err = s.Store.PaperAccount(ctx, userID, orderLimit); err != nil {
			return a, ins, prices, ev, err
		}
	}
	stopOuts, changed := s.paperStopOutRun(ctx, userID, a, prices)
	ev.stopOuts = append(ev.stopOuts, stopOuts...)
	if changed {
		if a, err = s.Store.PaperAccount(ctx, userID, orderLimit); err != nil {
			return a, ins, prices, ev, err
		}
	}
	return a, ins, prices, ev, nil
}

// paperTriggers mengisi order entry yang harganya tercapai, lalu menjalankan SL, TP, dan TP parsial
// pada posisi. Eksekusi memakai harga kini yang teramati (bisa lebih buruk dari level SL saat harga melompat).
func (s *Server) paperTriggers(ctx context.Context, userID string, a *store.PaperAccount, prices map[string]float64, ev *paperEvents) bool {
	changed := false
	reload := func() {
		if na, err := s.Store.PaperAccount(ctx, userID, 1); err == nil {
			a.Positions, a.Balance, a.Pending = na.Positions, na.Balance, na.Pending
		}
	}
	// 1. Order entry (beli limit / beli stop), terlama dulu.
	pend := append([]store.PaperPending(nil), a.Pending...)
	sort.Slice(pend, func(i, j int) bool { return pend[i].CreatedAt.Before(pend[j].CreatedAt) })
	for _, x := range pend {
		px, ok := prices[x.Symbol]
		if !ok {
			continue
		}
		if !(x.Kind == "limit" && px <= x.EntryPrice) && !(x.Kind == "stop" && px >= x.EntryPrice) {
			continue
		}
		unrealized, _, _, _ := paperMetrics(*a, prices)
		exits := x.PaperExits
		o, err := s.Store.PaperTrade(ctx, userID, store.PaperTradeIn{Symbol: x.Symbol, Side: "buy", Quantity: x.Quantity, Price: px, Leverage: x.Leverage, Reason: "entry", Exits: &exits, PendingID: x.ID, Unrealized: unrealized})
		note := ""
		switch {
		case err == nil:
			ev.triggered = append(ev.triggered, o)
			changed = true
			reload()
			continue
		case errors.Is(err, store.ErrPaperNoTrigger):
			continue
		case errors.Is(err, store.ErrPaperFunds):
			note = "Margin bebas tidak cukup saat harga entry tercapai."
		case errors.Is(err, store.ErrPaperLeverage):
			note = "Posisi " + x.Symbol + " yang terbuka memakai leverage lain."
		default:
			s.Log.Warn("entry paper gagal", "symbol", x.Symbol, "err", err)
			continue
		}
		if ok, err := s.Store.PaperPendingClose(ctx, userID, x.ID, "rejected", note); err == nil && ok {
			x.Status, x.Note = "rejected", note
			ev.rejected = append(ev.rejected, x)
			changed = true
		}
	}
	// 2. Level keluar posisi: SL lebih dulu, lalu TP penuh, lalu TP parsial.
	for _, p := range append([]store.PaperPosition(nil), a.Positions...) {
		px, ok := prices[p.Symbol]
		if !ok {
			continue
		}
		reason := ""
		switch {
		case p.StopLoss != nil && px <= *p.StopLoss:
			reason = "stop_loss"
		case p.TakeProfit != nil && px >= *p.TakeProfit:
			reason = "take_profit"
		case p.TPPartialPrice != nil && p.TPPartialPct != nil && px >= *p.TPPartialPrice:
			reason = "tp_partial"
		}
		if reason == "" {
			continue
		}
		o, err := s.Store.PaperTrade(ctx, userID, store.PaperTradeIn{Symbol: p.Symbol, Side: "sell", Quantity: p.Quantity, Price: px, Reason: reason})
		if err != nil {
			if !errors.Is(err, store.ErrPaperNoTrigger) && !errors.Is(err, store.ErrPaperHoldings) {
				s.Log.Warn("pemicu paper gagal", "symbol", p.Symbol, "reason", reason, "err", err)
			}
			continue
		}
		ev.triggered = append(ev.triggered, o)
		changed = true
	}
	return changed
}

func (s *Server) paperSummary(ctx context.Context, userID string) (paperSummary, error) {
	return s.paperSummaryWith(ctx, userID, paperEvents{})
}

// paperSummaryWith menyusun ringkasan akun; prior = kejadian otomatis dari evaluasi sebelumnya di permintaan yang sama.
func (s *Server) paperSummaryWith(ctx context.Context, userID string, prior paperEvents) (paperSummary, error) {
	a, ins, prices, ev, err := s.paperRefresh(ctx, userID, 100)
	if err != nil {
		return paperSummary{}, err
	}
	prior.add(ev)
	stopOuts := prior.stopOuts
	unrealized, used, equity, level := paperMetrics(a, prices)
	out := paperSummary{
		Simulation: true, Currency: "USD", MaxBalance: store.PaperMaxBalance,
		StartingBalance: a.StartingBalance, Balance: round(a.Balance, 2), RealizedPnL: round(a.RealizedPnL, 2),
		DefaultLeverage: a.DefaultLeverage, Leverages: store.PaperLeverages,
		MarginCallLevel: paperMarginCall, StopOutLevel: paperStopOut,
		ResetAt: a.ResetAt.UTC().Format(time.RFC3339), Positions: []paperPosition{}, Orders: a.Orders, StopOuts: stopOuts,
		Pending: a.Pending, Triggered: prior.triggered, Rejected: prior.rejected,
	}
	if out.StopOuts == nil {
		out.StopOuts = []store.PaperOrder{}
	}
	if out.Triggered == nil {
		out.Triggered = []store.PaperOrder{}
	}
	if out.Rejected == nil {
		out.Rejected = []store.PaperPending{}
	}
	if out.Pending == nil {
		out.Pending = []store.PaperPending{}
	}
	for _, p := range a.Positions {
		in := ins[p.Symbol]
		x := paperPosition{Symbol: p.Symbol, Name: in.Name, AssetClass: in.AssetClass, Quantity: p.Quantity, AvgPrice: p.AvgPrice, Leverage: p.Leverage, Margin: round(p.Margin, 2), UpdatedAt: p.UpdatedAt.UTC().Format(time.RFC3339), PaperExits: p.PaperExits}
		mark := p.AvgPrice
		if px, ok := prices[p.Symbol]; ok {
			mark = px
			pl := (px - p.AvgPrice) * p.Quantity
			pr, plr, pc := round(px, 8), round(pl, 2), round((px/p.AvgPrice-1)*100, 2)
			x.Price, x.UnrealizedPnL, x.UnrealizedPct = &pr, &plr, &pc
			if p.Margin > 0 {
				roe := round(pl/p.Margin*100, 2)
				x.ROE = &roe
			}
		}
		x.MarketValue = round(mark*p.Quantity, 2)
		out.Invested += mark * p.Quantity
		out.Positions = append(out.Positions, x)
	}
	out.Invested = round(out.Invested, 2)
	out.UnrealizedPnL = round(unrealized, 2)
	out.Equity = round(equity, 2)
	out.UsedMargin = round(used, 2)
	out.FreeMargin = round(equity-used, 2)
	out.Cash = out.FreeMargin
	if level != nil {
		lv := round(*level, 2)
		out.MarginLevel = &lv
		out.MarginCall = lv < paperMarginCall
	}
	out.TotalPnL = round(out.Equity-a.StartingBalance, 2)
	if a.StartingBalance > 0 {
		out.TotalPnLPct = round(out.TotalPnL/a.StartingBalance*100, 2)
	}
	return out, nil
}

type paperQuote struct {
	Symbol   string  `json:"symbol"`
	PriceUSD float64 `json:"price_usd"`
	Currency string  `json:"currency"`
}

// GET /v1/me/paper[?symbol=X] — akun simulasi: saldo, ekuitas, margin, posisi (dengan P/L), riwayat order;
// dengan symbol, sertakan harga eksekusi kini dalam USD untuk perkiraan order. Stop out dijalankan di sini.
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

// POST /v1/me/paper/orders — order simulasi
// {symbol, side: buy|sell, quantity? | amount?(nilai posisi USD), leverage?,
//
//	entry_price?(beli: order entry tertunda), stop_loss?, take_profit?, tp_partial_price?, tp_partial_pct?}.
//
// Tanpa entry_price order dieksekusi pada harga pasar kini. Dengan entry_price (beli) order menunggu:
// limit bila entry di bawah harga kini (terisi saat harga turun ke entry), stop bila di atas (terisi saat naik).
func (s *Server) paperOrder(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Symbol     string   `json:"symbol"`
		Side       string   `json:"side"`
		Quantity   *float64 `json:"quantity"`
		Amount     *float64 `json:"amount"`
		Leverage   *int     `json:"leverage"`
		EntryPrice *float64 `json:"entry_price"`
		store.PaperExits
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
	if valid(in.Quantity) == valid(in.Amount) {
		errs["amount"] = "Isi nilai posisi dalam USD atau jumlah unit (salah satu)."
	} else if valid(in.Amount) && *in.Amount < 1 {
		errs["amount"] = "Nilai posisi minimal 1 USD."
	}
	if in.Leverage != nil && !store.ValidPaperLeverage(*in.Leverage) {
		errs["leverage"] = "Pilih leverage 1:1, 1:500, 1:800, 1:1000, 1:1500, atau 1:2000."
	}
	if in.EntryPrice != nil && (in.Side != "buy" || !valid(in.EntryPrice)) {
		errs["entry_price"] = "Harga entry hanya untuk order beli dan harus lebih dari 0."
	}
	if in.Side == "sell" && !in.PaperExits.Empty() {
		errs["stop_loss"] = "Stop loss dan take profit dipasang pada order beli atau pada posisi."
	}
	if len(errs) > 0 {
		return httpx.Validation(errs)
	}
	ctx, id := r.Context(), uid(r)
	_, price, err := s.paperPrice(ctx, sym)
	if err != nil {
		return err
	}
	// Jalankan pemicu & stop out dulu agar margin bebas memakai keadaan terbaru.
	a, _, prices, ev, err := s.paperRefresh(ctx, id, 1)
	if err != nil {
		return err
	}
	unrealized, used, _, _ := paperMetrics(a, prices)
	lev := a.DefaultLeverage
	if in.Leverage != nil {
		lev = *in.Leverage
	}
	if !store.ValidPaperLeverage(lev) {
		lev = 1
	}
	ref := price
	if in.EntryPrice != nil {
		ref = *in.EntryPrice
	}
	qty := 0.0
	if valid(in.Quantity) {
		qty = *in.Quantity
	} else {
		qty = *in.Amount / ref
	}
	if qty*ref < 0.01 {
		return httpx.Validation(map[string]string{"amount": "Nilai order terlalu kecil."})
	}
	if in.Side == "buy" {
		if errs := paperExitErrors(in.PaperExits, ref, in.EntryPrice != nil); len(errs) > 0 {
			return httpx.Validation(errs)
		}
	}

	var o store.PaperOrder
	var pending *store.PaperPending
	if in.EntryPrice != nil {
		for _, p := range a.Positions {
			if p.Symbol == sym && p.Leverage != lev {
				return httpx.Validation(map[string]string{"leverage": "Posisi " + sym + " yang terbuka memakai " + levText(p.Leverage) + ". Order entry harus memakai leverage yang sama."})
			}
		}
		if qty*ref/float64(lev) > a.Balance+unrealized-used+0.005 {
			return httpx.Validation(map[string]string{"amount": "Margin bebas tidak cukup untuk order entry ini."})
		}
		kind := "limit"
		if ref >= price {
			kind = "stop"
		}
		x, err := s.Store.PaperPendingCreate(ctx, id, store.PaperPending{Symbol: sym, Kind: kind, Quantity: qty, EntryPrice: ref, Leverage: lev, PaperExits: in.PaperExits})
		if err != nil {
			return err
		}
		pending = &x
	} else {
		var exits *store.PaperExits
		if in.Side == "buy" && !in.PaperExits.Empty() {
			exits = &in.PaperExits
		}
		o, err = s.Store.PaperTrade(ctx, id, store.PaperTradeIn{Symbol: sym, Side: in.Side, Quantity: qty, Price: price, Leverage: lev, Reason: "manual", Unrealized: unrealized, Exits: exits})
		if err := paperTradeErr(err, sym); err != nil {
			return err
		}
	}
	out, err := s.paperSummaryWith(ctx, id, ev)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	if pending != nil {
		httpx.JSON(w, 201, struct {
			Pending store.PaperPending `json:"pending_order"`
			paperSummary
		}{*pending, out})
		return nil
	}
	httpx.JSON(w, 201, struct {
		Order store.PaperOrder `json:"order"`
		paperSummary
	}{o, out})
	return nil
}

// PUT /v1/me/paper/leverage {leverage} — leverage bawaan untuk order berikutnya.
func (s *Server) paperLeverage(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Leverage int `json:"leverage"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !store.ValidPaperLeverage(in.Leverage) {
		return httpx.Validation(map[string]string{"leverage": "Pilih leverage 1:1, 1:500, 1:800, 1:1000, 1:1500, atau 1:2000."})
	}
	if err := s.Store.PaperSetLeverage(r.Context(), uid(r), in.Leverage); err != nil {
		return err
	}
	return s.paperGet(w, r)
}

// POST /v1/me/paper/reset — hapus posisi & riwayat, isi saldo virtual kembali {starting_balance?} (maks. 100.000 USD).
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
