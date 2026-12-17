package newsbot

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/mrasulco-max/oceanpedia/api/internal/store"
)

const sampleRSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title>Feed</title>
<item><title>Bitcoin climbs to $101,250 as ETF inflows hit $1.2 billion</title><link>%s/news/btc</link>
<description><![CDATA[<p>Bitcoin rose 3.4%% on Monday.</p>]]></description>
<pubDate>%s</pubDate></item>
<item><title>Old story</title><link>%s/news/old</link><pubDate>Mon, 01 Jan 2024 10:00:00 +0000</pubDate></item>
<item><title>Foreign link</title><link>https://evil.example/x</link><pubDate>%s</pubDate></item>
</channel></rss>`

const samplePage = `<html><head><script>var x=1</script></head><body><nav>Menu Home</nav>
<article><h1>Bitcoin climbs</h1>
<p>Bitcoin rose 3.4% to $101,250 on Monday, its highest level in two weeks, according to market data compiled by the publisher.</p>
<p>Spot bitcoin exchange-traded funds in the United States recorded net inflows of $1.2 billion last week, the largest weekly total since October, data from fund issuers showed.</p>
<p>Analysts at the firm said the rally was supported by expectations that the Federal Reserve would keep interest rates unchanged at its next meeting.</p>
<p>Ether gained 2.1% to $3,950 while solana was little changed, trading near $210 during the Asian session on Monday morning.</p>
<p>Baca juga: berita lain</p>
<p>Trading volume across major exchanges reached $48 billion over the past 24 hours, roughly in line with the weekly average reported by the exchanges.</p>
</article><footer>Copyright</footer></body></html>`

func TestParseFeedAndExtract(t *testing.T) {
	now := time.Now().UTC().Format(time.RFC1123Z)
	items, err := ParseFeed([]byte(fmt.Sprintf(sampleRSS, "https://a.test", now, "https://a.test", now)))
	if err != nil || len(items) != 3 {
		t.Fatalf("items=%d err=%v", len(items), err)
	}
	if items[0].Desc != "Bitcoin rose 3.4% on Monday." || items[0].Published.IsZero() {
		t.Fatalf("item0 = %+v", items[0])
	}
	txt := ExtractText(samplePage)
	if strings.Contains(txt, "var x") || strings.Contains(txt, "Menu") || strings.Contains(txt, "Baca juga") {
		t.Fatalf("noise kept: %q", txt)
	}
	if !strings.Contains(txt, "$1.2 billion") || strings.Count(txt, "\n\n") < 3 {
		t.Fatalf("extract = %q", txt)
	}
}

func TestAtom(t *testing.T) {
	items, err := ParseFeed([]byte(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Rilis &amp; data</title><link rel="alternate" href="https://x.test/a"/><updated>2026-12-14T10:00:00Z</updated><summary>Ringkas</summary></entry></feed>`))
	if err != nil || len(items) != 1 || items[0].Link != "https://x.test/a" || items[0].Title != "Rilis & data" {
		t.Fatalf("%v %+v", err, items)
	}
}

func TestNumbers(t *testing.T) {
	src := "Bitcoin rose 3.4% to $101,250; inflows $1.2 billion. Published 14 Desember 2026 (14/12/2026)."
	if bad := UnsupportedNumbers("Bitcoin naik 3,4% ke US$101.250, arus masuk US$1,2 miliar pada 14/12/2026.", src); len(bad) != 0 {
		t.Fatalf("valid numbers rejected: %v", bad)
	}
	if bad := UnsupportedNumbers("Bitcoin naik 4,1% ke US$102.000 dalam 3 hari.", src); len(bad) != 2 {
		t.Fatalf("invented numbers not caught: %v", bad)
	}
}

func TestSharedRunsAndSimilar(t *testing.T) {
	src := "Bank Indonesia memutuskan untuk mempertahankan suku bunga acuan pada level 6 persen dalam rapat dewan gubernur bulan ini"
	if SharedRuns("Bank Indonesia memutuskan untuk mempertahankan suku bunga acuan pada level 6 persen kata gubernur", src, 8) == 0 {
		t.Fatal("copy not detected")
	}
	if SharedRuns("BI menahan bunga acuan di 6 persen setelah rapat bulanan dewan gubernur", src, 8) != 0 {
		t.Fatal("paraphrase flagged")
	}
	if Similar("Bitcoin climbs to $101,250 as ETF inflows jump", "Bitcoin climbs to $101,250 on ETF inflows") < 0.55 {
		t.Fatal("similar titles not detected")
	}
	if Similar("Oil falls on OPEC supply", "Bitcoin climbs to record") > 0.2 {
		t.Fatal("different titles flagged")
	}
}

