package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// Maintenance adalah mode pemeliharaan situs publik (kunci app_settings "maintenance").
// Web (middleware Next.js) membacanya lewat GET /v1/maintenance dan menampilkan halaman
// pemeliharaan selama Enabled dan waktu sekarang sebelum Until. Until kosong = sampai dimatikan.
type Maintenance struct {
	Enabled bool       `json:"enabled"`
	Until   *time.Time `json:"until"`
	Message string     `json:"message"`
}

// Active: aktif bila dinyalakan dan (tanpa batas waktu atau batasnya belum lewat).
func (m Maintenance) Active(now time.Time) bool {
	return m.Enabled && (m.Until == nil || now.Before(*m.Until))
}

func (s *Server) maintenanceState(r *http.Request) Maintenance {
	var m Maintenance
	if ok, err := s.Store.Setting(r.Context(), "maintenance", &m); err != nil || !ok {
		return Maintenance{}
	}
	return m
}

func maintenanceJSON(m Maintenance) map[string]any {
	return map[string]any{"active": m.Active(time.Now()), "enabled": m.Enabled, "until": m.Until, "message": m.Message, "now": time.Now().UTC()}
}

// GET /v1/maintenance — publik, dipakai middleware web (tanpa cache agar perubahan langsung berlaku).
func (s *Server) maintenance(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, 200, maintenanceJSON(s.maintenanceState(r)))
	return nil
}

// PUT /v1/admin/maintenance {enabled, until, message} — hanya pemegang izin rbac.manage.
func (s *Server) setMaintenance(w http.ResponseWriter, r *http.Request) error {
	if err := need(r, "rbac.manage"); err != nil {
		return err
	}
	var in Maintenance
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Message = strings.TrimSpace(in.Message)
	if len([]rune(in.Message)) > 280 {
		return httpx.BadRequest("Pesan maksimal 280 karakter.")
	}
	if in.Until != nil {
		u := in.Until.UTC()
		in.Until = &u
		if in.Enabled && !u.After(time.Now()) {
			return httpx.BadRequest("Waktu selesai harus di masa depan.")
		}
	}
	if err := s.Store.SetSetting(r.Context(), "maintenance", in, claims(r).Sub); err != nil {
		return err
	}
	s.audit(r, "settings.maintenance", "maintenance", map[string]any{"after": in})
	httpx.JSON(w, 200, maintenanceJSON(in))
	return nil
}
