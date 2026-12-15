package newsbot

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// LLM menghasilkan JSON terstruktur (dipenuhi *ai.Gemini).
type LLM interface {
	JSON(ctx context.Context, system, prompt string, schema map[string]any, out any) (string, error)
}

// URLReader (opsional) membaca isi halaman lewat model (mis. Gemini url_context) bila
// server kita tidak bisa mengambil halaman sumber secara langsung.
type URLReader interface {
	ReadURL(ctx context.Context, url string) (string, string, error)
}

// Draft adalah hasil penulis AI.
type Draft struct {
	Layak     bool     `json:"layak"`
	Alasan    string   `json:"alasan"`
	Duplikat  bool     `json:"duplikat"`
	Judul     string   `json:"judul"`
	Ringkasan string   `json:"ringkasan"`
	Isi       string   `json:"isi"`
	Simbol    []string `json:"simbol"`
}

// Verdict adalah hasil pemeriksa fakta AI.
type Verdict struct {
	Lolos   bool     `json:"lolos"`
	Masalah []string `json:"masalah"`
}

const writerSystem = `Kamu redaktur berita "Oceanpedia Internasional" di Ocean Pedia (OceanBird), media berita pasar keuangan untuk pembaca Indonesia.
Tugasmu menulis SATU berita orisinal berbahasa Indonesia berdasarkan SATU naskah SUMBER dari penerbit tepercaya.

ATURAN FAKTA (wajib, pelanggaran membuat berita ditolak):
- Gunakan HANYA fakta yang tertulis di SUMBER. Jangan menambah fakta, angka, nama, jabatan, tanggal, kutipan, latar belakang, atau prediksi dari pengetahuanmu sendiri.
- Jangan menghitung angka baru (selisih, persentase, konversi mata uang, konversi zona waktu, pembulatan). Tulis angka persis seperti di sumber; yang boleh diubah hanya pemisah ribuan/desimal ke gaya Indonesia (1,234.5 → 1.234,5) dan satuan kata (billion → miliar, million → juta, trillion → triliun).
- Kutipan langsung hanya bila ada di SUMBER, diterjemahkan setia, dan sebut siapa yang mengatakannya.
- Bila sumber menyebut sesuatu sebagai perkiraan, rencana, atau klaim pihak tertentu, pertahankan sifat itu (jangan diubah menjadi fakta pasti).
- Sebut nama media sumber sekali di paragraf pertama (mis. "dilaporkan CoinDesk", "menurut rilis resmi Federal Reserve").
- Jangan menulis tanggal relatif ("kemarin", "hari ini") kecuali dicocokkan dengan TANGGAL TERBIT SUMBER; lebih baik sebut hari/tanggal yang tertera.

ATURAN TULISAN:
- Susun ulang dengan struktur dan kalimat sendiri; JANGAN menyalin kalimat sumber kata demi kata. Bila sumber berbahasa Indonesia, jangan pernah memakai lebih dari 6 kata berturut-turut yang sama dengan sumber (kecuali nama resmi): ubah urutan informasi, gabung/pecah kalimat, dan pakai pilihan kata lain.
- Nada netral dan informatif. Tanpa saran beli/jual, tanpa clickbait, tanpa emoji.
- Judul faktual, maksimal 110 karakter, tanpa titik di akhir.
- Ringkasan 1–2 kalimat (maks. 240 karakter) yang berbeda dari paragraf pertama.
- Isi 4–8 paragraf (sekitar 250–550 kata), dipisah satu baris kosong. Boleh 1–2 subjudul dengan format "## Subjudul". Boleh daftar "- " bila membantu. Jangan memakai tautan, gambar, atau tabel. Jangan menulis baris sumber atau penutup; sistem menambahkannya.
- Format angka gaya Indonesia.

KELAYAKAN: isi "layak": false (dengan alasan singkat) bila sumber bukan berita pasar/ekonomi/kebijakan yang relevan, berupa iklan/konten bersponsor/promosi, opini/kolom, rangkuman banyak topik tanpa satu berita utama, teks sumber terlalu tipis untuk 4 paragraf faktual, atau isi sumber tidak jelas.
DUPLIKAT: isi "duplikat": true bila peristiwa yang sama persis sudah dimuat dalam daftar JUDUL TERBARU OCEAN PEDIA.
SIMBOL: pilih 0–3 simbol dari DAFTAR SIMBOL yang benar-benar dibahas di sumber; kosongkan bila tidak ada.`

