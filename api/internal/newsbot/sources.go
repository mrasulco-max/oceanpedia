// Package newsbot menulis dan menerbitkan berita otomatis (penulis Oceanpedia Internasional) dari sumber terpercaya:
// ambil feed RSS resmi → baca teks sumber → tulis ulang sebagai artikel orisinal berbahasa Indonesia
// → cek fakta (angka harus ada di sumber, pemeriksa AI kedua, cek salin-tempel) → terbit dengan atribusi.
package newsbot

import (
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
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
var routable = map[string]bool{"saham": true, "forex": true, "crypto": true, "komoditas": true, "ekonomi": true, "kebijakan": true}

// HostAllowed: host tautan adalah domain sumber atau subdomainnya.
func HostAllowed(raw, domain string) bool {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return false
	}
	h := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	return h == domain || strings.HasSuffix(h, "."+domain)
}

// keyword adalah satu kata/frasa kunci beserta bobotnya (2 = sinyal kuat, 1 = sinyal pendukung).
type keyword struct {
	w string
	s int
}

// keywords per kategori. Dicocokkan per kata utuh (bukan potongan kata), jadi "gold" tidak
// cocok dengan "Goldman" dan "oil" tidak cocok dengan "soil". Kata yang terlalu umum
// ("dolar" di "miliar dolar") sengaja tidak dipakai.
var keywords = []struct {
	cat   string
	words []keyword
}{
	{"saham", []keyword{
		{"ihsg", 2}, {"saham", 2}, {"emiten", 2}, {"bei", 2}, {"bursa efek", 2}, {"ipo", 2}, {"stock", 2}, {"stocks", 2}, {"shares", 2},
		{"wall street", 2}, {"nasdaq", 2}, {"s&p 500", 2}, {"dow jones", 2}, {"lq45", 2}, {"msci", 2}, {"rupslb", 2}, {"right issue", 2},
		{"bursa", 1}, {"dividen", 1}, {"dividend", 1}, {"laba", 1}, {"earnings", 1}, {"rups", 1}, {"buyback", 1}, {"delisting", 1},
		{"arb", 1}, {"ara", 1}, {"net buy", 1}, {"net sell", 1}, {"tbk", 1},
	}},
	{"crypto", []keyword{
		{"bitcoin", 2}, {"btc", 2}, {"ethereum", 2}, {"kripto", 2}, {"crypto", 2}, {"cryptocurrency", 2}, {"stablecoin", 2}, {"blockchain", 2},
		{"aset kripto", 2}, {"etf bitcoin", 2}, {"solana", 1}, {"xrp", 1}, {"binance", 1}, {"coinbase", 1}, {"altcoin", 1}, {"defi", 1}, {"nft", 1}, {"token", 1},
	}},
	{"komoditas", []keyword{
		{"emas", 2}, {"gold", 2}, {"minyak", 2}, {"oil", 2}, {"crude", 2}, {"brent", 2}, {"wti", 2}, {"batu bara", 2}, {"batubara", 2}, {"coal", 2},
		{"nikel", 2}, {"nickel", 2}, {"cpo", 2}, {"sawit", 2}, {"tembaga", 2}, {"copper", 2}, {"perak", 2}, {"silver", 2}, {"gas alam", 2},
		{"natural gas", 2}, {"lng", 2}, {"opec", 2}, {"timah", 2}, {"komoditas", 2}, {"commodity", 2}, {"commodities", 2},
		{"bbm", 1}, {"tambang", 1}, {"mining", 1}, {"bijih", 1}, {"migas", 1},
	}},
	{"forex", []keyword{
		{"rupiah", 2}, {"kurs", 2}, {"valas", 2}, {"forex", 2}, {"nilai tukar", 2}, {"exchange rate", 2}, {"dollar index", 2}, {"indeks dolar", 2},
		{"dxy", 2}, {"usd idr", 2}, {"eur usd", 2}, {"gbp usd", 2}, {"usd jpy", 2}, {"aud usd", 2},
		{"dolar as", 1}, {"us dollar", 1}, {"greenback", 1}, {"yen", 1}, {"euro", 1}, {"sterling", 1}, {"yuan", 1}, {"ringgit", 1},
	}},
	{"ekonomi", []keyword{
		{"inflasi", 2}, {"inflation", 2}, {"deflasi", 2}, {"pdb", 2}, {"gdp", 2}, {"pertumbuhan ekonomi", 2}, {"resesi", 2}, {"recession", 2},
		{"pengangguran", 2}, {"unemployment", 2}, {"neraca perdagangan", 2}, {"trade balance", 2}, {"cadangan devisa", 2}, {"cpi", 2},
		{"ppi", 2}, {"pmi", 2}, {"payroll", 2}, {"nonfarm", 2}, {"retail sales", 2}, {"penjualan ritel", 2}, {"daya beli", 2},
		{"ekonomi", 1}, {"economy", 1}, {"ekonom", 1}, {"ekspor", 1}, {"impor", 1}, {"exports", 1}, {"imports", 1}, {"konsumsi", 1},
		{"manufaktur", 1}, {"kredit", 1}, {"likuiditas", 1}, {"perbankan", 1}, {"pinjol", 1}, {"qris", 1}, {"upah", 1}, {"yield", 1},
		{"sbn", 1}, {"obligasi", 1}, {"surat utang", 1}, {"investasi", 1}, {"jobs", 1},
	}},
	{"kebijakan", []keyword{
		{"kebijakan", 2}, {"regulasi", 2}, {"peraturan", 2}, {"bi rate", 2}, {"suku bunga acuan", 2}, {"rdg", 2}, {"fomc", 2}, {"the fed", 2},
		{"bank sentral", 2}, {"central bank", 2}, {"apbn", 2}, {"rapbn", 2}, {"dpr", 2}, {"undang undang", 2}, {"ruu", 2}, {"tarif impor", 2},
		{"tariff", 2}, {"tariffs", 2}, {"sanksi", 2}, {"sanction", 2}, {"sanctions", 2}, {"gedung putih", 2}, {"white house", 2},
		{"congress", 2}, {"senat", 2}, {"senate", 2}, {"ojk", 1}, {"presiden", 1}, {"menteri", 1}, {"pemerintah", 1}, {"pajak", 1},
		{"tax", 1}, {"policy", 1}, {"djp", 1}, {"kemenkeu", 1},
	}},
}