func TestClassifyDue(t *testing.T) {
	if Classify("Rupiah ditutup melemah ke Rp18.405/US$", "saham") != "forex" || Classify("Harga emas Antam naik", "saham") != "komoditas" ||
		Classify("IHSG dibuka menguat", "ekonomi") != "saham" || Classify("Laporan tahunan", "saham") != "saham" {
		t.Fatal("classify")
	}
	at := func(m int) time.Time { return time.Date(2026, 12, 15, 9, m, 0, 0, time.UTC) }
	cases := []struct {
		min, per, done int
		want           bool
	}{{0, 2, 0, true}, {10, 2, 1, false}, {31, 2, 1, true}, {50, 2, 2, false}, {59, 3, 2, true}, {5, 1, 1, false}}
	for _, c := range cases {
		if got := Due(at(c.min), c.per, c.done); got != c.want {
			t.Errorf("Due(min=%d per=%d done=%d)=%v", c.min, c.per, c.done, got)
		}
	}
}

func TestCleanBodyAndSlug(t *testing.T) {
	b := cleanBody("Paragraf satu [tautan](https://x.y) dan https://z.example/a.\n\n\n\n**Sumber:** CoinDesk\n\n## Sub\nIsi")
	if strings.Contains(b, "http") || strings.Contains(b, "Sumber") || strings.Contains(b, "\n\n\n") || !strings.Contains(b, "tautan") {
		t.Fatalf("clean = %q", b)
	}
	if Slug("Harga Émas Naik 2,5%: Apa Artinya?") != "harga-emas-naik-2-5-apa-artinya" {
		t.Fatal(Slug("Harga Émas Naik 2,5%: Apa Artinya?"))
	}
}

// ---------------------------------------------------------------- uji siklus penuh dengan fake

type fakeStore struct {
	settings  Settings
	counts    map[string]int
	records   []store.NewsBotRecord
	published []store.NewsBotPublication
	runs      []store.NewsBotRun
	locked    bool
}

func (f *fakeStore) Setting(_ context.Context, key string, dst any) (bool, error) {
	if key != "newsbot" {
		return false, nil
	}
	b, _ := json.Marshal(f.settings)
	return true, json.Unmarshal(b, dst)
}
func (f *fakeStore) Instruments(context.Context, []string) ([]store.Instrument, error) {
	return []store.Instrument{{Symbol: "BTCUSD"}, {Symbol: "ETHUSD"}}, nil
}
func (f *fakeStore) NewsBotLock(context.Context, time.Duration) (bool, error) {
	if f.locked {
		return false, nil
	}
	f.locked = true
	return true, nil
}
func (f *fakeStore) NewsBotUnlock(context.Context) error { f.locked = false; return nil }
func (f *fakeStore) NewsBotCounts(context.Context, time.Time) (map[string]int, error) {
	return f.counts, nil
}
func (f *fakeStore) NewsBotLast(context.Context) (map[string]time.Time, error) {
	return map[string]time.Time{}, nil
}
func (f *fakeStore) NewsBotSeen(_ context.Context, urls []string) (map[string]bool, error) {
	out := map[string]bool{}
	for _, r := range f.records {
		out[r.SourceURL] = true
	}
	return out, nil
}
func (f *fakeStore) NewsBotSourceTitles(context.Context, time.Time) ([]string, error) {
	return nil, nil
}
func (f *fakeStore) NewsBotRecentTitles(context.Context, string, time.Time, int) ([]string, error) {
	return []string{"Harga minyak turun"}, nil
}
func (f *fakeStore) NewsBotRecord(_ context.Context, r store.NewsBotRecord) error {
	f.records = append(f.records, r)
	return nil
}
func (f *fakeStore) NewsBotPublish(_ context.Context, p store.NewsBotPublication) (string, string, error) {
	f.published = append(f.published, p)
	r := p.Record
	r.ArticleID = "id"
	f.records = append(f.records, r)
	return "id", p.SlugBase, nil
}
func (f *fakeStore) NewsBotLogRun(_ context.Context, r store.NewsBotRun) error {
	f.runs = append(f.runs, r)
	return nil
}

type fakeLLM struct {
	draft   Draft
	drafts  []Draft // bila diisi, dipakai berurutan (draf pertama, revisi, …)
	verdict Verdict
	prompts []string
}

func (l *fakeLLM) JSON(_ context.Context, system, prompt string, _ map[string]any, out any) (string, error) {
	l.prompts = append(l.prompts, prompt)
	var v any = l.verdict
	if strings.Contains(system, "redaktur") {
		v = l.draft
		if len(l.drafts) > 0 {
			v, l.drafts = l.drafts[0], l.drafts[1:]
		}
	}
	b, _ := json.Marshal(v)
	return "fake", json.Unmarshal(b, out)
}

