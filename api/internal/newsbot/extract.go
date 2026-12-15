package newsbot

import (
	"context"
	"html"
	"regexp"
	"strings"
)

// Blok yang bukan isi berita (skrip, navigasi, iklan, dsb.). RE2 tidak punya backreference,
// jadi satu pola per tag.
var noise = func() []*regexp.Regexp {
	var out []*regexp.Regexp
	for _, t := range []string{"script", "style", "noscript", "svg", "nav", "footer", "header", "aside", "form", "figure", "iframe", "button", "select", "template"} {
		out = append(out, regexp.MustCompile(`(?is)<`+t+`\b[^>]*>.*?</`+t+`\s*>`))
	}
	return append(out, regexp.MustCompile(`(?s)<!--.*?-->`))
}()

func stripBlocks(s string) string {
	for _, re := range noise {
		s = re.ReplaceAllString(s, " ")
	}
	return s
}

var (
	reArticle = regexp.MustCompile(`(?is)<article\b[^>]*>(.*?)</article\s*>`)
	rePara    = regexp.MustCompile(`(?is)<(p|h2|h3|li)\b[^>]*>(.*?)</(?:p|h2|h3|li)\s*>`)
	boiler    = []string{
		"baca juga", "baca selengkapnya", "advertisement", "scroll to continue", "subscribe", "sign up", "newsletter",
		"cookie", "all rights reserved", "hak cipta", "copyright", "follow us", "ikuti kami", "download the app",
		"unduh aplikasi", "share this", "bagikan", "read more", "klik di sini", "click here", "artikel selanjutnya",
		"simak video", "saksikan video", "video:", "lihat juga", "terpopuler", "editor:", "pewarta:",
	}
)

// ExtractText mengambil isi berita dari halaman HTML: paragraf di dalam <article> (yang terpanjang)
// atau seluruh halaman, tanpa navigasi/iklan, maksimal 15.000 karakter.
func ExtractText(page string) string {
	page = stripBlocks(page)
	scope := page
	best := ""
	for _, m := range reArticle.FindAllStringSubmatch(page, -1) {
		if len(m[1]) > len(best) {
			best = m[1]
		}
	}
	if len(best) > 1500 {
		scope = best
	}
	var paras []string
	seen := map[string]bool{}
	total := 0
	for _, m := range rePara.FindAllStringSubmatch(scope, -1) {
		t := reTag.ReplaceAllString(m[2], " ")
		t = html.UnescapeString(html.UnescapeString(t))
		t = strings.TrimSpace(reSpace.ReplaceAllString(strings.ReplaceAll(t, "\n", " "), " "))
		tag := strings.ToLower(m[1])
		min := 60
		if tag != "p" {
			min = 25
		}
		if len(t) < min || seen[t] || isBoiler(t) {
			continue
		}
		seen[t] = true
		paras = append(paras, t)
		total += len(t)
		if total > 15000 {
			break
		}
	}
	return strings.Join(paras, "\n\n")
}

func isBoiler(t string) bool {
	l := strings.ToLower(t)
	if len(l) > 220 {
		return false // paragraf panjang hampir pasti isi
	}
	for _, b := range boiler {
		if strings.Contains(l, b) {
			return true
		}
	}
	return false
}

// Page mengambil teks isi berita dari tautan (hanya domain sumber).
func (f *Fetcher) Page(ctx context.Context, it Item) (string, error) {
	b, err := f.get(ctx, it.Link, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", 3<<20)
	if err != nil {
		return "", err
	}
	return ExtractText(string(b)), nil
}
