package store

import (
	"context"
	"database/sql"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// APIKey adalah kunci API berita publik milik pengguna/bisnis (teks kunci tidak pernah disimpan).
type APIKey struct {
	ID            string     `json:"id"`
	UserID        *string    `json:"user_id,omitempty"`
	OwnerEmail    string     `json:"owner_email,omitempty"`
	OwnerName     string     `json:"owner_name,omitempty"`
	Name          string     `json:"name"`
	Company       string     `json:"company"`
	Website       string     `json:"website"`
	Prefix        string     `json:"prefix"`
	RateLimit     int        `json:"rate_limit"`
	DailyQuota    int        `json:"daily_quota"`
	CreatedAt     time.Time  `json:"created_at"`
	LastUsedAt    *time.Time `json:"last_used_at"`
	RevokedAt     *time.Time `json:"revoked_at"`
	RequestsToday int64      `json:"requests_today"`
	Requests30d   int64      `json:"requests_30d"`
}

// APIKeyInput untuk membuat kunci baru.
type APIKeyInput struct {
	UserID     *string
	Name       string
	Company    string
	Website    string
	Prefix     string
	Hash       []byte
	RateLimit  int
	DailyQuota int
	CreatedBy  string
}

// APIKeyStats ringkasan pemakaian untuk panel admin.
type APIKeyStats struct {
	ActiveKeys    int   `json:"active_keys"`
	RequestsToday int64 `json:"requests_today"`
	Requests30d   int64 `json:"requests_30d"`
}

const apiKeyCols = `k.id, k.user_id, coalesce(u.email, ''), coalesce(u.full_name, ''), k.name, k.company, k.website, k.prefix,
  k.rate_limit, k.daily_quota, k.created_at, k.last_used_at, k.revoked_at,
  coalesce((SELECT count FROM api_key_usage x WHERE x.key_id = k.id AND x.kind = 'd' AND x.bucket = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'), 0)::int8,
  coalesce((SELECT sum(count) FROM api_key_usage x WHERE x.key_id = k.id AND x.kind = 'd' AND x.bucket > now() - interval '30 days'), 0)::int8`

const apiKeyFrom = ` FROM api_keys k LEFT JOIN users u ON u.id = k.user_id`

func scanAPIKey(s scanner) (APIKey, error) {
	var k APIKey
	var uid sql.NullString
	err := s.Scan(&k.ID, &uid, &k.OwnerEmail, &k.OwnerName, &k.Name, &k.Company, &k.Website, &k.Prefix,
		&k.RateLimit, &k.DailyQuota, &k.CreatedAt, &k.LastUsedAt, &k.RevokedAt, &k.RequestsToday, &k.Requests30d)
	if uid.Valid {
		k.UserID = &uid.String
	}
	return k, err
}

func (p *PG) apiKeys(ctx context.Context, q string, args ...any) ([]APIKey, error) {
	rows, err := p.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []APIKey{}
	for rows.Next() {
		k, err := scanAPIKey(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

func (p *PG) CreateAPIKey(ctx context.Context, in APIKeyInput) (APIKey, error) {
	var id string
	var by any
	if in.CreatedBy != "" {
		by = in.CreatedBy
	}
	err := p.DB.QueryRowContext(ctx, `INSERT INTO api_keys (user_id, name, company, website, prefix, key_hash, rate_limit, daily_quota, created_by)
VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::uuid) RETURNING id`,
		in.UserID, in.Name, in.Company, in.Website, in.Prefix, in.Hash, in.RateLimit, in.DailyQuota, by).Scan(&id)
	if err != nil {
		return APIKey{}, err
	}
	return p.APIKeyByID(ctx, id)
}

func (p *PG) APIKeyByID(ctx context.Context, id string) (APIKey, error) {
	k, err := scanAPIKey(p.DB.QueryRowContext(ctx, `SELECT `+apiKeyCols+apiKeyFrom+` WHERE k.id = $1::uuid`, id))
	return k, notFound(err)
}

// APIKeysByUser: kunci milik satu pengguna (aktif lebih dulu).
func (p *PG) APIKeysByUser(ctx context.Context, userID string) ([]APIKey, error) {
	return p.apiKeys(ctx, `SELECT `+apiKeyCols+apiKeyFrom+` WHERE k.user_id = $1::uuid ORDER BY (k.revoked_at IS NULL) DESC, k.created_at DESC LIMIT 50`, userID)
}

// AllAPIKeys: semua kunci untuk panel admin (cari nama, perusahaan, email, atau awalan kunci).
func (p *PG) AllAPIKeys(ctx context.Context, q string, limit int) ([]APIKey, error) {
	return p.apiKeys(ctx, `SELECT `+apiKeyCols+apiKeyFrom+`
WHERE $1 = '' OR k.name ILIKE '%' || $1 || '%' OR k.company ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%' OR k.prefix ILIKE $1 || '%'
ORDER BY (k.revoked_at IS NULL) DESC, k.last_used_at DESC NULLS LAST, k.created_at DESC LIMIT $2`, q, limit)
}

func (p *PG) APIKeyStats(ctx context.Context) (APIKeyStats, error) {
	var s APIKeyStats
	err := p.DB.QueryRowContext(ctx, `SELECT
  (SELECT count(*) FROM api_keys WHERE revoked_at IS NULL)::int,
  coalesce((SELECT sum(count) FROM api_key_usage WHERE kind = 'd' AND bucket = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'), 0)::int8,
  coalesce((SELECT sum(count) FROM api_key_usage WHERE kind = 'd' AND bucket > now() - interval '30 days'), 0)::int8`).Scan(&s.ActiveKeys, &s.RequestsToday, &s.Requests30d)
	return s, err
}

// ActiveAPIKeyCount: jumlah kunci aktif milik pengguna (batas pembuatan sendiri).
func (p *PG) ActiveAPIKeyCount(ctx context.Context, userID string) (int, error) {
	var n int
	err := p.DB.QueryRowContext(ctx, `SELECT count(*) FROM api_keys WHERE user_id = $1::uuid AND revoked_at IS NULL`, userID).Scan(&n)
	return n, err
}

// RevokeAPIKey mencabut kunci. userID kosong = siapa pun (admin).
func (p *PG) RevokeAPIKey(ctx context.Context, id, userID string) error {
	res, err := p.DB.ExecContext(ctx, `UPDATE api_keys SET revoked_at = coalesce(revoked_at, now())
WHERE id = $1::uuid AND ($2 = '' OR user_id = nullif($2, '')::uuid)`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return httpx.ErrNotFound
	}
	return nil
}

func (p *PG) UpdateAPIKeyLimits(ctx context.Context, id string, rate, daily int) error {
	res, err := p.DB.ExecContext(ctx, `UPDATE api_keys SET rate_limit = $2, daily_quota = $3 WHERE id = $1::uuid`, id, rate, daily)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return httpx.ErrNotFound
	}
	return nil
}

// APIKeyByHash mencari kunci aktif dari hash SHA-256 teks kunci.
func (p *PG) APIKeyByHash(ctx context.Context, hash []byte) (APIKey, error) {
	var k APIKey
	var uid sql.NullString
	err := p.DB.QueryRowContext(ctx, `SELECT id, user_id, name, prefix, rate_limit, daily_quota, last_used_at FROM api_keys
WHERE key_hash = $1 AND revoked_at IS NULL`, hash).Scan(&k.ID, &uid, &k.Name, &k.Prefix, &k.RateLimit, &k.DailyQuota, &k.LastUsedAt)
	if uid.Valid {
		k.UserID = &uid.String
	}
	return k, notFound(err)
}

// CountAPIKeyUse menambah penghitung menit & hari (UTC) dan mengembalikan nilainya setelah ditambah.
func (p *PG) CountAPIKeyUse(ctx context.Context, keyID string, now time.Time) (minute, day int, err error) {
	now = now.UTC()
	m := now.Truncate(time.Minute)
	d := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	rows, err := p.DB.QueryContext(ctx, `INSERT INTO api_key_usage (key_id, kind, bucket, count)
VALUES ($1::uuid, 'm', $2, 1), ($1::uuid, 'd', $3, 1)
ON CONFLICT (key_id, kind, bucket) DO UPDATE SET count = api_key_usage.count + 1
RETURNING kind, count`, keyID, m, d)
	if err != nil {
		return 0, 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var kind string
		var n int
		if err := rows.Scan(&kind, &n); err != nil {
			return 0, 0, err
		}
		if kind == "m" {
			minute = n
		} else {
			day = n
		}
	}
	return minute, day, rows.Err()
}

// TouchAPIKey mencatat waktu pakai terakhir dan (sesekali) membersihkan bucket menit lama.
func (p *PG) TouchAPIKey(ctx context.Context, keyID string, cleanup bool) error {
	if _, err := p.DB.ExecContext(ctx, `UPDATE api_keys SET last_used_at = now() WHERE id = $1::uuid`, keyID); err != nil {
		return err
	}
	if cleanup {
		_, err := p.DB.ExecContext(ctx, `DELETE FROM api_key_usage WHERE (kind = 'm' AND bucket < now() - interval '1 day') OR (kind = 'd' AND bucket < now() - interval '400 days')`)
		return err
	}
	return nil
}
