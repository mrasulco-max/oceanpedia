package api

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/mrasulco-max/oceanpedia/api/internal/auth"
	"github.com/mrasulco-max/oceanpedia/api/internal/httpx"
	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

type accessKey struct{}

// acc: peran & izin terkini pengguna (dibaca dari database oleh requireStaff).
func acc(r *http.Request) store.Access {
	a, _ := r.Context().Value(accessKey{}).(store.Access)
	return a
}

// can: apakah pengguna yang sedang meminta punya izin ini (matriks role_permissions).
func can(r *http.Request, perm string) bool { return acc(r).Has(perm) }

// canPublish: mengelola artikel siapa pun (review, terbit, minta revisi) — izin content.publish.
func canPublish(r *http.Request) bool { return can(r, "content.publish") }

// canRelease: boleh menerbitkan (miliknya sendiri: content.publish_own; semua: content.publish).
func canRelease(a store.Access) bool { return a.Has("content.publish_own") || a.Has("content.publish") }

// canApproveShort: hanya admin / superadmin yang boleh menayangkan Ocean Short (editor mengajukan review).
func canApproveShort(r *http.Request) bool {
	role := acc(r).Role
	return role == "admin" || role == "superadmin"
}

// requireStaff membaca peran & izin terkini dari database pada setiap permintaan, sehingga perubahan
// role/izin/blokir di panel Role & Akses langsung berlaku tanpa menunggu token kedaluwarsa.
func (s *Server) requireStaff(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, ok := auth.FromContext(r.Context())
		if !ok {
			httpx.Error(w, r, httpx.Unauthorized("Silakan masuk terlebih dahulu."))
			return
		}
		a, err := s.Store.UserAccess(r.Context(), c.Sub)
		if errors.Is(err, httpx.ErrNotFound) {
			httpx.Error(w, r, httpx.Unauthorized("Akun tidak ditemukan."))
			return
		}
		if err != nil {
			httpx.Error(w, r, err)
			return
		}
		if a.Blocked {
			httpx.Error(w, r, httpx.Forbidden("Akun ini diblokir."))
			return
		}
		if !a.IsStaff || len(a.Permissions) == 0 {
			httpx.Error(w, r, httpx.Forbidden("Akun ini tidak punya akses ke panel redaksi."))
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), accessKey{}, a)))
	})
}

// need: wajib punya izin tertentu.
func need(r *http.Request, perm string) error {
	if !can(r, perm) {
		return httpx.Forbidden("Peran Anda tidak punya izin " + perm + ".")
	}
	return nil
}

func claims(r *http.Request) auth.Claims { c, _ := auth.FromContext(r.Context()); return c }

var uuidRe = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func pathID(r *http.Request) (string, error) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return "", httpx.NotFound("Artikel tidak ditemukan.")
	}
	return id, nil
}

var fold = map[rune]rune{
	'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'ç': 'c', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e',
	'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i', 'ñ': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ù': 'u',
	'ú': 'u', 'û': 'u', 'ü': 'u', 'ý': 'y', 'ÿ': 'y',
}

// Slugify mengubah judul menjadi slug URL (huruf kecil, ASCII, dipisah tanda hubung, maks. 80 karakter).
func Slugify(s string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(s) {
		if f, ok := fold[r]; ok {
			r = f // é → e, ñ → n, dst.
		}
		switch {
		case r < unicode.MaxASCII && (unicode.IsLetter(r) || unicode.IsDigit(r)):
			b.WriteRune(r)
			dash = false
		case !dash && b.Len() > 0:
			b.WriteByte('-')
			dash = true
		}
		if b.Len() >= 80 {
			break
		}
	}
	out := strings.Trim(b.String(), "-")
	if len(out) > 80 {
		out = strings.Trim(out[:80], "-")
	}
	if out == "" {
		out = "artikel"
	}
	return out
}

// readingMinutes: ±200 kata per menit, minimal 1.
func readingMinutes(body string) int {
	n := len(strings.Fields(body))
	m := (n + 199) / 200
	if m < 1 {
		m = 1
	}
	return m
}

