package market

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// KV adalah penyimpanan cache bersama (PostgreSQL) yang dipakai semua instance serverless.
type KV interface {
	MarketCacheGet(ctx context.Context, key string) (body []byte, errText string, fetchedAt time.Time, found bool, err error)
	MarketCachePut(ctx context.Context, key string, body []byte, errText string) error
}

// CacheEntry adalah satu baris cache; kunci yang tidak ditemukan tidak ada di map.
type CacheEntry struct {
	Body      []byte
	Error     string
	FetchedAt time.Time
}

// BatchKV (opsional) membaca beberapa kunci cache dalam satu perjalanan ke database.
type BatchKV interface {
	MarketCacheGetMany(ctx context.Context, keys []string) (map[string]CacheEntry, error)
}

// Recorder (opsional, diimplementasikan KV) mencatat setiap panggilan ke penyedia:
// kredit terpakai, error, 429, dan latensi — untuk panel "Data Pasar".
type Recorder interface {
	MarketFetched(ctx context.Context, key, provider string, latency time.Duration, ok, limited bool)
}

// Saver (opsional, diimplementasikan KV) mengembalikan simbol penyedia berstatus "mode hemat kredit".
type Saver interface {
	SaverSymbols(ctx context.Context) (map[string]bool, error)
}

// SaverTTL: umur minimum harga untuk simbol mode hemat kredit.
const SaverTTL = 5 * time.Minute

// Shared menghemat kuota penyedia (paket Basic Twelve Data: 8 kredit/menit, 800/hari):
//   - hasil disimpan di database dan dibagi semua instance,
//   - simbol yang tidak tersedia di paket dicatat (negative cache) agar tidak dicoba berulang,
//   - bila penyedia gagal sementara (kuota/jaringan), data terakhir tetap disajikan.
type Shared struct {
	P         Provider
	KV        KV
	QuoteTTL  time.Duration // default 10 menit
	CandleTTL time.Duration // untuk interval harian; interval lebih pendek memakai QuoteTTL
	ErrTTL    time.Duration // berapa lama simbol yang tidak tersedia tidak dicoba lagi
	// Skip: simbol yang pasti tidak termasuk paket (mis. bursa IDX di paket Basic) — tidak pernah diminta.
	Skip func(providerSymbol string) bool
	Now  func() time.Time
	// Name membedakan jeda kuota antarpenyedia (mis. "twelvedata", "binance").
	Name string
	// FastTTL (opsional): umur cache harga & candle intraday untuk penyedia tanpa kuota kredit (Binance).
	FastTTL time.Duration
	// MinuteCredits (opsional): kredit maksimum per menit (Twelve Data Basic: 8). Permintaan batch yang
	// butuh lebih banyak kredit selalu ditolak 429, jadi simbol yang kedaluwarsa diambil bergiliran.
	MinuteCredits int
	// DailyCredits (opsional): kredit per hari UTC (Twelve Data Basic: 800). Pemakaian dibagi rata
	// sepanjang hari supaya harga tidak beku di sisa hari setelah kuota habis.
	DailyCredits int
	// ClosedTTL (opsional): umur cache harga saat pasar tutup (akhir pekan, di luar jam bursa).
	ClosedTTL time.Duration

	mu      sync.Mutex
	saver   map[string]bool
	saverAt time.Time
}

// Setelah kuota per menit habis (HTTP 429), penyedia tidak dihubungi selama jeda ini.
const cooldown = 65 * time.Second

// creditSlack: kredit cadangan di atas jatah rata harian (agar pagi UTC tidak langsung tertahan).
const creditSlack = 60

func (s *Shared) minuteKey() string {
	return "credits:" + s.Name + ":m:" + s.now().UTC().Format("200601021504")
}
func (s *Shared) dayKey() string {
	return "credits:" + s.Name + ":d:" + s.now().UTC().Format("20060102")
}

func (s *Shared) counter(ctx context.Context, key string) int {
	body, _, _, found, err := s.KV.MarketCacheGet(ctx, key)
	if err != nil || !found {
		return 0
	}
	n, _ := strconv.Atoi(string(body))
	return n
}

// creditsAvailable: berapa kredit boleh dipakai sekarang (batas per menit dan jatah harian berjalan).
// -1 berarti tanpa batas (penyedia tanpa kuota kredit).
func (s *Shared) creditsAvailable(ctx context.Context) int {
	if s.MinuteCredits <= 0 && s.DailyCredits <= 0 {
		return -1
	}
	left := math.MaxInt
	if s.MinuteCredits > 0 {
		left = min(left, s.MinuteCredits-s.counter(ctx, s.minuteKey()))
	}
	if s.DailyCredits > 0 {
		now := s.now().UTC()
		elapsed := now.Sub(now.Truncate(24*time.Hour)).Hours() / 24
		allowed := min(int(float64(s.DailyCredits)*elapsed)+creditSlack, s.DailyCredits)
		left = min(left, allowed-s.counter(ctx, s.dayKey()))
	}
	return max(left, 0)
}

