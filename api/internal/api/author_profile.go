package api

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

func canEditAuthorProfile(r *http.Request) error {
	if can(r, "content.write") || canPublish(r) {
		return nil
	}
	return httpx.Forbidden("Hanya penulis & editor yang punya profil penulis.")
}

func (s *Server) authorBase(r *http.Request) (string, error) {
	u, err := s.Store.UserByID(r.Context(), uid(r))
	if err != nil {
		return "", err
	}
	base := Slugify(u.FullName)
	if base == "" {
		base = "penulis"
	}
	return base, nil
}

func (s *Server) authorProfileBody(r *http.Request, a store.Author) (map[string]any, error) {
	list, err := s.Store.Articles(r.Context(), store.ArticleFilter{Author: a.Slug, Limit: 20})
	if err != nil {
		return nil, err
	}
	return map[string]any{"author": a, "articles": list, "url": strings.TrimRight(s.Cfg.SiteURL, "/") + "/penulis/" + a.Slug}, nil
}

// GET /v1/admin/author-profile — profil penulis milik akun ini (dibuat otomatis bila belum ada).
func (s *Server) myAuthorProfile(w http.ResponseWriter, r *http.Request) error {
	if err := canEditAuthorProfile(r); err != nil {
		return err
	}
	base, err := s.authorBase(r)
	if err != nil {
		return err
	}
	a, err := s.Store.MyAuthor(r.Context(), uid(r), base)
	if err != nil {
		return err
	}
	body, err := s.authorProfileBody(r, a)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.JSON(w, 200, body)
	return nil
}

// PUT /v1/admin/author-profile {name, title, bio, avatar_url} — ubah profil publik di /penulis/{slug}.
func (s *Server) updateMyAuthorProfile(w http.ResponseWriter, r *http.Request) error {
	if err := canEditAuthorProfile(r); err != nil {
		return err
	}
	var in store.AuthorInput
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Name = strings.Join(strings.Fields(in.Name), " ")
	in.Title = strings.Join(strings.Fields(in.Title), " ")
	in.Bio = strings.TrimSpace(in.Bio)
	errs := map[string]string{}
	if n := utf8.RuneCountInString(in.Name); n < 2 || n > 80 {
		errs["name"] = "Nama tampilan 2–80 karakter."
	}
	if utf8.RuneCountInString(in.Title) > 80 {
		errs["title"] = "Jabatan maksimal 80 karakter."
	}
	if utf8.RuneCountInString(in.Bio) > 600 {
		errs["bio"] = "Bio maksimal 600 karakter."
	}
	if !optURL(&in.AvatarURL, true) {
		errs["avatar_url"] = "Foto harus berupa URL https."
	}
	if len(errs) > 0 {
		return httpx.Validation(errs)
	}
	base, err := s.authorBase(r)
	if err != nil {
		return err
	}
	a, err := s.Store.UpdateMyAuthor(r.Context(), uid(r), base, in)
	if err != nil {
		return err
	}
	s.audit(r, "author.update", a.ID, map[string]any{"slug": a.Slug, "name": a.Name})
	body, err := s.authorProfileBody(r, a)
	if err != nil {
		return err
	}
	httpx.JSON(w, 200, body)
	return nil
}