func goodDraft() Draft {
	isi := strings.Repeat("Harga bitcoin naik 3,4% ke level US$101.250 pada Senin, dilaporkan media tersebut berdasarkan data pasar. ", 4) +
		"\n\n## Arus dana ETF\n\n" + strings.Repeat("ETF bitcoin spot di Amerika Serikat mencatat arus masuk bersih US$1,2 miliar pekan lalu. ", 4) +
		"\n\n" + strings.Repeat("Ether menguat 2,1% ke US$3.950, sedangkan solana bergerak di sekitar US$210. ", 3)
	return Draft{Layak: true, Judul: "Bitcoin Naik ke US$101.250 Didorong Arus Masuk ETF", Ringkasan: "Arus masuk ETF bitcoin spot sebesar US$1,2 miliar ikut mendorong kenaikan harga bitcoin awal pekan.", Isi: isi, Simbol: []string{"btcusd", "XYZ"}}
}

func testBot(t *testing.T, fs *fakeStore, llm *fakeLLM) *Bot {
	t.Helper()
	now := time.Now().UTC()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/feed":
			base := "http://" + r.Host
			fmt.Fprintf(w, sampleRSS, base, now.Format(time.RFC1123Z), base, now.Format(time.RFC1123Z))
		case "/news/btc":
			fmt.Fprint(w, samplePage)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	old := Sources
	Sources = []Source{{Name: "Uji", Domain: "127.0.0.1", Feed: srv.URL + "/feed", Category: "crypto", MaxAge: fresh}}
	t.Cleanup(func() { Sources = old })
	return &Bot{Store: fs, Writer: llm, Checker: llm, Fetch: &Fetcher{}, Meter: &Meter{}, SiteURL: "https://site.test", Now: time.Now}
}

func runCtx() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), 55*time.Second)
}

func TestRunPublishes(t *testing.T) {
	fs := &fakeStore{settings: Settings{Enabled: true, PerHour: 6, Categories: []string{"crypto"}}, counts: map[string]int{}}
	llm := &fakeLLM{draft: goodDraft(), verdict: Verdict{Lolos: true}}
	bot := testBot(t, fs, llm)
	ctx, cancel := runCtx()
	defer cancel()
	res := bot.Run(ctx, Options{})
	if res.Outcome != "published" || len(fs.published) != 1 {
		t.Fatalf("res=%+v records=%+v", res, fs.records)
	}
	p := fs.published[0]
	if p.Category != "crypto" || len(p.Symbols) != 1 || p.Symbols[0] != "BTCUSD" || p.Sources[0].Name != "Uji" || !strings.HasSuffix(p.Sources[0].URL, "/news/btc") {
		t.Fatalf("pub=%+v", p)
	}
	if !strings.Contains(p.Body, "**Sumber:** [Uji](") || strings.Contains(p.Body, "Berita ini disusun otomatis") || p.CoverURL == nil || !strings.HasPrefix(*p.CoverURL, "https://site.test/api/og?") {
		t.Fatalf("body/cover = %q %v", p.Body, p.CoverURL)
	}
	if !strings.Contains(llm.prompts[0], "Harga minyak turun") || !strings.Contains(llm.prompts[0], "$1.2 billion") {
		t.Fatal("prompt missing recent titles or source text")
	}
	if len(fs.runs) != 1 || fs.runs[0].Outcome != "published" || fs.locked {
		t.Fatalf("runs=%+v locked=%v", fs.runs, fs.locked)
	}
	// Bahan yang sama tidak dipakai lagi.
	res = bot.Run(ctx, Options{Force: true})
	if res.Outcome != "no_candidates" {
		t.Fatalf("second run = %+v", res)
	}
}

func TestRunRejectsInventedNumbersAndFailedCheck(t *testing.T) {
	fs := &fakeStore{settings: Settings{Enabled: true, PerHour: 2}, counts: map[string]int{}}
	d := goodDraft()
	d.Isi += "\n\nAnalis memperkirakan harga bisa menembus US$120.000 tahun depan."
	llm := &fakeLLM{draft: d, verdict: Verdict{Lolos: true}}
	bot := testBot(t, fs, llm)
	ctx, cancel := runCtx()
	defer cancel()
	res := bot.Run(ctx, Options{Force: true, Category: "crypto"})
	if res.Outcome != "rejected" || !strings.Contains(res.Detail, "120.000") || len(fs.published) != 0 {
		t.Fatalf("res=%+v", res)
	}

	fs2 := &fakeStore{settings: Settings{Enabled: true, PerHour: 2}, counts: map[string]int{}}
	llm2 := &fakeLLM{draft: goodDraft(), verdict: Verdict{Lolos: false, Masalah: []string{"nama lembaga salah"}}}
	bot2 := testBot(t, fs2, llm2)
	res = bot2.Run(ctx, Options{Force: true})
	if res.Outcome != "rejected" || !strings.Contains(res.Detail, "nama lembaga salah") || len(fs2.published) != 0 {
		t.Fatalf("res2=%+v", res)
	}
}