// spend mencatat kredit yang dipakai satu permintaan ke penyedia.
func (s *Shared) spend(ctx context.Context, n int) {
	if n <= 0 {
		return
	}
	if s.MinuteCredits > 0 {
		k := s.minuteKey()
		_ = s.KV.MarketCachePut(ctx, k, []byte(strconv.Itoa(s.counter(ctx, k)+n)), "")
	}
	if s.DailyCredits > 0 {
		k := s.dayKey()
		_ = s.KV.MarketCachePut(ctx, k, []byte(strconv.Itoa(s.counter(ctx, k)+n)), "")
	}
}

// quoteFreshFor memperpanjang umur cache harga saat pasar tutup: harga tidak berubah, kredit dihemat.
func (s *Shared) quoteFreshFor(q Quote, ttl time.Duration) time.Duration {
	if s.ClosedTTL > ttl && q.MarketOpen != nil && !*q.MarketOpen {
		return s.ClosedTTL
	}
	return ttl
}

// markLimited memulai jeda kuota dan mencatat alasan penolakan dari penyedia (tanpa kunci API)
// di baris jeda dan di log, supaya penyebab 429 terlihat di database dan log Vercel.
func (s *Shared) markLimited(ctx context.Context, err error) {
	reason := "429"
	var e *APIError
	if errors.As(err, &e) && e.Message != "" {
		reason = "429: " + e.Message
	}
	if len(reason) > 300 {
		reason = reason[:300]
	}
	_ = s.KV.MarketCachePut(ctx, s.cooldownKey(), nil, reason)
	slog.Warn("penyedia data pasar menolak (kuota)", "provider", s.Name, "reason", reason)
}

// ErrBusy: kuota per menit sedang habis dan belum ada data tersimpan.
var ErrBusy = errors.New("kuota data pasar per menit sedang habis")

func rateLimited(err error) bool {
	var e *APIError
	return errors.As(err, &e) && e.Code == 429
}

// ErrUnavailable dikembalikan untuk simbol yang tidak tersedia di paket penyedia.
var ErrUnavailable = errors.New("data simbol ini tidak tersedia di paket penyedia")

func (s *Shared) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// ttlFor: grafik intraday disegarkan cepat (data nyata ±1 menit) tanpa melampaui kuota,
// karena satu hasil dibagi semua pengunjung.
func (s *Shared) cooldownKey() string {
	if s.Name == "" {
		return "cooldown:provider"
	}
	return "cooldown:" + s.Name
}

func (s *Shared) quoteTTL() time.Duration {
	if s.FastTTL > 0 {
		return s.FastTTL
	}
	return s.QuoteTTL
}

func (s *Shared) ttlFor(interval string) time.Duration {
	if s.FastTTL > 0 && interval != "1day" && interval != "1week" && interval != "1month" {
		return s.FastTTL
	}
	switch interval {
	case "1min", "5min":
		return time.Minute
	case "15min", "30min":
		return 2 * time.Minute
	case "1h", "4h":
		return 5 * time.Minute
	default:
		return s.CandleTTL
	}
}

