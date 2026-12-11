package api

import (
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/market"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

// QuoteItem menggabungkan metadata instrumen dan harga.
type QuoteItem struct {
	Instrument store.Instrument `json:"instrument"`
	Quote      *market.Quote    `json:"quote"`
	Error      string           `json:"error,omitempty"`
}

func symbolsParam(r *http.Request) []string {
	var out []string
	for _, s := range strings.Split(r.URL.Query().Get("symbols"), ",") {
		if s = strings.ToUpper(strings.TrimSpace(s)); s != "" && len(out) < 100 {
			out = append(out, s)
		}
	}
	return out
}

func (s *Server) instruments(w http.ResponseWriter, r *http.Request) error {
	l, err := s.Store.Instruments(r.Context(), symbolsParam(r))
	if err != nil {
		return err
	}
	cacheFor(w, 10*time.Minute)
	httpx.JSON(w, 200, Page[store.Instrument]{Data: l})
	return nil
}

func (s *Server) quotes(w http.ResponseWriter, r *http.Request) error {
	syms := symbolsParam(r)
	if len(syms) == 0 {
		return httpx.BadRequest("parameter symbols wajib, mis. ?symbols=BBCA,BTCUSD")
	}
	ins, err := s.Store.Instruments(r.Context(), syms)
	if err != nil {
		return err
	}
	byPS := make(map[string]QuoteItem, len(ins))
	pss := make([]string, 0, len(ins))
	for _, in := range ins {
		pss = append(pss, in.ProviderSymbol)
		byPS[in.ProviderSymbol] = QuoteItem{Instrument: in}
	}
	// Batch Twelve Data (symbol=A,B,C) + Binance untuk kripto — hemat round-trip HTTP.
	batched := false
	if bq, ok := s.Market.(market.BatchQuoter); ok && len(pss) > 0 {
		batched = true
		got, _ := bq.Quotes(r.Context(), pss)
		for ps, q := range got {
			it := byPS[ps]
			q.Symbol = it.Instrument.Symbol
			cp := q
			it.Quote = &cp
			byPS[ps] = it
		}
	}
	out := make([]QuoteItem, len(ins))
	for i, in := range ins {
		it := byPS[in.ProviderSymbol]
		if it.Quote == nil && !batched {
			if q, err := s.Market.Quote(r.Context(), in.ProviderSymbol); err == nil {
				q.Symbol = in.Symbol
				it.Quote = &q
			} else {
				s.Log.Warn("quote gagal", "symbol", in.Symbol, "err", err)
				it.Error = "Harga sementara tidak tersedia."
			}
		} else if it.Quote == nil {
			it.Error = "Harga sementara tidak tersedia."
		}
		out[i] = it
	}
	s.evaluateAlerts(r.Context(), out)
	s.dispatchReminders(r.Context())
	w.Header().Set("Cache-Control", "public, max-age=15")
	httpx.JSON(w, 200, Page[QuoteItem]{Data: out})
	return nil
}

func (s *Server) instrument(w http.ResponseWriter, r *http.Request) error {
	in, err := s.Store.InstrumentBySymbol(r.Context(), strings.ToUpper(r.PathValue("symbol")))
	if err != nil {
		return err
	}
	item := QuoteItem{Instrument: in}
	if q, err := s.Market.Quote(r.Context(), in.ProviderSymbol); err == nil {
		q.Symbol = in.Symbol
		item.Quote = &q
	} else {
		item.Error = "Harga sementara tidak tersedia."
	}
	news, err := s.Store.Articles(r.Context(), store.ArticleFilter{Query: in.Symbol, Limit: 8})
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "public, max-age=15")
	httpx.JSON(w, 200, map[string]any{"instrument": item.Instrument, "quote": item.Quote, "error": item.Error, "news": news})
	return nil
}

func (s *Server) candles(w http.ResponseWriter, r *http.Request) error {
	in, err := s.Store.InstrumentBySymbol(r.Context(), strings.ToUpper(r.PathValue("symbol")))
	if err != nil {
		return err
	}
	interval := r.URL.Query().Get("interval")
	if interval == "" {
		interval = "1day"
	}
	if !market.Intervals[interval] {
		return httpx.BadRequest("interval tidak didukung")
	}
	cs, err := s.Market.Candles(r.Context(), in.ProviderSymbol, interval, limitParam(r, 120, 500))
	if err != nil {
		s.Log.Warn("candles gagal", "symbol", in.Symbol, "err", err)
		return &httpx.Problem{Type: "about:blank", Title: "Data pasar tidak tersedia", Status: 502, Detail: "Penyedia data sedang bermasalah. Coba lagi nanti."}
	}
	w.Header().Set("Cache-Control", "public, max-age=30")
	httpx.JSON(w, 200, map[string]any{"symbol": in.Symbol, "interval": interval, "data": cs})
	return nil
}

var marketReactionKinds = []string{"bullish", "neutral", "bearish"}

// GET /v1/market/instruments/{symbol}/reactions — jumlah reaksi Bullish/Netral/Bearish (+ milik pengguna).
func (s *Server) marketReactions(w http.ResponseWriter, r *http.Request) error {
	sym := strings.ToUpper(r.PathValue("symbol"))
	if _, err := s.Store.InstrumentBySymbol(r.Context(), sym); err != nil {
		return err
	}
	l, err := s.Store.MarketReactions(r.Context(), sym)
	if err != nil {
		return err
	}
	mine := ""
	if id := uid(r); id != "" {
		if mine, err = s.Store.MyMarketReaction(r.Context(), id, sym); err != nil {
			return err
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, struct {
		Page[store.ReactionCount]
		Mine string `json:"mine"`
	}{Page[store.ReactionCount]{Data: l}, mine})
	return nil
}

// PUT {kind} / DELETE /v1/market/instruments/{symbol}/reaction — pasang, ganti, atau hapus reaksi.
func (s *Server) setMarketReaction(w http.ResponseWriter, r *http.Request) error {
	sym := strings.ToUpper(r.PathValue("symbol"))
	if _, err := s.Store.InstrumentBySymbol(r.Context(), sym); err != nil {
		return err
	}
	kind := ""
	if r.Method == http.MethodPut {
		var in struct {
			Kind string `json:"kind"`
		}
		if err := httpx.Decode(r, &in); err != nil {
			return err
		}
		if !slices.Contains(marketReactionKinds, in.Kind) {
			return httpx.Validation(map[string]string{"kind": "Gunakan bullish, neutral, atau bearish."})
		}
		kind = in.Kind
	}
	if err := s.Store.SetMarketReaction(r.Context(), uid(r), sym, kind); err != nil {
		return err
	}
	return s.marketReactions(w, r)
}