// tickerRe: kode saham 4 huruf dalam kurung, mis. "(BBCA)", sinyal kuat berita emiten.
var tickerRe = regexp.MustCompile(`\(([A-Z]{4})\)`)

// notTicker: singkatan 4 huruf yang sering ditulis dalam kurung tapi bukan kode saham.
var notTicker = map[string]bool{"BUMN": true, "APBN": true, "OPEC": true, "NATO": true, "BMKG": true, "KPPU": true, "LPEI": true, "BPJS": true, "BUMD": true, "PPATK": true, "DJBC": true, "BKPM": true}

// wordText memecah teks jadi kata huruf kecil yang diapit spasi (" kata kata "), agar pencocokan selalu per kata utuh.
func wordText(s string) string {
	var b strings.Builder
	b.WriteByte(' ')
	sp := true
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == '&' {
			b.WriteRune(r)
			sp = false
		} else if !sp {
			b.WriteByte(' ')
			sp = true
		}
	}
	if !sp {
		b.WriteByte(' ')
	}
	return b.String()
}

// score menghitung skor tiap kategori: kata di judul berbobot 3x, di ringkasan 1x.
func score(title, desc string) map[string]int {
	t, d := wordText(title), wordText(desc)
	sc := map[string]int{}
	for _, k := range keywords {
		for _, w := range k.words {
			pat := " " + w.w + " "
			if strings.Contains(t, pat) {
				sc[k.cat] += 3 * w.s
			}
			if strings.Contains(d, pat) {
				sc[k.cat] += w.s
			}
		}
	}
	for _, src := range []struct {
		s string
		m int
	}{{title, 3}, {desc, 1}} {
		for _, m := range tickerRe.FindAllStringSubmatch(src.s, -1) {
			if !notTicker[m[1]] {
				sc["saham"] += 2 * src.m
			}
		}
	}
	return sc
}

// ClassifyItem menentukan kategori berita dari judul & ringkasan untuk feed campuran.
// Kategori dengan skor tertinggi menang; bila skor kategori bawaan feed (fallback) sama tinggi, fallback dipakai,
// dan bila tidak ada kata kunci sama sekali, fallback juga dipakai. Seri antar kategori lain mengikuti urutan keywords.
func ClassifyItem(title, desc, fallback string) string {
	sc := score(title, desc)
	best, bestScore := fallback, sc[fallback]
	for _, k := range keywords {
		if sc[k.cat] > bestScore {
			best, bestScore = k.cat, sc[k.cat]
		}
	}
	return best
}

// Classify menggolongkan satu teks (diperlakukan sebagai judul).
func Classify(text, fallback string) string { return ClassifyItem(text, "", fallback) }
