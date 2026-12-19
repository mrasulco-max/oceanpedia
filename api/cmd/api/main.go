// Command api menjalankan REST API OceanPedia.
//
//	api            jalankan server (default)
//	api migrate    terapkan migrasi lalu keluar
package main

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/ai"
	"github.com/mrasulco-max/oceanpedia/api/internal/api"
	"github.com/mrasulco-max/oceanpedia/api/internal/calendar"
	"github.com/mrasulco-max/oceanpedia/api/internal/config"
	"github.com/mrasulco-max/oceanpedia/api/internal/market"
	"github.com/mrasulco-max/oceanpedia/api/internal/migrate"
	"github.com/mrasulco-max/oceanpedia/api/internal/otp"
	"github.com/mrasulco-max/oceanpedia/api/internal/pay"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
	"github.com/mrasulco-max/oceanpedia/api/migrations"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(log)
	if err := run(log); err != nil {
		log.Error("berhenti", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := sql.Open(driverName, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer db.Close()
	db.SetMaxOpenConns(20)
	db.SetMaxIdleConns(10)
	db.SetConnMaxLifetime(30 * time.Minute)
	pctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := db.PingContext(pctx); err != nil {
		return err
	}

	runner := &migrate.Runner{DB: db, FS: migrations.FS, Log: log, Schema: cfg.MigrationSchema}
	if cfg.MigrationDatabaseURL != "" {
		mdb, err := sql.Open(driverName, cfg.MigrationDatabaseURL)
		if err != nil {
			return err
		}
		defer mdb.Close()
		mdb.SetMaxOpenConns(1)
		runner.DB, runner.Separate = mdb, true
	}
	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		if res := runner.Run(ctx, "cli"); res.Error != "" {
			return errors.New(res.Error)
		}
		return nil
	}
	if cfg.RunMigrations {
		if res := runner.Run(ctx, "startup"); res.Error != "" {
			return errors.New(res.Error)
		}
	}

	pg := &store.PG{DB: db}
	var provider market.Provider = market.Sample{}
	if cfg.TwelveDataKey != "" {
		provider = market.Live(cfg.TwelveDataKey, pg, cfg.QuoteTTL, cfg.CandleTTL, cfg.MarketCacheTTL, market.SkipList(cfg.MarketSkip))
	} else {
		log.Warn("TWELVEDATA_API_KEY kosong: memakai data pasar contoh")
	}
	srv := &api.Server{Store: pg, Market: provider, AI: &ai.Service{G: ai.NewGemini(cfg.GeminiKey, cfg.GeminiModels), C: ai.NewClaude(cfg.ClaudeKey, cfg.ClaudeModels), KV: pg}, Cfg: cfg, Log: log, Migrations: runner}
	if c := calendar.NewSource(cfg.XoomarAPIKey, cfg.XoomarCalendar, cfg.TradingViewCalendarSource, cfg.TradingViewAPIKey, cfg.TradingViewAPIBase); c != nil {
		srv.Calendar = &calendar.Syncer{
			Client:  c,
			Store:   pg,
			KV:      pg,
			TTL:     cfg.TradingViewCalendarTTL,
			Markets: cfg.TradingViewCalendarMarkets,
			Log:     log,
		}
		log.Info("kalender ekonomi aktif", "mode", c.Mode())
	} else {
		log.Warn("kalender ekonomi nonaktif: memakai data seed lokal", "xoomar", cfg.XoomarCalendar, "tv_source", cfg.TradingViewCalendarSource)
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
	} else if srv.OTP == nil && cfg.Env == "development" {
		srv.OTP = otp.Dev{}
		log.Warn("BIRD_API_KEY kosong: OTP pengembangan aktif (kode 000000)")
	}

	// Penjadwal berita otomatis dalam proses (server VM); kosong = mati (Vercel/pg_cron tetap bisa memanggil endpoint).
	if v := os.Getenv("NEWSBOT_INTERVAL"); v != "" {
		every, err := time.ParseDuration(v)
		if err != nil {
			log.Warn("NEWSBOT_INTERVAL tidak valid, penjadwal dalam proses mati", "value", v, "err", err)
		} else {
			srv.StartNewsBotScheduler(ctx, every)
		}
	}

	hs := &http.Server{
		Addr:              cfg.Addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       90 * time.Second,
		MaxHeaderBytes:    1 << 16,
	}
	errc := make(chan error, 1)
	go func() {
		log.Info("API berjalan", "addr", cfg.Addr, "env", cfg.Env)
		if err := hs.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errc <- err
		}
		close(errc)
	}()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	log.Info("menghentikan server…")
	sctx, scancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer scancel()
	return hs.Shutdown(sctx)
}
