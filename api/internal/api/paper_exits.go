package api

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// ======================================================================= Paper trading: SL, TP, entry, tutup posisi
//
// Posisi simulasi hanya long. Stop loss di bawah harga acuan, take profit di atasnya. TP parsial menutup
// sebagian posisi (1–99%) sekali saat harga menyentuh levelnya, lalu levelnya dihapus. Order entry beli
// menunggu harga (limit di bawah harga kini, stop di atasnya). Semua pemicu dievaluasi saat akun dimuat
// atau order dikirim; panel paper trading memuat ulang akun setiap 20 detik selama terbuka.

func valid(p *float64) bool { return p != nil && *p > 0 && !math.IsInf(*p, 0) && !math.IsNaN(*p) }

func levText(l int) string { return "leverage 1:" + strconv.Itoa(l) }

func fmtPx(v float64) string {
	d := 2
	switch {
	case v < 1:
		d = 8
	case v < 1000:
		d = 4
	}
	return strconv.FormatFloat(v, 'f', d, 64)
}

// paperExitErrors memeriksa level keluar posisi long terhadap harga acuan ref
// (harga kini untuk order pasar/posisi, harga entry untuk order entry).
func paperExitErrors(e store.PaperExits, ref float64, entry bool) map[string]string {
	errs := map[string]string{}
	what := "harga kini"
	if entry {
		what = "harga entry"
	}
	bad := func(p *float64) bool { return p != nil && !valid(p) }
	if bad(e.StopLoss) {
		errs["stop_loss"] = "Stop loss harus lebih dari 0."
	} else if e.StopLoss != nil && *e.StopLoss >= ref {
		errs["stop_loss"] = "Stop loss harus di bawah " + what + " (" + fmtPx(ref) + " USD)."
	}
	if bad(e.TakeProfit) {
		errs["take_profit"] = "Take profit harus lebih dari 0."
	} else if e.TakeProfit != nil && *e.TakeProfit <= ref {
		errs["take_profit"] = "Take profit harus di atas " + what + " (" + fmtPx(ref) + " USD)."
	}
	if (e.TPPartialPrice == nil) != (e.TPPartialPct == nil) {
		errs["tp_partial_price"] = "Isi harga dan persentase TP parsial, atau kosongkan keduanya."
	} else if e.TPPartialPrice != nil {
		switch {
		case bad(e.TPPartialPrice):
			errs["tp_partial_price"] = "Harga TP parsial harus lebih dari 0."
		case *e.TPPartialPrice <= ref:
			errs["tp_partial_price"] = "TP parsial harus di atas " + what + " (" + fmtPx(ref) + " USD)."
		case e.TakeProfit != nil && *e.TPPartialPrice >= *e.TakeProfit:
			errs["tp_partial_price"] = "TP parsial harus di bawah take profit."
		}
		if p := *e.TPPartialPct; math.IsNaN(p) || p < 1 || p > 99 {
			errs["tp_partial_pct"] = "Persentase TP parsial antara 1 dan 99%."
		}
	}
	return errs
}

// paperTradeErr menerjemahkan galat eksekusi order ke pesan untuk pengguna.
func paperTradeErr(err error, sym string) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, store.ErrPaperFunds):
		return httpx.Validation(map[string]string{"amount": "Margin bebas tidak cukup untuk order ini."})
	case errors.Is(err, store.ErrPaperHoldings):
		return httpx.Validation(map[string]string{"amount": "Jumlah jual melebihi posisi " + sym + " yang kamu miliki."})
	case errors.Is(err, store.ErrPaperLeverage):
		return httpx.Validation(map[string]string{"leverage": "Posisi " + sym + " yang terbuka memakai leverage lain. Tutup posisi itu dulu untuk memakai leverage berbeda."})
	}
	return err
}

func paperSym(r *http.Request) (string, error) {
	sym := strings.ToUpper(strings.TrimSpace(r.PathValue("symbol")))
	if sym == "" || len(sym) > 12 {
		return "", httpx.NotFound("Simbol tidak ditemukan.")
	}
	return sym, nil
}

