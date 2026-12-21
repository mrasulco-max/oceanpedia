package api

import (
	"context"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/newsbot"
)

// StartNewsBotScheduler menjalankan bot berita otomatis di dalam proses API, tiap `every`.
// Dipakai saat API berjalan sebagai server biasa (mis. VM Oracle Cloud), pengganti pemanggil
// eksternal (Supabase pg_cron → POST /v1/internal/newsbot/run). Aman berjalan bersamaan dengan
// pemanggil lain: Bot.Run memakai kunci di database dan target per jam, jadi tidak menulis dobel.
// Berhenti saat ctx dibatalkan.
func (s *Server) StartNewsBotScheduler(ctx context.Context, every time.Duration) {
	if every <= 0 {
		return
	}
	if every < time.Minute {
		every = time.Minute
	}
	go func() {
		// Jeda awal kecil agar tidak berebut dengan start-up lain.
		t := time.NewTimer(30 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
			s.runNewsBotOnce(ctx)
			t.Reset(every)
		}
	}()
	s.Log.Info("penjadwal berita otomatis aktif (dalam proses)", "interval", every.String())
}

func (s *Server) runNewsBotOnce(ctx context.Context) {
	if s.Now == nil {
		s.Now = time.Now
	}
	st, err := s.newsStore()
	if err != nil {
		s.Log.Warn("penjadwal berita: penyimpanan tidak tersedia", "err", err)
		return
	}
	bot, err := s.newsBot(st)
	if err != nil {
		s.Log.Warn("penjadwal berita: bot tidak bisa disusun", "err", err)
		return
	}
	// Di VM tidak ada batas 60 detik Vercel, tapi tetap dibatasi di bawah masa kunci (2 menit).
	rctx, cancel := context.WithTimeout(ctx, 100*time.Second)
	defer cancel()
	res := bot.Run(rctx, newsbot.Options{Trigger: "cron"})
	s.Log.Info("penjadwal berita selesai", "outcome", res.Outcome, "detail", res.Detail, "slug", res.Slug, "ms", res.DurationMS)
}
