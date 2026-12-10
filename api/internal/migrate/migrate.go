// Package migrate menerapkan migrasi SQL tertanam secara berurutan dan idempoten.
package migrate

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"sort"
	"strings"
	"sync"
	"time"
)

const lockID = 724_118_337 // advisory lock agar hanya satu instance yang bermigrasi

// ErrPrivilege menandai migrasi yang gagal karena role database tidak boleh
// mengubah skema (bukan pemilik tabel / tidak punya CREATE di schema).
var ErrPrivilege = errors.New("role database tidak punya izin DDL; isi MIGRATION_DATABASE_URL dengan koneksi pemilik skema (mis. role postgres)")

// Up menerapkan semua berkas *.up.sql yang belum tercatat di schema_migrations.
func Up(ctx context.Context, db *sql.DB, files fs.FS, log *slog.Logger) error {
	_, err := Apply(ctx, db, files, log, "")
	return err
}

// Apply sama dengan Up, tetapi mengembalikan versi yang baru diterapkan.
// Kunci dipakai per transaksi (pg_advisory_xact_lock) supaya tetap berlaku lewat
// pooler mode transaksi (Supavisor di Vercel), yang melepas kunci tingkat sesi.
// schema (opsional) dipasang sebagai search_path di setiap transaksi, mis. "app" di
// Supabase saat memakai koneksi pemilik yang search_path bawaannya public.
func Apply(ctx context.Context, db *sql.DB, files fs.FS, log *slog.Logger, schema string) ([]string, error) {
	conn, err := db.Conn(ctx)
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	if err := withLock(ctx, conn, schema, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`)
		return err
	}); err != nil {
		return nil, wrapPriv(err)
	}
	names, err := upFiles(files)
	if err != nil {
		return nil, err
	}
	var done []string
	for _, name := range names {
		version := strings.TrimSuffix(name, ".up.sql")
		body, err := fs.ReadFile(files, name)
		if err != nil {
			return done, err
		}
		applied := false
		if err := withLock(ctx, conn, schema, func(tx *sql.Tx) error {
			var exists bool
			if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = $1)`, version).Scan(&exists); err != nil {
				return err
			}
			if exists {
				return nil
			}
			if _, err := tx.ExecContext(ctx, string(body)); err != nil {
				return fmt.Errorf("migrasi %s: %w", name, wrapPriv(err))
			}
			if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, version); err != nil {
				return err
			}
			applied = true
			return nil
		}); err != nil {
			return done, err
		}
		if applied {
			done = append(done, version)
			log.Info("migrasi diterapkan", "version", version)
		}
	}
	return done, nil
}

// Status membandingkan berkas migrasi dengan isi schema_migrations (hanya baca).
func Status(ctx context.Context, db *sql.DB, files fs.FS, schema string) (applied, pending []string, err error) {
	names, err := upFiles(files)
	if err != nil {
		return nil, nil, err
	}
	have := map[string]bool{}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()
	if err := setPath(ctx, tx, schema); err != nil {
		return nil, nil, err
	}
	var reg sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT to_regclass('schema_migrations')::text`).Scan(&reg); err != nil {
		return nil, nil, err
	}
	if reg.Valid {
		rows, err := tx.QueryContext(ctx, `SELECT version FROM schema_migrations`)
		if err != nil {
			return nil, nil, err
		}
		for rows.Next() {
			var v string
			if err := rows.Scan(&v); err != nil {
				rows.Close()
				return nil, nil, err
			}
			have[v] = true
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, nil, err
		}
	}
	for _, n := range names {
		v := strings.TrimSuffix(n, ".up.sql")
		if have[v] {
			applied = append(applied, v)
		} else {
			pending = append(pending, v)
		}
	}
	return applied, pending, nil
}

func upFiles(files fs.FS) ([]string, error) {
	names, err := fs.Glob(files, "*.up.sql")
	if err != nil {
		return nil, err
	}
	sort.Strings(names)
	return names, nil
}

// wrapPriv menambahkan petunjuk bila PostgreSQL menolak karena hak akses
// (SQLSTATE 42501 insufficient_privilege / "must be owner of ...").
func wrapPriv(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	if strings.Contains(msg, "42501") || strings.Contains(msg, "must be owner") || strings.Contains(msg, "permission denied") {
		return fmt.Errorf("%w: %v", ErrPrivilege, err)
	}
	return err
}

// withLock menjalankan fn di dalam satu transaksi yang memegang advisory lock.
func withLock(ctx context.Context, conn *sql.Conn, schema string, fn func(*sql.Tx) error) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if err := setPath(ctx, tx, schema); err != nil {
		_ = tx.Rollback()
		return err
	}
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock($1)`, lockID); err != nil {
		_ = tx.Rollback()
		return err
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

// setPath memasang search_path hanya untuk transaksi ini (aman di pooler mode transaksi).
func setPath(ctx context.Context, tx *sql.Tx, schema string) error {
	if schema == "" {
		return nil
	}
	_, err := tx.ExecContext(ctx, `SELECT set_config('search_path', $1, true)`, schema)
	return err
}

// Result adalah hasil satu kali jalan migrasi (otomatis saat start atau manual dari admin).
type Result struct {
	At      time.Time `json:"at"`
	Trigger string    `json:"trigger"` // "startup" | "admin"
	Applied []string  `json:"applied"`
	Error   string    `json:"error,omitempty"`
}

// Runner menyimpan koneksi migrasi dan hasil terakhir, untuk dashboard admin.
// DB boleh berbeda dari koneksi API: di Supabase, role API (oceanpedia_api)
// sengaja tidak boleh DDL, jadi migrasi memakai MIGRATION_DATABASE_URL.
type Runner struct {
	DB       *sql.DB
	FS       fs.FS
	Log      *slog.Logger
	Schema   string // search_path migrasi (mis. "app"); kosong = bawaan role
	Separate bool   // true bila memakai MIGRATION_DATABASE_URL tersendiri

	mu   sync.Mutex
	last *Result
}

// Run menerapkan migrasi dan mencatat hasilnya.
func (r *Runner) Run(ctx context.Context, trigger string) Result {
	r.mu.Lock()
	defer r.mu.Unlock()
	res := Result{At: time.Now().UTC(), Trigger: trigger, Applied: []string{}}
	// Tanpa koneksi pemilik (MIGRATION_DATABASE_URL), role API tidak boleh DDL: cek dulu (hanya baca)
	// dan lewati bila tidak ada migrasi tertunda, agar tidak ada galat izin di setiap cold start.
	if !r.Separate {
		if _, pending, serr := Status(ctx, r.DB, r.FS, r.Schema); serr == nil && len(pending) == 0 {
			r.last = &res
			return res
		}
	}
	done, err := Apply(ctx, r.DB, r.FS, r.Log, r.Schema)
	if done != nil {
		res.Applied = done
	}
	if err != nil {
		res.Error = err.Error()
		r.Log.Error("migrasi gagal", "trigger", trigger, "err", err)
	}
	r.last = &res
	return res
}

// Last mengembalikan hasil jalan terakhir (nil bila belum pernah).
func (r *Runner) Last() *Result {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.last == nil {
		return nil
	}
	c := *r.last
	return &c
}

// Status membaca daftar migrasi yang sudah & belum diterapkan.
func (r *Runner) Status(ctx context.Context) (applied, pending []string, err error) {
	return Status(ctx, r.DB, r.FS, r.Schema)
}