// articleReq adalah body JSON form "Tulis artikel".
type articleReq struct {
	Title      string   `json:"title"`
	Excerpt    string   `json:"excerpt"`
	Body       string   `json:"body"`
	Category   string   `json:"category"`
	CoverURL   *string  `json:"cover_url"`
	IsPremium  bool     `json:"is_premium"`
	IsBreaking bool     `json:"is_breaking"`
	Symbols    []string `json:"symbols"`
	// Action: "draft" (simpan), "review" (kirim ke editor), "publish" (terbitkan; editor/admin).
	Action    string     `json:"action"`
	PublishAt *time.Time `json:"publish_at"`
}

// decideStatus menerjemahkan aksi + peran menjadi status & waktu terbit.
func decideStatus(a store.Access, action string, publishAt *time.Time, now time.Time) (string, *time.Time, error) {
	switch action {
	case "", "draft":
		return "draft", nil, nil
	case "review":
		return "review", nil, nil
	case "publish":
		if !canRelease(a) {
			return "", nil, httpx.Forbidden("Peran ini tidak bisa menerbitkan artikel.")
		}
		t := now
		if publishAt != nil && publishAt.After(now) {
			t = *publishAt // terjadwal: tampil otomatis saat waktunya tiba
		}
		return "published", &t, nil
	default:
		return "", nil, httpx.BadRequest("Aksi tidak dikenal: " + action)
	}
}

func (s *Server) validateArticle(in *articleReq, a store.Access, status string) error {
	in.Title = strings.TrimSpace(in.Title)
	in.Excerpt = strings.TrimSpace(in.Excerpt)
	in.Body = strings.TrimSpace(strings.ReplaceAll(in.Body, "\r\n", "\n"))
	in.Category = strings.TrimSpace(in.Category)
	f := map[string]string{}
	if n := len([]rune(in.Title)); n < 8 || n > 200 {
		f["title"] = "Judul 8–200 karakter."
	}
	if len([]rune(in.Excerpt)) > 400 {
		f["excerpt"] = "Dek maksimal 400 karakter."
	}
	if in.Category == "" {
		f["category"] = "Pilih kategori."
	}
	if status != "draft" && len([]rune(in.Body)) < 50 {
		f["body"] = "Isi artikel minimal 50 karakter sebelum dikirim."
	}
	if status != "draft" && in.Excerpt == "" {
		f["excerpt"] = "Isi dek (ringkasan) sebelum dikirim."
	}
	if in.IsBreaking && !a.Has("content.breaking") {
		f["is_breaking"] = "Peran Anda tidak punya izin menandai BREAKING."
	}
	if in.CoverURL != nil {
		u := strings.TrimSpace(*in.CoverURL)
		if u == "" {
			in.CoverURL = nil
		} else if !strings.HasPrefix(u, "https://") && !strings.HasPrefix(u, "/") {
			f["cover_url"] = "URL foto harus https."
		}
	}
	seen := map[string]bool{}
	syms := []string{}
	for _, x := range in.Symbols {
		x = strings.ToUpper(strings.TrimSpace(x))
		if x != "" && !seen[x] {
			seen[x] = true
			syms = append(syms, x)
		}
	}
	if len(syms) > 10 {
		f["symbols"] = "Maksimal 10 ticker."
	}
	in.Symbols = syms
	if len(f) > 0 {
		return httpx.Validation(f)
	}
	return nil
}

func (in articleReq) toInput(status string, publishedAt *time.Time) store.ArticleInput {
	return store.ArticleInput{
		Title: in.Title, Excerpt: in.Excerpt, Body: in.Body, CategorySlug: in.Category, CoverURL: in.CoverURL,
		IsPremium: in.IsPremium, IsBreaking: in.IsBreaking, Symbols: in.Symbols, Status: status, PublishedAt: publishedAt,
		ReadingMinutes: readingMinutes(in.Body),
	}
}

// GET /v1/admin/articles?status=&q=&mine=1&category=&author=&limit=&offset=
func (s *Server) adminArticles(w http.ResponseWriter, r *http.Request) error {
	c := claims(r)
	q := r.URL.Query()
	f := store.AdminArticleFilter{
		Status: q.Get("status"), Query: strings.TrimSpace(q.Get("q")),
		Category: strings.TrimSpace(q.Get("category")), Author: strings.TrimSpace(q.Get("author")),
		Limit: limitParam(r, 50, 100),
	}
	if n, err := strconv.Atoi(q.Get("offset")); err == nil && n > 0 {
		f.Offset = min(n, 100000)
	}
	switch f.Status {
	case "", "draft", "review", "scheduled", "published", "archived", "revision", "breaking":
	default:
		return httpx.BadRequest("Status tidak dikenal.")
	}
	// Penulis hanya melihat artikelnya sendiri.
	if q.Get("mine") == "1" || !canPublish(r) {
		f.Mine = c.Sub
	}
	list, err := s.Store.AdminArticles(r.Context(), f)
	if err != nil {
		return err
	}
	counts, err := s.Store.AdminCounts(r.Context(), f.Mine)
	if err != nil {
		return err
	}
	total, err := s.Store.AdminArticlesTotal(r.Context(), f)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.JSON(w, 200, map[string]any{"data": list, "counts": counts, "total": total, "offset": f.Offset, "limit": f.Limit})
	return nil
}

