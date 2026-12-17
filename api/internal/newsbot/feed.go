package newsbot

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Item adalah satu entri feed.
type Item struct {
	Title     string
	Link      string
	Desc      string // ringkasan feed (teks polos)
	Content   string // isi lengkap bila feed menyertakannya (content:encoded), teks polos
	Published time.Time
	Source    Source
	Category  string
}

const userAgent = "Mozilla/5.0 (compatible; OceanPediaNewsBot/1.0; +https://oceanpedia-web.vercel.app/developer)"

// Fetcher mengambil feed & halaman. HTTP bisa diganti di uji.
type Fetcher struct {
	HTTP *http.Client
}

func (f *Fetcher) client() *http.Client {
	if f != nil && f.HTTP != nil {
		return f.HTTP
	}
	return &http.Client{Timeout: 10 * time.Second}
}

func (f *Fetcher) get(ctx context.Context, url string, accept string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", accept)
	req.Header.Set("Accept-Language", "id,en;q=0.8")
	res, err := f.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return io.ReadAll(io.LimitReader(res.Body, limit))
}

// Feed mengambil dan mengurai satu feed RSS 2.0 / Atom.
func (f *Fetcher) Feed(ctx context.Context, s Source) ([]Item, error) {
	b, err := f.get(ctx, s.Feed, "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5", 4<<20)
	if err != nil {
		return nil, err
	}
	items, err := ParseFeed(b)
	if err != nil {
		return nil, err
	}
	out := items[:0]
	for _, it := range items {
		it.Source = s
		it.Link = strings.TrimSpace(it.Link)
		if it.Title == "" || !HostAllowed(it.Link, s.Domain) {
			continue
		}
		it.Category = s.Category
		if s.Route {
			it.Category = ClassifyItem(it.Title, it.Desc, s.Category)
		}
		out = append(out, it)
	}
	return out, nil
}

type rssDoc struct {
	Channel struct {
		Items []struct {
			Title   string `xml:"title"`
			Link    string `xml:"link"`
			GUID    string `xml:"guid"`
			Desc    string `xml:"description"`
			Content string `xml:"http://purl.org/rss/1.0/modules/content/ encoded"`
			PubDate string `xml:"pubDate"`
			DCDate  string `xml:"http://purl.org/dc/elements/1.1/ date"`
		} `xml:"item"`
	} `xml:"channel"`
	// RSS 1.0 (RDF): item di luar channel.
	Items []struct {
		Title  string `xml:"title"`
		Link   string `xml:"link"`
		Desc   string `xml:"description"`
		DCDate string `xml:"http://purl.org/dc/elements/1.1/ date"`
	} `xml:"item"`
}

type atomDoc struct {
	Entries []struct {
		Title string `xml:"title"`
		Links []struct {
			Href string `xml:"href,attr"`
			Rel  string `xml:"rel,attr"`
		} `xml:"link"`
		Summary   string `xml:"summary"`
		Content   string `xml:"content"`
		Updated   string `xml:"updated"`
		Published string `xml:"published"`
	} `xml:"entry"`
}

// ParseFeed mengurai RSS 2.0, RSS 1.0, atau Atom.
func ParseFeed(b []byte) ([]Item, error) {
	dec := func() *xml.Decoder {
		d := xml.NewDecoder(bytes.NewReader(b))
		d.Strict = false
		d.Entity = xml.HTMLEntity
		d.CharsetReader = func(_ string, in io.Reader) (io.Reader, error) { return in, nil }
		return d
	}
	var out []Item
	var r rssDoc
	if err := dec().Decode(&r); err == nil {
		for _, it := range r.Channel.Items {
			link := it.Link
			if link == "" && strings.HasPrefix(it.GUID, "http") {
				link = it.GUID
			}
			out = append(out, Item{Title: Plain(it.Title), Link: link, Desc: Plain(it.Desc), Content: Plain(it.Content), Published: parseTime(it.PubDate, it.DCDate)})
		}
		for _, it := range r.Items {
			out = append(out, Item{Title: Plain(it.Title), Link: it.Link, Desc: Plain(it.Desc), Published: parseTime(it.DCDate)})
		}
		if len(out) > 0 {
			return out, nil
		}
	}
	var a atomDoc
	if err := dec().Decode(&a); err != nil {
		return nil, fmt.Errorf("feed tidak valid: %w", err)
	}
	for _, e := range a.Entries {
		link := ""
		for _, l := range e.Links {
			if l.Rel == "" || l.Rel == "alternate" {
				link = l.Href
				break
			}
		}
		out = append(out, Item{Title: Plain(e.Title), Link: link, Desc: Plain(e.Summary), Content: Plain(e.Content), Published: parseTime(e.Published, e.Updated)})
	}
	if len(out) == 0 {
		return nil, errors.New("feed kosong")
	}
	return out, nil
}

var timeLayouts = []string{
	time.RFC1123Z, time.RFC1123, time.RFC822Z, time.RFC822, time.RFC3339, time.RFC3339Nano,
	"Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST", "Mon, 02 Jan 2006 15:04 -0700",
	"2 Jan 2006 15:04:05 -0700", "2006-01-02T15:04:05-0700", "2006-01-02 15:04:05", "Mon, 2 Jan 2006 15:04:05 Z",
}

func parseTime(vals ...string) time.Time {
	for _, v := range vals {
		v = strings.TrimSpace(v)
		if v == "" {
			continue
		}
		for _, l := range timeLayouts {
			if t, err := time.Parse(l, v); err == nil {
				return t.UTC()
			}
		}
	}
	return time.Time{}
}

var (
	reTag   = regexp.MustCompile(`(?s)<[^>]*>`)
	reBlock = regexp.MustCompile(`(?i)</?(p|div|br|li|h[1-6]|tr|blockquote|section|article)\b[^>]*>`)
	reSpace = regexp.MustCompile(`[ \t\x{00a0}]+`)
	reNL    = regexp.MustCompile(`\s*\n\s*(\n\s*)+`)
)

// Plain mengubah potongan HTML menjadi teks polos (paragraf dipisah baris kosong).
func Plain(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	s = stripBlocks(s)
	s = reBlock.ReplaceAllString(s, "\n\n")
	s = reTag.ReplaceAllString(s, " ")
	s = html.UnescapeString(html.UnescapeString(s))
	s = reSpace.ReplaceAllString(s, " ")
	lines := strings.Split(s, "\n")
	for i, l := range lines {
		lines[i] = strings.TrimSpace(l)
	}
	s = strings.Join(lines, "\n")
	s = reNL.ReplaceAllString(s, "\n\n")
	return strings.TrimSpace(s)
}
