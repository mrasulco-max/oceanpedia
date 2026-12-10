package store

import (
	"context"
)

// AuthorInput adalah isian profil penulis yang boleh diubah sendiri oleh penulis.
// Slug & status terverifikasi tidak bisa diubah dari sini (slug menjaga tautan lama tetap hidup).
type AuthorInput struct {
	Name      string  `json:"name"`
	Title     string  `json:"title"`
	Bio       string  `json:"bio"`
	AvatarURL *string `json:"avatar_url"`
}

const qAuthorByID = `SELECT id, slug, name, title, bio, avatar_url, verified FROM authors WHERE id = $1`

// MyAuthor mengembalikan profil penulis milik pengguna; dibuat otomatis (slug dari baseSlug) bila belum ada.
func (p *PG) MyAuthor(ctx context.Context, userID, baseSlug string) (Author, error) {
	tx, err := p.DB.BeginTx(ctx, nil)
	if err != nil {
		return Author{}, err
	}
	defer tx.Rollback() //nolint:errcheck
	id, err := authorForUser(ctx, tx, userID, baseSlug)
	if err != nil {
		return Author{}, err
	}
	var a Author
	if err := tx.QueryRowContext(ctx, qAuthorByID, id).Scan(&a.ID, &a.Slug, &a.Name, &a.Title, &a.Bio, &a.AvatarURL, &a.Verified); err != nil {
		return Author{}, err
	}
	return a, tx.Commit()
}

const qUpdateMyAuthor = `UPDATE authors SET name = $2, title = $3, bio = $4, avatar_url = $5, updated_at = now()
WHERE user_id = $1
RETURNING id, slug, name, title, bio, avatar_url, verified`

// UpdateMyAuthor memperbarui profil penulis milik pengguna (dibuat dulu bila belum ada).
func (p *PG) UpdateMyAuthor(ctx context.Context, userID, baseSlug string, in AuthorInput) (Author, error) {
	if _, err := p.MyAuthor(ctx, userID, baseSlug); err != nil {
		return Author{}, err
	}
	var a Author
	err := p.DB.QueryRowContext(ctx, qUpdateMyAuthor, userID, in.Name, in.Title, in.Bio, in.AvatarURL).
		Scan(&a.ID, &a.Slug, &a.Name, &a.Title, &a.Bio, &a.AvatarURL, &a.Verified)
	return a, notFound(err)
}
