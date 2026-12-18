package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/market"
)

var _ market.BatchKV = (*PG)(nil)

const qMarketCacheGet = `SELECT coalesce(body::text, ''), error, fetched_at FROM market_cache WHERE key = $1`
const qMarketCacheGetMany = `SELECT key, coalesce(body::text, ''), error, fetched_at FROM market_cache WHERE key = ANY($1::text[])`
const qMarketCachePut = `INSERT INTO market_cache (key, body, error, fetched_at) VALUES ($1, nullif($2, '')::jsonb, $3, now())
ON CONFLICT (key) DO UPDATE SET body = coalesce(EXCLUDED.body, market_cache.body), error = EXCLUDED.error, fetched_at = EXCLUDED.fetched_at`

// MarketCacheGet / MarketCachePut mengimplementasikan market.KV.
func (p *PG) MarketCacheGet(ctx context.Context, key string) ([]byte, string, time.Time, bool, error) {
	var (
		body, errText string
		at            time.Time
	)
	err := p.DB.QueryRowContext(ctx, qMarketCacheGet, key).Scan(&body, &errText, &at)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", time.Time{}, false, nil
	}
	if err != nil {
		return nil, "", time.Time{}, false, err
	}
	return []byte(body), errText, at, true, nil
}

// MarketCacheGetMany membaca semua baris yang ditemukan dalam satu query.
func (p *PG) MarketCacheGetMany(ctx context.Context, keys []string) (map[string]market.CacheEntry, error) {
	out := make(map[string]market.CacheEntry, len(keys))
	if len(keys) == 0 {
		return out, nil
	}
	rows, err := p.DB.QueryContext(ctx, qMarketCacheGetMany, pgTextArray(keys))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var key, body string
		var row market.CacheEntry
		if err := rows.Scan(&key, &body, &row.Error, &row.FetchedAt); err != nil {
			return nil, err
		}
		row.Body = []byte(body)
		out[key] = row
	}
	return out, rows.Err()
}

func (p *PG) MarketCachePut(ctx context.Context, key string, body []byte, errText string) error {
	_, err := p.DB.ExecContext(ctx, qMarketCachePut, key, string(body), errText)
	return err
}

// MarketCacheTakeCounter mengambil satu kredit secara atomik lintas instance.
// Kunci penghitung harus menggunakan namespace khusus dan body berupa bilangan JSON.
func (p *PG) MarketCacheTakeCounter(ctx context.Context, key string, limit int) (bool, error) {
	if limit <= 0 {
		return false, nil
	}
	res, err := p.DB.ExecContext(ctx, `INSERT INTO market_cache (key, body, error, fetched_at)
VALUES ($1, '1'::jsonb, '', now())
ON CONFLICT (key) DO UPDATE
SET body = to_jsonb((market_cache.body::text)::integer + 1), error = '', fetched_at = now()
WHERE (market_cache.body::text)::integer >= 0 AND (market_cache.body::text)::integer < $2`, key, limit)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}
