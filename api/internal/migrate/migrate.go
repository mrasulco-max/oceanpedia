// Package migrate menerapkan migrasi SQL tertanam secara berurutan dan idempoten.
package migrate

import (
	"context"
	"database/sql"
	"fmt"
	"io/fs"
	"log/slog"
	"sort"
	"strings"
)

const lockID = 724_118_337 // advisory lock agar hanya satu instance yang bermigrasi

// Up menerapkan semua berkas *.up.sql yang belum tercatat di schema_migrations.
// Kunci dipakai per transaksi (pg_advisory_xact_lock) supaya tetap berlaku lewat
// pooler mode transaksi (Supavisor di Vercel), yang melepas kunci tingkat sesi.
func Up(ctx context.Context, db *sql.DB, files fs.FS, log *slog.Logger) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	if err := withLock(ctx, conn, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`)
		return err
	}); err != nil {
		return err
	}
	names, err := fs.Glob(files, "*.up.sql")
	if err != nil {
		return err
	}
	sort.Strings(names)
	for _, name := range names {
		version := strings.TrimSuffix(name, ".up.sql")
		body, err := fs.ReadFile(files, name)
		if err != nil {
			return err
		}
		applied := false
		if err := withLock(ctx, conn, func(tx *sql.Tx) error {
			var exists bool
			if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = $1)`, version).Scan(&exists); err != nil {
				return err
			}
			if exists {
				return nil
			}
			if _, err := tx.ExecContext(ctx, string(body)); err != nil {
				return fmt.Errorf("migrasi %s: %w", name, err)
			}
			if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, version); err != nil {
				return err
			}
			applied = true
			return nil
		}); err != nil {
			return err
		}
		if applied {
			log.Info("migrasi diterapkan", "version", version)
		}
	}
	return nil
}

// withLock menjalankan fn di dalam satu transaksi yang memegang advisory lock.
func withLock(ctx context.Context, conn *sql.Conn, fn func(*sql.Tx) error) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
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