// GET /v1/admin/articles/{id}
func (s *Server) adminArticle(w http.ResponseWriter, r *http.Request) error {
	id, err := pathID(r)
	if err != nil {
		return err
	}
	a, err := s.Store.AdminArticle(r.Context(), id)
	if err != nil {
		return err
	}
	c := claims(r)
	if !canPublish(r) && !a.OwnedBy(c.Sub) {
		return httpx.NotFound("Artikel tidak ditemukan.")
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpx.JSON(w, 200, a)
	return nil
}

// POST /v1/admin/articles
func (s *Server) createArticle(w http.ResponseWriter, r *http.Request) error {
	c := claims(r)
	if !can(r, "content.write") && !canPublish(r) {
		return httpx.Forbidden("Peran Anda tidak punya izin menulis artikel.")
	}
	var in articleReq
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	status, at, err := decideStatus(acc(r), in.Action, in.PublishAt, s.Now())
	if err != nil {
		return err
	}
	if err := s.validateArticle(&in, acc(r), status); err != nil {
		return err
	}
	u, err := s.Store.UserByID(r.Context(), c.Sub)
	if err != nil {
		return err
	}
	base := Slugify(in.Title)
	slugFn := func(i int) string {
		if i == 0 {
			return base
		}
		return fmt.Sprintf("%s-%d", base, i+1)
	}
	a, err := s.Store.CreateArticle(r.Context(), c.Sub, Slugify(u.FullName), in.toInput(status, at), slugFn)
	if err != nil {
		return err
	}
	s.audit(r, "article."+actionVerb(status), a.ID, map[string]any{"title": a.Title, "status": a.Status})
	s.snapshot(r, a.ID, "Draf dibuat")
	s.notifyPublished(r.Context(), a.ID, a.Status, a.PublishedAt)
	httpx.JSON(w, http.StatusCreated, a)
	return nil
}

// PUT /v1/admin/articles/{id}
func (s *Server) updateArticle(w http.ResponseWriter, r *http.Request) error {
	c := claims(r)
	id, err := pathID(r)
	if err != nil {
		return err
	}
	cur, err := s.Store.AdminArticle(r.Context(), id)
	if err != nil {
		return err
	}
	if !canPublish(r) && !cur.OwnedBy(c.Sub) {
		return httpx.NotFound("Artikel tidak ditemukan.")
	}
	var in articleReq
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	status, at, err := decideStatus(acc(r), in.Action, in.PublishAt, s.Now())
	if err != nil {
		return err
	}
	// Mengedit artikel yang sudah terbit tanpa aksi "publish" mempertahankan waktu terbit aslinya.
	if status == "published" && cur.Status == "published" && cur.PublishedAt != nil && in.PublishAt == nil {
		at = cur.PublishedAt
	}
	if err := s.validateArticle(&in, acc(r), status); err != nil {
		return err
	}
	a, err := s.Store.UpdateArticle(r.Context(), id, in.toInput(status, at))
	if err != nil {
		return err
	}
	s.audit(r, "article."+actionVerb(status), a.ID, map[string]any{"title": a.Title, "status": a.Status})
	s.snapshot(r, a.ID, versionNote(in.Action))
	s.notifyPublished(r.Context(), a.ID, a.Status, a.PublishedAt)
	httpx.JSON(w, 200, a)
	return nil
}

// POST /v1/admin/articles/{id}/status  {action: publish|reject|archive|unpublish, note, publish_at}
func (s *Server) articleStatus(w http.ResponseWriter, r *http.Request) error {
	c := claims(r)
	id, err := pathID(r)
	if err != nil {
		return err
	}
	var in struct {
		Action    string     `json:"action"`
		Note      string     `json:"note"`
		PublishAt *time.Time `json:"publish_at"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	cur, err := s.Store.AdminArticle(r.Context(), id)
	if err != nil {
		return err
	}
	// Penulis mengelola status artikelnya sendiri (terbit, tarik, arsip); minta revisi hanya editor/admin.
	if !canPublish(r) {
		if !cur.OwnedBy(c.Sub) {
			return httpx.NotFound("Artikel tidak ditemukan.")
		}
		if in.Action == "reject" {
			return httpx.Forbidden("Meminta revisi butuh izin content.publish.")
		}
		if in.Action == "publish" && cur.IsBreaking && !can(r, "content.breaking") {
			return httpx.Forbidden("Artikel BREAKING butuh izin content.breaking.")
		}
	}
	var (
		status string
		at     *time.Time
	)
	switch in.Action {
	case "publish":
		if len([]rune(cur.Body)) < 50 || cur.Excerpt == "" {
			return httpx.Validation(map[string]string{"body": "Lengkapi dek dan isi artikel sebelum terbit."})
		}
		status, at, _ = decideStatus(acc(r), "publish", in.PublishAt, s.Now())
	case "reject", "unpublish":
		status = "draft"
	case "archive":
		status, at = "archived", cur.PublishedAt
	default:
		return httpx.BadRequest("Aksi tidak dikenal: " + in.Action)
	}
	if err := s.Store.SetArticleStatus(r.Context(), id, status, at, strings.TrimSpace(in.Note)); err != nil {
		return err
	}
	s.audit(r, "article."+in.Action, id, map[string]any{"title": cur.Title, "note": in.Note})
	s.snapshot(r, id, versionNote(in.Action))
	a, err := s.Store.AdminArticle(r.Context(), id)
	if err != nil {
		return err
	}
	s.notifyPublished(r.Context(), a.ID, a.Status, a.PublishedAt)
	httpx.JSON(w, 200, a)
	return nil
}

// DELETE /v1/admin/articles/{id}
// Penulis: artikel miliknya; editor/admin: semua — kecuali yang sedang tayang
// (tarik ke draf atau arsipkan dulu supaya tautan publik tidak tiba-tiba hilang).
func (s *Server) deleteArticle(w http.ResponseWriter, r *http.Request) error {
	c := claims(r)
	id, err := pathID(r)
	if err != nil {
		return err
	}
	cur, err := s.Store.AdminArticle(r.Context(), id)
	if err != nil {
		return err
	}
	live := cur.Status == "published" && cur.PublishedAt != nil && !cur.PublishedAt.After(s.Now())
	own := cur.OwnedBy(c.Sub)
	if !own && !canPublish(r) && !can(r, "content.delete") {
		return httpx.NotFound("Artikel tidak ditemukan.")
	}
	if own && !can(r, "content.write") && !can(r, "content.delete") {
		return httpx.Forbidden("Peran Anda tidak punya izin menghapus artikel.")
	}
	if !own && !can(r, "content.delete") {
		return httpx.Forbidden("Peran Anda tidak punya izin content.delete untuk menghapus artikel penulis lain.")
	}
	if live {
		return httpx.Conflict("Artikel sedang tayang. Tarik ke draf atau arsipkan dulu sebelum menghapus.")
	}
	if err := s.Store.DeleteArticle(r.Context(), id); err != nil {
		return err
	}
	s.audit(r, "article.delete", id, map[string]any{"title": cur.Title, "status": cur.Status})
	w.WriteHeader(http.StatusNoContent)
	return nil
}

const maxUpload = 4 << 20

var allowedMime = map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true}

// POST /v1/admin/media (multipart/form-data, field "file")
// readImage membaca field multipart "file" dan memastikan isinya foto yang diizinkan.
func readImage(w http.ResponseWriter, r *http.Request) ([]byte, string, error) {
	data, mime, _, err := readImageNamed(w, r)
	return data, mime, err
}

// readImageNamed seperti readImage, sekaligus mengembalikan nama berkas asli.
func readImageNamed(w http.ResponseWriter, r *http.Request) ([]byte, string, string, error) {
	data, mime, name, err := readImageRaw(w, r)
	return data, mime, name, err
}

func readImageRaw(w http.ResponseWriter, r *http.Request) ([]byte, string, string, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+64<<10)
	f, hdr, err := r.FormFile("file")
	if err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			return nil, "", "", httpx.BadRequest("Ukuran foto maksimal 4 MB.")
		}
		return nil, "", "", httpx.BadRequest("Sertakan berkas foto pada field \"file\".")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxUpload+1))
	if err != nil {
		return nil, "", "", err
	}
	if len(data) == 0 || len(data) > maxUpload {
		return nil, "", "", httpx.BadRequest("Ukuran foto maksimal 4 MB.")
	}
	mime := http.DetectContentType(data)
	if !allowedMime[mime] {
		return nil, "", "", httpx.BadRequest("Format foto harus JPG, PNG, WebP, atau GIF.")
	}
	return data, mime, hdr.Filename, nil
}

func (s *Server) uploadMedia(w http.ResponseWriter, r *http.Request) error {
	data, mime, name, err := readImageNamed(w, r)
	if err != nil {
		return err
	}
	id, err := s.Store.CreateMedia(r.Context(), claims(r).Sub, mime, data)
	if err != nil {
		return err
	}
	kind := r.FormValue("kind")
	if !mediaKinds[kind] {
		kind = "photo"
	}
	wd, ht := imageSize(data)
	if err := s.Store.SetMediaFile(r.Context(), id, filepath.Base(name), kind, wd, ht); err != nil {
		s.Log.Warn("metadata media gagal", "err", err)
	}
	url := s.mediaURL(r, id)
	s.audit(r, "media.upload", id, map[string]any{"mime": mime, "size": len(data)})
	httpx.JSON(w, http.StatusCreated, map[string]string{"id": id, "url": url})
	return nil
}

// GET /v1/media/{id} — publik, cache permanen (konten tidak pernah berubah untuk ID yang sama).
func (s *Server) media(w http.ResponseWriter, r *http.Request) error {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		return httpx.NotFound("Media tidak ditemukan.")
	}
	mime, data, err := s.Store.Media(r.Context(), id)
	if err != nil {
		return err
	}
	// ?w=N → versi lebih kecil & terkompres (untuk srcset); aslinya tetap utuh di database.
	if vw := variantWidth(r.URL.Query().Get("w")); vw > 0 {
		if small, m, ok := resizeImage(data, mime, vw); ok {
			mime, data = m, small
		}
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	// Disimpan di CDN Vercel (edge) selamanya: isi media tidak pernah berubah untuk ID yang sama.
	w.Header().Set("CDN-Cache-Control", "public, max-age=31536000, immutable")
	w.Header().Set("Content-Length", fmt.Sprint(len(data)))
	w.WriteHeader(200)
	_, err = w.Write(data)
	return err
}

// publicBase menebak URL publik API dari permintaan (di balik proxy Vercel memakai X-Forwarded-*).
func publicBase(r *http.Request) string {
	proto := r.Header.Get("X-Forwarded-Proto")
	if proto == "" {
		proto = "http"
		if r.TLS != nil {
			proto = "https"
		}
	}
	host := r.Header.Get("X-Forwarded-Host")
	if host == "" {
		host = r.Host
	}
	return proto + "://" + host
}

func actionVerb(status string) string {
	switch status {
	case "review":
		return "submit"
	case "published":
		return "publish"
	default:
		return "save"
	}
}

func (s *Server) audit(r *http.Request, action, id string, data map[string]any) {
	entity := strings.SplitN(action, ".", 2)[0]
	if data == nil {
		data = map[string]any{}
	}
	data["_ip"] = httpx.ClientIP(r)
	if ua := r.UserAgent(); len(ua) > 300 {
		data["_ua"] = ua[:300]
	} else {
		data["_ua"] = ua
	}
	if err := s.Store.Audit(r.Context(), claims(r).Sub, action, entity, id, data); err != nil {
		s.Log.Warn("audit gagal", "action", action, "err", err)
	}
}

// imageSize membaca ukuran gambar (JPEG/PNG/GIF); 0 bila tidak diketahui (mis. WebP).
func imageSize(b []byte) (int, int) {
	c, _, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil {
		return 0, 0
	}
	return c.Width, c.Height
}

func versionNote(action string) string {
	switch action {
	case "review":
		return "Kirim ke review"
	case "publish":
		return "Terbit"
	case "reject":
		return "Minta revisi"
	case "unpublish":
		return "Tarik ke draf"
	case "archive":
		return "Arsipkan"
	case "draft":
		return "Simpan draf"
	}
	return "Simpan"
}
