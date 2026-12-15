// Package newsbot menulis dan menerbitkan berita otomatis (penulis Oceanpedia Internasional) dari sumber terpercaya:
// ambil feed RSS resmi → baca teks sumber → tulis ulang sebagai artikel orisinal berbahasa Indonesia
// → cek fakta (angka harus ada di sumber, pemeriksa AI kedua, cek salin-tempel) → terbit dengan atribusi.
package newsbot

import (
	"net/url"
	"strings"
	"time"
)

// AuthorName adalah nama penulis berita otomatis yang tampil di situs (slug "oceanpedia-internasional"; dulu "aurora-ai").
const AuthorName = "Oceanpedia Internasional"

// Source adalah satu feed RSS/Atom dari penerbit tepercaya.
type Source struct {
	Name     string // nama media yang ditampilkan di atribusi
	Domain   string // domain resmi; tautan artikel wajib berada di domain ini (cegah SSRF & sumber palsu)
	Feed     string
	Category string // kategori bawaan OceanPedia
	// Route: feed campuran → kategori ditentukan kata kunci judul/ringkasan (fallback Category).
	Route bool
	// MaxAge: umur maksimum berita yang masih dipakai (rilis resmi bank sentral lebih jarang).
	MaxAge time.Duration
	Lang   string // en | id
}

// Categories adalah kategori yang bisa diisi bot (slug categories di database).
var Categories = []string{"saham", "forex", "crypto", "komoditas", "ekonomi", "kebijakan"}

// CategoryNames untuk prompt & kartu sampul.
var CategoryNames = map[string]string{
	"saham": "Saham", "forex": "Forex", "crypto": "Crypto", "komoditas": "Komoditas",
	"ekonomi": "Ekonomi", "kebijakan": "Politik & Kebijakan",
}

const (
	day    = 24 * time.Hour
	fresh  = 18 * time.Hour
	weekly = 4 * day
)

// Sources: hanya penerbit resmi/kredibel. Urutan dalam satu kategori = prioritas.
var Sources = []Source{
	// Kebijakan & bank sentral (sumber primer).
	{Name: "Federal Reserve", Domain: "federalreserve.gov", Feed: "https://www.federalreserve.gov/feeds/press_monetary.xml", Category: "kebijakan", MaxAge: weekly, Lang: "en"},
	{Name: "Federal Reserve", Domain: "federalreserve.gov", Feed: "https://www.federalreserve.gov/feeds/press_all.xml", Category: "kebijakan", MaxAge: weekly, Lang: "en"},
	{Name: "European Central Bank", Domain: "ecb.europa.eu", Feed: "https://www.ecb.europa.eu/rss/press.html", Category: "kebijakan", MaxAge: weekly, Lang: "en"},
	{Name: "CNBC Indonesia", Domain: "cnbcindonesia.com", Feed: "https://www.cnbcindonesia.com/news/rss", Category: "kebijakan", Route: true, MaxAge: fresh, Lang: "id"},

	// Saham.
	{Name: "CNBC Indonesia", Domain: "cnbcindonesia.com", Feed: "https://www.cnbcindonesia.com/market/rss", Category: "saham", Route: true, MaxAge: fresh, Lang: "id"},
	{Name: "ANTARA", Domain: "antaranews.com", Feed: "https://www.antaranews.com/rss/ekonomi-bursa.xml", Category: "saham", Route: true, MaxAge: fresh, Lang: "id"},
	{Name: "CNBC", Domain: "cnbc.com", Feed: "https://www.cnbc.com/id/15839069/device/rss/rss.html", Category: "saham", MaxAge: fresh, Lang: "en"},
	{Name: "MarketWatch", Domain: "marketwatch.com", Feed: "https://feeds.content.dowjones.io/public/rss/mw_topstories", Category: "saham", Route: true, MaxAge: fresh, Lang: "en"},

	// Forex.
	{Name: "FXStreet", Domain: "fxstreet.com", Feed: "https://www.fxstreet.com/rss/news", Category: "forex", Route: true, MaxAge: fresh, Lang: "en"},

	// Crypto.
	{Name: "CoinDesk", Domain: "coindesk.com", Feed: "https://www.coindesk.com/arc/outboundfeeds/rss/", Category: "crypto", MaxAge: fresh, Lang: "en"},
	{Name: "Cointelegraph", Domain: "cointelegraph.com", Feed: "https://cointelegraph.com/rss", Category: "crypto", MaxAge: fresh, Lang: "en"},
	{Name: "Decrypt", Domain: "decrypt.co", Feed: "https://decrypt.co/feed", Category: "crypto", MaxAge: fresh, Lang: "en"},

	// Komoditas.
	{Name: "OilPrice.com", Domain: "oilprice.com", Feed: "https://oilprice.com/rss/main", Category: "komoditas", MaxAge: fresh, Lang: "en"},

	// Ekonomi.
	{Name: "ANTARA", Domain: "antaranews.com", Feed: "https://www.antaranews.com/rss/ekonomi.xml", Category: "ekonomi", Route: true, MaxAge: fresh, Lang: "id"},
	{Name: "BBC News", Domain: "bbc.co.uk", Feed: "https://feeds.bbci.co.uk/news/business/rss.xml", Category: "ekonomi", Route: true, MaxAge: fresh, Lang: "en"},
	{Name: "CNBC", Domain: "cnbc.com", Feed: "https://www.cnbc.com/id/20910258/device/rss/rss.html", Category: "ekonomi", MaxAge: fresh, Lang: "en"},
}