// load mengembalikan nilai cache bila masih segar; stale berisi nilai lama (bisa kedaluwarsa) bila ada.
func load[T any](ctx context.Context, s *Shared, key string, ttl time.Duration, adjust func(T, time.Duration) time.Duration, fetch func() (T, error)) (T, error) {
	var zero T
	body, errText, at, found, err := s.KV.MarketCacheGet(ctx, key)
	if err != nil {
		return fetch() // database bermasalah: langsung ke penyedia
	}
	age := s.now().Sub(at)
	if fresh(ctx) {
		age = ttl + s.ErrTTL // anggap kedaluwarsa: ambil langsung dari penyedia
	}
	if found && errText != "" && age < s.ErrTTL {
		return zero, ErrUnavailable
	}
	var stale *T
	if found && errText == "" && len(body) > 0 {
		var v T
		if json.Unmarshal(body, &v) == nil {
			if adjust != nil {
				ttl = adjust(v, ttl)
			}
			if age < ttl {
				return v, nil
			}
			stale = &v
		}
	}
	// Jeda global setelah kuota habis: jangan membakar kredit dengan permintaan yang pasti ditolak.
	if _, _, cAt, cFound, cErr := s.KV.MarketCacheGet(ctx, s.cooldownKey()); cErr == nil && cFound && s.now().Sub(cAt) < cooldown {
		if stale != nil {
			return *stale, nil
		}
		return zero, ErrBusy
	}
	// Jatah kredit (per menit & harian) habis: sajikan data terakhir, jangan memancing 429.
	if s.creditsAvailable(ctx) == 0 {
		if stale != nil {
			return *stale, nil
		}
		return zero, ErrBusy
	}
	start := time.Now()
	v, ferr := fetch()
	took := time.Since(start)
	if !rateLimited(ferr) {
		s.spend(ctx, 1)
	}
	defer func() {
		if rec, ok := s.KV.(Recorder); ok {
			rec.MarketFetched(ctx, key, s.Name, took, ferr == nil, rateLimited(ferr))
		}
	}()
	if ferr == nil {
		if b, err := json.Marshal(v); err == nil {
			_ = s.KV.MarketCachePut(ctx, key, b, "")
		}
		return v, nil
	}
	if Permanent(ferr) {
		_ = s.KV.MarketCachePut(ctx, key, nil, ferr.Error())
		return zero, ErrUnavailable
	}
	if rateLimited(ferr) {
		s.markLimited(ctx, ferr)
	}
	if stale != nil {
		return *stale, nil // kuota habis / gangguan: sajikan data terakhir
	}
	if rateLimited(ferr) {
		return zero, ErrBusy
	}
	return zero, ferr
}

func (s *Shared) Quote(ctx context.Context, ps string) (Quote, error) {
	if s.Skip != nil && s.Skip(ps) {
		return Quote{}, ErrUnavailable
	}
	ttl := s.quoteTTL()
	if s.saverOn(ctx, ps) && ttl < SaverTTL {
		ttl = SaverTTL
	}
	return load(ctx, s, "q:"+ps, ttl, s.quoteFreshFor, func() (Quote, error) { return s.P.Quote(ctx, ps) })
}

// Quotes mengisi dari cache dulu; sisanya satu batch HTTP ke penyedia (bila BatchQuoter).
func (s *Shared) Quotes(ctx context.Context, pss []string) (map[string]Quote, error) {
	out := make(map[string]Quote, len(pss))
	stale := map[string]Quote{}
	staleAt := map[string]time.Time{}
	var miss []string
	// Hindari satu SELECT per simbol (hingga 100 per permintaan).
	// Dedup sebelum membaca cache atau menghabiskan kredit penyedia.
	symbols := make([]string, 0, len(pss))
	keys := make([]string, 0, len(pss))
	seen := make(map[string]bool, len(pss))
	for _, ps := range pss {
		if ps == "" || seen[ps] || (s.Skip != nil && s.Skip(ps)) {
			continue
		}
		seen[ps] = true
		symbols = append(symbols, ps)
		keys = append(keys, "q:"+ps)
	}
	if len(symbols) == 0 {
		return out, nil
	}
	var cached map[string]CacheEntry
	var batchOK bool
	if bkv, ok := s.KV.(BatchKV); ok {
		var err error
		cached, err = bkv.MarketCacheGetMany(ctx, keys)
		batchOK = err == nil
	}
	for _, ps := range symbols {
		ttl := s.quoteTTL()
		if s.saverOn(ctx, ps) && ttl < SaverTTL {
			ttl = SaverTTL
		}
		key := "q:" + ps
		var (
			body    []byte
			errText string
			at      time.Time
			found   bool
			err     error
		)
		if batchOK {
			var row CacheEntry
			row, found = cached[key]
			body, errText, at = row.Body, row.Error, row.FetchedAt
		} else {
			// Pertahankan perilaku lama untuk KV yang belum mendukung batch atau saat batch gagal.
			body, errText, at, found, err = s.KV.MarketCacheGet(ctx, key)
		}
		if err == nil && found && errText == "" && len(body) > 0 {
			var q Quote
			if json.Unmarshal(body, &q) == nil {
				if s.now().Sub(at) < s.quoteFreshFor(q, ttl) && !fresh(ctx) {
					out[ps] = q
					continue
				}
				stale[ps] = q
				staleAt[ps] = at
			}
		}
		if err == nil && found && errText != "" && s.now().Sub(at) < s.ErrTTL {
			continue // negative cache
		}
		miss = append(miss, ps)
	}
	if len(miss) == 0 {
		return out, nil
	}
	useStale := func() {
		for ps, q := range stale {
			if _, ok := out[ps]; !ok {
				out[ps] = q
			}
		}
	}
	if _, _, cAt, cFound, cErr := s.KV.MarketCacheGet(ctx, s.cooldownKey()); cErr == nil && cFound && s.now().Sub(cAt) < cooldown {
		useStale()
		return out, nil
	}
	// Ambil sebanyak jatah kredit saat ini: simbol tanpa data dulu, lalu yang paling lama.
	// Sisanya memakai harga terakhir dan diambil pada permintaan berikutnya.
	if avail := s.creditsAvailable(ctx); avail >= 0 && len(miss) > avail {
		sort.SliceStable(miss, func(i, j int) bool {
			ai, iok := staleAt[miss[i]]
			aj, jok := staleAt[miss[j]]
			if iok != jok {
				return !iok
			}
			return ai.Before(aj)
		})
		miss = miss[:avail]
		if len(miss) == 0 {
			useStale()
			return out, nil
		}
	}
	fetched := map[string]Quote{}
	var ferr error
	start := time.Now()
	if bq, ok := s.P.(BatchQuoter); ok {
		fetched, ferr = bq.Quotes(ctx, miss)
	} else {
		fetched = make(map[string]Quote, len(miss))
		for _, ps := range miss {
			q, err := s.P.Quote(ctx, ps)
			if err != nil {
				ferr = err
				if Permanent(err) {
					_ = s.KV.MarketCachePut(ctx, "q:"+ps, nil, err.Error())
				}
				continue
			}
			fetched[ps] = q
		}
	}
	took := time.Since(start)
	if !rateLimited(ferr) {
		s.spend(ctx, len(miss))
	}
	if rec, ok := s.KV.(Recorder); ok {
		rec.MarketFetched(ctx, "q:batch:"+strconv.Itoa(len(miss)), s.Name, took, ferr == nil || len(fetched) > 0, rateLimited(ferr))
	}
	if rateLimited(ferr) {
		s.markLimited(ctx, ferr)
	}
	for ps, q := range fetched {
		if b, err := json.Marshal(q); err == nil {
			_ = s.KV.MarketCachePut(ctx, "q:"+ps, b, "")
		}
		out[ps] = q
	}
	// Simbol yang diminta batch tapi tidak kembali → harga terakhir tersimpan (bila ada).
	useStale()
	return out, nil
}

