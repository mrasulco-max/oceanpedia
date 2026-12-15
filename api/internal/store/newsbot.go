package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// NewsSource adalah atribusi sumber berita.
type NewsSource struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

// NewsBotRecord: satu bahan berita yang sudah diproses bot (terbit/ditolak/dilewati).
type NewsBotRecord struct {
	SourceURL   string
	SourceName  string
	SourceTitle string
	Category    string
	Status      string // published | review | rejected | duplicate | skipped
	Reason      string
	ArticleID   string
	Model       string
	TokensIn    int
	TokensOut   int
}

// NewsBotPublication: artikel AI yang siap disimpan.
type NewsBotPublication struct {
	Title       string
	Excerpt     string
	Body        string
	CoverURL    *string
	Category    string
	Status      string // published | review
	Symbols     []string
	Sources     []NewsSource
	Reading     int
	SlugBase    string
	PublishedAt time.Time
	Record      NewsBotRecord
}

// NewsBotRun: log satu jalan penjadwal.
type NewsBotRun struct {
	ID         int64     `json:"id"`
	StartedAt  time.Time `json:"started_at"`
	DurationMS int       `json:"duration_ms"`
	Trigger    string    `json:"trigger"`
	Outcome    string    `json:"outcome"`
	Category   string    `json:"category"`
	Detail     string    `json:"detail"`
}

// NewsBotItem: baris bahan berita untuk panel admin.
type NewsBotItem struct {
	ID          string     `json:"id"`
	SourceURL   string     `json:"source_url"`
	SourceName  string     `json:"source_name"`
	SourceTitle string     `json:"source_title"`
	Category    string     `json:"category"`
	Status      string     `json:"status"`
	Reason      string     `json:"reason"`
	ArticleID   *string    `json:"article_id"`
	ArticleSlug *string    `json:"article_slug"`
	Title       *string    `json:"title"`
	Published   *time.Time `json:"published_at"`
	Model       string     `json:"model"`
	TokensIn    int        `json:"tokens_in"`
	TokensOut   int        `json:"tokens_out"`
	CreatedAt   time.Time  `json:"created_at"`
}

// NewsBotStats: ringkasan untuk panel admin.
type NewsBotStats struct {
	LastHour   int            `json:"last_hour"`
	Last24h    int            `json:"last_24h"`
	Rejected24 int            `json:"rejected_24h"`
	ByCategory map[string]int `json:"by_category_24h"`
	TokensIn   int            `json:"tokens_in_24h"`
	TokensOut  int            `json:"tokens_out_24h"`
}

// NewsBotLock: kunci sederhana di app_settings agar dua jalan tidak berlangsung bersamaan.
func (p *PG) NewsBotLock(ctx context.Context, ttl time.Duration) (bool, error) {
	var k string
	err := p.DB.QueryRowContext(ctx, `INSERT INTO app_settings (key, value, updated_at)
VALUES ('newsbot_lock', jsonb_build_object('until', now() + make_interval(secs => $1)), now())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
WHERE (app_settings.value->>'until')::timestamptz < now()
RETURNING key`, ttl.Seconds()).Scan(&k)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (p *PG) NewsBotUnlock(ctx context.Context) error {
	_, err := p.DB.ExecContext(ctx, `UPDATE app_settings SET value = jsonb_build_object('until', now()), updated_at = now() WHERE key = 'newsbot_lock'`)
	return err
}

// NewsBotCounts: jumlah berita bot (terbit/tinjau) per kategori sejak waktu tertentu.
func (p *PG) NewsBotCounts(ctx context.Context, since time.Time) (map[string]int, error) {
	rows, err := p.DB.QueryContext(ctx, `SELECT category, count(*) FROM newsbot_items
WHERE status IN ('published', 'review') AND created_at >= $1 GROUP BY category`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var c string
		var n int
		if err := rows.Scan(&c, &n); err != nil {
			return nil, err
		}
		out[c] = n
	}
	return out, rows.Err()
}

// NewsBotLast: waktu percobaan bot terakhir per kategori (apa pun hasilnya), agar kategori bergiliran
// dan satu kategori yang bahannya sering ditolak tidak terus dicoba.
func (p *PG) NewsBotLast(ctx context.Context) (map[string]time.Time, error) {
	rows, err := p.DB.QueryContext(ctx, `SELECT category, max(created_at) FROM newsbot_items
WHERE created_at > now() - interval '7 days' GROUP BY category`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]time.Time{}
	for rows.Next() {
		var c string
		var t time.Time
		if err := rows.Scan(&c, &t); err != nil {
			return nil, err
		}
		out[c] = t
	}
	return out, rows.Err()
}

// NewsBotSeen: URL sumber yang sudah pernah diproses.
func (p *PG) NewsBotSeen(ctx context.Context, urls []string) (map[string]bool, error) {
	out := map[string]bool{}
	if len(urls) == 0 {
		return out, nil
	}
	rows, err := p.DB.QueryContext(ctx, `SELECT source_url FROM newsbot_items WHERE source_url = ANY($1::text[])`, pgTextArray(urls))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var u string
		if err := rows.Scan(&u); err != nil {
			return nil, err
		}
		out[u] = true
	}
	return out, rows.Err()
}

