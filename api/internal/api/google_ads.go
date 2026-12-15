package api

import (
	"net/http"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// GoogleAds adalah sakelar iklan Google AdSense di situs (kunci app_settings "google_ads").
// ID penerbit & ID unit iklan tetap di variabel lingkungan web (NEXT_PUBLIC_ADSENSE_*);
// sakelar ini hanya menyalakan/mematikan tanpa deploy. Belum pernah disimpan = menyala.
type GoogleAds struct {
	Enabled bool `json:"enabled"`
}

func (s *Server) googleAdsState(r *http.Request) GoogleAds {
	g := GoogleAds{Enabled: true}
	if ok, err := s.Store.Setting(r.Context(), "google_ads", &g); err != nil || !ok {
		return GoogleAds{Enabled: true}
	}
	return g
}

// GET /v1/ads/google — publik, dibaca web (cache 60 dtk, dibersihkan saat admin mengubah).
func (s *Server) googleAds(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "public, max-age=30")
	httpx.JSON(w, 200, s.googleAdsState(r))
	return nil
}

// GET /v1/admin/google-ads — status sakelar untuk kartu admin.
func (s *Server) adminGoogleAds(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "ads.manage"); err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, s.googleAdsState(r))
	return nil
}

// PUT /v1/admin/google-ads {enabled} — hanya pemegang izin ads.manage.
func (s *Server) setGoogleAds(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "ads.manage"); err != nil {
		return err
	}
	var in GoogleAds
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := s.Store.SetSetting(r.Context(), "google_ads", in, claims(r).Sub); err != nil {
		return err
	}
	s.audit(r, "settings.google_ads", "google_ads", map[string]any{"after": in})
	httpx.JSON(w, 200, in)
	return nil
}