// saverOn: daftar simbol mode hemat dibaca dari database paling sering sekali per menit.
func (s *Shared) saverOn(ctx context.Context, ps string) bool {
	sv, ok := s.KV.(Saver)
	if !ok {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.saver == nil || s.now().Sub(s.saverAt) > time.Minute {
		if m, err := sv.SaverSymbols(ctx); err == nil {
			s.saver = m
		} else if s.saver == nil {
			s.saver = map[string]bool{}
		}
		s.saverAt = s.now()
	}
	return s.saver[ps]
}

func (s *Shared) Candles(ctx context.Context, ps, interval string, n int) ([]Candle, error) {
	if s.Skip != nil && s.Skip(ps) {
		return nil, ErrUnavailable
	}
	key := fmt.Sprintf("c:%s:%s:%d", ps, interval, n)
	return load(ctx, s, key, s.ttlFor(interval), nil, func() ([]Candle, error) { return s.P.Candles(ctx, ps, interval, n) })
}

// SkipList membuat fungsi Skip dari daftar dipisah koma: akhiran bursa (mis. "IDX" untuk "BBCA:IDX")
// atau simbol penyedia persis (mis. "JKSE").
func SkipList(list []string) func(string) bool {
	set := map[string]bool{}
	for _, x := range list {
		if x = strings.TrimSpace(x); x != "" {
			set[x] = true
		}
	}
	return func(ps string) bool {
		if set[ps] {
			return true
		}
		if i := strings.LastIndex(ps, ":"); i > 0 && set[ps[i+1:]] {
			return true
		}
		return false
	}
}

// Live menyusun penyedia data produksi: kripto dari Binance (real-time, tanpa kuota kredit),
// instrumen lain dari Twelve Data dengan cache bersama + cache memori per instance.
func Live(tdKey string, kv KV, quoteTTL, candleTTL, memTTL time.Duration, skip func(string) bool) Provider {
	td := &Shared{P: NewTwelveData(tdKey), KV: kv, QuoteTTL: quoteTTL, CandleTTL: candleTTL, ErrTTL: 24 * time.Hour, Skip: skip, Name: "twelvedata",
		MinuteCredits: 8, DailyCredits: 800, ClosedTTL: time.Hour}
	bn := &Shared{P: NewBinance(), KV: kv, QuoteTTL: 15 * time.Second, CandleTTL: 5 * time.Minute, ErrTTL: time.Hour, Name: "binance", FastTTL: 15 * time.Second}
	return Router{Crypto: bn, Default: NewCached(td, memTTL)}
}