// NewsBotSourceTitles: judul sumber yang sudah terbit/ditinjau (cek kemiripan antar-media).
func (p *PG) NewsBotSourceTitles(ctx context.Context, since time.Time) ([]string, error) {
	return p.strings(ctx, `SELECT source_title FROM newsbot_items WHERE status IN ('published', 'review') AND created_at >= $1 ORDER BY created_at DESC LIMIT 200`, since)
}

// NewsBotRecentTitles: judul artikel terbaru di kategori (semua penulis) untuk cek duplikat oleh AI.
func (p *PG) NewsBotRecentTitles(ctx context.Context, category string, since time.Time, limit int) ([]string, error) {
	return p.strings(ctx, `SELECT a.title FROM articles a JOIN categories c ON c.id = a.category_id
WHERE c.slug = $1 AND a.status IN ('published', 'review', 'scheduled') AND coalesce(a.published_at, a.created_at) >= $2
ORDER BY coalesce(a.published_at, a.created_at) DESC LIMIT $3`, category, since, limit)
}

func (p *PG) strings(ctx context.Context, q string, args ...any) ([]string, error) {
	rows, err := p.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

const qNewsBotRecord = `INSERT INTO newsbot_items (source_url, source_name, source_title, category, status, reason, article_id, model, tokens_in, tokens_out)
VALUES ($1, $2, $3, $4, $5, $6, nullif($7, '')::uuid, $8, $9, $10)
ON CONFLICT (source_url) DO NOTHING`

type execer interface {
	ExecContext(ctx context.Context, q string, args ...any) (sql.Result, error)
}

func newsBotRecord(ctx context.Context, db execer, r NewsBotRecord) error {
	_, err := db.ExecContext(ctx, qNewsBotRecord, r.SourceURL, r.SourceName, r.SourceTitle, r.Category, r.Status, r.Reason, r.ArticleID, r.Model, r.TokensIn, r.TokensOut)
	return err
}

func (p *PG) NewsBotRecord(ctx context.Context, r NewsBotRecord) error {
	return newsBotRecord(ctx, p.DB, r)
}

const qNewsBotInsert = `INSERT INTO articles (slug, title, excerpt, body, cover_url, cover_alt, category_id, author_id, status,
  reading_minutes, published_at, ai_generated, sources)
VALUES ($1, $2, $3, $4, $5, $2, $6, $7, $8, $9, $10, true, $11::jsonb)
ON CONFLICT (slug) DO NOTHING
RETURNING id`

// NewsBotPublish menyimpan artikel AI + catatan bahannya dalam satu transaksi.
func (p *PG) NewsBotPublish(ctx context.Context, a NewsBotPublication) (string, string, error) {
	tx, err := p.DB.BeginTx(ctx, nil)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback() //nolint:errcheck
	catID, err := categoryID(ctx, tx, a.Category)
	if err != nil {
		return "", "", err
	}
	var authorID string
	if err := tx.QueryRowContext(ctx, `SELECT id FROM authors WHERE slug IN ('oceanpedia-internasional', 'aurora-ai') ORDER BY slug = 'oceanpedia-internasional' DESC LIMIT 1`).Scan(&authorID); err != nil {
		return "", "", fmt.Errorf("penulis oceanpedia-internasional: %w", err)
	}
	src, _ := json.Marshal(a.Sources)
	var at *time.Time
	if a.Status == "published" {
		t := a.PublishedAt
		at = &t
	}
	var id, slug string
	for i := 0; i < 30; i++ {
		slug = a.SlugBase
		if i > 0 {
			slug = fmt.Sprintf("%s-%d", a.SlugBase, i+1)
		}
		err = tx.QueryRowContext(ctx, qNewsBotInsert, slug, a.Title, a.Excerpt, a.Body, a.CoverURL, catID, authorID, a.Status,
			max(1, a.Reading), at, string(src)).Scan(&id)
		if err == nil {
			break
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return "", "", err
		}
	}
	if id == "" {
		return "", "", httpx.Conflict("Tidak bisa membuat slug unik.")
	}
	if err := setSymbols(ctx, tx, id, a.Symbols); err != nil {
		return "", "", err
	}
	r := a.Record
	r.ArticleID = id
	if err := newsBotRecord(ctx, tx, r); err != nil {
		return "", "", err
	}
	return id, slug, tx.Commit()
}

// NewsBotLogRun mencatat satu jalan dan membuang log lebih dari 14 hari.
func (p *PG) NewsBotLogRun(ctx context.Context, r NewsBotRun) error {
	_, err := p.DB.ExecContext(ctx, `WITH del AS (DELETE FROM newsbot_runs WHERE started_at < now() - interval '14 days')
INSERT INTO newsbot_runs (duration_ms, trigger, outcome, category, detail) VALUES ($1, $2, $3, $4, $5)`,
		r.DurationMS, r.Trigger, r.Outcome, r.Category, r.Detail)
	return err
}

// NewsBotRuns: log jalan terbaru.
func (p *PG) NewsBotRuns(ctx context.Context, limit int) ([]NewsBotRun, error) {
	rows, err := p.DB.QueryContext(ctx, `SELECT id, started_at, duration_ms, trigger, outcome, category, detail FROM newsbot_runs ORDER BY started_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []NewsBotRun{}
	for rows.Next() {
		var r NewsBotRun
		if err := rows.Scan(&r.ID, &r.StartedAt, &r.DurationMS, &r.Trigger, &r.Outcome, &r.Category, &r.Detail); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// NewsBotItems: bahan berita terbaru (dengan artikel bila ada).
func (p *PG) NewsBotItems(ctx context.Context, limit int) ([]NewsBotItem, error) {
	rows, err := p.DB.QueryContext(ctx, `SELECT n.id, n.source_url, n.source_name, n.source_title, n.category, n.status, n.reason,
  n.article_id, a.slug, a.title, a.published_at, n.model, n.tokens_in, n.tokens_out, n.created_at
FROM newsbot_items n LEFT JOIN articles a ON a.id = n.article_id
ORDER BY n.created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []NewsBotItem{}
	for rows.Next() {
		var i NewsBotItem
		if err := rows.Scan(&i.ID, &i.SourceURL, &i.SourceName, &i.SourceTitle, &i.Category, &i.Status, &i.Reason, &i.ArticleID,
			&i.ArticleSlug, &i.Title, &i.Published, &i.Model, &i.TokensIn, &i.TokensOut, &i.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, i)
	}
	return out, rows.Err()
}

// NewsBotStats: angka ringkas untuk panel admin.
func (p *PG) NewsBotStats(ctx context.Context) (NewsBotStats, error) {
	s := NewsBotStats{ByCategory: map[string]int{}}
	err := p.DB.QueryRowContext(ctx, `SELECT
  count(*) FILTER (WHERE status IN ('published','review') AND created_at > now() - interval '1 hour'),
  count(*) FILTER (WHERE status IN ('published','review')),
  count(*) FILTER (WHERE status = 'rejected'),
  coalesce(sum(tokens_in), 0), coalesce(sum(tokens_out), 0)
FROM newsbot_items WHERE created_at > now() - interval '24 hours'`).Scan(&s.LastHour, &s.Last24h, &s.Rejected24, &s.TokensIn, &s.TokensOut)
	if err != nil {
		return s, err
	}
	s.ByCategory, err = p.NewsBotCounts(ctx, time.Now().Add(-24*time.Hour))
	return s, err
}

// NewsBotMedia menyimpan gambar buatan bot (foto cover AI) ke tabel media tanpa pengunggah.
func (p *PG) NewsBotMedia(ctx context.Context, mime string, data []byte) (string, error) {
	var id string
	err := p.DB.QueryRowContext(ctx, `INSERT INTO media (mime, size, bytes) VALUES ($1, $2, $3) RETURNING id`, mime, len(data), data).Scan(&id)
	return id, err
}