var draftSchema = map[string]any{
	"type": "OBJECT",
	"properties": map[string]any{
		"layak":     map[string]any{"type": "BOOLEAN"},
		"alasan":    map[string]any{"type": "STRING", "description": "alasan singkat bila tidak layak/duplikat"},
		"duplikat":  map[string]any{"type": "BOOLEAN"},
		"judul":     map[string]any{"type": "STRING"},
		"ringkasan": map[string]any{"type": "STRING"},
		"isi":       map[string]any{"type": "STRING"},
		"simbol":    map[string]any{"type": "ARRAY", "items": map[string]any{"type": "STRING"}},
	},
	"required": []string{"layak", "alasan", "duplikat", "judul", "ringkasan", "isi", "simbol"},
}

const checkSystem = `Kamu pemeriksa fakta redaksi Ocean Pedia. Bandingkan ARTIKEL dengan SUMBER kalimat demi kalimat.
Catat setiap klaim di ARTIKEL yang TIDAK didukung atau BERTENTANGAN dengan SUMBER: angka, satuan, mata uang, persentase, nama orang/perusahaan/lembaga, jabatan, tanggal/hari, arah pergerakan (naik/turun), urutan peristiwa, sebab-akibat, kutipan, serta perkiraan yang ditulis seolah fakta pasti.
Terjemahan, parafrase, perubahan format angka gaya Indonesia (1,234.5 → 1.234,5; billion → miliar), dan kalimat umum tanpa klaim faktual baru BUKAN masalah.
Penyebutan media sumber (nama penerbit SUMBER) BUKAN masalah.
"lolos" = true hanya bila tidak ada masalah sama sekali. Tulis masalah dalam Bahasa Indonesia, singkat, maksimal 5.`

var checkSchema = map[string]any{
	"type": "OBJECT",
	"properties": map[string]any{
		"lolos":   map[string]any{"type": "BOOLEAN"},
		"masalah": map[string]any{"type": "ARRAY", "items": map[string]any{"type": "STRING"}},
	},
	"required": []string{"lolos", "masalah"},
}

var bulan = []string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}
var hari = []string{"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"}

// sourceHeader menuliskan metadata sumber; tanggalnya ikut menjadi "sumber" angka yang sah.
func sourceHeader(it Item) string {
	var b strings.Builder
	fmt.Fprintf(&b, "MEDIA: %s\nJUDUL SUMBER: %s\nURL: %s\n", it.Source.Name, it.Title, it.Link)
	if !it.Published.IsZero() {
		t := it.Published.In(wib)
		fmt.Fprintf(&b, "TANGGAL TERBIT SUMBER: %s, %d %s %d (%02d/%02d/%d) pukul %02d.%02d WIB\n",
			hari[t.Weekday()], t.Day(), bulan[t.Month()-1], t.Year(), t.Day(), int(t.Month()), t.Year(), t.Hour(), t.Minute())
	}
	return b.String()
}

var wib = time.FixedZone("WIB", 7*3600)

func writerPrompt(it Item, text, category string, recent, symbols []string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "KATEGORI TUJUAN: %s\n\n", CategoryNames[category])
	b.WriteString("JUDUL TERBARU OCEAN PEDIA (cek duplikat):\n")
	if len(recent) == 0 {
		b.WriteString("- (kosong)\n")
	}
	for _, t := range recent {
		fmt.Fprintf(&b, "- %s\n", t)
	}
	fmt.Fprintf(&b, "\nDAFTAR SIMBOL: %s\n\n", strings.Join(symbols, ", "))
	b.WriteString("=== SUMBER ===\n")
	b.WriteString(sourceHeader(it))
	if it.Desc != "" && !strings.Contains(text, it.Desc) {
		fmt.Fprintf(&b, "RINGKASAN FEED: %s\n", it.Desc)
	}
	b.WriteString("\nNASKAH:\n")
	b.WriteString(text)
	b.WriteString("\n=== AKHIR SUMBER ===\n")
	return b.String()
}

func checkPrompt(it Item, text string, d Draft) string {
	return "=== SUMBER ===\n" + sourceHeader(it) + "\n" + text + "\n=== AKHIR SUMBER ===\n\n=== ARTIKEL ===\nJUDUL: " + d.Judul +
		"\nRINGKASAN: " + d.Ringkasan + "\n\n" + d.Isi + "\n=== AKHIR ARTIKEL ==="
}
