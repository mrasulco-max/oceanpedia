package market

import (
	"context"
	"errors"
	"testing"
	"time"
)

type memKV struct {
	m map[string]struct {
		b  []byte
		e  string
		at time.Time
	}
	now *time.Time
}

func (k *memKV) MarketCacheGet(_ context.Context, key string) ([]byte, string, time.Time, bool, error) {
	v, ok := k.m[key]
	return v.b, v.e, v.at, ok, nil
}
func (k *memKV) MarketCachePut(_ context.Context, key string, b []byte, e string) error {
	k.m[key] = struct {
		b  []byte
		e  string
		at time.Time
	}{b, e, *k.now}
	return nil
}

type sharedP struct {
	calls int
	err   error
}

func (c *sharedP) Quote(context.Context, string) (Quote, error) {
	c.calls++
	if c.err != nil {
		return Quote{}, c.err
	}
	return Quote{Price: float64(100 + c.calls), Source: "twelvedata"}, nil
}
func (c *sharedP) Candles(context.Context, string, string, int) ([]Candle, error) {
	c.calls++
	return []Candle{{Close: 1}}, c.err
}

func TestSharedCache(t *testing.T) {
	now := time.Date(2026, 10, 31, 0, 0, 0, 0, time.UTC)
	kv := &memKV{m: map[string]struct {
		b  []byte
		e  string
		at time.Time
	}{}, now: &now}
	p := &sharedP{}
	s := &Shared{P: p, KV: kv, QuoteTTL: 10 * time.Minute, CandleTTL: time.Hour, ErrTTL: time.Hour, Now: func() time.Time { return now }}
	ctx := context.Background()

	q1, _ := s.Quote(ctx, "BTC/USD")
	q2, _ := s.Quote(ctx, "BTC/USD")
	if p.calls != 1 || q1.Price != q2.Price {
		t.Fatalf("harus dari cache: calls=%d", p.calls)
	}
	now = now.Add(11 * time.Minute)
	if q3, _ := s.Quote(ctx, "BTC/USD"); p.calls != 2 || q3.Price != 102 {
		t.Fatalf("kedaluwarsa harus ambil ulang: calls=%d", p.calls)
	}
	// Kuota habis → data lama tetap disajikan.
	now = now.Add(11 * time.Minute)
	p.err = &APIError{Code: 429, Message: "limit"}
	if q4, err := s.Quote(ctx, "BTC/USD"); err != nil || q4.Price != 102 {
		t.Fatalf("stale saat kuota habis: %v %v", q4, err)
	}
	// Simbol butuh paket Pro → dicatat, tidak dicoba lagi selama ErrTTL.
	now = now.Add(70 * time.Second) // lewati jeda kuota
	p.err = &APIError{Code: 404, Message: "Pro plan"}
	if _, err := s.Quote(ctx, "BBCA:IDX"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("mau ErrUnavailable: %v", err)
	}
	before := p.calls
	if _, err := s.Quote(ctx, "BBCA:IDX"); !errors.Is(err, ErrUnavailable) || p.calls != before {
		t.Fatalf("negative cache: %v calls %d→%d", err, before, p.calls)
	}

	// Kuota per menit habis → jeda global, penyedia tidak dihubungi lagi selama 65 detik.
	now = now.Add(25 * time.Hour)
	p.err = &APIError{Code: 429, Message: "limit"}
	if _, err := s.Quote(ctx, "ETH/USD"); !errors.Is(err, ErrBusy) {
		t.Fatalf("mau ErrBusy: %v", err)
	}
	before = p.calls
	_, _ = s.Quote(ctx, "XRP/USD")
	if p.calls != before {
		t.Fatal("selama jeda, penyedia tidak boleh dipanggil")
	}
	now = now.Add(70 * time.Second)
	p.err = nil
	if _, err := s.Quote(ctx, "XRP/USD"); err != nil || p.calls != before+1 {
		t.Fatalf("setelah jeda harus normal: %v", err)
	}
	// Daftar lewati: simbol IDX tidak pernah diminta.
	s.Skip = SkipList([]string{"IDX", "JKSE"})
	before = p.calls
	if _, err := s.Quote(ctx, "BBRI:IDX"); !errors.Is(err, ErrUnavailable) || p.calls != before {
		t.Fatalf("skip IDX: %v", err)
	}
	if _, err := s.Candles(ctx, "JKSE", "1day", 10); !errors.Is(err, ErrUnavailable) || p.calls != before {
		t.Fatalf("skip JKSE: %v", err)
	}
}