// PUT /v1/me/paper/positions/{symbol} {stop_loss, take_profit, tp_partial_price, tp_partial_pct}
// — ganti semua level keluar posisi (null = hapus level itu).
func (s *Server) paperSetExits(w http.ResponseWriter, r *http.Request) error {
	sym, err := paperSym(r)
	if err != nil {
		return err
	}
	var in store.PaperExits
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	ctx, id := r.Context(), uid(r)
	a, _, _, ev, err := s.paperRefresh(ctx, id, 1)
	if err != nil {
		return err
	}
	held := false
	for _, p := range a.Positions {
		held = held || p.Symbol == sym
	}
	if !held {
		return httpx.NotFound("Tidak ada posisi " + sym + " yang terbuka.")
	}
	if !in.Empty() {
		_, price, err := s.paperPrice(ctx, sym)
		if err != nil {
			return err
		}
		if errs := paperExitErrors(in, price, false); len(errs) > 0 {
			return httpx.Validation(errs)
		}
	} else if in.TPPartialPct != nil {
		return httpx.Validation(map[string]string{"tp_partial_price": "Isi harga dan persentase TP parsial, atau kosongkan keduanya."})
	}
	if err := s.Store.PaperSetExits(ctx, id, sym, in); err != nil {
		if errors.Is(err, store.ErrPaperHoldings) {
			return httpx.NotFound("Tidak ada posisi " + sym + " yang terbuka.")
		}
		return err
	}
	out, err := s.paperSummaryWith(ctx, id, ev)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, out)
	return nil
}

// POST /v1/me/paper/positions/{symbol}/close {percent?} — tutup posisi pada harga kini
// (seluruhnya, atau sebagian 1–100%).
func (s *Server) paperClose(w http.ResponseWriter, r *http.Request) error {
	sym, err := paperSym(r)
	if err != nil {
		return err
	}
	var in struct {
		Percent *float64 `json:"percent"`
	}
	if r.ContentLength != 0 {
		if err := httpx.Decode(r, &in); err != nil {
			return err
		}
	}
	pct := 100.0
	if in.Percent != nil {
		pct = *in.Percent
	}
	if math.IsNaN(pct) || pct <= 0 || pct > 100 {
		return httpx.Validation(map[string]string{"percent": "Persentase penutupan antara 1 dan 100%."})
	}
	ctx, id := r.Context(), uid(r)
	_, price, err := s.paperPrice(ctx, sym)
	if err != nil {
		return err
	}
	a, _, _, ev, err := s.paperRefresh(ctx, id, 1)
	if err != nil {
		return err
	}
	qty := 0.0
	for _, p := range a.Positions {
		if p.Symbol == sym {
			qty = p.Quantity
		}
	}
	if qty <= 0 {
		return httpx.NotFound("Tidak ada posisi " + sym + " yang terbuka.")
	}
	if pct < 100 {
		qty = qty * pct / 100
	}
	o, err := s.Store.PaperTrade(ctx, id, store.PaperTradeIn{Symbol: sym, Side: "sell", Quantity: qty, Price: price, Reason: "close"})
	if err := paperTradeErr(err, sym); err != nil {
		return err
	}
	out, err := s.paperSummaryWith(ctx, id, ev)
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

// DELETE /v1/me/paper/pending/{id} — batalkan order entry yang masih menunggu.
func (s *Server) paperPendingCancel(w http.ResponseWriter, r *http.Request) error {
	pid := r.PathValue("id")
	if !uuidRe.MatchString(pid) {
		return httpx.NotFound("Order entry tidak ditemukan.")
	}
	ctx, id := r.Context(), uid(r)
	ok, err := s.Store.PaperPendingClose(ctx, id, pid, "cancelled", "Dibatalkan")
	if err != nil {
		return err
	}
	if !ok {
		return httpx.NotFound("Order entry tidak ditemukan atau sudah tidak menunggu.")
	}
	out, err := s.paperSummary(ctx, id)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, out)
	return nil
}
