package api

import (
	"context"
	"net/http"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

func canMigrate(r *http.Request) error {
	if can(r, "rbac.manage") {
		return nil
	}
	return httpx.Forbidden("Hanya admin yang boleh melihat atau menjalankan migrasi database.")
}

// migrationBody adalah isi respons status migrasi untuk /admin/kondisi.
func (s *Server) migrationBody(ctx context.Context) map[string]any {
	m := s.Migrations
	out := map[string]any{"configured": m != nil}
	if m == nil {
		return out
	}
	out["separate_connection"] = m.Separate
	out["schema"] = m.Schema
	out["last_run"] = m.Last()
	applied, pending, err := m.Status(ctx)
	if err != nil {
		out["error"] = err.Error()
		return out
	}
	if pending == nil {
		pending = []string{}
	}
	out["applied_count"] = len(applied)
	out["pending"] = pending
	if len(applied) > 0 {
		out["latest"] = applied[len(applied)-1]
	}
	return out
}

// GET /v1/admin/migrations — versi terakhir, migrasi tertunda, dan hasil jalan terakhir.
func (s *Server) adminMigrations(w http.ResponseWriter, r *http.Request) error {
	if err := canMigrate(r); err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.JSON(w, 200, s.migrationBody(r.Context()))
	return nil
}

// POST /v1/admin/migrations/run — terapkan migrasi tertunda dari Vercel (tanpa laptop).
// Idempoten: migrasi yang sudah tercatat dilewati; advisory lock mencegah jalan ganda.
func (s *Server) runMigrations(w http.ResponseWriter, r *http.Request) error {
	if err := canMigrate(r); err != nil {
		return err
	}
	if s.Migrations == nil {
		return httpx.Conflict("Migrasi belum dikonfigurasi di server ini.")
	}
	ctx, cancel := context.WithTimeout(r.Context(), 50*time.Second)
	defer cancel()
	res := s.Migrations.Run(ctx, "admin")
	s.audit(r, "system.migrate", "", map[string]any{"applied": res.Applied, "error": res.Error})
	body := s.migrationBody(r.Context())
	body["result"] = res
	status := 200
	if res.Error != "" {
		status = 500
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.JSON(w, status, body)
	return nil
}
