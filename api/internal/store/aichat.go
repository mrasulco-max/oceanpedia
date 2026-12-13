package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
)

// ======================================================================= Riwayat percakapan Aurora AI
//
// Satu baris per percakapan; isi pesan disimpan utuh sebagai larik JSON (dibatasi di handler).

// AIConversation ringkasan (dan, bila diminta, isi) satu percakapan Aurora AI.
type AIConversation struct {
	ID        string          `json:"id"`
	Title     string          `json:"title"`
	CreatedAt time.Time       `json:"created_at"`
	UpdatedAt time.Time       `json:"updated_at"`
	Messages  json.RawMessage `json:"messages,omitempty"`
}

// AIConversations daftar percakapan pengguna, terbaru dulu (tanpa isi pesan).
func (p *PG) AIConversations(ctx context.Context, userID string, limit int) ([]AIConversation, error) {
	rows, err := p.DB.QueryContext(ctx, `SELECT id::text, title, created_at, updated_at FROM ai_conversations
WHERE user_id = $1::uuid ORDER BY updated_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AIConversation{}
	for rows.Next() {
		var c AIConversation
		if err := rows.Scan(&c.ID, &c.Title, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// AIConversation satu percakapan milik pengguna beserta pesannya.
func (p *PG) AIConversation(ctx context.Context, userID, id string) (AIConversation, error) {
	var c AIConversation
	var msgs []byte
	err := p.DB.QueryRowContext(ctx, `SELECT id::text, title, created_at, updated_at, messages FROM ai_conversations
WHERE id = $1::uuid AND user_id = $2::uuid`, id, userID).Scan(&c.ID, &c.Title, &c.CreatedAt, &c.UpdatedAt, &msgs)
	if err == sql.ErrNoRows {
		return c, httpx.ErrNotFound
	}
	c.Messages = msgs
	return c, err
}

// SaveAIConversation membuat atau memperbarui percakapan (id dibuat klien). Percakapan dengan id
// sama milik pengguna lain tidak disentuh dan dilaporkan sebagai tidak ditemukan.
func (p *PG) SaveAIConversation(ctx context.Context, userID, id, title string, messages json.RawMessage) (AIConversation, error) {
	var c AIConversation
	err := p.DB.QueryRowContext(ctx, `INSERT INTO ai_conversations (id, user_id, title, messages)
VALUES ($1::uuid, $2::uuid, $3, $4::jsonb)
ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, messages = EXCLUDED.messages, updated_at = now()
WHERE ai_conversations.user_id = EXCLUDED.user_id
RETURNING id::text, title, created_at, updated_at`, id, userID, title, string(messages)).Scan(&c.ID, &c.Title, &c.CreatedAt, &c.UpdatedAt)
	if err == sql.ErrNoRows {
		return c, httpx.ErrNotFound
	}
	return c, err
}

// DeleteAIConversation menghapus percakapan milik pengguna.
func (p *PG) DeleteAIConversation(ctx context.Context, userID, id string) error {
	res, err := p.DB.ExecContext(ctx, `DELETE FROM ai_conversations WHERE id = $1::uuid AND user_id = $2::uuid`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return httpx.ErrNotFound
	}
	return nil
}