func TestRunScheduleAndSwitch(t *testing.T) {
	fs := &fakeStore{settings: Settings{Enabled: false, PerHour: 2}, counts: map[string]int{}}
	bot := testBot(t, fs, &fakeLLM{})
	ctx, cancel := runCtx()
	defer cancel()
	if r := bot.Run(ctx, Options{}); r.Outcome != "disabled" {
		t.Fatalf("%+v", r)
	}
	fs.settings.Enabled = true
	fs.counts = map[string]int{"crypto": 2}
	if r := bot.Run(ctx, Options{}); r.Outcome != "not_due" {
		t.Fatalf("%+v", r)
	}
	if len(fs.runs) != 0 {
		t.Fatal("not_due must not be logged")
	}
}

func TestRunRewritesCopiedDraft(t *testing.T) {
	fs := &fakeStore{settings: Settings{Enabled: true, PerHour: 2}, counts: map[string]int{}}
	copied := goodDraft()
	copied.Isi = strings.Repeat(ExtractText(samplePage)+"\n\n", 2)
	llm := &fakeLLM{drafts: []Draft{copied, goodDraft()}, verdict: Verdict{Lolos: true}}
	bot := testBot(t, fs, llm)
	ctx, cancel := runCtx()
	defer cancel()
	res := bot.Run(ctx, Options{Force: true})
	if res.Outcome != "published" || len(fs.published) != 1 {
		t.Fatalf("res=%+v", res)
	}
	if len(llm.prompts) < 2 || !strings.Contains(llm.prompts[1], "CATATAN REVISI") {
		t.Fatal("revision prompt not sent")
	}
}

func TestRunSkipsSameTitleAsRecent(t *testing.T) {
	fs := &fakeStore{settings: Settings{Enabled: true, PerHour: 6, Categories: []string{"crypto"}}, counts: map[string]int{}}
	llm := &fakeLLM{draft: goodDraft(), verdict: Verdict{Lolos: true}}
	bot := testBot(t, fs, llm)
	bot.Store = &titleStore{fakeStore: fs, titles: []string{goodDraft().Judul}}
	ctx, cancel := runCtx()
	defer cancel()
	res := bot.Run(ctx, Options{})
	if res.Outcome != "duplicate" || len(fs.published) != 0 {
		t.Fatalf("res=%+v published=%d", res, len(fs.published))
	}
}

type titleStore struct {
	*fakeStore
	titles []string
}

func (s *titleStore) NewsBotRecentTitles(context.Context, string, time.Time, int) ([]string, error) {
	return s.titles, nil
}

// Kasus nyata yang dulu salah kelompok (judul dari berita produksi Desember 2026).
func TestClassifyRealHeadlines(t *testing.T) {
	cases := []struct{ title, desc, fallback, want string }{
		{"Video: IHSG dan Rupiah Lesu, Pelaku Pasar Minta Otoritas Atasi Soal Ini!", "", "saham", "saham"},
		{"Negara Dewa-Dewi Gonjang-Ganjing Gegara Anggaran 2027, DPR Dikepung", "Krisis anggaran di negara zona euro.", "kebijakan", "kebijakan"},
		{"Keputusan BI Rate 6,25% Belum Masukkan Opsi Harga BBM Naik", "Harga minyak dunia turun.", "saham", "kebijakan"},
		{"Kredit Bank Tumbuh 13,7%, Segini Porsi BUMN, Swasta dan Asing", "", "saham", "ekonomi"},
		{"Warning! Likuiditas Ketat Ancam Bank di 2027", "", "saham", "ekonomi"},
		{"UK inflation rate remains at 3.6%", "", "ekonomi", "ekonomi"},
		{"Goldman Sachs raises S&P 500 target", "", "ekonomi", "saham"},
		{"BEI Pertanyakan Aktivitas Pemegang Saham dan Aksi Korporasi Bayan (BYAN)", "", "kebijakan", "saham"},
		{"Rupiah Dibuka ke Rp18.420 per Dolar AS Pagi Ini", "", "saham", "forex"},
		{"Reliance Bergabung dalam Proyek Minyak Senilai 7,5 Miliar Dolar", "", "ekonomi", "komoditas"},
		{"Soil erosion threatens farms", "", "ekonomi", "ekonomi"},
	}
	for _, c := range cases {
		if got := ClassifyItem(c.title, c.desc, c.fallback); got != c.want {
			t.Errorf("ClassifyItem(%q) = %s, want %s", c.title, got, c.want)
		}
	}
}