// SourcesFor mengembalikan feed yang bisa menghasilkan berita untuk kategori ini
// (feed kategori itu sendiri + feed campuran yang bisa dirutekan ke kategori itu).
func SourcesFor(cat string) []Source {
	var own, routed []Source
	seen := map[string]bool{}
	for _, s := range Sources {
		if seen[s.Feed] {
			continue
		}
		switch {
		case s.Category == cat:
			own = append(own, s)
			seen[s.Feed] = true
		case s.Route && routable[cat]:
			routed = append(routed, s)
			seen[s.Feed] = true
		}
	}
	return append(own, routed...)
}

// routable: kategori yang bisa muncul dari feed campuran lewat kata kunci.
var routable = map[string]bool{"forex": true, "crypto": true, "komoditas": true, "kebijakan": true}

// HostAllowed: host tautan adalah domain sumber atau subdomainnya.
func HostAllowed(raw, domain string) bool {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return false
	}
	h := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	return h == domain || strings.HasSuffix(h, "."+domain)
}

var keywords = []struct {
	cat   string
	words []string
}{
	{"crypto", []string{"bitcoin", "btc", "ethereum", "kripto", "crypto", "stablecoin", "blockchain", "solana", "xrp", "binance", "etf bitcoin"}},
	{"komoditas", []string{"emas", "gold", "minyak", "oil", "brent", "wti", "batu bara", "batubara", "coal", "nikel", "nickel", "cpo", "sawit", "tembaga", "copper", "perak", "silver", "gas alam", "lng", "opec", "timah", "komoditas", "commodit"}},
	{"forex", []string{"rupiah", "dolar as", "kurs", "valas", "forex", "usd/", "eur/", "/usd", "/jpy", "yen", "euro", "sterling", "pound", "yuan", "dollar index", "dxy", "dolar"}},
	{"kebijakan", []string{"kebijakan", "regulasi", "peraturan", "ojk", "presiden", "menteri", "dpr", "pemerintah", "tarif impor", "pajak", "suku bunga acuan", "bi rate", "rdg", "the fed", "fomc", "bank sentral", "central bank", "policy", "tariff", "sanksi", "sanction", "white house", "gedung putih", "congress"}},
	{"ekonomi", []string{"inflasi", "inflation", "pdb", "gdp", "ekonomi", "economy", "neraca", "ekspor", "impor", "pengangguran", "jobs", "payroll", "retail sales", "pmi", "konsumsi", "manufaktur"}},
	{"saham", []string{"ihsg", "saham", "stock", "shares", "bursa", "emiten", "nasdaq", "s&p 500", "dow jones", "wall street", "ipo", "dividen", "dividend", "laba", "earnings"}},
}

// Classify menentukan kategori dari judul & ringkasan untuk feed campuran.
func Classify(text, fallback string) string {
	t := " " + strings.ToLower(text) + " "
	for _, k := range keywords {
		for _, w := range k.words {
			if strings.Contains(t, w) {
				return k.cat
			}
		}
	}
	return fallback
}
