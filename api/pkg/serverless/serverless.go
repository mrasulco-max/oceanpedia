// Package serverless merakit API untuk lingkungan serverless (Vercel Functions).
// Paket ini publik (bukan internal) agar bisa diimpor oleh entrypoint Vercel,
// yang dikompilasi builder Vercel di luar pohon modul.
package serverless

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"os"
	"sync"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/mrasulco-max/oceanpedia/api/internal/ai"
	"github.com/mrasulco-max/oceanpedia/api/internal/api"
	"github.com/mrasulco-max/oceanpedia/api/internal/calendar"
	"github.com/mrasulco-max/oceanpedia/api/internal/config"
	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/market"
	"github.com/mrasulco-max/oceanpedia/api/internal/migrate"
	"github.com/mrasulco-max/oceanpedia/api/internal/otp"
	"github.com/mrasulco-max/oceanpedia/api/internal/pay"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
	"github.com/mrasulco-max/oceanpedia/api/migrations"
)

var (
	once    sync.Once
	h       http.Handler
	initErr error
)

func build() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.Load()
	if err != nil {
		initErr = err
		return
	}
	db, err := sql.Open("pgx", cfg.DatabaseURL)
	if err != nil {
		initErr = err
		return
	}
	// Fungsi serverless: pool kecil, koneksi lewat Supavisor (transaction mode).
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxIdleTime(30 * time.Second)
	// Vercel tidak menjalankan cmd/api, jadi migrasi harus jalan di sini.
	// Gagal migrasi tidak mematikan seluruh API (instance tetap layani request);
	// tabel kritis seperti journal_balances juga dijamin di store saat dipakai.
	if cfg.RunMigrations {
		mctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
		if err := migrate.Up(mctx, db, migrations.FS, log); err != nil {
			log.Error("migrasi otomatis gagal", "err", err)
		}
		cancel()
	}
	pg := &store.PG{DB: db}
	var p market.Provider = market.Sample{}
	if cfg.TwelveDataKey != "" {
		p = market.Live(cfg.TwelveDataKey, pg, cfg.QuoteTTL, cfg.CandleTTL, cfg.MarketCacheTTL, market.SkipList(cfg.MarketSkip))
	}
	srv := &api.Server{Store: pg, Market: p, AI: &ai.Service{G: ai.NewGemini(cfg.GeminiKey, cfg.GeminiModels), KV: pg}, Cfg: cfg, Log: log}
	if c := calendar.NewSource(cfg.XoomarAPIKey, cfg.XoomarCalendar, cfg.TradingViewCalendarSource, cfg.TradingViewAPIKey, cfg.TradingViewAPIBase); c != nil {
		srv.Calendar = &calendar.Syncer{
			Client:  c,
			Store:   pg,
			KV:      pg,
			TTL:     cfg.TradingViewCalendarTTL,
			Markets: cfg.TradingViewCalendarMarkets,
			Log:     log,
		}
	}
	srv.Pay = &pay.Midtrans{ServerKey: cfg.MidtransServerKey, Production: cfg.MidtransProduction, NotifyURL: cfg.APIPublicURL + "/v1/billing/midtrans/notify"}
	srv.Doku = &pay.Doku{ClientID: cfg.DokuClientID, SecretKey: cfg.DokuSecretKey, Production: cfg.DokuProduction}
	if cfg.BirdKey != "" {
		srv.OTP = otp.NewBird(cfg.BirdKey, cfg.BirdURL)
	}
	// Kode huruf+angka dari domain sendiri; Bird Verify (angka) jadi cadangan bila email gagal terkirim.
	if cfg.BirdEmailKey != "" && cfg.OTPEmailFrom != "" {
		srv.OTP = &otp.Email{Store: &store.PG{DB: db}, Key: cfg.BirdEmailKey, BaseURL: cfg.BirdURL, From: cfg.OTPEmailFrom, Pepper: cfg.JWTSecret, Fallback: srv.OTP}
		srv.Mail = srv.OTP.(*otp.Email)
	}
	h = srv.Handler()
}

// ServeHTTP menangani satu request; inisialisasi dilakukan sekali (lazy) per instance.
func ServeHTTP(w http.ResponseWriter, r *http.Request) {
	once.Do(build)
	if initErr != nil {
		slog.Error("init gagal", "err", initErr)
		httpx.Error(w, r, &httpx.Problem{Type: "about:blank", Title: "Layanan belum siap", Status: 503})
		return
	}
	h.ServeHTTP(w, r)
}