type batchP struct {
	sizes []int
	open  bool
}

func (b *batchP) Quote(_ context.Context, ps string) (Quote, error) {
	m, err := b.Quotes(context.Background(), []string{ps})
	return m[ps], err
}
func (b *batchP) Candles(context.Context, string, string, int) ([]Candle, error) { return nil, nil }
func (b *batchP) Quotes(_ context.Context, pss []string) (map[string]Quote, error) {
	if len(pss) > 8 {
		return nil, &APIError{Code: 429, Message: "You have run out of API credits for the current minute"}
	}
	b.sizes = append(b.sizes, len(pss))
	out := map[string]Quote{}
	for _, ps := range pss {
		open := b.open
		out[ps] = Quote{Symbol: ps, Price: 1, MarketOpen: &open}
	}
	return out, nil
}

func TestSharedCreditBudget(t *testing.T) {
	now := time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)
	kv := &memKV{m: map[string]struct {
		b  []byte
		e  string
		at time.Time
	}{}, now: &now}
	p := &batchP{open: true}
	s := &Shared{P: p, KV: kv, QuoteTTL: 15 * time.Minute, ErrTTL: time.Hour, Name: "twelvedata",
		MinuteCredits: 8, DailyCredits: 800, ClosedTTL: time.Hour, Now: func() time.Time { return now }}
	ctx := context.Background()
	syms := []string{"XAU/USD", "EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "USD/IDR", "AAPL", "MSFT", "NVDA", "TSLA", "META", "AMZN", "GOOGL"}

	// 13 simbol: hanya 8 diambil di menit pertama (batch >8 selalu ditolak penyedia).
	out, _ := s.Quotes(ctx, syms)
	if len(p.sizes) != 1 || p.sizes[0] != 8 || len(out) != 8 {
		t.Fatalf("menit 1: sizes=%v out=%d", p.sizes, len(out))
	}
	// Masih menit yang sama: jatah habis, tidak ada panggilan baru.
	now = now.Add(20 * time.Second)
	if out, _ = s.Quotes(ctx, syms); len(p.sizes) != 1 || len(out) != 8 {
		t.Fatalf("jatah menit: sizes=%v out=%d", p.sizes, len(out))
	}
	// Menit berikutnya: 5 sisanya diambil.
	now = now.Add(time.Minute)
	if out, _ = s.Quotes(ctx, syms); len(p.sizes) != 2 || p.sizes[1] != 5 || len(out) != 13 {
		t.Fatalf("menit 2: sizes=%v out=%d", p.sizes, len(out))
	}
	// Setelah 16 menit semua kedaluwarsa: yang paling lama diambil dulu, sisanya harga terakhir.
	now = now.Add(16 * time.Minute)
	if out, _ = s.Quotes(ctx, syms); p.sizes[2] != 8 || len(out) != 13 {
		t.Fatalf("giliran: sizes=%v out=%d", p.sizes, len(out))
	}

	// Pasar tutup: harga disimpan 1 jam, bukan 15 menit.
	p2 := &batchP{open: false}
	s.P = p2
	now = now.Add(2 * time.Hour)
	_, _ = s.Quotes(ctx, syms[:3])
	now = now.Add(30 * time.Minute)
	_, _ = s.Quotes(ctx, syms[:3])
	if len(p2.sizes) != 1 {
		t.Fatalf("pasar tutup harus dari cache: %v", p2.sizes)
	}

	// Jatah harian dibagi rata: awal hari UTC hanya boleh ±60 kredit.
	now = time.Date(2026, 12, 15, 0, 5, 0, 0, time.UTC)
	kv.m["credits:twelvedata:d:20261215"] = struct {
		b  []byte
		e  string
		at time.Time
	}{[]byte("62"), "", now}
	if got := s.creditsAvailable(ctx); got != 0 {
		t.Fatalf("jatah harian awal hari: %d", got)
	}
}
